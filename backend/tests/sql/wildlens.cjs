const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createRequire}=require('node:module');
const root=path.resolve(__dirname,'../../..');const {PGlite}=createRequire(path.join(root,'.tools/sql-test.cjs'))('@electric-sql/pglite');
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',P='10000000-0000-4000-8000-000000000001';
const result={confidence:'medium',needs_more_info:false,privacy_sensitive:false,observations:['Mountain'],hypotheses:[{name:'Test mountain',country:'Test',region:'Test',category:'nature',reasoning:'Test fixture',keywords:[],confidence:'medium'}],clarification:''};
(async()=>{const db=new PGlite();let checks=0;const check=fn=>{checks++;return fn();};const denied=async(fn,codes)=>{checks++;await assert.rejects(fn,e=>codes.includes(e.code));};
try{
 for(const f of ['backend/tests/sql/bootstrap.sql','backend/migrations/202611160001_stage1.sql','backend/migrations/202611230001_stage3.sql','backend/tests/sql/isolation.sql'])await db.exec(fs.readFileSync(path.join(root,f),'utf8'));
 // Preserve the reserved-table row before extension.
 await db.query('insert into public.wildlens_searches(user_id,external_processing_consent) values($1,true)',[A]);
 const raw=fs.readFileSync(path.join(root,'backend/migrations/202611300001_stage5_wildlens.sql'),'utf8');
 check(()=>assert(!raw.includes('```')));await db.exec(raw);
 check(()=>assert.equal((raw.match(/^--/gm)||[]).length>0,true));

 const auth=async id=>db.exec(`reset role;set role authenticated;select set_config('request.jwt.claim.sub','${id}',false)`);
 await auth(A);

 const insert=(owner=A,ids=[P],value=result,status='completed')=>db.query('insert into public.wildlens_searches(user_id,external_processing_consent,status,result,place_ids) values($1,true,$2,$3::jsonb,$4::uuid[]) returning id',[owner,status,JSON.stringify(value),ids]);
 const key=(await insert()).rows[0].id;
 check(()=>assert(key));
 const rows=await db.query('select * from public.wildlens_searches');
 check(()=>assert.equal(rows.rows.length,2));check(()=>assert(rows.rows.some(r=>r.status==='legacy')));
 await denied(()=>insert(B),['42501']);
 await denied(()=>insert(A,[P,P]),['23514']);
 await denied(()=>insert(A,['10000000-0000-4000-8000-000000000002']),['23514']);
 await denied(()=>insert(A,['99999999-0000-4000-8000-000000000001']),['23514']);
 await denied(()=>insert(A,[],{...result,coordinates:[0,0]}),['23514']);
 await denied(()=>insert(A,[],{...result,clarification:'x'.repeat(601)}),['23514']);
 await denied(()=>insert(A,[],{...result,privacy_sensitive:true}),['23514']);
 await denied(()=>insert(A,[],result,'legacy'),['23514','42501']);
 await denied(()=>insert(A,[],{...result,hypotheses:[]}),['23514']);
 const unknown={...result,confidence:'unknown',needs_more_info:true,hypotheses:[]};
 await denied(()=>insert(A,[P],unknown,'unknown'),['23514']);
 const unknownRow=await insert(A,[],unknown,'unknown');check(()=>assert(unknownRow.rows[0].id));
 await denied(()=>db.query('update public.wildlens_searches set user_id=$1 where id=$2',[B,key]),['42501']);
 await auth(B);
 const bobRead=await db.query('select * from public.wildlens_searches where id=$1',[key]);

 check(()=>assert.equal(bobRead.rows.length,0));
 const bobDelete=await db.query('delete from public.wildlens_searches where id=$1 returning id',[key]);check(()=>assert.equal(bobDelete.rows.length,0));
 await auth(A);assert.equal((await db.query('delete from public.wildlens_searches where id=$1 returning id',[key])).rows.length,1);checks++;
 await db.exec('reset role;set role anon');await denied(()=>db.query('select * from public.wildlens_searches'),['42501']);
 await denied(()=>insert(A),['42501']);
 await db.exec('reset role');const meta=(await db.query("select prosecdef,proconfig from pg_proc where proname='wildlens_validate_places'")).rows[0];
 check(()=>assert.equal(meta.prosecdef,false));check(()=>assert(meta.proconfig.includes('search_path=""')));
 assert.equal((await db.query("select relrowsecurity from pg_class where oid='public.wildlens_searches'::regclass")).rows[0].relrowsecurity,true);checks++;
 console.log(`PASS: ${checks} local SQL/RLS assertions; clean migration, legacy retention, A/B/anon, grants, UUID public catalog references, bounds, delete, SECURITY INVOKER. No real Supabase.`);
}finally{await db.close();}})().catch(e=>{console.error(e.message,e.code);process.exitCode=1});
