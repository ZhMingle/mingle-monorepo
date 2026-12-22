import test from 'node:test';
import assert from 'node:assert/strict';
import {visitorBootstrap,visitorOverview,visitorWorkspace} from '../shared/visitor-workspace.ts';
import {learningPaths} from '../shared/paths.ts';
import {gzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
// @ts-expect-error The Worker is plain ESM, shared by local and hosted checks.
import {createGateway} from '../hosting/gateway.mjs';

const env = {CLARITY_OWNER_EMAIL:'owner@example.com',CLARITY_PROXY_KEY:'p'.repeat(48),CLARITY_BACKEND_ORIGIN:'https://backend.example.com'};
const owner = {'oai-authenticated-user-id':'owner-id','oai-authenticated-user-email':'owner@example.com'};
const assets = {'/index.html':{type:'text/html; charset=utf-8',body:Buffer.from('<div id="root"></div><script src="/assets/original-app.js"></script>').toString('base64')},'/assets/original-app.js':{type:'text/javascript',body:Buffer.from('original App').toString('base64')}};
const gateway = createGateway(assets,visitorWorkspace);
const req = (path:string,headers:Record<string,string>={},post=false) => new Request(`https://site.example.com${path}`,{method:post?'POST':'GET',headers:post?{...headers,Origin:'https://site.example.com','X-Clarity-Request':'1','Content-Type':'application/json'}:headers,body:post?'{}':undefined});

test('visitor bootstrap contains authored lessons and no personal learning records or AI results',()=>{
  const value=visitorBootstrap();
  assert.equal(value.storage,'browser');assert.equal(value.lessons.length,6);
  assert.deepEqual(value.sessions,[]);assert.deepEqual(value.progress,[]);assert.equal(value.connection.available,false);
  assert.ok(value.lessons.every(lesson=>!('prediction' in lesson)));
  const progress=visitorOverview();
  assert.equal(Object.keys(progress.paths).length,learningPaths.length);assert.equal(progress.overall.totalTopics,837);assert.equal(progress.overall.completedChecks,0);
});

test('owner and visitor receive byte-identical original frontend assets and shared route links',async()=>{
  for(const path of ['/',...learningPaths.map(path=>`/#roadmap/${path.id}`),'/assets/original-app.js']){
    const guest=await gateway.fetch(req(path),env),personal=await gateway.fetch(req(path,owner),env);
    assert.equal(guest.status,200);assert.equal(await guest.text(),await personal.text());
    assert.equal(guest.headers.get('cache-control'),'private, no-store');
  }
});

test('the hosted app permits only its own connections and the desktop lyrics endpoint',async()=>{
  const response:Response=await gateway.fetch(req('/'),env);
  const policy=response.headers.get('content-security-policy')?.split(';').map(value=>value.trim());
  assert.equal(policy?.find(value=>value.startsWith('connect-src ')), "connect-src 'self' ws://127.0.0.1:43179/clarity-review/");
});

test('packed app assets are decoded before Sites can normalize response headers',async()=>{
  const original='<div id="root">Original Clarity app</div>';
  const packed=createGateway({'/index.html':{type:'text/html; charset=utf-8',encoding:'gzip',body:gzipSync(original).toString('base64')}},visitorWorkspace);
  const response=await packed.fetch(req('/'),env);
  assert.equal(response.headers.has('content-encoding'),false);
  assert.equal(await response.text(),original);
  assert.equal((await packed.fetch(new Request('https://site.example.com/',{method:'HEAD'}),env)).body,null);
});

test('the standalone Windows player downloads without a bridge or owner account',async()=>{
  const path='/Clarity-Float.exe';
  const bytes=Buffer.from([77,90,0,255]);
  const site=createGateway({[path]:{type:'application/octet-stream',encoding:'gzip',body:gzipSync(bytes).toString('base64')}},visitorWorkspace);
  const visitors:Record<string,string>[]=[{},{'oai-authenticated-user-id':'member'},owner];
  for(const headers of visitors){
    const response=await site.fetch(req(path,headers),{});
    assert.equal(response.status,200);
    assert.equal(response.headers.get('content-disposition'),'attachment; filename="Clarity-Float.exe"');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes);
  }
});

test('the local connector downloads unchanged as an attachment without exposing private bridge data',async()=>{
  const script=readFileSync(new URL('../public/Connect-Clarity-Codex.cmd',import.meta.url),'utf8');
  const download=createGateway({'/Connect-Clarity-Codex.cmd':{type:'application/octet-stream',encoding:'gzip',body:gzipSync(script).toString('base64')}},visitorWorkspace);
  for(const headers of [{},owner]){
    const response=await download.fetch(req('/Connect-Clarity-Codex.cmd',headers),env);
    assert.equal(response.status,200);
    assert.equal(response.headers.get('content-type'),'application/octet-stream');
    assert.equal(response.headers.get('content-disposition'),'attachment; filename="Connect-Clarity-Codex.cmd"');
    assert.equal(await response.text(),script);
  }
  assert.equal((await download.fetch(new Request('https://site.example.com/Connect-Clarity-Codex.cmd',{method:'HEAD'}),env)).body,null);
  assert.ok(!script.includes('cloud-bridge.json'));
  assert.ok(!script.includes('Invoke-Expression'));
});

test('visitors browse the original app data endpoints without reaching personal storage',async()=>{
  const original=globalThis.fetch;let calls=0;
  globalThis.fetch=async()=>{calls++;throw new Error('Must not reach the personal backend');};
  try{
    const identities:Record<string,string>[]=[{},{'oai-authenticated-user-id':'other','oai-authenticated-user-email':'other@example.com'},{'oai-authenticated-user-email':'owner@example.com'}];
    for(const headers of identities){
      assert.deepEqual((await (await gateway.fetch(req('/api/bootstrap',headers),env)).json()).sessions,[]);
      if(!headers['oai-authenticated-user-id'])assert.deepEqual(await (await gateway.fetch(req('/api/english',headers),env)).json(),{cards:[]});
      assert.equal((await gateway.fetch(req('/api/study/overview',headers,true),env)).status,200);
      assert.deepEqual(await (await gateway.fetch(req('/api/study/open',headers,true),env)).json(),{session:null,visitor:true});
      assert.deepEqual(await (await gateway.fetch(req('/api/study/latest',headers,true),env)).json(),{session:null,visitor:true});
      for(const path of ['/api/export','/api/session?id=private','/api/study/draft','/api/english/enrich','/api/runtime','/api/codex/mac/pair']) assert.equal((await gateway.fetch(req(path,headers),env)).status,401,path);
    }
    assert.equal(calls,0);
    assert.equal((await gateway.fetch(new Request('https://site.example.com/api/study/overview',{method:'POST'}),env)).status,403);
  }finally{globalThis.fetch=original;}
});

test('verified owner retains private data access and bridge credentials are stripped',async()=>{
  const original=globalThis.fetch;let forwarded:Headers|undefined;
  globalThis.fetch=async(_url,options)=>{forwarded=new Headers(options?.headers);return new Response('{"private":true}',{headers:{'set-cookie':'private=value'}});};
  try{
    const result=await gateway.fetch(req('/api/bootstrap',{...owner,cookie:'private',authorization:'Bearer visitor','x-clarity-bridge-key':'forged'}),env);
    assert.deepEqual(await result.json(),{private:true});assert.equal(forwarded?.get('x-clarity-proxy-key'),env.CLARITY_PROXY_KEY);
    for(const key of ['cookie','authorization','oai-authenticated-user-id','x-clarity-bridge-key'])assert.equal(forwarded?.has(key),false);
    assert.equal(result.headers.has('set-cookie'),false);
    for(const path of ['/api/bridge/claim','/api/bridge/mac/redeem','/api/admin/migrate','/api/%61dmin/migrate','/healthz'])assert.equal((await gateway.fetch(req(path,owner),env)).status,404);
  }finally{globalThis.fetch=original;}
});

test('speech outages from older services never send operator instructions to open tabs',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json({error:'Run Start.bat on your computer.'},{status:503}));
  for(const language of ['zh','en']){
    const response=await gateway.fetch(req('/api/english/speech',{...owner,'x-clarity-language':language},true),env);
    assert.equal(response.status,503);
    const {error}=await response.json();
    assert.doesNotMatch(error,/Start\.(bat|ps1)|computer/i);
    assert.match(error,language==='zh'?/已有录音/:/Saved recordings/);
  }
});

test('learner interfaces must not ask users to run the local project launcher',()=>{
  for(const file of ['src/EnglishAudioButton.tsx','src/ReviewLyrics.tsx','src/api.ts','src/CodexConnection.tsx','shared/locales/ui-zh.ts','server/english-audio.ts']){
    assert.doesNotMatch(readFileSync(new URL('../'+file,import.meta.url),'utf8'),/\bstart\.(bat|ps1)\b/i,file);
  }
});

test('sign-in returns to the same application without a separate workspace URL',async()=>{
  assert.equal((await gateway.fetch(req('/?workspace=1'),env)).headers.get('location'),'https://site.example.com/signin-with-chatgpt?return_to=%2F');
  assert.equal((await gateway.fetch(req('/?workspace=1',owner),env)).headers.get('location'),'https://site.example.com/');
});

test('only the owner can read bridge status and the response excludes learning records',async()=>{
  const original=globalThis.fetch;
  const connection={available:true,provider:'Owner computer · Codex',message:'Connected'};
  let reads=0;
  globalThis.fetch=async url=>{
    reads++;
    assert.equal(String(url),'https://backend.example.com/api/bootstrap');
    return Response.json({sessions:[{id:'private'}],connection});
  };
  try {
    assert.equal((await gateway.fetch(req('/api/codex/status'),env)).status,401);
    assert.equal(reads,0);
    const response=await gateway.fetch(req('/api/codex/status',owner),env);
    assert.deepEqual(await response.json(),connection);
    assert.equal(reads,1);
  } finally {globalThis.fetch=original;}
});
