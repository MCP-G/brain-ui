// Builds dist/brain.html from the vault.
// Usage: node src/build.ts --vault <folder> [--out dist/brain.html]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildData } from './data.ts';
import { page } from './page.ts';
import { arg, vaultArg } from './args.ts';
import { readVault, vaultName } from './vault.ts';

const vault = vaultArg();
const out = resolve(arg('out', fileURLToPath(new URL('../dist/brain.html', import.meta.url))));

const data = buildData(readVault(vault), new Date(), vaultName(vault));
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, page(data));

console.log(
  [
    `Built ${out}`,
    `  ${data.docs.length} files, ${data.decisions.length} decisions, ${data.questions.length} DECIDE questions`,
    `  ${data.todos.length} to-dos (${data.todos.filter((t) => t.urgent).length} urgent), ${data.loops.filter((l) => !l.done).length} open loops, ${data.quiet.length} people gone quiet`,
    `  ${data.calendar.length} calendar entries, ${data.changed.length} files changed in 48h, ${data.learnings.length} learnings`,
    `  ${data.redactions} sensitive values hidden`,
  ].join('\n'),
);
