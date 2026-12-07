import {useEffect,useRef,useState} from 'react';
import {Link2} from 'lucide-react';
import {request} from './api.ts';
import {useLanguage} from './language.tsx';

export function isMacDesktop(agent:string,touchPoints:number) {
  return /Macintosh|Mac OS X/i.test(agent) && !/iPad|iPhone|iPod/i.test(agent) && touchPoints<2;
}

export default function MacConnection({cloud}:{cloud:boolean}){
  const {language}=useLanguage();
  const say=(en:string,zh:string)=>language==='zh'?zh:en;
  const [open,setOpen]=useState(false);
  const [grant,setGrant]=useState<{code:string;expires:number}|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [expired,setExpired]=useState(false);
  const inFlight=useRef<AbortController|null>(null);
  useEffect(()=>()=>inFlight.current?.abort(),[]);
  useEffect(()=>{
    if(!grant)return;
    const timer=setTimeout(()=>{setGrant(null);setExpired(true);},Math.max(0,grant.expires-Date.now()));
    return ()=>clearTimeout(timer);
  },[grant]);
  async function pair(){
    if(inFlight.current)return;
    const controller=new AbortController();inFlight.current=controller;
    setBusy(true);setError('');setExpired(false);
    try{
      const next=await request<{code:string;expires:number}>('codex/mac/pair',{},AbortSignal.any([controller.signal,AbortSignal.timeout(10000)]));
      if(!controller.signal.aborted)setGrant(next);
    }catch(cause){if(!controller.signal.aborted)setError((cause as Error).message);}
    finally{inFlight.current=null;if(!controller.signal.aborted)setBusy(false);}
  }
  return <div className="mac-connect">
    <button type="button" className="primary" aria-expanded={open} onClick={()=>setOpen(!open)}><Link2 size={16}/> {say('Connect Codex','连接 Codex')}</button>
    {open && <div className="mac-connect-steps">
      {cloud ? <>
        <p>{say('To use Codex on this Mac, keep the connector open in Terminal while you study. New AI requests for your workspace will go to a paired Mac while it is connected.','要使用这台 Mac 上的 Codex，请在学习期间保持连接器的终端窗口打开。连接期间，这个工作区的新 AI 请求将优先交给已配对的 Mac。')}</p>
        <ol>
          <li><a href="/Connect-Clarity-Codex.mjs" download>{say('Download the Mac connector','下载 Mac 连接器')}</a></li>
          <li>{say('With Node.js 24+ and Codex installed, run this in Terminal:','安装 Node.js 24 或更高版本和 Codex 后，在终端运行：')}<pre><code>node ~/Downloads/Connect-Clarity-Codex.mjs</code></pre></li>
          <li>{say('Generate a code and paste it into the connector when prompted.','生成一次性配对码，按终端提示粘贴。')}
            <div className="codex-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>void pair()}>{say('Generate pairing code','生成配对码')}</button></div>
            {grant && <p role="status"><code>{grant.code}</code> · {say('Valid for 10 minutes','10 分钟内有效')}</p>}
            {expired && <p role="status">{say('Code expired. Generate another to pair.','配对码已过期，可重新生成。')}</p>}
            {error && <p role="alert" className="codex-error">{error}</p>}
          </li>
        </ol>
        <p>{say('When Terminal says Connected, check the connection below.','终端显示「已连接」后，点击下方「检查连接」。')}</p>
      </> : <p>{say('Run codex login in Terminal on this Mac, then check the connection below.','在这台 Mac 的终端运行 codex login，完成登录后点击下方「检查连接」。')}</p>}
    </div>}
  </div>;
}
