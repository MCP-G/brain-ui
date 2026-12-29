// Turns the raw vault into everything the page shows: rendered docs, the decisions
// tree, DECIDE questions, to-dos, open loops, who has gone quiet, the calendar, what
// changed recently, and links for the per-card graph.
import { createHash } from 'node:crypto';
import { DATE, daysBetween, localToday, toIso } from './dates.ts';
import type { RawDoc } from './vault.ts';
import { fullLinks, inline, linkTarget, plain, render, wikilinkIds, WIKILINK, type LinkCtx } from './markdown.ts';
import { redactLine } from './redact.ts';

/** Points at one line of one vault file, so the local app can change exactly that line. */
export interface LineRef {
  id: string;
  line: number; // 0-based line number in the file
  hash: string; // fingerprint of the raw line, checked before any write
}

export interface Decision {
  date: string; // as written in the vault
  iso: string; // YYYY-MM-DD, for sorting
  topic: string;
  topicId: string | null;
  mentions: string[];
  textHtml: string;
  whyHtml: string;
  plain: string;
  reverses: string[];
}

export interface Question {
  ref: LineRef;
  html: string;
  plain: string;
}

export interface Todo {
  ref: LineRef;
  area: string;
  html: string;
  urgent: boolean;
}

export interface Loop {
  ref: LineRef;
  section: string;
  date: string;
  iso: string;
  done: boolean;
  ticket: string; // an issue key in square brackets, e.g. [HOME-12]
  html: string;
}

export interface CalEvent {
  iso: string;
  kind: 'decision' | 'log' | 'loop' | 'due';
  id: string;
  text: string;
}

export interface Changed {
  id: string;
  mtime: string;
  isNew: boolean;
}

export interface TopicNode {
  key: string;
  label: string;
  id: string | null;
  decisions: Decision[];
  open: Question[];
}

export interface AreaNode {
  area: string;
  topics: TopicNode[];
}

export interface PageDoc {
  id: string;
  type: string;
  title: string;
  status: string;
  kind: string;
  relationship: string;
  parent: string;
  tags: string[];
  updated: string;
  area: string;
  summary: string;
  html: string;
  text: string;
  lastContact: string; // ISO date of the newest log line, or empty
}

export interface PageData {
  generatedAt: string;
  today: string; // ISO date, local time
  vaultName: string; // for obsidian:// links
  docs: PageDoc[];
  decisions: Decision[];
  tree: AreaNode[];
  questions: Question[];
  todos: Todo[];
  loops: Loop[];
  calendar: CalEvent[];
  quiet: { id: string; lastContact: string; days: number; every: number }[];
  changed: Changed[];
  learnings: { tag: string; html: string }[];
  backlinks: Record<string, string[]>;
  outlinks: Record<string, string[]>;
  areas: string[];
  redactions: number;
  api: { token: string } | null; // set only when served by the local app
}

// Fields are separated by an em dash or, for keyboards without one, two hyphens
const SEP = '(?: — | -- )';
const DECISION = new RegExp(`^- ${DATE}${SEP}(.+?)${SEP}(.+)${SEP}(.+)$`);
export const DECIDE = /^(\s*[-*+]\s+)\[( |x|X)\]\s+DECIDE:\s*(.+)$/;
const CHECKBOX = /^\s*[-*+]\s+\[([ xX])\]\s+/;
const LOOP = new RegExp(`^- \\[([ xX])\\] ${DATE}${SEP}(.+)$`);
const DATED = new RegExp(`^- ${DATE}${SEP}(.+)$`);
const ANY_DATE = new RegExp(`(?<![\\d/-])${DATE}(?![\\d/-])`, 'g');
const TICKET = /\s*\[([A-Z][A-Z0-9]+-\d+)\]/;
const URGENT = /⚠️|\burgent\b|\boverdue\b|\bnow\b|\btoday\b/i;
const PEOPLE_AREA = 'People and companies';
const NOTES_AREA = 'Notes';
const OTHER_AREA = 'Cross-cutting';

const str = (v: string | string[] | undefined): string => (Array.isArray(v) ? v.join(', ') : (v ?? ''));
const arr = (v: string | string[] | undefined): string[] => (Array.isArray(v) ? v : v ? [v] : []);
export function lineHash(line: string): string {
  return createHash('sha1').update(line).digest('hex').slice(0, 12);
}

export function parseDecisions(md: string, ctx: LinkCtx): Decision[] {
  const out: Decision[] = [];
  for (const line of md.split('\n')) {
    const m = DECISION.exec(line.trim());
    if (!m) continue;
    const [, date, topicRaw, text, why] = m;
    const topicLinks = wikilinkIds(topicRaw);
    out.push({
      date,
      iso: toIso(date),
      topic: topicRaw.replace(WIKILINK, (_x, t: string, a?: string) => a ?? t).trim(),
      topicId: topicLinks[0] ?? null,
      mentions: [...new Set(wikilinkIds(line))],
      textHtml: inline(text, ctx),
      whyHtml: inline(why, ctx),
      plain: plain(`${topicRaw} ${text} ${why}`),
      reverses: [...line.matchAll(new RegExp(`reverses ${DATE}`, 'g'))].map((r) => r[1]),
    });
  }
  return out
    .map((d, i) => ({ d, i }))
    .sort((a, b) => (a.d.iso === b.d.iso ? a.i - b.i : a.d.iso < b.d.iso ? 1 : -1))
    .map((x) => x.d);
}

export function projectAreas(claudeMd: string): { areas: string[]; byProject: Map<string, string> } {
  const areas: string[] = [];
  const byProject = new Map<string, string>();
  let area = '';
  let inIndex = false;
  for (const line of claudeMd.split('\n')) {
    if (/^##\s/.test(line)) inIndex = /^##\s+Project index/.test(line);
    const h = /^###\s+(.*)$/.exec(line);
    if (h) {
      area = inIndex ? h[1].trim() : '';
      if (area && !areas.includes(area)) areas.push(area);
      continue;
    }
    const w = /^- \[\[(projects\/[^\]|\\]+)/.exec(line);
    if (w && area) byProject.set(linkTarget(w[1]), area);
  }
  return { areas, byProject };
}

/** The lines of a `## heading` section, with their index in `lines`. */
export function sectionLines(lines: string[], heading: string): { i: number; text: string }[] {
  const start = lines.findIndex((l) => new RegExp(`^##\\s+${heading}\\s*$`, 'i').test(l));
  if (start < 0) return [];
  const out: { i: number; text: string }[] = [];
  for (let i = start + 1; i < lines.length && !/^##\s/.test(lines[i]); i++) out.push({ i, text: lines[i] });
  return out;
}

export function section(body: string, heading: string): string {
  return sectionLines(body.split('\n'), heading).map((l) => l.text).join('\n');
}

function summaryOf(body: string): string {
  const who = /^\*\*Who:\*\*\s*(.+)$/m.exec(body);
  if (who) return plain(who[1]);
  const what = section(body, 'What it is').trim().split('\n').find((l) => l.trim());
  if (what) return plain(what);
  const para = body.split('\n').find((l) => l.trim() && !/^(#|\*\*|---|\|)/.test(l.trim()));
  return para ? plain(para) : '';
}

/** Bare file names that belong to exactly one card, so [[Ada]] can find people/Ada. */
export function nameIndex(ids: string[]): Map<string, string> {
  const index = new Map<string, string>();
  const clashes = new Set<string>();
  for (const id of ids) {
    const name = (id.split('/').pop() ?? id).toLowerCase();
    if (index.has(name)) clashes.add(name);
    index.set(name, id);
  }
  for (const name of clashes) index.delete(name);
  return index;
}

function areaOf(id: string, byProject: Map<string, string>): string {
  if (id.startsWith('projects/')) return byProject.get(id) ?? OTHER_AREA;
  if (id.startsWith('people/')) return PEOPLE_AREA;
  if (id.startsWith('notes/')) return NOTES_AREA;
  return OTHER_AREA;
}

interface Prepared extends RawDoc {
  raw: string[]; // original body lines, for line fingerprints
  lines: string[]; // redacted body lines, for display
}

export function buildData(input: RawDoc[], now = new Date(), vaultName = 'second-brain'): PageData {
  const today = localToday(now);
  const names = nameIndex(input.map((d) => d.id));
  let redactions = 0;
  const docs: Prepared[] = input.map((d) => {
    const raw = d.body.split('\n');
    const lines = raw.map((l) => {
      const r = redactLine(l);
      redactions += r.hidden;
      return fullLinks(r.line, names);
    });
    return { ...d, raw, lines, body: lines.join('\n') };
  });
  const byId = new Map(docs.map((d) => [d.id, d]));
  const ctx: LinkCtx = { exists: (id) => byId.has(id) };
  const ref = (d: Prepared, i: number): LineRef => ({ id: d.id, line: d.offset + i, hash: lineHash(d.raw[i]) });
  const { areas, byProject } = projectAreas(byId.get('CLAUDE')?.body ?? '');

  // Links both ways. The map in CLAUDE.md links to everything, so it's left out.
  const backlinks: Record<string, string[]> = {};
  const outlinks: Record<string, string[]> = {};
  for (const d of docs) {
    if (d.id === 'CLAUDE') continue;
    const targets = [...new Set(wikilinkIds(d.body))].filter((t) => t !== d.id && byId.has(t) && t !== 'CLAUDE');
    outlinks[d.id] = targets;
    for (const t of targets) (backlinks[t] ??= []).push(d.id);
  }

  // Last contact per person, from the dated log lines on their card
  const lastContact = new Map<string, string>();
  const calendar: CalEvent[] = [];
  for (const d of docs) {
    if (d.type !== 'person') continue;
    d.lines.forEach((l) => {
      const m = DATED.exec(l.trim());
      if (!m) return;
      const when = toIso(m[1]);
      calendar.push({ iso: when, kind: 'log', id: d.id, text: plain(m[2]).slice(0, 160) });
      if (when <= today && when > (lastContact.get(d.id) ?? '')) lastContact.set(d.id, when);
    });
  }

  const pageDocs: PageDoc[] = docs.map((d) => ({
    id: d.id,
    type: d.type,
    title: d.title,
    status: str(d.meta.status),
    kind: str(d.meta.kind),
    relationship: str(d.meta.relationship),
    parent: wikilinkIds(fullLinks(str(d.meta.parent), names))[0] ?? '',
    tags: arr(d.meta.tags),
    updated: str(d.meta.updated),
    area: areaOf(d.id, byProject),
    summary: summaryOf(d.body),
    html: render(d.body, ctx),
    text: plain(d.body),
    lastContact: lastContact.get(d.id) ?? '',
  }));

  const decisions = parseDecisions(byId.get('decisions')?.body ?? '', ctx);
  for (const dec of decisions) calendar.push({ iso: dec.iso, kind: 'decision', id: dec.topicId ?? 'decisions', text: plain(dec.plain).slice(0, 160) });

  // DECIDE: lines anywhere are the questions waiting on you
  const questions: Question[] = [];
  for (const d of docs) {
    if (d.type === 'core' || str(d.meta.status) === 'dead') continue;
    d.lines.forEach((l, i) => {
      const m = DECIDE.exec(l);
      if (m && m[2] === ' ') questions.push({ ref: ref(d, i), html: inline(m[3], ctx), plain: plain(m[3]) });
    });
  }

  // To-dos: every live project's Next steps, minus ticked items and DECIDE lines
  const todos: Todo[] = [];
  for (const d of docs) {
    if (d.type !== 'project' || str(d.meta.status) === 'dead') continue;
    for (const { i, text } of sectionLines(d.lines, 'Next steps')) {
      const m = /^(?:[-*+]|\d+\.)\s+(.+)$/.exec(text);
      if (!m || DECIDE.test(text)) continue;
      const cb = CHECKBOX.exec(text);
      if (cb && cb[1] !== ' ') continue;
      const body = m[1].replace(/^\[[ xX]\]\s+/, '').trim();
      if (!body || /^(none|nothing active)\b/i.test(body)) continue;
      todos.push({ ref: ref(d, i), area: areaOf(d.id, byProject), html: inline(body, ctx), urgent: URGENT.test(body) });
      if (['live', 'building', 'planning'].includes(str(d.meta.status))) {
        for (const dm of body.matchAll(ANY_DATE)) {
          const when = toIso(dm[1]);
          if (when >= today) calendar.push({ iso: when, kind: 'due', id: d.id, text: plain(body).slice(0, 160) });
        }
      }
    }
  }

  // Open loops: things you are waiting on, one dated line each, in projects/open-loops.md
  const loops: Loop[] = [];
  const loopDoc = byId.get('projects/open-loops');
  if (loopDoc) {
    let heading = '';
    loopDoc.lines.forEach((l, i) => {
      const h = /^##\s+(.+)$/.exec(l);
      if (h) heading = h[1].trim();
      const m = LOOP.exec(l.trim());
      if (!m) return;
      const done = m[1] !== ' ';
      const when = toIso(m[2]);
      loops.push({
        ref: ref(loopDoc, i),
        section: heading,
        date: m[2],
        iso: when,
        done,
        ticket: TICKET.exec(m[3])?.[1] ?? '',
        html: inline(m[3].replace(TICKET, ''), ctx),
      });
      if (!done) calendar.push({ iso: when, kind: 'loop', id: loopDoc.id, text: plain(m[3]).slice(0, 160) });
    });
  }

  // Gone quiet: people whose card says `keep_in_touch: 30` (days) and whose log is older than that
  const quiet = docs
    .filter((d) => d.type === 'person')
    .map((d) => ({ id: d.id, lastContact: lastContact.get(d.id) ?? '', every: Number(str(d.meta.keep_in_touch)) }))
    .filter((p) => p.every > 0 && p.lastContact)
    .map((p) => ({ ...p, days: daysBetween(p.lastContact, today) }))
    .filter((p) => p.days > p.every)
    .sort((a, b) => b.days - b.every - (a.days - a.every));

  // What changed: files touched in the last 48 hours, newest first
  const since = now.getTime() - 48 * 3_600_000;
  const changed: Changed[] = docs
    .filter((d) => Date.parse(d.mtime) >= since)
    .map((d) => ({ id: d.id, mtime: d.mtime, isNew: Date.parse(d.birth) >= since }))
    .sort((a, b) => (a.mtime < b.mtime ? 1 : -1));

  const learnings: { tag: string; html: string }[] = [];
  for (const line of (byId.get('LEARNINGS')?.body ?? '').split('\n')) {
    const m = /^- \[([^\]]+)\]\s*(.+)$/.exec(line.trim());
    if (m) learnings.push({ tag: m[1], html: inline(m[2], ctx) });
  }

  return {
    generatedAt: now.toISOString(),
    today,
    vaultName,
    docs: pageDocs,
    decisions,
    tree: buildTree(decisions, questions, areas, byProject, docs),
    questions,
    todos,
    loops,
    calendar: calendar.sort((a, b) => (a.iso < b.iso ? -1 : a.iso > b.iso ? 1 : 0)),
    quiet,
    changed,
    learnings,
    backlinks,
    outlinks,
    areas,
    redactions,
    api: null,
  };
}

export function buildTree(
  decisions: Decision[],
  questions: Question[],
  areas: string[],
  byProject: Map<string, string>,
  docs: { id: string; title: string }[],
): AreaNode[] {
  const titles = new Map(docs.map((d) => [d.id, d.title]));
  const topics = new Map<string, TopicNode & { area: string }>();
  const topicFor = (id: string | null, label: string) => {
    const key = id ?? `topic:${label.toLowerCase()}`;
    let t = topics.get(key);
    if (!t) {
      t = { key, label: id ? (titles.get(id) ?? label) : label, id, decisions: [], open: [], area: id ? areaOf(id, byProject) : OTHER_AREA };
      topics.set(key, t);
    }
    return t;
  };
  for (const d of decisions) topicFor(d.topicId, d.topic).decisions.push(d);
  for (const q of questions) topicFor(q.ref.id, titles.get(q.ref.id) ?? q.ref.id).open.push(q);

  const order = [...areas, PEOPLE_AREA, NOTES_AREA, OTHER_AREA];
  const latest = (t: TopicNode) => t.decisions[0]?.iso ?? '';
  return order
    .map((area) => ({
      area,
      topics: [...topics.values()]
        .filter((t) => t.area === area)
        .sort((a, b) => (latest(a) === latest(b) ? a.label.localeCompare(b.label) : latest(a) < latest(b) ? 1 : -1))
        .map(({ area: _a, ...t }) => t),
    }))
    .filter((a) => a.topics.length);
}
