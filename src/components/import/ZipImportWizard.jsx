import { useNavigate } from "react-router-dom";

import SharedZipImportWizard from "../../../shared/import/ZipImportWizard.jsx";

import { commitZip, extractZipMeta, inspectZip } from "../../api/papers.js";

import { useToast } from "../Toast.jsx";



const api = { commitZip, extractZipMeta, inspectZip };

export default function ZipImportWizard(props) {

  const navigate = useNavigate();

  const toast = useToast();

  return <SharedZipImportWizard {...props} api={api} toast={toast} onEdit={result => navigate(`/papers/${result.paper_id}?tab=basic`)} />;

}

