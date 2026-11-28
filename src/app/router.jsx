import { Suspense, lazy } from "react";
import { Route, Routes } from "react-router-dom";
import Loading from "../components/state/Loading.jsx";
import NotFound from "../components/state/NotFound.jsx";
import AdminLayout from "./AdminLayout.jsx";
import RequireAuth from "./RequireAuth.jsx";

// 路由级代码分割
const Login = lazy(() => import("../pages/Login.jsx"));
const Dashboard = lazy(() => import("../pages/Dashboard.jsx"));
const Users = lazy(() => import("../pages/Users.jsx"));
const Audit = lazy(() => import("../pages/Audit.jsx"));
const Review = lazy(() => import("../pages/Review.jsx"));
const Models = lazy(() => import("../pages/Models.jsx"));
const Profile = lazy(() => import("../pages/Profile.jsx"));
const PaperLibrary = lazy(() => import("../pages/PaperLibrary.jsx"));
const PaperCreate = lazy(() => import("../pages/PaperCreate.jsx"));
const PaperImportZip = lazy(() => import("../pages/PaperImportZip.jsx"));
const PaperEditor = lazy(() => import("../pages/PaperEditor.jsx"));
const Contributors = lazy(() => import("../pages/Contributors.jsx"));
const PaperFeedback = lazy(() => import("../pages/PaperFeedback.jsx"));
const Tasks = lazy(() => import("../pages/Tasks.jsx"));
const Research = lazy(() => import("../pages/Research.jsx"));
const Templates = lazy(() => import("../pages/Templates.jsx"));
const HomeOps = lazy(() => import("../pages/HomeOps.jsx"));
const BoardOps = lazy(() => import("../pages/BoardOps.jsx"));
const Journals = lazy(() => import("../pages/Journals.jsx"));
const MediaLibrary = lazy(() => import("../pages/MediaLibrary.jsx"));
const WindLibrary = lazy(() => import("../pages/WindLibrary.jsx"));

const guard = (element, module, action) => (
  <RequireAuth module={module} action={action}>
    {element}
  </RequireAuth>
);

export default function AppRouter() {
  return (
    <Suspense fallback={<Loading label="页面加载中…" />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          element={
            <RequireAuth module="admin_login">
              <AdminLayout />
            </RequireAuth>
          }
        >
          <Route index element={guard(<Dashboard />, "dashboard", "view")} />
          <Route path="papers" element={guard(<PaperLibrary />, "paper_produce", "view")} />
          <Route path="contributors" element={guard(<Contributors />, "paper_produce", "view")} />
          <Route path="paper-feedback" element={guard(<PaperFeedback />, "paper_produce", "view")} />
          {/* 两条创建路径（Plan 12）。静态段比动态段优先级高，`/papers/new` 不会
              被 `papers/:paperId` 吃掉（react-router 按具体度排序，与书写顺序无关） */}
          <Route path="papers/new" element={guard(<PaperCreate />, "paper_produce", "write")} />
          <Route path="papers/new/zip" element={guard(<PaperImportZip />, "paper_produce", "write")} />
          <Route path="papers/:paperId" element={guard(<PaperEditor />, "paper_produce", "view")} />
          <Route path="tasks" element={guard(<Tasks />, "paper_produce", "view")} />
          <Route path="research" element={guard(<Research />, "research_tools", "view")} />
          <Route path="research/:taskId" element={guard(<Research />, "research_tools", "view")} />
          <Route path="media" element={guard(<MediaLibrary />, "media", "view")} />
          <Route path="wind-resources" element={guard(<WindLibrary />, "resource_library", "view")} />
          <Route path="home-ops" element={guard(<HomeOps />, "home_ops", "write")} />
          <Route path="board-ops" element={guard(<BoardOps />, "board_ops", "write")} />
          <Route path="journals" element={guard(<Journals />, "journal", "view")} />
          <Route path="review" element={guard(<Review />, "review", "publish")} />
          <Route path="templates" element={guard(<Templates />, "template", "view")} />
          <Route path="models" element={guard(<Models />, "model_config", "manage")} />
          <Route path="users" element={guard(<Users />, "user_manage", "manage")} />
          <Route path="audit" element={guard(<Audit />, "audit", "view")} />
          <Route path="profile" element={<Profile />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
