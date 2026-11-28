import { Card, Typography } from "antd";
export default function ZipImportPanel({ children, extra }) {
  return <Card title="ZIP 导入 · 一次性导入并分析" variant="borderless" extra={extra}>
    <Typography.Paragraph type="secondary">一次识别 PDF / Markdown / HTML 与图片目录，不必再逐件切标签页导入。上传后先出识别报告，确认无误再落库；图片按落盘名归一化，正文引用会同步改写。</Typography.Paragraph>
    {children}
  </Card>;
}
