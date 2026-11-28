import { Button, Card, Input, Select, Space, Tag, Typography } from "antd";

import { useCallback, useEffect, useState } from "react";

import { createTemplate, deleteTemplate, listTemplates, updateTemplate } from "../api/templates.js";

import { useAuth, can } from "../app/AuthContext.jsx";

import DataTable from "../components/DataTable.jsx";

import FormModal, { Field } from "../components/FormModal.jsx";

import { useDialog, useToast } from "../components/Toast.jsx";



/**

 * 模板管理（AF-FE-09）：评述 / 文献追踪 / 技术追踪三类模板的增改启停。

 * 模板是生成时的提示词骨架——约束结构、篇幅、风格与内容边界；admin 可维护，editor 只读。

 */



const TYPES = [

  { value: "review", label: "文章评述" },

  { value: "citation", label: "文献追踪" },

  { value: "tech", label: "技术追踪" },

];



const EMPTY = {

  type: "review",

  name: "",

  structure: "",

  style_constraints: "",

  length_limit: "",

  status: "enabled",

};



export default function Templates() {

  const toast = useToast();

  const dialog = useDialog();

  const { user } = useAuth();

  const editable = can(user, "template", "manage");



  const [page, setPage] = useState(1);

  const [type, setType] = useState("");

  const [state, setState] = useState({ loading: true, error: null, items: [], total: 0 });

  const [open, setOpen] = useState(false);

  const [editing, setEditing] = useState(null);

  const [form, setForm] = useState(EMPTY);

  const [formError, setFormError] = useState(null);

  const [submitting, setSubmitting] = useState(false);



  const load = useCallback(() => {

    setState((s) => ({ ...s, loading: true, error: null }));

    listTemplates({ page, page_size: 20, type: type || undefined })

      .then((d) => setState({ loading: false, error: null, items: d.items, total: d.total }))

      .catch((e) => setState({ loading: false, error: e, items: [], total: 0 }));

  }, [page, type]);



  useEffect(load, [load]);



  function openCreate() {

    setEditing(null);

    setForm(EMPTY);

    setFormError(null);

    setOpen(true);

  }



  function openEdit(row) {

    setEditing(row);

    setForm({

      type: row.type,

      name: row.name,

      structure: row.structure_json ? JSON.stringify(row.structure_json, null, 2) : "",

      style_constraints: row.style_constraints || "",

      length_limit: row.length_limit || "",

      status: row.status,

    });

    setFormError(null);

    setOpen(true);

  }



  async function submit() {

    setSubmitting(true);

    setFormError(null);

    let structure_json = null;

    if (form.structure.trim()) {

      try {

        structure_json = JSON.parse(form.structure);

      } catch {

        setFormError('结构定义必须是合法 JSON，例如 {"sections": ["背景", "方法"]}');

        setSubmitting(false);

        return;

      }

    }

    const payload = {

      type: form.type,

      name: form.name,

      structure_json,

      style_constraints: form.style_constraints || null,

      length_limit: form.length_limit || null,

      status: form.status,

    };

    try {

      if (editing) await updateTemplate(editing.id, payload);

      else await createTemplate(payload);

      toast.success(editing ? "模板已更新" : "模板已新增");

      setOpen(false);

      load();

    } catch (e) {

      setFormError(e.message);

    } finally {

      setSubmitting(false);

    }

  }



  async function toggle(row) {

    try {

      await updateTemplate(row.id, { status: row.status === "enabled" ? "disabled" : "enabled" });

      toast.success(row.status === "enabled" ? "已停用" : "已启用");

      load();

    } catch (e) {

      toast.error(e.message);

    }

  }



  function remove(row) {

    dialog.confirm({

      title: `确认删除模板「${row.name}」？`,

      okText: "删除",

      okButtonProps: { danger: true },

      cancelText: "取消",

      onOk: async () => {

        try {

          await deleteTemplate(row.id);

          toast.success("已删除");

          load();

        } catch (e) {

          toast.error(e.message);

        }

      },

    });

  }



  const columns = [

    { key: "type_label", title: "类型", width: 110, render: (r) => <Tag color="blue">{r.type_label || r.type}</Tag> },

    { key: "name", title: "模板名称" },

    { key: "style_constraints", title: "风格与内容边界", render: (r) => r.style_constraints || "—" },

    { key: "length_limit", title: "篇幅", width: 120, render: (r) => r.length_limit || "不限" },

    {

      key: "status",

      title: "状态",

      width: 90,

      render: (r) => (

        <Tag color={r.status === "enabled" ? "success" : "default"}>

          {r.status === "enabled" ? "启用" : "停用"}

        </Tag>

      ),

    },

    ...(editable

      ? [

          {

            key: "ops",

            title: "操作",

            width: 190,

            render: (r) => (

              <Space size={4}>

                <Button type="link" size="small" onClick={() => openEdit(r)}>

                  编辑

                </Button>

                <Button type="link" size="small" onClick={() => toggle(r)}>

                  {r.status === "enabled" ? "停用" : "启用"}

                </Button>

                <Button type="link" size="small" danger onClick={() => remove(r)}>

                  删除

                </Button>

              </Space>

            ),

          },

        ]

      : []),

  ];



  return (

    <Card

      title="模板管理"

      variant="borderless"

      extra={

        editable && (

          <Button type="primary" onClick={openCreate}>

            新增模板

          </Button>

        )

      }

    >

      <Typography.Paragraph type="secondary">

        评述 / 文献追踪 / 技术追踪三类模板约束生成产物的结构、篇幅、风格与内容边界。

        同类型取<strong>最新启用</strong>的一条参与生成；停用的模板不会被流水线选中。

      </Typography.Paragraph>



      <Space wrap style={{ marginBottom: 16 }}>

        <Select

          style={{ width: 160 }}

          value={type}

          onChange={(v) => {

            setPage(1);

            setType(v);

          }}

          options={[{ value: "", label: "全部类型" }, ...TYPES]}

        />

      </Space>



      <DataTable

        columns={columns}

        rows={state.items}

        loading={state.loading}

        error={state.error}

        onRetry={load}

        empty="暂无模板"

        page={page}

        pageSize={20}

        total={state.total}

        onPageChange={setPage}

      />



      <FormModal

        title={editing ? `编辑模板 · ${editing.name}` : "新增模板"}

        open={open}

        onClose={() => setOpen(false)}

        onSubmit={submit}

        submitting={submitting}

        error={formError}

      >

        <Field label="类型">

          <Select value={form.type} onChange={(v) => setForm({ ...form, type: v })} options={TYPES} />

        </Field>

        <Field label="模板名称" required>

          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />

        </Field>

        <Field label="结构定义（JSON）" hint='如 {"sections": ["研究背景", "研究方法", "局限性"]}'>

          <Input.TextArea

            rows={4}

            value={form.structure}

            onChange={(e) => setForm({ ...form, structure: e.target.value })}

          />

        </Field>

        <Field label="风格与内容边界" hint="写清红线，如「仅用原文真实参考文献，禁止虚构 DOI」">

          <Input.TextArea

            rows={3}

            value={form.style_constraints}

            onChange={(e) => setForm({ ...form, style_constraints: e.target.value })}

          />

        </Field>

        <Field label="篇幅">

          <Input

            value={form.length_limit}

            placeholder="1500-3000字"

            onChange={(e) => setForm({ ...form, length_limit: e.target.value })}

          />

        </Field>

        <Field label="状态">

          <Select

            value={form.status}

            onChange={(status) => setForm({ ...form, status })}

            options={[

              { value: "enabled", label: "启用" },

              { value: "disabled", label: "停用" },

            ]}

          />

        </Field>

      </FormModal>

    </Card>

  );

}

