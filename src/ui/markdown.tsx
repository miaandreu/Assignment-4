import type { ReactNode } from 'react';

/** Tiny, safe Markdown renderer (headings, paragraphs, lists, tables, code, bold/italic/inline code). No HTML injection. */
function inline(s: string): ReactNode[] {
  const out: ReactNode[] = []; let i = 0, k = 0;
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)/g; let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > i) out.push(s.slice(i, m.index));
    const t = m[0];
    out.push(t.startsWith('`') ? <code key={k++}>{t.slice(1, -1)}</code> : t.startsWith('**') ? <b key={k++}>{t.slice(2, -2)}</b> : <i key={k++}>{t.slice(1, -1)}</i>);
    i = m.index + t.length;
  }
  if (i < s.length) out.push(s.slice(i));
  return out;
}
export function Markdown({ text }: { text: string }) {
  const lines = text.split('\n'); const out: ReactNode[] = []; let i = 0, k = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (l.startsWith('```')) { const buf: string[] = []; i++; while (i < lines.length && !lines[i].startsWith('```')) buf.push(lines[i++]); i++; out.push(<pre key={k++}>{buf.join('\n')}</pre>); continue; }
    const h = /^(#{1,4})\s+(.*)$/.exec(l);
    if (h) { const Tag = (`h${Math.min(4, h[1].length + 1)}`) as 'h2'; out.push(<Tag key={k++} id={h[2].toLowerCase().replace(/[^a-z0-9]+/g, '-')}>{inline(h[2])}</Tag>); i++; continue; }
    if (/^\s*[-*]\s+/.test(l)) { const items: ReactNode[] = []; while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) { items.push(<li key={items.length}>{inline(lines[i].replace(/^\s*[-*]\s+/, ''))}</li>); i++; } out.push(<ul key={k++}>{items}</ul>); continue; }
    if (/^\s*\d+\.\s+/.test(l)) { const items: ReactNode[] = []; while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) { items.push(<li key={items.length}>{inline(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>); i++; } out.push(<ol key={k++}>{items}</ol>); continue; }
    if (l.startsWith('|')) {
      const rows: string[][] = []; while (i < lines.length && lines[i].startsWith('|')) { rows.push(lines[i].split('|').slice(1, -1).map(c => c.trim())); i++; }
      const body = rows.filter(r => !r.every(c => /^:?-+:?$/.test(c)));
      out.push(<table key={k++} className="grid"><thead><tr>{body[0].map((c, j) => <th key={j}>{inline(c)}</th>)}</tr></thead><tbody>{body.slice(1).map((r, a) => <tr key={a}>{r.map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>)}</tbody></table>); continue;
    }
    if (l.trim() === '') { i++; continue; }
    const buf = [l]; i++;
    while (i < lines.length && lines[i].trim() !== '' && !/^(#|```|\||\s*[-*]\s|\s*\d+\.\s)/.test(lines[i])) buf.push(lines[i++]);
    out.push(<p key={k++}>{inline(buf.join(' '))}</p>);
  }
  return <div className="md">{out}</div>;
}
