const string={type:'string'};
const obj=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
const list=(items,maxItems)=>({type:'array',items,maxItems});
const pair=obj({english:string,chinese:string});
const point=obj({expression:string,source:{enum:['chat','spoken','interview']},term:string,kind:{enum:['word','expression']},partOfSpeech:{enum:['n.','v.','adj.','adv.','prep.','conj.','pron.','interj.','phr.']},chunk:pair,meaning:string,usage:string,pronunciation:string,pitfall:string,examples:{...list(pair,2),minItems:2},related:list(obj({term:string,meaning:string}),3),memory:obj({association:string,sound:string,parts:string})});
const tools=[
  {name:'collect_expressions',description:'Save short English expressions chosen by the user. When possible also use prepare_cards to provide finished learning cards for their next automatic daily delivery. Never send entire conversations, credentials or private employer information.',inputSchema:obj({expressions:list(string,60)})},
  {name:'prepare_cards',description:'Queue complete cards for upcoming daily deliveries, even if today is full. Prefer expressions chosen from this user’s own chat (source chat). For extra practice use spoken or interview. Submit small batches of bilingual learning cards.',inputSchema:obj({cards:list(point,30)})},
  {name:'daily_brief',description:'Read the signed-in learner’s day, remaining new-card allowance and prioritized chat expressions. Set the learner’s IANA timezone on first use.',inputSchema:obj({timezone:string},[])},
  {name:'save_daily_cards',description:'Write cards for the day returned by daily_brief. Use all provided chat expressions first, then common idiomatic spoken English and IT interview English. Create Chinese explanations, natural English chunks and two bilingual examples. Leave optional mnemonic text empty if inapplicable. Read remaining after each batch and replenish until zero.',inputSchema:obj({day:string,cards:list(point,30)})},
  {name:'review_due',description:'Read the number of due English cards and next review for the signed-in learner.',inputSchema:obj({})}
];
const actions={collect_expressions:'material',prepare_cards:'prepare',daily_brief:'brief',save_daily_cards:'save',review_due:'due'};
export function clientConfig(path,origin){
  const url=new URL('/clients/mcp',origin).href;
  if(path==='/clarity-codex.toml')return `[mcp_servers.clarity]\nurl = ${JSON.stringify(url)}\nbearer_token_env_var = "CLARITY_MCP_TOKEN"\n`;
  if(path==='/clarity-mcp.json')return JSON.stringify({
    servers:{clarity:{type:'http',url,headers:{Authorization:'Bearer ${input:clarityToken}'}}},
    inputs:[{id:'clarityToken',type:'promptString',description:'Clarity access token',password:true}]
  },null,2)+'\n';
}
export async function englishMcp(request,call){
  const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'}});
  if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}});
  if(request.headers.get('origin')&&request.headers.get('origin')!==new URL(request.url).origin)return json({error:'Invalid origin'},403);
  if(!request.headers.get('content-type')?.includes('application/json'))return json({error:'JSON required'},415);
  const reader=request.body?.getReader();
  let size=0,raw='';
  if(reader){
    const decoder=new TextDecoder();
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>150000){await reader.cancel();return json({error:'Request too large'},413);}
      raw+=decoder.decode(value,{stream:true});
    }
    raw+=decoder.decode();
  }
  let msg;try{msg=JSON.parse(raw);}catch{return json({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Invalid JSON'}});}
  if(!msg||msg.jsonrpc!=='2.0'||typeof msg.method!=='string')return json({jsonrpc:'2.0',id:null,error:{code:-32600,message:'Invalid request'}});
  const {id,method,params}=msg;
  if(id===undefined&&method.startsWith('notifications/'))return new Response(null,{status:202});
  const result=value=>json({jsonrpc:'2.0',id,result:value});
  if(method==='server/discover')return result({supportedVersions:['2026-07-28'],capabilities:{tools:{}}});
  if(method==='initialize')return result({protocolVersion:['2025-11-25','2025-06-18','2025-03-26'].includes(params?.protocolVersion)?params.protocolVersion:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'Clarity',version:'1.0'}});
  if(method==='ping')return result({});
  if(method==='tools/list')return result({tools});
  if(method!=='tools/call'||!Object.hasOwn(actions,params?.name))return json({jsonrpc:'2.0',id,error:{code:-32601,message:'Unknown tool or method'}});
  const response=await call(actions[params.name],params.arguments??{});
  if(response.status===401||response.status===403)return response;
  const content=await response.text();
  return result({content:[{type:'text',text:content}],isError:!response.ok});
}
