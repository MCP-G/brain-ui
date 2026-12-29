import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildData, lineHash, nameIndex, parseDecisions, projectAreas } from '../src/data.ts';
import type { RawDoc } from '../src/vault.ts';

const ctx = { exists: () => true };

test('parses the four-part decision lines, newest first', () => {
  const md = [
    '- 05/09/2026 — [[projects/website|website]] — Chosen as next product — quickest to finish',
    '- 21/10/2026 — [[projects/website|website]] — No longer next (reverses 05/09/2026) — finish what we started',
    '- 21/10/2026 — hosting — Small server — cheapest',
  ].join('\n');
  const d = parseDecisions(md, ctx);
  assert.equal(d.length, 3);
  assert.equal(d[0].date, '21/10/2026');
  assert.equal(d[0].topicId, 'projects/website');
  assert.deepEqual(d[0].reverses, ['05/09/2026']);
  assert.equal(d[1].topicId, null);
  assert.equal(d[2].iso, '2026-09-05');
});

test('reads project areas from the map in CLAUDE.md only', () => {
  const md = '## Project index\n### Home & Garden\n- [[projects/shed|Shed]] — x\n## Notes\n### Not an area\n- [[projects/x|X]]';
  const { areas, byProject } = projectAreas(md);
  assert.deepEqual(areas, ['Home & Garden']);
  assert.equal(byProject.get('projects/shed'), 'Home & Garden');
  assert.equal(byProject.has('projects/x'), false);
});

const NOW = new Date('2026-11-24T12:00:00Z');
const doc = (id: string, type: RawDoc['type'], meta: RawDoc['meta'], body: string, offset = 5, mtime = '2026-10-01T00:00:00.000Z'): RawDoc => ({
  id, type, meta, body, title: id, offset, mtime, birth: mtime,
});

function sample() {
  return buildData(
    [
      doc('CLAUDE', 'core', {}, '## Project index\n### Shops\n- [[projects/a|A]]'),
      doc('decisions', 'core', {}, '- 21/10/2026 — [[projects/a|a]] — Do X — because'),
      doc('projects/a', 'project', { status: 'live' }, '# A\n- [ ] DECIDE: Which colour?\n- Brands: still undecided\n## Next steps\n- ⚠️ File it now\n- [x] Old thing — done 01/11/2026\n- Launch by 12/01/2027\n- None', 5, '2026-11-24T08:00:00.000Z'),
      doc('projects/dead', 'project', { status: 'dead' }, '## Next steps\n- Should not appear\n- [ ] DECIDE: Ignore me?'),
      doc('projects/open-loops', 'project', { status: 'live' }, '## Waiting on others\n- [ ] 10/11/2026 — [[people/p|P]] — reply please [HOME-1]\n- [x] 01/11/2026 — old — done 02/11/2026'),
      doc('notes/hosting', 'note', {}, 'See [[P]] and [[A|the project]].'),
      doc('people/p', 'person', { relationship: 'supplier', kind: 'company', keep_in_touch: '60' }, '**Who:** links to [[projects/a|A]]\n- Personal UTR: 12345 67890\n## Log\n- 2026-08-01 — Sent the quote.\n- 01/06/2026 — First call.\n- 2027-01-05 — Visit booked.'),
      doc('people/p-leeds', 'person', { relationship: 'supplier', kind: 'branch', parent: '[[P]]' }, '## Log\n- 15/01/2026 — Met.'),
    ],
    NOW,
  );
}

test('DECIDE lines become the questions, with a reference to the exact file line', () => {
  const data = sample();
  assert.equal(data.questions.length, 1);
  assert.equal(data.questions[0].plain, 'Which colour?');
  assert.deepEqual(data.questions[0].ref, { id: 'projects/a', line: 6, hash: lineHash('- [ ] DECIDE: Which colour?') });
  assert.equal(data.tree[0].topics[0].open.length, 1);
});

test('to-dos skip ticked items, DECIDE lines, "None" and dead projects; urgent first is flagged', () => {
  const data = sample();
  assert.deepEqual(data.todos.map((t) => [t.urgent, t.ref.id]), [[true, 'projects/a'], [false, 'projects/a']]);
  assert.ok(data.calendar.some((e) => e.kind === 'due' && e.iso === '2027-01-12'));
});

test('open loops keep section, age, ticket and done state', () => {
  const data = sample();
  assert.equal(data.loops.length, 2);
  assert.deepEqual([data.loops[0].section, data.loops[0].ticket, data.loops[0].done, data.loops[0].iso], ['Waiting on others', 'HOME-1', false, '2026-11-10']);
  assert.equal(data.loops[1].done, true);
});

test('gone quiet: past the gap set on the card, future dates ignored, no setting means no nagging', () => {
  const data = sample();
  assert.equal(data.docs.find((d) => d.id === 'people/p')?.lastContact, '2026-08-01');
  assert.deepEqual(data.quiet, [{ id: 'people/p', lastContact: '2026-08-01', every: 60, days: 115 }]);
});

test('short Obsidian links resolve to the full path, in text and in frontmatter', () => {
  const data = sample();
  assert.deepEqual(data.outlinks['notes/hosting'], ['people/p', 'projects/a']);
  assert.match(data.docs.find((d) => d.id === 'notes/hosting')!.html, /href="#\/projects\/a">the project<\/a>/);
  assert.equal(data.docs.find((d) => d.id === 'people/p-leeds')?.parent, 'people/p');
});

test('two cards with the same name are left alone, not guessed at', () => {
  const names = nameIndex(['people/Sam', 'projects/sam', 'notes/Tea']);
  assert.deepEqual([...names], [['tea', 'notes/Tea']]);
});

test('ISO dates and double hyphens work in decisions', () => {
  const [d] = parseDecisions('- 2026-10-21 -- hosting -- Small server (reverses 05/09/2026) -- cheapest', ctx);
  assert.deepEqual([d.iso, d.topic, d.whyHtml, d.reverses], ['2026-10-21', 'hosting', 'cheapest', ['05/09/2026']]);
});

test('changed files, links both ways, and secrets hidden', () => {
  const data = sample();
  assert.deepEqual(data.changed.map((c) => c.id), ['projects/a']);
  assert.deepEqual(data.backlinks['projects/a'], ['decisions', 'notes/hosting', 'people/p']);
  assert.deepEqual(data.outlinks['people/p'], ['projects/a']);
  assert.equal(data.redactions, 1);
  assert.ok(!JSON.stringify(data).includes('12345 67890'));
});
