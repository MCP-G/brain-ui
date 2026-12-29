import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { lineHash } from '../src/data.ts';
import { answerLine, applyDecide, applyTick, bumpUpdated, cleanText, insertDecision, tickLine, WriteError } from '../src/writes.ts';

test('tickLine ticks plain bullets and open checkboxes only', () => {
  assert.equal(tickLine('- Chase the printer', '24/11/2026'), '- [x] Chase the printer — done 24/11/2026');
  assert.equal(tickLine('  - [ ] 10/11/2026 — X — reply [HOME-1]', '24/11/2026'), '  - [x] 10/11/2026 — X — reply [HOME-1] — done 24/11/2026');
  assert.equal(tickLine('- [x] already done', '24/11/2026'), null);
  assert.equal(tickLine('- [ ] DECIDE: a question?', '24/11/2026'), null);
  assert.equal(tickLine('## A heading', '24/11/2026'), null);
});

test('answerLine closes an open DECIDE line only', () => {
  assert.deepEqual(answerLine('- [ ] DECIDE: Which host?', 'Acme', '24/11/2026'), {
    line: '- [x] DECIDE: Which host? — answered 24/11/2026: Acme',
    question: 'Which host?',
  });
  assert.equal(answerLine('- [x] DECIDE: Done?', 'Yes', '24/11/2026'), null);
  assert.equal(answerLine('- Not a question', 'Yes', '24/11/2026'), null);
});

test('cleanText keeps answers on one line and away from the decision separator', () => {
  assert.equal(cleanText('  Yes — but\n later  '), 'Yes – but later');
});

test('insertDecision puts the entry at the top of the list, under the header', () => {
  const md = '# decisions\n\nFormat: x\n\n- 01/11/2026 — a — b — c\n';
  assert.equal(insertDecision(md, '- NEW'), '# decisions\n\nFormat: x\n\n- NEW\n- 01/11/2026 — a — b — c\n');
});

test('bumpUpdated changes the frontmatter and Updated line only', () => {
  const src = '---\ntype: project\nupdated: 01/11/2026\n---\n# A\n**Updated:** 01/11/2026\nupdated: keep me';
  assert.equal(bumpUpdated(src, '24/11/2026'), '---\ntype: project\nupdated: 24/11/2026\n---\n# A\n**Updated:** 24/11/2026\nupdated: keep me');
});

function vault() {
  const dir = mkdtempSync(join(tmpdir(), 'brain-'));
  mkdirSync(join(dir, 'projects'));
  writeFileSync(join(dir, 'projects', 'a.md'), '---\ntype: project\nupdated: 01/11/2026\n---\n# A\n- [ ] DECIDE: Which host?\n## Next steps\n- Chase the printer\n');
  writeFileSync(join(dir, 'decisions.md'), '# decisions\n\n- 01/11/2026 — a — b — c\n');
  return dir;
}
const NOW = new Date('2026-11-24T12:00:00Z');

test('applyTick writes the tick and refuses a line that changed', () => {
  const dir = vault();
  const ref = { id: 'projects/a', line: 7, hash: lineHash('- Chase the printer') };
  applyTick(dir, ref, NOW);
  const after = readFileSync(join(dir, 'projects', 'a.md'), 'utf8');
  assert.match(after, /^- \[x\] Chase the printer — done 24\/11\/2026$/m);
  assert.match(after, /^updated: 24\/11\/2026$/m);
  assert.throws(() => applyTick(dir, ref, NOW), (e) => e instanceof WriteError && e.status === 409);
});

test('applyDecide answers the question and logs the decision', () => {
  const dir = vault();
  applyDecide(dir, { id: 'projects/a', line: 5, hash: lineHash('- [ ] DECIDE: Which host?') }, 'Acme — Emerald', NOW);
  assert.match(readFileSync(join(dir, 'projects', 'a.md'), 'utf8'), /^- \[x\] DECIDE: Which host\? — answered 24\/11\/2026: Acme – Emerald$/m);
  assert.equal(
    readFileSync(join(dir, 'decisions.md'), 'utf8'),
    '# decisions\n\n- 24/11/2026 — [[projects/a|a]] — Acme – Emerald (re: Which host?) — answered in Brain UI\n- 01/11/2026 — a — b — c\n',
  );
});

test('a read-only decisions.md stops the answer before anything is written', () => {
  const dir = vault();
  chmodSync(join(dir, 'decisions.md'), 0o444);
  const before = readFileSync(join(dir, 'projects', 'a.md'), 'utf8');
  assert.throws(
    () => applyDecide(dir, { id: 'projects/a', line: 5, hash: lineHash('- [ ] DECIDE: Which host?') }, 'Acme', NOW),
    (e) => e instanceof WriteError && e.status === 423,
  );
  assert.equal(readFileSync(join(dir, 'projects', 'a.md'), 'utf8'), before);
});

test('refuses paths outside the three folders and empty answers', () => {
  const dir = vault();
  assert.throws(() => applyTick(dir, { id: '../etc/passwd', line: 0, hash: 'x' }, NOW), (e) => e instanceof WriteError && e.status === 400);
  assert.throws(() => applyTick(dir, { id: 'CLAUDE', line: 0, hash: 'x' }, NOW), (e) => e instanceof WriteError && e.status === 400);
  assert.throws(() => applyDecide(dir, { id: 'projects/a', line: 5, hash: lineHash('- [ ] DECIDE: Which host?') }, '   ', NOW), (e) => e instanceof WriteError && e.status === 422);
});

test('writes follow the date style the vault already uses', () => {
  const dir = vault();
  writeFileSync(join(dir, 'decisions.md'), '# decisions\n\n- 2026-11-01 — a — b — c\n');
  applyDecide(dir, { id: 'projects/a', line: 5, hash: lineHash('- [ ] DECIDE: Which host?') }, 'Acme', NOW);
  assert.match(readFileSync(join(dir, 'decisions.md'), 'utf8'), /^- 2026-11-24 — \[\[projects\/a\|a\]\] — Acme/m);
});

test('file names with spaces and capitals can be ticked; path tricks cannot', () => {
  const dir = vault();
  writeFileSync(join(dir, 'projects', 'Garden Shed.md'), '- Buy felt\n');
  applyTick(dir, { id: 'projects/Garden Shed', line: 0, hash: lineHash('- Buy felt') }, NOW);
  assert.match(readFileSync(join(dir, 'projects', 'Garden Shed.md'), 'utf8'), /^- \[x\] Buy felt/);
  for (const id of ['projects/../decisions', 'projects/..', 'projects/.hidden', 'projects/a/b', 'projects\\a']) {
    assert.throws(() => applyTick(dir, { id, line: 0, hash: 'x' }, NOW), (e) => e instanceof WriteError && e.status === 400, id);
  }
});
