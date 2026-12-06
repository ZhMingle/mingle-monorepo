import {setTimeout as delay} from 'node:timers/promises';

// Coalesce queue hints while a claim is in flight. Keep pending work when all slots are busy.
export function jobConsumer<T>(slots:number, claim:()=>Promise<{job:T|null;more?:boolean}>,
  execute:(job:T)=>Promise<void>, failed:(error:unknown)=>void) {
  let pending=false, claiming=false, active=0;
  async function drain() {
    if(claiming) return;
    claiming=true;
    try {
      while(pending && active<slots) {
        pending=false;
        const {job,more}=await claim();
        if(!job) continue;
        pending ||= !!more;
        active++;
        void execute(job).catch(failed).finally(()=>{active--;void drain();});
      }
    } catch(error) {failed(error);}
    finally {claiming=false;}
  }
  return ()=>{pending=true;void drain();};
}

export async function followJobs<T>(
  open:(signal:AbortSignal)=>Promise<Response>,
  claim:()=>Promise<{job:T|null;more?:boolean}>,
  execute:(job:T)=>Promise<void>,
  slots:number,
  status:(message:string)=>void,
  stop?:AbortSignal,
) {
  let stream:AbortController;
  const notify=jobConsumer(slots,claim,execute,error=>stream.abort(error));
  let retry=1000;
  while(!stop?.aborted) {
    stream=new AbortController();
    const controller=stream;
    const stalled=()=>controller.abort(new Error('Connection timed out.'));
    let watchdog=setTimeout(stalled,45000);
    try {
      const response=await open(stop ? AbortSignal.any([controller.signal,stop]) : controller.signal);
      if(!response.ok || !response.body) throw new Error('HTTP '+response.status);
      const reader=response.body.getReader();
      const decoder=new TextDecoder();
      let buffer='';
      for(;;) {
        const {done,value}=await reader.read();
        if(done) throw new Error('Connection closed.');
        buffer+=decoder.decode(value,{stream:true});
        let newline:number;
        while((newline=buffer.indexOf('\n'))>=0) {
          const frame=buffer.slice(0,newline);
          buffer=buffer.slice(newline+1);
          if(frame==='ready' || frame==='alive') {
            status('connected');
            if(frame==='alive') retry=1000;
          } else if(frame==='work') notify();
          else throw new Error('Unexpected notification.');
          clearTimeout(watchdog);
          watchdog=setTimeout(stalled,45000);
        }
        if(buffer.length>64) throw new Error('Invalid notification.');
      }
    } catch(error) {
      if(!stop?.aborted) status(error instanceof Error && /^HTTP \d{3}$/.test(error.message)? error.message : 'connection interrupted');
    } finally {
      clearTimeout(watchdog);
      controller.abort();
    }
    if(stop?.aborted) return;
    await delay(retry+Math.random()*retry/4,undefined,{signal:stop}).catch(error=>{if(!stop?.aborted)throw error;});
    retry=Math.min(retry*2,60000);
  }
}
