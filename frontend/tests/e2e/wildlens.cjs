// All Auth, AI, catalog/history/trip responses here are explicit test fixtures.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
process.chdir(path.resolve(__dirname,'../../..'));
const {chromium}=require(process.env.LOCALLENS_PLAYWRIGHT_PATH||path.resolve('.tools/node_modules/playwright'));
const k=JSON.parse(fs.readFileSync('frontend/src/locales/kk.json')),w=k.wildlens5;
const data=JSON.parse(fs.readFileSync('backend/data/places.v1.json')),place=data.places[0];
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',T='30000000-0000-4000-8000-000000000001';
const user=id=>({id,aud:'authenticated',role:'authenticated',email:'wildlens-'+(id===A?'a':'b')+'@example.test',email_confirmed_at:'2026-01-01T00:00:00Z',created_at:'2026-01-01T00:00:00Z',app_metadata:{provider:'email',providers:['email']},user_metadata:{},identities:[]});
const token=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url'),'test-only'].join('.');
const session=id=>({access_token:token(id),refresh_token:'test-only',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user:user(id)});
let history=[],saved=[],trips=[],mode='ok',analysisCalls=0,tripWrites=0;
const result={id:A,created_at:'2026-11-30T00:00:00Z',status:'completed',result:{confidence:'medium',needs_more_info:false,privacy_sensitive:false,observations:['Суретте тау көрінеді.'],clarification:'',hypotheses:[{name:place.name,country:place.country,region:place.city||'',reasoning:'Тестілік AI болжамы.',category:'nature',keywords:[],confidence:'medium'}]},place_ids:[place.id],places:[place]};
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://127.0.0.1'),root=path.resolve('frontend/dist');
 let file=path.resolve(root,'.'+u.pathname);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())file=path.join(root,'index.html');
 const ext=path.extname(file);res.writeHead(200,{'content-type':({'.js':'text/javascript','.css':'text/css','.png':'image/jpeg','.jpg':'image/jpeg','.svg':'image/svg+xml'})[ext]||'text/html','content-security-policy':JSON.parse(fs.readFileSync('frontend/src-tauri/tauri.conf.json')).app.security.csp});res.end(fs.readFileSync(file));
});
(async()=>{await new Promise(r=>server.listen(18051,'127.0.0.1',r));const browser=await chromium.launch({channel:'msedge',headless:true});const checks=[];
try{const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'}),page=await context.newPage(),errors=[],violations=[];
page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));
await page.exposeFunction('captureViolation',e=>violations.push(e));await page.addInitScript(()=>document.addEventListener('securitypolicyviolation',e=>window.captureViolation(e.blockedURI)));
await page.route('**/*',async route=>{
 const req=route.request(),u=new URL(req.url()),r=u.pathname,m=req.method();
 if(u.hostname.endsWith('kaspersky-labs.com'))return route.abort();
 const h={'access-control-allow-origin':'http://127.0.0.1:18051','access-control-allow-headers':'authorization,apikey,content-type,x-client-info,x-supabase-api-version,x-ai-consent,x-wildlens-hint','access-control-allow-methods':'GET,POST,PUT,DELETE,OPTIONS'};
 const send=(data,status=200)=>route.fulfill({status,headers:h,json:data});
 if(u.hostname==='tiles.openfreemap.org')return send({version:8,sources:{},layers:[{id:'base',type:'background',paint:{'background-color':'#e8f0eb'}}]});
 if(u.port==='18051')return route.continue();
 if(m==='OPTIONS')return route.fulfill({status:204,headers:h});
 if(r.startsWith('/auth/v1/')){
  if(r.endsWith('/token'))return send(session(req.postDataJSON()?.email?.includes('-b@')?B:A));
  if(r.endsWith('/logout'))return send({});
  if(r.endsWith('/user')){let id=A;try{id=JSON.parse(Buffer.from(req.headers()['authorization'].split(' ')[1].split('.')[1],'base64url')).sub;}catch{}return send(user(id));}
 }
 if(r.startsWith('/api/')){
  const auth=req.headers()['authorization']||'';let who=null;try{who=JSON.parse(Buffer.from(auth.split(' ')[1].split('.')[1],'base64url')).sub;}catch{}
  if(r==='/api/health')return send({status:'ok',supabase_configured:true});
  if(r==='/api/ai/status')return send({configured:false});
  if(r==='/api/profile')return send({id:A,email:user(A).email,display_name:'Test',saved_places_count:saved.length,trips_count:trips.length});
  if(r==='/api/categories')return send(data.categories);
  if(r==='/api/places')return send({places:[place],source:'supabase'});
  if(r==='/api/saved' && m==='GET')return send({places:saved,events:[]});
  if(r==='/api/saved' && m==='POST'){saved=[{id:T,place_id:place.id,place,created_at:result.created_at}];return send(saved[0],201);}
  if(r==='/api/saved/places/'+place.id && m==='DELETE'){saved=[];return route.fulfill({status:204,headers:h});}
  if(r==='/api/trips' && m==='GET')return send({trips});
  if((r==='/api/trips'&&m==='POST')||(r==='/api/trips/'+T&&m==='PUT')){tripWrites++;const body=req.postDataJSON();trips=[{id:T,version:tripWrites,title:body.title,days:body.days,destination_country:body.destination_country||null,destination_city:body.destination_city||null,start_date:null,end_date:null,created_at:result.created_at}];return send(trips[0],m==='POST'?201:200);}
  if(r==='/api/trips/'+T)return send(trips[0]);
  if(r==='/api/wildlens/status')return send({configured:mode!=='disabled',live_connection_tested:false});
  if(r==='/api/wildlens/catalog-search')return send({mode:'manual_catalog_search',places:[place]});
  if(r==='/api/wildlens/searches'&&m==='GET')return send({searches:(who===A?history:[]).map(x=>({id:x.id,created_at:x.created_at,status:x.status}))});
  if(r==='/api/wildlens/searches'&&m==='POST'){
   analysisCalls++;assert.equal(req.headers()['x-ai-consent'],'true');assert(req.postDataBuffer().length>0);
   if(mode==='slow')await new Promise(r=>setTimeout(r,2500));
   if(mode==='error')return send({detail:'INTERNAL_SECRET_MUST_NOT_RENDER'},503);
   if(mode==='slow')return send(result,201);
   history=[result];return send(result,201);
  }
  if(r==='/api/wildlens/searches/'+A&&m==='GET')return send(history[0]);
  if(r==='/api/wildlens/searches/'+A&&m==='DELETE'){history=[];return route.fulfill({status:204,headers:h});}
 }
 throw Error('Unexpected network operation '+u.origin+r);
});
async function login(id){await page.goto('http://127.0.0.1:18051/login');await page.getByLabel(k.account.email,{exact:true}).fill(user(id).email);await page.getByLabel(k.account.password,{exact:true}).fill('test-only-password');await page.locator('form').getByRole('button',{name:k.account.login,exact:true}).click();await page.waitForURL('**/profile');}
await login(A);await page.goto('http://127.0.0.1:18051/wildlens');await page.getByRole('heading',{name:'WildLens',exact:true}).waitFor();
await page.screenshot({path:'docs/previews/stage5-wildlens-empty.png',fullPage:true});
const photos=JSON.parse(fs.readFileSync('frontend/src/shared/data/catalogPhotos.json'));
const png=fs.readFileSync(path.resolve('frontend/public','.'+photos[place.id].image));
const file={name:'explicit-test-fixture.jpg',mimeType:'image/jpeg',buffer:png};
await page.locator('input[type=file]').setInputFiles(file);await page.getByAltText(k.featurePages.preview,{exact:true}).waitFor();checks.push('file picker and preview');
await page.getByLabel(k.featurePages.removeImage,{exact:true}).click();await page.getByAltText(k.featurePages.preview,{exact:true}).waitFor({state:'detached'});
await page.locator('.feature-dropzone').evaluate((el,bytes)=>{const dt=new DataTransfer();dt.items.add(new File([new Uint8Array(bytes)],'drop.jpg',{type:'image/jpeg'}));el.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));},[...png]);await page.getByAltText(k.featurePages.preview,{exact:true}).waitFor();checks.push('drag/drop');
await page.getByLabel(k.featurePages.removeImage,{exact:true}).click();
await page.locator('.feature-dropzone').evaluate((el,bytes)=>{const dt=new DataTransfer();dt.items.add(new File([new Uint8Array(bytes)],'paste.jpg',{type:'image/jpeg'}));el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));},[...png]);await page.getByAltText(k.featurePages.preview,{exact:true}).waitFor();checks.push('clipboard paste and replacement');
await page.locator('.feature-upload-panel input[type=checkbox]').check();await page.getByLabel(w.hint,{exact:true}).fill('Тау');
await page.getByRole('button',{name:k.featurePages.analyze,exact:true}).click();await page.getByRole('heading',{name:w.hypotheses,exact:true}).waitFor();
await page.locator('.wildlens-history li').waitFor();await page.locator('.maplibregl-marker').first().waitFor();checks.push('analysis loading/result/history/catalog marker');
assert.equal(tripWrites,0);await page.locator('.feature-wild-results .feature-save').click();await page.waitForFunction(()=>document.querySelector('.feature-wild-results .feature-save')?.getAttribute('aria-pressed')==='true');assert.equal(saved.length,1);checks.push('cloud saved place');
await page.getByRole('button',{name:k.guide4.addTrip,exact:true}).click();assert.equal(tripWrites,0);await page.getByLabel(w.confirm,{exact:true}).check();await page.getByRole('button',{name:k.guide4.confirmAdd,exact:true}).click();await page.getByRole('link',{name:k.guide4.openPlanner,exact:true}).waitFor();assert.equal(tripWrites,1);checks.push('confirmed new trip');
// Existing route, another day: retain first stop and append once.
trips[0].days.push({stops:[]});await page.reload();await page.getByRole('button',{name:w.open,exact:true}).click();await page.getByRole('heading',{name:w.hypotheses,exact:true}).waitFor();
await page.getByRole('button',{name:k.guide4.addTrip,exact:true}).click();await page.getByLabel(k.guide4.chooseTrip,{exact:true}).selectOption(T);await page.getByLabel(k.guide4.chooseDay,{exact:true}).selectOption('1');await page.getByLabel(w.confirm,{exact:true}).check();await page.getByRole('button',{name:k.guide4.confirmAdd,exact:true}).click();await page.getByRole('link',{name:k.guide4.openPlanner,exact:true}).waitFor();assert.equal(tripWrites,2);assert.equal(trips[0].days[1].stops[0].place_id,place.id);checks.push('confirmed existing trip/day');
await page.reload();await page.getByRole('button',{name:w.open,exact:true}).click();await page.getByRole('heading',{name:w.hypotheses,exact:true}).waitFor();checks.push('history restored after reload');
await page.getByRole('button',{name:w.delete,exact:true}).click();await page.getByText(w.emptyHistory,{exact:true}).waitFor();checks.push('delete history');
mode='error';await page.locator('input[type=file]').setInputFiles(file);await page.locator('.feature-upload-panel input[type=checkbox]').check();await page.getByRole('button',{name:k.featurePages.analyze,exact:true}).click();await page.getByRole('alert').filter({hasText:w.unavailable}).waitFor();assert(!(await page.content()).includes('INTERNAL_SECRET_MUST_NOT_RENDER'));checks.push('localized unavailable error');
mode='slow';await page.getByRole('button',{name:w.retry,exact:true}).click();await page.getByRole('button',{name:w.cancel,exact:true}).click();await page.getByRole('alert').filter({hasText:w.cancelled}).waitFor();checks.push('abort in flight');
await page.getByLabel(w.hint,{exact:true}).fill('Japan');await page.getByRole('button',{name:w.manual,exact:true}).click();await page.getByText(w.manualNotice,{exact:true}).waitFor();checks.push('explicit manual catalog search');
for(const width of [1440,390]){await page.setViewportSize({width,height:1000});await page.screenshot({path:`docs/previews/stage5-wildlens-${width}.png`,fullPage:true});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
checks.push('responsive 1440/390 and screenshots');
mode='disabled';await page.reload();await page.getByRole('status').filter({hasText:w.unavailable}).waitFor();assert(await page.getByRole('button',{name:k.featurePages.analyze,exact:true}).isDisabled());checks.push('unconfigured multimodal model disabled');
history=[result];await page.goto('http://127.0.0.1:18051/profile');await page.getByRole('button',{name:k.account.logout,exact:true}).click();await page.getByRole('heading',{name:k.account.authRequired,exact:true}).waitFor();await login(B);await page.goto('http://127.0.0.1:18051/wildlens');await page.getByText(w.emptyHistory,{exact:true}).waitFor();assert.equal(await page.locator('.wildlens-history li').count(),0);checks.push('account switch clears A history and private UI');
assert.equal(errors.length,0,JSON.stringify(errors));assert.equal(violations.length,0,JSON.stringify(violations));
console.log('PASS: '+checks.length+' browser fixture scenarios; no JS/CSP errors. Gemini requests=0.');
fs.writeFileSync('docs/verification/stage5-browser.json',JSON.stringify({date:'2026-11-30',mode:'mock Auth/API/Gemini, production bundle, real browser; not native',checks,analysisCalls,realGeminiCalls:0,errors,violations},null,2));
}finally{await browser.close();await new Promise(r=>server.close(r));}})().catch(e=>{console.error(e.stack);process.exitCode=1;server.close();});
