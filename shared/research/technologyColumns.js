// Display legacy reports with the current two-column template without rewriting them.
export function withoutTechnologyDateColumn(content = '') {
  let dateIndex = -1;
  return content.split(/\r?\n/).map(line => {
    if (!line.trim().startsWith('|')) { dateIndex = -1; return line; }
    const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/);
    if (cells.some(cell => /文献引用/.test(cell))) dateIndex = cells.findIndex(cell => /^(年月|年份|日期|date|year)$/i.test(cell.trim()));
    if (dateIndex < 0 || dateIndex >= cells.length) return line;
    cells.splice(dateIndex, 1);
    return `|${cells.join('|')}|`;
  }).join('\n');
}
