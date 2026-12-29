// Reads the second-brain vault into plain objects. Only the four root files and the
// three typed folders are read; everything else in the vault is ignored.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

export type DocType = 'project' | 'note' | 'person' | 'core';
export type Meta = Record<string, string | string[]>;

export interface RawDoc {
  id: string; // vault path without .md, e.g. 'projects/website' or 'decisions'
  type: DocType;
  title: string;
  meta: Meta;
  body: string; // markdown without frontmatter
  offset: number; // file line number (0-based) of the body's first line
  mtime: string; // ISO timestamp
  birth: string; // ISO timestamp the file was created
}

const FOLDERS: Record<string, DocType> = { projects: 'project', notes: 'note', people: 'person' };
export const CORE_FILES = ['MEMORY', 'decisions', 'LEARNINGS', 'CLAUDE'];

export function parseFrontmatter(src: string): { meta: Meta; body: string; offset: number } {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(src);
  if (!m) return { meta: {}, body: src, offset: 0 };
  const meta: Meta = {};
  for (const line of m[1].split('\n')) {
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (!kv) continue;
    const value = kv[2].trim();
    if (value.startsWith('[') && value.endsWith(']')) {
      meta[kv[1]] = value.slice(1, -1).split(',').map(unquote).filter(Boolean);
    } else {
      meta[kv[1]] = unquote(value);
    }
  }
  return { meta, body: src.slice(m[0].length), offset: (m[0].match(/\n/g) ?? []).length };
}

function unquote(s: string): string {
  return s.trim().replace(/^["']|["']$/g, '');
}

export function titleOf(body: string, fallback: string): string {
  const h = /^#\s+(.+)$/m.exec(body);
  return h ? h[1].trim() : fallback;
}

function readDoc(path: string, id: string, type: DocType): RawDoc {
  const { meta, body, offset } = parseFrontmatter(readFileSync(path, 'utf8'));
  const name = id.split('/').pop() ?? id;
  const st = statSync(path);
  return { id, type, title: titleOf(body, name), meta, body, offset, mtime: st.mtime.toISOString(), birth: st.birthtime.toISOString() };
}

export function readVault(root: string): RawDoc[] {
  const docs: RawDoc[] = [];
  for (const name of CORE_FILES) {
    const path = join(root, `${name}.md`);
    try {
      docs.push(readDoc(path, name, 'core'));
    } catch {
      // a missing root file is not fatal
    }
  }
  for (const [folder, type] of Object.entries(FOLDERS)) {
    let files: string[] = [];
    try {
      files = readdirSync(join(root, folder)).sort();
    } catch {
      continue; // a vault doesn't need all three folders
    }
    for (const file of files) {
      if (file.startsWith('.') || !file.endsWith('.md')) continue;
      docs.push(readDoc(join(root, folder, file), `${folder}/${file.slice(0, -3)}`, type));
    }
  }
  if (!docs.length) throw new Error(`No notes found in ${root}. Expected projects/, notes/ or people/ with .md files. See docs/vault-format.md.`);
  return docs;
}

export const vaultName = (root: string): string => basename(root);
