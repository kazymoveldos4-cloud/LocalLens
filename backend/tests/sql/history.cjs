const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createRequire}=require('node:module');
const root=path.resolve(__dirname,'../../..');let PGlite;try{({PGlite}=require('@electric-sql/pglite'));}catch{({PGlite}=createRequire(path.join(root,'.tools/sql-test.cjs'))('@electric-sql/pglite'));}
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',G='60000000-0000-4000-8000-000000000001',G2='60000000-0000-4000-8000-000000000002';
const temp=fs.mkdtempSync(path.join(root,'.tools/history-test-'));let db;
const auth=async id=>db.exec(`reset role;set role authenticated;select set_config('request.jwt.claim.sub','${id}',false)`);
const denied=async(fn,codes=['42501','23514','23503','23502','40001','22023'])=>assert.rejects(fn,e=>codes.includes(e.code));
(async()=>{try{db=new PGlite(temp);for(const f of ['backend/tests/sql/bootstrap.sql','backend/migrations/202611160001_stage1.sql','backend/migrations/202611230001_stage3.sql','backend/tests/sql/isolation.sql','backend/migrations/202611240001_stage4_history.sql']){const raw=fs.readFileSync(path.join(root,f));assert(!(raw[0]===239&&raw[1]===187&&raw[2]===191));assert(!raw.toString().includes('```'));await db.exec(raw.toString());}
 await auth(A);const c=(await db.query('insert into public.ai_conversations(user_id,title) values($1,$2) returning *',[A,'Private chat'])).rows[0];
 const answer={answer:'Қазақша жауап',place_ids:[],general_advice:[],clarification:null,plan:{title:'Plan',destination:'Japan',budget_note:'Unverified',transport_note:'Check transit',days:[{activities:[{period:'morning',description:'General activity',place_id:null}]}]},conversation_id:c.id,places:[],general_advice_verified:false};
 const claim=(g,v,regen=false,msg='Travel question')=>db.query('select public.ai_claim_generation($1,$2,$3,$4,$5)',[c.id,g,v,msg,regen]);
 const complete=(g,v,result=answer,regen=false,msg='Travel question')=>db.query('select public.ai_complete_generation($1,$2,$3,$4,$5::jsonb,$6)',[c.id,g,v,msg,JSON.stringify(result),regen]);
 await claim(G,0);await denied(()=>claim(G2,0),['40001']);await complete(G,0);
 let messages=(await db.query('select role,text,result,message_order from public.ai_messages where conversation_id=$1 order by message_order',[c.id])).rows;
 assert.deepEqual(messages.map(x=>x.role),['user','assistant']);assert.deepEqual(messages[1].result,answer);
 await denied(()=>complete(G,0),['40001']);
 await claim(G,1);await db.query('select public.ai_release_generation($1,$2)',[c.id,G]);assert.equal((await db.query('select count(*)::int n from public.ai_messages where conversation_id=$1',[c.id])).rows[0].n,2);
 await claim(G2,1);await denied(()=>complete(G,1),['40001']);await db.query('select public.ai_release_generation($1,$2)',[c.id,G]);assert.equal((await db.query('select generation_id from public.ai_conversations where id=$1',[c.id])).rows[0].generation_id,G2);
 await db.query('select public.ai_release_generation($1,$2)',[c.id,G2]);
 await claim(G,1,true);await denied(()=>complete(G,1,{...answer,answer:'Invalid'.repeat(2500)},true));
 assert.deepEqual((await db.query('select role,text,result,message_order from public.ai_messages where conversation_id=$1 order by message_order',[c.id])).rows,messages);
 await complete(G,1,{...answer,answer:'Жаңартылған жауап'},true);assert.equal((await db.query('select count(*)::int n from public.ai_messages where conversation_id=$1',[c.id])).rows[0].n,2);
 // Abandoned leases expire and an old stream cannot overwrite a newer one.
 await claim(G,2);await db.query("update public.ai_conversations set lease_until=now()-interval '1 second' where id=$1",[c.id]);await claim(G2,2);await denied(()=>complete(G,2),['40001']);await db.query('select public.ai_release_generation($1,$2)',[c.id,G2]);
 await denied(()=>db.query("insert into public.ai_messages(conversation_id,user_id,role,text,message_order) values($1,$2,'system','x',3)",[c.id,A]));
 await denied(()=>db.query("insert into public.ai_messages(conversation_id,user_id,role,text,message_order) values($1,$2,'user',$3,3)",[c.id,A,'x'.repeat(2001)]));
 await denied(()=>db.query('update public.ai_conversations set user_id=$1 where id=$2',[B,c.id]));
 await auth(B);assert.equal((await db.query('select * from public.ai_conversations where id=$1',[c.id])).rows.length,0);assert.equal((await db.query('select * from public.ai_messages where conversation_id=$1',[c.id])).rows.length,0);
 assert.equal((await db.query("update public.ai_conversations set title='Hacked' where id=$1 returning id",[c.id])).rows.length,0);assert.equal((await db.query('delete from public.ai_conversations where id=$1 returning id',[c.id])).rows.length,0);
 await denied(()=>claim(G,2),['42501']);await denied(()=>complete(G,2),['42501']);
 await denied(()=>db.query("insert into public.ai_messages(conversation_id,user_id,role,text,message_order) values($1,$2,'user','Foreign append',3)",[c.id,B]));
 await db.exec('reset role;set role anon');await denied(()=>db.query('select * from public.ai_conversations'),['42501']);await denied(()=>claim(G,2),['42501']);
 await db.exec('reset role');const funcs=(await db.query("select proname,prosecdef from pg_proc where proname in ('ai_claim_generation','ai_complete_generation','ai_release_generation')")).rows;assert.equal(funcs.length,3);assert(funcs.every(f=>f.prosecdef===false));
 await db.close();db=new PGlite(temp);await auth(A);assert.equal((await db.query('select text from public.ai_messages where conversation_id=$1 and role=$2',[c.id,'assistant'])).rows[0].text,'Жаңартылған жауап');
 const restored=(await db.query('select * from public.ai_conversations where id=$1',[c.id])).rows[0];assert.equal(restored.version,2);await db.query('delete from public.ai_conversations where id=$1',[c.id]);assert.equal((await db.query('select * from public.ai_messages where conversation_id=$1',[c.id])).rows.length,0);
 console.log('PASS: clean PostgreSQL migrations; persistent history survives database restart; atomic turn/regeneration rollback; cancel/release/expired lease; stale stream denied; A/B/anon RLS; role/size/FK/owner checks; cascade; SECURITY INVOKER. No real Supabase.');
}finally{if(db)await db.close();const resolved=fs.realpathSync(temp),allowed=fs.realpathSync(path.join(root,'.tools'))+path.sep;if(!resolved.startsWith(allowed)||!path.basename(resolved).startsWith('history-test-'))throw Error('Unsafe temporary cleanup path');fs.rmSync(resolved,{recursive:true,force:true});}})().catch(e=>{console.error(e.message,e.code);process.exitCode=1});
