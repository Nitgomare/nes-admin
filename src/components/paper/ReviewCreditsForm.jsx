import { useEffect, useState } from "react";

import { Alert, Button, Form, Input, Space, Typography } from "antd";

import { saveReviewCredits } from "../../api/papers.js";

import { useToast } from "../Toast.jsx";



const FIELDS = [

  ["responsibleEditor", "负责人", 128],

  ["firstReview", "一审", 128],

  ["secondReview", "二审", 128],

  ["finalReview", "三审", 128],

  ["source", "来源", 255],

  ["typesetter", "排版", 128],

  ["managingEditor", "责编", 128],

];



export default function ReviewCreditsForm({ paperId, credits, writable, onSaved, onDirtyChange, onEditReview }) {

  const [form] = Form.useForm();

  const [saving, setSaving] = useState(false);

  const [error, setError] = useState(null);

  const toast = useToast();



  useEffect(() => {

    form.setFieldsValue(Object.fromEntries(FIELDS.map(([key]) => [key, credits?.[key] || ""])));

  }, [paperId, credits, form]);



  async function save(values) {

    setSaving(true);

    setError(null);

    try {

      const payload = Object.fromEntries(FIELDS.map(([key]) => [key, (values[key] || "").trim()]));

      await saveReviewCredits(paperId, payload);

      onDirtyChange(false);

      toast.success("责任与审核信息已保存");

      onSaved();

    } catch (e) {

      setError(e.message);

    } finally {

      setSaving(false);

    }

  }



  return (

    <Space orientation="vertical" size={16} style={{ width: "100%" }}>

      <Button onClick={onEditReview}>编辑评述正文</Button>

      <Typography.Title level={5} style={{ margin: 0 }}>责任与审核信息</Typography.Title>

      <Alert type="info" showIcon title="请填写这篇平台评述的真实责任分工。姓名保持原样，留空不展示；此处维护署名，不执行审核通过操作。" />

      {error && <Alert type="error" showIcon title={error} />}

      <Form form={form} layout="vertical" onFinish={save} onValuesChange={() => onDirtyChange(true)} disabled={!writable || saving} style={{ maxWidth: 640 }}>

        {FIELDS.map(([key, label, maxLength]) => (

          <Form.Item key={key} name={key} label={label} rules={[{ max: maxLength, message: `最多 ${maxLength} 个字符` }]}>

            <Input maxLength={maxLength} placeholder={`请输入${label}（可留空）`} />

          </Form.Item>

        ))}

        {writable && <Button type="primary" htmlType="submit" loading={saving}>保存责任与审核信息</Button>}

      </Form>

    </Space>

  );

}

