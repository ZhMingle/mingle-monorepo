import {useEffect,useState} from 'react';
import {request} from './api.ts';
import {useLanguage} from './language.tsx';
import './daily-english.css';

type Due={count:number;next:{id:string;expression:string;meaning:string;example?:string;revision:number}|null};
export function DailyEnglishReview(){
  const zh=useLanguage().language==='zh';
  const [due,setDue]=useState<Due>(),[open,setOpen]=useState(false),[revealed,reveal]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{
    let live=true;
    const load=()=>{if(!document.hidden)void request<Due>('daily/due',{}).then(value=>{if(live){setDue(value);reveal(false);setError('');}}).catch(e=>{if(live)setError(e.message);});};
    load();document.addEventListener('visibilitychange',load);
    return()=>{live=false;document.removeEventListener('visibilitychange',load);};
  },[]);
  async function grade(grade:'again'|'good'){
    if(!due?.next||busy)return;
    setBusy(true);setError('');
    try{setDue(await request<Due>('daily/grade',{id:due.next.id,revision:due.next.revision,grade}));reveal(false);}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  if(!due&&!error)return null;
  return <section className="daily-review" aria-label={zh?'到期复习':'Due review'}>
    <button type="button" className="secondary" disabled={!due?.count||busy} aria-expanded={open&&!!due?.count} onClick={()=>{setOpen(!open);reveal(false);}}>{zh?'待复习':'Due for review'} {due?.count??'…'}</button>
    {open&&due?.next&&<div className="daily-review-card">
      <strong lang="en">{due.next.expression}</strong>
      {revealed?<><p>{due.next.meaning}</p>{due.next.example&&<p lang="en">{due.next.example}</p>}<div><button className="secondary" disabled={busy} onClick={()=>void grade('again')}>{zh?'忘了':'Forgot'}</button> <button className="primary" disabled={busy} onClick={()=>void grade('good')}>{zh?'记得':'Remembered'}</button></div></>:<button className="secondary" onClick={()=>reveal(true)}>{zh?'看释义':'Show meaning'}</button>}
    </div>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}

export function DailyEnglishConnection({owner}:{owner:boolean}){
  const zh=useLanguage().language==='zh';
  const [token,setToken]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [enabled,setEnabled]=useState<boolean>();
  useEffect(()=>{
    let live=true;
    void request<{enabled:boolean}>('daily/subscription',{}).then(value=>{if(live)setEnabled(value.enabled);}).catch(e=>{if(live)setMessage(e.message);});
    return ()=>{live=false;};
  },[]);
  async function toggle(){
    setBusy(true);setMessage('');
    try{setEnabled((await request<{enabled:boolean}>('daily/subscription',{enabled:!enabled,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone})).enabled);}
    catch(e){setMessage((e as Error).message);}finally{setBusy(false);}
  }
  async function change(revoke:boolean){
    setBusy(true);setMessage('');setToken('');
    try{
      const result=await request<{token?:string}>('daily/'+(revoke?'revoke':'token'),{});
      setToken(result.token??'');if(revoke)setMessage(zh?'连接密钥已撤销。':'Access token revoked.');
    }catch(e){setMessage((e as Error).message);}finally{setBusy(false);}
  }
  return <section className="daily-settings">
    <label><input type="checkbox" checked={!!enabled} disabled={enabled===undefined||busy} onChange={()=>void toggle()}/>{owner?(zh?'每天生成 30 个 IT 面试常用表达':'Generate 30 common IT interview expressions daily'):(zh?'每天自动添加 30 张英语卡片':'Add 30 English cards each day')}</label>
    {owner&&<p>{zh?'打开英语积累，用每张卡的口语任务讲一个自己的例子。生成需要 AI 在线，中断后会自动继续。':'Open your English notebook and use each speaking prompt to give an example from your own experience. Generation resumes when the AI connection is available.'}</p>}
    <details><summary>{zh?'从自己的聊天添加素材（MCP）':'Add material from my chats (MCP)'}</summary>
    <p>{zh?'在支持远程 MCP 的客户端连接此地址，并使用你自己的 Clarity 身份授权。':'Connect this URL from a remote MCP client using your own Clarity identity.'}</p>
    <code>{location.origin}/clients/mcp</code>
    <p>{zh?'支持 Bearer 的客户端可使用下方密钥。重新生成会替换旧密钥，有效期 90 天。':'For clients supporting Bearer authentication, generate a token below. It replaces your previous token and expires after 90 days.'}</p>
    <button className="secondary" disabled={busy} onClick={()=>void change(false)}>{zh?'生成个人密钥':'Generate personal token'}</button> <button className="secondary" disabled={busy} onClick={()=>void change(true)}>{zh?'撤销密钥':'Revoke token'}</button>
    {token&&<input readOnly type="password" aria-label={zh?'个人连接密钥':'Personal access token'} value={token} onFocus={e=>e.currentTarget.select()}/>}
    <p><a download href="/clarity-codex.toml">Codex TOML</a> · <a download href="/clarity-mcp.json">VS Code JSON</a></p>
    <p>{zh?'连接后，在聊天里说：“把这次对话里值得学的英语做成卡片，放进我的 Clarity。”':'After connecting, ask: “Prepare cards from the useful English in this conversation for my Clarity.”'}</p>
    </details>{message&&<p role="status">{message}</p>}</section>;
}
