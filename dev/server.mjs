// 로컬 확인 전용. Supabase REST의 필요한 부분만 메모리에서 흉내 낸다 (배포본은 사용하지 않음).
// 실행: node dev/server.mjs  →  http://localhost:4606
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const root = new URL('..', import.meta.url);
const PORT = 4606;
const db = { plans: [], plan_revisions: [], tasks: [], executions: [], completions: [], reviews: [] };
const now = () => new Date().toISOString();

const revise = (p) => db.plan_revisions.push({
  id: randomUUID(), plan_id: p.id, recorded_at: now(), snapshot: { ...p },
  revision: db.plan_revisions.filter((r) => r.plan_id === p.id).length + 1,
});

function rest(method, table, query, body) {
  if (table === 'rpc/complete_task') {
    const active = () => db.completions.filter((c) => c.task_id === body.p_task_id && !c.reverted_at);
    if (!active().length && !db.completions.some((c) => c.idempotency_key === body.p_key)) {
      db.completions.push({ id: randomUUID(), task_id: body.p_task_id, idempotency_key: body.p_key, completed_at: now(), reverted_at: null });
    }
    return active();
  }
  if (table === 'rpc/reopen_task') {
    return db.completions.filter((c) => c.task_id === body.p_task_id && !c.reverted_at).map((c) => Object.assign(c, { reverted_at: now() }));
  }
  if (method === 'GET') return db[table];
  if (method === 'POST') {
    const row = { id: randomUUID(), created_at: now(), ...(table === 'tasks' && { deleted_at: null }), ...body };
    db[table].push(row);
    if (table === 'plans') revise(row);
    return [row];
  }
  const row = db[table].find((r) => r.id === query.get('id')?.slice(3));
  Object.assign(row, body, { updated_at: now() });
  if (table === 'plans') revise(row);
  return [row];
}

const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css' };

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const send = (code, type, data) => res.writeHead(code, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' }).end(data);
  try {
    if (url.pathname.startsWith('/rest/v1/')) {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      return send(200, 'application/json', JSON.stringify(rest(req.method, url.pathname.slice(9), url.searchParams, raw && JSON.parse(raw))));
    }
    if (url.pathname === '/config.js') return send(200, 'text/javascript', `export const SUPABASE_URL='';export const SUPABASE_KEY='local';`);
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!/^[\w-]+\.(html|js|css)$/.test(name)) return send(404, 'text/plain', 'not found');
    return send(200, TYPES[name.split('.').pop()], await readFile(new URL(name, root)));
  } catch (e) {
    return send(400, 'text/plain', String(e.message));
  }
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`));
