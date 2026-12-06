// Run with PGLite locally, never against the live database.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const {PGlite}=await import(process.env.PGLITE_MODULE?pathToFileURL(process.env.PGLITE_MODULE).href:'@electric-sql/pglite');
const db=new PGlite();
const sql=relative=>readFileSync(new URL('../supabase/'+relative,import.meta.url),'utf8');
const read=async(query,args=[])=> (await db.query(query,args)).rows;
const exec=query=>db.exec(query);
const ids=['1','2','3'].map(n=>'00000000-0000-0000-0000-00000000000'+n);
const [a,b,c]=ids;
const as=async(role,id='')=>{
  await exec('reset role');
  await read("select set_config('request.jwt.claim.sub',$1,false)",[id]);
  await exec('set role '+role);
};
const selectAvatar=(family,avatar)=>read('select public.set_my_player_avatar($1,$2) avatar',[family,avatar]);
try{
  await exec("create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;");
  await exec(sql('schema.sql'));
  const migration=sql('migrations/20261206194000_player_avatars.sql');
  await exec(migration);
  await exec(migration);
  await read('insert into auth.users(id) values($1),($2),($3)',ids);
  const [familyA,familyB]=(await read("insert into families(name,created_by) values('Team A',$1),('Team B',$2) returning id",[a,c])).map(row=>row.id);
  await read("insert into family_members(family_id,user_id,display_name,role) values($1,$3,'Admin A','admin'),($1,$4,'Spelare A','player'),($2,$5,'Admin B','admin')",[familyA,familyB,a,b,c]);
  await as('authenticated',b);
  const art=readFileSync(new URL('../player-avatars.js',import.meta.url),'utf8');
  const choices=vm.runInNewContext(art+';Object.keys(playerAvatars)',{window:{}});
  assert.equal(choices.length,24);
  for(const key of choices)assert.deepEqual(await selectAvatar(familyA,key),[{avatar:key}]);
  assert.deepEqual(await selectAvatar(familyA,'fox'),[{avatar:'fox'}]);
  await assert.rejects(selectAvatar(familyB,'robot'),/Bara aktiva familjemedlemmar/);
  await assert.rejects(selectAvatar(familyA,'anything-else'),/giltig avatar/);
  await assert.rejects(selectAvatar(familyA,null),/giltig avatar/);
  await as('authenticated',a);
  assert.deepEqual(await selectAvatar(familyA,'owl'),[{avatar:'owl'}]);
  assert.deepEqual(await read('select avatar_key from family_members where family_id=$1 order by user_id',[familyA]),[{avatar_key:'owl'},{avatar_key:'fox'}]);
  assert.deepEqual(await read('select avatar_key from family_members where family_id=$1',[familyB]),[]);
  await as('anon');
  await assert.rejects(selectAvatar(familyA,'robot'),/permission denied/);
  await exec('reset role');
  await read('update family_members set is_active=false where user_id=$1',[b]);
  await as('authenticated',b);
  await assert.rejects(selectAvatar(familyA,'robot'),/Bara aktiva familjemedlemmar/);
  console.log('Passed: avatar migration, role isolation, defaults, valid options, and anonymous/inactive denial.');
}finally{await db.close();}
