import { Alert, Button, Card, Descriptions, Drawer, Input, List, Select, Space, Tabs, Tag, Typography } from "antd";

import { useCallback, useEffect, useState } from "react";

import { Link } from "react-router-dom";

import { getReviewDetail, listReview, submitReview } from "../api/review.js";

import DataTable from "../components/DataTable.jsx";

import RedlineBadge from "../components/RedlineBadge.jsx";

import ErrorRetry from "../components/state/ErrorRetry.jsx";

import Loading from "../components/state/Loading.jsx";

import { useDialog, useToast } from "../components/Toast.jsx";



import ContributionReview from "./ContributionReview.jsx";



const fmt = (d) => (d ? new Date(d).toLocaleString("zh-CN", { hour12: false }) : "—");

const STATUS_LABEL = {

  draft: "修改中",

  generating: "生成中",

  pending_review: "待审核",

  published: "已发布",

  archived: "已归档",

  rejected: "已拒绝",

};

const STATUS_COLOR = {

  draft: "default",

  generating: "processing",

  pending_review: "warning",

  published: "success",

  archived: "default",

  rejected: "error",

};



export default function Review() {

  return <Card title="内容审核" variant="borderless"><Tabs items={[

    { key: "literature", label: "文献审核", children: <LegacyReview /> },

    { key: "contributions", label: "个人投稿", children: <ContributionReview /> },

  ]} /></Card>;

}



function LegacyReview() {

  const toast = useToast();

  const [query, setQuery] = useState({ type: "paper", status: "pending_review", q: "" });

  const [page, setPage] = useState(1);

  const [state, setState] = useState({ loading: true, error: null, items: [], total: 0 });

  const [selected, setSelected] = useState(null);



  const load = useCallback(() => {

    setState((s) => ({ ...s, loading: true, error: null }));

    const params = Object.fromEntries(Object.entries(query).filter(([, v]) => v));

    listReview({ ...params, page, page_size: 20 })

      .then((d) => setState({ loading: false, error: null, items: d.items, total: d.total }))

      .catch((e) => setState({ loading: false, error: e, items: [], total: 0 }));

  }, [query, page]);



  useEffect(load, [load]);



  const columns = [

    { key: "title", title: "标题" },

    { key: "entity_type", title: "类型", width: 80 },

    { key: "source", title: "来源", render: (r) => r.source || "—" },

    { key: "submitter", title: "提交人", render: (r) => r.submitter || "—" },

    { key: "submitted_at", title: "提交时间", width: 170, render: (r) => fmt(r.submitted_at) },

    {

      key: "status",

      title: "状态",

      render: (r) => <Tag color={STATUS_COLOR[r.status]}>{STATUS_LABEL[r.status] || r.status}</Tag>,

    },

    {

      key: "redline",

      title: "红线",

      render: (r) => (

        <RedlineBadge redline={{ checked: r.redline_checked, hits: [] }} blocked={r.redline_blocked} />

      ),

    },

    {

      key: "ops",

      title: "操作",

      width: 140,

      render: (r) => (

        <Space size={4}>

          <Button

            type="link"

            size="small"

            onClick={() => setSelected({ entity: r.entity_type, id: r.entity_id })}

          >

            审核

          </Button>

          {r.entity_type === "paper" && (

            <Link to={`/papers/${r.entity_id}`}>

              <Button type="link" size="small">

                查看正文

              </Button>

            </Link>

          )}

        </Space>

      ),

    },

  ];



  return (

    <>

      <Typography.Paragraph type="secondary">

        AI 生成与人工上传内容统一入列。通过 = 发布，退回 = 回到修改中（必填意见），拒绝 = 归档；红线结果当前只作审核提示。

      </Typography.Paragraph>



      <Space wrap style={{ marginBottom: 16 }}>

        <Select

          style={{ width: 200 }}

          value={query.type}

          onChange={(type) => {

            setPage(1);

            setQuery({ ...query, type });

          }}

          options={[

            { value: "paper", label: "文献" },

            { value: "dataset", label: "数据集（随模块接入）" },

            { value: "chart", label: "图表（随模块接入）" },

          ]}

        />

        <Select

          style={{ width: 150 }}

          value={query.status}

          onChange={(status) => {

            setPage(1);

            setQuery({ ...query, status });

          }}

          options={[

            { value: "pending_review", label: "待审核" },

            { value: "draft", label: "修改中" },

            { value: "", label: "全部待办" },

          ]}

        />

        <Input.Search

          allowClear

          placeholder="搜索标题 / 编号"

          style={{ width: 240 }}

          value={query.q}

          onChange={(e) => {

            setPage(1);

            setQuery({ ...query, q: e.target.value });

          }}

        />

      </Space>



      <DataTable

        columns={columns}

        rows={state.items}

        rowKey={(r) => `${r.entity_type}:${r.entity_id}`}

        loading={state.loading}

        error={state.error}

        onRetry={load}

        empty="当前没有待审内容"

        page={page}

        pageSize={20}

        total={state.total}

        onPageChange={setPage}

      />



      {selected && (

        <ReviewPanel

          entity={selected.entity}

          id={selected.id}

          onClose={() => setSelected(null)}

          onDone={(message) => {

            toast.success(message);

            setSelected(null);

            load();

          }}

          onError={(message) => toast.error(message)}

        />

      )}

    </>

  );

}



function ReviewPanel({ entity, id, onClose, onDone, onError }) {

  const dialog = useDialog();

  const [detail, setDetail] = useState(null);

  const [error, setError] = useState(null);

  const [comment, setComment] = useState("");

  const [busy, setBusy] = useState(false);



  const load = useCallback(() => {

    setError(null);

    getReviewDetail(entity, id).then(setDetail).catch(setError);

  }, [entity, id]);



  useEffect(load, [load]);



  async function run(action) {

    setBusy(true);

    try {

      const res = await submitReview(entity, id, action, comment.trim() || null);

      onDone(res.message);

    } catch (e) {

      onError(e.message);

      setError(e);

      load();

    } finally {

      setBusy(false);

    }

  }



  function act(action) {

    if (action === "return" && !comment.trim()) {

      setError({ message: "退回必须填写修改意见" });

      return;

    }

    if (action === "reject") {

      dialog.confirm({

        title: "确认拒绝并归档该内容？",

        content: "归档后不再出现在待办列表，内容也不会进入前台。",

        okText: "拒绝并归档",

        okButtonProps: { danger: true },

        cancelText: "取消",

        onOk: () => run(action),

      });

      return;

    }

    run(action);

  }



  return (

    <Drawer

      title={`审核详情 · ${id}`}

      open

      onClose={onClose}

      width={720}

      footer={

        <Space style={{ display: "flex", justifyContent: "flex-end" }}>

          <Button onClick={onClose} disabled={busy}>

            关闭

          </Button>

          <Button danger onClick={() => act("reject")} disabled={busy || !detail}>

            拒绝

          </Button>

          <Button onClick={() => act("return")} disabled={busy || !detail}>

            退回

          </Button>

          <Button

            type="primary"

            loading={busy}

            onClick={() => act("approve")}

            disabled={busy || !detail}

          >

            通过并发布

          </Button>

        </Space>

      }

    >

      {!detail && !error && <Loading label="加载审核详情…" />}

      {error && !detail && <ErrorRetry error={error} onRetry={load} />}

      {detail && (

        <Space orientation="vertical" size={16} style={{ width: "100%" }}>

          <Descriptions size="small" column={2} bordered items={

            Object.entries(detail.fields).map(([k, v]) => ({

              key: k,

              label: k,

              children: v === null || v === undefined || v === "" ? "—" : String(v),

            }))

          } />



          <div>

            <Typography.Title level={5}>

              红线校验 <RedlineBadge redline={detail.redline} />

            </Typography.Title>

            {detail.redline.hits.length === 0 ? (

              <Typography.Text type="secondary">无命中</Typography.Text>

            ) : (

              <List

                size="small"

                dataSource={detail.redline.hits}

                renderItem={(h) => (

                  <List.Item>

                    <Typography.Text type="warning">

                      [{h.level}] {h.rule}：{h.message}

                      {h.locator ? ` · ${h.locator}` : ""}

                    </Typography.Text>

                  </List.Item>

                )}

              />

            )}

          </div>



          <div>

            <Typography.Title level={5}>产物文件（8 件套，英文评述可选）</Typography.Title>

            {detail.files.length === 0 ? (

              <Typography.Text type="secondary">尚无产物文件。</Typography.Text>

            ) : (

              <List

                size="small"

                dataSource={detail.files}

                renderItem={(f) => (

                  <List.Item>

                    <Space>

                      <Tag>{f.seq}</Tag>

                      <b>{f.file_type}</b>

                      <span>{f.file_name}</span>

                      <Typography.Text type="secondary">v{f.version}</Typography.Text>

                    </Space>

                  </List.Item>

                )}

              />

            )}

          </div>



          <div>

            <Typography.Title level={5}>流转记录</Typography.Title>

            <List

              size="small"

              dataSource={detail.history}

              locale={{ emptyText: "暂无记录" }}

              renderItem={(h) => (

                <List.Item>

                  {fmt(h.created_at)} · {h.actor_name || "系统"} · {h.action}

                  {h.comment ? ` · ${h.comment}` : ""}

                </List.Item>

              )}

            />

          </div>



          <div>

            <Typography.Title level={5}>审核意见（退回必填）</Typography.Title>

            <Input.TextArea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />

          </div>



          {error && <Alert type="error" showIcon title={error.message} />}

        </Space>

      )}

    </Drawer>

  );

}

