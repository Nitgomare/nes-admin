/**
 * 共享 Markdown 渲染器（Plan 09 · ZP-SH-01 / D5）。
 *
 * **一份实现，两端共用。** 在此之前 `web/src/lib/markdown.js`（192 行）与
 * `admin/src/lib/markdown.js`（128 行）是两份独立实现、各自演化——0820 反馈第三节(三)
 * 点名的「后台看起来正常、发布后样式或图片失效」5 条，根因就是这个漂移。
 * 两端各自在 `vite.config.js` 里 alias 到这里，**不引入 monorepo workspace**：
 * web 与 admin 是两套独立 Vite 构建（Plan 06 冻结的技术底座），alias 是改动最小的做法。
 *
 * 仍然自己实现而不引三方库，理由未变：前台零新增依赖、输出结构完全可控（标题带稳定
 * id 供 TOC 定位）、以及**先转义再解析**——正文来自 AI 流水线与人工编辑，绝不让原始
 * HTML 直通到 innerHTML。HTML 白名单是在「全部转义」之上**按需放行**，不是反过来。
 *
 * 支持：标题 / 段落 / 有序·无序列表 / 表格 / 引用 / 代码块 / `$$` 公式块 / 加粗 /
 * 斜体 / 行内代码 / 链接 / 图片（相对路径按 imageBase 补全 + 懒加载）
 * ＋ Plan 09 补齐的四项（0820 反馈里渲染失败的语法）：
 *
 *   分隔线 `---` / `***` / `------`   过去完全不支持，正文里直接出现字面量
 *   无前导竖线表格 `A|B|C`            过去必须以 `|` 开头，技术追踪的整张表塌成一段文字
 *   HTML 白名单 `<details>/<summary>` 过去 escapeHtml 先转义，标签原样显示
 *   `:::` 容器 `:::color4`            过去全仓库无处理，原样显示
 */

// ---------------------------------------------------------------- 安全白名单

/** 块级放行标签：正文排版需要，且不引入脚本执行面 */
const BLOCK_TAGS = new Set([
  "details", "summary", "div", "section", "article", "aside", "figure", "figcaption",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "colgroup", "col",
  "ul", "ol", "li", "dl", "dt", "dd", "blockquote", "pre", "hr", "p",
  "h1", "h2", "h3", "h4", "h5", "h6",
]);

/** 行内放行标签 */
const INLINE_TAGS = new Set([
  "a", "img", "br", "span", "strong", "b", "em", "i", "u", "s", "del", "ins",
  "code", "kbd", "mark", "small", "sup", "sub", "abbr", "cite", "q", "time",
]);

const ALLOWED_TAGS = new Set([...BLOCK_TAGS, ...INLINE_TAGS]);

/** 连内容一起丢弃的标签：它们的「内容」就是可执行体 */
const DROP_WITH_CONTENT = /<\s*(script|style|iframe|object|embed|template|noscript)\b[\s\S]*?<\s*\/\s*\1\s*>/gi;
const DROP_SELF = /<\s*(script|style|iframe|object|embed|link|meta|base|form|input|button)\b[^>]*>/gi;

/** 属性白名单：按标签给，没列到的一律丢。`on*` 与 `javascript:` 永不放行 */
const GLOBAL_ATTRS = new Set(["class", "id", "title", "align", "dir", "lang", "style"]);
const TAG_ATTRS = {
  a: new Set(["href", "target", "rel", "download"]),
  img: new Set(["src", "alt", "width", "height", "loading", "decoding", "srcset", "sizes"]),
  td: new Set(["colspan", "rowspan", "headers", "scope"]),
  th: new Set(["colspan", "rowspan", "headers", "scope"]),
  col: new Set(["span"]),
  colgroup: new Set(["span"]),
  ol: new Set(["start", "type", "reversed"]),
  details: new Set(["open"]),
  time: new Set(["datetime"]),
  abbr: new Set(["title"]),
  q: new Set(["cite"]),
  blockquote: new Set(["cite"]),
};

/** style 只留排版声明：`url()` / `expression()` / `@import` / `behavior` 都是执行面 */
const UNSAFE_STYLE = /(expression\s*\(|url\s*\(|@import|behaviou?r\s*:|javascript\s*:|-moz-binding)/i;
const UNSAFE_URL = /^\s*(javascript|vbscript|data\s*:(?!image\/(png|jpe?g|gif|webp|avif|bmp)))/i;

const escapeHtml = (text) =>
  String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const escapeAttr = (text) => escapeHtml(text).replace(/"/g, "&quot;");

/** 标题 → 稳定 slug（同名标题追加序号，保证锚点唯一） */
function slugify(text, used) {
  const base =
    String(text)
      .toLowerCase()
      .replace(/[^\w一-鿿]+/g, "-")
      .replace(/^-+|-+$/g, "") || "section";
  const count = (used.get(base) || 0) + 1;
  used.set(base, count);
  return count > 1 ? `${base}-${count}` : base;
}

/**
 * 相对图片路径 → 可访问 URL。
 *
 * Plan 09 的 D2 落地后，落盘名与正文引用在**导入时**就已对齐（`images/fig.2.png`），
 * 这里退化为纯前缀拼接的兜底：仍然容忍作者写 `./images/x.png`，但不再猜大小写——
 * 猜错就是给读者一张不相干的图。
 *
 * `imageBase` 按约定已经指到 `…/assets/images`，所以引用串里的 `images/` 前缀要剥掉，
 * 否则拼出 `…/assets/images/images/fig.2.png` —— 这正是 D2 要根除的那类破图。
 */
const resolveSrc = (src, imageBase) => {
  if (!imageBase || /^(https?:|data:|\/\/|\/|#)/i.test(src)) return src;
  return `${imageBase.replace(/\/$/, "")}/${src.replace(/^\.?\//, "").replace(/^images\//i, "")}`;
};

// ---------------------------------------------------------------- HTML 净化

const TAG_RE = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
const ATTR_RE = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g;

function cleanAttrs(tag, raw, imageBase) {
  const allowed = TAG_ATTRS[tag];
  const out = [];
  let match;
  ATTR_RE.lastIndex = 0;
  while ((match = ATTR_RE.exec(raw))) {
    const name = match[1].toLowerCase();
    if (name.startsWith("on") || name === "srcdoc" || name === "formaction") continue;
    if (!GLOBAL_ATTRS.has(name) && !(allowed && allowed.has(name))) continue;
    let value = match[2] || "";
    if (/^["']/.test(value)) value = value.slice(1, -1);
    if ((name === "href" || name === "src" || name === "cite") && UNSAFE_URL.test(value)) continue;
    if (name === "style" && UNSAFE_STYLE.test(value)) continue;
    if (name === "src" && tag === "img") value = resolveSrc(value, imageBase);
    out.push(`${name}="${escapeAttr(value)}"`);
  }
  if (tag === "a" && /href=/.test(out.join(" ")) && !/target=/.test(out.join(" "))) {
    out.push('target="_blank"', 'rel="noopener"');
  }
  return out.length ? ` ${out.join(" ")}` : "";
}

/**
 * 白名单净化：**不在白名单里的标签被转义成字面量**，而不是静默删掉——
 * 作者写错了标签名要看得见，而不是内容凭空消失。
 */
export function sanitizeHtml(raw, { imageBase } = {}) {
  const stripped = String(raw || "")
    .replace(DROP_WITH_CONTENT, "")
    .replace(DROP_SELF, "");
  return stripped.replace(TAG_RE, (whole, slash, tag, attrs, selfClose) => {
    const name = tag.toLowerCase();
    if (!ALLOWED_TAGS.has(name)) return escapeHtml(whole);
    if (slash) return `</${name}>`;
    return `<${name}${cleanAttrs(name, attrs, imageBase)}${selfClose ? " /" : ""}>`;
  });
}

/** 判断一行是不是「独立成行的 HTML 标签」——`<details>` 这类容器就靠它放行 */
const HTML_LINE = /^<\/?([a-zA-Z][a-zA-Z0-9-]*)/;

function isHtmlBlockLine(trimmed) {
  const match = HTML_LINE.exec(trimmed);
  return Boolean(match && BLOCK_TAGS.has(match[1].toLowerCase()));
}

// ---------------------------------------------------------------- 行内

/** 转义后再把白名单标签「放回来」：默认拒绝、显式放行，安全性由此保证 */
const ESCAPED_TAG = /&lt;(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:(?!&gt;).)*?)(\/?)&gt;/g;

function restoreInlineHtml(escaped, imageBase) {
  return escaped.replace(ESCAPED_TAG, (whole, slash, tag, attrs, selfClose) => {
    const name = tag.toLowerCase();
    if (!INLINE_TAGS.has(name)) return whole;
    if (slash) return `</${name}>`;
    // 属性里的 & 在 escapeHtml 阶段变成了 &amp;，交给 cleanAttrs 前先还原一次
    const rawAttrs = attrs.replace(/&amp;/g, "&");
    return `<${name}${cleanAttrs(name, rawAttrs, imageBase)}${selfClose ? " /" : ""}>`;
  });
}

function inline(text, imageBase) {
  const html = escapeHtml(text)
    .replace(/`([^`]+)`/g, (_, code) => `<code>${code}</code>`)
    .replace(
      /!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g,
      (_, alt, src) =>
        `<img src="${escapeAttr(resolveSrc(src, imageBase))}" alt="${escapeAttr(alt)}"` +
        ' loading="lazy" decoding="async">'
    )
    .replace(
      /\[([^\]]+)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g,
      (_, label, href) => {
        // inline() has already escaped Markdown's optional <URL> delimiters.
        // Strip those delimiters before escaping the actual URL as an attribute.
        const url = href.replace(/^&lt;([\s\S]*)&gt;$/, '$1').replace(/&amp;/g, '&');
        return UNSAFE_URL.test(url)
          ? label
          : `<a href="${escapeAttr(url)}" target="_blank" rel="noopener">${label}</a>`;
      }
    )
    .replace(/~~([^~]+)~~/g, "<del>$1</del>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
  return restoreInlineHtml(html, imageBase);
}

const cells = (row) =>
  String(row)
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());

// ---------------------------------------------------------------- 块级识别

/** 分隔线：`---` / `***` / `___` / `------`（0820 反馈：正文里出现 `------` 字面量） */
const HR_RE = /^(?:-{3,}|\*{3,}|_{3,})$/;

/** `:::color4` / `::: warning` / `:::tip 标题`（0820 反馈：`:::color4` 原样显示） */
const FENCE_RE = /^:::+\s*([a-zA-Z0-9_-]*)\s*(.*)$/;

/**
 * 表格分隔行判定。
 *
 * 关键点：**不再要求以 `|` 开头**（0820 反馈：技术追踪的 `Date|Method|…` 整表塌成
 * 一段文字），但必须与表头列数一致且每格都是 `---` 形状。这条约束同时把
 * 「一行文字 + 一行 `------`」正确判成「段落 + 分隔线」，而不是误吞成表格。
 */
function isTableDelimiter(head, delim) {
  if (!delim || !/-/.test(delim)) return false;
  const headCells = cells(head);
  const delimCells = cells(delim);
  if (headCells.length < 2 || headCells.length !== delimCells.length) return false;
  return delimCells.every((c) => /^:?-+:?$/.test(c));
}

const BLOCK_START = /^(#{1,6}\s|>|\||```|\$\$|:::|[-*+]\s|\d+[.)]\s|<)/;

/**
 * @param {string} markdown
 * @param {{imageBase?: string}} [options]
 * @returns {{ html: string, headings: {id: string, level: number, text: string}[] }}
 */
export function renderMarkdown(markdown, { imageBase } = {}) {
  const lines = String(markdown || "").split(/\r?\n/);
  const headings = [];
  const used = new Map();
  const html = renderBlocks(lines, { imageBase, headings, used });
  return { html, headings };
}

function renderBlocks(lines, ctx) {
  const { imageBase, headings, used } = ctx;
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // ---- 代码块（同样先判单行 ```x``` 闭合，理由见下面 `$$` 那段）
    if (trimmed.startsWith("```")) {
      if (trimmed.length > 6 && trimmed.endsWith("```")) {
        out.push(`<pre><code>${escapeHtml(trimmed.slice(3, -3))}</code></pre>`);
        i += 1;
        continue;
      }
      const lang = trimmed.slice(3).trim();
      i += 1;
      const code = [];
      while (i < lines.length && !lines[i].trim().startsWith("```")) code.push(lines[i++]);
      i += 1;
      const cls = lang ? ` class="language-${escapeAttr(lang)}"` : "";
      out.push(`<pre><code${cls}>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }

    // ---- `$$` 公式块。**单行 `$$…$$` 必须单独判**：不判的话开定界符会去找下一个
    //      `$$`，把中间几百行正文（含整张表格）全吞进公式里——这正是 zh_md 里
    //      第 4 张表「消失」的原因，缺陷从 web/src/lib/markdown.js 一路继承下来。
    if (trimmed.startsWith("$$")) {
      if (trimmed.endsWith("$$") && trimmed.length > 4) {
        out.push(`<div class="md-formula">${escapeHtml(trimmed.slice(2, -2).trim())}</div>`);
        i += 1;
        continue;
      }
      i += 1;
      const formula = [];
      while (i < lines.length && !lines[i].trim().startsWith("$$")) formula.push(lines[i++]);
      i += 1;
      out.push(`<div class="md-formula">${escapeHtml(formula.join("\n"))}</div>`);
      continue;
    }

    // ---- `:::` 容器（内容按 Markdown 递归渲染，容器本身只贡献一个带类名的 div）
    const fence = FENCE_RE.exec(trimmed);
    if (fence && trimmed.startsWith(":::") && (fence[1] || fence[2])) {
      const name = (fence[1] || "note").toLowerCase();
      const title = fence[2].trim();
      i += 1;
      const body = [];
      let depth = 1;
      while (i < lines.length) {
        const inner = lines[i].trim();
        const innerFence = FENCE_RE.exec(inner);
        if (inner.startsWith(":::") && innerFence && !innerFence[1] && !innerFence[2]) {
          depth -= 1;
          i += 1;
          if (depth === 0) break;
          body.push(lines[i - 1]);
          continue;
        }
        if (inner.startsWith(":::") && innerFence && (innerFence[1] || innerFence[2])) depth += 1;
        body.push(lines[i++]);
      }
      const head = title
        ? `<p class="md-container-title">${inline(title, imageBase)}</p>`
        : "";
      out.push(
        `<div class="md-container md-container-${escapeAttr(name)}">${head}` +
          `${renderBlocks(body, ctx)}</div>`
      );
      continue;
    }

    // ---- 标题
    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      const level = Math.min(heading[1].length, 6);
      const text = heading[2].replace(/[*`]/g, "").trim();
      const id = slugify(text, used);
      if (level >= 2 && level <= 4) headings.push({ id, level, text });
      out.push(`<h${level} id="${id}">${inline(heading[2], imageBase)}</h${level}>`);
      i += 1;
      continue;
    }

    // ---- 表格（表头可以不带前导竖线）
    if (trimmed.includes("|") && i + 1 < lines.length && isTableDelimiter(trimmed, lines[i + 1].trim())) {
      const head = cells(trimmed);
      i += 2;
      const body = [];
      while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim()) {
        body.push(cells(lines[i++]));
      }
      out.push(
        `<div class="md-table-wrap"><table><thead><tr>${head
          .map((c) => `<th>${inline(c, imageBase)}</th>`)
          .join("")}</tr></thead><tbody>${body
          .map(
            (row) =>
              `<tr>${head
                .map((_, n) => `<td>${inline(row[n] ?? "", imageBase)}</td>`)
                .join("")}</tr>`
          )
          .join("")}</tbody></table></div>`
      );
      continue;
    }

    // ---- 分隔线。HR_RE 要求整行都是 `-`/`*`/`_`，所以 `- foo` 这类列表项不会被误判
    if (HR_RE.test(trimmed)) {
      out.push("<hr>");
      i += 1;
      continue;
    }

    // ---- 引用
    if (trimmed.startsWith(">")) {
      const quote = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quote.push(lines[i].trim().slice(1).trim());
        i += 1;
      }
      out.push(`<blockquote>${inline(quote.join(" "), imageBase)}</blockquote>`);
      continue;
    }

    // ---- 列表
    if (/^([-*+]|\d+[.)])\s+/.test(trimmed)) {
      const ordered = /^\d+[.)]\s+/.test(trimmed);
      const items = [];
      while (i < lines.length && /^([-*+]|\d+[.)])\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^([-*+]|\d+[.)])\s+/, ""));
        i += 1;
      }
      const tag = ordered ? "ol" : "ul";
      out.push(
        `<${tag}>${items.map((it) => `<li>${inline(it, imageBase)}</li>`).join("")}</${tag}>`
      );
      continue;
    }

    // ---- 独立成行的块级 HTML（`<details>` / `</details>` / `<figure>` …）
    //      只放行标签行本身，标签之间的内容继续按 Markdown 解析 —— 反馈里的
    //      `<details><summary>…</summary>` 后面跟的正是普通 Markdown 表格。
    if (isHtmlBlockLine(trimmed)) {
      out.push(sanitizeHtml(trimmed, { imageBase }));
      i += 1;
      continue;
    }

    // ---- 段落
    const paragraph = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !BLOCK_START.test(lines[i].trim()) &&
      !HR_RE.test(lines[i].trim()) &&
      // 下一行是表格分隔行 → 当前行其实是表头，交还给表格分支
      !(i + 1 < lines.length && isTableDelimiter(lines[i].trim(), lines[i + 1].trim()))
    ) {
      paragraph.push(lines[i].trim());
      i += 1;
    }
    if (paragraph.length) {
      out.push(`<p>${inline(paragraph.join(" "), imageBase)}</p>`);
    } else {
      // 走到这里说明该行以块级前缀开头、却没有任何分支认领它：落单的 `|` 行、
      // 没配对的 `:::`、白名单外的标签…… 原样当一段输出并**必须前进**——
      // 内容不能凭空消失，更不能因为认不出来就死循环。
      out.push(`<p>${inline(trimmed, imageBase)}</p>`);
      i += 1;
    }
  }

  return out.join("\n");
}

/**
 * HTML 正文（件④ zh_html）：净化 + 给 h2~h4 补 id 并返回目录项。
 *
 * zh_html 是整页文档，只取 `<main>` / `<body>` 里的正文——避免把 `<head>` / `<style>`
 * 灌进详情页污染全局样式。
 */
export function prepareHtml(rawHtml, { imageBase } = {}) {
  const headings = [];
  const used = new Map();
  const source = String(rawHtml || "");
  const body =
    /<main[^>]*>([\s\S]*?)<\/main>/i.exec(source) || /<body[^>]*>([\s\S]*?)<\/body>/i.exec(source);
  const html = sanitizeHtml(body ? body[1] : source, { imageBase }).replace(
    /<h([2-4])([^>]*)>([\s\S]*?)<\/h\1>/gi,
    (match, level, attrs, inner) => {
      const text = inner.replace(/<[^>]+>/g, "").trim();
      const existing = /id=["']([^"']+)["']/i.exec(attrs);
      const id = existing ? existing[1] : slugify(text, used);
      headings.push({ id, level: Number(level), text });
      return existing ? match : `<h${level}${attrs} id="${id}">${inner}</h${level}>`;
    }
  );
  return { html, headings };
}

/**
 * 按产物格式选渲染器。后台预览与前台详情页都走它 —— 两端从此不可能再漂移（D5）。
 */
export function render(content, { format = "markdown", imageBase } = {}) {
  return format === "html"
    ? prepareHtml(content, { imageBase })
    : renderMarkdown(content, { imageBase });
}
