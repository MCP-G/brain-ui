// Serves a throwaway copy of sample-vault/, with every date moved so the story ends today.
// Nothing you tick or answer in the demo touches the repo. Usage: npm run demo
import { cpSync, mkdtempSync, readFileSync, readdirSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { daysBetween, localToday } from './dates.ts';

const WRITTEN_FOR = '2027-01-15'; // "today" in the sample vault's story
const RECENT = new Set(['cargo-bike.md', 'priya-nair.md', 'decisions.md']); // shown under "What changed"

const vault = join(mkdtempSync(join(tmpdir(), 'brain-demo-')), 'sample-vault');
cpSync(fileURLToPath(new URL('../sample-vault', import.meta.url)), vault, { recursive: true });

const shift = daysBetween(WRITTEN_FOR, localToday(new Date()));
const moved = (iso: string) => new Date(Date.parse(iso) + shift * 86_400_000).toISOString().slice(0, 10);
for (const name of readdirSync(vault, { recursive: true, encoding: 'utf8' })) {
  const path = join(vault, name);
  if (!statSync(path).isFile()) continue;
  writeFileSync(path, readFileSync(path, 'utf8').replace(/\b\d{4}-\d{2}-\d{2}\b/g, moved));
  const when = new Date(Date.now() - (RECENT.has(name.split('/').pop() ?? '') ? 3 : 24 * 20) * 3_600_000);
  utimesSync(path, when, when);
}

process.argv.push('--vault', vault);
await import('./server.ts');
