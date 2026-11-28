import { Alert, Form, Modal } from "antd";

/**
 * 表单弹窗：antd Modal + 纵向表单布局。
 *
 * 字段仍由各页面用受控组件自己管（沿用既有写法，不引入 Form 实例绑定），
 * `Field` 只负责标签与说明的排版，因此这里的 Form 不带 name/initialValues。
 */
export default function FormModal({
  title,
  open,
  onClose,
  onSubmit,
  submitting,
  error,
  children,
  submitText = "保存",
  width = 560,
}) {
  return (
    <Modal
      title={title}
      open={open}
      onCancel={onClose}
      onOk={onSubmit}
      okText={submitText}
      cancelText="取消"
      confirmLoading={submitting}
      mask={{ closable: !submitting }}
      destroyOnHidden
      width={width}
    >
      {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
      <Form layout="vertical" component="div">
        {children}
      </Form>
    </Modal>
  );
}

export function Field({ label, hint, children, required }) {
  return (
    <Form.Item label={label} extra={hint} required={required} style={{ marginBottom: 16 }}>
      {children}
    </Form.Item>
  );
}
