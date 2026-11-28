import { PlusOutlined, ReloadOutlined } from "@ant-design/icons";

import { Alert, Button, Card, Input, InputNumber, Select, Space, Tag, Typography } from "antd";

import { useCallback, useEffect, useState } from "react";

import { createJournal, deleteJournal, listJournals, updateJournal } from "../api/board.js";

import { can, useAuth } from "../app/AuthContext.jsx";

import DataTable from "../components/DataTable.jsx";

import FormModal, { Field } from "../components/FormModal.jsx";

import { useDialog, useToast } from "../components/Toast.jsx";



/**

 * 期刊库（Plan 07 BD-FA-05）。

 *

 * 期刊是**跨论文的公共字典**：影响因子改一个数字，所有引用它的详情页右栏都会跟着变，

 * 所以删除只给 admin，且删除时只把文献的期刊字段置空、不级联删文献。

 *

 * 「影响因子 / 分区」属于对外展示的指标，来源说明会随它一起显示在前台期刊卡上

 * （PRD §1.4：上页面的数字必须说得清出处）。

 */



const EMPTY = {

  name: "",

  nameAbbr: "",

  publisher: "",

  issn: "",

  impactFactor: null,

  // 标准 #8：JCR 四分位值域受控 Q1–Q4；中科院/SCI 分区（「SCI 一区」）是另一种口径，各占一列

  jcrQuartile: null,

  sciZone: "",

  homepage: "",

  // 红线：IF / 分区要说清是哪个来源、哪一年 —— 前台把两者拼成一句显示在期刊卡上

  metricSource: "",

  metricYear: null,

};



export default function Journals() {

  const toast = useToast();

  const dialog = useDialog();

  const { user } = useAuth();

  const writable = can(user, "journal", "write");

  const removable = can(user, "journal", "manage");



  const [state, setState] = useState({ loading: true, error: null, items: [] });

  const [keyword, setKeyword] = useState("");

  const [q, setQ] = useState("");

  const [editing, setEditing] = useState(null);

  const [form, setForm] = useState(EMPTY);

  const [error, setError] = useState(null);



  useEffect(() => {

    const timer = setTimeout(() => setQ(keyword.trim()), 250);

    return () => clearTimeout(timer);

  }, [keyword]);



  const load = useCallback(() => {

    setState((s) => ({ ...s, loading: true, error: null }));

    listJournals(q || undefined)

      .then((items) => setState({ loading: false, error: null, items }))

      .catch((e) => setState({ loading: false, error: e, items: [] }));

  }, [q]);



  useEffect(load, [load]);



  function open(row) {

    setEditing(row || {});

    setForm(row ? { ...EMPTY, ...row } : EMPTY);

    setError(null);

  }



  async function submit() {

    try {

      if (editing?.id) await updateJournal(editing.id, form);

      else await createJournal(form);

      setEditing(null);

      load();

      toast.success("已保存");

    } catch (e) {

      setError(e.message);

    }

  }



  function remove(row) {

    dialog.confirm({

      title: `删除期刊「${row.name}」？`,

      content:

        row.paperCount > 0

          ? `有 ${row.paperCount} 篇文献引用它，删除后这些文献的期刊字段会被置空（文献本身不受影响）。`

          : "该期刊尚未被任何文献引用。",

      okText: "删除",

      okButtonProps: { danger: true },

      onOk: async () => {

        try {

          const result = await deleteJournal(row.id);

          load();

          toast.success(`已删除，${result.detached} 篇文献的期刊字段已置空`);

        } catch (e) {

          toast.error(e.message);

        }

      },

    });

  }



  const columns = [

    {

      key: "name",

      title: "期刊",

      render: (r) => (

        <>

          <Typography.Text strong>{r.name}</Typography.Text>

          {r.nameAbbr && (

            <div>

              <Typography.Text type="secondary">{r.nameAbbr}</Typography.Text>

            </div>

          )}

        </>

      ),

    },

    { key: "publisher", title: "出版商", width: 150, render: (r) => r.publisher || "—" },

    {

      key: "impactFactor",

      title: "影响因子 / 等级",

      width: 240,

      render: (r) => (

        <Space size={6} wrap>

          {r.impactFactor != null && <Tag color="blue">IF {r.impactFactor}</Tag>}

          {r.jcrQuartile && <Tag color="geekblue"><a href={r.jcrSourceUrl || undefined} target="_blank" rel="noreferrer">JCR {r.jcrQuartile}</a></Tag>}

          {r.sciZone && <Tag>{r.sciZone}</Tag>}

          {r.sjrQuartile && <Tag color="cyan"><a href={r.sjrUrl} target="_blank" rel="noreferrer">SJR {r.sjrQuartile}（{r.sjrYear}）</a></Tag>}

          {!r.jcrQuartile && !r.sjrQuartile && r.rankStatusLabel && <Tag>{r.rankStatusLabel}</Tag>}

          {r.impactFactor == null && !r.jcrQuartile && !r.sciZone && !r.sjrQuartile && !r.rankStatusLabel && "—"}

        </Space>

      ),

    },

    {

      key: "sourceNote",

      title: "指标来源",

      width: 200,

      render: (r) =>

        r.sourceNote || <Typography.Text type="warning">未标来源</Typography.Text>,

    },

    { key: "paperCount", title: "收录文献", width: 110, render: (r) => r.paperCount },

    {

      key: "ops",

      title: "操作",

      width: 140,

      render: (r) => (

        <Space size={4}>

          {writable && (

            <Button type="link" size="small" onClick={() => open(r)}>

              编辑

            </Button>

          )}

          {removable && (

            <Button type="link" size="small" danger onClick={() => remove(r)}>

              删除

            </Button>

          )}

          {!writable && !removable && "—"}

        </Space>

      ),

    },

  ];



  return (

    <Card

      title="期刊库"

      variant="borderless"

      extra={

        writable && (

          <Button type="primary" icon={<PlusOutlined />} onClick={() => open(null)}>

            新增期刊

          </Button>

        )

      }

    >

      <Typography.Paragraph type="secondary">

        论文详情页右栏的「期刊概况」卡取自这里。

        <strong>「平台收录 N 篇」「本刊榜位」是实时算的</strong>，不用维护；

        影响因子与分区需要标注来源年份，它会跟着数字一起显示在前台。

      </Typography.Paragraph>



      <Alert

        type="info"

        showIcon

        style={{ marginBottom: 16 }}

        title="在文献的「著录信息」里直接填刊名也会自动建期刊"

        description="不必先来这里建一条再回去选。这个页面用于补全出版商、影响因子等公共信息，以及清理重名条目。"

      />



      <Space wrap style={{ marginBottom: 16 }}>

        <Input.Search

          allowClear

          placeholder="搜索刊名"

          style={{ width: 260 }}

          value={keyword}

          onChange={(e) => setKeyword(e.target.value)}

        />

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

        empty="暂无期刊。可在文献的「著录信息」里填刊名自动建立。"

      />



      <FormModal

        title={editing?.id ? "编辑期刊" : "新增期刊"}

        open={Boolean(editing)}

        onClose={() => setEditing(null)}

        onSubmit={submit}

        error={error}

      >

        <Field label="期刊全名" required>

          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />

        </Field>

        <Field label="缩写" hint="右栏热榜的副行显示它，如 Renew. Sustain. Energy Rev.">

          <Input

            value={form.nameAbbr}

            onChange={(e) => setForm({ ...form, nameAbbr: e.target.value })}

          />

        </Field>

        <Field label="出版商">

          <Input

            value={form.publisher}

            onChange={(e) => setForm({ ...form, publisher: e.target.value })}

          />

        </Field>

        <Field label="影响因子">

          <InputNumber

            min={0}

            step={0.001}

            value={form.impactFactor}

            onChange={(v) => setForm({ ...form, impactFactor: v })}

            style={{ width: "100%" }}

          />

        </Field>

        <Field label="JCR 分区" hint="标准 #8：只能是 Q1–Q4；填了它就必须给指标来源与年份">

          <Select

            allowClear

            placeholder="Q1"

            value={form.jcrQuartile}

            onChange={(v) => setForm({ ...form, jcrQuartile: v ?? null })}

            options={["Q1", "Q2", "Q3", "Q4"].map((v) => ({ value: v, label: v }))}

            style={{ width: "100%" }}

          />

        </Field>

        <Field label="SCI 分区" hint="中科院/SCI 分区，与 JCR 四分位不是一回事，各存一列">

          <Input

            placeholder="SCI 一区"

            value={form.sciZone}

            onChange={(e) => setForm({ ...form, sciZone: e.target.value })}

          />

        </Field>

        <Field label="官网">

          <Input

            value={form.homepage}

            onChange={(e) => setForm({ ...form, homepage: e.target.value })}

          />

        </Field>

        <Field

          label="指标来源"

          hint="如 Journal Citation Reports；填了影响因子或 JCR 分区时**必填**（否则保存 422）"

        >

          <Input

            placeholder="JCR"

            value={form.metricSource}

            onChange={(e) => setForm({ ...form, metricSource: e.target.value })}

          />

        </Field>

        <Field label="指标年份" hint="影响因子与 JCR 分区对应的年份；同上，填了指标就必填">

          <InputNumber

            min={1900}

            max={2200}

            value={form.metricYear}

            onChange={(v) => setForm({ ...form, metricYear: v })}

            style={{ width: "100%" }}

          />

        </Field>

        <Field label="ISSN">

          <Input value={form.issn} onChange={(e) => setForm({ ...form, issn: e.target.value })} />

        </Field>

      </FormModal>

    </Card>

  );

}

