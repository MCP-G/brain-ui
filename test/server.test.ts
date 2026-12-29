import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { lineHash } from '../src/data.ts';

const PORT = 48_490;
const dir = mkdtempSync(join(tmpdir(), 'brain-server-'));
const file = join(dir, 'projects', 'a.md');
mkdirSync(join(dir, 'projects'));
writeFileSync(file, '# A\n## Next steps\n- Paint the door\n- </script><script>alert(1)</script>\n');
const child = spawn(process.execPath, ['src/server.ts', '--vault', dir, '--port', String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });

before(() => new Promise<void>((ok, bad) => {
  child.stdout.once('data', () => ok());
  child.once('exit', () => bad(new Error('The server stopped before it was ready.')));
}));
after(() => void child.kill());

function call(method: string, path: string, headers: Record<string, string> = {}, body = ''): Promise<{ status: number; text: string }> {
  return new Promise((ok, bad) => {
    const req = request({ host: '127.0.0.1', port: PORT, method, path, headers }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c)).on('end', () => ok({ status: res.statusCode ?? 0, text }));
    });
    req.on('error', bad).end(body);
  });
}

test('serves the page with a content security policy, and the vault cannot break out of it', async () => {
  const { status, text } = await call('GET', '/');
  assert.equal(status, 200);
  assert.match(text, /Content-Security-Policy" content="default-src 'none'/);
  assert.ok(!text.includes('<script>alert(1)'));
});

test('refuses a foreign Host header, so another site cannot reach it by DNS rebinding', async () => {
  assert.equal((await call('GET', '/', { host: 'evil.example' })).status, 421);
});

test('refuses a write without this run’s key, and accepts one with it', async () => {
  const body = JSON.stringify({ id: 'projects/a', line: 2, hash: lineHash('- Paint the door') });
  assert.equal((await call('POST', '/api/tick', {}, body)).status, 403);
  assert.equal((await call('POST', '/api/tick', { 'x-brain-token': 'guess' }, body)).status, 403);
  assert.ok(readFileSync(file, 'utf8').includes('\n- Paint the door\n'));

  const token = /"token":"([0-9a-f]{32})"/.exec((await call('GET', '/')).text)![1];
  assert.equal((await call('POST', '/api/tick', { 'x-brain-token': token }, body)).status, 200);
  assert.match(readFileSync(file, 'utf8'), /^- \[x\] Paint the door — done/m);
});
