import test from 'node:test';
import assert from 'node:assert/strict';
import {waitForCodex} from '../src/codex-connection.ts';

const offline={available:false,provider:'Owner computer · Codex',message:'Offline'};
const online={...offline,available:true,message:'Connected'};

test('connection waits for availability and recovers from transient request failures',async()=>{
  let reads=0;
  const result=await waitForCodex(async signal=>{
    assert.equal(signal.aborted,false);
    reads++;
    if(reads===1)throw new Error('Network interrupted');
    return reads===2?offline:online;
  },new AbortController().signal,{intervalMs:1,timeoutMs:1000});
  assert.equal(result,online);assert.equal(reads,3);
});

test('an offline bridge never becomes a fabricated successful connection',async()=>{
  await assert.rejects(waitForCodex(async()=>offline,new AbortController().signal,{timeoutMs:25,intervalMs:5}),/timed out/);
});

test('failed checks preserve the real request error',async()=>{
  await assert.rejects(waitForCodex(async()=>{throw new Error('Sign in through your private Clarity Site.');},new AbortController().signal,{timeoutMs:25,intervalMs:5}),/Sign in through/);
});

test('cancelling interrupts pending polling and prevents additional requests',async()=>{
  const controller=new AbortController();let reads=0;
  const pending=waitForCodex(async()=>{reads++;return offline;},controller.signal,{intervalMs:10000});
  setTimeout(()=>controller.abort(new Error('Cancelled')),5);
  await assert.rejects(pending,/Cancelled/);assert.equal(reads,1);
});

test('connection deadline aborts the in-flight status request',async()=>{
  let aborted=false;
  await assert.rejects(waitForCodex(signal=>new Promise((_,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Request hung')),1000);
    signal.addEventListener('abort',()=>{aborted=true;clearTimeout(timer);reject(signal.reason);},{once:true});
  }),new AbortController().signal,{timeoutMs:25}),/timed out/);
  assert.equal(aborted,true);
});
