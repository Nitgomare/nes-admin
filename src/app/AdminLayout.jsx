import { DownOutlined, LogoutOutlined, MenuFoldOutlined, MenuUnfoldOutlined, UserOutlined } from "@ant-design/icons";
import { Avatar, Breadcrumb, Button, Dropdown, Layout, Menu, Space, Tag, Typography } from "antd";
import { useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { ROLE_LABEL, useAuth } from "./AuthContext.jsx";
import { MENU, menuItems, openKeysFor, selectedKey, trailFor } from "./menu.jsx";
import { version as appVersion } from "../../package.json";

const { Header, Sider, Content } = Layout;

const ROLE_COLOR = { admin: "blue", editor: "cyan", user: "default" };

/**
 * 后台外壳：可折叠侧栏 + **分级菜单** + 面包屑 + 用户菜单。
 * 菜单结构与权限裁剪都来自 `menu.jsx`（单一真源）；前端隐藏 ≠ 后端放行，路由与接口另有守卫。
 */
export default function AdminLayout() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [openKeys, setOpenKeys] = useState(() => openKeysFor(pathname));

  // 跨菜单跳转（如控制台快捷入口）时同步展开对应分组
  useEffect(() => {
    setOpenKeys((prev) => {
      const next = openKeysFor(pathname);
      return next.every((k) => prev.includes(k)) ? prev : [...new Set([...prev, ...next])];
    });
  }, [pathname]);

  const trail = trailFor(pathname) || [];
  const crumbs = [
    { title: "后台管理" },
    ...trail.map((node) => ({
      title: node.children ? node.label : <a onClick={() => navigate(node.key)}>{node.label}</a>,
    })),
  ];

  const userMenu = {
    items: [
      { key: "profile", icon: <UserOutlined />, label: "我的账号" },
      { type: "divider" },
      { key: "logout", icon: <LogoutOutlined />, label: "退出登录", danger: true },
    ],
    onClick: async ({ key }) => {
      if (key === "profile") return navigate("/profile");
      await signOut();
      navigate("/login", { replace: true });
    },
  };

  return (
    <Layout style={{ minHeight: "100vh" }}>
      <Sider
        theme="dark"
        collapsible
        collapsed={collapsed}
        onCollapse={setCollapsed}
        trigger={null}
        width={228}
        breakpoint="lg"
        onBreakpoint={setCollapsed}
      >
        <div className="brand">
          <span className="brand-orb"><span className="brand-wave" /></span>
          {!collapsed && <span className="brand-text"><span className="brand-name">新能源奇点</span><small className="brand-version">v{appVersion}</small><span className="brand-caption">后台管理</span></span>}
        </div>
        <Menu
          theme="dark"
          mode="inline"
          items={menuItems(user, MENU)}
          selectedKeys={selectedKey(pathname)}
          openKeys={openKeys}
          onOpenChange={setOpenKeys}
          onClick={({ key }) => navigate(key)}
        />
      </Sider>

      <Layout>
        <Header className="admin-header">
          <Space size={12}>
            <Button
              type="text"
              icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              onClick={() => setCollapsed((v) => !v)}
              aria-label={collapsed ? "展开菜单" : "收起菜单"}
            />
            <Breadcrumb items={crumbs} />
          </Space>

          <Dropdown menu={userMenu} trigger={["click"]}>
            <Space className="admin-user" size={8}>
              <Avatar size={28} icon={<UserOutlined />} />
              <Typography.Text strong>{user?.username}</Typography.Text>
              <Tag color={ROLE_COLOR[user?.role]}>{ROLE_LABEL[user?.role] || user?.role}</Tag>
              <DownOutlined style={{ fontSize: 11 }} />
            </Space>
          </Dropdown>
        </Header>

        <Content className="admin-content">
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
