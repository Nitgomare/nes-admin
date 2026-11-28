import {
  AuditOutlined, ApartmentOutlined, BookOutlined, DashboardOutlined,
  DatabaseOutlined, ExperimentOutlined, FileMarkdownOutlined, HistoryOutlined,
  LayoutOutlined, PictureOutlined, ReadOutlined, SafetyCertificateOutlined, SettingOutlined,
  TeamOutlined, TrophyOutlined,
} from "@ant-design/icons";
import { can } from "./AuthContext.jsx";

/**
 * 后台菜单（**分级**，支持任意层级嵌套）——单一真源，侧栏与面包屑都从这里生成。
 *
 * 权限点与后端 `core/rbac.py` 同源：无权限的节点整枝不渲染；父节点在子节点全被
 * 过滤掉时也不显示（不留空目录）。
 *
 * 「学术前沿」是独立的一级菜单，其下挂全部内容生产与数据管理入口。
 */
export const MENU = [
  {
    key: "/",
    label: "控制台",
    icon: <DashboardOutlined />,
    module: "dashboard",
  },
  {
    key: "academic",
    label: "学术前沿",
    icon: <ReadOutlined />,
    module: "paper_produce",
    children: [
      // 建包入口收进论文库页头的「新建论文 ▾」（Plan 12 D1）：建包是论文库的动作，
      // 不该是一个平级菜单项 —— 留着它就等于留着第三条创建入口
      { key: "/papers", label: "论文库", icon: <DatabaseOutlined />, module: "paper_produce" },
      { key: "/contributors", label: "贡献者", icon: <TeamOutlined />, module: "paper_produce" },
      { key: "/paper-feedback", label: "问题反馈", icon: <ReadOutlined />, module: "paper_produce" },
      { key: "/tasks", label: "生成任务", icon: <ExperimentOutlined />, module: "paper_produce" },
      { key: "/research", label: "AI 生成任务队列", icon: <ExperimentOutlined />, module: "research_tools" },
      // 榜单版式的运营位与公共字典（Plan 07）
      { key: "/board-ops", label: "榜单运营", icon: <TrophyOutlined />, module: "board_ops", action: "write" },
      { key: "/journals", label: "期刊库", icon: <BookOutlined />, module: "journal" },
      { key: "/templates", label: "模板管理", icon: <FileMarkdownOutlined />, module: "template" },
    ],
  },
  {
    // 素材库跨模块共用（文献封面 / 首页运营位 / 风电资源），故为一级菜单
    key: "/media",
    label: "素材库",
    icon: <PictureOutlined />,
    module: "media",
  },
  {
    key: "/wind-resources",
    label: "风电资源",
    icon: <DatabaseOutlined />,
    module: "resource_library",
  },
  {
    key: "/home-ops",
    label: "首页运营",
    icon: <LayoutOutlined />,
    module: "home_ops",
    action: "write",
  },
  {
    key: "/review",
    label: "内容审核",
    icon: <SafetyCertificateOutlined />,
    module: "review",
    action: "publish",
  },
  {
    key: "system",
    label: "系统配置",
    icon: <SettingOutlined />,
    children: [
      { key: "/models", label: "模型配置", icon: <ApartmentOutlined />, module: "model_config", action: "manage" },
      { key: "/users", label: "用户管理", icon: <TeamOutlined />, module: "user_manage", action: "manage" },
      { key: "/audit", label: "审计日志", icon: <AuditOutlined />, module: "audit" },
    ],
  },
];

// 不进侧栏、但需要面包屑与页头的路由（详情页等）
export const EXTRA_CRUMBS = {
  "/profile": [{ label: "我的账号", icon: <HistoryOutlined /> }],
};

const visible = (user, node) =>
  !node.module || can(user, node.module, node.action || "view");

/** 按权限裁剪出 antd Menu 的 items（父节点无可见子节点时一并隐藏） */
export function menuItems(user, nodes = MENU) {
  return nodes
    .map((node) => {
      if (!visible(user, node)) return null;
      if (!node.children) return { key: node.key, label: node.label, icon: node.icon };
      const children = menuItems(user, node.children);
      return children.length
        ? { key: node.key, label: node.label, icon: node.icon, children }
        : null;
    })
    .filter(Boolean);
}

/** 路由 → 祖先链（面包屑 + 默认展开的 SubMenu） */
export function trailFor(pathname, nodes = MENU, parents = []) {
  for (const node of nodes) {
    if (node.children) {
      const hit = trailFor(pathname, node.children, [...parents, node]);
      if (hit) return hit;
    } else if (node.key !== "/" && pathname.startsWith(node.key)) {
      return [...parents, node];
    } else if (node.key === "/" && pathname === "/") {
      return [...parents, node];
    }
  }
  return parents.length ? null : [];
}

/** 当前应高亮的叶子 key（详情页如 /papers/xxx 仍高亮「论文库」） */
export const selectedKey = (pathname) => {
  const trail = trailFor(pathname) || [];
  const leaf = trail[trail.length - 1];
  return leaf ? [leaf.key] : [];
};

export const openKeysFor = (pathname) =>
  (trailFor(pathname) || []).filter((n) => n.children).map((n) => n.key);
