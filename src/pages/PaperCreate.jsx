import { ArrowLeftOutlined } from "@ant-design/icons";
import { Button, Card, Typography } from "antd";
import { useNavigate } from "react-router-dom";
import { createPaper } from "../api/papers.js";
import BasicInfoForm from "../components/paper/BasicInfoForm.jsx";
import { useToast } from "../components/Toast.jsx";

/**
 * 新建论文 · 从编辑开始（Plan 12 F2）—— 后台两条创建路径之一。
 *
 * 另一条是 ZIP 整包导入（`PaperImportZip`），它从**上传文档**开始；这条从**基本信息**开始。
 * 两条路径的终点是同一个：编辑器的「基本信息」页签。
 *
 * 为什么先建包再补件，而不是前端攒齐所有东西一次提交：编辑填著录要查期刊、找 DOI，
 * 中途关掉页面就全丢了。先落一条草稿拿到 `paper_id`，之后每一步都是可断点续做的增量保存
 * —— 与著录 / 指标 / 引文页签的现有语义一致。
 */
export default function PaperCreate() {
  const navigate = useNavigate();
  const toast = useToast();

  async function submit(payload) {
    const result = await createPaper(payload);
    toast.success(result.message);
    // 落在基本信息页签：刚填的东西还在眼前，下一步（补著录 / 导文档）也在同一屏
    navigate(`/papers/${result.paper_id}?tab=basic`, { replace: true });
  }

  return (
    <Card
      title="新建论文 · 从编辑开始"
      variant="borderless"
      extra={
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate("/papers")}>
          返回论文库
        </Button>
      }
    >
      <Typography.Paragraph type="secondary">
        只录基本信息即可建包。期刊 / 作者 / 机构 / 卷期 / DOI / 关键词等著录字段在建包后的
        「著录信息」页签维护 —— 一处录入一处校验，不在两个地方问同一批字段。
      </Typography.Paragraph>

      <BasicInfoForm mode="create" onSubmit={submit} />
    </Card>
  );
}
