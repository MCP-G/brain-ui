import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MASK, redact, redactLine } from '../src/redact.ts';

test('hides a UTR written with a space', () => {
  const { line, hidden } = redactLine('- **Personal Self Assessment UTR:** 12345 67890 (from Reminders)');
  assert.equal(line, `- **Personal Self Assessment UTR:** ${MASK} (from Reminders)`);
  assert.equal(hidden, 1);
});

test('hides a six-letter auth code and a login email in a table row', () => {
  assert.equal(redactLine('| Companies House authentication code | QWERTY |').line, `| Companies House authentication code | ${MASK} |`);
  assert.equal(redactLine('| Example login email | someone@example.com |').line, `| Example login email | ${MASK} |`);
});

test('hides mixed letter-and-digit references like EORI and ICO numbers', () => {
  const { line } = redactLine('- **EORI:** GB123456789000. **ICO registration:** ZC000001');
  assert.ok(!/GB123456789000|ZC000001/.test(line));
});

test('keeps years and dates readable on a sensitive line', () => {
  assert.equal(redactLine('- Mortgage review due 21/10/2026').line, '- Mortgage review due 21/10/2026');
});

test('leaves ordinary lines untouched', () => {
  const text = '- Leeds shop: 12 orders, ~£91.5k\n- Order 26147 sent\n- Pin the poster up: hallway';
  assert.deepEqual(redact(text), { text, hidden: 0 });
});

test('hides whatever follows a password, API key or PIN, whatever it looks like', () => {
  assert.equal(redactLine('- Router password: correct horse battery').line, `- Router password: ${MASK}`);
  assert.equal(redactLine('- **API key:** sk_live_abc').line, `- **API key:** ${MASK}`);
  assert.equal(redactLine('| Alarm PIN | 4821 |').line, `| Alarm PIN | ${MASK}`);
});
