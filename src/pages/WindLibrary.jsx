import MarkdownWorkspace from "../../shared/editor/MarkdownWorkspace.jsx";

import {

  DeleteOutlined,

  FileAddOutlined,

  PlusOutlined,

  ReloadOutlined,

  UploadOutlined,

} from "@ant-design/icons";

import {

  Alert,

  Button,

  Card,

  Drawer,

  Input,

  InputNumber,

  List,

  Modal,

  Select,

  Space,

  Tag,

  Typography,

  Upload,

} from "antd";

import { useCallback, useEffect, useState } from "react";

import {

  archiveWindResource,

  attachWindFile,

  createWindResource,

  detachWindFile,

  getWindResource,

  importWindDictionary,

  inspectWindDictionary,

  listWindResources,

  publishWindDictionary,

  publishWindResource,

  updateWindResource,

} from "../api/wind.js";

import { uploadMedia } from "../api/media.js";

import { can, useAuth } from "../app/AuthContext.jsx";

import DataTable from "../components/DataTable.jsx";

import FormModal, { Field } from "../components/FormModal.jsx";

import MediaPicker from "../components/MediaPicker.jsx";

import { useDialog, useToast } from "../components/Toast.jsx";



const TYPES = [

  { value: "source", label: "风电源数据", detail: "table" },

  { value: "figure_data", label: "科研数据图", detail: "figure" },

  { value: "figure_flow", label: "科研流程图", detail: "flow" },

  { value: "report", label: "行业报告", detail: "report" },

];



const FILE_ROLES = [

  "table", "raw_text", "source_docx", "figure_image", "code",

  "description_md", "report_pdf", "report_cover", "bundle",

];



const EMPTY = {

  res_type: "source",

  detail_kind: "table",

  title: "",

  summary: "",

  description_md: "",

  category: "",

  region: "",

  year_label: "",

  file_name: "",

  cover_media_id: "",

  source_name: "",

  origin_ref: "",

  tagsText: "",

};



export default function WindLibrary() {

  const toast = useToast();

  const dialog = useDialog();

  const { user } = useAuth();

  const writable = can(user, "resource_library", "write");

  const publisher = can(user, "resource_library", "publish");

  const [state, setState] = useState({ loading: true, error: null, items: [], total: 0 });

  const [type, setType] = useState("");

  const [status, setStatus] = useState("");

  const [q, setQ] = useState("");

  const [page, setPage] = useState(1);

  const [editing, setEditing] = useState(null);

  const [form, setForm] = useState(EMPTY);

  const [formError, setFormError] = useState("");

  const [submitting, setSubmitting] = useState(false);

  const [detail, setDetail] = useState(null);

  const [uploadRole, setUploadRole] = useState("table");

  const [importOpen, setImportOpen] = useState(false);

  const [dictionaryOptions, setDictionaryOptions] = useState([]);



  const load = useCallback(() => {

    setState((current) => ({ ...current, loading: true, error: null }));

    listWindResources({

      type: type || undefined,

      status: status || undefined,

      q: q || undefined,

      page,

      page_size: 20,

    })

      .then((data) => setState({ loading: false, error: null, items: data.items, total: data.total }))

      .catch((error) => setState({ loading: false, error, items: [], total: 0 }));

  }, [type, status, q, page]);



  useEffect(load, [load]);



  useEffect(() => {

    if (!importOpen) return;

    listWindResources({ type: "source", page: 1, page_size: 100 })

      .then((data) =>

        setDictionaryOptions(data.items.filter((item) => item.detail_kind === "dictionary"))

      )

      .catch(() => setDictionaryOptions([]));

  }, [importOpen]);



  function openForm(row) {

    setEditing(row || {});

    setForm(

      row

        ? {

            ...EMPTY,

            ...row,

            tagsText: (row.tags || []).join(", "),

          }

        : EMPTY

    );

    setFormError("");

  }



  async function submit() {

    if (!form.title.trim() || !form.source_name.trim()) {

      setFormError("标题与来源不能为空");

      return;

    }

    setSubmitting(true);

    try {

      const payload = {

        ...form,

        tags: form.tagsText.split(",").map((item) => item.trim()).filter(Boolean),

      };

      delete payload.tagsText;

      if (editing?.id) {

        delete payload.res_type;

        delete payload.detail_kind;

        await updateWindResource(editing.id, payload);

      } else {

        await createWindResource(payload);

      }

      setEditing(null);

      load();

      toast.success("风电资源已保存");

    } catch (error) {

      setFormError(error.message);

    } finally {

      setSubmitting(false);

    }

  }



  async function openDetail(row) {

    try {

      setDetail(await getWindResource(row.id));

      setUploadRole(defaultRole(row.detail_kind));

    } catch (error) {

      toast.error(error.message);

    }

  }



  async function refreshDetail() {

    if (!detail) return;

    setDetail(await getWindResource(detail.id));

    load();

  }



  async function setPublished(row, publish) {

    try {

      if (publish) await publishWindResource(row.id);

      else await archiveWindResource(row.id);

      load();

      toast.success(publish ? "资源已发布" : "资源已下架");

    } catch (error) {

      toast.error(error.message);

    }

  }



  async function uploadFile(file) {

    if (!detail) return Upload.LIST_IGNORE;

    try {

      const media = await uploadMedia({

        file,

        visibility: uploadRole === "figure_image" || uploadRole === "report_cover" ? "public" : "private",

        title: `${detail.title}-${file.name}`,

      });

      await attachWindFile(detail.id, {

        role: uploadRole,

        media_id: media.media_id,

        storage_key: media.storage_key,

        file_name: file.name,

        mime_type: media.mime_type,

        size_bytes: media.size_bytes,

        checksum: media.checksum,

        version_no: `v${Date.now()}`,

      });

      await refreshDetail();

      toast.success("文件已绑定");

    } catch (error) {

      toast.error(error.message);

    }

    return false;

  }



  function removeFile(file) {

    dialog.confirm({

      title: `解除文件「${file.file_name}」？`,

      onOk: async () => {

        try {

          await detachWindFile(detail.id, file.id);

          await refreshDetail();

          toast.success("文件已解除");

        } catch (error) {

          toast.error(error.message);

        }

      },

    });

  }



  const columns = [

    {

      key: "title",

      title: "资源",

      render: (row) => (

        <>

          <Typography.Text strong>{row.title}</Typography.Text>

          <div><Typography.Text type="secondary">{row.file_name || "—"}</Typography.Text></div>

        </>

      ),

    },

    {

      key: "res_type",

      title: "类型",

      width: 130,

      render: (row) => TYPES.find((item) => item.value === row.res_type)?.label || row.res_type,

    },

    { key: "category", title: "分类", width: 120, render: (row) => row.category || "—" },

    {

      key: "status",

      title: "状态",

      width: 100,

      render: (row) => <Tag color={row.bind_status === "bound" ? "green" : row.bind_status === "archived" ? "default" : "gold"}>{row.bind_status}</Tag>,

    },

    { key: "source_name", title: "来源", width: 180, render: (row) => row.source_name },

    {

      key: "ops",

      title: "操作",

      width: 260,

      render: (row) => (

        <Space size={2}>

          <Button type="link" size="small" onClick={() => openDetail(row)}>文件</Button>

          {writable && <Button type="link" size="small" onClick={() => openForm(row)}>编辑</Button>}

          {publisher && row.bind_status !== "bound" && (

            <Button type="link" size="small" onClick={() => setPublished(row, true)}>发布</Button>

          )}

          {publisher && row.bind_status === "bound" && (

            <Button type="link" size="small" danger onClick={() => setPublished(row, false)}>下架</Button>

          )}

        </Space>

      ),

    },

  ];



  return (

    <>

      <Card

        title="风电资源"

        variant="borderless"

        extra={

          <Space>

            {writable && (

              <Button icon={<FileAddOutlined />} onClick={() => setImportOpen(true)}>

                导入数据字典

              </Button>

            )}

            {writable && (

              <Button type="primary" icon={<PlusOutlined />} onClick={() => openForm(null)}>

                新建资源

              </Button>

            )}

          </Space>

        }

      >

        <Typography.Paragraph type="secondary">

          统一维护 CSV、SCADA 数据字典、数据图/流程图和行业报告。发布前必须补齐来源与原始出处；字典还须完成数量和字段校验。

        </Typography.Paragraph>

        <Space wrap style={{ marginBottom: 16 }}>

          <Select

            allowClear

            placeholder="资源类型"

            value={type || undefined}

            onChange={(value) => { setType(value || ""); setPage(1); }}

            options={TYPES}

            style={{ width: 180 }}

          />

          <Select

            allowClear

            placeholder="状态"

            value={status || undefined}

            onChange={(value) => { setStatus(value || ""); setPage(1); }}

            options={["draft", "binding", "bound", "archived"].map((value) => ({ value, label: value }))}

            style={{ width: 140 }}

          />

          <Input.Search

            allowClear

            placeholder="搜索标题、来源、分类"

            value={q}

            onChange={(event) => setQ(event.target.value)}

            onSearch={(value) => { setQ(value.trim()); setPage(1); }}

            style={{ width: 280 }}

          />

          <Button icon={<ReloadOutlined />} onClick={load}>刷新</Button>

        </Space>

        <DataTable

          columns={columns}

          rows={state.items}

          loading={state.loading}

          error={state.error}

          onRetry={load}

          page={page}

          pageSize={20}

          total={state.total}

          onPageChange={setPage}

        />

      </Card>



      <FormModal

        title={editing?.id ? "编辑风电资源" : "新建风电资源"}

        open={Boolean(editing)}

        onClose={() => setEditing(null)}

        onSubmit={submit}

        submitting={submitting}

        error={formError}

        width={720}

      >

        {!editing?.id && (

          <Field label="资源类型" required>

            <Select

              value={form.res_type}

              onChange={(value) => {

                const typeMeta = TYPES.find((item) => item.value === value);

                setForm({ ...form, res_type: value, detail_kind: typeMeta?.detail || "table" });

              }}

              options={TYPES.map((item) => ({ value: item.value, label: item.label }))}

            />

          </Field>

        )}

        {!editing?.id && form.res_type === "source" && (

          <Field label="详情类型" hint="普通 CSV 选 table；SCADA 数据字典选 dictionary">

            <Select

              value={form.detail_kind}

              onChange={(value) => setForm({ ...form, detail_kind: value })}

              options={[

                { value: "table", label: "CSV 表格" },

                { value: "dictionary", label: "结构化数据字典" },

              ]}

            />

          </Field>

        )}

        <Field label="标题" required>

          <Input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />

        </Field>

        <Field label="摘要">

          <Input.TextArea rows={3} value={form.summary} onChange={(event) => setForm({ ...form, summary: event.target.value })} />

        </Field>

        <Field label="分类">

          <Input value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} />

        </Field>

        <Field label="地区">

          <Input value={form.region} onChange={(event) => setForm({ ...form, region: event.target.value })} />

        </Field>

        <Field label="年份 / 日期">

          <Input value={form.year_label} onChange={(event) => setForm({ ...form, year_label: event.target.value })} />

        </Field>

        <Field label="文件名">

          <Input value={form.file_name} onChange={(event) => setForm({ ...form, file_name: event.target.value })} />

        </Field>

        <Field label="来源" required>

          <Input value={form.source_name} onChange={(event) => setForm({ ...form, source_name: event.target.value })} />

        </Field>

        <Field label="原始出处" required hint="发布前必填，可填写报告、论文或数据库 URL">

          <Input value={form.origin_ref} onChange={(event) => setForm({ ...form, origin_ref: event.target.value })} />

        </Field>

        <Field label="标签" hint="多个标签用英文逗号分隔">

          <Input value={form.tagsText} onChange={(event) => setForm({ ...form, tagsText: event.target.value })} />

        </Field>

        <Field label="描述 Markdown">

          <MarkdownWorkspace value={form.description_md || ""} onChange={(value) => setForm({ ...form, description_md: value })} />

        </Field>

        <MediaPicker

          label="封面媒体"

          value={form.cover_media_id}

          onChange={(value) => setForm({ ...form, cover_media_id: value.replace(/^media:/, "") })}

        />

      </FormModal>



      <Drawer

        title={detail?.title || "资源文件"}

        width={760}

        open={Boolean(detail)}

        onClose={() => setDetail(null)}

      >

        {detail && (

          <Space orientation="vertical" size={16} style={{ width: "100%" }}>

            <Alert

              type={detail.bind_status === "bound" ? "success" : "warning"}

              showIcon

              title={`状态：${detail.bind_status}`}

              description={`类型：${detail.detail_kind}；来源：${detail.source_name}`}

            />

            <Space wrap>

              <Select

                value={uploadRole}

                onChange={setUploadRole}

                options={FILE_ROLES.map((value) => ({ value, label: value }))}

                style={{ width: 180 }}

              />

              <Upload showUploadList={false} beforeUpload={uploadFile}>

                <Button icon={<UploadOutlined />}>上传并绑定</Button>

              </Upload>

              {publisher && detail.bind_status !== "bound" && (

                <Button type="primary" onClick={() => setPublished(detail, true)}>发布资源</Button>

              )}

            </Space>

            <List

              bordered

              dataSource={detail.files || []}

              locale={{ emptyText: "尚未绑定文件" }}

              renderItem={(file) => (

                <List.Item

                  actions={[

                    <Button

                      key="delete"

                      type="link"

                      danger

                      icon={<DeleteOutlined />}

                      onClick={() => removeFile(file)}

                    >

                      解除

                    </Button>,

                  ]}

                >

                  <List.Item.Meta

                    title={<Space><Tag>{file.role}</Tag><span>{file.file_name}</span></Space>}

                    description={`${file.mime_type} · ${file.size_bytes} bytes`}

                  />

                </List.Item>

              )}

            />

          </Space>

        )}

      </Drawer>



      <DictionaryImportModal

        open={importOpen}

        resources={dictionaryOptions}

        onClose={() => setImportOpen(false)}

        onDone={() => {

          setImportOpen(false);

          load();

        }}

        onChanged={load}

        publisher={publisher}

      />

    </>

  );

}



function defaultRole(detailKind) {

  if (detailKind === "table") return "table";

  if (detailKind === "dictionary") return "source_docx";

  if (detailKind === "report") return "report_pdf";

  return "figure_image";

}



function DictionaryImportModal({ open, resources, onClose, onDone, onChanged, publisher }) {

  const toast = useToast();

  const [resourceId, setResourceId] = useState();

  const [preview, setPreview] = useState(null);

  const [file, setFile] = useState(null);

  const [version, setVersion] = useState(null);

  const [busy, setBusy] = useState(false);



  useEffect(() => {

    if (!open) {

      setPreview(null);

      setFile(null);

      setVersion(null);

    }

  }, [open]);



  async function inspect(uploadFile) {

    try {

      setFile(uploadFile);

      setPreview(await inspectWindDictionary(uploadFile));

      toast.success("预检完成");

    } catch (error) {

      toast.error(error.message);

    }

    return false;

  }



  async function importDraft() {

    if (!resourceId || !file) return;

    setBusy(true);

    try {

      const result = await importWindDictionary(resourceId, file);

      setVersion(result);

      toast.success(`已导入 ${result.version_no}`);

      onChanged();

    } catch (error) {

      toast.error(error.message);

    } finally {

      setBusy(false);

    }

  }



  async function publish() {

    if (!version?.id) return;

    setBusy(true);

    try {

      await publishWindDictionary(version.id);

      toast.success("字典版本已发布");

      onDone();

    } catch (error) {

      toast.error(error.message);

    } finally {

      setBusy(false);

    }

  }



  return (

    <Modal

      title="导入 SCADA 数据字典"

      open={open}

      onCancel={onClose}

      onOk={version ? publish : importDraft}

      okText={version ? "发布版本" : "导入草稿"}

      okButtonProps={{

        disabled: !resourceId || !file || (version ? !publisher : false),

        loading: busy,

      }}

      width={860}

    >

      <Space orientation="vertical" size={14} style={{ width: "100%" }}>

        <Alert

          type="info"

          showIcon

          title="两阶段导入：先检查数量与字段，再写入草稿并发布"

          description="当前支持 Feedback 中小节 6.1-6.15 的同结构 DOCX。"

        />

        <Select

          placeholder="选择数据字典资源"

          value={resourceId}

          onChange={setResourceId}

          options={resources.map((item) => ({ value: item.id, label: item.title }))}

          style={{ width: "100%" }}

        />

        <Upload showUploadList={false} beforeUpload={inspect}>

          <Button icon={<UploadOutlined />}>选择 DOCX 并预检</Button>

        </Upload>

        {preview && (

          <Alert

            type={preview.validation.ok ? "success" : "error"}

            showIcon

            title={`${preview.document_code} ${preview.version_no}`}

            description={`一级分类 ${preview.validation.category_count} · 二级分类 ${preview.validation.subcategory_count} · 测点 ${preview.validation.point_count}`}

          />

        )}

        {preview?.validation?.errors?.length > 0 && (

          <Alert

            type="error"

            showIcon

            title={`校验错误 ${preview.validation.errors.length} 条`}

            description={preview.validation.errors.slice(0, 5).map((item) => item.message).join("；")}

          />

        )}

      </Space>

    </Modal>

  );

}

