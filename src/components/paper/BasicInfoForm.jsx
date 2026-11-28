import { Alert, Button, Form, Input, Select, Space, Typography } from "antd";
import { useState } from "react";
import { updatePaper } from "../../api/papers.js";
import MediaPicker from "../MediaPicker.jsx";
import { useToast } from "../Toast.jsx";

/**
 * 基本信息（Plan 12 F4）—— 编辑器的**第一个页签**，也是「从编辑开始」建包时的表单。
 *
 * 原先这些字段在右上角「元数据」按钮的 Modal 里（`PaperEditor` 的 `metaOpen`）。提成页签
 * 的理由不只是位置：Modal 里只有一个 `title`，服务层按语种把它分流进 `title_zh`/`title_en`，
 * 而「著录信息」页签是两个独立输入框 —— 同一件事两套口径。这里统一成**两个框**，
 * `PATCH /admin/papers` 本来就收 `title_zh` / `title_en`，不用改接口。
 *
 * 保存**不改论文状态、不升版本**（`update_metadata` 的语义）：换个封面不该让已发布内容
 * 下架重审。会下架的只有改产物本身（`save_content`）。
 *
 * `mode="create"` 时不落库，只把值交给父组件（`PaperCreate` 拿去调 `POST /admin/papers`）。
 */

// 综述类型：前台左栏类型分面用它，值域是小闭集但允许自定义（新类型不必先改代码）
export const PAPER_TYPES = ["技术", "运维", "市场", "并网", "政策"];

export function basicInfoOf(paper) {
  return {
    // biblio.titleZh / titleEn 是两列的原值；顶层 title 是现算的展示标题，不能回填
    title_zh: paper?.biblio?.titleZh || "",
    title_en: paper?.biblio?.titleEn || "",
    subtitle: paper?.subtitle || "",
    // Select 是 tags 模式，值必须是数组
    type: paper?.type ? [paper.type] : [],
    badge: paper?.badge || "",
    summary: paper?.summary || "",
    // coverRef 是未解析的原始值（可能是 media:xxx）；coverPath 已被后端解析成 URL，
    // 回填后者会把引用写成死链接
    cover_path: paper?.coverRef || "",
  };
}

const TITLE_HINT = "中文标题与英文标题至少填一个";

export default function BasicInfoForm({
  paperId,
  paper,
  writable = true,
  mode = "edit",
  submitText,
  onSaved,
  onSubmit,
  extra,
}) {
  const toast = useToast();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  async function save() {
    const values = form.getFieldsValue(true);
    const zh = (values.title_zh || "").trim();
    const en = (values.title_en || "").trim();
    if (!zh && !en) {
      setError(TITLE_HINT);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      // 空串而非 undefined：`update_metadata` 跳过 null/undefined，
      // 传空串才能真正清掉副标题这类可选字段。
      // type 用 tags 模式（给候选但允许自定义），拿到的是数组，落库是单值
      const payload = {
        ...values,
        title_zh: zh,
        title_en: en,
        type: Array.isArray(values.type) ? values.type[0] || "" : values.type || "",
      };
      if (mode === "create") await onSubmit?.(payload);
      else {
        await updatePaper(paperId, payload);
        toast.success("基本信息已保存");
        onSaved?.();
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={basicInfoOf(paper)}
      disabled={!writable}
      style={{ maxWidth: 960 }}
      onFinish={save}
    >
      {mode === "edit" ? (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 18 }}
          title="这一页只影响列表与卡片展示"
          description="作者 / 机构 / 期刊 / 卷期 / DOI / 关键词在「著录信息」页签。保存不改论文状态、不升版本 —— 换个封面不该让已发布内容下架重审。"
        />
      ) : (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 18 }}
          title="保存后会立刻建出一个空资料包（草稿）并拿到编号"
          description="之后每一步都是可断点续做的增量保存：先补著录信息，再到「文档与文件」逐件导入 8 件套；也可上传英文原文 PDF 后一键 AI 生成 7 项产物。"
        />
      )}

      {error && (
        <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} closable
          onClose={() => setError(null)} />
      )}

      <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
        <Form.Item
          name="title_zh"
          label="中文标题"
          style={{ flex: "1 1 420px" }}
          extra="标准 #1：与英文原名分开保存；列表与详情主标题优先显示它"
        >
          <Input placeholder="人工智能在风机故障诊断中的应用综述" />
        </Form.Item>
        <Form.Item
          name="title_en"
          label="英文标题"
          style={{ flex: "1 1 420px" }}
          extra={`标准 #2：必须忠实于原论文。${TITLE_HINT}`}
        >
          <Input placeholder="Artificial Intelligence in Wind Turbine Fault Diagnosis…" />
        </Form.Item>
      </div>

      <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
        <Form.Item name="subtitle" label="副标题" style={{ flex: "1 1 420px" }}>
          <Input placeholder="面向大模型时代的技术路线与工程落地" />
        </Form.Item>
        <Form.Item
          name="type"
          label="综述类型"
          style={{ width: 200 }}
          extra="前台左栏类型分面用它"
        >
          <Select
            allowClear
            showSearch
            mode="tags"
            maxCount={1}
            placeholder="未分类"
            options={PAPER_TYPES.map((t) => ({ value: t, label: t }))}
          />
        </Form.Item>
        <Form.Item name="badge" label="徽标" style={{ width: 160 }}>
          <Input placeholder="综述" />
        </Form.Item>
      </div>

      <Form.Item name="summary" label="摘要（中文）" extra="详情页「摘要与要点」与列表卡片摘要都取这里">
        <Input.TextArea rows={4} />
      </Form.Item>

      <Form.Item
        name="cover_path"
        label="封面图"
        extra="列表卡片封面；详情页右侧摘要图及点击播放的视频在「著录信息」里设置"
      >
        <MediaPicker label="封面图" />
      </Form.Item>

      {writable && (
        <Space wrap>
          <Button type="primary" loading={saving} onClick={save}>
            {submitText || (mode === "create" ? "创建并进入编辑" : "保存基本信息")}
          </Button>
          {extra}
        </Space>
      )}
      {mode === "edit" && (
        <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
          综述类型可自定义输入（不在候选里的直接敲进去即可）。
        </Typography.Paragraph>
      )}
    </Form>
  );
}
