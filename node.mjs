// Runs Club Amiri on any machine with Node 22.13 or newer: node node.mjs
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { DatabaseSync } from 'node:sqlite'; import { handle, tick, beat, init } from './server/core.js'; import { flush } from './server/mail.js';
const ROOT = path.join(import.meta.dirname, 'public'), E = process.env, sq = new DatabaseSync(E.DB_FILE || path.join(import.meta.dirname, 'club.db')); sq.exec('PRAGMA journal_mode=WAL');
const wrap = (s, a = []) => ({ bind: (...x) => wrap(s, x), all: async () => ({ results: sq.prepare(s).all(...a) }), first: async () => sq.prepare(s).get(...a) ?? null, run: async () => ({ meta: { changes: Number(sq.prepare(s).run(...a).changes) } }), sync: () => sq.prepare(s).run(...a) });
const DB = { prepare: s => wrap(s), batch: async l => { sq.exec('BEGIN'); try { l.forEach(x => x.sync()); sq.exec('COMMIT'); } catch (e) { sq.exec('ROLLBACK'); throw e; } } };
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
const proxied = E.TRUST_PROXY === '1', ENV = { DB, SETUP_CODE: E.SETUP_CODE, BOT_TOKEN: E.BOT_TOKEN, INVITES: E.INVITES, ANTHROPIC_API_KEY: E.ANTHROPIC_API_KEY, AI_DAILY_LIMIT: E.AI_DAILY_LIMIT, MAIL: !!(E.SMTP_HOST && E.MAIL_FROM && E.APP_URL), STORY: (id, clean) => { try { return fs.readFileSync(new URL(`./server/stories/${id}${clean ? '-clean' : ''}.jpg`, import.meta.url)); } catch { return null; } }, APP_URL: E.APP_URL, MAIL_DAILY_LIMIT: E.MAIL_DAILY_LIMIT };
const serve = async (q, r) => {
  const host = q.headers.host || 'localhost', proto = proxied && q.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http', url = new URL(q.url, `${proto}://${host}`);
  if (url.pathname.startsWith('/api/')) {
    const parts = []; let n = 0; for await (const c of q) { n += c.length; if (n > 1e6) { r.writeHead(413).end(); return; } parts.push(c); }
    const headers = { ...q.headers }; delete headers['cf-connecting-ip'];
    const ip = proxied ? (q.headers['x-forwarded-for'] || '').split(',').at(-1).trim() || q.socket.remoteAddress : q.socket.remoteAddress;
    const a = await handle(new Request(url, { method: q.method, headers, body: q.method === 'POST' ? Buffer.concat(parts) : undefined }), { ...ENV, IP: ip });
    r.writeHead(a.status, Object.fromEntries(a.headers)); r.end(Buffer.from(await a.arrayBuffer())); return;
  }
  let f; try { f = path.join(ROOT, path.normalize(decodeURIComponent(url.pathname))); } catch { r.writeHead(400).end(); return; } if (url.pathname.endsWith('/')) f = path.join(f, 'index.html');
  if (!f.startsWith(ROOT + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404).end('Not found'); return; }
  r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache', 'x-frame-options': 'SAMEORIGIN', 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin' }); fs.createReadStream(f).pipe(r);
};
http.createServer((q, r) => serve(q, r).catch(e => { console.error('Request failed:', e.message); if (!r.headersSent) r.writeHead(400); r.end(); }))
  .listen(Number(E.PORT) || 3000, E.HOST || '0.0.0.0', () => console.log('Club Amiri is running on port', E.PORT || 3000));
const hour = () => tick(ENV).catch(e => console.error('Hourly run failed:', e.message)); setTimeout(hour, 3e3); setInterval(hour, 36e5);
const next = () => setTimeout(() => beat(ENV).catch(e => console.error('Activity run failed:', e.message)).finally(next), (6 + Math.random() * 8) * 6e4); next();
// Email goes out through any SMTP service. The connection is always encrypted, except to this same machine.
if (ENV.MAIL) {
  const { createTransport } = await import('nodemailer'), port = Number(E.SMTP_PORT) || 465, secure = [465, 2465].includes(port);
  const smtp = createTransport({ host: E.SMTP_HOST, port, secure, requireTLS: !secure && E.SMTP_HOST !== '127.0.0.1', auth: E.SMTP_USER ? { user: E.SMTP_USER, pass: E.SMTP_PASS } : undefined, connectionTimeout: 15e3, socketTimeout: 3e4, disableFileAccess: true, disableUrlAccess: true });
  let busy = false; const send = async () => { if (busy) return; busy = true; try { await init(ENV); await flush(ENV, m => smtp.sendMail({ from: E.MAIL_FROM, replyTo: E.MAIL_REPLY_TO || undefined, ...m })); } catch (e) { console.error('Email run failed:', e.message); } finally { busy = false; } };
  setInterval(send, Number(E.MAIL_EVERY_MS) || 15e3);
}
// A copy of the database for each weekday, so the last seven days can be restored
const backup = () => { const f = path.join(E.BACKUP_DIR, `club-${new Date().getUTCDay()}.db`); fs.rmSync(f + '.new', { force: true }); sq.prepare('VACUUM INTO ?').run(f + '.new'); fs.renameSync(f + '.new', f); };
if (E.BACKUP_DIR) { const safe = () => { try { backup(); } catch (e) { console.error('Backup failed:', e.message); } }; setTimeout(safe, 6e4); setInterval(safe, 864e5); }
