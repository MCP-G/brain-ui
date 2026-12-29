// Local Brain UI: serves the page at http://127.0.0.1:4848, rebuilt from the vault on every
// load, and accepts the two writes in writes.ts. It listens on 127.0.0.1 only,
// refuses a foreign Host header, and refuses any write without this run's random key.
// Usage: node src/server.ts --vault <folder> [--port 4848]
import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { buildData } from './data.ts';
import { page } from './page.ts';
import { arg, vaultArg } from './args.ts';
import { readVault, vaultName } from './vault.ts';
import { applyDecide, applyTick, WriteError } from './writes.ts';

const vault = vaultArg();
const port = Number(arg('port', '4848'));
const token = randomBytes(16).toString('hex');
const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);

function send(res: ServerResponse, status: number, body: string, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(body);
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 16_384) throw new WriteError(413, 'Too much data.');
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new WriteError(400, 'Bad JSON.');
  }
}

const server = createServer(async (req, res) => {
  try {
    // Blocks DNS-rebinding: only our own address may be used to reach this server
    if (!hosts.has(req.headers.host ?? '')) return send(res, 421, '{"error":"Wrong host."}');
    const url = new URL(req.url ?? '/', `http://${req.headers.host}`);

    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/brain.html')) {
      const data = buildData(readVault(vault), new Date(), vaultName(vault));
      data.api = { token };
      return send(res, 200, page(data), 'text/html; charset=utf-8');
    }

    if (req.method === 'POST' && (url.pathname === '/api/tick' || url.pathname === '/api/decide')) {
      if (req.headers['x-brain-token'] !== token) return send(res, 403, '{"error":"Missing or old key. Reload the page."}');
      const body = await readJson(req);
      const ref = { id: String(body.id ?? ''), line: Number(body.line), hash: String(body.hash ?? '') };
      if (url.pathname === '/api/tick') applyTick(vault, ref);
      else applyDecide(vault, ref, String(body.answer ?? ''));
      console.log(`${new Date().toISOString()} ${url.pathname} ${ref.id}:${ref.line + 1}`);
      return send(res, 200, '{"ok":true}');
    }

    send(res, 404, '{"error":"Not found."}');
  } catch (e) {
    const status = e instanceof WriteError ? e.status : 500;
    if (status === 500) console.error(e);
    send(res, status, JSON.stringify({ error: e instanceof WriteError ? e.message : 'Something went wrong. See the terminal.' }));
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Brain UI: http://127.0.0.1:${port}  (vault: ${vault})  Ctrl+C to stop.`);
});
