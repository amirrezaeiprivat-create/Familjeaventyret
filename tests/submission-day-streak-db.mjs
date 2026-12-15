// Run only against an in-memory PostgreSQL instance; set PGLITE_MODULE if needed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : '@electric-sql/pglite');
const db = new PGlite();
const sql = name => readFileSync(new URL('../supabase/'+name,import.meta.url),'utf8');
const read = async (q,args=[]) => (await db.query(q,args)).rows;
const exec = q => db.exec(q);
const first = async (q,args=[]) => Object.values((await read(q,args))[0])[0];
const [a,p,q,r,otherAdmin] = [1,2,3,4,5].map(n=>'00000000-0000-0000-0000-00000000000'+n);
const as = async (id, role='authenticated') => {
  await exec('reset role');
  await first("select set_config('request.jwt.claim.sub',$1,false)",[id]);
  await exec('set role '+role);
};
const decide = (id,decision='approved') => first('select public.decide_quest_submission($1,$2)',[id,decision]);
try {
  await exec("create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;");
  await exec(sql('schema.sql'));
  await exec(sql('migrations/20261118_creature_inventory.sql'));
  await exec(sql('migrations/20261122142030_admin_self_approval.sql'));
  await read('insert into auth.users(id) select unnest($1::uuid[])',[[a,p,q,r,otherAdmin]]);
  const family = await first("insert into families(name,created_by) values('Team A',$1) returning id",[a]);
  const other = await first("insert into families(name,created_by) values('Team B',$1) returning id",[otherAdmin]);
  await read("insert into family_members(family_id,user_id,display_name,role) values($1,$3,'Admin','admin'),($2,$7,'Other admin','admin'),($1,$4,'One','player'),($1,$5,'Two','player'),($1,$6,'Three','player')",[family,other,a,p,q,r,otherAdmin]);
  const put = async (user,at,kind='weekly',status='pending_approval',decisionAt=null)=>{
    const chore=await first("insert into chores(family_id,kind,title,created_by) values($1,$2,'Testchore',$3) returning id",[family,kind,a]);
    return first("insert into quest_submissions(family_id,chore_id,user_id,status,xp_reward,token_reward,submitted_at,decided_at) values($1,$2,$3,$4,20,10,$5,$6) returning id",[family,chore,user,status,at,decisionAt]);
  };
  const ss = user => read("select streak,streak_v2_best,last_streak_date::text as day,xp,tokens from family_members where family_id=$1 and user_id=$2",[family,user]).then(rows=>rows[0]);
  const expect = async(user,streak,day,best,approved) => assert.deepEqual(await ss(user),{streak,streak_v2_best:best,day,xp:approved*20,tokens:approved*10});
  const shield = user => first("insert into creature_effects(family_id,user_id,effect_key,uses_remaining) values($1,$2,'streak_shield_plus',2) returning id",[family,user]);
  const uses = id => first('select uses_remaining from creature_effects where id=$1',[id]);
  for(let n=1;n<=5;n++)await put(r,`2026-10-0${n}T19:00Z`,'weekly','approved',`2026-10-0${n}T20:00Z`);
  await read("update family_members set streak=2,last_streak_date='2026-10-24' where user_id=$1",[r]);
  const migration=sql('migrations/20261215161637_submission_day_streak.sql');
  await exec(migration);
  await expect(r,2,'2026-10-24',5,0);
  const road = await put(r,'2026-10-24T22:15:00Z'); // Sunday after DST local midnight, Saturday UTC.
  const sun = await put(p,'2026-12-13T22:59:00Z');
  const mon = await put(p,'2026-12-13T23:00:00Z'); // Monday in Stockholm, same UTC date.
  const same = await put(p,'2026-12-14T20:00:00Z');
  const bad = await put(p,'2026-12-15T20:00:00Z');
  const curse = await put(p,'2026-12-15T20:00:00Z','curse');
  const gap = await put(p,'2026-12-17T20:00:00Z');
  const qSun=await put(q,'2026-12-13T22:00:00Z'), qMon=await put(q,'2026-12-14T21:00:00Z'), qTue=await put(q,'2026-12-15T21:00:00Z');
  const qFri=await put(q,'2026-12-18T21:00:00Z'), qSat=await put(q,'2026-12-19T21:00:00Z');
  const power=await shield(q);
  const expired=await first("insert into creature_effects(family_id,user_id,effect_key,starts_at,expires_at) values($1,$2,'streak_shield',now()-interval '2 days',now()-interval '1 day') returning id",[family,p]);
  await as(otherAdmin);
  await assert.rejects(decide(mon),/Only a family admin/);
  await as(p);
  await assert.rejects(decide(mon),/Only a family admin/);
  await assert.rejects(read('select * from family_streak_private.days'),/permission denied/);
  await as(a,'anon');
  await assert.rejects(decide(mon),/permission denied/);
  await as(a);
  await decide(road); await expect(r,3,'2026-10-25',5,1);
  await decide(mon); await expect(p,1,'2026-12-14',1,1);
  await decide(sun); await expect(p,2,'2026-12-14',2,2);
  await decide(same); await expect(p,2,'2026-12-14',2,3);
  await assert.rejects(decide(same),/no longer pending/);
  await decide(bad,'rejected'); await decide(curse);
  await expect(p,2,'2026-12-14',2,3);
  await decide(gap); await expect(p,1,'2026-12-17',2,4);
  await decide(qSun); await decide(qTue); await decide(qMon);
  await expect(q,3,'2026-12-15',3,3);
  await decide(qFri); await expect(q,3,'2026-12-18',3,4);
  await decide(qSat); await expect(q,4,'2026-12-19',4,5);
  await exec('reset role');
  assert.equal(await uses(power),1);
  assert.equal(await uses(expired),1);
  await exec(migration);
  await expect(q,4,'2026-12-19',4,5);
  console.log('PASS Stockholm midnight and DST, reverse approvals, same day, retry, rejection, curse, legacy badge, protected gap, role and family authorization, and intact XP/coins');
} finally { await db.close(); }
