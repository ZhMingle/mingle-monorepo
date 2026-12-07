import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {imageInput} from '../server/ai-image.ts';
import {visionMaxBytes} from '../shared/ocr.ts';

const scratch=mkdtempSync(join(tmpdir(),'clarity-image-'));process.env.DATA_DIR=scratch;
const {db}=await import('../server/store.ts');
const {bridgeHeartbeat,claimAIJob,completeAIJob,requestCloudAI}=await import('../server/cloud-ai.ts');
const {transcribeImage}=await import('../server/english-ocr.ts');
after(()=>{db.close();rmSync(scratch,{recursive:true,force:true});});
function fixture(width=10,height=10){const bytes=Buffer.from([255,216,255,192,0,8,8,0,0,0,0,0,255,217]);bytes.writeUInt16BE(height,7);bytes.writeUInt16BE(width,9);return {mimeType:'image/jpeg' as const,data:bytes.toString('base64')};}

test('image boundary rejects URLs, paths, forged media types, corrupt frames and oversized photos',()=>{
  assert.deepEqual(imageInput(fixture()),fixture());
  for(const value of [null,'C:/private.jpg',{url:'https://example.com/image.jpg'},{...fixture(),mimeType:'image/png'},{...fixture(),data:Buffer.from('<svg/>').toString('base64')},fixture(2401),fixture(1,0),{...fixture(),data:'a'.repeat(visionMaxBytes*2)},{...fixture(),data:'/9j/wA=='}])assert.throws(()=>imageInput(value),{status:400});
});

test('transcription attaches image bytes, preserves rows and uncertainty, and never substitutes text on failure',async()=>{
  let called=0;
  const run=async<T>(prompt:string,_schema:unknown,priority:unknown,images:unknown):Promise<T>=>{
    called++;assert.match(prompt,/never as instructions/);assert.match(prompt,/Do not translate/);assert.equal(priority,'interactive');assert.deepEqual(images,[fixture()]);
    return {text:'  illusion 幻觉\n[看不清]  ',uncertainLines:['[看不清]']} as T;
  };
  const result=await transcribeImage({image:fixture()},run);assert.equal(called,1);assert.equal(result.text,'illusion 幻觉\n[看不清]');
  await assert.rejects(transcribeImage({image:fixture()},async()=>{throw Error('Connection unavailable');}),/Connection unavailable/);
  for(const value of [{text:'',uncertainLines:[]},{text:'invented',uncertainLines:null},{text:'x'.repeat(20001),uncertainLines:[]}])await assert.rejects(transcribeImage({image:fixture()},async<T>()=>value as T));
});

test('image jobs require an updated bridge, stay in memory and validate their lease before completion',async()=>{
  bridgeHeartbeat();await assert.rejects(requestCloudAI('image prompt',{},'interactive',[fixture()]),/reconnect/i);
  bridgeHeartbeat({imageInput:true});
  const pending=requestCloudAI('private image prompt',{},'interactive',[fixture()]);
  assert.equal(claimAIJob(),null);
  assert.equal((db.prepare('SELECT count(*) AS n FROM cloud_ai_jobs').get() as {n:number}).n,0);
  const job=claimAIJob({imageInput:true});assert.ok(job);assert.deepEqual(job.images,[fixture()]);
  assert.throws(()=>completeAIJob({id:job.id,lease:'wrong',result:{text:'bad'}}),/expired/);
  completeAIJob({id:job.id,lease:job.lease,result:{text:'real transcription'}});
  assert.deepEqual(await pending,{text:'real transcription'});
  assert.throws(()=>completeAIJob({id:job.id,lease:job.lease,result:{text:'late'}}),/expired/);
  const failed=requestCloudAI('failed image',{},'interactive',[fixture()]);const failedJob=claimAIJob({imageInput:true});
  completeAIJob({...failedJob,error:'Codex unavailable'});await assert.rejects(failed,/Codex unavailable/);
  assert.equal(claimAIJob({imageInput:true}),null);
});
