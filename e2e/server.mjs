/**
 * 2026-12-24: a throwaway stand-in for Supabase, so rooms can be played by two browsers without touching the real
 * database: a local Postgres with supabase/schema.sql, PostgREST (the same API server Supabase runs) and the live link
 * (Realtime) played by this file. Needs postgresql-16 and POSTGREST=/path/to/postgrest (github.com/PostgREST/postgrest).
 */
import { createHmac, randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { chownSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const SECRET = 'a-throwaway-secret-for-the-local-test-only';
const PORT = Number(process.env.REST_PORT ?? 3999);
const TABLES = ['mp_rooms', 'mp_members', 'mp_picks', 'mp_swaps'];
const KEYS = { mp_rooms: (r) => r.id, mp_members: (r) => `${r.room_id}|${r.user_id}`, mp_picks: (r) => `${r.room_id}|${r.pick_no}`, mp_swaps: (r) => r.id };
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const token = (claims) => {
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 86400, ...claims })}`;
  return `${body}.${createHmac('sha256', SECRET).update(body).digest('base64url')}`;
};

export async function startServer() {
  const root = new URL('..', import.meta.url).pathname;
  const bin = `/usr/lib/postgresql/${readdirSync('/usr/lib/postgresql').sort().at(-1)}/bin`;
  const dir = mkdtempSync(`${tmpdir()}/rooms-`);
  const as = process.getuid() === 0 ? { uid: Number(execFileSync('id', ['-u', 'postgres'])), gid: Number(execFileSync('id', ['-g', 'postgres'])) } : {};
  if (as.uid) chownSync(dir, as.uid, as.gid);
  const pg = (cmd, args) => execFileSync(`${bin}/${cmd}`, args, { ...as, cwd: dir, stdio: 'pipe' });
  const sql = (...args) => execFileSync('psql', ['-h', dir, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt', ...args], { stdio: 'pipe', maxBuffer: 1 << 26 }).toString();
  pg('initdb', ['-D', `${dir}/db`, '-U', 'postgres', '-A', 'trust']);
  pg('pg_ctl', ['-D', `${dir}/db`, '-w', '-o', `-k ${dir} -c listen_addresses=''`, '-l', `${dir}/log`, 'start']);
  sql('-f', `${root}scripts/testDatabaseSetup.sql`);
  sql('-f', `${root}supabase/schema.sql`);
  sql('-c', 'create role authenticator login noinherit; grant anon, authenticated, service_role to authenticator');
  const live = new Set(sql('-c', "select tablename from pg_publication_tables where pubname = 'supabase_realtime'").trim().split('\n'));
  const rest = spawn(process.env.POSTGREST ?? 'postgrest', [], {
    stdio: 'pipe',
    env: { PGRST_DB_URI: `postgresql://authenticator@/postgres?host=${dir}`, PGRST_DB_SCHEMAS: 'public', PGRST_DB_ANON_ROLE: 'anon', PGRST_JWT_SECRET: SECRET, PGRST_SERVER_PORT: String(PORT), PGRST_SERVER_HOST: '127.0.0.1' },
  });
  const local = `http://127.0.0.1:${PORT}`;
  const admin = { authorization: `Bearer ${token({ role: 'service_role' })}` };
  for (let i = 0; ; i++) {
    if (await fetch(`${local}/mp_rooms?limit=1`, { headers: admin }).then((r) => r.ok).catch(() => false)) break;
    if (i > 80) throw new Error('PostgREST did not start');
    await new Promise((r) => setTimeout(r, 150));
  }

  /* ---- the live link: every open socket's channels, told of each row that changed ---- */
  const sockets = new Set();
  const rows = new Map(TABLES.map((t) => [t, new Map()]));
  let reading = Promise.resolve();
  const news = () => (reading = reading.then(async () => {
    for (const table of TABLES) {
      const now = new Map((await (await fetch(`${local}/${table}`, { headers: admin })).json()).map((r) => [KEYS[table](r), r]));
      const was = rows.get(table);
      rows.set(table, now);
      if (!live.has(table)) continue;
      const tell = (type, record, old) => { for (const s of sockets) s.change(table, type, record, old); };
      for (const [k, r] of now) if (!was.has(k)) tell('INSERT', r, {}); else if (JSON.stringify(was.get(k)) !== JSON.stringify(r)) tell('UPDATE', r, was.get(k));
      for (const [k, r] of was) if (!now.has(k)) tell('DELETE', {}, r);
    }
  }).catch(() => {}));

  /** One player's browser: its calls and its live link go to this server; `cut(true)` is a lost connection. */
  async function attach(ctx, host) {
    let off = false;
    const mine = new Set();
    const calls = [];
    await ctx.route((u) => u.hostname === host, async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (off) return route.abort('internetdisconnected');
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (url.pathname.startsWith('/auth/')) {
        if (url.pathname.endsWith('/logout')) return route.fulfill({ status: 204, headers: cors });
        const id = randomUUID();
        sql('-c', `insert into auth.users (id) values ('${id}')`);
        const user = { id, aud: 'authenticated', role: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {}, identities: [], created_at: new Date().toISOString() };
        return route.fulfill({ status: 200, headers: cors, json: { access_token: token({ sub: id, role: 'authenticated', aud: 'authenticated', is_anonymous: true }), token_type: 'bearer', expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: id, user } });
      }
      if (!url.pathname.startsWith('/rest/v1/')) return route.fulfill({ status: 404, headers: cors, json: {} });
      const h = req.headers();
      const headers = Object.fromEntries(['authorization', 'accept', 'content-type', 'prefer', 'range', 'accept-profile', 'content-profile'].filter((k) => h[k]).map((k) => [k, h[k]]));
      if (!/^Bearer ey/.test(headers.authorization ?? '')) delete headers.authorization;
      const res = await fetch(`${local}${url.pathname.slice(8)}${url.search}`, { method: req.method(), headers, body: req.postDataBuffer() ?? undefined });
      const body = Buffer.from(await res.arrayBuffer());
      calls.push({ at: Date.now(), what: `${req.method()} ${url.pathname.slice(9)}`, status: res.status, said: res.ok ? '' : body.toString().slice(0, 200) });
      if (off) return route.abort('internetdisconnected');
      await route.fulfill({ status: res.status, headers: { ...cors, 'content-type': res.headers.get('content-type') ?? 'application/json' }, body }).catch(() => {});
      if (req.method() !== 'GET') void news();
    });
    await ctx.routeWebSocket((u) => u.hostname === host, (ws) => {
      if (off) return void ws.close({ code: 1001 });
      const topics = new Map(); // topic → { join_ref, filters }
      const send = (m) => { if (!off) ws.send(JSON.stringify(m)); };
      const socket = {
        ws,
        has: (topic) => topics.has(topic),
        change(table, type, record, old) {
          for (const [topic, t] of topics) {
            const ids = t.filters.filter((f) => f.table === table && (f.event === '*' || f.event === type) && (!f.filter || (([col, val]) => String((type === 'DELETE' ? old : record)[col]) === val)(f.filter.split('=eq.')))).map((f) => f.id);
            if (ids.length) send([null, null, topic, 'postgres_changes', { ids, data: { schema: 'public', table, type, commit_timestamp: new Date().toISOString(), columns: Object.keys({ ...record, ...old }).map((name) => ({ name, type: 'text' })), record, old_record: old, errors: null } }]);
          }
        },
        broadcast(topic, event, body) {
          const [a, b] = [Buffer.from(topic), Buffer.from(event)];
          if (!off) ws.send(Buffer.concat([Buffer.from([4, a.length, b.length, 0, 1]), a, b, body]));
        },
      };
      sockets.add(socket);
      mine.add(socket);
      ws.onClose(() => { sockets.delete(socket); mine.delete(socket); });
      ws.onMessage((raw) => {
        if (off) return;
        if (typeof raw !== 'string') {
          const [, j, r, t, e, m] = raw;
          const topic = raw.subarray(7 + j + r, 7 + j + r + t).toString();
          const event = raw.subarray(7 + j + r + t, 7 + j + r + t + e).toString();
          const body = raw.subarray(7 + j + r + t + e + m);
          for (const s of sockets) if (s !== socket && s.has(topic)) s.broadcast(topic, event, body);
          return;
        }
        const [join, ref, topic, event, payload] = JSON.parse(raw);
        const ok = (response = {}) => send([join, ref, topic, 'phx_reply', { status: 'ok', response }]);
        if (event === 'phx_join') {
          const filters = (payload.config?.postgres_changes ?? []).map((f, i) => ({ ...f, id: i + 1 }));
          topics.set(topic, { filters });
          ok({ postgres_changes: filters });
          send([join, null, topic, 'system', { status: 'ok', extension: 'postgres_changes', message: 'Subscribed to PostgreSQL', channel: topic }]);
        } else if (event === 'phx_leave') { topics.delete(topic); ok(); } else if (event !== 'access_token') ok();
      });
    });
    return {
      calls,
      cut(on) {
        off = on;
        if (on) for (const s of [...mine]) { sockets.delete(s); mine.delete(s); s.ws.close({ code: 1001 }).catch(() => {}); }
      },
    };
  }
  return {
    attach,
    sql,
    stop() {
      rest.kill();
      try { pg('pg_ctl', ['-D', `${dir}/db`, 'stop', '-m', 'immediate']); } catch { /* already down */ }
      rmSync(dir, { recursive: true });
    },
  };
}
