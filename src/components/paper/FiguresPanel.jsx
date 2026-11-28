import { ReloadOutlined, SyncOutlined } from "@ant-design/icons";
import { Alert, Button, Card, Empty, Input, Space, Tag, Typography } from "antd";
import { useCallback, useEffect, useState } from "react";
import { listFigures, syncFigures, updateFigure } from "../../api/papers.js";
import Loading from "../state/Loading.jsx";
import { useToast } from "../Toast.jsx";

/**
 * 图表管理（Plan 07 BD-FA-04）。
 *
 * 「从资料包同步」按对象存储里 `{paper_id}/assets/images/` 的实际文件重建列表：
 * 幂等、按文件名里的序号排、**不覆盖人工改过的图注**（改过的行标 `manual`）。
 * 对象已经不在的行会被清掉——详情页图表 Tab 不该出裂图。
 */
export default function FiguresPanel({ paperId, writable, onChanged }) {
  const toast = useToast();
  const [state, setState] = useState({ loading: true, error: null, items: [] });
  const [drafts, setDrafts] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setState((s) => ({ ...s, loading: true }));
    listFigures(paperId)
      .then((items) => {
        setState({ loading: false, error: null, items });
        setDrafts(Object.fromEntries(items.map((f) => [f.id, f.caption || ""])));
      })
      .catch((e) => setState({ loading: false, error: e, items: [] }));
  }, [paperId]);

  useEffect(load, [load]);

  async function sync() {
    setBusy(true);
    try {
      const result = await syncFigures(paperId);
      toast.success(
        `已同步：共 ${result.total} 张（新增 ${result.created}、更新 ${result.updated}、清理 ${result.removed}）`
      );
      load();
      onChanged?.();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveCaption(figure) {
    const caption = drafts[figure.id] ?? "";
    if (caption === (figure.caption || "")) return;
    try {
      await updateFigure(paperId, figure.id, { caption });
      toast.success("图注已保存");
      load();
    } catch (e) {
      toast.error(e.message);
    }
  }

  if (state.loading) return <Loading />;

  return (
    <>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        title="图表是详情页「图表」Tab 与图表数量指标的同一份真源"
        description="同步只按资料包里实际存在的插图建行，不会凭空造图；改过的图注会标记为人工维护，后续同步不再覆盖。"
      />

      <Space wrap style={{ marginBottom: 16 }}>
        {writable && (
          <Button type="primary" icon={<SyncOutlined />} loading={busy} onClick={sync}>
            从资料包同步
          </Button>
        )}
        <Button icon={<ReloadOutlined />} onClick={load}>
          刷新
        </Button>
        <Typography.Text type="secondary">共 {state.items.length} 张</Typography.Text>
      </Space>

      {state.items.length === 0 ? (
        <Empty description="暂无图表。资料包里有插图时点「从资料包同步」建立列表。" />
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 16 }}>
          {state.items.map((figure) => (
            <Card
              key={figure.id}
              size="small"
              cover={
                <a href={figure.url} target="_blank" rel="noopener noreferrer">
                  <img
                    src={figure.url}
                    alt={figure.caption || figure.label}
                    style={{ width: "100%", height: 160, objectFit: "contain", background: "#f4f8fc" }}
                    loading="lazy"
                  />
                </a>
              }
            >
              <Space size={6} style={{ marginBottom: 8 }}>
                <Tag>{figure.label}</Tag>
                {figure.captionSource === "manual" && <Tag color="blue">人工图注</Tag>}
              </Space>
              <Input.TextArea
                rows={2}
                value={drafts[figure.id] ?? ""}
                disabled={!writable}
                placeholder="图注"
                onChange={(e) => setDrafts({ ...drafts, [figure.id]: e.target.value })}
                onBlur={() => writable && saveCaption(figure)}
              />
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
