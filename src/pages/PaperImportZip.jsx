import ZipImportPanel from "../../shared/import/ZipImportPanel.jsx";

import { ArrowLeftOutlined } from "@ant-design/icons";

import { Button } from "antd";

import { useNavigate } from "react-router-dom";

import ZipImportWizard from "../components/import/ZipImportWizard.jsx";



/**

 * 新建论文 · ZIP 导入（Plan 12 F3）—— 后台两条创建路径之一，从**上传文档**开始。

 *

 * 向导本体是 Plan 09 的两阶段实现（预检只读 → 确认映射 → 落库），本次只改两处：

 * 第一步不再要元数据（改到导入后的「基本信息」页签，见 `ZipImportWizard`），

 * 完成页的「去编辑」落在 `?tab=basic`。

 */

export default function PaperImportZip() {

  const navigate = useNavigate();



  return (

    <ZipImportPanel

      extra={

        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate("/papers")}>

          返回论文库

        </Button>

      }

    >

      {/* 不在 onDone 里自动跳转：完成页还有导入摘要要看（重写了几处引用、哪些图没被引用），

          去编辑由用户点完成页那颗按钮 */}

      <ZipImportWizard />

    </ZipImportPanel>

  );

}

