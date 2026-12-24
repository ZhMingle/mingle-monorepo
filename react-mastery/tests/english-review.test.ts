import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewFromLine,reviewQueue,reviewPosition,reviewScope,saveReviewPosition} from '../src/english-review.ts';
import type {EnglishCard} from '../shared/english.ts';
test('positions follow card identity across reorder and remain isolated by view and search',t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  let value='{';
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>value,setItem:(_:string,v:string)=>{value=v;}}});
  t.after(()=>{if(original)Object.defineProperty(globalThis,'localStorage',original);else Reflect.deleteProperty(globalThis,'localStorage');});
  const cards=[{id:'a',term:'One',examples:[]},{id:'b',term:'Two',examples:[{english:'Sentence.'}]}] as EnglishCard[];
  assert.equal(reviewPosition('all',cards),undefined);
  saveReviewPosition('all','b',1);
  saveReviewPosition(reviewScope('all',' private '),'a',0);
  assert.equal(reviewPosition('favorite',cards),undefined);
  assert.deepEqual(reviewPosition(reviewScope('all','PRIVATE'),cards),{index:0,line:0});
  assert.deepEqual(reviewPosition('all',cards.slice().reverse()),{index:0,line:1});
  assert.equal(reviewPosition('all',cards.slice(0,1)),undefined);
  cards[1].examples=[];
  assert.deepEqual(reviewPosition('all',cards),{index:1,line:0});
  assert.doesNotMatch(value,/private|Two|Sentence/);
});
test('review repeats the chunk three times and manual mode stays on the current card',()=>{
  const cards=[{id:'a',term:'wave',chunk:{english:'on a wave of support',chinese:'在一片支持声中'}},{id:'b',term:'stem',chunk:{english:'a flower stem',chinese:'花梗'}}] as EnglishCard[];
  const manual=reviewQueue(cards,0,3,false);assert.equal(manual.length,3);assert.deepEqual(manual.map(item=>item.iteration),[1,2,3]);assert.ok(manual.every(item=>item.cardId==='a'&&item.text==='on a wave of support'));
  const auto=reviewQueue(cards,0,3,true);assert.deepEqual(auto.map(item=>item.cardId),['a','a','a','b','b','b']);
  const resume=reviewQueue(cards,0,3,true,2);assert.deepEqual(resume.map(item=>item.iteration),[2,3,1,2,3]);
  assert.equal(reviewQueue(cards,1,1,true).length,1);assert.throws(()=>reviewQueue(cards,0,0,true));assert.throws(()=>reviewQueue(cards,2,3,true));
});

test('each round reads the chunk and all nonempty examples before advancing, preserving saved example indexes',t=>{
  t.mock.method(Math,'random',()=>0);
  const cards=[{id:'a',term:'wave',examples:[{english:'A wave of support.'},{english:''},{english:'She waved goodbye.'}]},{id:'b',term:'stem',examples:[]}] as EnglishCard[];
  const queue=reviewQueue(cards,0,2,true,1,['bf_emma','bm_george']);
  assert.deepEqual(queue.map(item=>[item.cardId,item.part,item.index,item.iteration,item.iterationComplete]),[
    ['a','term',undefined,1,false],['a','example',0,1,false],['a','example',2,1,true],
    ['a','term',undefined,2,false],['a','example',0,2,false],['a','example',2,2,true],
    ['b','term',undefined,1,true],['b','term',undefined,2,true]
  ]);
  assert.deepEqual(queue.slice(0,6).map(item=>item.voice),['bf_emma','bf_emma','bf_emma','bm_george','bm_george','bm_george']);
  assert.deepEqual(reviewFromLine(queue,3),queue.slice(2));
  assert.equal(reviewFromLine(queue,2),queue);
  assert.equal(reviewFromLine(queue,0),queue);
  assert.equal(reviewFromLine(reviewQueue(cards,1,1,true),1)[0].text,'stem');
  const resumed=reviewQueue(cards,0,2,false,2);assert.equal(resumed.length,3);assert.ok(resumed.every(item=>item.cardId==='a'&&item.iteration===2));
});
