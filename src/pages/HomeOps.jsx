import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import {
  Alert, Button, Card, Descriptions, Drawer, Form, Input, InputNumber, Modal, Select, Space,
  Switch, Tabs, Tag, Typography,
} from "antd";
import { useCallback, useEffect, useState } from "react";
import {
  getHomeDraft, getHomePreview, listHomeVersions, listPublishedPapers, makeHomePreview,
  publishHome, saveHomeDraft,
} from "../api/home.js";
import { can, useAuth } from "../app/AuthContext.jsx";
import MediaPicker from "../components/MediaPicker.jsx";
import ErrorRetry from "../components/state/ErrorRetry.jsx";
import Loading from "../components/state/Loading.jsx";
import { useToast } from "../components/Toast.jsx";

/**
 * 首页运营台（HOME-FE-05/06）。
 *
 * 首页六板块**全部内容**在这里编排，前台零硬编码：Hero 文案位 / 今日前沿精选位（只能挑已发布
 * 文献）/ Pulse 指标 / 前沿科技雷达 / 趋势与榜单 / 洞察卡 / CTA。
 *
 * 闭环：**草稿**（Editor+ 可存，随时改）→ **预览**（快照，可在前台带 `?preview=` 看）→
 * **发布**（Admin，version+1 后前台生效）→ **回滚**（Admin，把任一历史版本复制成新版本）。
 * 链接位受后端白名单校验：站内路径 `/x`、锚点 `#x` 放行，外链须由管理员配置域名。
 */

const WEB_URL = import.meta.env.VITE_WEB_URL || "http://localhost:5173";

const ICON_COLORS = [
  { value: "blue", label: "蓝" },
  { value: "cyan", label: "青" },
  { value: "green", label: "绿" },
  { value: "violet", label: "紫" },
];

const DIRECTIONS = [
  { value: "up", label: "上涨" },
  { value: "down", label: "下跌" },
  { value: "flat", label: "持平" },
];

const RANGE_TABS = [
  ["month", "近一月"],
  ["quarter", "近一季"],
  ["year", "近一年"],
];

const listToText = (arr) => (Array.isArray(arr) ? arr.join(", ") : "");
const textToList = (text, { numeric = false } = {}) =>
  String(text ?? "")
    .split(/[,，\s]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => (numeric ? Number(s) : s))
    .filter((v) => !numeric || Number.isFinite(v));

/** 序列型字段在表单里用逗号分隔文本编辑，出入口各转一次 */
function toForm(config) {
  const next = structuredClone(config);
  next.pulse.spark = listToText(next.pulse.spark);
  RANGE_TABS.forEach(([key]) => {
    const series = next.hotData.trend[key];
    series.years = listToText(series.years);
    series.wind = listToText(series.wind);
    series.solar = listToText(series.solar);
  });
  return next;
}

function fromForm(values) {
  const next = structuredClone(values);
  next.pulse.spark = textToList(next.pulse.spark, { numeric: true });
  RANGE_TABS.forEach(([key]) => {
    const series = next.hotData.trend[key];
    series.years = textToList(series.years);
    series.wind = textToList(series.wind, { numeric: true });
    series.solar = textToList(series.solar, { numeric: true });
  });
  return next;
}

/** 一排并列的字段（自动换行，窄屏堆叠） */
const Row = ({ children }) => (
  <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>{children}</div>
);

const Text = ({ name, label, hint, placeholder, width = 220 }) => (
  <Form.Item
    name={name}
    label={label}
    extra={hint}
    style={{ marginBottom: 14, flex: `1 1 ${width}px`, minWidth: width }}
  >
    <Input placeholder={placeholder} allowClear />
  </Form.Item>
);

/** 图片字段：可从素材库挑（存 `media:{id}`），也可手填站内路径/外链（Plan 06 FS-09） */
const ImageField = ({ name, label, hint }) => (
  <Form.Item name={name} label={label} extra={hint} style={{ marginBottom: 14 }}>
    <MediaPickerField label={label} />
  </Form.Item>
);

/** 桥接 antd Form 的受控接口（value/onChange）到 MediaPicker */
const MediaPickerField = ({ value, onChange, label }) => (
  <MediaPicker value={value} onChange={onChange} label={label} />
);

const Area = ({ name, label, hint, rows = 3, placeholder }) => (
  <Form.Item name={name} label={label} extra={hint} style={{ marginBottom: 14 }}>
    <Input.TextArea rows={rows} placeholder={placeholder} />
  </Form.Item>
);

/** Form.List 的统一外壳：一行一条，右侧删除，底部新增 */
function ListEditor({ name, label, hint, addText, empty, children }) {
  return (
    <Form.Item label={label} extra={hint} style={{ marginBottom: 14 }}>
      <Form.List name={name}>
        {(fields, { add, remove }) => (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {fields.map((field, index) => (
              <div key={field.key} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {children(field, index)}
                <Button
                  icon={<DeleteOutlined />}
                  onClick={() => remove(field.name)}
                  danger
                  aria-label="删除该条"
                />
              </div>
            ))}
            <Button type="dashed" icon={<PlusOutlined />} onClick={() => add(empty)} block>
              {addText}
            </Button>
          </div>
        )}
      </Form.List>
    </Form.Item>
  );
}

const Cell = ({ field, keyName, placeholder, width, children }) => (
  <Form.Item name={[field.name, keyName]} noStyle>
    {children || <Input placeholder={placeholder} style={{ width }} />}
  </Form.Item>
);

export default function HomeOps() {
  const toast = useToast();
  const { user } = useAuth();
  const canPublish = can(user, "home_ops", "publish");

  const [form] = Form.useForm();
  const [state, setState] = useState({ loading: true, error: null });
  // 表单用 initialValues 装配（而不是 setFieldsValue）：Form 未挂载时调 setFieldsValue
  // 会踩 antd 的 "useForm not connected" 告警；重新加载时靠 loadKey 重挂一次。
  const [initial, setInitial] = useState(null);
  const [loadKey, setLoadKey] = useState(0);
  const [meta, setMeta] = useState(null);
  const [links, setLinks] = useState(null);
  const [papers, setPapers] = useState([]);
  const [versions, setVersions] = useState([]);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(null);
  const [rollbackOpen, setRollbackOpen] = useState(false);
  const [rollbackTo, setRollbackTo] = useState(null);
  const [note, setNote] = useState("");

  const load = useCallback(() => {
    setState({ loading: true, error: null });
    Promise.all([getHomeDraft("draft"), listPublishedPapers(), listHomeVersions()])
      .then(([draft, page, vers]) => {
        setInitial(toForm(draft.config));
        setLoadKey((k) => k + 1);
        setMeta(draft.meta);
        setLinks(draft.links);
        setPapers(page.items || []);
        setVersions(vers || []);
        setDirty(false);
        setState({ loading: false, error: null });
      })
      .catch((e) => setState({ loading: false, error: e }));
  }, []);

  useEffect(load, [load]);

  // 未保存离开提醒（草稿是唯一编辑态，误关标签页就白改了）
  useEffect(() => {
    const guard = (e) => {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);

  const paperOptions = papers.map((a) => ({
    value: a.paper_id,
    label: `${a.title}（${a.paper_id}）`,
  }));

  async function save() {
    setSaving(true);
    try {
      const result = await saveHomeDraft(fromForm(form.getFieldsValue(true)), note || null);
      setMeta(result.meta);
      setDirty(false);
      const fresh = await getHomeDraft("draft");
      setLinks(fresh.links);
      toast.success("草稿已保存");
      return true;
    } catch (e) {
      toast.error(e.message);
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function openPreview() {
    if (dirty && !(await save())) return;
    setSaving(true);
    try {
      await makeHomePreview();
      setPreview(await getHomePreview("draft"));
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function doPublish() {
    if (dirty && !(await save())) return;
    setSaving(true);
    try {
      const result = await publishHome({ note: note || null });
      setMeta(result.meta);
      setVersions(await listHomeVersions());
      toast.success(`已发布 v${result.meta.version}，前台立即生效`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function doRollback() {
    setSaving(true);
    try {
      const result = await publishHome({ version: rollbackTo });
      setMeta(result.meta);
      setVersions(await listHomeVersions());
      setRollbackOpen(false);
      toast.success(`已回滚至 v${rollbackTo}（生成新版本 v${result.meta.version}）`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  if (state.loading) return <Loading label="加载首页配置…" />;
  if (state.error) return <ErrorRetry error={state.error} onRetry={load} />;

  const blocked = (links?.items || []).filter((i) => !i.allowed);

  return (
    <Card
      title="首页运营台"
      variant="borderless"
      extra={
        <Space wrap>
          <Tag color={meta?.liveVersion ? "blue" : "default"}>
            线上 v{meta?.liveVersion ?? 0}
          </Tag>
          <Tag color={dirty ? "orange" : "default"}>草稿 v{meta?.version} {dirty ? "未保存" : "已保存"}</Tag>
          <Button onClick={save} loading={saving}>保存草稿</Button>
          <Button onClick={openPreview} loading={saving}>生成预览</Button>
          {canPublish && (
            <>
              <Button type="primary" onClick={doPublish} loading={saving}>发布</Button>
              <Button onClick={() => setRollbackOpen(true)} disabled={versions.length < 2}>
                回滚
              </Button>
            </>
          )}
        </Space>
      }
    >
      <Typography.Paragraph type="secondary">
        首页六板块内容全部来自这里，前台不写死任何文案与数值。精选位只能挑<strong>已发布</strong>文献；
        指标、趋势与榜单的<strong>数值必须标来源与更新时间</strong>（禁止虚构，PRD 红线）。
        {canPublish ? "保存草稿后点「发布」对外生效。" : "编辑完成后点「生成预览」，由管理员发布。"}
      </Typography.Paragraph>

      {blocked.length > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title="以下链接位不在白名单内，保存会被拒绝"
          description={
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {blocked.map((i) => (
                <li key={i.field}>
                  {i.field}：{i.href} —— {i.hint}
                </li>
              ))}
            </ul>
          }
        />
      )}

      <Form
        key={loadKey}
        form={form}
        layout="vertical"
        initialValues={initial}
        onValuesChange={() => setDirty(true)}
        style={{ maxWidth: 960 }}
      >
        <Tabs
          items={[
            {
              key: "hero",
              label: "Hero 主视觉",
              children: (
                <>
                  <Text name={["hero", "eyebrow"]} label="Eyebrow 徽标" />
                  <Area
                    name={["hero", "title"]}
                    label="主标题"
                    rows={2}
                    hint="回车换行；用 *星号* 包住的文字渲染为渐变强调，如「看见能源技术的↵*下一站*」"
                  />
                  <Area name={["hero", "subtitle"]} label="副标题" rows={2} hint="回车换行" />
                  <Row>
                    <Text name={["hero", "primaryCta", "text"]} label="主 CTA 文案" />
                    <Text
                      name={["hero", "primaryCta", "href"]}
                      label="主 CTA 链接"
                      hint="站内路径如 /papers"
                    />
                  </Row>
                  <Row>
                    <Text name={["hero", "secondaryCta", "text"]} label="次 CTA 文案" />
                    <Text
                      name={["hero", "secondaryCta", "href"]}
                      label="次 CTA 锚点"
                      hint="如 #data 定位到热点数据"
                    />
                  </Row>
                  <ListEditor
                    name={["hero", "trust"]}
                    label="信任行"
                    hint="如「2,680+ 精选研究」；数值须可溯，不要写臆测数字"
                    addText="新增信任项"
                    empty={{ value: "", label: "" }}
                  >
                    {(field) => (
                      <>
                        <Cell field={field} keyName="value" placeholder="数值，如 2,680+" width={180} />
                        <Cell field={field} keyName="label" placeholder="标签，如 精选研究" width={240} />
                      </>
                    )}
                  </ListEditor>
                </>
              ),
            },
            {
              key: "featured",
              label: "今日科技前沿",
              children: (
                <>
                  <Alert
                    type="info"
                    showIcon
                    style={{ marginBottom: 16 }}
                    title="「今日更新 N 条」由当日新发布文献实时计算，不在此配置；为 0 时前台显示「今日暂无更新」。"
                  />
                  <Form.Item
                    name={["featured", "autoFill"]}
                    label="精选位不足时自动回填"
                    valuePropName="checked"
                    extra="开启后：人工编排优先，空位或文献被下架时按「最新已发布」补齐，首页不出现死链"
                    style={{ marginBottom: 14 }}
                  >
                    <Switch />
                  </Form.Item>
                  <Form.Item
                    name={["featured", "lead", "paperId"]}
                    label="头条文献"
                    extra="只列已发布论文；留空则由回填规则决定"
                    style={{ marginBottom: 14 }}
                  >
                    <Select
                      allowClear
                      showSearch
                      optionFilterProp="label"
                      placeholder="选择已发布论文"
                      options={paperOptions}
                    />
                  </Form.Item>
                  <Row>
                    <Text name={["featured", "lead", "badge"]} label="头条角标" placeholder="突破性进展" />
                    <Text
                      name={["featured", "lead", "category"]}
                      label="头条分类文案"
                      hint="留空则取文献标签/类型"
                    />
                  </Row>
                  <ImageField
                    name={["featured", "lead", "coverUrl"]}
                    label="头条封面图"
                    hint="留空则用文献自带封面；从素材库选图后换图无需改代码"
                  />
                  <ListEditor
                    name={["featured", "minis"]}
                    label="Mini 信号位"
                    hint="设计基线为 2 条；同样只能选已发布论文"
                    addText="新增 Mini 位"
                    empty={{ paperId: "", iconColor: "cyan" }}
                  >
                    {(field) => (
                      <>
                        <Cell field={field} keyName="paperId">
                          <Select
                            allowClear
                            showSearch
                            optionFilterProp="label"
                            placeholder="选择已发布论文"
                            options={paperOptions}
                            style={{ width: 420 }}
                          />
                        </Cell>
                        <Cell field={field} keyName="iconColor">
                          <Select options={ICON_COLORS} style={{ width: 100 }} />
                        </Cell>
                      </>
                    )}
                  </ListEditor>
                </>
              ),
            },
            {
              key: "pulse",
              label: "全球新能源脉搏",
              children: (
                <>
                  <Row>
                    <Text
                      name={["pulse", "updatedAt"]}
                      label="数据更新至"
                      hint="必填，前台原样展示，如 2026-08-19 10:30"
                    />
                    <Text
                      name={["pulse", "source"]}
                      label="数据来源"
                      hint="必填，如 IRENA 2026 装机统计"
                    />
                  </Row>
                  <ListEditor
                    name={["pulse", "items"]}
                    label="指标项"
                    hint="数值留空时前台灰显「暂无」，不要填占位数字"
                    addText="新增指标"
                    empty={{ name: "", value: "", unit: "", delta: "", direction: "up" }}
                  >
                    {(field) => (
                      <>
                        <Cell field={field} keyName="name" placeholder="指标名" width={170} />
                        <Cell field={field} keyName="value" placeholder="数值" width={110} />
                        <Cell field={field} keyName="unit" placeholder="单位" width={90} />
                        <Cell field={field} keyName="delta" placeholder="涨跌，如 ↑ 12.4%" width={130} />
                        <Cell field={field} keyName="direction">
                          <Select options={DIRECTIONS} style={{ width: 100 }} />
                        </Cell>
                      </>
                    )}
                  </ListEditor>
                  <Text
                    name={["pulse", "spark"]}
                    label="火花条序列"
                    hint="0–100 的相对高度，逗号分隔，如 36, 54, 42, 69"
                  />
                </>
              ),
            },
            {
              key: "radar",
              label: "前沿科技雷达",
              children: (
                <>
                  <Row>
                    <Text name={["radar", "kicker"]} label="板块 Kicker" />
                    <Text name={["radar", "title"]} label="板块标题" />
                  </Row>
                  <Text name={["radar", "subtitle"]} label="板块副标题" />
                  <Row>
                    <Text name={["radar", "moreText"]} label="「查看全部」文案" />
                    <Text name={["radar", "moreHref"]} label="「查看全部」链接" hint="默认 /papers" />
                    <Text
                      name={["radar", "moreTag"]}
                      label="预筛标签"
                      hint="填了会带 ?tag= 进入学术前沿"
                    />
                  </Row>
                  <Typography.Title level={5}>Featured 卡（唯一）</Typography.Title>
                  <Row>
                    <Text name={["radar", "featured", "category"]} label="分类" />
                    <Text name={["radar", "featured", "badge"]} label="角标" />
                    <Form.Item
                      name={["radar", "featured", "trl"]}
                      label="技术成熟度 TRL"
                      extra="0–9，0 表示不展示"
                      style={{ marginBottom: 14 }}
                    >
                      <InputNumber min={0} max={9} />
                    </Form.Item>
                  </Row>
                  <Area name={["radar", "featured", "title"]} label="标题" rows={2} hint="回车换行" />
                  <Area name={["radar", "featured", "desc"]} label="描述" rows={2} />
                  <ImageField name={["radar", "featured", "imageUrl"]} label="配图" />
                  <ListEditor
                    name={["radar", "compacts"]}
                    label="Compact 卡"
                    hint="设计基线为 3 张；热度与涨幅须有来源支撑"
                    addText="新增 Compact 卡"
                    empty={{ no: 0, iconColor: "blue", category: "", title: "", desc: "", heat: "", delta: "" }}
                  >
                    {(field) => (
                      <>
                        <Cell field={field} keyName="no">
                          <InputNumber min={0} max={99} placeholder="序" style={{ width: 70 }} />
                        </Cell>
                        <Cell field={field} keyName="iconColor">
                          <Select options={ICON_COLORS} style={{ width: 90 }} />
                        </Cell>
                        <Cell field={field} keyName="category" placeholder="分类" width={130} />
                        <Cell field={field} keyName="title" placeholder="标题" width={170} />
                        <Cell field={field} keyName="desc" placeholder="描述" width={230} />
                        <Cell field={field} keyName="heat" placeholder="热度 9.6" width={110} />
                        <Cell field={field} keyName="delta" placeholder="↗ 18%" width={90} />
                      </>
                    )}
                  </ListEditor>
                </>
              ),
            },
            {
              key: "hotData",
              label: "热点数据透视",
              children: (
                <>
                  <Row>
                    <Text name={["hotData", "kicker"]} label="板块 Kicker" />
                    <Text name={["hotData", "title"]} label="板块标题" />
                  </Row>
                  <Text name={["hotData", "subtitle"]} label="板块副标题" />

                  <Typography.Title level={5}>趋势图（三个时间范围各一套）</Typography.Title>
                  <Tabs
                    type="card"
                    items={RANGE_TABS.map(([key, label]) => ({
                      key,
                      label,
                      children: (
                        <>
                          <Row>
                            <Text name={["hotData", "trend", key, "title"]} label="卡片标题" />
                            <Text name={["hotData", "trend", key, "subtitle"]} label="卡片小标题" />
                            <Text name={["hotData", "trend", key, "unit"]} label="单位" />
                          </Row>
                          <Text
                            name={["hotData", "trend", key, "source"]}
                            label="数据来源"
                            hint="必填，前台会在图下标注"
                          />
                          <Text
                            name={["hotData", "trend", key, "years"]}
                            label="横轴刻度"
                            hint="逗号分隔，如 2021, 2022, 2023；留空则前台提示「该周期暂无数据」"
                          />
                          <Row>
                            <Text
                              name={["hotData", "trend", key, "wind"]}
                              label="风电序列"
                              hint="逗号分隔数值，条数与刻度一致"
                            />
                            <Text
                              name={["hotData", "trend", key, "solar"]}
                              label="光伏序列"
                              hint="逗号分隔数值"
                            />
                          </Row>
                          <Row>
                            <Text name={["hotData", "trend", key, "note", "label"]} label="注解标签" />
                            <Text name={["hotData", "trend", key, "note", "value"]} label="注解数值" />
                            <Text name={["hotData", "trend", key, "note", "yoy"]} label="注解同比" />
                          </Row>
                        </>
                      ),
                    }))}
                  />

                  <Row>
                    <Text name={["hotData", "rankingSubtitle"]} label="榜单小标题" />
                    <Text name={["hotData", "rankingTitle"]} label="榜单标题" />
                  </Row>
                  <ListEditor
                    name={["hotData", "ranking"]}
                    label="技术关注度榜"
                    hint="热度 0–100 决定进度条长度"
                    addText="新增榜单项"
                    empty={{ rank: 0, name: "", heat: 0, delta: "" }}
                  >
                    {(field) => (
                      <>
                        <Cell field={field} keyName="rank">
                          <InputNumber min={0} max={99} placeholder="名次" style={{ width: 80 }} />
                        </Cell>
                        <Cell field={field} keyName="name" placeholder="技术名称" width={260} />
                        <Cell field={field} keyName="heat">
                          <InputNumber min={0} max={100} step={0.1} placeholder="热度" style={{ width: 110 }} />
                        </Cell>
                        <Cell field={field} keyName="delta" placeholder="↗ 24%" width={110} />
                      </>
                    )}
                  </ListEditor>

                  <Typography.Title level={5}>奇点洞察卡</Typography.Title>
                  <Row>
                    <Text name={["hotData", "insight", "label"]} label="标签" />
                    <Text name={["hotData", "insight", "bigStat"]} label="大数字" />
                  </Row>
                  <Area name={["hotData", "insight", "title"]} label="结论标题" rows={2} hint="回车换行" />
                  <Area name={["hotData", "insight", "desc"]} label="说明" rows={2} hint="回车换行" />
                  <Area name={["hotData", "insight", "footnote"]} label="大数字注脚" rows={2} />
                  <Row>
                    <Text name={["hotData", "insight", "linkText"]} label="链接文案" />
                    <Text
                      name={["hotData", "insight", "href"]}
                      label="深度分析链接"
                      hint="指向平台内页面，如 /papers?tag=储能"
                    />
                  </Row>
                </>
              ),
            },
            {
              key: "cta",
              label: "CTA",
              children: (
                <>
                  <Row>
                    <Text name={["cta", "kicker"]} label="Kicker" />
                    <Text name={["cta", "title"]} label="标题" />
                  </Row>
                  <Area name={["cta", "subtitle"]} label="副标题" rows={2} />
                  <Row>
                    <Text name={["cta", "button", "text"]} label="按钮文案" />
                    <Text name={["cta", "button", "href"]} label="按钮链接" hint="如 /wind" />
                  </Row>
                </>
              ),
            },
          ]}
        />

        <Form.Item label="本次变更说明" extra="写清改了什么，会记进版本记录与审计日志">
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="如：8 月运营版 —— 换头条 + 更新装机趋势"
            maxLength={255}
          />
        </Form.Item>
      </Form>

      <Drawer
        title="预览 · 草稿渲染结果"
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        size="large"
        destroyOnHidden
        extra={
          <Button
            type="primary"
            href={`${WEB_URL}/?preview=draft`}
            target="_blank"
            rel="noreferrer"
          >
            在前台打开
          </Button>
        }
      >
        {preview && (
          <>
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
              title="预览快照已生成，仅 editor/admin 可见；前台需用同账号登录后带 ?preview=draft 访问。"
            />
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label="草稿版本">v{preview.version}</Descriptions.Item>
              <Descriptions.Item label="今日更新数">
                {preview.todayCount > 0 ? `${preview.todayCount} 条` : "今日暂无更新"}
              </Descriptions.Item>
              <Descriptions.Item label="Hero 标题">
                {preview.hero.title.replace(/\*/g, "").replace(/\n/g, " ")}
              </Descriptions.Item>
              <Descriptions.Item label="头条精选">
                {preview.featured.lead
                  ? `${preview.featured.lead.title}（${preview.featured.lead.paperId}）`
                  : "暂无（前台显示空态）"}
              </Descriptions.Item>
              <Descriptions.Item label="Mini 信号">
                {preview.featured.minis.length
                  ? preview.featured.minis.map((m) => m.title).join(" / ")
                  : "无"}
              </Descriptions.Item>
              <Descriptions.Item label="Pulse">
                {`更新至 ${preview.pulse.updatedAt || "未填"} · ${
                  preview.pulse.items.filter((i) => i.value).length
                }/${preview.pulse.items.length} 项有数值`}
              </Descriptions.Item>
              <Descriptions.Item label="雷达">
                {`Featured：${preview.radar.featured.title || "未配置"} · Compact ${
                  preview.radar.compacts.length
                } 张`}
              </Descriptions.Item>
              <Descriptions.Item label="趋势">
                {RANGE_TABS.map(([key, label]) => {
                  const s = preview.hotData.trend[key];
                  return `${label} ${s.empty ? "暂无数据" : `${s.years.length} 个刻度`}`;
                }).join(" · ")}
              </Descriptions.Item>
              <Descriptions.Item label="榜单">
                {preview.hotData.ranking.length} 条
              </Descriptions.Item>
              <Descriptions.Item label="CTA">
                {`${preview.cta.button.text || "未配置"} → ${preview.cta.button.href || "—"}`}
              </Descriptions.Item>
            </Descriptions>
          </>
        )}
      </Drawer>

      <Modal
        title="回滚首页配置"
        open={rollbackOpen}
        onCancel={() => setRollbackOpen(false)}
        onOk={doRollback}
        okText="确认回滚"
        cancelText="取消"
        okButtonProps={{ disabled: !rollbackTo, loading: saving }}
      >
        <Typography.Paragraph type="secondary">
          回滚会把所选历史版本的内容**复制成一个新版本**并立即生效，历史记录不会被删除，可以再滚回来。
        </Typography.Paragraph>
        <Select
          style={{ width: "100%" }}
          placeholder="选择要回滚到的版本"
          value={rollbackTo}
          onChange={setRollbackTo}
          options={versions.map((v) => ({
            value: v.version,
            label: `v${v.version}${v.is_live ? "（当前生效）" : ""} · ${v.author || "—"} · ${
              v.note || "无说明"
            }`,
            disabled: v.is_live,
          }))}
        />
      </Modal>
    </Card>
  );
}
