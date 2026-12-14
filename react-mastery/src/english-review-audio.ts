import type {EnglishCard} from '../shared/english.ts';
import {speechRecordingKey,validSpeechVoice,type SpeechClip,type SpeechVoice} from '../shared/english-audio.ts';
import {request} from './api.ts';
import type {SpeechSelection} from './english-playback.ts';
import {reviewQueue} from './english-review.ts';
import {readRecording,storeRecording} from './english-recordings.ts';

function requestClip(item:SpeechSelection,voice:string,signal:AbortSignal){
  return request<SpeechClip>('english/speech',{cardId:item.cardId,part:item.part,index:item.index,reminderId:item.reminderId,voice},signal);
}

export function createReviewAudioCache(){
  const lifetime=new AbortController();
  const ready=new Map<string,{clip:SpeechClip;bytes:number}>();
  const pending=new Map<string,Promise<SpeechClip>>();
  const keyOf=(item:SpeechSelection,voice:string)=>JSON.stringify([item.cardId,item.part,item.index,item.text,voice]);
  let bytes=0;
  let queue=Promise.resolve();

  function read(key:string){
    const hit=ready.get(key);
    if(hit){ready.delete(key);ready.set(key,hit);}
    return hit?.clip;
  }
  function remember(key:string,voice:SpeechClip['voice'],blob:Blob){
    lifetime.signal.throwIfAborted();
    const existing=read(key);
    if(existing)return existing;
    const local={voice,cached:true,url:URL.createObjectURL(blob)};
    ready.set(key,{clip:local,bytes:blob.size});bytes+=blob.size;
    for(const [oldKey,old] of ready){
      if(bytes<=32*1024*1024)break;
      URL.revokeObjectURL(old.clip.url);ready.delete(oldKey);bytes-=old.bytes;
    }
    return local;
  }
  async function fromDisk(item:SpeechSelection,voice:string,key:string){
    if(!validSpeechVoice(voice)||!item.cardId||!['term','example'].includes(item.part))return;
    const blob=await readRecording(item,voice);
    if(blob)return remember(key,voice,blob);
  }
  async function download(item:SpeechSelection,voice:SpeechVoice,key:string){
    const signal=lifetime.signal;
    const stored=await fromDisk(item,voice,key);
    signal.throwIfAborted();
    if(stored)return stored;
    // A prepared recording has the same content address on every signed-in device.
    let response:Response|undefined;
    if(globalThis.crypto?.subtle){
      const keyBytes=new TextEncoder().encode(speechRecordingKey(item.text,voice));
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',keyBytes)),b=>b.toString(16).padStart(2,'0')).join('');
      response=await fetch('/api/english/speech/audio/'+hash,{signal});
    }
    if(!response||response.status===404){
      const clip=await requestClip(item,voice,signal);
      response=await fetch(clip.url,{signal});
    }
    if(!response.ok)throw new Error('Audio download failed');
    const blob=await response.blob();
    if(!blob.size||!blob.type.startsWith('audio/'))throw new Error('Invalid audio response');
    signal.throwIfAborted();
    const local=remember(key,voice,blob);
    void storeRecording(item,voice,blob);
    return local;
  }
  function recording(item:SpeechSelection,voice:SpeechVoice){
    const key=keyOf(item,voice);
    const hit=read(key)??pending.get(key);
    if(hit)return hit;
    const job=download(item,voice,key).finally(()=>pending.delete(key));
    pending.set(key,job);
    return job;
  }
  return {
    warm(card:EnglishCard,voices:readonly string[]){
      const parts=reviewQueue([card],0,1,false);
      queue=queue.then(async()=>{
        for(const part of parts){
          for(const voice of voices){
            if(lifetime.signal.aborted)return;
            if(!validSpeechVoice(voice))continue;
            await recording(part,voice);
          }
        }
      }).catch(()=>{/* Playback can retry normally when the speech service returns. */});
    },
    async load(item:SpeechSelection,voice:string,signal:AbortSignal){
      signal.throwIfAborted();
      if(!validSpeechVoice(voice)||!item.cardId||(item.part!=='term'&&item.part!=='example'))return requestClip(item,voice,signal);
      const clip=await recording(item,voice);
      signal.throwIfAborted();
      return clip;
    },
    dispose(){
      lifetime.abort();
      for(const {clip} of ready.values())URL.revokeObjectURL(clip.url);
      ready.clear();bytes=0;
    }
  };
}
