import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import {
  Alert, AutoComplete, Button, Checkbox, Form, Input, InputNumber, Select, Space, Typography,
} from "antd";
import { useEffect, useState } from "react";
import { saveBiblio } from "../../api/papers.js";
import { listJournals, listTags } from "../../api/board.js";
import MediaPicker from "../MediaPicker.jsx";
import { useToast } from "../Toast.jsx";

/**
 * 著录信息表单（Plan 07 BD-FA-01 · DDL v2）。
 *
 * 详情页的 8 项元数据表、eyebrow 徽标、作者行、摘要与要点、引用格式全部取自这里。
 *
 * DDL v2 起书目并进了 `papers`，标签 / 机构 / 作者进关联表，所以：
 * - **标签是多值的**（= 详情页关键词，同一个概念）。保存是整表重写，会替换建包时填的那个种子标签；
 * - **机构分主机构与脚注**：主机构决定左栏分面与机构热榜的归属，脚注是详情页作者上标对应的那几家；
 * - **作者展示串不用填**，由关联表按署名次序现拼。
 *
 * 期刊、标签、机构都可以现填现建（后端按名 upsert），不必先去字典页建一条再回来。
 * 保存**不改文章状态**：补一条 DOI 不该让已发布内容下架重审。
 *
 * v3（Plan 11）：字段对齐 202609《学术前沿论文必要字段标准》——中英标题分列、
 * 卷/期/页码分三格、补原文地址；顶部渲染后端给的 `completeness`（缺项会拦送审）。
 */

// 文献类型候选（标准 #22 举的例子 + 常见类型）；可自定义输入，不做闭集
const DOC_TYPES = ["研究论文", "综述", "会议论文", "快报", "数据论文", "评论"];

const Row = ({ children }) => (
  <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>{children}</div>
);

/** 著录齐备度提示：`missing` 会拦住送审，`warnings` 只是建议。 */
function Completeness({ data }) {
  if (!data) return null;
  const { missing = [], warnings = [] } = data;
  if (!missing.length && !warnings.length) {
    return (
      <Alert type="success" showIcon style={{ marginBottom: 16 }} message="著录已齐备，可提交送审" />
    );
  }
  return (
    <>
      {missing.length > 0 && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 12 }}
          message={`还差 ${missing.length} 项必填，补齐后才能送审`}
          description={missing.join("、")}
        />
      )}
      {warnings.length > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="以下项标准里是「建议填写」，不影响送审"
          description={warnings.join("；")}
        />
      )}
    </>
  );
}


export default function BiblioForm({ paperId, biblio, agency, completeness, onSaved, writable }) {
  const toast = useToast();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const [journals, setJournals] = useState([]);
  const [tags, setTags] = useState([]);

  useEffect(() => {
    listJournals().then(setJournals).catch(() => setJournals([]));
    listTags().then(setTags).catch(() => setTags([]));
  }, []);

  const initial = {
    titleZh: biblio?.titleZh || "",
    titleEn: biblio?.titleEn || "",
    category: biblio?.category || "",
    authorsList: biblio?.authorsList?.length ? biblio.authorsList : [],
    // 机构脚注：表单里只编辑机构名与上标，后端按名 upsert 到 organizations
    affiliations: biblio?.affiliations?.length ? biblio.affiliations : [],
    agency: agency || "",
    // keywordsEn 由后端保证与 keywords 下标对齐（缺译名处为 null）
    keywordPairs: (biblio?.keywords || []).map((name, i) => ({
      name,
      nameEn: biblio?.keywordsEn?.[i] || "",
    })),
    highlights: biblio?.highlights?.length ? biblio.highlights : [],
    abstractEn: biblio?.abstractEn || "",
    journalName: biblio?.journal?.name || "",
    volume: biblio?.volume || "",
    issue: biblio?.issue || "",
    pagesOrArticleNo: biblio?.pagesOrArticleNo || "",
    doi: biblio?.doi || "",
    pubYear: biblio?.pubYear ?? null,
    pubMonth: biblio?.pubMonth ?? null,
    docType: biblio?.docType || "",
    clcCode: biblio?.clcCode || "",
    language: biblio?.language || "",
    funding: biblio?.funding || "",
    sourceUrl: biblio?.sourceUrl || "",
    openAccess: Boolean(biblio?.openAccess),
    // 回填原始值（media:xxx），不是已解析的 URL —— 否则保存一次就把引用写成了死链接
    previewPath: biblio?.previewRef || "",
    previewVideo: biblio?.previewVideoRef || "",
    previewCaption: biblio?.previewCaption || "",
  };

  async function submit() {
    const values = form.getFieldsValue(true);
    setSaving(true);
    try {
      const { keywordPairs: _kwPairs, ...rest } = values;
      const payload = {
        ...rest,
        // docType 用 tags 模式（可自定义候选），拿到的是数组，落库是单值
        docType: Array.isArray(values.docType) ? values.docType[0] || "" : values.docType,
        keywords: (values.keywordPairs || [])
          .map((k) => ({ name: String(k?.name || "").trim(), nameEn: String(k?.nameEn || "").trim() }))
          .filter((k) => k.name),
        authorsList: (values.authorsList || []).filter((a) => a?.name?.trim()),
        affiliations: (values.affiliations || []).filter((a) => a?.text?.trim()),
        highlights: (values.highlights || []).filter((h) => h?.title?.trim()),
      };
      const detail = await saveBiblio(paperId, payload);
      toast.success("著录信息已保存");
      onSaved?.(detail);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Form form={form} layout="vertical" initialValues={initial} disabled={!writable} style={{ maxWidth: 960 }}>
      <Completeness data={completeness} />

      <Typography.Paragraph type="secondary">
        这些字段直接决定详情页的元数据表与引用格式。
        <strong>引用格式（GB/T 7714 / APA / MLA / BibTeX）由作者 + 英文标题 + 期刊 + 发表年现算</strong>，
        这四项缺任意一项，前台就只会提示「著录不完整」而不会拼出半句引用。
      </Typography.Paragraph>

      <Row>
        <Form.Item
          name="titleZh"
          label="中文标题"
          style={{ flex: "1 1 520px" }}
          extra="标准 #1：与英文原名分开保存；列表与详情主标题优先显示它"
        >
          <Input placeholder="人工智能在风机故障诊断中的应用综述" />
        </Form.Item>
      </Row>

      <Row>
        <Form.Item
          name="titleEn"
          label="英文标题"
          style={{ flex: "1 1 520px" }}
          extra="标准 #2：必须忠实于原论文"
        >
          <Input placeholder="Artificial Intelligence in Wind Turbine Fault Diagnosis…" />
        </Form.Item>
        <Form.Item name="category" label="学科分类" style={{ width: 220 }} extra="面包屑与徽标行显示">
          <Input placeholder="风机故障诊断与智能运维" />
        </Form.Item>
      </Row>

      <Row>
        <Form.Item
          name="journalName"
          label="来源期刊"
          style={{ flex: "1 1 360px" }}
          extra="库里没有的刊名会自动建一条期刊记录"
        >
          <AutoComplete
            options={journals.map((j) => ({ value: j.name }))}
            filterOption={(input, option) => option.value.toLowerCase().includes(input.toLowerCase())}
            placeholder="Renewable and Sustainable Energy Reviews"
          />
        </Form.Item>
        <Form.Item name="doi" label="DOI" style={{ width: 260 }}>
          <Input placeholder="10.1016/j.rser.2026.114872" />
        </Form.Item>
      </Row>

      {/* 标准 #12–#14：三项**分开保存**，不再是一格自由文本 ——
          引用格式直接读这三列，前台的「卷期页码」展示串由后端现算 */}
      <Row>
        <Form.Item name="volume" label="卷号" style={{ width: 140 }}>
          <Input placeholder="198" />
        </Form.Item>
        <Form.Item name="issue" label="期号" style={{ width: 160 }} extra="可填「增刊」等文本">
          <Input placeholder="3" />
        </Form.Item>
        <Form.Item
          name="pagesOrArticleNo"
          label="页码或文章号"
          style={{ width: 220 }}
          extra="电子刊填文章号，如 114872"
        >
          <Input placeholder="11248–11271 / 114872" />
        </Form.Item>
      </Row>

      <Row>
        <Form.Item name="pubYear" label="发表年" style={{ width: 140 }} extra="年份分面按它统计">
          <InputNumber min={1800} max={2200} style={{ width: "100%" }} />
        </Form.Item>
        <Form.Item name="pubMonth" label="发表月" style={{ width: 120 }}>
          <InputNumber min={1} max={12} style={{ width: "100%" }} />
        </Form.Item>
        {/* mode="tags" + maxCount=1：给候选但允许自定义 —— 值域会长，做成 ENUM 就得改 DDL */}
        <Form.Item name="docType" label="文献类型" style={{ width: 220 }} extra="标准 #22">
          <Select
            allowClear
            showSearch
            mode="tags"
            maxCount={1}
            placeholder="综述"
            options={DOC_TYPES.map((v) => ({ value: v, label: v }))}
          />
        </Form.Item>
        <Form.Item name="clcCode" label="中图分类号" style={{ width: 180 }}>
          <Input placeholder="TM614; TP181" />
        </Form.Item>
        <Form.Item name="language" label="语种" style={{ width: 200 }}>
          <Input placeholder="英文（提供中文全文译稿）" />
        </Form.Item>
        <Form.Item name="openAccess" label="开放获取" valuePropName="checked" style={{ width: 120 }}>
          <Checkbox>OA 徽标</Checkbox>
        </Form.Item>
      </Row>

      <Form.Item name="funding" label="基金项目" extra="标准 #21：保留项目名称与编号">
        <Input placeholder="国家自然科学基金（52277094）；国家重点研发计划（2024YFB2406700）" />
      </Form.Item>

      <Form.Item
        name="sourceUrl"
        label="原文地址"
        extra="标准 #23：与原文 PDF 至少有一个 —— 都没有的话前台不会出「阅读原文」入口"
      >
        <Input placeholder="https://doi.org/10.1016/j.rser.2026.114872" />
      </Form.Item>

      <Form.Item label="作者" extra="榜单行的作者串由这里按署名次序现拼，不用另填">
        <Form.List name="authorsList">
          {(fields, { add, remove }) => (
            <>
              {fields.map((field) => (
                <Space key={field.key} align="baseline" wrap style={{ marginBottom: 8 }}>
                  <Form.Item {...field} name={[field.name, "name"]} noStyle>
                    <Input placeholder="姓名" style={{ width: 170 }} />
                  </Form.Item>
                  <Form.Item {...field} name={[field.name, "nameEn"]} noStyle>
                    <Input placeholder="英文名 Fang Fang" style={{ width: 170 }} />
                  </Form.Item>
                  <Form.Item {...field} name={[field.name, "sup"]} noStyle>
                    <Input placeholder="机构上标 1,3" style={{ width: 130 }} />
                  </Form.Item>
                  <Form.Item {...field} name={[field.name, "initials"]} noStyle>
                    <Input placeholder="首字母 RJ" style={{ width: 110 }} />
                  </Form.Item>
                  <Form.Item {...field} name={[field.name, "affiliation"]} noStyle>
                    <Input placeholder="所属机构" style={{ width: 240 }} />
                  </Form.Item>
                  <Form.Item {...field} name={[field.name, "corr"]} valuePropName="checked" noStyle>
                    <Checkbox>通信作者</Checkbox>
                  </Form.Item>
                  <Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
                </Space>
              ))}
              <Button type="dashed" icon={<PlusOutlined />} onClick={() => add({ corr: false })}>
                添加作者
              </Button>
            </>
          )}
        </Form.List>
      </Form.Item>

      <Form.Item
        name="agency"
        label="主机构"
        extra="左栏机构分面与右栏机构热榜按它归属；一篇文献只能有一个（库上有唯一约束）"
      >
        <Input placeholder="华北电力大学" />
      </Form.Item>

      <Form.Item label="机构脚注" extra="上标与作者的「机构上标」对应，如 1 / 2 / 3；主机构会自动包含在内">
        <Form.List name="affiliations">
          {(fields, { add, remove }) => (
            <>
              {fields.map((field) => (
                <Space key={field.key} align="baseline" wrap style={{ marginBottom: 8 }}>
                  <Form.Item {...field} name={[field.name, "sup"]} noStyle>
                    <Input placeholder="上标" style={{ width: 80 }} />
                  </Form.Item>
                  <Form.Item {...field} name={[field.name, "text"]} noStyle>
                    <Input placeholder="华北电力大学 控制与计算机工程学院" style={{ width: 520 }} />
                  </Form.Item>
                  <Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
                </Space>
              ))}
              <Button type="dashed" icon={<PlusOutlined />} onClick={() => add()}>
                添加机构
              </Button>
            </>
          )}
        </Form.List>
      </Form.Item>

      {/* 标准 #19/#20：中英关键词**分开保存**。做成成对行而不是两个多选框 ——
          两个独立列表没法表达「哪个中文对应哪个英文」，靠下标对齐一删一加就错位。
          英文名落受控词表 keywords.name_en：同一个词在别的论文里也就有译名了 */}
      <Form.Item
        label="关键词"
        extra="同一个概念：左栏标签分面与详情页关键词云都用它。标准建议 3–8 个；保存是整表重写，库里没有的会自动建"
      >
        <Form.List name="keywordPairs">
          {(fields, { add, remove }) => (
            <>
              {fields.map((field) => (
                <Space key={field.key} align="baseline" wrap style={{ marginBottom: 8 }}>
                  <Form.Item {...field} name={[field.name, "name"]} noStyle>
                    <AutoComplete
                      options={tags.map((t) => ({
                        value: t.name,
                        label: `${t.name}（${t.paperCount}）`,
                      }))}
                      filterOption={(input, option) => option.value.includes(input)}
                      placeholder="中文关键词"
                      style={{ width: 220 }}
                    />
                  </Form.Item>
                  <Form.Item {...field} name={[field.name, "nameEn"]} noStyle>
                    <Input placeholder="英文关键词（可选）" style={{ width: 260 }} />
                  </Form.Item>
                  <Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
                </Space>
              ))}
              <Button type="dashed" icon={<PlusOutlined />} onClick={() => add()}>
                添加关键词
              </Button>
            </>
          )}
        </Form.List>
      </Form.Item>

      <Form.Item name="abstractEn" label="英文摘要" extra="中文摘要在「元数据」里的摘要字段">
        <Input.TextArea rows={4} />
      </Form.Item>

      <Form.Item label="研究要点" extra="详情页「摘要与要点」Tab 的宫格，建议 4–6 条">
        <Form.List name="highlights">
          {(fields, { add, remove }) => (
            <>
              {fields.map((field) => (
                <Space key={field.key} align="baseline" wrap style={{ marginBottom: 8 }}>
                  <Form.Item {...field} name={[field.name, "title"]} noStyle>
                    <Input placeholder="要点标题" style={{ width: 220 }} />
                  </Form.Item>
                  <Form.Item {...field} name={[field.name, "text"]} noStyle>
                    <Input.TextArea rows={2} placeholder="要点正文" style={{ width: 560 }} />
                  </Form.Item>
                  <Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
                </Space>
              ))}
              <Button type="dashed" icon={<PlusOutlined />} onClick={() => add()}>
                添加要点
              </Button>
            </>
          )}
        </Form.List>
      </Form.Item>

      <Row>
        <Form.Item name="previewPath" label="图文摘要图" style={{ flex: "1 1 320px" }} extra="详情页论文头右侧的大图；列表封面在「元数据」里设">
          <MediaPicker label="图文摘要图" />
        </Form.Item>
        <Form.Item name="previewCaption" label="图注" style={{ flex: "1 1 320px" }}>
          <Input placeholder="风力机故障诊断研究的关键词共现网络" />
        </Form.Item>
      </Row>

      <Form.Item name="previewVideo" label="摘要图关联视频"
        extra="可上传或选择公开视频，也可填写 MP4 / WebM / OGG 视频直链（不是视频网站页面链接）。设置后，点击详情页右侧摘要图即可播放；清空后恢复静态图片。">
        <MediaPicker label="关联视频" kind="video" />
      </Form.Item>

      {writable && (
        <Button type="primary" loading={saving} onClick={submit}>
          保存著录信息
        </Button>
      )}
    </Form>
  );
}
