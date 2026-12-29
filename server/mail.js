// Email. Everything goes through a queue in the database, so a restart or a full day loses nothing.
// Emails never hold message text, request details or another member's name: they say what happened and link to the app.
const DAY = 864e5, HOUR = 36e5, E = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const mailOn = env => !!env.MAIL;

// pri 0 goes first and always, 1 is for things that concern the reader, 2 is for wider news and uses at most 60% of a day.
// must: sent even when the member turned emails off.
const K = {
  received: { pri: 0, must: 1, s: 'We have your application', x: 'Thank you for applying to Club Amiri. The club office reads every application. Sign in at any time to see where yours stands.', b: 'See my application' },
  interview: { pri: 0, must: 1, s: 'Your Club Amiri interview', x: 'The club office would like to meet you. Sign in to see the times on offer and choose the one that suits you.', b: 'Choose a time' },
  confirmed: { pri: 0, must: 1, s: 'Your interview time is confirmed', x: 'Thank you. The club office has your chosen time. Sign in to see it in your own time zone, and where to join.', b: 'See my interview' },
  decision: { pri: 0, must: 1, s: 'The club office has answered your application', x: 'There is an answer to your Club Amiri application. Sign in to read it.', b: 'Read the answer' },
  welcome: { pri: 0, must: 1, s: 'Welcome to Club Amiri', x: 'The club office has accepted you. Support, members, events and chat are now open to you.', b: 'Open the club' },
  password: { pri: 0, must: 1, s: 'Choose a new password', x: 'Use this link to choose a new password for Club Amiri. It works once and only for a short time. If you did not ask for it, you can ignore this email.', b: 'Choose a password' },
  office: { pri: 1, s: 'Something is waiting in the club office', x: 'There is news for the club office: an application, an interview time or a request to join a circle.', b: 'Open the office' },
  asked: { pri: 1, s: 'A member thinks you can help', x: 'You were asked to look at a problem in the club because it fits what you offer.', b: 'See the request' },
  help: { pri: 1, s: 'News about a support request', x: 'Something moved in a support request you are part of.', b: 'See the request' },
  intro: { pri: 1, s: 'An introduction for you', x: 'There is news about an introduction. Phone numbers and emails are shown only when both people agree.', b: 'See introductions' },
  meet: { pri: 1, s: 'News about a one to one', x: 'A member asked to meet you, or answered your request.', b: 'See meetings' },
  business: { pri: 1, s: 'News about business passed to you or by you', x: 'A referral you are part of has moved.', b: 'See business' },
  circle: { pri: 1, s: 'A circle is open to you', x: 'The club office has opened a circle to you.', b: 'See the circle' },
  message: { pri: 1, s: 'You have a new message', x: 'A member wrote to you in the club.', b: 'Read it' },
  event: { pri: 2, s: 'An invitation from Club Amiri', x: 'The club office has added a new event. Seats can be limited, so reserve yours in the app.', b: 'See the event' },
  support: { pri: 2, s: 'A member needs support you may be able to give', x: 'A new request in the club fits what you offer.', b: 'See the request' }
};
const ofNote = (x, h) => h === '#admin' ? 'office' : /^invites you to/.test(x) ? 'event' : /thinks you can help/.test(x) ? 'asked' : /^needs help urgently|^asked for support/.test(x) ? 'support' : /help|solving/.test(x) && h.startsWith('#need-') ? 'help' : h === '#connections' ? 'intro' : /meet/.test(x) ? 'meet' : /referral/.test(x) ? 'business' : /welcomed/.test(x) ? 'welcome' : /opened a circle/.test(x) ? 'circle' : null;

export async function queue(X, user, kind, hash = '', { key = kind + hash, wait = 0 } = {}) {
  if (!mailOn(X.env) || !user || user === 'demo') return; // the demo account has no mailbox
  const now = Date.now(), u = await X.one(`SELECT id,email FROM users WHERE id=? AND ai=0 AND email IS NOT NULL`, user); if (!u) return;
  if (!K[kind].must && await X.one(`SELECT 1 x FROM mailoff WHERE user=?`, u.id)) return;
  if (kind !== 'password' && await X.one(`SELECT 1 x FROM outbox WHERE user=? AND k=? AND (sent=0 OR sent>?)`, u.id, key, now - HOUR)) return;
  await X.run(`INSERT INTO outbox (id,user,kind,k,hash,pri,due,t) VALUES (?,?,?,?,?,?,?,?)`, X.rnd(), u.id, kind, key, hash, K[kind].pri, now + wait, now);
}
// A notification in the app becomes an email when it comes from a person or the office. AI members never cause one.
export async function fromNote(X, user, by, x, h) {
  const k = mailOn(X.env) && ofNote(x, h); if (!k) return;
  if (by && (await X.one(`SELECT ai FROM users WHERE id=?`, by))?.ai || by === 'demo') return;
  await queue(X, user, k, h);
}
export function letter(kind, hash, base) {
  const m = K[kind], url = base.replace(/\/+$/, '') + '/' + hash, foot = m.must ? 'You get this email because of your Club Amiri application or account.' : 'You can turn these emails off in the app, under You.';
  const html = `<!DOCTYPE html><html lang="en"><body style="margin:0;background:#f7f2f4;padding:28px 12px;font-family:Arial,Helvetica,sans-serif;color:#22040e"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff"><tr><td style="background:#3b0a1c;color:#ffd8c9;padding:22px 28px;font-family:Georgia,serif;font-size:24px">Club Amiri</td></tr><tr><td style="padding:32px 28px"><h1 style="margin:0 0 14px;font-family:Georgia,serif;font-weight:400;font-size:26px;line-height:1.25">${E(m.s)}</h1><p style="margin:0 0 26px;font-size:16px;line-height:1.55">${E(m.x)}</p><a href="${E(url)}" style="display:inline-block;background:#5c1230;color:#ffffff;text-decoration:none;padding:14px 26px;border-radius:99px;font-size:16px">${E(m.b)}</a></td></tr><tr><td style="padding:18px 28px 26px;font-size:13px;line-height:1.5;color:#75616a">${E(foot)}</td></tr></table></td></tr></table></body></html>`;
  return { subject: m.s, text: `${m.x}\n\n${m.b}: ${url}\n\n${foot}\n\nClub Amiri\n`, html };
}
// Sends what is due. `deliver` takes { to, subject, text, html }. Returns how many went out.
export async function flush(env, deliver, now = Date.now()) {
  const q = (s, ...a) => env.DB.prepare(s).bind(...a), cap = Number(env.MAIL_DAILY_LIMIT) || 90, day = 'mail:' + new Date(now).toISOString().slice(0, 10);
  await q(`DELETE FROM outbox WHERE t<?`, now - 14 * DAY).run();
  let used = Number((await q(`SELECT v FROM meta WHERE k=?`, day).first())?.v) || 0, n = 0;
  for (const o of (await q(`SELECT * FROM outbox WHERE sent=0 AND tries<5 AND due<=? ORDER BY pri, t LIMIT 10`, now).all()).results) {
    if (used >= cap || (o.pri === 2 && used >= cap * .6)) continue;
    const u = await q(`SELECT email,status FROM users WHERE id=? AND ai=0`, o.user).first(), drop = () => q(`DELETE FROM outbox WHERE id=?`, o.id).run();
    if (!u?.email || u.status === 'suspended' || (o.kind === 'password' && o.t < now - DAY)) { await drop(); continue; }
    if (!K[o.kind].must && await q(`SELECT 1 x FROM mailoff WHERE user=?`, o.user).first()) { await drop(); continue; }
    if (o.kind === 'message') { const room = o.k.slice(8), r = await q(`SELECT 1 x FROM messages WHERE room=? AND by<>? AND t>COALESCE((SELECT t FROM reads WHERE user=? AND room=?),0)`, room, o.user, o.user, room).first(); if (!r) { await drop(); continue; } }
    try {
      await deliver({ to: u.email, ...letter(o.kind, o.hash, env.APP_URL) });
      // The link of a password email is a secret, so it is not kept
      await q(`UPDATE outbox SET sent=?, hash='' WHERE id=?`, now, o.id).run(); used++; n++;
      await q(`INSERT INTO meta VALUES (?,?) ON CONFLICT (k) DO UPDATE SET v=excluded.v`, day, String(used)).run();
    } catch (e) { await q(`UPDATE outbox SET tries=tries+1, due=? WHERE id=?`, now + [1, 5, 30, 180, 720][o.tries] * 6e4, o.id).run(); console.error('Email not sent:', o.kind, e.code || '', e.responseCode || ''); }
  }
  return n;
}
