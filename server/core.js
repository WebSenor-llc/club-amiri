// The whole club API. One function: handle(request, env, later).
// env.DB is D1-shaped; env.SETUP_CODE creates the first admin; env.BOT_TOKEN and env.ANTHROPIC_API_KEY are optional.
import { feed, joined, pulse, unlabelled } from './feed.js';
import { STORIES } from './stories.js';
import { SCHEMA } from './schema.js';
import { SEED } from './seed.js';
import { think, hourly, aiOn } from './ai.js';
import { VERSION } from './people.js';
import * as dir from './directory.js';
import { mailOn, queue, fromNote } from './mail.js';

const DAY = 864e5, TIERB = 1000, enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const rnd = (n = 10) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const hashPw = async (pw, salt) => hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 100000 }, await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']), 256));
class Bad extends Error { constructor(m, s = 400) { super(m); this.s = s; } }
const need = (ok, m, s) => { if (!ok) throw new Bad(m, s); };
const txt = (v, max, label, min = 1) => { v = typeof v === 'string' ? v.trim() : ''; need(v.length >= min, `${label} is missing`); need(v.length <= max, `${label} is too long`); return v; };
const opt = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const list = v => (Array.isArray(v) ? v : []).map(x => opt(x, 120)).filter(Boolean).slice(0, 5);
const KINDS = ['Update', 'Ask', 'Introduction', 'Event'];
const HELP = ['legal', 'government', 'financial', 'contacts', 'policy', 'big'], EVENTS = ['Gathering', 'Party', 'Meetup'];
const kind = k => { need(HELP.includes(k), 'Choose the kind of support'); return k; };
const usd = (v, zero) => { v = Number(v); need(Number.isFinite(v) && v < 1e6 && (zero ? v >= 0 : v > 0), 'Enter a value in US dollars'); return v; };
const tier = v => v >= TIERB ? 'B' : 'M';

let ready;
export async function init(env) {
  if (!ready) ready = (async () => { await env.DB.batch(SCHEMA.map(s => env.DB.prepare(s))); if (!await env.DB.prepare(`SELECT 1 x FROM meta WHERE k='seeded'`).first()) await seed(env); if (!await env.DB.prepare(`SELECT 1 x FROM meta WHERE k='support'`).first()) await support(env); if ((await env.DB.prepare(`UPDATE circles SET d='Dinner with no phones, no pitches and no minutes.' WHERE id='billion' AND d LIKE 'Dinner for twelve%'`).run(), await env.DB.prepare(`SELECT v FROM meta WHERE k='people'`).first())?.v !== VERSION) await dir.store(env, VERSION); if (!await env.DB.prepare(`SELECT 1 x FROM meta WHERE k='aged'`).first()) await age(env); if (!await env.DB.prepare(`SELECT 1 x FROM meta WHERE k='founders'`).first()) await founders(env); await env.DB.batch([env.DB.prepare(`INSERT OR IGNORE INTO dream SELECT id,1,created FROM users WHERE role='admin' AND NOT EXISTS (SELECT 1 FROM meta WHERE k='dream')`), env.DB.prepare(`INSERT OR IGNORE INTO meta VALUES ('dream','1')`)]); })().catch(e => { ready = null; throw e; });
  return ready;
}
async function seed(env) {
  const P = (s, ...a) => env.DB.prepare(s).bind(...a), now = Date.now(), all = [];
  for (const m of SEED.members) all.push(P(`INSERT OR IGNORE INTO users (id,name,city,company,industry,worth,via,bio,offers,asks,show_worth,ai,prompt,member_no,status,created) VALUES (?,?,?,?,?,?,?,?,?,?,1,1,?,?,'accepted',?)`, m.id, m.n, m.city, m.co, m.ind, m.val, 'Company valuation', m.bio, JSON.stringify(m.give), JSON.stringify(m.ask), m.prompt, m.no, now));
  SEED.circles.forEach((c, i) => { all.push(P(`INSERT OR IGNORE INTO circles VALUES (?,?,?,?,?,?,?,?,?,?,?)`, c.id, c.n, c.place, c.day, c.t, c.c, c.lead, c.tier || null, c.d, JSON.stringify(c.open), i)); for (const u of c.m) all.push(P(`INSERT OR IGNORE INTO access VALUES (?,?,'in',1)`, u, c.id)); });
  for (const p of SEED.posts) { const t = now - p.min * 6e4; all.push(P(`INSERT OR IGNORE INTO posts (id,by,k,c,x,t) VALUES (?,?,?,?,?,?)`, p.id, p.by, p.k, p.c, p.x, t)); for (const l of p.likes) all.push(P(`INSERT OR IGNORE INTO marks VALUES (?,?,'like')`, p.id, l)); p.com.forEach(([u, x], i) => all.push(P(`INSERT OR IGNORE INTO comments VALUES (?,?,?,?,?)`, p.id + 'c' + i, p.id, u, x, t + (i + 1) * p.min * 6e4 / 5))); }
  all.push(P(`INSERT OR REPLACE INTO meta VALUES ('seeded','1')`), P(`INSERT OR IGNORE INTO meta VALUES ('rev','1')`));
  await env.DB.batch(all);
}

// Adds offers, requests and past events. Also runs once on a club that was opened before these existed.
// The founding members' own circle. It has no AI members, no host and no fixed day until they choose one. Administrators sit in every circle.
async function founders(env) {
  await env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO circles VALUES ('founders','The Founders’ Table','Chosen by the members',NULL,NULL,'#5b1130','',NULL,'The first members of the club. They know each other, and they grow this table by bringing in people they trust.','[]',-1)`),
    env.DB.prepare(`INSERT OR IGNORE INTO access (user,circle,state,going) SELECT id,'founders','in',0 FROM users WHERE role='admin' AND status='accepted'`),
    env.DB.prepare(`INSERT OR IGNORE INTO meta VALUES ('founders','1')`)
  ]);
}
async function support(env) {
  const P = (s, ...a) => env.DB.prepare(s).bind(...a), now = Date.now(), all = [], H = 36e5;
  SEED.members.forEach((m, i) => {
    m.support.forEach((o, j) => all.push(P(`INSERT OR IGNORE INTO offers VALUES (?,?,?,?,?,?)`, `o-${m.id}-${j}`, m.id, o.k, o.x, o.v, now)));
    if (m.need) all.push(P(`INSERT OR IGNORE INTO needs VALUES (?,?,?,?,?,?,?,'club','open',?)`, 'n-' + m.id, m.id, m.need.k, m.need.title, m.need.x, m.need.v, m.need.urgent ? 1 : 0, now - (i * 7 + 2) * H), P(`UPDATE users SET prompt=?,offers=? WHERE id=? AND ai=1`, m.prompt, JSON.stringify(m.give), m.id));
  });
  const p5 = SEED.posts.find(p => p.id === 'p5'); all.push(P(`UPDATE posts SET x=?,k=? WHERE id='p5'`, p5.x, p5.k)); p5.com.forEach(([, x], i) => all.push(P(`UPDATE comments SET x=? WHERE id=?`, x, 'p5c' + i)));
  SEED.events.forEach((e, i) => all.push(P(`INSERT OR IGNORE INTO events (id,k,title,city,label,past,t) VALUES (?,'Gathering',?,?,?,1,?)`, e.id, e.title, e.city, e.label, now - i)));
  all.push(P(`INSERT OR REPLACE INTO meta VALUES ('support','1')`), P(`UPDATE meta SET v=v+1 WHERE k='rev'`));
  await env.DB.batch(all);
}

// Runs once: spreads the AI members' first posts and requests over the weeks before, each comment after its post.
// Only rows the club started with, and only by AI members. What people wrote keeps its true date.
async function age(env) {
  const P = (s, ...a) => env.DB.prepare(s).bind(...a), now = Date.now(), all = [P(`UPDATE users SET created=created-${200 * DAY}-ABS(RANDOM() % ${160 * DAY}) WHERE ai>0`)];
  const mix = L => [...L].sort(() => Math.random() - .5), when = (i, n, days) => Math.round(now - (1.2 + (i + Math.random()) * days / n) * DAY);
  mix(SEED.posts).forEach((p, i) => { let t = when(i, SEED.posts.length, 55); all.push(P(`UPDATE posts SET t=? WHERE id=? AND by IN (SELECT id FROM users WHERE ai>0)`, t, p.id)); p.com.forEach((_, j) => { t += Math.round((4 + Math.random() ** 2 * 420) * 6e4); all.push(P(`UPDATE comments SET t=? WHERE id=?`, t, p.id + 'c' + j)); }); });
  mix(SEED.members.filter(m => m.need)).forEach((m, i, L) => all.push(P(`UPDATE needs SET t=? WHERE id=? AND by=?`, when(i, L.length, 30), 'n-' + m.id, m.id)));
  await env.DB.batch([...all, P(`INSERT OR REPLACE INTO meta VALUES ('aged','1')`), P(`UPDATE meta SET v=v+1 WHERE k='rev'`)]);
}

async function inside(env) {
  await init(env);
  const db = (s, ...a) => env.DB.prepare(s).bind(...a), run = (s, ...a) => db(s, ...a).run();
  const X = { env, db, run, rnd, all: async (s, ...a) => (await db(s, ...a).all()).results, one: (s, ...a) => db(s, ...a).first(), bump: () => run(`UPDATE meta SET v=v+1 WHERE k='rev'`), note: (user, by, x, h) => run(`INSERT INTO notes (id,user,by,x,h,t) VALUES (?,?,?,?,?,?)`, rnd(), user, by, x, h, Date.now()) };
  return X;
}
// Run at the start and once an hour: one ready-made post, then posts by AI members of their own when the AI key is set. `sure` names one member who posts now.
export async function tick(env, sure) { const X = await inside(env); await feed(X); await hourly(X, sure); }
// Run every ten minutes or so: comments, likes, extra posts and stories by the AI members
export async function beat(env) { await pulse(await inside(env)); }

export async function handle(req, env, later = p => p) {
  const headers = { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
  const send = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers });
  try {
    await init(env);
    const url = new URL(req.url), path = url.pathname.replace(/^\/api\//, ''), now = Date.now();
    const db = (s, ...a) => env.DB.prepare(s).bind(...a);
    const all = async (s, ...a) => (await db(s, ...a).all()).results, one = (s, ...a) => db(s, ...a).first(), run = (s, ...a) => db(s, ...a).run();
    const bump = () => run(`UPDATE meta SET v=v+1 WHERE k='rev'`);
    const note = async (user, by, x, h) => { await run(`INSERT INTO notes (id,user,by,x,h,t) VALUES (?,?,?,?,?,?)`, rnd(), user, by, x, h, now); await fromNote(X, user, by, x, h); };
    const log = (by, what, target) => run(`INSERT INTO log VALUES (?,?,?,?)`, now, by, what, target || null);
    const X = { env, db, all, one, run, bump, note, rnd };
    const post = req.method === 'POST';
    const limit = async (k, max, ms) => { const n = await one(`SELECT COUNT(*) n FROM hits WHERE k=? AND t>?`, k, now - ms); need(n.n < max, 'Too many attempts. Please wait a few minutes and try again.', 429); await run(`INSERT INTO hits VALUES (?,?)`, k, now); if (Math.random() < .05) await run(`DELETE FROM hits WHERE t<?`, now - DAY); };
    const ip = req.headers.get('cf-connecting-ip') || env.IP || 'local';

    let b = {};
    if (post) {
      const o = req.headers.get('origin'); need(!o || new URL(o).host === url.host, 'Request refused', 403);
      need((req.headers.get('content-type') || '').startsWith('application/json'), 'Request refused', 415);
      const raw = await req.text(); need(raw.length < 700000, 'That is too large', 413);
      try { b = JSON.parse(raw || '{}'); } catch { throw new Bad('Request not understood'); } need(b && typeof b === 'object' && !Array.isArray(b), 'Request not understood');
    } else need(req.method === 'GET', 'Request refused', 405);

    const secure = url.protocol === 'https:' ? '; Secure' : '';
    const login = async id => { const t = rnd(32); await run(`INSERT INTO sessions VALUES (?,?,?)`, await sha(t), id, now + 30 * DAY); headers['set-cookie'] = `amiri=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secure}`; return t; };
    const setPw = async pw => { need(typeof pw === 'string' && pw.length >= 10, 'Use a password of at least 10 characters'); need(pw.length <= 200, 'That password is too long'); const salt = rnd(16); return [await hashPw(pw, salt), salt]; };
    const mail = v => { const e = txt(v, 120, 'Email').toLowerCase(); need(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e), 'Check the email address'); return e; };

    // ---- outside agents acting as AI members (only for accounts marked as AI)
    if (path.startsWith('bot/')) {
      need(env.BOT_TOKEN && same(await sha(req.headers.get('authorization') || ''), await sha('Bearer ' + env.BOT_TOKEN)), 'Not allowed', 401);
      return send(await bot(X, path.slice(4), b, now, url));
    }

    // ---- public
    // A member's invite link. It names the member and the circle, nothing else. Off unless INVITES=on
    const link = async code => env.INVITES === 'on' && await one(`SELECT l.user,l.circle,u.name,c.n,c.tier FROM links l JOIN users u ON u.id=l.user AND u.status='accepted' AND u.ai=0 JOIN access a ON a.user=l.user AND a.circle=l.circle AND a.state='in' JOIN circles c ON c.id=l.circle WHERE l.code=?`, String(code || '')) || null;
    if (path === 'invite') { await limit('inv:' + ip, 40, 9e5); const l = await link(url.searchParams.get('code')); need(l, 'This invitation is no longer open. You can still apply.', 404); return send({ by: l.name, circle: l.n }); }
    if (path === 'auth/register' && post) {
      await limit('reg:' + ip, 8, 36e5);
      const email = mail(b.email), name = txt(b.name, 60, 'Name'), worth = Number(b.worth);
      need(Number.isFinite(worth) && worth >= 1 && worth < 1e7, 'Membership starts at $1 million'); need(b.terms === true, 'Please accept the club rules');
      const f = [name, txt(b.city, 60, 'City'), txt(b.company, 80, 'Company'), txt(b.industry, 60, 'Industry'), worth, b.via === 'Net worth' ? 'Net worth' : 'Company valuation', opt(b.proof, 60), opt(b.sponsor, 60), txt(b.why, 600, 'Your reason for joining')];
      const o = b.offer || {}, of = [kind(o.k), txt(o.x, 200, 'What you offer'), usd(o.v)];
      const [pw, salt] = await setPw(b.password); need(!await one(`SELECT 1 x FROM users WHERE email=?`, email), 'That email already has an application. Sign in instead.');
      const id = 'u' + rnd(8);
      await run(`INSERT INTO users (id,email,pw,salt,name,city,company,industry,worth,via,proof,sponsor,why,created) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, email, pw, salt, ...f, now); await run(`INSERT INTO offers VALUES (?,?,?,?,?,?)`, rnd(), id, ...of, now);
      for (const a of await all(`SELECT id FROM users WHERE role='admin'`)) await note(a.id, id, 'applied for membership', '#admin');
      const l = await link(b.invite); if (l) { // the circle is kept ready, and opens only when the office approves
        await run(`INSERT INTO brought VALUES (?,?,?,?)`, id, l.user, l.circle, now); await run(`UPDATE users SET sponsor=? WHERE id=?`, l.name, id);
        if (!l.tier || tier(worth) === l.tier) await run(`INSERT INTO access VALUES (?,?,'set',0)`, id, l.circle);
      }
      await queue(X, id, 'received'); await login(id); await bump(); return send({ ok: 1 });
    }
    if (path === 'auth/login' && post) {
      const email = mail(b.email); await limit('in:' + ip, 30, 9e5); await limit('in:' + email, 8, 9e5);
      const u = await one(`SELECT id,pw,salt,status FROM users WHERE email=? AND ai=0`, email), h = await hashPw(String(b.password || '').slice(0, 200), u?.salt || 'none');
      need(u?.pw && same(h, u.pw), 'That email and password do not match', 401); need(u.status !== 'suspended', 'This membership is paused. Please contact the club.', 403);
      await run(`DELETE FROM hits WHERE k=?`, 'in:' + email); await login(u.id); return send({ ok: 1 });
    }
    if (path === 'auth/setup' && post) {
      await limit('setup:' + ip, 8, 9e5); need(!await one(`SELECT 1 x FROM users WHERE role='admin'`), 'The club already has an administrator', 403);
      need(env.SETUP_CODE && same(await sha(String(b.code || '')), await sha(env.SETUP_CODE)), 'That setup code is not right', 403);
      const [pw, salt] = await setPw(b.password), e = mail(b.email), had = await one(`SELECT id FROM users WHERE email=? AND ai=0`, e), id = had?.id || 'u' + rnd(8);
      if (had) { await run(`UPDATE users SET pw=?,salt=?,role='admin',status='accepted',name=?,member_no='No. 0001' WHERE id=?`, pw, salt, txt(b.name, 60, 'Name'), id); await run(`DELETE FROM sessions WHERE user=?`, id); } // someone who already applied with this email
      else await run(`INSERT INTO users (id,email,pw,salt,role,status,name,city,company,industry,worth,via,member_no,created) VALUES (?,?,?,?,'admin','accepted',?,?,?,?,1000,'Company valuation','No. 0001',?)`, id, e, pw, salt, txt(b.name, 60, 'Name'), 'New York', 'Club Amiri', 'Club office', now);
      await env.DB.batch((await all(`SELECT id FROM circles`)).map(c => db(`INSERT OR IGNORE INTO access VALUES (?,?,'in',0)`, id, c.id)));
      await login(id); await bump(); return send({ ok: 1 });
    }
    // The answer is the same whether or not the address has an account
    if (path === 'auth/forgot' && post) {
      const email = mail(b.email); need(mailOn(env), 'Ask the club office for a new link'); await limit('forgot:' + ip, 6, 36e5); await limit('forgot:' + email, 3, 36e5);
      const u = await one(`SELECT id FROM users WHERE email=? AND ai=0 AND status<>'suspended'`, email); if (u) { const t = rnd(24); await run(`INSERT INTO resets VALUES (?,?,?)`, await sha(t), u.id, now + 36e5); await queue(X, u.id, 'password', '#reset-' + t); }
      return send({ ok: 1 });
    }
    if (path === 'auth/reset' && post) {
      await limit('reset:' + ip, 10, 9e5); const r = await one(`SELECT * FROM resets WHERE token=? AND expires>?`, await sha(String(b.token || '')), now); need(r, 'This link has expired. Ask the club for a new one.');
      const [pw, salt] = await setPw(b.password); await env.DB.batch([db(`UPDATE users SET pw=?,salt=? WHERE id=?`, pw, salt, r.user), db(`DELETE FROM resets WHERE user=?`, r.user), db(`DELETE FROM sessions WHERE user=?`, r.user)]);
      return send({ ok: 1 });
    }

    // ---- signed in
    const tok = /(?:^|;\s*)amiri=([a-f0-9]{64})/.exec(req.headers.get('cookie') || '')?.[1];
    const me = tok && await one(`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user WHERE s.token=? AND s.expires>?`, await sha(tok), now);
    if (path === 'state' && !me) return send({ guest: 1, mail: mailOn(env), setup: !await one(`SELECT 1 x FROM users WHERE role='admin'`) });
    need(me, 'Please sign in', 401);
    if (path === 'auth/logout' && post) { await run(`DELETE FROM sessions WHERE token=?`, await sha(tok)); headers['set-cookie'] = `amiri=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`; return send({ ok: 1 }); }
    need(me.status !== 'suspended', 'This membership is paused. Please contact the club.', 403);

    // ---- Labels: a member can switch off the marks that say which members, posts and deals are AI and fictional.
    // Only then are the labels left out, and only for that person (`dream`). Everyone else is always sent every label.
    // The office can look at the club as an ordinary member, through one demo account, and come back without signing in again
    if (path === 'demo/leave' && post) {
      const w = await one(`SELECT admin FROM views WHERE token=? AND t>?`, await sha(tok), now - DAY / 2), a = w && await one(`SELECT id FROM users WHERE id=? AND role='admin' AND status='accepted'`, w.admin); need(a, 'Please sign in to the office again', 401);
      await env.DB.batch([db(`DELETE FROM sessions WHERE token=?`, await sha(tok)), db(`DELETE FROM views WHERE token=?`, await sha(tok))]); await login(a.id); return send({ ok: 1 });
    }
    if (path === 'admin/demo' && post) {
      need(me.role === 'admin' && me.status === 'accepted', 'Not allowed', 403); await demo(X, now); await run(`DELETE FROM sessions WHERE token=?`, await sha(tok)); const t = await login('demo');
      await env.DB.batch([db(`DELETE FROM views WHERE t<?`, now - DAY), db(`INSERT INTO views VALUES (?,?,?)`, await sha(t), me.id, now)]); await log(me.id, 'opened the demo member', 'demo'); await bump(); return send({ ok: 1 });
    }
    if (path === 'state') {
      me.viewing = me.id === 'demo' && !!await one(`SELECT 1 x FROM views WHERE token=? AND t>?`, await sha(tok), now - DAY / 2);
      const rev = (await one(`SELECT v FROM meta WHERE k='rev'`)).v; if (url.searchParams.get('rev') === String(rev)) return send({ same: 1 });
      const dream = me.status === 'accepted' ? await one(`SELECT plain FROM dream WHERE user=?`, me.id) : null;
      const out = await state(X, me); return send({ rev, ...(dream?.plain ? unlabelled(out) : out), sure: !!dream });
    }
    if (path === 'interview/choose' && post) {
      const i = await one(`SELECT * FROM interviews WHERE user=?`, me.id); need(me.status === 'interview' && i && JSON.parse(i.slots).includes(b.slot), 'That time is no longer offered');
      await run(`UPDATE interviews SET chosen=? WHERE user=?`, b.slot, me.id); for (const a of await all(`SELECT id FROM users WHERE role='admin'`)) await note(a.id, me.id, 'chose an interview time', '#admin'); await queue(X, me.id, 'confirmed', '', { key: 'confirmed' + b.slot }); await bump(); return send({ ok: 1 });
    }

    // ---- everything below is closed until the club accepts the person
    need(me.status === 'accepted', 'The club opens after you are accepted', 403);
    if (path === 'dream' && post) { need(b.sure === true || b.plain === false, 'Please confirm first'); await run(`INSERT INTO dream VALUES (?,?,?) ON CONFLICT (user) DO UPDATE SET plain=excluded.plain`, me.id, b.plain === false ? 0 : 1, now); await bump(); return send({ ok: 1 }); }
    const dreamer = await one(`SELECT plain FROM dream WHERE user=?`, me.id);
    if (path.startsWith('story/')) { const f = STORIES.some(s => s.id === path.slice(6)) && await env.STORY?.(path.slice(6), !!dreamer?.plain); need(f, 'Not found', 404); return new Response(f, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } }); }
    if (path.startsWith('photo/')) {
      const p = await one(`SELECT * FROM photos WHERE id=?`, path.slice(6)); need(p, 'Not found', 404);
      const po = await one(`SELECT c,by FROM posts WHERE photo=?`, p.id); need(!po || await canSee(X, me, po.c), 'Not found', 404);
      return new Response(Uint8Array.from(atob(p.data), c => c.charCodeAt(0)), { headers: { 'content-type': p.type, 'cache-control': 'private, max-age=604800', 'x-content-type-options': 'nosniff' } });
    }
    if (path === 'people') { const t = url.searchParams.get('tier'); return send(dir.search((url.searchParams.get('q') || '').slice(0, 80), ['B', 'M'].includes(t) ? t : '', url.searchParams.get('from'))); }
    if (path === 'seated') return send(dir.seated(String(url.searchParams.get('id')), url.searchParams.get('from')));
    if (path === 'person') return send(dir.pack([String(url.searchParams.get('id'))]));
    need(post, 'Not found', 404);
    if (path.startsWith('admin/')) { need(me.role === 'admin', 'Not allowed', 403); const r = await admin(X, path.slice(6), b, me, now, log, sha); await bump(); return send(r || { ok: 1 }); }
    await limit('w:' + me.id, 120, 6e4);
    const r = await act(X, path, b, me, now, later); await bump(); return send(r || { ok: 1 });
  } catch (e) {
    if (!(e instanceof Bad)) console.error(e);
    return send({ error: e instanceof Bad ? e.message : 'Something went wrong. Please try again.' }, e instanceof Bad ? e.s : 500);
  }
}

// Give score: 10 for each problem a member helped solve or business they passed that closed, 5 for each introduction both sides accepted.
// Two requests are free. After that every 5 points opens one more. AI members never count on either side.
const NOAI = `(SELECT id FROM users WHERE ai>0 OR id='demo')`, FREE = 2;
async function scores(X) {
  const o = {}, add = (rows, p) => { for (const r of rows) o[r.u] = (o[r.u] || 0) + p; };
  add(await X.all(`SELECT h.by u FROM helps h JOIN needs n ON n.id=h.need WHERE h.st='done' AND h.by NOT IN ${NOAI} AND n.by NOT IN ${NOAI}`), 10);
  add(await X.all(`SELECT f u FROM referrals WHERE st=3 AND f NOT IN ${NOAI} AND t NOT IN ${NOAI}`), 10);
  add(await X.all(`SELECT by u FROM intros WHERE oka=1 AND okb=1 AND by<>a AND by<>b`), 5);
  return o;
}
const left = async (X, id, sc) => FREE + Math.floor((sc[id] || 0) / 5) - (await X.one(`SELECT COUNT(*) n FROM needs WHERE by=? AND vis<>'office'`, id)).n;
// Members whose offers or work fit a problem, best first
const words = s => new Set(String(s).toLowerCase().match(/[a-z]{5,}/g) || []);
const STOP = new Set('about after again being could every first from have help member members need needs other people please should someone their there these thing things those through under until where which while would years company business support problem'.split(' '));
const keywords = n => [...words(n.title + ' ' + n.x)].filter(x => !STOP.has(x));
function match(n, members, offers) {
  const w = keywords(n);
  return members.filter(m => !m.ai && !m.office && !m.demo && m.id !== n.by).map(m => { const mine = offers.filter(o => o.by === m.id), same = mine.find(o => o.k === n.k), t = words([m.ind, m.co, m.bio, ...mine.map(o => o.x)].join(' ')), hit = w.filter(x => t.has(x)); return { id: m.id, s: (same ? 3 : 0) + hit.length, why: same ? same.x : hit.length ? 'Works with ' + hit.slice(0, 3).join(', ') : '' }; }).filter(x => x.s).sort((a, b) => b.s - a.s).slice(0, 5).map(({ id, why }) => ({ id, why }));
}
const canSee = async (X, me, c) => c === 'feed' || !!await X.one(`SELECT 1 x FROM access WHERE user=? AND circle=? AND state='in'`, me.id, c);
const dm = (a, b) => 'dm:' + [a, b].sort().join(':');
const okRoom = async (X, me, room) => { if (room.startsWith('c:')) return canSee(X, me, room.slice(2)).then(x => x && room !== 'c:feed'); const [, a, b] = room.split(':'); const o = a === me.id ? b : b === me.id ? a : null; return !!o && o !== me.id && room === dm(me.id, o) && !!await X.one(`SELECT 1 x FROM users WHERE id=? AND status='accepted'`, o); };

async function state(X, me) {
  const { all, one } = X, own = { id: me.id, n: me.name, email: me.email, city: me.city, co: me.company, ind: me.industry, val: me.worth, via: me.via, tier: tier(me.worth), status: me.status, admin: me.role === 'admin', viewing: !!me.viewing, no: me.member_no, bio: me.bio, give: JSON.parse(me.offers), ask: JSON.parse(me.asks), showWorth: !!me.show_worth, photo: me.photo, mail: mailOn(X.env), mailOff: !!await one(`SELECT 1 x FROM mailoff WHERE user=?`, me.id), note: me.decision_note, offers: await all(`SELECT id,k,x,v FROM offers WHERE by=? ORDER BY v DESC`, me.id), created: me.created };
  if (me.status !== 'accepted') { const i = await one(`SELECT slots,chosen,place FROM interviews WHERE user=?`, me.id); return { me: own, interview: i && { slots: JSON.parse(i.slots), chosen: i.chosen, place: i.place } }; }
  const members = (await all(`SELECT * FROM users WHERE status='accepted' AND ai<2 ORDER BY worth DESC`)).map(u => ({ id: u.id, n: u.name, city: u.city, co: u.company, ind: u.industry, tier: tier(u.worth), val: u.show_worth || u.id === me.id ? u.worth : null, via: u.via, bio: u.bio, give: JSON.parse(u.offers), ask: JSON.parse(u.asks), photo: u.photo, ai: !!u.ai, office: u.role === 'admin', ...(u.id === 'demo' ? { demo: 1 } : {}) }));
  const acc = await all(`SELECT * FROM access`), mine = acc.filter(a => a.user === me.id), inC = mine.filter(a => a.state === 'in').map(a => a.circle), here = new Set(members.map(m => m.id)), live = { has: id => here.has(id) || dir.inDir(id) };
  const bots = new Set(members.filter(m => m.ai).map(m => m.id)), isAi1 = id => bots.has(id) ? 1 : 0;
  const people = new Set(members.filter(m => !m.ai && !m.office && !m.demo).map(m => m.id)); // the circle ranking counts approved real members only
  // Administrators can open every circle, but The Founders' Table is their own. The demo account is nobody's neighbour.
  const office = new Set(members.filter(m => m.office).map(m => m.id)), sits = a => a.state === 'in' && here.has(a.user) && a.user !== 'demo' && (!office.has(a.user) || a.circle === 'founders');
  const home = own.admin ? 'founders' : me.id === 'demo' ? 'introductions' : inC[0] || null, near = new Set([...acc.filter(a => a.circle === home && sits(a)).map(a => a.user), ...dir.table(home)]);
  const circles = (await all(`SELECT * FROM circles ORDER BY pos`)).map(c => ({ ...c, open: JSON.parse(c.open), m: acc.filter(a => a.circle === c.id && sits(a)).map(a => a.user).sort((a, b) => isAi1(a) - isAi1(b)), wide: dir.table(c.id).length, faces: dir.table(c.id).slice(0, 6), joined: acc.filter(a => a.circle === c.id && sits(a) && people.has(a.user)).length, mine: mine.find(a => a.circle === c.id)?.state || null, going: !!mine.find(a => a.circle === c.id)?.going }));
  const see = ['feed', ...inC], qs = see.map(() => '?').join(',');
  // The hourly posts have a limit of their own, so they never push out what members write
  const pick = a => `SELECT id FROM (SELECT id FROM posts WHERE c IN (${qs}) AND id ${a ? '' : 'NOT '}LIKE 'auto-%' ORDER BY t DESC LIMIT ${a ? 48 : 80})`, fresh = Date.now() - 14 * 864e5,
    // What people in someone's own circle wrote lately always comes along, however much was posted since
    sub = `(${pick(0)} UNION ALL ${pick(1)} UNION ALL SELECT id FROM (SELECT id FROM posts WHERE c IN (${qs}) AND t>${fresh} AND by IN (SELECT value FROM json_each(?)) ORDER BY t DESC LIMIT 20))`, see2 = [...see, ...see, ...see, JSON.stringify([...near])];
  const posts = await all(`SELECT * FROM posts WHERE id IN ${sub} ORDER BY t DESC`, ...see2);
  const coms = await all(`SELECT * FROM comments WHERE post IN ${sub} ORDER BY t`, ...see2), marks = await all(`SELECT * FROM marks WHERE post IN ${sub}`, ...see2);
  const rooms = inC.map(c => 'c:' + c), dms = (await all(`SELECT DISTINCT room FROM messages WHERE room LIKE ? OR room LIKE ?`, `dm:${me.id}:%`, `dm:%:${me.id}`)).map(r => r.room), reads = Object.fromEntries((await all(`SELECT * FROM reads WHERE user=?`, me.id)).map(r => [r.room, r.t])), chats = [];
  for (const r of [...dms, ...rooms]) { const ms = (await all(`SELECT by,x,t FROM messages WHERE room=? ORDER BY t DESC LIMIT 60`, r)).reverse(); chats.push({ room: r, c: r.startsWith('c:') ? r.slice(2) : null, w: r.startsWith('c:') ? null : r.split(':').slice(1).find(x => x !== me.id), ms, un: ms.filter(m => m.by !== me.id && m.t > (reads[r] || 0)).length }); }
  chats.sort((a, b) => (b.ms.at(-1)?.t || 0) - (a.ms.at(-1)?.t || 0));
  const out = { me: own, live: aiOn(X.env), members, circles, chats: chats.filter(c => c.c || live.has(c.w)), home, posts: posts.map(p => ({ ...p, ...(p.t > fresh && (near.has(p.by) || p.c === home) ? { near: 1 } : {}), likes: marks.filter(m => m.post === p.id && m.k === 'like').map(m => m.user), saved: marks.some(m => m.post === p.id && m.k === 'save' && m.user === me.id), com: coms.filter(c => c.post === p.id) })),
    refs: await all(`SELECT * FROM referrals WHERE f=? OR t=? ORDER BY at DESC`, me.id, me.id), club: await one(`SELECT COALESCE(SUM(CASE WHEN st=3 THEN v END),0) closed, COALESCE(SUM(CASE WHEN st<3 THEN v END),0) open FROM referrals WHERE f NOT IN ${NOAI} AND t NOT IN ${NOAI}`), given: Object.fromEntries((await all(`SELECT f, COUNT(*) n FROM referrals GROUP BY f`)).map(r => [r.f, r.n])),
    meets: await all(`SELECT * FROM meets WHERE a=? OR b=? ORDER BY at`, me.id, me.id), notes: await all(`SELECT * FROM notes WHERE user=? ORDER BY t DESC LIMIT 40`, me.id) };
  out.invites = X.env.INVITES === 'on' && me.id !== 'demo';
  if (out.invites) { const br = await all(`SELECT b.user,b.circle,u.status FROM brought b JOIN users u ON u.id=b.user WHERE b.by=?`, me.id); out.grow = { links: Object.fromEntries((await all(`SELECT code,circle FROM links WHERE user=?`, me.id)).map(l => [l.circle, l.code])), joined: br.filter(b => b.status === 'accepted').map(b => ({ id: b.user, c: b.circle })), waiting: br.filter(b => ['applied', 'interview'].includes(b.status)).map(b => b.circle) }; }
  const admin = me.role === 'admin', needs = (await all(`SELECT * FROM needs WHERE vis<>'office' OR by=? OR ? OR id IN (SELECT need FROM invites WHERE user=?) ORDER BY st, urgent DESC, t DESC LIMIT 100`, me.id, admin ? 1 : 0, me.id)).filter(n => live.has(n.by)), helps = (await all(`SELECT * FROM helps ORDER BY t`)).filter(h => live.has(h.by));
  // What someone wrote when offering help is only for the person asking, the helper and the office
  // An anonymous asker is known only to the office and to helpers they accepted
  out.offers = (await all(`SELECT * FROM offers ORDER BY v DESC`)).filter(o => live.has(o.by));
  const inv = await all(`SELECT * FROM invites`), known = n => n.vis !== 'anon' || n.by === me.id || admin || helps.some(h => h.need === n.id && h.by === me.id && h.st !== 'offered'), lead = n => n.st === 'open' && (n.by === me.id || admin) && !(n.vis === 'office' && !admin);
  out.needs = needs.map(n => ({ ...n, by: known(n) ? n.by : null, invited: inv.some(i => i.need === n.id && i.user === me.id), ...(lead(n) ? { match: match(n, members, out.offers), ideas: members.find(m => m.id === n.by)?.ai ? [] : dir.ideas(n.k, keywords(n)), asked: inv.filter(i => i.need === n.id).map(i => i.user) } : {}), helps: helps.filter(h => h.need === n.id).map(h => n.by === me.id || h.by === me.id || admin ? h : { id: h.id, by: h.by, st: h.st, t: h.t }) }));
  const going = await all(`SELECT * FROM rsvps`), today = new Date().toISOString().slice(0, 16);
  out.events = (await all(`SELECT * FROM events`)).map(e => ({ ...e, past: !!e.past || !!(e.starts && e.starts < today), going: going.filter(r => r.event === e.id && live.has(r.user)).map(r => r.user) })).sort((a, b) => a.past - b.past || (a.past ? b.t - a.t : (a.starts || '9').localeCompare(b.starts || '9')));
  out.moments = await all(`SELECT * FROM moments ORDER BY t DESC`);
  const ais = new Set(members.filter(m => m.ai).map(m => m.id)), isAi = id => id === 'demo' || ais.has(id) || dir.inDir(id), real = (a, b) => !isAi(a) && !isAi(b); // AI members never count in help totals
  const sum = (o, u, v) => { o[u] = (o[u] || 0) + v; }, gave = {}, got = {}, owner = Object.fromEntries((await all(`SELECT id,by FROM needs`)).map(n => [n.id, n.by]));
  for (const h of helps) if (h.st === 'done' && real(h.by, owner[h.need])) { sum(gave, h.by, h.v); sum(got, owner[h.need], h.v); }
  for (const f of await all(`SELECT f,t,v FROM referrals WHERE st=3`)) if (real(f.f, f.t)) { sum(gave, f.f, f.v); sum(got, f.t, f.v); }
  out.score = await scores(X); out.left = admin ? 99 : Math.max(0, await left(X, me.id, out.score));
  const ct = Object.fromEntries((await all(`SELECT * FROM contacts`)).map(c => [c.user, { phone: c.phone, email: c.email }]));
  out.contact = ct[me.id] || null;
  out.intros = (await all(`SELECT * FROM intros WHERE a=? OR b=? OR by=? ORDER BY t DESC`, me.id, me.id, me.id)).filter(i => live.has(i.a) && live.has(i.b)).map(i => { const both = !!(i.oka && i.okb), mine = i.a === me.id ? 'a' : i.b === me.id ? 'b' : null; return { id: i.id, by: i.by, a: i.a, b: i.b, note: i.note, t: i.t, both, me: mine && !!i['ok' + mine], contact: both && mine ? ct[mine === 'a' ? i.b : i.a] || null : null }; });
  out.gave = gave; out.got = got[me.id] || 0; out.solved = (await one(`SELECT COUNT(*) n FROM needs WHERE st='solved' AND by NOT IN ${NOAI}`)).n;
  // The directory is searched on its own. Only those this person already deals with, or sees as an idea, come along here.
  const met = dir.pack([...new Set([...circles.flatMap(c => c.faces), ...out.chats.map(c => c.w), ...out.chats.flatMap(c => c.ms.map(m => m.by)), ...out.refs.flatMap(r => [r.f, r.t]), ...out.meets.flatMap(m => [m.a, m.b]), ...out.notes.map(n => n.by), ...posts.map(p => p.by), ...posts.flatMap(p => p.photo?.startsWith("members:") ? p.photo.slice(8).split(",") : []), ...coms.map(c => c.by), ...helps.map(h => h.by), ...out.needs.flatMap(n => (n.ideas || []).map(i => i.id))])]);
  out.members = [...members, ...met.members]; out.offers = [...out.offers, ...met.offers]; out.wide = dir.SIZE > 0;
  if (admin) {
    const iv = Object.fromEntries((await all(`SELECT * FROM interviews`)).map(i => [i.user, { ...i, slots: JSON.parse(i.slots) }]));
    const offs = await all(`SELECT * FROM offers`);
    const from = Object.fromEntries((await all(`SELECT user,by FROM brought`)).map(b => [b.user, b.by]));
    out.admin = { people: (await all(`SELECT id,email,name,city,company,industry,worth,via,proof,sponsor,why,status,role,member_no,created FROM users WHERE ai=0 ORDER BY created DESC`)).map(u => ({ ...u, by: from[u.id] || null, iv: iv[u.id] || null, offers: offs.filter(o => o.by === u.id), access: Object.fromEntries(acc.filter(a => a.user === u.id).map(a => [a.circle, a.state])) })), asks: acc.filter(a => a.state === 'asked') };
  }
  return out;
}

async function act(X, path, b, me, now, later) {
  const { one, run, note, rnd, env } = X, member = async id => { const u = await one(`SELECT * FROM users WHERE id=? AND status='accepted'`, String(id || '')); need(u && u.id !== me.id, 'Choose another member'); return u; };
  const seePost = async () => { const p = await one(`SELECT * FROM posts WHERE id=?`, String(b.id || '')); need(p && await canSee(X, me, p.c), 'That post is gone', 404); return p; };
  const seeNeed = async () => { const n = await one(`SELECT * FROM needs WHERE id=?`, String(b.id || '')); need(n && (n.vis !== 'office' || n.by === me.id || me.role === 'admin' || await one(`SELECT 1 x FROM invites WHERE need=? AND user=?`, n.id, me.id)), 'That request is gone', 404); return n; };
  const pic = async (d, max) => { const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(d); need(m && m[2].length < max, 'That picture could not be used'); const id = rnd(12); await run(`INSERT INTO photos VALUES (?,?,?,?)`, id, me.id, m[1], m[2]); return id; };
  switch (path) {
    case 'post': { const x = txt(b.x, 1200, 'Your post'), k = KINDS.includes(b.k) ? b.k : 'Update', c = String(b.c || 'feed'); need(await canSee(X, me, c), 'Join that circle first', 403); const id = 'p' + rnd(); await run(`INSERT INTO posts VALUES (?,?,?,?,?,?,?)`, id, me.id, k, c, x, b.photo ? await pic(b.photo, 600000) : null, now); later(think(X, { kind: 'post', id })); return { id }; }
    case 'post/delete': { const p = await seePost(); need(p.by === me.id || me.role === 'admin', 'Not allowed', 403); await env.DB.batch(['DELETE FROM posts WHERE id=?', 'DELETE FROM comments WHERE post=?', 'DELETE FROM marks WHERE post=?'].map(s => X.db(s, p.id))); if (p.photo) await run(`DELETE FROM photos WHERE id=?`, p.photo); return; }
    case 'mark': { const p = await seePost(), k = b.k === 'save' ? 'save' : 'like'; if (b.on) { const r = await run(`INSERT OR IGNORE INTO marks VALUES (?,?,?)`, p.id, me.id, k); if (k === 'like' && r.meta.changes && p.by !== me.id) await note(p.by, me.id, 'liked your post', '#post-' + p.id); } else await run(`DELETE FROM marks WHERE post=? AND user=? AND k=?`, p.id, me.id, k); return; }
    case 'comment': { const p = await seePost(); await run(`INSERT INTO comments VALUES (?,?,?,?,?)`, rnd(), p.id, me.id, txt(b.x, 600, 'Your comment'), now); if (p.by !== me.id) await note(p.by, me.id, 'commented on your post', '#post-' + p.id); later(think(X, { kind: 'comment', id: p.id })); return; }
    case 'circle/ask': { const c = await one(`SELECT * FROM circles WHERE id=?`, String(b.id || '')); need(c, 'Not found', 404); need(!c.tier || tier(me.worth) === c.tier, 'This circle is for the billionaire tier', 403); await run(`INSERT OR IGNORE INTO access VALUES (?,?,'asked',0)`, me.id, c.id); for (const a of await X.all(`SELECT id FROM users WHERE role='admin'`)) await note(a.id, me.id, `asked to join ${c.n}`, '#admin'); return; }
    case 'invite/link': {
      need(env.INVITES === 'on' && me.id !== 'demo', 'Invitations are not open yet', 403); const c = String(b.circle || ''); need(c !== 'feed' && await canSee(X, me, c), 'Join that circle first', 403);
      await run(`INSERT OR IGNORE INTO links VALUES (?,?,?,?)`, rnd(9), me.id, c, now); return { code: (await one(`SELECT code FROM links WHERE user=? AND circle=?`, me.id, c)).code };
    }
    case 'circle/leave': need(me.role === 'admin' || me.id === 'demo', 'Each member has one circle. The club office can move you.', 403); await run(`DELETE FROM access WHERE user=? AND circle=?`, me.id, String(b.id || '')); return;
    case 'circle/seat': need(await canSee(X, me, String(b.id)), 'Join that circle first', 403); await run(`UPDATE access SET going=? WHERE user=? AND circle=?`, b.on ? 1 : 0, me.id, String(b.id)); return;
    case 'message': { const room = b.to ? dm(me.id, (await member(b.to)).id) : String(b.room || ''); need(await okRoom(X, me, room), 'You cannot write there', 403); await run(`INSERT INTO messages VALUES (?,?,?,?,?)`, rnd(), room, me.id, txt(b.x, 2000, 'Your message'), now); await run(`INSERT OR REPLACE INTO reads VALUES (?,?,?)`, me.id, room, now); if (b.to || room.startsWith('dm:')) { const o = room.split(':').slice(1).find(x => x !== me.id); await queue(X, o, 'message', '#talk-' + me.id, { key: 'message:' + room, wait: 6e5 }); } later(think(X, { kind: 'chat', room, from: me.id })); return { room }; }
    case 'read': need(await okRoom(X, me, String(b.room || '')), 'Not found', 404); await run(`INSERT OR REPLACE INTO reads VALUES (?,?,?)`, me.id, b.room, now); return;
    case 'seen': await run(`UPDATE notes SET seen=1 WHERE user=?`, me.id); return;
    case 'offer': { const n = await one(`SELECT COUNT(*) n FROM offers WHERE by=?`, me.id); need(n.n < 8, 'Eight offers is the most. Remove one first.'); await run(`INSERT INTO offers VALUES (?,?,?,?,?,?)`, rnd(), me.id, kind(b.k), txt(b.x, 200, 'What you offer'), usd(b.v), now); return; }
    case 'offer/delete': { const n = await one(`SELECT COUNT(*) n FROM offers WHERE by=?`, me.id); need(n.n > 1, 'Every member keeps at least one offer. Add another before removing this one.'); await run(`DELETE FROM offers WHERE id=? AND by=?`, String(b.id || ''), me.id); return; }
    case 'need': { need(me.role === 'admin' || await one(`SELECT 1 x FROM offers WHERE by=?`, me.id), 'Add what you can offer first. Every member gives as well as asks.', 403); const id = 'n' + rnd(), vis = ['office', 'anon'].includes(b.vis) ? b.vis : 'club';
      if (vis !== 'office' && me.role !== 'admin') need(await left(X, me.id, await scores(X)) > 0, 'Help another member first. Each problem you help solve opens two more requests. For a private matter you can always ask the club office.', 403);
      await run(`INSERT INTO needs VALUES (?,?,?,?,?,?,?,?,'open',?)`, id, me.id, kind(b.k), txt(b.title, 90, 'A title'), txt(b.x, 1500, 'What you are facing'), usd(b.v || 0, 1), b.urgent ? 1 : 0, vis, now);
      const to = vis === 'office' ? await X.all(`SELECT id FROM users WHERE role='admin' AND id<>?`, me.id) : await X.all(`SELECT DISTINCT u.id FROM users u LEFT JOIN offers o ON o.by=u.id WHERE u.status='accepted' AND u.ai=0 AND u.id<>? AND (u.role='admin' OR o.k=? OR ?)`, me.id, b.k, b.urgent ? 1 : 0);
      for (const u of to) await note(u.id, vis === 'anon' ? null : me.id, b.urgent ? 'needs help urgently' : 'asked for support you may be able to give', '#need-' + id); if (vis !== 'office') later(think(X, { kind: 'need', id })); return { id }; }
    case 'need/help': { const n = await seeNeed(); need(n.by !== me.id, 'This is your own request'); need(n.st === 'open', 'This one is already solved'); const x = txt(b.x, 800, 'How you can help'), v = usd(b.v || 0, 1); await run(`INSERT INTO helps VALUES (?,?,?,?,?,'offered',?) ON CONFLICT (need,by) DO UPDATE SET x=excluded.x, v=excluded.v`, rnd(), n.id, me.id, x, v, now); await note(n.by, me.id, 'offered to help you', '#need-' + n.id); later(think(X, { kind: 'help', id: n.id, from: me.id })); return; }
    case 'need/accept': { const h = await one(`SELECT h.* FROM helps h JOIN needs n ON n.id=h.need WHERE h.id=? AND n.by=? AND n.st='open'`, String(b.id || ''), me.id); need(h, 'Not found', 404); await run(`UPDATE helps SET st='accepted' WHERE id=?`, h.id); await note(h.by, me.id, 'accepted your help', '#need-' + h.need); return; }
    case 'need/invite': { const n = await seeNeed(), u = await member(b.to); need(me.role === 'admin' || (n.by === me.id && n.vis !== 'office'), 'Not allowed', 403); need(n.st === 'open' && u.id !== n.by && !u.ai, 'Choose another member'); const r = await run(`INSERT OR IGNORE INTO invites VALUES (?,?)`, n.id, u.id); if (r.meta.changes) await note(u.id, n.vis === 'club' ? me.id : null, 'thinks you can help with a problem', '#need-' + n.id); return; }
    case 'contact': { const phone = opt(b.phone, 30), email = opt(b.email, 120); need(phone || email, 'Add a phone number or an email'); need(!phone || /^[+()\d\s.-]{6,30}$/.test(phone), 'Check the phone number'); need(!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Check the email address'); await run(`INSERT INTO contacts VALUES (?,?,?) ON CONFLICT (user) DO UPDATE SET phone=excluded.phone, email=excluded.email`, me.id, phone, email); return; }
    case 'intro': {
      const u = await member(b.a), w = b.b ? await member(b.b) : null; need(!u.ai && !w?.ai, 'AI members have no contact details to share'); need(!w || w.id !== u.id, 'Choose two different members');
      const [p, q] = w ? [u.id, w.id] : [me.id, u.id]; need(w || await one(`SELECT 1 x FROM contacts WHERE user=?`, me.id), 'Add your own contact details first');
      need(!await one(`SELECT 1 x FROM intros WHERE (a=? AND b=?) OR (a=? AND b=?)`, p, q, q, p), 'An introduction between these two is already open');
      await run(`INSERT INTO intros VALUES (?,?,?,?,?,?,0,?)`, rnd(), me.id, p, q, opt(b.note, 300), w ? 0 : 1, now); if (w) await note(p, me.id, `would like to introduce you to ${w.name}`, '#connections'); await note(q, me.id, w ? `would like to introduce you to ${u.name}` : 'asks to exchange contact details', '#connections'); return; }
    case 'intro/answer': { const i = await one(`SELECT * FROM intros WHERE id=? AND (a=? OR b=? OR by=?)`, String(b.id || ''), me.id, me.id, me.id); need(i, 'Not found', 404); const s = i.a === me.id ? 'a' : i.b === me.id ? 'b' : null;
      if (!b.yes) { await run(`DELETE FROM intros WHERE id=?`, i.id); return; } need(s, 'Not allowed', 403); need(await one(`SELECT 1 x FROM contacts WHERE user=?`, me.id), 'Add your own contact details first');
      await run(`UPDATE intros SET ok${s}=1 WHERE id=?`, i.id); if (i[s === 'a' ? 'okb' : 'oka']) for (const [to, from] of [[i.a, i.b], [i.b, i.a]]) await note(to, from, 'and you can now see each other’s contact details', '#connections'); return; }
    case 'need/solved': { const n = await seeNeed(); need(n.by === me.id, 'Not allowed', 403); need(n.st === 'open', 'This one is already solved'); const hs = (await X.all(`SELECT * FROM helps WHERE need=?`, n.id)).filter(h => (Array.isArray(b.helped) ? b.helped : []).includes(h.id)); await env.DB.batch([X.db(`UPDATE needs SET st='solved' WHERE id=?`, n.id), ...hs.map(h => X.db(`UPDATE helps SET st='done' WHERE id=?`, h.id))]); for (const h of hs) await note(h.by, me.id, 'thanked you for solving this together', '#need-' + n.id); return; }
    case 'need/delete': { const n = await seeNeed(); need(n.by === me.id || me.role === 'admin', 'Not allowed', 403); need(n.st === 'open' || me.role === 'admin', 'Solved requests stay, so helpers keep their credit'); await env.DB.batch([X.db(`DELETE FROM needs WHERE id=?`, n.id), X.db(`DELETE FROM helps WHERE need=?`, n.id), X.db(`DELETE FROM invites WHERE need=?`, n.id)]); return; }
    case 'event/going': { const e = await one(`SELECT * FROM events WHERE id=?`, String(b.id || '')); need(e, 'Not found', 404); if (!b.on) { await run(`DELETE FROM rsvps WHERE event=? AND user=?`, e.id, me.id); return; } need(!e.past && !(e.starts && e.starts < new Date(now).toISOString().slice(0, 16)), 'This event has already happened'); const r = await run(`INSERT OR IGNORE INTO rsvps SELECT ?,? WHERE ?=0 OR (SELECT COUNT(*) FROM rsvps WHERE event=?)<?`, e.id, me.id, e.seats, e.id, e.seats); need(r.meta.changes || await one(`SELECT 1 x FROM rsvps WHERE event=? AND user=?`, e.id, me.id), 'Every seat is taken'); return; }
    case 'referral': { const t = await member(b.t), v = Number(b.v); need(Number.isFinite(v) && v > 0 && v < 1e6, 'Enter a value above zero'); await run(`INSERT INTO referrals VALUES (?,?,?,?,?,0,?,?)`, rnd(), me.id, t.id, txt(b.who, 120, 'Who needs them'), v, opt(b.note, 300), now); await note(t.id, me.id, 'sent you a referral', '#referrals'); return; }
    case 'referral/advance': { const r = await one(`SELECT * FROM referrals WHERE id=? AND t=? AND st<3`, String(b.id || ''), me.id); need(r, 'Nothing to change'); await run(`UPDATE referrals SET st=st+1 WHERE id=? AND st=?`, r.id, r.st); await note(r.f, me.id, ['accepted your referral', 'moved your referral to in talks', 'closed the referral you sent'][r.st], '#referrals'); return; }
    case 'meet': { const t = await member(b.t), at = new Date(b.at); need(!isNaN(at) && at > now, 'Pick a time in the future'); await run(`INSERT INTO meets VALUES (?,?,?,?,?,'asked')`, rnd(), me.id, t.id, at.toISOString(), txt(b.place, 60, 'Place')); await note(t.id, me.id, 'asked to meet one to one', '#referrals'); return; }
    case 'meet/answer': { const m = await one(`SELECT * FROM meets WHERE id=? AND (a=? OR b=?)`, String(b.id || ''), me.id, me.id); need(m, 'Not found', 404); if (b.yes) { need(m.b === me.id, 'Not allowed', 403); await run(`UPDATE meets SET st='set' WHERE id=?`, m.id); } else await run(`DELETE FROM meets WHERE id=?`, m.id); await note(m.a === me.id ? m.b : m.a, me.id, b.yes ? 'accepted your meeting' : 'cancelled your meeting', '#referrals'); return; }
    case 'profile': if (b.name !== undefined && me.role === 'admin') await run(`UPDATE users SET name=? WHERE id=?`, txt(b.name, 60, 'Name'), me.id); await run(`UPDATE users SET city=?,company=?,industry=?,bio=?,offers=?,asks=?,show_worth=? WHERE id=?`, txt(b.city, 60, 'City'), txt(b.co, 80, 'Company'), txt(b.ind, 60, 'Industry'), opt(b.bio, 400), JSON.stringify(list(b.give)), JSON.stringify(list(b.ask)), b.showWorth ? 1 : 0, me.id); return;
    case 'emails': await run(b.on ? `DELETE FROM mailoff WHERE user=?` : `INSERT OR IGNORE INTO mailoff VALUES (?)`, me.id); return;
    case 'profile/photo': { const id = b.photo === null ? null : await pic(b.photo, 300000); await run(`UPDATE users SET photo=? WHERE id=?`, id, me.id); if (me.photo) await run(`DELETE FROM photos WHERE id=? AND user=?`, me.photo, me.id); return; }
  }
  throw new Bad('Not found', 404);
}

const MOMENTS = ['happy', 'party', 'table'];
// One clearly named member account for trying the club. It counts in no totals and is never suggested as help.
async function demo(X, now) {
  const { db, env } = X;
  await env.DB.batch([
    db(`INSERT INTO users (id,email,name,city,company,industry,worth,via,bio,offers,asks,status,member_no,created) VALUES ('demo','demo@clubamiri.com','Demo Member','New York','Club Amiri demo','Trying the app',1500,'Net worth','A demo account the club office uses to see the club as a member does. Not a real member.','[]','[]','accepted','No. 0001',?) ON CONFLICT (id) DO UPDATE SET status='accepted'`, now),
    db(`INSERT OR IGNORE INTO offers VALUES ('o-demo','demo','big','An example offer from the demo account. It is not real.',0.01,?)`, now),
    db(`INSERT OR IGNORE INTO access (user,circle,state,going) SELECT 'demo',id,'in',0 FROM circles`)
  ]);
}
async function admin(X, path, b, me, now, log, sha) {
  const { one, run, note, db, env, rnd } = X;
  if (path === 'event') {
    const at = b.starts ? new Date(b.starts) : null; need(!b.starts || !isNaN(at), 'Check the date');
    const f = [EVENTS.includes(b.k) ? b.k : 'Gathering', txt(b.title, 80, 'A name'), txt(b.city, 60, 'City'), at && opt(b.starts, 16), opt(b.label, 40), opt(b.venue, 120), opt(b.about, 1000), Math.max(0, Math.floor(Number(b.seats) || 0))], old = b.id && await one(`SELECT * FROM events WHERE id=?`, String(b.id)), id = old ? old.id : 'e' + rnd(); need(old || at, 'Choose a date and time');
    let photo = old?.photo || null; if (b.photo) { const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(b.photo); need(m && m[2].length < 600000, 'That picture could not be used'); photo = rnd(12); await run(`INSERT INTO photos VALUES (?,?,?,?)`, photo, me.id, m[1], m[2]); }
    if (old) await run(`UPDATE events SET k=?,title=?,city=?,starts=?,label=?,venue=?,about=?,seats=?,photo=? WHERE id=?`, ...f, photo, id); else { await run(`INSERT INTO events (k,title,city,starts,label,venue,about,seats,photo,id,t) VALUES (?,?,?,?,?,?,?,?,?,?,?)`, ...f, photo, id, now); for (const u of await X.all(`SELECT id FROM users WHERE status='accepted' AND ai=0 AND id<>?`, me.id)) await note(u.id, me.id, `invites you to ${f[1]} in ${f[2]}`, '#event-' + id); }
    await log(me.id, old ? 'changed event' : 'added event', id); return { id };
  }
  // Photographs from the club's own gatherings. A moment's id is also its photo's id.
  if (path === 'moment') {
    const e = await one(`SELECT id FROM events WHERE id=?`, String(b.event || '')); need(e, 'Not found', 404); need(MOMENTS.includes(b.k), 'Choose what the photos show'); need(b.agreed === true, 'Please confirm that the people shown agree');
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(b.photo || ''); need(m && m[2].length < 600000, 'That picture could not be used');
    const id = rnd(12); await env.DB.batch([db(`INSERT INTO photos VALUES (?,?,?,?)`, id, me.id, m[1], m[2]), db(`INSERT INTO moments VALUES (?,?,?,?,?)`, id, e.id, b.k, opt(b.x, 120), now)]); await log(me.id, 'added photo', e.id); return { id };
  }
  if (path === 'moment/delete') { const m = await one(`SELECT * FROM moments WHERE id=?`, String(b.id || '')); need(m, 'Not found', 404); await env.DB.batch([db(`DELETE FROM moments WHERE id=?`, m.id), db(`DELETE FROM photos WHERE id=?`, m.id)]); await log(me.id, 'deleted photo', m.event); return; }
  if (path === 'event/delete') { const e = await one(`SELECT * FROM events WHERE id=?`, String(b.id || '')); need(e, 'Not found', 404); await env.DB.batch([db(`DELETE FROM photos WHERE id IN (SELECT id FROM moments WHERE event=?)`, e.id), db(`DELETE FROM moments WHERE event=?`, e.id), db(`DELETE FROM events WHERE id=?`, e.id), db(`DELETE FROM rsvps WHERE event=?`, e.id)]); await log(me.id, 'deleted event', e.id); return; }
  const u = await one(`SELECT * FROM users WHERE id=? AND ai=0`, String(b.user || '')); need(u, 'Person not found', 404);
  // Each member has one circle. The office picks it; choosing another one moves the person. Administrators sit in every circle.
  const place = async (id, state) => {
    const c = await one(`SELECT * FROM circles WHERE id=?`, String(id || '')); need(c, 'Choose a circle first'); need(!c.tier || tier(u.worth) === c.tier, `${c.n} is not open to this tier`);
    await env.DB.batch([...(u.role === 'admin' ? [] : [db(`DELETE FROM access WHERE user=? AND circle<>?`, u.id, c.id)]), db(`INSERT INTO access VALUES (?,?,?,0) ON CONFLICT (user,circle) DO UPDATE SET state=excluded.state`, u.id, c.id, state)]); return c;
  };
  const fits = async id => { const c = await one(`SELECT * FROM circles WHERE id=?`, String(id || '')); need(c, 'Choose a circle first'); need(!c.tier || tier(u.worth) === c.tier, `${c.n} is not open to this tier`); return c.id; };
  const open = ['applied', 'interview'].includes(u.status);
  const welcome = async (id, how) => {
    const c = await fits(id);
    let no; do no = 'No. ' + String(200 + Math.floor(Math.random() * 9700)).padStart(4, '0'); while (await one(`SELECT 1 x FROM users WHERE member_no=?`, no));
    await run(`UPDATE users SET status='accepted', member_no=?, decision_note=? WHERE id=?`, no, opt(b.note, 400), u.id); await place(c, 'in'); await note(u.id, me.id, 'welcomed you to the club', '#circle-' + c); const br = await one(`SELECT by FROM brought WHERE user=? AND circle=?`, u.id, c); if (br) await note(br.by, u.id, 'joined your circle through your invitation', '#circle-' + c); await joined(X, u, now); await log(me.id, how, u.id);
  };
  switch (path) {
    case 'propose': { need(open, 'This application is already decided'); const s = [...new Set((Array.isArray(b.slots) ? b.slots : []).map(x => new Date(x)).filter(d => !isNaN(d) && d > now).map(d => d.toISOString()))].sort().slice(0, 5); need(s.length, 'Add at least one time in the future'); await env.DB.batch([db(`INSERT INTO interviews (user,slots,place) VALUES (?,?,?) ON CONFLICT (user) DO UPDATE SET slots=excluded.slots, place=excluded.place, chosen=NULL`, u.id, JSON.stringify(s), txt(b.place, 200, 'Where')), db(`UPDATE users SET status='interview' WHERE id=?`, u.id)]); await queue(X, u.id, 'interview', '', { key: 'interview' + s.join() }); await log(me.id, 'invited to interview', u.id); return; }
    case 'notes': await run(`UPDATE interviews SET notes=? WHERE user=?`, opt(b.notes, 2000), u.id); return;
    case 'accept': { const i = await one(`SELECT chosen FROM interviews WHERE user=?`, u.id); need(u.status === 'interview' && i?.chosen, 'Hold the interview first, then accept'); await welcome(b.circle, 'accepted'); return; }
    // A member straight away, with no interview
    case 'approve': need(open, 'This application is already decided'); await welcome(b.circle, 'approved without an interview'); return;
    case 'decline': need(open, 'This application is already decided'); await run(`UPDATE users SET status='declined', decision_note=? WHERE id=?`, opt(b.note, 400), u.id); await queue(X, u.id, 'decision'); await log(me.id, 'declined', u.id); return;
    case 'reopen': need(u.status === 'declined', 'Nothing to reopen'); await env.DB.batch([db(`UPDATE users SET status='applied', decision_note=NULL WHERE id=?`, u.id), db(`DELETE FROM interviews WHERE user=?`, u.id)]); await log(me.id, 'reopened', u.id); return;
    case 'access': {
      const inn = u.status === 'accepted'; need(inn || open, 'Accept this person first'); // for an applicant the circle is kept ready, and opens on approval
      if (b.on) { const c = await place(b.circle, inn ? 'in' : 'set'); if (inn) await note(u.id, me.id, `placed you in ${c.n}`, '#circle-' + c.id); } else await run(`DELETE FROM access WHERE user=? AND circle=?${inn && u.role !== 'admin' ? " AND state='asked'" : ''}`, u.id, String(b.circle));
      await log(me.id, (b.on ? 'opened ' : 'closed ') + String(b.circle).slice(0, 40), u.id); return;
    }
    case 'suspend': need(u.role !== 'admin', 'Administrators cannot be paused'); need(['accepted', 'suspended'].includes(u.status), 'Accept this person first'); await run(`UPDATE users SET status=? WHERE id=?`, b.on ? 'suspended' : 'accepted', u.id); if (b.on) await run(`DELETE FROM sessions WHERE user=?`, u.id); await log(me.id, b.on ? 'paused' : 'resumed', u.id); return;
    case 'reset': { const t = rnd(24); await run(`DELETE FROM resets WHERE user=?`, u.id); await run(`INSERT INTO resets VALUES (?,?,?)`, await sha(t), u.id, now + DAY); await queue(X, u.id, 'password', '#reset-' + t); await log(me.id, 'made a password link', u.id); return { token: t, emailed: mailOn(env) }; }
  }
  throw new Bad('Not found', 404);
}

// Lets an outside agent run the AI members. It can only act as accounts marked as AI.
async function bot(X, path, b, now, url) {
  const { all, one, run, bump, note, rnd } = X;
  if (path === 'inbox') { const ais = new Set((await all(`SELECT id FROM users WHERE ai>0`)).map(u => u.id)), since = Number(url.searchParams.get('since')) || 0; return { now, members: await all(`SELECT id,name,prompt FROM users WHERE ai=1 AND status='accepted'`), posts: await all(`SELECT * FROM posts WHERE t>? ORDER BY t`, since), comments: await all(`SELECT * FROM comments WHERE t>? ORDER BY t`, since), access: await all(`SELECT user,circle FROM access WHERE state='in'`), needs: (await all(`SELECT * FROM needs WHERE vis<>'office' AND t>? ORDER BY t`, since)).map(n => ({ ...n, by: n.vis === 'anon' ? null : n.by })), messages: (await all(`SELECT * FROM messages WHERE t>? ORDER BY t`, since)).filter(m => m.room.startsWith('c:') || m.room.split(':').slice(1).some(x => ais.has(x))) }; }
  const u = await one(`SELECT * FROM users WHERE id=? AND ai>0 AND status='accepted'`, String(b.as || '')); need(u, 'Not an AI member', 403);
  const X2 = { ...X };
  if (path === 'post') { need(await canSee(X2, u, String(b.c || 'feed')), 'Not in that circle', 403); const id = 'p' + rnd(); await run(`INSERT INTO posts VALUES (?,?,?,?,?,NULL,?)`, id, u.id, KINDS.includes(b.k) ? b.k : 'Update', String(b.c || 'feed'), txt(b.x, 1200, 'Text'), now); await bump(); return { id }; }
  if (path === 'comment' || path === 'like') { const p = await one(`SELECT * FROM posts WHERE id=?`, String(b.id || '')); need(p && await canSee(X2, u, p.c), 'Not found', 404); if (path === 'like') await run(`INSERT OR IGNORE INTO marks VALUES (?,?,'like')`, p.id, u.id); else await run(`INSERT INTO comments VALUES (?,?,?,?,?)`, rnd(), p.id, u.id, txt(b.x, 600, 'Text'), now); if (p.by !== u.id) await note(p.by, u.id, path === 'like' ? 'liked your post' : 'commented on your post', '#post-' + p.id); await bump(); return { ok: 1 }; }
  if (path === 'help') { const n = await one(`SELECT * FROM needs WHERE id=? AND vis<>'office' AND st='open' AND by<>?`, String(b.id || ''), u.id); need(n, 'Not found', 404); await run(`INSERT OR IGNORE INTO helps VALUES (?,?,?,?,0,'offered',?)`, rnd(), n.id, u.id, txt(b.x, 800, 'Text'), now); await note(n.by, u.id, 'offered to help you', '#need-' + n.id); await bump(); return { ok: 1 }; }
  if (path === 'message') { const room = b.to ? dm(u.id, String(b.to)) : String(b.room || ''); need(await okRoom(X2, u, room), 'Not allowed', 403); await run(`INSERT INTO messages VALUES (?,?,?,?,?)`, rnd(), room, u.id, txt(b.x, 2000, 'Text'), now); await bump(); return { ok: 1 }; }
  throw new Bad('Not found', 404);
}
