// One time, 25 Dec 2026: the four people Piyush named get The Founders' Table as their one circle.
// Usage: node place-founders.mjs <db> [go]. It approves nobody: for an applicant the circle is only kept ready.
import { DatabaseSync } from 'node:sqlite';
const d = new DatabaseSync(process.argv[2]), go = process.argv[3] === 'go', now = Date.now(); d.exec('PRAGMA busy_timeout=5000');
const all = d.prepare("SELECT id,name,status FROM users WHERE ai=0 AND role<>'admin' AND id<>'demo'").all();
const P = [/^Hector J Lebron$/, /^Samuel Reis$/, /^Shubham Soni$/, /^Brittani\b/].map(r => all.filter(u => r.test(u.name.trim()))), has = u => d.prepare('SELECT circle,state FROM access WHERE user=? ORDER BY circle').all(u.id).map(a => a.circle + ':' + a.state).join(' ');
const ok = d.prepare("SELECT 1 x FROM circles WHERE id='founders'").get() && P.every(l => l.length === 1 && ['applied', 'interview', 'accepted'].includes(l[0].status));
const show = t => console.log(t, P.map(l => l.map(u => [u.name, d.prepare('SELECT status FROM users WHERE id=?').get(u.id).status, has(u)])));
show('before'); if (!ok) { console.log('NOTHING CHANGED'); process.exit(2); } if (!go) { console.log('dry run'); process.exit(0); }
const admin = d.prepare("SELECT id FROM users WHERE role='admin'").get().id; d.exec('BEGIN IMMEDIATE');
for (const [u] of P) {
  const inn = u.status === 'accepted'; d.prepare("DELETE FROM access WHERE user=? AND circle<>'founders'").run(u.id);
  d.prepare("INSERT INTO access VALUES (?,'founders',?,0) ON CONFLICT (user,circle) DO UPDATE SET state=excluded.state").run(u.id, inn ? 'in' : 'set');
  if (inn) d.prepare("INSERT INTO notes (id,user,by,x,h,t) VALUES (?,?,?,'placed you in The Founders’ Table','#circle-founders',?)").run('place-' + u.id, u.id, admin, now);
  d.prepare("INSERT INTO log VALUES (?,NULL,'opened founders',?)").run(now, u.id);
}
d.exec("UPDATE meta SET v=v+1 WHERE k='rev'; COMMIT"); show('after');
