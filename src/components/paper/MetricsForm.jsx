import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import {
  Alert, Button, Form, Input, InputNumber, Segmented, Space, Typography,
} from "antd";
import { useEffect, useState } from "react";
import { getPaper, saveMetrics } from "../../api/papers.js";
import { useToast } from "../Toast.jsx";

/**
 * 指标与榜位（Plan 07 BD-FA-02）。
 *
 * **来源说明是必填项**——这是 PRD §1.4 的内容红线在后台的落点：上了页面的数字必须
 * 说得清出处。后端同样会拒绝没有 `sourceNote` 的写入，前端隐藏 ≠ 后端放行。
 *
 * 周期窗口对应前台列表的「近一月 / 近一季 / 近一年」Tab，各存一份。没灌数据的窗口
 * 在榜单运营台里是关掉的，前台不会渲染出一个点了没反应的档位。
 */

const WINDOWS = [
  { value: "m1", label: "近一月" },
  { value: "q1", label: "近一季" },
  { value: "y1", label: "近一年" },
  { value: "all", label: "累计" },
];

const Row = ({ children }) => (
  <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>{children}</div>
);

export default function MetricsForm({ paperId, writable, onSaved }) {
  const toast = useToast();
  const [form] = Form.useForm();
  const [windowKey, setWindowKey] = useState("m1");
  const [metrics, setMetrics] = useState(null);
  const [loadKey, setLoadKey] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    getPaper(paperId, windowKey)
      .then((detail) => {
        if (!alive) return;
        setMetrics(detail.metrics);
        setLoadKey((k) => k + 1);
      })
      .catch(() => alive && setMetrics(null));
    return () => {
      alive = false;
    };
  }, [paperId, windowKey]);

  const initial = {
    rankNo: metrics?.rankNo ?? null,
    rankPrev: metrics?.rankPrev ?? null,
    rankFlag: metrics?.rankFlag || "",
    heatScore: metrics?.heatScore ?? null,
    heatDelta: metrics?.heatDelta ?? null,
    citations: metrics?.citations ?? null,
    citedByYear: metrics?.citedByYear?.length ? metrics.citedByYear : [],
    sourceNote: metrics?.sourceNote || "",
  };

  async function submit() {
    const values = form.getFieldsValue(true);
    if (!values.sourceNote?.trim()) {
      toast.error("请填写数据来源（指标必须可溯，否则不允许展示）");
      return;
    }
    setSaving(true);
    try {
      const saved = await saveMetrics(
        paperId,
        {
          ...values,
          rankFlagKind: values.rankFlag ? "hot" : "normal",
          citedByYear: (values.citedByYear || []).filter((r) => r?.year && r?.count !== undefined),
        },
        windowKey
      );
      setMetrics(saved);
      toast.success("指标已保存");
      onSaved?.();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Space wrap style={{ marginBottom: 16 }}>
        <Typography.Text type="secondary">榜单周期</Typography.Text>
        <Segmented value={windowKey} onChange={setWindowKey} options={WINDOWS} />
        {metrics?.computedAt && (
          <Typography.Text type="secondary">
            统计时间 {new Date(metrics.computedAt).toLocaleString("zh-CN", { hour12: false })}
          </Typography.Text>
        )}
      </Space>

      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        title="留空 = 前台不显示该项"
        description="指标缺项在前台是整块不渲染，而不是显示 0 或「—」。所以不确定的数字请留空，不要填 0 占位。累计下载是平台埋点自采的（落 paper_stats），这里只读——外部数据不覆盖平台自己的计数。"
      />

      <Form
        key={`${windowKey}-${loadKey}`}
        form={form}
        layout="vertical"
        initialValues={initial}
        disabled={!writable}
        style={{ maxWidth: 860 }}
      >
        <Row>
          <Form.Item name="rankNo" label="当前榜位" style={{ width: 140 }}>
            <InputNumber min={1} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item name="rankPrev" label="上期榜位" style={{ width: 140 }} extra="留空 = 新进榜">
            <InputNumber min={1} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item name="rankFlag" label="角标文案" style={{ width: 220 }} extra="如「榜首 4 天」「本月新收录」">
            <Input />
          </Form.Item>
        </Row>

        <Row>
          <Form.Item name="heatScore" label="引用热度" style={{ width: 140 }}>
            <InputNumber min={0} step={0.1} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item name="heatDelta" label="热度涨幅 %" style={{ width: 140 }} extra="右栏热榜的 ↗ 百分比">
            <InputNumber step={0.1} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item label="累计下载" style={{ width: 160 }} extra="平台埋点自采，不可手填">
            <InputNumber
              value={metrics?.downloads ?? null}
              disabled
              placeholder="尚无下载"
              style={{ width: "100%" }}
            />
          </Form.Item>
          <Form.Item name="citations" label="被引频次" style={{ width: 160 }}>
            <InputNumber min={0} style={{ width: "100%" }} />
          </Form.Item>
        </Row>

        <Form.Item label="按年被引" extra="详情页右栏的柱状分布">
          <Form.List name="citedByYear">
            {(fields, { add, remove }) => (
              <>
                {fields.map((field) => (
                  <Space key={field.key} align="baseline" style={{ marginBottom: 8 }}>
                    <Form.Item {...field} name={[field.name, "year"]} noStyle>
                      <InputNumber placeholder="年份" min={1800} max={2200} style={{ width: 120 }} />
                    </Form.Item>
                    <Form.Item {...field} name={[field.name, "count"]} noStyle>
                      <InputNumber placeholder="被引数" min={0} style={{ width: 120 }} />
                    </Form.Item>
                    <Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
                  </Space>
                ))}
                <Button type="dashed" icon={<PlusOutlined />} onClick={() => add()}>
                  添加年份
                </Button>
              </>
            )}
          </Form.List>
        </Form.Item>

        <Form.Item
          name="sourceNote"
          label="数据来源"
          required
          extra="会随指标一起显示在详情页右栏，例如「平台下载埋点 + Scopus 2026-08」"
        >
          <Input placeholder="必填：这些数字从哪来、统计到什么时候" />
        </Form.Item>

        {writable && (
          <Button type="primary" loading={saving} onClick={submit}>
            保存指标
          </Button>
        )}
      </Form>
    </>
  );
}
