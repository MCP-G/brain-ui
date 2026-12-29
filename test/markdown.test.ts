import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inline, plain, render, wikilinkIds } from '../src/markdown.ts';

const ctx = { exists: (id: string) => ['projects/website', 'people/ada'].includes(id) };

test('wikilinks get the type colour class and an in-page link', () => {
  assert.equal(inline('[[projects/website|Website]]', ctx), '<a class="wl t-project" href="#/projects/website">Website</a>');
});

test('escaped pipes in table wikilinks still resolve', () => {
  const html = render('| A | B |\n|---|---|\n| [[people/ada\\|Ada]] | 64 |', ctx);
  assert.match(html, /<a class="wl t-person" href="#\/people\/ada">Ada<\/a>/);
  assert.match(html, /<td>64<\/td>/);
});

test('missing targets are marked, not linked', () => {
  assert.match(inline('[[projects/nope|Nope]]', ctx), /class="wl missing"/);
});

test('nested lists and checkboxes', () => {
  const html = render('- one\n  - two\n- [x] done', ctx);
  assert.equal(html, '<ul><li>one<ul><li>two</li></ul></li><li class="task"><input type="checkbox" disabled checked> done</li></ul>');
});

test('HTML in the vault is escaped', () => {
  assert.equal(inline('<script>alert(1)</script> **bold**', ctx), '&lt;script&gt;alert(1)&lt;/script&gt; <strong>bold</strong>');
});

test('snake_case and URLs survive emphasis rules', () => {
  const html = inline('see https://example.com/a_b_c and some_file_name', ctx);
  assert.match(html, /href="https:\/\/example.com\/a_b_c"/);
  assert.match(html, /some_file_name/);
});

test('plain text and link extraction', () => {
  assert.equal(plain('**Who:** [[people/ada|Ada]] — `code`'), 'Who: Ada — code');
  assert.deepEqual(wikilinkIds('[[projects/website|G]] and [[people/ada\\|D]]'), ['projects/website', 'people/ada']);
});
