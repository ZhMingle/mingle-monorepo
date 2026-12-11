import {speechModel} from '../shared/english-audio.ts';
import type {SpeechSelection} from './english-playback.ts';

const cacheName='clarity-review-recordings-v1';
const encoder=new TextEncoder();
const limit=64*1024*1024;
const digest=(value:string)=>crypto.subtle.digest('SHA-256',encoder.encode(value));

async function recordingUrl(item:SpeechSelection,voice:string){
  const bytes=new Uint8Array(await digest(JSON.stringify([speechModel,item.cardId,item.part,item.index,item.text,voice])));
  const hash=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  return new URL('/_clarity/recordings/'+hash,location.origin);
}

// The random card UUID comes from the signed-in library. Neither that UUID
// nor readable speech or vocabulary is stored in the browser's disk cache.
async function cardKey(cardId:string){
  return crypto.subtle.importKey('raw',await digest('clarity-recording:'+cardId),'AES-GCM',false,['encrypt','decrypt']);
}

export async function readRecording(item:SpeechSelection,voice:string):Promise<Blob|undefined>{
  if(!item.cardId||!globalThis.caches)return;
  try{
    const url=await recordingUrl(item,voice);
    const response=await caches.match(url,{cacheName,ignoreSearch:true});
    if(!response)return;
    const payload=new Uint8Array(await response.arrayBuffer());
    const audio=await crypto.subtle.decrypt({name:'AES-GCM',iv:payload.subarray(0,12),additionalData:encoder.encode(url.pathname)},await cardKey(item.cardId),payload.subarray(12));
    return new Blob([audio],{type:'audio/wav'});
  }catch{return undefined;}
}

export async function storeRecording(item:SpeechSelection,voice:string,blob:Blob){
  if(!item.cardId||!globalThis.caches)return;
  try{
    const url=await recordingUrl(item,voice);
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const audio=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(url.pathname)},await cardKey(item.cardId),await blob.arrayBuffer());
    const payload=new Blob([iv,audio]);
    const cache=await caches.open(cacheName);
    url.searchParams.set('size',String(payload.size));
    await cache.put(url,new Response(payload));
    const keys=await cache.keys();
    const size=(key:Request)=>Number(new URL(key.url).searchParams.get('size'));
    let bytes=keys.reduce((total,key)=>total+size(key),0);
    for(const key of keys){
      if(bytes<=limit)break;
      if(await cache.delete(key))bytes-=size(key);
    }
  }catch{/* Private browsing and storage quotas still allow in-memory playback. */}
}
