import { ImportOutlined, PlusOutlined, ReloadOutlined } from "@ant-design/icons";
import { Alert, Button, Checkbox, Input, InputNumber, Select, Space, Tag, Typography } from "antd";
import { useCallback, useEffect, useState } from "react";
import { createRef, deleteRef, importRefs, listRefs, updateRef } from "../../api/papers.js";
import DataTable from "../DataTable.jsx";
import FormModal, { Field } from "../FormModal.jsx";
import { useDialog, useToast } from "../Toast.jsx";

/**
 * 参考文献 / 引证文献维护（Plan 07 BD-FA-03）。
 *
 * 两类的**来源要求不同**，界面上说清楚：
 * - **参考文献**由流水线从原文的参考文献段解析而来（AF-15 禁虚构）。人工新增是补漏，
 *   不是创作——`ref_text` 必须是原文里真实存在的那一条。
 * - **引证文献**平台没有引文数据源，只能人工/外部导入，因此 `sourceNote` 强制必填，
 *   后端也会拒绝无来源的写入。
 *
 * 一条都没有时前台**不渲染对应 Tab**，所以这里空着是合法状态，不必凑数。
 */

const PAGE_SIZE = 50;

const EMPTY = {
  idxNo: null,
  title: "",
  refText: "",
  doi: "",
  citedCount: null,
  indexedAt: "",
  citeLocus: "",
  relevance: "normal",
  linkPaperId: "",
  sourceNote: "",
};

export default function RefsTable({ paperId, kind, writable, onChanged }) {
  const toast = useToast();
  const dialog = useDialog();
  const isCiting = kind === "citing";

  const [state, setState] = useState({ loading: true, error: null, items: [], total: 0 });
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [imp, setImp] = useState({ format: "text", content: "", sourceNote: "", replace: false });

  const load = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    listRefs(paperId, kind, page, PAGE_SIZE)
      .then((d) => setState({ loading: false, error: null, items: d.items, total: d.total }))
      .catch((e) => setState({ loading: false, error: e, items: [], total: 0 }));
  }, [paperId, kind, page]);

  useEffect(load, [load]);

  function open(row) {
    setEditing(row || {});
    setForm(row ? { ...EMPTY, ...row } : EMPTY);
    setError(null);
  }

  async function submit() {
    try {
      const payload = { ...form, indexedAt: form.indexedAt || null };
      if (editing?.id) await updateRef(paperId, editing.id, payload);
      else await createRef(paperId, kind, payload);
      setEditing(null);
      load();
      onChanged?.();
      toast.success("已保存");
    } catch (e) {
      setError(e.message);
    }
  }

  function remove(row) {
    dialog.confirm({
      title: "删除这条引文？",
      content: row.title || row.refText.slice(0, 60),
      okText: "删除",
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await deleteRef(paperId, row.id);
          load();
          onChanged?.();
          toast.success("已删除");
        } catch (e) {
          toast.error(e.message);
        }
      },
    });
  }

  async function doImport() {
    try {
      const result = await importRefs(paperId, { ...imp, kind });
      setImportOpen(false);
      setImp({ format: "text", content: "", sourceNote: "", replace: false });
      load();
      onChanged?.();
      toast.success(`已导入 ${result.imported} 条`);
    } catch (e) {
      setError(e.message);
    }
  }

  const columns = [
    { key: "idxNo", title: "#", width: 60, render: (r) => r.idxNo },
    {
      key: "refText",
      title: "引文",
      render: (r) => (
        <>
          {r.title && <div><strong>{r.title}</strong></div>}
          <Typography.Text type={r.title ? "secondary" : undefined}>
            {r.refText.replace(/<[^>]+>/g, "")}
          </Typography.Text>
          <div>
            <Space size={6} wrap style={{ marginTop: 4 }}>
              {r.doi && <Tag>{r.doi}</Tag>}
              {r.indexedAt && <Tag>{r.indexedAt} 收录</Tag>}
              {r.citeLocus && <Tag>{r.citeLocus}</Tag>}
              {r.relevance === "high" && <Tag color="blue">高相关</Tag>}
              {r.linkPaperId && <Tag color="green">站内 {r.linkPaperId}</Tag>}
            </Space>
          </div>
        </>
      ),
    },
    { key: "citedCount", title: "被引", width: 90, render: (r) => r.citedCount ?? "—" },
    { key: "sourceNote", title: "来源", width: 180, render: (r) => r.sourceNote || "—" },
    {
      key: "ops",
      title: "操作",
      width: 130,
      render: (r) =>
        writable ? (
          <Space size={4}>
            <Button type="link" size="small" onClick={() => open(r)}>
              编辑
            </Button>
            <Button type="link" size="small" danger onClick={() => remove(r)}>
              删除
            </Button>
          </Space>
        ) : (
          "—"
        ),
    },
  ];

  return (
    <>
      <Alert
        type={isCiting ? "warning" : "info"}
        showIcon
        style={{ marginBottom: 16 }}
        title={isCiting ? "引证文献没有平台数据源" : "参考文献来自原文解析"}
        description={
          isCiting
            ? "别人引用本文的记录只能人工或从外部引文库导入，因此每条都必须填来源。一条都没有时，前台不会显示「引证文献」Tab。"
            : "流水线会从英文原文的参考文献段解析入库。人工新增仅用于补漏——条目必须是原文里真实存在的那一条，不得杜撰作者、刊名或 DOI（PRD 红线）。"
        }
      />

      <Space wrap style={{ marginBottom: 16 }}>
        {writable && (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => open(null)}>
            新增
          </Button>
        )}
        {writable && (
          <Button icon={<ImportOutlined />} onClick={() => setImportOpen(true)}>
            批量导入
          </Button>
        )}
        <Button icon={<ReloadOutlined />} onClick={load}>
          刷新
        </Button>
      </Space>

      <DataTable
        columns={columns}
        rows={state.items}
        loading={state.loading}
        error={state.error}
        onRetry={load}
        empty={isCiting ? "暂无引证文献（前台不会显示该 Tab）" : "暂无参考文献"}
        page={page}
        pageSize={PAGE_SIZE}
        total={state.total}
        onPageChange={setPage}
      />

      <FormModal
        title={editing?.id ? "编辑引文" : "新增引文"}
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        onSubmit={submit}
        error={error}
        width={680}
      >
        <Field label="序号" hint="留空则自动排到末尾">
          <InputNumber
            min={1}
            value={form.idxNo}
            onChange={(v) => setForm({ ...form, idxNo: v })}
            style={{ width: "100%" }}
          />
        </Field>
        {isCiting && (
          <Field label="标题">
            <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </Field>
        )}
        <Field label="引文全文" hint="可用 <i> 标记刊名斜体，其余按原文照录">
          <Input.TextArea
            rows={3}
            value={form.refText}
            onChange={(e) => setForm({ ...form, refText: e.target.value })}
          />
        </Field>
        <Field label="DOI">
          <Input value={form.doi} onChange={(e) => setForm({ ...form, doi: e.target.value })} />
        </Field>
        <Field label="该条被引数">
          <InputNumber
            min={0}
            value={form.citedCount}
            onChange={(v) => setForm({ ...form, citedCount: v })}
            style={{ width: "100%" }}
          />
        </Field>
        {isCiting && (
          <>
            <Field label="收录日期" hint="YYYY-MM-DD">
              <Input
                placeholder="2026-07-12"
                value={form.indexedAt}
                onChange={(e) => setForm({ ...form, indexedAt: e.target.value })}
              />
            </Field>
            <Field label="引用位置">
              <Input
                placeholder="第 3.2、5.1 节"
                value={form.citeLocus}
                onChange={(e) => setForm({ ...form, citeLocus: e.target.value })}
              />
            </Field>
            <Field label="相关度">
              <Select
                value={form.relevance}
                onChange={(v) => setForm({ ...form, relevance: v })}
                options={[
                  { value: "normal", label: "普通" },
                  { value: "high", label: "高相关（出徽标）" },
                ]}
              />
            </Field>
          </>
        )}
        <Field label="站内论文编号" hint="平台已收录这条论文时填，前台出「平台详情」入口">
          <Input
            value={form.linkPaperId}
            onChange={(e) => setForm({ ...form, linkPaperId: e.target.value })}
          />
        </Field>
        <Field label="来源" required={isCiting} hint={isCiting ? "必填：这条引证记录从哪来" : "可选"}>
          <Input
            value={form.sourceNote}
            onChange={(e) => setForm({ ...form, sourceNote: e.target.value })}
          />
        </Field>
      </FormModal>

      <FormModal
        title="批量导入引文"
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onSubmit={doImport}
        error={error}
        submitText="导入"
        width={680}
      >
        <Field label="格式">
          <Select
            value={imp.format}
            onChange={(v) => setImp({ ...imp, format: v })}
            options={[
              { value: "text", label: "纯文本（每行一条）" },
              { value: "bibtex", label: "BibTeX" },
              { value: "ris", label: "RIS" },
            ]}
          />
        </Field>
        <Field label="内容">
          <Input.TextArea
            rows={10}
            value={imp.content}
            onChange={(e) => setImp({ ...imp, content: e.target.value })}
            placeholder="粘贴 BibTeX / RIS 文本，或每行一条引文"
          />
        </Field>
        <Field label="来源" required={isCiting}>
          <Input
            value={imp.sourceNote}
            onChange={(e) => setImp({ ...imp, sourceNote: e.target.value })}
            placeholder="如：Scopus 导出 2026-08-24"
          />
        </Field>
        <Field label="导入方式">
          <Checkbox
            checked={imp.replace}
            onChange={(e) => setImp({ ...imp, replace: e.target.checked })}
          >
            覆盖该类现有全部条目（不勾选为追加）
          </Checkbox>
        </Field>
      </FormModal>
    </>
  );
}
