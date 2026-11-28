// Adapt saved citation reports at read time; source documents are never rewritten.
const plain = value => String(value || "").replace(/&(?:amp;)?gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/`/g, "").replace(/\*\*|(?<!\w)_(?!\w)/g, "").trim();

export function parseCitationIntro(content) {
  const match = /<!--\s*citation-intro\s*-->\s*([\s\S]*?)\s*<!--\s*\/citation-intro\s*-->/i.exec(String(content || ""));
  return match ? plain(match[1]).replace(/\s*\n\s*/g, " ") : "";
}

export function parseCitationReport(content) {
  const source = String(content || "").replace(/\r\n/g, "\n")
    .split(/^#{1,6}[ \t]+(?:后续新增引用的记录格式|待复核或未匹配文件|Files Requiring Review)[^\n]*$/mi)[0];
  const starts = [...source.matchAll(/^#{2,3}[ \t]+(?:\[(\d+)\][.、]?[ \t]*|(\d+)[.、][ \t]+)(\S.*?)[ \t]*$/gm)];
  return starts.map((match, i) => {
    const block = source.slice(match.index + match[0].length, starts[i + 1]?.index ?? source.length).replace(/^\s*(?:>|&gt;)\s?/gm, "");
    const field = name => {
      const value = plain(new RegExp(`(?:^|\\n)\\s*(?:[-*]\\s*)?(?:\\*\\*)?(?:${name})[：:]?(?:\\*\\*)?\\s*[：:]?\\s*([^\\n]+)`, "i").exec(block)?.[1]);
      return /^(?:待核验|unknown|n\/?a|—|-)?$/i.test(value) ? "" : value;
    };
    const englishTitle = field("英文标题");
    const italicTitle = /^\*([^*\n]+)\*\s*$/m.exec(block)?.[1];
    let title = englishTitle || italicTitle || plain(match[3]);
    const authors = field("作者|Authors").replace(/\s*[（(]PDF 元数据[,，]?\s*待核验[）)]\s*$/i, "").trim();

    const journal = field("期刊|Journal") || "";
    const date = field("发表时间|Published|年份|Year") || "";
    const year = /\b(?:19|20)\d{2}\b/.exec(date)?.[0] || "";
    let quoteSection = /(?:^|\n)#{2,3}\s+(?:检索摘要|引用内容|引用原文[^\n]*|Citation Context|Original cited passage[^\n]*)\s*\n([\s\S]*?)(?=\n#{1,3}\s|\n---|$)/i.exec(block)?.[1] || "";
    const occurrence = /^\*\*(?:引用位置|Occurrence)\s+\d+\*\*\s*$/gm;
    const occurrenceMarkers = [...quoteSection.matchAll(occurrence)];
    if (occurrenceMarkers.length) {
      const first = occurrenceMarkers[0];
      const next = occurrenceMarkers[1]?.index ?? quoteSection.length;
      quoteSection = quoteSection.slice(first.index + first[0].length, next);
    }
    let quote = plain(quoteSection.split(/\n\s*[-*]?\s*(?:本文在该文献|文内引用编号|正文中的引用标记)/)[0]).replace(/^>\s*/gm, "").replace(/^(?:引用位置 \d+|Occurrence \d+)\s*$/gm, "").split("\n").filter(line => !/^\s*PDF\s*页码\s*[:：]/i.test(line) && !/合并引用编号包含其他文献/.test(line)).join("\n").trim();
    quote = quote.replace(/^###\s*引用内容\s*/, "").replace(/^[“"]([\s\S]*)[”"]\s*$/, "$1").trim();
    // Older reports mixed a translated explanation with an explicitly quoted source sentence.
    const original = /[“"]([^“”"]{25,})[”"]/.exec(quote);
    if (original && /[\u4e00-\u9fff]/.test(quote.slice(0, original.index)) && /[A-Za-z]{3}/.test(original[1])) quote = original[1];
    if ((quote.match(/[\u4e00-\u9fff]/g)?.length || 0) > quote.length * 0.3 && /[\u4e00-\u9fff]/.test(match[3])) title = plain(match[3]);
    const marker = field("文内引用编号") || field("本文在该文献中的引用(?:编号|形式|标记)").split("；")[0] || field("正文中的引用标记|In-text citation marker") || /<!--\s*citation-marker:\s*([\s\S]*?)\s*-->/.exec(block)?.[1] || "";
    const referenceOnly = /(?:^|\.\s+)[A-Z][A-Za-z-]+,\s*[A-Z]\./.test(quote) && /\b(?:19|20)\d{2}\b/.test(quote) && !/\b(?:used|showed|concluded|discussed|they|their)\b/i.test(quote);
    const quoteKind = /^###\s+检索摘要/m.test(block) ? "search-summary" : /未取得.*全文|不填写引文原句/.test(quote) ? "unavailable" : "original";
    const referenceSection = label => plain(new RegExp(`(?:^|\\n)###\\s+(?:${label})[ \\t]*\\n([\\s\\S]*?)(?=\\n(?:###|\\*\\*|---)|\\n?<!--\\s*citation-marker:|$)`, "i").exec(block)?.[1]);
    const reference = referenceSection("标准参考文献|Standard reference|Reference") || referenceSection("参考文献原始条目|Reference entry as printed");
    const matchBasis = field("目标文献匹配依据");
    const targetReferenceNumber = field("目标文献在该文参考文献中的编号");
    const metadataUnverified = /未能通过 DOI 与精确题名核对候选论文/.test(block);
    const rawUrl = field("DOI/入口|论文链接|Article URL|链接|URL|DOI");
    const url = /https?:\/\/[^\s)<>]+/.exec(rawUrl)?.[0] || (/^10\.\d{4,9}\//.test(rawUrl) ? `https://doi.org/${rawUrl}` : "");
    const missing = /未能定位|未检索到|仅确认参考文献|No matching in-text|未取得.*全文|不填写引文原句/i.test(quote);
    return { reference, url, unavailable: missing || quoteKind !== "original" || referenceOnly, number: Number(match[1] || match[2]), title, authors, journal, year, quote, marker, referenceOnly, quoteKind, matchBasis, targetReferenceNumber, metadataUnverified };
  }).filter(item => item.title && item.quote);
}
