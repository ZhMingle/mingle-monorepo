import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {visitorWorkspace} from '../shared/visitor-workspace.ts';
import {learnerNotebook} from '../server/learner-notebook.ts';
// @ts-expect-error The deployed Worker is plain ESM.
import {createGateway} from '../hosting/gateway.mjs';

test('two browsers for one account share records; a second account and anonymous visitors stay isolated',async()=>{
  process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'clarity-learner-'));
  const gateway=createGateway({},visitorWorkspace);
  const env={CLARITY_BACKEND_ORIGIN:'https://backend.example',CLARITY_PROXY_KEY:'p'.repeat(48),CLARITY_OWNER_EMAIL:'owner@example.com'};
  let upstream=0;
  const original=globalThis.fetch;
  globalThis.fetch=async(url,options)=>{
    upstream++;
    const request=new Request(url,{...options,duplex:'half'} as RequestInit);
    const account=request.headers.get('X-Clarity-Learner');
    assert.match(account??'',/^[a-f0-9]{64}$/);
    assert.equal(request.headers.get('X-Clarity-Proxy-Key'),env.CLARITY_PROXY_KEY);
    assert.equal(request.headers.has('cookie'),false);
    return Response.json(learnerNotebook(account,new URL(request.url).pathname.split('/').at(-1)!,await request.json()));
  };
  async function call(id:string,action:string,input:object,origin='https://site.example'){
    const headers:Record<string,string>={origin,'content-type':'application/json','x-clarity-request':'1','x-clarity-learner':'a'.repeat(64)};
    if(id)headers['oai-authenticated-user-id']=id;
    return gateway.fetch(new Request('https://site.example/api/learner/'+action,{method:'POST',headers,body:JSON.stringify(input)}),env);
  }
  try{
    const word={kind:'word',label:'Recall',note:'remember'};
    assert.equal((await call('','save',word)).status,401);
    assert.equal((await call('alice','save',word,'https://other.example')).status,403);
    assert.equal(upstream,0);
    assert.equal((await call('alice','save',word)).status,200);
    await call('alice','save',{...word,label:'recall',note:''});
    await call('bob','save',{...word,note:'different'});
    await call('alice','review',{...word,reviewed:true});
    const list=async(id:string,kind:string)=>(await (await call(id,'list',{kind})).json()).entries;
    assert.deepEqual(await list('alice','word'),[{key:'recall',label:'Recall',note:'remember',reviewed:1}]);
    assert.deepEqual(await list('bob','word'),[{key:'recall',label:'Recall',note:'different',reviewed:0}]);
    await call('alice','save',{kind:'topic',label:'react.props',note:'My answer'});
    assert.equal((await list('alice','topic'))[0].note,'My answer');
    assert.deepEqual(await list('bob','topic'),[]);
    assert.throws(()=>learnerNotebook(undefined,'list',{kind:'word'}),/sign in/i);
  }finally{globalThis.fetch=original;}
});
