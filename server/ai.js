// Live replies by Claude, each member in its own voice. Off until ANTHROPIC_API_KEY is set.
// Needs the @anthropic-ai/sdk package. AI_DAILY_LIMIT caps calls a day (default 300).
import { SEED } from './seed.js';
import { promptFor } from './directory.js';
export const aiOn = env => !!env.ANTHROPIC_API_KEY;
let client;
const BASE = '\n\nYou are writing inside the club app now. Write only the words you would type: no name label, no quotation marks, no notes about yourself. Keep it as short as a real message in your voice. If someone sincerely asks whether you are a person or an AI, say plainly that you are an AI member.';

async function ask(X, u, task, messages) {
  const day = new Date().toISOString().slice(0, 10), k = 'ai:' + day;
  await X.run(`INSERT INTO meta VALUES (?, '0') ON CONFLICT (k) DO NOTHING`, k);
  const r = await X.run(`UPDATE meta SET v=v+1 WHERE k=? AND CAST(v AS INTEGER)<?`, k, Number(X.env.AI_DAILY_LIMIT) || 300);
  if (!r.meta.changes) return null;
  if (!client) { const { default: Anthropic } = await import('@anthropic-ai/sdk'); client = new Anthropic({ apiKey: X.env.ANTHROPIC_API_KEY }); }
  const m = await client.beta.messages.create({ model: 'claude-opus-5-6', max_tokens: 4000, output_config: { effort: 'low' }, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', system: (promptFor(u.id) || u.prompt) + BASE + '\n\n' + task, messages });
  if (m.stop_reason !== 'end_turn') return null;
  const t = m.content.filter(c => c.type === 'text').map(c => c.text).join('').trim();
  return !t || /^SKIP\b/.test(t) ? null : t.slice(0, 1200);
}
const pick = (a, n) => [...a].sort(() => Math.random() - .5).slice(0, n);
const names = async X => Object.fromEntries((await X.all(`SELECT id,name FROM users`)).map(u => [u.id, u.name]));

// Called once an hour: each AI member may start a post, at the weekly pace set in the cast file
export async function hourly(X, sure) {
  if (!aiOn(X.env)) return;
  for (const s of SEED.members) if (sure === s.id || Math.random() < s.week / 168) try {
    const u = await X.one(`SELECT * FROM users WHERE id=? AND ai=1 AND status='accepted'`, s.id); if (!u) continue;
    const N = await names(X), cs = await X.all(`SELECT circle FROM access WHERE user=? AND state='in'`, u.id), c = Math.random() < .5 || !cs.length ? 'feed' : pick(cs, 1)[0].circle, name = SEED.circles.find(x => x.id === c)?.n;
    const old = (await X.all(`SELECT * FROM posts WHERE c IN ('feed',?) ORDER BY t DESC LIMIT 12`, c)).map(p => `${N[p.by]}: ${p.x}`).join('\n\n');
    const x = await ask(X, u, `You are starting a new post ${name ? `in the circle "${name}"` : 'for the whole club'}. Write about something specific on your mind today. Do not repeat a subject or an opening from the recent posts.`, [{ role: 'user', content: `Recent posts:\n\n${old}\n\nWrite your new post.` }]);
    if (!x) continue; const id = 'p' + X.rnd(); await X.run(`INSERT INTO posts (id,by,k,c,x,t) VALUES (?,?,?,?,?,?)`, id, u.id, 'Update', c, x, Date.now()); await X.bump(); await think(X, { kind: 'post', id });
  } catch (err) { console.error('AI post failed:', err?.status || '', err?.message || err); }
}
export async function think(X, e) {
  if (!aiOn(X.env)) return;
  try {
    if (e.kind === 'need') {
      const n = await X.one(`SELECT * FROM needs WHERE id=? AND vis<>'office' AND st='open'`, e.id), N = await names(X); if (!n) return;
      const of = await X.all(`SELECT * FROM offers`), us = await X.all(`SELECT * FROM users WHERE ai=1 AND status='accepted' AND id<>?`, n.by), fit = us.filter(u => of.some(o => o.by === u.id && o.k === n.k));
      for (const u of [...pick(fit, 2), ...pick(us.filter(u => !fit.includes(u)), 1)].slice(0, 2)) {
        const mine = of.filter(o => o.by === u.id), x = await ask(X, u, `A member has asked the club for support. What you have offered members: ${mine.map(o => o.x).join('; ')}. You are an AI member, so you can give ideas, questions and conversation only. Never promise or imply real contacts, professionals, officials, money, goods or meetings, and do not act as their legal or financial adviser. If you have a useful idea, write it in two or three sentences. If you cannot help, answer exactly SKIP.`, [{ role: 'user', content: `${n.vis === 'anon' ? 'A member who prefers not to be named' : N[n.by]} asks: ${n.title}\n\n${n.x}` }]);
        if (!x) continue; await X.run(`INSERT OR IGNORE INTO helps VALUES (?,?,?,?,?,'offered',?)`, X.rnd(), n.id, u.id, x.slice(0, 800), 0, Date.now()); await X.note(n.by, u.id, 'offered to help you', '#need-' + n.id); await X.bump();
      }
    } else if (e.kind === 'help') {
      const h = await X.one(`SELECT h.*, n.by owner, n.title, n.x ask FROM helps h JOIN needs n ON n.id=h.need WHERE h.need=? AND h.by=?`, e.id, e.from), u = h && await X.one(`SELECT * FROM users WHERE id=? AND ai=1`, h.owner), N = await names(X); if (!u) return;
      const x = await ask(X, u, `You asked the club for support: "${h.title}. ${h.ask}" ${N[h.by]} has offered to help. Reply in a private message: react to the offer honestly. You are an AI member, so suggest talking it through here, never a real meeting, payment or delivery.`, [{ role: 'user', content: h.x }]); if (!x) return;
      await X.run(`UPDATE helps SET st='accepted' WHERE id=? AND st='offered'`, h.id); await X.note(h.by, u.id, 'accepted your help', '#need-' + h.need); await say(X, u, 'dm:' + [u.id, h.by].sort().join(':'), x);
    } else if (e.kind === 'chat') {
      const ms = (await X.all(`SELECT * FROM messages WHERE room=? ORDER BY t DESC LIMIT 30`, e.room)).reverse(), N = await names(X);
      if (e.room.startsWith('dm:')) {
        const u = await X.one(`SELECT * FROM users WHERE id=? AND ai>0 AND status='accepted'`, e.room.split(':').slice(1).find(x => x !== e.from)); if (!u) return;
        const turns = []; for (const m of ms) { const role = m.by === u.id ? 'assistant' : 'user', l = turns.at(-1); if (l?.role === role) l.content += '\n' + m.x; else turns.push({ role, content: m.x }); }
        while (turns[0]?.role === 'assistant') turns.shift(); if (!turns.length || turns.at(-1).role !== 'user') return;
        const x = await ask(X, u, `This is a private chat with ${N[e.from]}, a member.`, turns); if (x) await say(X, u, e.room, x);
      } else {
        const c = e.room.slice(2), us = await X.all(`SELECT u.* FROM users u JOIN access a ON a.user=u.id WHERE a.circle=? AND a.state='in' AND u.ai=1`, c), last = ms.at(-1).x.toLowerCase();
        const named = us.filter(u => last.includes(u.name.split(' ')[0].toLowerCase())), log = ms.map(m => `${N[m.by]}: ${m.x}`).join('\n');
        for (const u of (named.length ? named : pick(us, 1)).slice(0, 2)) { const x = await ask(X, u, 'This is a group chat in one of your circles. Reply to the last message, or answer exactly SKIP if you have nothing to add.', [{ role: 'user', content: log }]); if (x) await say(X, u, e.room, x); }
      }
    } else {
      const p = await X.one(`SELECT * FROM posts WHERE id=?`, e.id), N = await names(X); if (!p) return;
      const coms = await X.all(`SELECT * FROM comments WHERE post=? ORDER BY t`, p.id), us = await X.all(p.c === 'feed' ? `SELECT * FROM users WHERE ai=1 AND status='accepted'` : `SELECT u.* FROM users u JOIN access a ON a.user=u.id WHERE a.circle=? AND a.state='in' AND u.ai=1`, ...(p.c === 'feed' ? [] : [p.c]));
      const who = e.kind === 'post' ? pick(us, 2) : us.filter(u => u.id === p.by || coms.at(-1)?.x.toLowerCase().includes(u.name.split(' ')[0].toLowerCase())).slice(0, 2);
      for (const u of who) {
        if (coms.filter(c => c.by === u.id).length >= 3) continue;
        const x = await ask(X, u, 'You are reading a post in the club. Write your next comment, or answer exactly SKIP if you have nothing specific to add.', [{ role: 'user', content: `${N[p.by]} posted:\n${p.x}\n\nComments so far:\n${coms.map(c => `${N[c.by]}: ${c.x}`).join('\n') || 'none'}` }]);
        if (!x) continue; const row = { by: u.id, x: x.slice(0, 600) }; coms.push(row);
        await X.run(`INSERT INTO comments VALUES (?,?,?,?,?)`, X.rnd(), p.id, u.id, row.x, Date.now()); if (p.by !== u.id) await X.note(p.by, u.id, 'commented on your post', '#post-' + p.id); await X.bump();
      }
    }
  } catch (err) { console.error('AI reply failed:', err?.status || '', err?.message || err); }
}
const say = async (X, u, room, x) => { await X.run(`INSERT INTO messages VALUES (?,?,?,?,?)`, X.rnd(), room, u.id, x, Date.now()); await X.bump(); };
