import {execFileSync} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline/promises';
import {findCodex,runLocalCodex} from '../server/local-codex.ts';
import {followJobs} from './bridge-subscription.ts';
import type {AiImage} from '../shared/ocr.ts';

const backend='https://clarity-api-production-2098edb5.up.railway.app';
type Job={id:string;lease:string;prompt:string;schema:unknown;images?:AiImage[]};

async function main(){
  const cli=findCodex();
  if(!cli)throw new Error('请先安装 Codex CLI 或 Codex Mac 应用。Install Codex before starting the connector.');
  try {execFileSync(cli,['login','status'],{stdio:'ignore',timeout:10000});}
  catch {execFileSync(cli,['login'],{stdio:'inherit'});}
  const terminal=createInterface({input:process.stdin,output:process.stdout});
  let code:string;
  try {code=(await terminal.question('粘贴你自己在 Clarity 设置中生成的配对码 / Paste your Clarity pairing code: ')).trim();}
  finally {terminal.close();}
  const stop=new AbortController();
  function post(route:string,token:string,data:unknown,signal=AbortSignal.timeout(20000)){
    return fetch(backend+'/api/bridge/mac/'+route,{method:'POST',redirect:'error',signal,
      headers:{'Content-Type':'application/json','X-Clarity-Mac-Session':token},body:JSON.stringify(data)});
  }
  const grant=await post('redeem',code,{});
  if(!grant.ok)throw new Error('配对失败，请在网页重新生成配对码。Pairing failed. Generate a new code in Clarity.');
  const {token,expires}=await grant.json() as {token:string;expires:number};
  const work=await mkdtemp(join(tmpdir(),'clarity-codex-'));
  const tasks=new Set<Promise<void>>();
  const end=()=>stop.abort();
  const timer=setTimeout(end,expires-Date.now());
  process.once('SIGINT',end);process.once('SIGTERM',end);
  async function call(route:string,data:unknown){
    const response=await post(route,token,data);
    if(response.status===401)end();
    if(!response.ok)throw new Error('HTTP '+response.status);
    return response.json();
  }
  async function run(job:Job){
    let result:unknown,error:string|undefined;
    try {result=await runLocalCodex(job.prompt,job.schema,job.images??[],work);}
    catch(cause){error=(cause as Error).message;}
    await call('complete',{id:job.id,lease:job.lease,result,error});
  }
  let previous='';
  try {
    await followJobs<Job>(async signal=>{
      const response=await post('events',token,{},signal);
      if(response.status===401)end();
      return response;
    },()=>call('claim',{}),async job=>{
      const task=run(job);tasks.add(task);
      try {await task;} finally {tasks.delete(task);}
    },2,status=>{
      if(status!==previous)console.log(status==='connected'?'已连接。请保持终端打开，按 Ctrl+C 断开。 / Connected. Press Ctrl+C to disconnect.':status);
      previous=status;
    },stop.signal);
  } finally {
    clearTimeout(timer);
    await Promise.allSettled(tasks);
    await call('close',{}).catch(()=>{});
    await rm(work,{recursive:true,force:true});
    process.removeListener('SIGINT',end);process.removeListener('SIGTERM',end);
  }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
