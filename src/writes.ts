// The only two changes the local app may make to the vault:
//   tick   — a to-do or open-loop line becomes `- [x] … — done 2027-03-09`
//   decide — a `- [ ] DECIDE:` line is answered, and a dated entry goes into decisions.md
// Every write first checks the line still has the fingerprint the page was built from.
import { accessSync, constants, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DECIDE, lineHash } from './data.ts';
import { DATE, formatDate, styleOf, type DateStyle } from './dates.ts';

export class WriteError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// One folder deep, one file name: no slashes, so no way out of the three folders
const ID = /^(projects|notes|people)\/[^./\\\0][^/\\\0]*$/;
const ENTRY = new RegExp(`^- ${DATE}(?: — | -- )`);
const BULLET = /^(\s*)[-*+]\s+(?:\[([ xX])\]\s+)?(.*)$/;

/** Write dates the way this vault already does. */
function vaultStyle(vault: string): DateStyle {
  try {
    return styleOf(readFileSync(join(vault, 'decisions.md'), 'utf8'));
  } catch {
    return 'iso';
  }
}

/** Keeps answers on one line and stops them breaking the `date — topic — decision — why` format. */
export function cleanText(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/ (?:—|--) /g, ' – ').trim();
}

export function tickLine(line: string, date: string): string | null {
  const m = BULLET.exec(line);
  if (!m || (m[2] && m[2] !== ' ') || DECIDE.test(line)) return null;
  return `${m[1]}- [x] ${m[3].trimEnd()} — done ${date}`;
}

export function answerLine(line: string, answer: string, date: string): { line: string; question: string } | null {
  const m = DECIDE.exec(line);
  if (!m || m[2] !== ' ') return null;
  return { line: `${m[1]}[x] DECIDE: ${m[3].trimEnd()} — answered ${date}: ${answer}`, question: m[3].trim() };
}

export function insertDecision(md: string, entry: string): string {
  const lines = md.split('\n');
  const first = lines.findIndex((l) => ENTRY.test(l));
  lines.splice(first < 0 ? lines.length : first, 0, entry);
  return lines.join('\n');
}

export function bumpUpdated(src: string, date: string): string {
  return src.replace(/^(---\n[\s\S]*?)^updated: .*$/m, `$1updated: ${date}`).replace(new RegExp(`^(\\*\\*Updated:\\*\\*) ${DATE}`, 'm'), `$1 ${date}`);
}

function writable(path: string, name: string): void {
  try {
    accessSync(path, constants.W_OK);
  } catch {
    throw new WriteError(423, `${name} is read-only on disk, so nothing was changed. Make it writable, then try again.`);
  }
}

interface Ref {
  id: string;
  line: number;
  hash: string;
}

function load(vault: string, ref: Ref): { path: string; lines: string[] } {
  if (!ID.test(ref.id) || !Number.isInteger(ref.line) || ref.line < 0) throw new WriteError(400, 'Bad reference.');
  const path = join(vault, `${ref.id}.md`);
  let lines: string[];
  try {
    lines = readFileSync(path, 'utf8').split('\n');
  } catch {
    throw new WriteError(404, 'That file no longer exists.');
  }
  if (ref.line >= lines.length || lineHash(lines[ref.line]) !== ref.hash) {
    throw new WriteError(409, 'That line changed since the page loaded. Reload and try again.');
  }
  return { path, lines };
}

export function applyTick(vault: string, ref: Ref, now = new Date()): void {
  const date = formatDate(now, vaultStyle(vault));
  const { path, lines } = load(vault, ref);
  const next = tickLine(lines[ref.line], date);
  if (!next) throw new WriteError(422, "That line can't be ticked.");
  writable(path, `${ref.id}.md`);
  lines[ref.line] = next;
  writeFileSync(path, bumpUpdated(lines.join('\n'), date));
}

export function applyDecide(vault: string, ref: Ref, rawAnswer: string, now = new Date()): void {
  const answer = cleanText(rawAnswer);
  if (!answer || answer.length > 1000) throw new WriteError(422, 'Write an answer of up to 1,000 characters.');
  const date = formatDate(now, vaultStyle(vault));
  const { path, lines } = load(vault, ref);
  const done = answerLine(lines[ref.line], answer, date);
  if (!done) throw new WriteError(422, 'That line is not an open DECIDE question.');
  lines[ref.line] = done.line;
  const slug = ref.id.split('/').pop();
  const entry = `- ${date} — [[${ref.id}|${slug}]] — ${answer} (re: ${cleanText(done.question)}) — answered in Brain UI`;
  const decisionsPath = join(vault, 'decisions.md');
  // All or nothing: both files must be writable before either is touched
  writable(path, `${ref.id}.md`);
  writable(decisionsPath, 'decisions.md');
  const before = readFileSync(path, 'utf8');
  const decisions = readFileSync(decisionsPath, 'utf8');
  writeFileSync(path, bumpUpdated(lines.join('\n'), date));
  try {
    writeFileSync(decisionsPath, insertDecision(decisions, entry));
  } catch (e) {
    writeFileSync(path, before);
    throw e;
  }
}
