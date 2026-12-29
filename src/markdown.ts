// A small Markdown renderer for the subset the vault uses: headings, paragraphs,
// nested lists with checkboxes, tables, quotes, code, and Obsidian [[wikilinks]].

export interface LinkCtx {
  exists(id: string): boolean;
}

const TYPE_BY_FOLDER: Record<string, string> = { projects: 'project', notes: 'note', people: 'person' };
const CORE = new Set(['MEMORY', 'decisions', 'LEARNINGS', 'CLAUDE']);
export const WIKILINK = /\[\[([^\]|\\]+?)(?:\\?\|([^\]]+))?\]\]/g;
const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

export function typeOf(id: string): string {
  return TYPE_BY_FOLDER[id.split('/')[0]] ?? (CORE.has(id) ? 'core' : 'other');
}

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function linkTarget(raw: string): string {
  return raw.trim().replace(/\.md$/, '').split('#')[0];
}

function wikilink(target: string, alias: string, ctx: LinkCtx): string {
  const id = linkTarget(target);
  const label = esc(alias.trim());
  if (!ctx.exists(id)) return `<span class="wl missing" title="Missing: ${esc(id)}">${label}</span>`;
  return `<a class="wl t-${typeOf(id)}" href="#/${encodeURI(id)}">${label}</a>`;
}

export function inline(src: string, ctx: LinkCtx): string {
  const held: string[] = [];
  const hold = (html: string) => `\u0000${held.push(html) - 1}\u0000`;
  let s = src.replace(/`([^`]+)`/g, (_m, c: string) => hold(`<code>${esc(c)}</code>`));
  s = s.replace(WIKILINK, (_m, t: string, a?: string) => hold(wikilink(t, a ?? t, ctx)));
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g, (_m, text: string, url: string) =>
    hold(`<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`),
  );
  s = s.replace(/https?:\/\/[^\s<>()|]*[^\s<>()|.,;:!?'"]/g, (url) =>
    hold(`<a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a>`),
  );
  s = esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/~~(.+?)~~/g, '<del>$1</del>')
    .replace(/(^|[^\w*])\*(?!\s)([^*]+?)\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/(^|[^\w])_(?!\s)([^_]+?)_(?!\w)/g, '$1<em>$2</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_m, n: string) => held[Number(n)]);
}

interface Item {
  indent: number;
  ordered: boolean;
  text: string;
  children: Item[];
}

function list(flat: Item[], ctx: LinkCtx): string {
  const root: Item[] = [];
  const stack: Item[] = [];
  for (const item of flat) {
    while (stack.length && stack[stack.length - 1].indent >= item.indent) stack.pop();
    (stack.length ? stack[stack.length - 1].children : root).push(item);
    stack.push(item);
  }
  const li = (item: Item): string => {
    const cb = /^\[([ xX])\]\s+(.*)$/.exec(item.text);
    const body = cb
      ? `<input type="checkbox" disabled${cb[1] === ' ' ? '' : ' checked'}> ${inline(cb[2], ctx)}`
      : inline(item.text, ctx);
    return `<li${cb ? ' class="task"' : ''}>${body}${item.children.length ? emit(item.children) : ''}</li>`;
  };
  const emit = (items: Item[]): string => {
    const tag = items[0].ordered ? 'ol' : 'ul';
    return `<${tag}>${items.map(li).join('')}</${tag}>`;
  };
  return emit(root);
}

function cells(row: string): string[] {
  let r = row.trim();
  if (r.startsWith('|')) r = r.slice(1);
  if (r.endsWith('|') && !r.endsWith('\\|')) r = r.slice(0, -1);
  return r.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
}

function table(rows: string[], ctx: LinkCtx): string {
  const [head, ...body] = rows;
  const th = cells(head).map((c) => `<th>${inline(c, ctx)}</th>`).join('');
  const trs = body.map((r) => `<tr>${cells(r).map((c) => `<td>${inline(c, ctx)}</td>`).join('')}</tr>`).join('');
  return `<div class="tablewrap"><table><thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table></div>`;
}

const isTableSep = (l?: string) => !!l && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(l);

function startsBlock(line: string, next?: string): boolean {
  return (
    /^```/.test(line) ||
    /^#{1,6}\s/.test(line) ||
    LIST.test(line) ||
    /^>/.test(line) ||
    /^\s*(---|\*\*\*)\s*$/.test(line) ||
    (/^\s*\|/.test(line) && isTableSep(next))
  );
}

export function render(md: string, ctx: LinkCtx): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`);
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      const n = h[1].length;
      out.push(`<h${n}>${inline(h[2], ctx)}</h${n}>`);
      i++;
      continue;
    }
    if (/^\s*\|/.test(line) && isTableSep(lines[i + 1])) {
      const rows = [line];
      i += 2;
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
      out.push(table(rows, ctx));
      continue;
    }
    if (LIST.test(line)) {
      const items: Item[] = [];
      while (i < lines.length) {
        const l = lines[i];
        const m = LIST.exec(l);
        if (m) {
          items.push({ indent: m[1].length, ordered: /\d/.test(m[2]), text: m[3], children: [] });
          i++;
        } else if (l.trim() && /^\s+/.test(l) && items.length) {
          items[items.length - 1].text += ' ' + l.trim();
          i++;
        } else break;
      }
      out.push(list(items, ctx));
      continue;
    }
    if (/^>/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^>/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
      out.push(`<blockquote>${render(buf.join('\n'), ctx)}</blockquote>`);
      continue;
    }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) {
      out.push('<hr>');
      i++;
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const buf = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i], lines[i + 1])) buf.push(lines[i++]);
    // Obsidian shows single line breaks, so keep them
    out.push(`<p>${buf.map((b) => inline(b, ctx)).join('<br>')}</p>`);
  }
  return out.join('\n');
}

export function plain(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(WIKILINK, (_m, t: string, a?: string) => a ?? t)
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s*[-+*]\s+\[[ xX]\]\s*/gm, '')
    .replace(/[*_`>#|~\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Rewrites Obsidian's short links, [[Name]], to the full [[folder/Name|Name]] when the name is unique. */
export function fullLinks(md: string, names: Map<string, string>): string {
  // The pipe is escaped so a rewritten link inside a table row doesn't split the cell
  return md.replace(WIKILINK, (whole, target: string, alias?: string) => {
    const id = target.includes('/') ? undefined : names.get(linkTarget(target).toLowerCase());
    return id ? `[[${id}\\|${alias ?? target}]]` : whole;
  });
}

export function wikilinkIds(md: string): string[] {
  return [...md.matchAll(WIKILINK)].map((m) => linkTarget(m[1]));
}
