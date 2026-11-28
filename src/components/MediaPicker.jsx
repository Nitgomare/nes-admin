import { PictureOutlined, UploadOutlined } from "@ant-design/icons";
import {
  Alert, Button, Card, Input, List, Modal, Progress, Segmented, Space, Typography, Upload,
} from "antd";
import { useCallback, useEffect, useState } from "react";
import { listMedia, uploadMedia } from "../api/media.js";
import { useToast } from "./Toast.jsx";

/**
 * 封面 / 配图选择器（Plan 06 · FS-09）。
 *
 * 值语义：对外吐 `media:{id}`（后端出参会把它解析成可用 URL）。历史配置里存的是
 * `/assets/xxx.png` 这类站内路径，后端原样放行 —— 所以本组件也允许手填，不强迫
 * 运营为了改一个链接先去上传一张图。
 *
 * 用法：<MediaPicker value={form.cover_path} onChange={(v) => setForm({...form, cover_path: v})} />
 */
export default function MediaPicker({ value, onChange, label = "封面图", disabled, kind = "image" }) {
  const [open, setOpen] = useState(false);
  const isRef = /^(media:)?[a-z0-9]{12}$/.test((value || "").trim());
  const isVideo = kind === "video";

  return (
    <Space orientation="vertical" size={8} style={{ width: "100%" }}>
      <Input
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
        placeholder="media:xxxxxxxxxxxx 或 /assets/... 或 https://..."
        disabled={disabled}
        addonBefore={label}
        addonAfter={
          <Button
            type="link"
            size="small"
            icon={<PictureOutlined />}
            disabled={disabled}
            onClick={() => setOpen(true)}
            style={{ padding: 0 }}
          >
            素材库
          </Button>
        }
      />
      {value ? (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {isRef ? `已引用素材库${isVideo ? "视频" : "图片"}（更换只需重新选择，前台链接自动更新）` : "使用外部/站内路径"}
        </Typography.Text>
      ) : (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {isVideo ? "留空则摘要图不显示视频播放入口" : "留空则前台隐藏图位"}
        </Typography.Text>
      )}

      <PickerModal
        kind={kind}
        open={open}
        onClose={() => setOpen(false)}
        onPick={(media) => {
          onChange(`media:${media.media_id}`);
          setOpen(false);
        }}
      />
    </Space>
  );
}

function PickerModal({ open, onClose, onPick, kind }) {
  const isVideo = kind === "video";
  const mediaLabel = isVideo ? "视频" : "图片";
  const toast = useToast();
  const [q, setQ] = useState("");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [visibility, setVisibility] = useState("public");
  const [state, setState] = useState({ loading: false, items: [], total: 0, error: null });
  const [progress, setProgress] = useState(null);

  const load = useCallback(() => {
    if (!open) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    listMedia({ page, page_size: 12, kind, visibility, q: keyword || undefined })
      .then((d) => setState({ loading: false, items: d.items, total: d.total, error: null }))
      .catch((e) => setState({ loading: false, items: [], total: 0, error: e.message }));
  }, [open, page, keyword, visibility, kind]);

  useEffect(load, [load]);

  async function handleUpload(file) {
    if (isVideo && !/\.(mp4|webm|ogv)$/i.test(file.name)) {
      toast.error("请选择 MP4、WebM 或 OGG（.ogv）视频");
      return false;
    }
    setProgress(0);
    try {
      const media = await uploadMedia({ file, visibility }, setProgress);
      toast.success("已上传并选中");
      onPick(media);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setProgress(null);
    }
    return false;
  }

  return (
    <Modal open={open} onCancel={onClose} footer={null} width={760} title={`选择${mediaLabel}`}>
      <Space orientation="vertical" size={12} style={{ width: "100%" }}>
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
            style={{ width: 220 }}
          />
          {!isVideo && <Segmented
            value={visibility}
            onChange={(v) => {
              setVisibility(v);
              setPage(1);
            }}
            options={[
              { value: "public", label: "公开" },
              { value: "private", label: "内部" },
            ]}
          />}
          <Upload accept={isVideo ? ".mp4,.webm,.ogv" : "image/*"} showUploadList={false} beforeUpload={handleUpload}>
            <Button icon={<UploadOutlined />}>{isVideo ? "上传视频" : "上传新图"}</Button>
          </Upload>
        </Space>

        {progress !== null && <Progress percent={progress} />}
        {state.error && <Alert type="error" showIcon title={state.error} />}

        <List
          grid={{ gutter: 12, xs: 2, sm: 3, md: 4 }}
          loading={state.loading}
          dataSource={state.items}
          pagination={{ current: page, pageSize: 12, total: state.total, onChange: setPage }}
          locale={{ emptyText: `该范围内还没有${mediaLabel}，点「${isVideo ? "上传视频" : "上传新图"}」` }}
          renderItem={(item) => (
            <List.Item>
              <Card
                hoverable
                size="small"
                onClick={() => onPick(item)}
                styles={{ body: { padding: 6 } }}
                cover={
                  <div
                    style={{
                      height: 88,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      background: "rgba(0,0,0,.03)",
                      overflow: "hidden",
                    }}
                  >
                    {isVideo ? <video src={item.url} muted preload="metadata" style={{ maxHeight: "100%", maxWidth: "100%" }} /> : <img
                      src={item.url}
                      alt={item.alt_text || item.file_name}
                      loading="lazy"
                      style={{ maxHeight: "100%", maxWidth: "100%", objectFit: "contain" }}
                    />}
                  </div>
                }
              >
                <Typography.Text ellipsis style={{ fontSize: 12 }}>
                  {item.title || item.file_name}
                </Typography.Text>
              </Card>
            </List.Item>
          )}
        />
      </Space>
    </Modal>
  );
}
