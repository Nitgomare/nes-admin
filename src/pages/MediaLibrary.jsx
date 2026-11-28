import {
  CloudUploadOutlined, CopyOutlined, DeleteOutlined, InboxOutlined, LinkOutlined, ReloadOutlined,
} from "@ant-design/icons";
import {
  Alert, Button, Card, Col, Descriptions, Empty as AntdEmpty, Image, Input, List, Modal, Progress,
  Row, Segmented, Select, Space, Tag, Tooltip, Typography, Upload,
} from "antd";
import { useCallback, useEffect, useState } from "react";
import {
  deleteMedia, listMedia, mediaRefs, storageHealth, updateMedia, uploadMedia,
} from "../api/media.js";
import { can, useAuth } from "../app/AuthContext.jsx";
import ErrorRetry from "../components/state/ErrorRetry.jsx";
import Loading from "../components/state/Loading.jsx";
import { useDialog, useToast } from "../components/Toast.jsx";

/**
 * 素材库（Plan 06 · FS-08）：文档与图片的统一上传、复用与引用管理。
 *
 * 三件事是这个页面存在的理由：
 * 1. **运营换图不再改代码**——过去封面与首页图是前端静态目录里的文件；
 * 2. **同图只存一份**——后端按 sha256 内容寻址去重，重复上传会命中同一条记录；
 * 3. **删除有护栏**——正在被引用的素材删不掉，会列出占用方。
 */

const KINDS = [
  { value: "", label: "全部" },
  { value: "image", label: "图片" },
  { value: "video", label: "视频" },
  { value: "document", label: "文档" },
  { value: "archive", label: "压缩包" },
];

const KIND_LABEL = { image: "图片", video: "视频", document: "文档", archive: "压缩包", other: "其他" };

const readableSize = (bytes) => {
  if (!bytes) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

export default function MediaLibrary() {
  const toast = useToast();
  const dialog = useDialog();
  const { user } = useAuth();
  const canWrite = can(user, "media", "write");
  const canManage = can(user, "media", "manage");

  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [keyword, setKeyword] = useState("");
  const [kind, setKind] = useState("");
  const [visibility, setVisibility] = useState("");
  const [unused, setUnused] = useState(false);
  const [state, setState] = useState({ loading: true, error: null, items: [], total: 0 });
  const [detail, setDetail] = useState(null);
  const [health, setHealth] = useState(null);

  const load = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    listMedia({
      page,
      page_size: 24,
      q: keyword || undefined,
      kind: kind || undefined,
      visibility: visibility || undefined,
      unused: unused || undefined,
    })
      .then((d) => setState({ loading: false, error: null, items: d.items, total: d.total }))
      .catch((e) => setState({ loading: false, error: e, items: [], total: 0 }));
  }, [page, keyword, kind, visibility, unused]);

  useEffect(load, [load]);

  useEffect(() => {
    if (!canManage) return;
    // 单节点对象存储挂了就是全站缺图，运营页面直接把状态摆出来，别等用户来报
    storageHealth().then(setHealth).catch(() => setHealth(null));
  }, [canManage]);

  async function copyUrl(item) {
    const url = item.url.startsWith("http") ? item.url : `${location.origin}${item.url}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("链接已复制");
    } catch {
      toast.info(url);
    }
  }

  function copyRef(item) {
    navigator.clipboard
      ?.writeText(`media:${item.media_id}`)
      .then(() => toast.success("素材引用已复制，可粘到封面/图片字段"))
      .catch(() => toast.info(`media:${item.media_id}`));
  }

  function confirmDelete(item) {
    dialog.confirm({
      title: `删除素材「${item.title || item.file_name}」？`,
      content:
        item.ref_count > 0
          ? `该素材有 ${item.ref_count} 处引用，需要先在对应内容里换掉才能删除。`
          : "同时会从对象存储里移除文件，此操作不可撤销。",
      okText: "删除",
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await deleteMedia(item.media_id, true);
          toast.success("素材已删除");
          setDetail(null);
          load();
        } catch (e) {
          // 后端会把占用方带在 data.refs 里
          const refs = e.data?.refs || [];
          const where = refs.map((r) => `${r.entity_type}:${r.entity_id}`).join("、");
          toast.error(where ? `${e.message}（${where}）` : e.message);
          throw e;
        }
      },
    });
  }

  return (
    <Space orientation="vertical" size={16} style={{ width: "100%" }}>
      {health && !health.healthy && (
        <Alert
          type="error"
          showIcon
          title="对象存储不可用"
          description={`后端 ${health.backend} / ${health.endpoint}：${health.error || "读写自检失败"}。此期间文档与图片会缺件。`}
        />
      )}

      {canWrite && <UploadPanel onDone={load} toast={toast} />}

      <Card
        title="素材库"
        variant="borderless"
        extra={
          <Space wrap>
            <Input.Search
              allowClear
              placeholder="按名称搜索"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onSearch={(v) => {
                setKeyword(v.trim());
                setPage(1);
              }}
              style={{ width: 200 }}
            />
            <Segmented
              options={KINDS}
              value={kind}
              onChange={(v) => {
                setKind(v);
                setPage(1);
              }}
            />
            <Select
              allowClear
              placeholder="可见性"
              style={{ width: 120 }}
              value={visibility || undefined}
              onChange={(v) => {
                setVisibility(v || "");
                setPage(1);
              }}
              options={[
                { value: "public", label: "公开" },
                { value: "private", label: "内部" },
              ]}
            />
            <Button
              type={unused ? "primary" : "default"}
              onClick={() => {
                setUnused((v) => !v);
                setPage(1);
              }}
            >
              仅未被引用
            </Button>
            <Tooltip title="刷新">
              <Button icon={<ReloadOutlined />} onClick={load} />
            </Tooltip>
          </Space>
        }
      >
        {state.loading ? (
          <Loading label="素材加载中…" />
        ) : state.error ? (
          <ErrorRetry error={state.error} onRetry={load} />
        ) : (
          <List
            grid={{ gutter: 16, xs: 2, sm: 3, md: 4, lg: 6 }}
            dataSource={state.items}
            locale={{
              emptyText: (
                <AntdEmpty
                  image={AntdEmpty.PRESENTED_IMAGE_SIMPLE}
                  description={canWrite ? "还没有素材，先上传一张图片" : "还没有素材"}
                />
              ),
            }}
            pagination={{
              current: page,
              pageSize: 24,
              total: state.total,
              onChange: setPage,
              showTotal: (t) => `共 ${t} 个素材`,
            }}
            renderItem={(item) => (
              <List.Item>
                <MediaCard item={item} onOpen={() => setDetail(item)} onCopy={() => copyUrl(item)} />
              </List.Item>
            )}
          />
        )}
      </Card>

      <DetailDrawer
        item={detail}
        canManage={canManage}
        canWrite={canWrite}
        onClose={() => setDetail(null)}
        onDelete={confirmDelete}
        onCopyRef={copyRef}
        onSaved={() => {
          setDetail(null);
          load();
        }}
        toast={toast}
      />
    </Space>
  );
}

function MediaCard({ item, onOpen, onCopy }) {
  const isImage = item.kind === "image" && item.mime_type !== "image/svg+xml";
  return (
    <Card
      hoverable
      size="small"
      styles={{ body: { padding: 8 } }}
      cover={
        <div
          onClick={onOpen}
          style={{
            height: 108,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(0,0,0,.03)",
            overflow: "hidden",
            cursor: "pointer",
          }}
        >
          {isImage ? (
            <img
              src={item.url}
              alt={item.alt_text || item.file_name}
              loading="lazy"
              style={{ maxHeight: "100%", maxWidth: "100%", objectFit: "contain" }}
            />
          ) : (
            <Typography.Text type="secondary">{KIND_LABEL[item.kind] || "文件"}</Typography.Text>
          )}
        </div>
      }
      actions={[
        <Tooltip title="复制直链" key="copy">
          <CopyOutlined onClick={onCopy} />
        </Tooltip>,
        <Tooltip title="详情与引用" key="open">
          <LinkOutlined onClick={onOpen} />
        </Tooltip>,
      ]}
    >
      <Typography.Text ellipsis style={{ display: "block", fontSize: 12 }}>
        {item.title || item.file_name}
      </Typography.Text>
      <Space size={4} wrap style={{ marginTop: 4 }}>
        <Tag color={item.visibility === "public" ? "green" : "orange"} bordered={false}>
          {item.visibility === "public" ? "公开" : "内部"}
        </Tag>
        {item.ref_count > 0 && <Tag bordered={false}>{item.ref_count} 处引用</Tag>}
      </Space>
    </Card>
  );
}

function UploadPanel({ onDone, toast }) {
  const [visibility, setVisibility] = useState("public");
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(null);

  async function handle(file) {
    setError(null);
    setProgress(0);
    try {
      const media = await uploadMedia({ file, visibility }, setProgress);
      toast.success(`已入库：${media.title || media.file_name}`);
      onDone();
    } catch (e) {
      setError(e.message);
    } finally {
      setProgress(null);
    }
    return false; // 交给我们自己传，不走 antd 默认上传
  }

  return (
    <Card
      title="上传素材"
      variant="borderless"
      extra={
        <Select
          value={visibility}
          onChange={setVisibility}
          style={{ width: 200 }}
          options={[
            { value: "public", label: "公开（前台可见的封面/配图）" },
            { value: "private", label: "内部（仅登录后可见）" },
          ]}
        />
      }
    >
      <Upload.Dragger multiple showUploadList={false} beforeUpload={handle}>
        <p className="ant-upload-drag-icon">
          {progress === null ? <InboxOutlined /> : <CloudUploadOutlined />}
        </p>
        <p className="ant-upload-text">点击或拖拽文件到此处（可多选）</p>
        <p className="ant-upload-hint">
          图片 ≤20MB，文档/数据包 ≤200MB。同一文件重复上传会自动复用，不会占两份空间。
          SVG 会被存为内部可见并以附件下发（内联 SVG 可携带脚本）。
        </p>
      </Upload.Dragger>
      {progress !== null && <Progress percent={progress} style={{ marginTop: 12 }} />}
      {error && <Alert type="error" showIcon title={error} style={{ marginTop: 12 }} />}
    </Card>
  );
}

function DetailDrawer({ item, canManage, canWrite, onClose, onDelete, onCopyRef, onSaved, toast }) {
  const [refs, setRefs] = useState([]);
  const [form, setForm] = useState({ title: "", alt_text: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!item) return;
    setForm({ title: item.title || "", alt_text: item.alt_text || "" });
    mediaRefs(item.media_id).then(setRefs).catch(() => setRefs([]));
  }, [item]);

  if (!item) return null;
  const isImage = item.kind === "image" && item.mime_type !== "image/svg+xml";

  async function save() {
    setSaving(true);
    try {
      await updateMedia(item.media_id, form);
      toast.success("素材信息已更新");
      onSaved();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      width={720}
      title={item.title || item.file_name}
      onCancel={onClose}
      footer={
        <Space>
          <Button onClick={() => onCopyRef(item)}>复制素材引用</Button>
          {canManage && (
            <Button danger icon={<DeleteOutlined />} onClick={() => onDelete(item)}>
              删除
            </Button>
          )}
          {canWrite && (
            <Button type="primary" loading={saving} onClick={save}>
              保存
            </Button>
          )}
        </Space>
      }
    >
      <Row gutter={16}>
        <Col xs={24} md={10}>
          {isImage ? (
            <Image src={item.url} alt={item.alt_text || item.file_name} style={{ maxWidth: "100%" }} />
          ) : (
            <Typography.Link href={item.url} target="_blank" rel="noreferrer">
              下载 / 预览原文件
            </Typography.Link>
          )}
        </Col>
        <Col xs={24} md={14}>
          <Descriptions
            size="small"
            column={1}
            items={[
              { key: "id", label: "素材 ID", children: <code>{item.media_id}</code> },
              { key: "kind", label: "类型", children: `${KIND_LABEL[item.kind]} · ${item.mime_type}` },
              { key: "size", label: "大小", children: readableSize(item.size_bytes) },
              {
                key: "dim",
                label: "尺寸",
                children: item.width ? `${item.width} × ${item.height}` : "—",
              },
              {
                key: "vis",
                label: "可见性",
                children: item.visibility === "public" ? "公开（可直连/CDN）" : "内部（需登录）",
              },
              { key: "refs", label: "引用数", children: item.ref_count },
            ]}
          />

          <Space orientation="vertical" size={8} style={{ width: "100%", marginTop: 12 }}>
            <Input
              addonBefore="名称"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              disabled={!canWrite}
            />
            <Input
              addonBefore="替代文本"
              placeholder="无障碍与 SEO 用，描述图片内容"
              value={form.alt_text}
              onChange={(e) => setForm((f) => ({ ...f, alt_text: e.target.value }))}
              disabled={!canWrite}
            />
          </Space>

          <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 4 }}>
            引用位置
          </Typography.Paragraph>
          {refs.length === 0 ? (
            <Typography.Text type="secondary">暂无引用，可安全删除</Typography.Text>
          ) : (
            <Space wrap>
              {refs.map((r) => (
                <Tag key={`${r.entity_type}-${r.entity_id}-${r.field}`}>
                  {r.entity_type} · {r.entity_id} · {r.field}
                </Tag>
              ))}
            </Space>
          )}
        </Col>
      </Row>
    </Modal>
  );
}
