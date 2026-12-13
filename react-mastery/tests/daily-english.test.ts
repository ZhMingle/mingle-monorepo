import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {fsrs,createEmptyCard,Rating} from 'ts-fsrs';
// @ts-expect-error Worker modules run natively in the test.
import {createGateway} from '../hosting/gateway.mjs';

process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'clarity-daily-'));
const {dailyBrief,saveDaily,libraryCards,addMaterial,prepareDaily,fillDaily,changeMcpToken,mcpAccount,memberCardAction,reviewQueueFor,gradeReview,scheduleDatabase}=await import('../server/daily-english.ts');
const {nextLearningDay,processDailySubscription,dailySubscription}=await import('../server/daily-schedule.ts');
const account=(name:string)=>createHash('sha256').update(name).digest('hex');
const now=new Date('2026-10-10T06:30:00Z');
const zone='Pacific/Auckland';
function card(name:string,source='chat'){
  return {expression:name,term:name,source,kind:'expression',pronunciation:'',meaning:'核对一下',usage:'适用于讨论进度。',pitfall:'注意语序。',partOfSpeech:'phr.',
    chunk:{english:name,chinese:'核对一下'},examples:[{english:'Can we check in?',chinese:'我们能核对一下吗？'},{english:'Let’s check in later.',chinese:'我们晚些聊。'}],related:[],memory:{association:'想象和同事核对进度。',sound:'',parts:''}};
}
test('daily limit and learner material survive retries, midnight and overlap with manual cards',()=>{
  const alice=account('daily-a'),bob=account('daily-b');
  addMaterial(alice,['check in','CHECK IN','grab lunch']);
  const brief=dailyBrief(alice,zone,now);
  assert.deepEqual(brief.expressions,['check in','grab lunch']);
  assert.deepEqual(dailyBrief(bob,'UTC',now).expressions,[]);
  assert.equal(saveDaily(alice,{day:brief.day,cards:[card('another expression','spoken')]},now).added,0);
  assert.equal(saveDaily(alice,{day:brief.day,cards:[card('check in'),card('grab lunch')]},now).added,2);
  assert.equal(saveDaily(alice,{day:brief.day,cards:[card('check in')]},now).added,0);
  assert.equal(prepareDaily(alice,[card('my private phrase')]).queued,1);
  assert.equal(fillDaily(alice,zone,now).added,28);
  assert.equal(fillDaily(alice,zone,now).added,0);
  assert.equal(libraryCards(alice).length,30);
  assert.ok(libraryCards(alice).some(c=>c.term==='my private phrase'));
  assert.equal(libraryCards(bob).length,0);
  assert.ok(!libraryCards('owner').length);
  const next=new Date(nextLearningDay(zone,now));
  assert.throws(()=>saveDaily(alice,{day:brief.day,cards:[card('check in')]},next),/day changed/);
  assert.equal(fillDaily(alice,zone,next).added,30);
  assert.equal(new Set(libraryCards(alice).map(c=>c.term)).size,60);
  const id=libraryCards(alice)[0].id;
  assert.throws(()=>memberCardAction(bob,'update',{id,favorite:true}),/not found/i);
  assert.throws(()=>memberCardAction(bob,'delete',{id}),/not found/i);
  assert.throws(()=>gradeReview(bob,{id,revision:0,grade:'good'},next),/not found/i);
  memberCardAction(alice,'delete',{id});
  assert.equal(fillDaily(alice,zone,next).added,0);
});
test('FSRS answer, due time, retry and passive reads',()=>{
  for(const [name,rating] of [['again',Rating.Again],['good',Rating.Good]] as const){
    const user=account('grade-'+name),day=dailyBrief(user,zone,now).day;
    saveDaily(user,{day,cards:[card('pull it up','spoken')]},now);
    const first=reviewQueueFor(user,now).next!;
    assert.deepEqual(reviewQueueFor(user,now).next,first);
    assert.equal(gradeReview(user,{...first,grade:name},now).count,0);
    assert.equal(gradeReview(user,{...first,grade:name},now).count,0);
    const expected=fsrs().next(createEmptyCard(now),now,rating).card.due;
    assert.equal(reviewQueueFor(user,new Date(+expected-1)).count,0);
    assert.equal(reviewQueueFor(user,expected).next?.revision,1);
  }
});
test('background delivery works without a browser, respects opt-out and DST, and preserves the owner deck',async()=>{
  const user=account('offline');
  assert.equal(dailySubscription(user).enabled,false);
  dailySubscription(user,true,zone);
  scheduleDatabase().prepare('UPDATE daily_subscriptions SET wake=? WHERE account=?').run(+now,user);
  prepareDaily(user,[card('personal conversation')]);
  assert.equal(await processDailySubscription(now),true);
  assert.equal(await processDailySubscription(now),false);
  assert.equal(libraryCards(user).length,30);
  assert.ok(libraryCards(user).some(c=>c.term==='personal conversation'));
  assert.equal(libraryCards('owner').length,0);
  fillDaily('owner',zone,now);
  assert.equal(libraryCards('owner').length,30);
  assert.ok(!libraryCards('owner').some(c=>c.term==='personal conversation'));
  assert.equal(await processDailySubscription(new Date(nextLearningDay(zone,now))),true);
  assert.equal(libraryCards(user).length,60);
  dailySubscription(user,false);
  assert.equal(await processDailySubscription(new Date('2027-01-01')),false);
  for(const [date,hours] of [['2026-09-26T12:00:00Z',23],['2026-04-04T11:00:00Z',25]] as const){
    const start=new Date(date);
    assert.equal(nextLearningDay(zone,start)-+start,hours*3600000);
  }
});
test('owner interview generation resumes to exactly 30, honors opt-out and midnight, and preserves an explicit cancellation on restart',async()=>{
  const {generateInterviewBatch}=await import('../server/interview-english.ts');
  const {initializeDailySchedule}=await import('../server/daily-schedule.ts');
  const today=new Date('2026-12-01T00:00:00Z');
  const tomorrow=new Date(nextLearningDay(zone,today));
  const clock=()=>today;
  let sequence=0;
  const provider=async<T>()=>({cards:Array.from({length:5},()=>{
    const expression='Let me clarify point '+ ++sequence;
    return {expression,requestedInput:'',meaning:'我想澄清一点。',usage:'解释假设。',example:expression+'.',translation:'面试例句。',
      transfer:'In class, '+expression+'.',transferTranslation:'课堂例句。',practice:'举一个自己的例子。',memoryCue:'想象同学提问。',pitfall:'注意语气。'};
  })} as T);
  await assert.rejects(generateInterviewBatch(zone,()=>true,async()=>{throw Error('offline');},clock),/offline/);
  await generateInterviewBatch(zone,()=>false,provider,clock);
  let reads=0;
  await generateInterviewBatch(zone,()=>true,provider,()=>reads++?tomorrow:today);
  assert.equal(dailyBrief('owner',zone,today).added,0);
  for(let remaining=25;remaining>=0;remaining-=5){
    assert.equal(await generateInterviewBatch(zone,()=>true,provider,clock),remaining);
  }
  assert.equal(await generateInterviewBatch(zone,()=>true,async()=>{throw Error('already full');},clock),0);
  assert.equal(libraryCards('owner').filter(c=>c.speakingPrompt).length,30);
  assert.equal(libraryCards('owner')[0].examples.length,2);
  process.env.CLARITY_ENABLE_OWNER_INTERVIEW='1';
  try{
    initializeDailySchedule();
    assert.ok(dailySubscription('owner').enabled);
    dailySubscription('owner',false);
    initializeDailySchedule();
    assert.equal(dailySubscription('owner').enabled,false);
  }finally{delete process.env.CLARITY_ENABLE_OWNER_INTERVIEW;}
});
test('a returning bridge resumes unfinished owner delivery without reactivating a cancelled subscription',async()=>{
  const {resumeInterviewOnConnection}=await import('../server/daily-schedule.ts');
  const day=new Date('2027-03-01T00:00:00Z');
  const db=scheduleDatabase();
  dailySubscription('owner',true,zone);
  db.prepare("UPDATE daily_subscriptions SET wake=? WHERE account='owner'").run(+day);
  await assert.rejects(processDailySubscription(day,async()=>{throw Object.assign(Error('offline'),{status:503});}),/offline/);
  const scheduled=()=>Number(db.prepare("SELECT wake FROM daily_subscriptions WHERE account='owner'").get()?.wake);
  assert.equal(scheduled(),+day+15*60000);
  resumeInterviewOnConnection(day);
  assert.equal(scheduled(),+day);
  dailySubscription('owner',false);
  resumeInterviewOnConnection(day);
  assert.equal(dailySubscription('owner').enabled,false);
});
test('both MCP formats access the same scoped library and tokens rotate independently',async()=>{
  const gateway=createGateway({},{});
  const env={CLARITY_BACKEND_ORIGIN:'https://backend.example',CLARITY_PROXY_KEY:'p'.repeat(48),CLARITY_OWNER_EMAIL:'owner@example.test'};
  const base='https://site.example';
  const original=globalThis.fetch;
  const user=account('mcp-a'),other=account('mcp-b');
  const first=changeMcpToken(user,false).token!,second=changeMcpToken(other,false).token!;
  globalThis.fetch=async(url,init)=>{
    const endpoint=new URL(String(url)).pathname;
    const headers=new Headers(init?.headers);
    assert.equal(headers.get('x-clarity-proxy-key'),env.CLARITY_PROXY_KEY);
    assert.ok(!headers.has('authorization')&&!headers.has('cookie'));
    try{
      const principal=headers.has('x-clarity-mcp-token')?mcpAccount(headers.get('x-clarity-mcp-token')):headers.get('x-clarity-library')!;
      if(endpoint==='/api/english/export')return Response.json({cards:libraryCards(principal)});
      if(endpoint.endsWith('/material'))return Response.json(addMaterial(principal,JSON.parse(String(init?.body)).expressions));
      return Response.json(dailyBrief(principal,zone,now));
    }catch{return new Response('Unauthorized',{status:401});}
  };
  const call=(path:string,headers:Record<string,string>,method='tools/call',name='daily_brief',args={})=>gateway.fetch(new Request(base+path,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params:{name,arguments:args}})}),env);
  try{
    const token={authorization:'Bearer '+first},identity={'oai-authenticated-user-id':'mcp-a'};
    const config=await (await gateway.fetch(new Request(base+'/clarity-mcp.json'),env)).json();
    assert.equal(config.servers.clarity.url,base+'/clients/mcp');assert.equal(config.inputs[0].password,true);
    assert.match(await (await gateway.fetch(new Request(base+'/clarity-codex.toml'),env)).text(),/bearer_token_env_var = "CLARITY_MCP_TOKEN"/);
    assert.equal((await call('/clients/mcp',identity)).status,401);
    assert.equal((await call('/mcp',token)).status,401);
    assert.ok((await (await call('/mcp',{},'tools/list')).json()).result.tools.some((t:{name:string})=>t.name==='prepare_cards'));
    assert.equal((await call('/mcp',identity,'tools/call','collect_expressions',{expressions:['pass it on']})).status,200);
    const brief=async(bearer:string)=>JSON.parse((await (await call('/clients/mcp',{authorization:'Bearer '+bearer})).json()).result.content[0].text);
    assert.deepEqual((await brief(first)).expressions,['pass it on']);
    assert.deepEqual((await brief(second)).expressions,[]);
    const rotated=changeMcpToken(user,false).token!;
    assert.equal((await call('/clients/mcp',token)).status,401);
    assert.equal((await brief(rotated)).expressions.length,1);
    changeMcpToken(user,true);
    assert.equal((await call('/clients/mcp',{authorization:'Bearer '+rotated})).status,401);
    assert.deepEqual((await brief(second)).expressions,[]);
    assert.deepEqual((await (await gateway.fetch(new Request(base+'/api/english/export',{headers:{...identity,'x-clarity-library':'owner'}}),env)).json()).cards,[]);
  }finally{globalThis.fetch=original;}
});
