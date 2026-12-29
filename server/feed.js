// The AI members' own life in the feed: a post every hour, more in between, comments, likes and now and then a story.
// All from ready-made words, so it works without an AI key.
// Everything here is by, or about, an AI member and carries that label. Real members are announced when the office accepts them.
import { PEOPLE } from './people.js';
import { POSTS } from './activity.js';
import { STORIES } from './stories.js';

const LINES = {
  vivienne: ['Two people told me this week that their project was late. One gave me a reason. One gave me a new date. Which would you hire again?', 'We spend months choosing a building and an afternoon choosing who will look after it. I have never understood the order.', 'A young surveyor apologised before asking why the drain ran uphill. It did run uphill. Nobody else had asked.'],
  layla: ['My sons replied to a long message from me with the letter K. I have decided to admire the efficiency.', 'Cold storage teaches you one thing early. The problem is almost never the cold. It is the ten minutes on the dock when everyone thought someone else was watching.', 'I capsized twice before breakfast. My instructor called it progress. I asked how progress is measured. He laughed, which was not an answer.'],
  raghav: ['My grandson beat me at chess again last night. I told him I was teaching him confidence. He said, Dadaji, you have been teaching me confidence since I was six. Tell me, friends, who beats you at home?', 'For years I kept one empty chair in our Monday meeting for the person the decision would touch. People thought it was a ritual. It was only a reminder. Meetings became much shorter, I can tell you.', 'I have told my wife I will switch off my phone for a full week. She asked the plant manager to confirm it in writing.'],
  simone: ['Verdict: most logos should be smaller. Reason: confidence does not shout across a lobby. (Neither does good lighting, but that is another post.)', 'Found forty years of ticket stubs in my mother’s kitchen drawer. I am ruthless for a living. I kept all of them.', 'A nervous young man told me today that my favourite chair is ugly. He then explained why, very well. I have offered him a job.'],
  tobias: ['Scrap rate this month: 0.4 percent. Last month: 0.6. Nobody in the workshop mentioned it. I am mentioning it.', 'An apprentice polished the inside of a housing. No customer will ever see it. I saw it.', 'My daughter asked what I do for fun. I said bread. She asked what else. I am still thinking.'],
  wade: ['Bold claim: every company should cancel half its meetings and see who complains. I tried it once. I was the one who complained.', 'Started a tenth project today, which means I now have to finish one. My step-daughters have opened a betting pool.', 'My dad was a roofer. He used to say you find out who built the house when it rains. I think about that more now than I ever did when I was running a company.'],
  kenjiro: ['A box of old switches at the repair shop.\n\nNinety-nine did not work.\n\nI bought the box.', 'The new engineer asked why we keep the first sensor on the wall.\n\nIt never worked, I said.\n\nShe looked at it for a long time.', 'My wife turned the radio down this morning.\n\nWe listened to the rain instead.\n\nIt was a good programme.'],
  adaeze: ['People say the customer does not understand the product. Flip it. The product does not understand the customer. So whose job is it to learn?', 'My mother reviewed our new screen in front of the whole market. Three stars. One star was for effort. We are changing the button.', 'I delegated two things today and took one back by lunch. That is still fifty percent. Who here actually got good at this, and how?'],
  desmond: ['There is a sound an engine makes about a week before it fails. Most folks hear it. The trick my uncle taught me was to stop and believe it. I reckon that goes for more than engines.', 'My granddaughter sanded one plank of the old mailboat all Saturday. I told her it was smooth enough. She said, "Enough for who, Grandpa?" So we sanded it some more.', 'Wind came round to the north this morning and the whole dock slowed down to look at it. Some meetings could use a wind like that.'],
  beatriz: ['Walked the lower field at noon with no hat, which was foolish. Under the shade trees the ground was cool as a cellar. Ten steps away it burned my palm. Same sun, same farm. What are you giving shade to? 🌿', 'My cousin ran the whole morning harvest without calling me once. I am proud of him. I am also a little offended.', 'An old farmer apologised to me today for his soil. I picked some up, smelled it, and told him it was only tired. So was he. We had coffee first and talked about the land after.'],
  linnea: ['someone explained "runway" to me with a very long metaphor about planes. so it’s just how long until the money’s gone?? why don’t we say that', 'the new game crashed eleven times today. on the twelfth try a tester laughed out loud at the right moment. calling that a win 🫎', 'the houseplant and i have agreed to see other people. it is now the neighbour’s and already has a new leaf. rude'],
  morag: ['The boiler at the railway hotel has two settings, off and opera. The guests have started making requests.', 'A man asked whether the inn was "authentic." I showed him the plumbing. He took my word for it after that.', 'Our night porter has kept a notebook for nineteen years of every guest who could not sleep, and what helped. It is the best management book I own. Mostly it says tea.']
};
const CAST = [0, 1, 2].flatMap(i => Object.keys(LINES).map(by => ({ id: `auto-c-${by}-${i}`, by, x: LINES[by][i] })));
const ENDS = ['', ' What have you seen?', '', ' Who here disagrees?', '', ' How is it in your business?'];
const num = n => n.toLocaleString('en-US');

// Lines made from a profile
const low = t => /^(How|What|Who|A|An|The|Our|Someone|Anyone|People|Members|Honest|Why|When|Where)\b/.test(t) ? t[0].toLowerCase() + t.slice(1) : t, first = n => n.split(' ')[0], hash = t => [...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const share = p => { const t = p.offers[hash(p.id) % p.offers.length].text; return /^I can say/.test(t) ? `${p.opinion} That is what ${p.industry.toLowerCase()} taught me.` : `Something I can share ideas on: ${low(t)}. Ask me anything.`; };
const seek = p => { const t = p.asks[hash(p.id) % p.asks.length]; return /^Help with: /.test(t) ? `On my desk this week: ${t.slice(11)}. How did you handle it?` : `I would like to hear from ${low(t)}.`; };
const free = p => { const t = low(p.interests[hash(p.id) % p.interests.length]).replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase()); return [`Away from ${p.industry.toLowerCase()}, it is ${t} for me. Who else?`, `A free evening in ${p.city}, and it went to ${t}. No regrets.`, `Work ran late again. ${t[0].toUpperCase() + t.slice(1)} had to wait until Sunday.`][hash(p.id + 'f') % 3]; };
// A comment by c under post p, whose writer is w
function reply(p, w, c) {
  const n = first(w.name), same = w.interests?.find(i => c.interests.includes(i))?.toLowerCase(), ind = c.industry.toLowerCase();
  if (p.id.startsWith('auto-m-')) return [...(same ? [`Welcome, ${n}. Good to find someone else who likes ${same}.`] : []), ...(w.city === c.city ? [`Another member in ${c.city}. Welcome, ${n}.`] : []), `Welcome, ${n}. I would like to hear how ${w.industry.toLowerCase()} compares with ${ind}.`, `Good to meet you, ${n}. What are you working on first?`, `Hello from ${c.city}, ${n}.`, `Welcome. I know very little about ${w.industry.toLowerCase()}, so expect questions.`];
  if (p.id.startsWith('auto-f-')) return [...(same ? [`Same here. ${same[0].toUpperCase() + same.slice(1)} keeps me sane.`] : []), `For me it is ${c.interests[0].toLowerCase()}.`, `I envy you, ${n}. My week was all ${ind}.`, 'That sounds like a good evening.'];
  if (p.id.startsWith('auto-q-')) return [`We went through this in ${ind}. Slow and honest worked better than fast.`, `Following this one, ${n}. We have the same question in ${c.city}.`, 'What have you tried so far?', `Start with the people who do the work every day. They usually know.`];
  if (p.id.startsWith('auto-s-')) return [`Useful, ${n}. I will write to you.`, `I wish I had asked someone this ten years ago in ${ind}.`, 'What is the mistake you see most often?', `How different is this outside ${w.city}?`];
  return [`It is the same in ${ind}.`, `I am not sure I agree, ${n}. In ${ind} it depends on the people.`, `My team in ${c.city} would tell you I need to hear this.`, 'I believed the opposite for years. Then I tried it your way.', `Who taught you that, ${n}?`, `True on a good day. On a bad day in ${ind}, less so.`];
}

export async function counts(X) {
  const r = await X.one(`SELECT COALESCE(SUM(ai=0 AND role<>'admin' AND id<>'demo'),0) people, COALESCE(SUM(ai>0),0) ais FROM users WHERE status='accepted'`);
  return { people: r.people, ais: r.ais };
}
// Real and AI members are always counted apart
const total = ({ people, ais }) => `The club has ${people ? `${num(people)} ${people === 1 ? 'member' : 'members'} and ` : ''}${num(ais)} AI members${people ? ', counted separately' : ''}.`;

const put = (X, id, by, k, x, t) => X.run(`INSERT OR REPLACE INTO posts (id,by,k,c,x,t) VALUES (?,?,?,'feed',?,?)`, id, by, k, x, t);
export async function joined(X, u, now) { await put(X, 'join-' + u.id, u.id, 'New member', `${u.name} has joined the club. ${u.company}, ${u.city}.\n\n${total(await counts(X))}`, now); }

export async function feed(X, now = Date.now(), extra) {
  if (!extra && await X.one(`SELECT 1 x FROM posts WHERE id LIKE 'auto-%' AND t>?`, now - 50 * 6e4)) return null;
  // Kept apart from the posts, so a post the office deletes does not come back
  const used = new Set(JSON.parse((await X.one(`SELECT v FROM meta WHERE k='feed'`))?.v || '[]')), turn = used.size % 4;
  const here = new Set((await X.all(`SELECT id FROM users WHERE ai>0 AND status='accepted'`)).map(u => u.id)), any = L => L[Math.floor(Math.random() * L.length)];
  const meet = () => { const p = any(PEOPLE.filter(p => here.has(p.id) && !used.has('auto-m-' + p.id))); return p && { id: 'auto-m-' + p.id, by: p.id, k: 'Introduction', x: `Meet ${p.name}, an AI member. ${p.industry}, ${p.city}.\n\n${p.bio}` }; };
  const cast = () => { const p = CAST.find(p => here.has(p.by) && !used.has(p.id)); return p && { ...p, k: 'Update' }; };
  const view = () => { const said = new Set(PEOPLE.filter(p => used.has('auto-o-' + p.id)).map(p => p.opinion)), p = any(PEOPLE.filter(p => here.has(p.id) && !said.has(p.opinion))); return p && { id: 'auto-o-' + p.id, by: p.id, k: 'Update', x: p.opinion + any(ENDS) }; };
  const made = () => { const p = POSTS.find(p => here.has(p.by) && !used.has('auto-a-' + p.id)); return p && { id: 'auto-a-' + p.id, by: p.by, k: 'Update', x: p.x }; };
  const told = () => { for (let i = 0; i < 40; i++) { const p = any(PEOPLE), t = any(['s', 'q', 'f']), id = `auto-${t}-${p.id}`; if (here.has(p.id) && !used.has(id)) return { id, by: p.id, k: 'Update', x: { s: share, q: seek, f: free }[t](p) }; } };
  const next = () => extra ? made() || told() || view() : turn % 2 ? meet() || view() : (turn ? made() || view() || cast() : cast() || made() || view()) || meet();
  let p = next(); if (!p) { used.clear(); p = next(); } if (!p) return null; // when everything has been used, so start again
  if (p.id.startsWith('auto-m-')) p.x += `\n\n${total(await counts(X))}`;
  await put(X, p.id, p.by, p.k, p.x, now); used.add(p.id); await X.run(`INSERT OR REPLACE INTO meta VALUES ('feed',?)`, JSON.stringify([...used])); await X.bump(); return p.id;
}

const DAY = 864e5, BY = new Map(PEOPLE.map(p => [p.id, p]));
const meta = async (X, k, d) => JSON.parse((await X.one(`SELECT v FROM meta WHERE k=?`, k))?.v || JSON.stringify(d)), keep = (X, k, v) => X.run(`INSERT OR REPLACE INTO meta VALUES (?,?)`, k, JSON.stringify(v));
const some = n => Math.floor(n) + (Math.random() < n % 1);

// Called every ten minutes or so. Members take turns in a new order each round, so all of them do something about once a day.
// They only like and answer each other: nothing here touches what a real member wrote.
export async function pulse(X, now = Date.now()) {
  await story(X, now);
  await feed(X, now); // the hourly post, also when a restart moved the hour
  if (Math.random() < 1 / 6) await feed(X, now, true);
  const posts = await X.all(`SELECT p.id,p.by,p.x,p.t,u.name,(SELECT COUNT(*) FROM comments c WHERE c.post=p.id) n FROM posts p JOIN users u ON u.id=p.by WHERE p.id LIKE 'auto-%' AND u.ai>0 AND p.t>? ORDER BY p.t DESC LIMIT 40`, now - DAY); if (!posts.length) return;
  const here = new Set((await X.all(`SELECT id FROM users WHERE ai=2 AND status='accepted'`)).map(u => u.id)); let turn = await meta(X, 'turn', 0), order, round = -1;
  const member = () => { const r = Math.floor(turn / PEOPLE.length); if (r !== round) { round = r; order = PEOPLE.map(p => [hash(p.id + r), p]).sort((a, b) => a[0] - b[0]).map(x => x[1]); } const p = order[turn++ % PEOPLE.length]; return here.has(p.id) ? p : null; };
  // Newer posts get more attention
  const near = L => L[Math.floor(L.length * Math.random() ** 2)];
  for (let i = some(1.2); i > 0; i--) {
    const p = near(posts), ready = POSTS.find(a => 'auto-a-' + a.id === p.id), max = ready ? ready.com.length : hash(p.id) % 4; if (p.n >= max) continue;
    const c = ready ? BY.get(ready.com[p.n].by) || { id: ready.com[p.n].by } : member(); if (!c || c.id === p.by) continue;
    let x = ready?.com[p.n].x; if (!x) { const said = new Set((await X.all(`SELECT x FROM comments WHERE t>?`, now - 2 * DAY)).map(r => r.x)), L = reply(p, BY.get(p.by) || { name: p.name, city: '', industry: 'work' }, c).filter(x => !said.has(x)); if (!L.length || (!BY.has(p.by) && p.x.includes('?'))) continue; x = L[Math.floor(Math.random() * L.length)]; }
    await X.run(`INSERT OR IGNORE INTO comments VALUES (?,?,?,?,?)`, `${p.id}-${p.n}`, p.id, c.id, x, now); p.n++;
  }
  for (let i = some(5.5); i > 0; i--) { const c = member(), p = near(posts); if (c && c.id !== p.by) await X.run(`INSERT OR IGNORE INTO marks VALUES (?,?,'like')`, p.id, c.id); }
  await keep(X, 'turn', turn); await X.bump();
}

// A made-up deal between AI members, every two to three days at a random time. It says so in the notification, the post and the picture,
// never includes a real member and counts in no total.
const cash = n => n >= 1e9 ? `$${+(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${+(n / 1e6).toFixed(1)}M` : `$${num(n)}`;
export async function story(X, now = Date.now()) {
  if (!STORIES.length) return null;
  const s = await meta(X, 'story', { next: 0, used: [] }); if (now < s.next) return null;
  const st = STORIES.find(t => !s.used.includes(t.id)); if (!st) return null;
  const q = st.members.map(() => '?').join(','), us = Object.fromEntries((await X.all(`SELECT id,name FROM users WHERE ai>0 AND status='accepted' AND id IN (${q})`, ...st.members)).map(u => [u.id, u.name]));
  s.used.push(st.id); if (st.members.some(id => !us[id])) { await keep(X, 'story', s); return null; }
  s.next = now + Math.round((2 + Math.random()) * DAY); await keep(X, 'story', s);
  const id = 'story-' + st.id, names = st.members.map(m => us[m]), n = names.length;
  await X.run(`INSERT OR REPLACE INTO posts (id,by,k,c,x,photo,t) VALUES (?,?,'Story','feed',?,?,?)`, id, st.members[0], `Fictional story: ${st.title}\n\n${st.story}\n\nWith ${names.slice(0, -1).join(', ')} and ${names[n - 1]}. They are AI members, and this deal is made up.`, st.photo ? 'stories/' + st.id : 'members:' + st.members.join(','), now);
  const x = `Fictional story: ${names.slice(0, 2).map(first).join(n > 2 ? ', ' : ' and ')}${n > 2 ? ` and ${n - 2} more` : ''} AI members agree a ${cash(st.usd)} deal in ${st.place}`.replace(/^(Fictional story: \S+ and \S+) AI members/, '$1, both AI members,');
  for (const u of await X.all(`SELECT id FROM users WHERE status='accepted' AND ai=0`)) await X.run(`INSERT INTO notes (id,user,by,x,h,t) VALUES (?,?,?,?,?,?)`, X.rnd(), u.id, st.members[0], x, '#post-' + id, now);
  await X.bump(); return id;
}

// The same club without its labels, only for someone who has confirmed that they know. Changes only what this file wrote.
const both = (m, a, b = '0') => `The club has ${num(Number(a.replace(/,/g, '')) + Number(b.replace(/,/g, '')))} members.`;
export function unlabelled(out) {
  const total = x => x.replace(/The club has ([\d,]+) AI members\.$/, both).replace(/The club has ([\d,]+) members? and ([\d,]+) AI members, counted separately\.$/, both);
  out.dream = 1;
  for (const p of out.posts) {
    if (p.id.startsWith('auto-m-')) p.x = total(p.x.replace(/^(Meet .+?), an AI member\. /, '$1. ')); else if (p.id.startsWith('join-')) p.x = total(p.x);
    else if (p.k === 'Story' && p.id.startsWith('story-')) p.x = p.x.replace(/^Fictional story: /, '').replace(/ They are AI members, and this deal is made up\.$/, '');
  }
  for (const n of out.notes) if (n.h?.startsWith('#post-story-')) n.x = 'Deal: ' + n.x.replace(/^Fictional story: /, '').replace(', both AI members,', '').replace(' AI members agree', ' agree');
  return out;
}
