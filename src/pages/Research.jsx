import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import ResearchWorkbench from "../../shared/research/ResearchWorkbench.jsx";
import { useAuth } from "../app/AuthContext.jsx";
import { researchApi } from "../api/research.js";

export default function Research() {
  const { user } = useAuth();
  const { taskId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  function contribution(draft) {
    const origin = import.meta.env.VITE_WEB_URL || (import.meta.env.DEV ? `${location.protocol}//${location.hostname}:5173` : location.origin);
    location.assign(`${origin}/studio/${draft.id}`);
  }
  const initialFilters = Object.fromEntries(["tool", "status"].filter((key) => params.has(key)).map((key) => [key, params.get(key)]));
  if (params.get("paperId")) initialFilters.paper_id = params.get("paperId");
  return <ResearchWorkbench key={taskId || "queue"} api={researchApi} user={user} admin taskId={taskId} initialFilters={initialFilters} paperId={params.get("paperId") || ""} onPaper={(id) => navigate(`/papers/${id}`)} onOpen={(id) => navigate(`/research/${id}`)} onBack={() => navigate("/research")} onContribution={contribution} />;
}
