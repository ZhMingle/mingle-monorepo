import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer, type ServerResponse} from 'node:http';
import {once} from 'node:events';
import type {AddressInfo} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {BridgeEvents} from '../server/bridge-events.ts';
import {followJobs} from '../scripts/bridge-subscription.ts';

function deferred() {
  let resolve!:()=>void;
  const promise=new Promise<void>(r=>{resolve=r;});
  return {promise,resolve};
}

test('idle streams make no claims, wake two slots and drain queued work after reconnect', {timeout:12000}, async () => {
  const events=new BridgeEvents();
  const queued:number[]=[];
  let stream:ServerResponse|undefined;
  let subscriptions=0,claims=0;
  const server=createServer((req,res)=>{
    if(req.url==='/claim'){
      claims++;
      const job=queued.shift()??null;
      res.end(JSON.stringify({job,more:queued.length>0}));
      return;
    }
    subscriptions++;stream=res;
    events.subscribe(res,()=>queued.length>0);
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  const stop=new AbortController();
  const started:number[]=[];
  const release=new Map<number,()=>void>();
  const ready=deferred();
  let nextClaim=deferred();
  const listening=followJobs<number>(signal=>fetch(origin,{signal}),async()=>{
    return (await fetch(origin+'/claim')).json();
  },async job=>{
    started.push(job);
    const finished=deferred();
    release.set(job,finished.resolve);
    nextClaim.resolve();nextClaim=deferred();
    await finished.promise;
  },2,status=>{if(status==='connected')ready.resolve();},stop.signal);
  try {
    await ready.promise;
    await delay(2500);
    assert.equal(subscriptions,1);assert.equal(claims,0);
    const first=nextClaim.promise;
    queued.push(1,2,3);events.notify();
    await first;
    await nextClaim.promise;
    assert.deepEqual(started,[1,2]);assert.equal(claims,2);
    const third=nextClaim.promise;
    release.get(1)!();await third;
    assert.deepEqual(started,[1,2,3]);
    release.get(2)!();release.get(3)!();
    stream!.destroy();
    await once(stream!,'close');
    assert.equal(events.connected,false);
    queued.push(4); // No subscriber was present for this enqueue.
    const fourth=nextClaim.promise;
    await fourth;
    assert.equal(subscriptions,2);assert.equal(claims,4);
    assert.deepEqual(started,[1,2,3,4]);
  } finally {
    stop.abort();
    for(const resolve of release.values())resolve();
    await listening;
    server.closeAllConnections();
    await new Promise<void>(resolve=>server.close(()=>resolve()));
  }
});
