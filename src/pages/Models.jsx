import { Button, Card, Input, Select, Space, Tag, Typography } from "antd";

import { useCallback, useEffect, useState } from "react";

import { createModel, deleteModel, listModels, updateModel } from "../api/models.js";

import DataTable from "../components/DataTable.jsx";

import FormModal, { Field } from "../components/FormModal.jsx";

import { useDialog, useToast } from "../components/Toast.jsx";



const EMPTY = {

  name: "",

  provider: "anthropic",

  endpoint: "",

  api_key_ref: "",

  prompt: "",

  applicable_tasks: "",

  status: "enabled",

};



export default function Models() {

  const toast = useToast();

  const dialog = useDialog();

  const [page, setPage] = useState(1);

  const [state, setState] = useState({ loading: true, error: null, items: [], total: 0 });

  const [open, setOpen] = useState(false);

  const [editing, setEditing] = useState(null);

  const [form, setForm] = useState(EMPTY);

  const [formError, setFormError] = useState(null);

  const [submitting, setSubmitting] = useState(false);



  const load = useCallback(() => {

    setState((s) => ({ ...s, loading: true, error: null }));

    listModels({ page, page_size: 20 })

      .then((d) => setState({ loading: false, error: null, items: d.items, total: d.total }))

      .catch((e) => setState({ loading: false, error: e, items: [], total: 0 }));

  }, [page]);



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

      name: row.name,

      provider: row.provider,

      endpoint: row.endpoint || "",

      api_key_ref: "", // 密钥引用永不回显，留空表示不修改

      prompt: row.prompt || "",

      applicable_tasks: (row.applicable_tasks || []).join(","),

      status: row.status,

    });

    setFormError(null);

    setOpen(true);

  }



  async function submit() {

    setSubmitting(true);

    setFormError(null);

    const payload = {

      name: form.name,

      provider: form.provider,

      endpoint: form.endpoint || null,

      prompt: form.prompt || null,

      applicable_tasks: form.applicable_tasks

        ? form.applicable_tasks.split(",").map((s) => s.trim()).filter(Boolean)

        : null,

      status: form.status,

    };

    if (form.api_key_ref) payload.api_key_ref = form.api_key_ref;

    try {

      if (editing) await updateModel(editing.id, payload);

      else await createModel(payload);

      toast.success(editing ? "模型配置已更新" : "模型配置已新增");

      setOpen(false);

      load();

    } catch (e) {

      setFormError(e.message);

    } finally {

      setSubmitting(false);

    }

  }



  function remove(row) {

    dialog.confirm({

      title: `确认删除模型配置「${row.name}」？`,

      content: "使用该配置的历史任务日志会保留，但新任务将回退到其他启用配置。",

      okText: "删除",

      okButtonProps: { danger: true },

      cancelText: "取消",

      onOk: async () => {

        try {

          await deleteModel(row.id);

          toast.success("已删除");

          load();

        } catch (e) {

          toast.error(e.message);

        }

      },

    });

  }



  const columns = [

    { key: "name", title: "名称" },

    { key: "provider", title: "Provider" },

    { key: "endpoint", title: "接口地址", render: (r) => r.endpoint || "—" },

    {

      key: "api_key",

      title: "密钥",

      render: (r) => (

        <Tag color={r.has_api_key ? "success" : "default"}>

          {r.has_api_key ? "已配置引用" : "未配置"}

        </Tag>

      ),

    },

    {

      key: "applicable_tasks",

      title: "适用任务",

      render: (r) =>

        r.applicable_tasks?.length ? (

          <Space size={4} wrap>

            {r.applicable_tasks.map((t) => (

              <Tag key={t}>{t}</Tag>

            ))}

          </Space>

        ) : (

          "—"

        ),

    },

    {

      key: "status",

      title: "状态",

      render: (r) => (

        <Tag color={r.status === "enabled" ? "success" : "default"}>

          {r.status === "enabled" ? "启用" : "停用"}

        </Tag>

      ),

    },

    {

      key: "ops",

      title: "操作",

      width: 140,

      render: (r) => (

        <Space size={4}>

          <Button type="link" size="small" onClick={() => openEdit(r)}>

            编辑

          </Button>

          <Button type="link" size="small" danger onClick={() => remove(r)}>

            删除

          </Button>

        </Space>

      ),

    },

  ];



  return (

    <Card

      title="模型配置"

      variant="borderless"

      extra={

        <Button type="primary" onClick={openCreate}>

          新增配置

        </Button>

      }

    >

      <Typography.Paragraph type="secondary">

        多 LLM 接口 / 参数 / 提示词统一配置，ai-service 按任务类型（translate_zh、review、review_en…）选模型。

        密钥只存<strong>引用</strong>（如环境变量名），不明文入库、不回显；变更全部写审计。

      </Typography.Paragraph>



      <DataTable

        columns={columns}

        rows={state.items}

        loading={state.loading}

        error={state.error}

        onRetry={load}

        empty="暂无模型配置"

        page={page}

        pageSize={20}

        total={state.total}

        onPageChange={setPage}

      />



      <FormModal

        title={editing ? `编辑配置 · ${editing.name}` : "新增模型配置"}

        open={open}

        onClose={() => setOpen(false)}

        onSubmit={submit}

        submitting={submitting}

        error={formError}

      >

        <Field label="名称" hint="常直接写模型 ID，如 claude-sonnet-5" required>

          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />

        </Field>

        <Field label="Provider" required>

          <Select

            value={form.provider}

            onChange={(provider) => setForm({ ...form, provider })}

            options={[

              { value: "anthropic", label: "anthropic" },

              { value: "openai", label: "openai" },

              { value: "openai-compatible", label: "openai-compatible" },

            ]}

          />

        </Field>

        <Field label="接口地址" hint="留空走 provider 默认地址">

          <Input value={form.endpoint} onChange={(e) => setForm({ ...form, endpoint: e.target.value })} />

        </Field>

        <Field

          label="密钥引用"

          hint={editing ? "留空表示不修改；只能填环境变量名等引用，禁止明文密钥" : "只能填环境变量名等引用，禁止明文密钥"}

        >

          <Input

            value={form.api_key_ref}

            placeholder="ANTHROPIC_API_KEY"

            onChange={(e) => setForm({ ...form, api_key_ref: e.target.value })}

          />

        </Field>

        <Field label="适用任务" hint="选择对应能力；留空表示通用配置。科研工具与旧论文流水线分别配置。">

          <Select

            mode="tags"

            style={{ width: "100%" }}

            value={form.applicable_tasks ? form.applicable_tasks.split(",").map((v) => v.trim()).filter(Boolean) : []}

            onChange={(values) => setForm({ ...form, applicable_tasks: values.join(",") })}

            options={[{ value: "research.review", label: "科研工具 · AI 生成评述" }, { value: "research.tech", label: "科研工具 · AI 技术追踪" }, { value: "research.citation", label: "科研工具 · AI 文献追踪" }, ...["translate_zh", "review", "review_en", "citation", "tech", "extract_meta"].map((value) => ({ value, label: `论文流水线 · ${value}` }))]}

          />

        </Field>

        <Field label="提示词" hint="作为系统提示的前置约束，任务自身的提示词在其后">

          <Input.TextArea

            rows={3}

            value={form.prompt}

            onChange={(e) => setForm({ ...form, prompt: e.target.value })}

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

