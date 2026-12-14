import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createReviewAudioCache} from '../src/english-review-audio.ts';
import {speechRecordingKey} from '../shared/english-audio.ts';

test('prepared review speech needs a single authenticated GET and repeated plays reuse the clip',async t=>{
  const item={cardId:'test-card',key:'term',part:'term' as const,text:'Let’s walk through it.'};
  const url='/api/english/speech/audio/'+createHash('sha256').update(speechRecordingKey(item.text,'bf_emma')).digest('hex');
  const fetch=t.mock.method(globalThis,'fetch',async (input:RequestInfo|URL,init?:RequestInit)=>{
    assert.equal(input,url);assert.equal(init?.method,undefined);
    return new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'audio/wav'}});
  });
  const cache=createReviewAudioCache(),signal=new AbortController().signal;
  try{
    const [first,other]=await Promise.all([cache.load(item,'bf_emma',signal),cache.load(item,'bf_emma',signal)]);
    assert.match(first.url,/^blob:/);assert.equal(other.url,first.url);
    assert.equal((await cache.load(item,'bf_emma',signal)).url,first.url);
    assert.equal(fetch.mock.callCount(),1);
  }finally{cache.dispose();}
});
