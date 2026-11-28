import { Alert, Button, Card, Descriptions, Form, Input, Space } from "antd";

import { useState } from "react";

import { changePassword } from "../api/auth.js";

import { ROLE_LABEL, useAuth } from "../app/AuthContext.jsx";

import { useToast } from "../components/Toast.jsx";



export default function Profile() {

  const { user, signOut } = useAuth();

  const toast = useToast();

  const [error, setError] = useState(null);

  const [busy, setBusy] = useState(false);



  async function submit({ old_password, new_password, confirm }) {

    setError(null);

    if (new_password !== confirm) {

      setError("两次输入的新密码不一致");

      return;

    }

    setBusy(true);

    try {

      const message = await changePassword(old_password, new_password);

      toast.success(message || "密码已更新，请重新登录");

      await signOut();

      location.href = "/login";

    } catch (err) {

      setError(err.message);

    } finally {

      setBusy(false);

    }

  }



  return (

    <Space orientation="vertical" size={16} style={{ width: "100%", maxWidth: 560 }}>

      <Card title="我的账号" variant="borderless">

        <Descriptions column={1} size="small">

          <Descriptions.Item label="用户名">{user?.username}</Descriptions.Item>

          <Descriptions.Item label="邮箱">{user?.email}</Descriptions.Item>

          <Descriptions.Item label="角色">{ROLE_LABEL[user?.role] || user?.role}</Descriptions.Item>

        </Descriptions>

      </Card>



      <Card title="修改密码" variant="borderless">

        {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}

        <Form layout="vertical" onFinish={submit} requiredMark={false}>

          <Form.Item label="原密码" name="old_password" rules={[{ required: true, message: "请输入原密码" }]}>

            <Input.Password autoComplete="current-password" />

          </Form.Item>

          <Form.Item

            label="新密码"

            name="new_password"

            extra="至少 8 位，且同时包含字母与数字"

            rules={[{ required: true, message: "请输入新密码" }]}

          >

            <Input.Password autoComplete="new-password" />

          </Form.Item>

          <Form.Item label="确认新密码" name="confirm" rules={[{ required: true, message: "请再次输入新密码" }]}>

            <Input.Password autoComplete="new-password" />

          </Form.Item>

          <Button type="primary" htmlType="submit" loading={busy}>

            保存并重新登录

          </Button>

        </Form>

      </Card>

    </Space>

  );

}

