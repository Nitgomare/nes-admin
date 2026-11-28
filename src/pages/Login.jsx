import { LockOutlined, UserOutlined } from "@ant-design/icons";

import { Alert, Button, Card, Form, Input, Typography } from "antd";

import { useEffect, useState } from "react";

import { useNavigate, useSearchParams } from "react-router-dom";

import { getToken } from "../api/client.js";

import { useAuth } from "../app/AuthContext.jsx";

import { version as appVersion } from "../../package.json";



export default function Login() {

  const { signIn, user } = useAuth();

  const navigate = useNavigate();

  const [params] = useSearchParams();

  const redirect = params.get("redirect") || "/";



  const [error, setError] = useState(null);

  const [submitting, setSubmitting] = useState(false);



  useEffect(() => {

    if (user && getToken()) navigate(redirect, { replace: true });

  }, [user, redirect, navigate]);



  async function submit({ username, password }) {

    setError(null);

    setSubmitting(true);

    try {

      await signIn(username.trim(), password);

      navigate(redirect, { replace: true });

    } catch (err) {

      // 凭证错误(401) / 锁定(423) / 停用(403) 分别给出可行动的提示

      if (err.status === 423) setError(err.message || "登录失败次数过多，账号已临时锁定，请稍后再试");

      else if (err.status === 403) setError(err.message || "账号已停用，请联系管理员");

      else if (err.status === 401) setError("用户名或密码错误");

      else setError(err.message || "登录失败，请稍后重试");

    } finally {

      setSubmitting(false);

    }

  }



  return (

    <div className="login-page">

      <Card className="login-card" variant="borderless">

        <div className="brand login-brand">

          <span className="brand-orb"><span className="brand-wave" /></span>

          <span className="brand-text"><span className="brand-name">新能源奇点</span><small className="brand-version">v{appVersion}</small><span className="brand-caption">后台管理</span></span>

        </div>

        <Typography.Title level={4} style={{ marginTop: 4 }}>

          后台登录

        </Typography.Title>



        {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}



        <Form layout="vertical" onFinish={submit} requiredMark={false} autoComplete="on">

          <Form.Item

            label="用户名 / 邮箱"

            name="username"

            rules={[{ required: true, message: "请输入用户名或邮箱" }]}

          >

            <Input prefix={<UserOutlined />} size="large" autoComplete="username" autoFocus />

          </Form.Item>

          <Form.Item label="密码" name="password" rules={[{ required: true, message: "请输入密码" }]}>

            <Input.Password prefix={<LockOutlined />} size="large" autoComplete="current-password" />

          </Form.Item>

          <Button type="primary" size="large" block htmlType="submit" loading={submitting}>

            登录

          </Button>

        </Form>



        <Typography.Paragraph type="secondary" style={{ marginTop: 14, fontSize: 12 }}>

          仅授权账号可进入后台；连续失败 5 次将临时锁定 10 分钟。

        </Typography.Paragraph>

      </Card>

    </div>

  );

}

