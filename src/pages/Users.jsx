import { Button, Card, Input, Select, Space, Tag, Typography } from "antd";

import { useCallback, useEffect, useState } from "react";

import { createUser, listUsers, resetPassword, setUserStatus, updateUser } from "../api/users.js";

import DataTable from "../components/DataTable.jsx";

import FormModal, { Field } from "../components/FormModal.jsx";

import { useDialog, useToast } from "../components/Toast.jsx";

import { ROLE_LABEL } from "../app/AuthContext.jsx";



const EMPTY_FORM = { username: "", email: "", password: "", role: "user", status: "active" };

const fmt = (d) => (d ? new Date(d).toLocaleString("zh-CN", { hour12: false }) : "—");

const ROLE_COLOR = { admin: "blue", editor: "cyan", user: "default" };



export default function Users() {

  const toast = useToast();

  const dialog = useDialog();

  const [query, setQuery] = useState({ q: "", role: "", status: "" });

  const [page, setPage] = useState(1);

  const [state, setState] = useState({ loading: true, error: null, items: [], total: 0 });



  const [modalOpen, setModalOpen] = useState(false);

  const [editing, setEditing] = useState(null);

  const [form, setForm] = useState(EMPTY_FORM);

  const [formError, setFormError] = useState(null);

  const [submitting, setSubmitting] = useState(false);



  const load = useCallback(() => {

    setState((s) => ({ ...s, loading: true, error: null }));

    listUsers({ ...query, page, page_size: 20 })

      .then((d) => setState({ loading: false, error: null, items: d.items, total: d.total }))

      .catch((e) => setState({ loading: false, error: e, items: [], total: 0 }));

  }, [query, page]);



  useEffect(load, [load]);



  function openCreate() {

    setEditing(null);

    setForm(EMPTY_FORM);

    setFormError(null);

    setModalOpen(true);

  }



  function openEdit(row) {

    setEditing(row);

    setForm({ username: row.username, email: row.email, password: "", role: row.role, status: row.status });

    setFormError(null);

    setModalOpen(true);

  }



  async function submitForm() {

    setSubmitting(true);

    setFormError(null);

    try {

      if (editing) {

        await updateUser(editing.id, { email: form.email, role: form.role, status: form.status });

        toast.success("用户已更新");

      } else {

        await createUser(form);

        toast.success("用户已创建，角色即时生效");

      }

      setModalOpen(false);

      load();

    } catch (e) {

      // 409：用户名/邮箱重复、最后一个 admin 保护

      setFormError(e.message);

    } finally {

      setSubmitting(false);

    }

  }



  function toggleStatus(row) {

    const next = row.status === "active" ? "disabled" : "active";

    const apply = async () => {

      try {

        const res = await setUserStatus(row.id, next);

        toast.success(res.message);

        load();

      } catch (e) {

        toast.error(e.message);

      }

    };

    if (next === "active") return apply();

    dialog.confirm({

      title: `确认停用 ${row.username}？`,

      content: "该账号的会话将立即失效。",

      okText: "停用",

      okButtonProps: { danger: true },

      cancelText: "取消",

      onOk: apply,

    });

  }



  function doResetPassword(row) {

    dialog.confirm({

      title: `重置 ${row.username} 的密码？`,

      content: "将生成一次性临时密码，仅显示一次。",

      okText: "重置",

      cancelText: "取消",

      onOk: async () => {

        try {

          const data = await resetPassword(row.id);

          dialog.info({

            title: "临时密码（仅显示一次）",

            content: (

              <Typography.Paragraph copyable strong style={{ marginBottom: 0 }}>

                {data.temp_password}

              </Typography.Paragraph>

            ),

            okText: "我已复制",

          });

          toast.success("密码已重置");

        } catch (e) {

          toast.error(e.message);

        }

      },

    });

  }



  const columns = [

    { key: "username", title: "用户名" },

    { key: "email", title: "邮箱" },

    {

      key: "role",

      title: "角色",

      render: (r) => <Tag color={ROLE_COLOR[r.role]}>{ROLE_LABEL[r.role] || r.role}</Tag>,

    },

    {

      key: "status",

      title: "状态",

      render: (r) => (

        <Tag color={r.status === "active" ? "success" : "default"}>

          {r.status === "active" ? "启用" : "停用"}

        </Tag>

      ),

    },

    { key: "last_login_at", title: "最近登录", render: (r) => fmt(r.last_login_at) },

    { key: "created_at", title: "创建时间", render: (r) => fmt(r.created_at) },

    {

      key: "ops",

      title: "操作",

      width: 220,

      render: (r) => (

        <Space size={4}>

          <Button type="link" size="small" onClick={() => openEdit(r)}>

            编辑

          </Button>

          <Button type="link" size="small" onClick={() => toggleStatus(r)}>

            {r.status === "active" ? "停用" : "启用"}

          </Button>

          <Button type="link" size="small" onClick={() => doResetPassword(r)}>

            重置密码

          </Button>

        </Space>

      ),

    },

  ];



  return (

    <Card

      title="用户管理"

      variant="borderless"

      extra={

        <Button type="primary" onClick={openCreate}>

          新增用户

        </Button>

      }

    >

      <Typography.Paragraph type="secondary">

        三级角色：管理员 / 编辑 / 普通用户。密码永不回显；最后一个启用的管理员不可停用或降级。

      </Typography.Paragraph>



      <Space wrap style={{ marginBottom: 16 }}>

        <Input.Search

          allowClear

          placeholder="搜索用户名 / 邮箱"

          style={{ width: 240 }}

          value={query.q}

          onChange={(e) => {

            setPage(1);

            setQuery({ ...query, q: e.target.value });

          }}

        />

        <Select

          style={{ width: 140 }}

          value={query.role}

          onChange={(role) => {

            setPage(1);

            setQuery({ ...query, role });

          }}

          options={[

            { value: "", label: "全部角色" },

            { value: "admin", label: "管理员" },

            { value: "editor", label: "编辑" },

            { value: "user", label: "普通用户" },

          ]}

        />

        <Select

          style={{ width: 140 }}

          value={query.status}

          onChange={(status) => {

            setPage(1);

            setQuery({ ...query, status });

          }}

          options={[

            { value: "", label: "全部状态" },

            { value: "active", label: "启用" },

            { value: "disabled", label: "停用" },

          ]}

        />

      </Space>



      <DataTable

        columns={columns}

        rows={state.items}

        loading={state.loading}

        error={state.error}

        onRetry={load}

        empty="没有符合条件的用户"

        page={page}

        pageSize={20}

        total={state.total}

        onPageChange={setPage}

      />



      <FormModal

        title={editing ? `编辑用户 · ${editing.username}` : "新增用户"}

        open={modalOpen}

        onClose={() => setModalOpen(false)}

        onSubmit={submitForm}

        submitting={submitting}

        error={formError}

      >

        <Field label="用户名" required>

          <Input

            value={form.username}

            disabled={Boolean(editing)}

            onChange={(e) => setForm({ ...form, username: e.target.value })}

          />

        </Field>

        <Field label="邮箱" required>

          <Input

            type="email"

            value={form.email}

            onChange={(e) => setForm({ ...form, email: e.target.value })}

          />

        </Field>

        {!editing && (

          <Field label="初始密码" hint="至少 8 位，且同时包含字母与数字" required>

            <Input.Password

              value={form.password}

              onChange={(e) => setForm({ ...form, password: e.target.value })}

            />

          </Field>

        )}

        <Field label="角色">

          <Select

            value={form.role}

            onChange={(role) => setForm({ ...form, role })}

            options={[

              { value: "user", label: "普通用户" },

              { value: "editor", label: "编辑" },

              { value: "admin", label: "管理员" },

            ]}

          />

        </Field>

        <Field label="状态">

          <Select

            value={form.status}

            onChange={(status) => setForm({ ...form, status })}

            options={[

              { value: "active", label: "启用" },

              { value: "disabled", label: "停用" },

            ]}

          />

        </Field>

      </FormModal>

    </Card>

  );

}

