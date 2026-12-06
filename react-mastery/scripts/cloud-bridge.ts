import {readFileSync,existsSync,writeFileSync,unlinkSync} from 'node:fs';
import {runStructured} from '../server/coach.ts';
import type {AiImage} from '../shared/ocr.ts';
import {followJobs} from './bridge-subscription.ts';
import {setTimeout as delay} from 'node:timers/promises';

const config=JSON.parse(readFileSync('data/cloud-bridge.json','utf8')) as {origin:string;key:string};
const origin=new URL(config.origin);
if(origin.protocol!=='https:'||config.key.length<32)throw new Error('Invalid bridge configuration.');
if(process.argv.includes('--check-notifications')){
  try {if((await call('protocol',{})).notifications!==1)throw new Error();}
  catch {console.error('Cloud job notifications are unavailable. Check the backend version and connection.');process.exit(1);}
  process.exit(0);
}
const pidPath='data/cloud-bridge.pid';
if(existsSync(pidPath)){const pid=Number(readFileSync(pidPath,'utf8'));try{process.kill(pid,0);console.log('Cloud bridge is already running.');process.exit(0);}catch{/* Stale bridge PID. */}}
writeFileSync(pidPath,String(process.pid));
process.on('exit',()=>{try{if(readFileSync(pidPath,'utf8')===String(process.pid))unlinkSync(pidPath);}catch{/* Already removed. */}});

function post(path:string,body:unknown,signal:AbortSignal) {
  return fetch(new URL('/api/bridge/'+path,origin),{method:'POST',redirect:'error',
    headers:{'Content-Type':'application/json','X-Clarity-Bridge-Key':config.key},
    body:JSON.stringify(body),signal});
}
async function call(path:string,body:unknown) {
  const response=await post(path,body,AbortSignal.timeout(20000));
  if(!response.ok) throw new Error('HTTP '+response.status);
  return response.json();
}
function report(channel:string) {
  let previous='';
  return (status:string)=>{
    if(channel==='AI') writeFileSync('data/cloud-bridge-status.json',JSON.stringify({pid:process.pid,at:Date.now(),status}));
    if(status===previous) return;
    previous=status;
    console.log(channel+' notification stream: '+status);
  };
}
type AIJob={id:string;lease:string;prompt:string;schema:unknown;priority:'interactive'|'background'|'translation';images?:AiImage[]};
async function ai(job:AIJob) {
  let result:unknown,error:string|undefined;
  try {result=await runStructured(job.prompt,job.schema,job.priority,job.images??[]);}
  catch(cause){error=(cause as Error).message;}
  await call('complete',{id:job.id,lease:job.lease,result,error});
}
async function speech() {
  if(!existsSync('local-speech/node_modules/kokoro-js')){console.log('Local speech is not installed. See local-speech/README.md.');return;}
  const moduleURL=new URL('../local-speech/speech.mjs',import.meta.url).href;
  let model:{loadSpeech:()=>Promise<unknown>;generateSpeech:(text:string,voice:string)=>Promise<Buffer>};
  for(;;){try{model=await import(moduleURL);await model.loadSpeech();break;}catch{console.error('Local speech could not start; retrying in 30 seconds.');await delay(30000);}}
  type SpeechJob={id:string;lease:string;text:string;voice:string};
  return followJobs<SpeechJob>(signal=>post('speech/events',{},signal),()=>call('speech/claim',{events:true}),async job=>{
    let audio:string|undefined,error:string|undefined;
    try {audio=(await model.generateSpeech(job.text,job.voice)).toString('base64');}
    catch {error='本机语音生成失败，请重试。 / Local speech generation failed. Please retry.';}
    await call('speech/complete',{id:job.id,lease:job.lease,audio,error});
  },1,report('Speech'));
}
console.log('Clarity cloud bridge is running. Keep this computer awake for AI requests.');
await Promise.all([
  followJobs<AIJob>(signal=>post('events',{imageInput:true},signal),()=>call('claim',{events:true,imageInput:true}),ai,2,report('AI')),
  speech(),
]);
