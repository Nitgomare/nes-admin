import React from "react";

/**
 * 本地调试用错误边界：捕获渲染异常并显示在页面上。
 * 仅用于本地二次开发排障，不属于原始项目代码。
 */
export default class DebugBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { err: null };
  }
  static getDerivedStateFromError(err) {
    return { err };
  }
  componentDidCatch(err, info) {
    window.__realError = (err && err.stack) || String(err);
    // eslint-disable-next-line no-console
    console.error("=== REAL ERROR ===", err, info);
  }
  render() {
    if (this.state.err) {
      return (
        <pre style={{ padding: 24, color: "#c00", fontSize: 12, whiteSpace: "pre-wrap" }}>
          {String((this.state.err && this.state.err.stack) || this.state.err)}
        </pre>
      );
    }
    return this.props.children;
  }
}
