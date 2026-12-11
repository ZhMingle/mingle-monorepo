import type {EnglishCard} from '../shared/english.ts';
import {validSpeechVoice,type SpeechClip} from '../shared/english-audio.ts';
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
  async function download(item:SpeechSelection,voice:string,key:string){
    const stored=await fromDisk(item,voice,key);
    if(stored)return stored;
    const signal=lifetime.signal;
    const clip=await requestClip(item,voice,signal);
    const response=await fetch(clip.url,{signal});
    if(!response.ok)throw new Error('Audio download failed');
    const blob=await response.blob();
    if(!blob.size||!blob.type.startsWith('audio/'))throw new Error('Invalid audio response');
    const local=remember(key,clip.voice,blob);
    await storeRecording(item,voice,blob);
    return local;
  }
  return {
    warm(card:EnglishCard,voices:readonly string[]){
      const parts=reviewQueue([card],0,1,false);
      queue=queue.then(async()=>{
        for(const part of parts){
          for(const voice of voices){
            if(lifetime.signal.aborted)return;
            const key=keyOf(part,voice);
            if(read(key))continue;
            const job=download(part,voice,key);
            pending.set(key,job);
            try{await job;}finally{pending.delete(key);}
          }
        }
      }).catch(()=>{/* Playback can retry normally when the speech service returns. */});
    },
    async load(item:SpeechSelection,voice:string,signal:AbortSignal){
      const key=keyOf(item,voice);
      const hit=read(key)??pending.get(key);
      if(hit)return hit;
      const stored=await fromDisk(item,voice,key);
      signal.throwIfAborted();
      return stored??read(key)??pending.get(key)??requestClip(item,voice,signal);
    },
    dispose(){
      lifetime.abort();
      for(const {clip} of ready.values())URL.revokeObjectURL(clip.url);
      ready.clear();bytes=0;
    }
  };
}
