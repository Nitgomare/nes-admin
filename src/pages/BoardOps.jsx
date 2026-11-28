import { DeleteOutlined, PlusOutlined, UploadOutlined } from "@ant-design/icons";
import {
  Alert, Button, Card, Checkbox, Descriptions, Drawer, Form, Input, InputNumber, Modal, Select,
  Space, Table, Tabs, Tag, Typography, Upload,
} from "antd";
import { useCallback, useEffect, useState } from "react";
import {
  METRICS_CSV_TEMPLATE, getBoardDraft, getBoardPreview, importMetrics, listBoardVersions,
  makeBoardPreview, publishBoard, refreshRanks, saveBoardDraft,
} from "../api/board.js";
import { can, useAuth } from "../app/AuthContext.jsx";
import ErrorRetry from "../components/state/ErrorRetry.jsx";
import Loading from "../components/state/Loading.jsx";
import { useToast } from "../components/Toast.jsx";

/**
 * 学术前沿榜单运营台（Plan 07 BD-FA-06 / BD-FA-08）。
 *
 * 闭环与首页运营台完全一致：**草稿**（Editor+）→ **预览**（快照）→ **发布**（Admin，
 * version+1 后前台生效）→ **回滚**（把任一历史版本复制成新版本）。
 *
 * 与首页运营台的关键差别：**这里配不了指标数值**。脉搏条的四个数字由后端从库里聚合，
 * 运营只能配文案与单位；热榜、类型分布同理。要改数字请去文献的「指标与榜位」或用
 * 下面的 CSV 批量导入——每条都必须带来源（PRD §1.4 禁虚构）。
 */

const WINDOW_OPTIONS = [
  { value: "m1", label: "近一月" },
  { value: "q1", label: "近一季" },
  { value: "y1", label: "近一年" },
  { value: "all", label: "累计" },
];

const PULSE_KEYS = [
  { value: "papers", label: "已收录综述（聚合）" },
  { value: "agencies", label: "覆盖研究机构（聚合）" },
  { value: "downloads", label: "累计下载（聚合）" },
  { value: "monthly", label: "本月新增（聚合）" },
];

const Row = ({ children }) => (
  <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>{children}</div>
);

export default function BoardOps() {
  const toast = useToast();
  const { user } = useAuth();
  const canPublish = can(user, "board_ops", "publish");

  const [form] = Form.useForm();
  const [state, setState] = useState({ loading: true, error: null });
  const [initial, setInitial] = useState(null);
  const [loadKey, setLoadKey] = useState(0);
  const [meta, setMeta] = useState(null);
  const [versions, setVersions] = useState([]);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(null);
  const [rollbackOpen, setRollbackOpen] = useState(false);
  const [rollbackTo, setRollbackTo] = useState(null);
  const [note, setNote] = useState("");
  const [importWindow, setImportWindow] = useState("m1");
  const [rankBy, setRankBy] = useState("heat");

  const load = useCallback(() => {
    setState({ loading: true, error: null });
    Promise.all([getBoardDraft("draft"), listBoardVersions()])
      .then(([draft, vers]) => {
        setInitial(draft.config);
        setLoadKey((k) => k + 1);
        setMeta(draft.meta);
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

  async function save() {
    setSaving(true);
    try {
      const result = await saveBoardDraft(form.getFieldsValue(true), note || null);
      setMeta(result.meta);
      setDirty(false);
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
      await makeBoardPreview();
      setPreview(await getBoardPreview("draft"));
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
      const result = await publishBoard({ note: note || null });
      setMeta(result.meta);
      setVersions(await listBoardVersions());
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
      const result = await publishBoard({ version: rollbackTo });
      setMeta(result.meta);
      setVersions(await listBoardVersions());
      setRollbackOpen(false);
      toast.success(`已回滚至 v${rollbackTo}（生成新版本 v${result.meta.version}）`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function doImportMetrics(file) {
    setSaving(true);
    try {
      const result = await importMetrics(file, importWindow);
      toast.success(`已导入 ${result.imported} 条指标（${result.window}）`);
    } catch (e) {
      // 后端是「全行校验通过才写」，失败明细在 data.errors 里
      const rows = e.data?.errors || [];
      toast.error(
        rows.length
          ? `${e.message}；首条：第 ${rows[0].line} 行 ${rows[0].reason}`
          : e.message
      );
    } finally {
      setSaving(false);
    }
    return false; // 阻止 antd 自动上传
  }

  async function doRefreshRanks() {
    setSaving(true);
    try {
      const result = await refreshRanks(importWindow, rankBy);
      toast.success(`已按${rankBy === "heat" ? "引用热度" : rankBy === "downloads" ? "下载量" : "被引频次"}重排 ${result.ranked} 条榜位`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  function downloadTemplate() {
    const url = URL.createObjectURL(
      new Blob(["﻿" + METRICS_CSV_TEMPLATE], { type: "text/csv;charset=utf-8" })
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "指标导入模板.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  if (state.loading) return <Loading label="加载榜单配置…" />;
  if (state.error) return <ErrorRetry error={state.error} onRetry={load} />;

  return (
    <Card
      title="学术前沿榜单运营"
      variant="borderless"
      extra={
        <Space wrap>
          <Tag color={meta?.liveVersion ? "blue" : "default"}>线上 v{meta?.liveVersion ?? 0}</Tag>
          <Tag color={dirty ? "orange" : "default"}>
            草稿 v{meta?.version} {dirty ? "未保存" : "已保存"}
          </Tag>
          <Button onClick={save} loading={saving}>
            保存草稿
          </Button>
          <Button onClick={openPreview} loading={saving}>
            生成预览
          </Button>
          {canPublish && (
            <>
              <Button type="primary" onClick={doPublish} loading={saving}>
                发布
              </Button>
              <Button onClick={() => setRollbackOpen(true)} disabled={versions.length < 2}>
                回滚
              </Button>
            </>
          )}
        </Space>
      }
    >
      <Typography.Paragraph type="secondary">
        榜单页的页头文案、周期档位、脉搏条口径、洞察卡与订阅开关在这里编排。
        <strong>数值不在这里配</strong>——脉搏与热榜的数字全部由后端从库里聚合，运营改不了；
        要改文献的榜位与指标请到文献的「指标与榜位」，或用本页的 CSV 批量导入。
      </Typography.Paragraph>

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
              key: "head",
              label: "页头与周期",
              children: (
                <>
                  <Row>
                    <Form.Item name={["head", "kicker"]} label="Kicker" style={{ width: 220 }}>
                      <Input placeholder="REVIEW RANKING" />
                    </Form.Item>
                    <Form.Item name={["head", "flag"]} label="标题徽标" style={{ width: 140 }}>
                      <Input placeholder="TOP" />
                    </Form.Item>
                    <Form.Item name={["head", "title"]} label="标题" style={{ flex: "1 1 260px" }}>
                      <Input placeholder="风电综述排行榜" />
                    </Form.Item>
                  </Row>
                  <Form.Item name={["head", "note"]} label="说明文案">
                    <Input placeholder="按引用热度、下载与被引追踪高影响力研究，每日 06:00 更新" />
                  </Form.Item>

                  <Alert
                    type="warning"
                    showIcon
                    style={{ marginBottom: 16 }}
                    title="没有指标数据的周期档请保持关闭"
                    description="开着但没数据，前台点了会看到空榜单——那比少一个档位更糟。灌完对应窗口的指标再打开。"
                  />
                  <Form.Item label="周期档位">
                    <Form.List name="windows">
                      {(fields) => (
                        <>
                          {fields.map((field, i) => (
                            <Space key={field.key} align="baseline" style={{ marginBottom: 8 }}>
                              <Form.Item {...field} name={[field.name, "key"]} noStyle>
                                <Select options={WINDOW_OPTIONS} style={{ width: 140 }} disabled />
                              </Form.Item>
                              <Form.Item {...field} name={[field.name, "label"]} noStyle>
                                <Input placeholder="显示文案" style={{ width: 160 }} />
                              </Form.Item>
                              <Form.Item
                                {...field}
                                name={[field.name, "enabled"]}
                                valuePropName="checked"
                                noStyle
                              >
                                <Checkbox>启用{i === 0 ? "（默认档）" : ""}</Checkbox>
                              </Form.Item>
                            </Space>
                          ))}
                        </>
                      )}
                    </Form.List>
                  </Form.Item>
                </>
              ),
            },
            {
              key: "pulse",
              label: "脉搏统计带",
              children: (
                <>
                  <Alert
                    type="info"
                    showIcon
                    style={{ marginBottom: 16 }}
                    title="数值由后端聚合，这里只配文案"
                    description="已收录综述 / 覆盖机构 / 累计下载 / 本月新增四项都是实时算的。某一项聚合不出数（例如全站还没有下载埋点），前台会直接少这一格，不会显示 0。"
                  />
                  <Form.Item name={["pulse", "source"]} label="口径说明" extra="显示在「更新至 …」后面">
                    <Input placeholder="平台统计" />
                  </Form.Item>
                  <Form.Item label="统计格">
                    <Form.List name={["pulse", "items"]}>
                      {(fields, { add, remove }) => (
                        <>
                          {fields.map((field) => (
                            <Space key={field.key} align="baseline" wrap style={{ marginBottom: 8 }}>
                              <Form.Item {...field} name={[field.name, "key"]} noStyle>
                                <Select options={PULSE_KEYS} style={{ width: 220 }} />
                              </Form.Item>
                              <Form.Item {...field} name={[field.name, "label"]} noStyle>
                                <Input placeholder="显示标签" style={{ width: 180 }} />
                              </Form.Item>
                              <Form.Item {...field} name={[field.name, "unit"]} noStyle>
                                <Input placeholder="单位" style={{ width: 90 }} />
                              </Form.Item>
                              <Form.Item {...field} name={[field.name, "delta"]} noStyle>
                                <Input placeholder="涨幅文案（可空）" style={{ width: 160 }} />
                              </Form.Item>
                              <Button
                                type="text"
                                danger
                                icon={<DeleteOutlined />}
                                onClick={() => remove(field.name)}
                              />
                            </Space>
                          ))}
                          <Button type="dashed" icon={<PlusOutlined />} onClick={() => add({ key: "papers" })}>
                            添加统计格
                          </Button>
                        </>
                      )}
                    </Form.List>
                  </Form.Item>
                </>
              ),
            },
            {
              key: "insight",
              label: "洞察卡与订阅",
              children: (
                <>
                  <Form.Item name={["insight", "enabled"]} label="洞察卡" valuePropName="checked">
                    <Checkbox>在右栏显示</Checkbox>
                  </Form.Item>
                  <Row>
                    <Form.Item name={["insight", "label"]} label="标签" style={{ width: 160 }}>
                      <Input placeholder="奇点洞察" />
                    </Form.Item>
                    <Form.Item name={["insight", "stat"]} label="大数字" style={{ width: 160 }}>
                      <Input placeholder="+41%" />
                    </Form.Item>
                  </Row>
                  <Form.Item name={["insight", "title"]} label="标题" extra="回车换行">
                    <Input.TextArea rows={2} placeholder={"运维类综述\n正在成为主线"} />
                  </Form.Item>
                  <Form.Item name={["insight", "lead"]} label="副文案" extra="回车换行">
                    <Input.TextArea rows={2} />
                  </Form.Item>
                  <Form.Item name={["insight", "statNote"]} label="大数字注释" extra="回车换行">
                    <Input.TextArea rows={2} />
                  </Form.Item>
                  <Row>
                    <Form.Item name={["insight", "linkText"]} label="链接文案" style={{ width: 220 }}>
                      <Input placeholder="查看趋势分析 →" />
                    </Form.Item>
                    <Form.Item
                      name={["insight", "href"]}
                      label="链接地址"
                      style={{ flex: "1 1 300px" }}
                      extra="站内路径，如 /papers?tag=智能运维"
                    >
                      <Input placeholder="/papers?tag=智能运维" />
                    </Form.Item>
                  </Row>

                  <Alert
                    type="info"
                    showIcon
                    style={{ margin: "16px 0" }}
                    title="订阅本期只入库留资，不发信"
                    description="邮件确认、周报推送与退订合规是独立工程（Plan 07 待决策 D4）。开启后前台会收集邮箱，写入 board_subscriptions。"
                  />
                  <Form.Item name={["subscribe", "enabled"]} label="订阅卡" valuePropName="checked">
                    <Checkbox>在右栏显示</Checkbox>
                  </Form.Item>
                  <Row>
                    <Form.Item name={["subscribe", "kicker"]} label="Kicker" style={{ width: 180 }}>
                      <Input placeholder="榜单订阅" />
                    </Form.Item>
                    <Form.Item name={["subscribe", "title"]} label="标题" style={{ width: 220 }}>
                      <Input placeholder="每周一推送" />
                    </Form.Item>
                  </Row>
                  <Form.Item name={["subscribe", "text"]} label="说明">
                    <Input.TextArea rows={2} placeholder="推送榜位变化、本月新收录与技术追踪摘要。" />
                  </Form.Item>
                </>
              ),
            },
          ]}
        />
      </Form>

      <Card
        size="small"
        title="指标运维"
        style={{ marginTop: 24 }}
        variant="outlined"
      >
        <Typography.Paragraph type="secondary">
          CSV 每行必须带 <code>source_note</code>；任意一行有问题整批都不写入，
          避免留下一半对一半错的指标表。榜位重排会把旧榜位顺延为「上期」，据此算升降趋势。
        </Typography.Paragraph>
        <Space wrap>
          <Select
            value={importWindow}
            onChange={setImportWindow}
            options={WINDOW_OPTIONS}
            style={{ width: 140 }}
          />
          <Upload accept=".csv" maxCount={1} showUploadList={false} beforeUpload={doImportMetrics}>
            <Button icon={<UploadOutlined />} loading={saving}>
              导入指标 CSV
            </Button>
          </Upload>
          <Button onClick={downloadTemplate}>下载模板</Button>
          <Select
            value={rankBy}
            onChange={setRankBy}
            options={[
              { value: "heat", label: "按引用热度" },
              { value: "downloads", label: "按下载量" },
              { value: "citations", label: "按被引频次" },
            ]}
            style={{ width: 160 }}
          />
          <Button onClick={doRefreshRanks} loading={saving}>
            重排榜位
          </Button>
        </Space>
      </Card>

      <Drawer
        title="榜单预览数据"
        width={720}
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
      >
        {preview && (
          <>
            <Descriptions column={1} size="small" bordered style={{ marginBottom: 16 }}>
              <Descriptions.Item label="页头">{preview.head?.title}</Descriptions.Item>
              <Descriptions.Item label="周期档">
                {(preview.windows || []).map((w) => w.label).join(" / ") || "—"}
              </Descriptions.Item>
              <Descriptions.Item label="统计时间">
                {preview.pulse?.computedAt || "—"}
              </Descriptions.Item>
            </Descriptions>
            <Table
              size="small"
              pagination={false}
              rowKey={(r) => r.key || r.label}
              dataSource={preview.pulse?.items || []}
              columns={[
                { title: "标签", dataIndex: "label" },
                { title: "数值", render: (_, r) => `${r.value} ${r.unit || ""}` },
                { title: "涨幅", dataIndex: "delta" },
              ]}
            />
            <Typography.Paragraph type="secondary" style={{ marginTop: 12 }}>
              这些数值来自实时聚合，发布后前台看到的就是这一份口径。
            </Typography.Paragraph>
          </>
        )}
      </Drawer>

      <Modal
        title="回滚到历史版本"
        open={rollbackOpen}
        onCancel={() => setRollbackOpen(false)}
        onOk={doRollback}
        okText="回滚"
        okButtonProps={{ danger: true, disabled: !rollbackTo }}
        confirmLoading={saving}
      >
        <Typography.Paragraph type="secondary">
          回滚不会删除任何版本，而是把选中版本的内容复制成一个新的最大版本。
        </Typography.Paragraph>
        <Select
          style={{ width: "100%" }}
          value={rollbackTo}
          onChange={setRollbackTo}
          placeholder="选择版本"
          options={versions.map((v) => ({
            value: v.version,
            label: `v${v.version}${v.is_live ? "（当前生效）" : ""} · ${v.author || "—"} · ${v.note || "无说明"}`,
            disabled: v.is_live,
          }))}
        />
      </Modal>

      <Input
        style={{ marginTop: 16, maxWidth: 480 }}
        placeholder="本次改动说明（可选，写进版本记录）"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
    </Card>
  );
}
