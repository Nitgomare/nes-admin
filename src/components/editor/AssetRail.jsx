import {
  CopyOutlined, DeleteOutlined, PlusOutlined, ReloadOutlined, SyncOutlined,
} from "@ant-design/icons";
import { Alert, Badge, Button, Empty, Input, Space, Tag, Tooltip, Typography, Upload } from "antd";
import { useCallback, useEffect, useState } from "react";
import {
  deleteAsset, listAssets, patchAsset, recountAssets, uploadAssets,
} from "../../api/papers.js";
import Loading from "../state/Loading.jsx";
import { useDialog, useToast } from "../Toast.jsx";

/**
 * 图片资产列表（Plan 09 · §6.3 / ZP-FE-03）。
 *
 * 与「图表」页签是同一张表的两个视图：图表页签只看 `asset_role='figure'`，这里看全部。
 *
 * 两类异常**必须在编辑期就看得见**——这是把反馈里「预览和发布前校验都应阻止带破图的
 * 内容进入审核」前移到编辑期：
 *
 *   孤儿图  ref_count = 0        图在包里，正文没人用它
 *   破图    正文引用找不到对象    正文写了 ![](images/x.png)，包里没有 x.png
 *
 * 三条插入路径（§6.2）都落到父组件的 `onInsert(asset, at)`：
 *   ① 「插入」按钮 → 当前光标处
 *   ② 拖到编辑区   → `posAtCoords` 换算出的松手位置（精确落点）
 *   ③ 粘贴/拖入外部图片文件 → 先上传再插（由 MarkdownEditor 直接回调父组件）
 */
export default function AssetRail({ paperId, writable, onInsert, onCopyPath, refreshKey }) {
  const toast = useToast();
  const dialog = useDialog();
  const [state, setState] = useState({ loading: true, error: null, items: [] });
  const [broken, setBroken] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setState((s) => ({ ...s, loading: true }));
    listAssets(paperId)
      .then((items) => {
        setState({ loading: false, error: null, items });
        setDrafts(
          Object.fromEntries(
            items.map((a) => [a.id, { altText: a.altText || "", caption: a.caption || "" }])
          )
        );
      })
      .catch((e) => setState({ loading: false, error: e, items: [] }));
  }, [paperId]);

  useEffect(load, [load, refreshKey]);

  const recount = useCallback(
    async (silent = false) => {
      setBusy(true);
      try {
        const result = await recountAssets(paperId);
        setBroken(result.broken || []);
        if (!silent) toast.success(result.message || "已重算引用计数");
        load();
      } catch (e) {
        if (!silent) toast.error(e.message);
      } finally {
        setBusy(false);
      }
    },
    [paperId, toast, load]
  );

  // 打开时先对一次账：正文可能在上一次会话里改过，计数不重算就是旧的
  useEffect(() => {
    recount(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paperId]);

  async function upload(fileList) {
    setBusy(true);
    try {
      const result = await uploadAssets(paperId, fileList);
      toast.success(`已上传 ${result.total} 张`);
      // 归一化后重名不静默覆盖：换了落盘名就要说清楚，否则正文引用会对不上
      (result.collisions || []).forEach(([source, actual]) =>
        toast.info(`${source} 与已有图片重名，已存为 ${actual}`)
      );
      load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
    return false; // 阻止 antd 自动上传
  }

  function remove(asset) {
    const run = async (force) => {
      try {
        await deleteAsset(paperId, asset.id, force);
        toast.success("已删除");
        recount(true);
      } catch (e) {
        toast.error(e.message);
      }
    };
    if (!asset.refCount) {
      return dialog.confirm({
        title: `删除 ${asset.name}？`,
        content: "该图未被正文引用，删除不会造成破图。",
        okText: "删除",
        okButtonProps: { danger: true },
        onOk: () => run(false),
      });
    }
    return dialog.confirm({
      title: `${asset.name} 正被正文引用 ${asset.refCount} 次`,
      content: "删除后这些位置会变成破图，必须同步修改正文才能过审。确定要删吗？",
      okText: "仍然删除",
      okButtonProps: { danger: true },
      cancelText: "取消",
      onOk: () => run(true),
    });
  }

  async function saveField(asset, field) {
    const value = drafts[asset.id]?.[field] ?? "";
    const current = (field === "caption" ? asset.caption : asset.altText) || "";
    if (value === current) return;
    try {
      await patchAsset(paperId, asset.id, {
        [field === "caption" ? "caption" : "alt_text"]: value,
      });
      load();
    } catch (e) {
      toast.error(e.message);
    }
  }

  function copyPath(asset) {
    navigator.clipboard?.writeText(asset.path).then(
      () => toast.success(`已复制 ${asset.path}`),
      () => onCopyPath?.(asset)
    );
  }

  /** 拖拽载荷：MarkdownEditor 的 drop 处理器按这个 key 取资产，落点由 posAtCoords 定 */
  function onDragStart(event, asset) {
    event.dataTransfer.setData("application/x-nes-asset", JSON.stringify(asset));
    event.dataTransfer.effectAllowed = "copy";
  }

  if (state.loading) return <Loading />;

  const orphans = state.items.filter((a) => !a.refCount).length;
  const missing = state.items.filter((a) => a.missing).length;

  return (
    <div className="asset-rail">
      <div className="asset-rail-head">
        <Space size={6}>
          <Typography.Text strong>图片资产</Typography.Text>
          <Badge count={state.items.length} showZero color="blue" />
        </Space>
        <Space size={4}>
          {writable && (
            <Upload multiple accept="image/*" showUploadList={false} beforeUpload={(f, list) => upload(list)}>
              <Tooltip title="上传图片（可多选）">
                <Button size="small" type="text" icon={<PlusOutlined />} loading={busy} />
              </Tooltip>
            </Upload>
          )}
          <Tooltip title="重算引用计数：孤儿图与破图一次算清">
            <Button size="small" type="text" icon={<SyncOutlined />} loading={busy} onClick={() => recount()} />
          </Tooltip>
          <Tooltip title="刷新">
            <Button size="small" type="text" icon={<ReloadOutlined />} onClick={load} />
          </Tooltip>
        </Space>
      </div>

      {broken.length > 0 && (
        <Alert
          type="error"
          showIcon
          className="asset-rail-alert"
          title={`正文有 ${broken.length} 处引用找不到图片`}
          description={
            <div className="asset-rail-broken">
              {broken.slice(0, 6).map((b, n) => (
                <div key={`${b.file_type}-${b.line}-${n}`}>
                  <Tag>{b.file_type}</Tag>
                  {`:${b.line}  ${b.ref}`}
                </div>
              ))}
              {broken.length > 6 && <div>…另有 {broken.length - 6} 处</div>}
            </div>
          }
        />
      )}
      {missing > 0 && (
        <Alert
          type="warning"
          showIcon
          className="asset-rail-alert"
          title={`${missing} 张图的对象已丢失，正文引用它们即为破图`}
        />
      )}
      {orphans > 0 && broken.length === 0 && missing === 0 && (
        <Alert
          type="info"
          showIcon
          className="asset-rail-alert"
          title={`${orphans} 张图未被正文引用，可拖到正文里使用`}
        />
      )}

      {state.items.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="资料包里还没有图片。点上方 + 上传，或用「📦 导入 ZIP」整包导入。"
        />
      ) : (
        <div className="asset-rail-list">
          {state.items.map((asset) => (
            <div
              key={asset.id}
              className={`asset-card${asset.missing ? " is-missing" : ""}`}
              draggable={writable}
              onDragStart={(e) => onDragStart(e, asset)}
            >
              <div className="asset-card-top">
                <div className="asset-thumb">
                  {asset.missing ? (
                    <span className="asset-thumb-missing">对象丢失</span>
                  ) : (
                    <img src={asset.url} alt={asset.altText || asset.name} loading="lazy" />
                  )}
                </div>
                <div className="asset-meta">
                  <Typography.Text ellipsis title={asset.name} strong style={{ fontSize: 12 }}>
                    {asset.name}
                  </Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                    {[
                      asset.width && asset.height ? `${asset.width}×${asset.height}` : null,
                      asset.sizeBytes ? `${Math.round(asset.sizeBytes / 1024)} KB` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </Typography.Text>
                  <Space size={4} wrap>
                    {asset.refCount > 0 ? (
                      <Tag color="green">引用 {asset.refCount} 次</Tag>
                    ) : (
                      <Tag color="warning">未被引用</Tag>
                    )}
                    {asset.assetRole !== "figure" && <Tag>{asset.assetRole}</Tag>}
                    {asset.originName && asset.originName !== asset.name && (
                      <Tooltip title={`导入时的原始名：${asset.originName}`}>
                        <Tag color="blue">已归一化</Tag>
                      </Tooltip>
                    )}
                  </Space>
                </div>
              </div>

              <Space size={2} wrap className="asset-card-actions">
                {/* 没有 onInsert = 不在正文编辑器里（如「文档与文件」清单页的资产抽屉）：
                    这时不给「插入」按钮，插哪儿都无从谈起 */}
                {onInsert && (
                  <Button
                    size="small"
                    type="link"
                    disabled={!writable || asset.missing}
                    onClick={() => onInsert(asset)}
                  >
                    插入
                  </Button>
                )}
                <Button size="small" type="link" icon={<CopyOutlined />} onClick={() => copyPath(asset)}>
                  路径
                </Button>
                {writable && (
                  <Upload
                    accept="image/*"
                    showUploadList={false}
                    beforeUpload={(f) =>
                      // 「替换」= 用同一个落盘名重新上传：正文里的引用串一个字都不用改
                      upload([new File([f], asset.name, { type: f.type })])
                    }
                  >
                    <Button size="small" type="link">
                      替换
                    </Button>
                  </Upload>
                )}
                {writable && (
                  <Button
                    size="small"
                    type="link"
                    danger
                    icon={<DeleteOutlined />}
                    onClick={() => remove(asset)}
                  />
                )}
              </Space>

              <Input
                size="small"
                placeholder="替代文本 alt（破图时显示）"
                value={drafts[asset.id]?.altText ?? ""}
                disabled={!writable}
                onChange={(e) =>
                  setDrafts((d) => ({ ...d, [asset.id]: { ...d[asset.id], altText: e.target.value } }))
                }
                onBlur={() => writable && saveField(asset, "altText")}
              />
              <Input
                size="small"
                placeholder="图注 caption"
                value={drafts[asset.id]?.caption ?? ""}
                disabled={!writable}
                onChange={(e) =>
                  setDrafts((d) => ({ ...d, [asset.id]: { ...d[asset.id], caption: e.target.value } }))
                }
                onBlur={() => writable && saveField(asset, "caption")}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
