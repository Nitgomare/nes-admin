import { useMemo } from "react";
import { parseCitationReport } from "./citationPresentation.js";
import "./citation-template.css";

function Highlight({ text, marker }) {
  const markers = [...new Set(String(marker || "").split(/、|; /).filter(value => value && text.includes(value)))].sort((a,b) => b.length-a.length);
  if (!markers.length) return text;
  const parts = []; let offset = 0;
  while (offset < text.length) {
    const found = markers.map(value => ({value, at:text.indexOf(value, offset)})).filter(item => item.at >= 0).sort((a,b) => a.at-b.at)[0];
    if (!found) { parts.push(text.slice(offset)); break; }
    parts.push(text.slice(offset, found.at), <mark className="citation-mark" key={found.at}>{found.value}</mark>);
    offset = found.at + found.value.length;
  }
  return parts;
}
export default function CitationReport({ content = "", reference = "" }) {
  const entries = useMemo(() => parseCitationReport(content)
    .map(item => ({ ...item, reference: item.reference || reference })), [content, reference]);
  if (!entries.length) return <div className="citation-template"><p>当前报告暂无可展示的引用记录。</p></div>;
  return <div className="citation-template">
    {entries.map((item,index) => <article className="result-card" key={`${item.number}-${index}`}>
      <div className="article-row"><div className="article-info">
        <h2>{item.number ? `[${item.number}]. ` : ""}{item.url ? <a href={item.url} target="_blank" rel="noopener noreferrer">{item.title}</a> : item.title}</h2>
        {item.reference && <div className="reference">{item.reference}</div>}
      </div></div>
      <div className="quote-panel">
        <div className="quote-content" style={{whiteSpace:"pre-line"}}>{item.unavailable ? (item.quoteKind === "search-summary" ? "仅有检索摘要，尚未取得可核验的正文引用段落。" : "未能定位正文引句；当前仅确认了参考文献匹配。") : <Highlight text={item.quote || "未提供引用原文。"} marker={item.marker} />}</div>
      </div>
    </article>)}
  </div>;
}
