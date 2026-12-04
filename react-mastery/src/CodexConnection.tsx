import {useEffect, useRef, useState} from 'react';
import {Link2, LoaderCircle, RefreshCw} from 'lucide-react';
import {request} from './api.ts';
import {useLanguage} from './language.tsx';
import {codexConnectURL, waitForCodex, type Connection} from './codex-connection.ts';
import './codex-connection.css';

export default function CodexConnection({connection, cloud, onConnection}:{connection:Connection;cloud:boolean;onConnection:(value:Connection)=>void}) {
  const {language}=useLanguage();
  const say=(en:string,zh:string)=>language==='zh'?zh:en;
  const [busy,setBusy]=useState<'connect'|'check'|''>('');
  const [feedback,setFeedback]=useState<'connected'|'timeout'|'error'|''>('');
  const [error,setError]=useState('');
  const operation=useRef<AbortController|null>(null);
  const windows=/Windows/i.test(navigator.userAgent);
  const apiProvider=connection.provider==='OpenAI API';
  useEffect(()=>()=>operation.current?.abort(),[]);

  async function check(connect=false) {
    if(operation.current)return;
    const controller=new AbortController();operation.current=controller;
    setBusy(connect?'connect':'check');setFeedback('');setError('');
    const read=async(signal:AbortSignal)=>cloud?(await request<{connection:Connection}>('bootstrap',undefined,signal)).connection:request<Connection>('codex/status',undefined,signal);
    try {
      if(connect) {
        // The visible anchor's native default action opens the protocol handler.
        // Keep the original user gesture; do not synthesize a detached link click.
        const current=await waitForCodex(read,controller.signal);
        if(!controller.signal.aborted){onConnection(current);setFeedback('connected');}
      } else {
        const current=await read(AbortSignal.any([controller.signal,AbortSignal.timeout(10000)]));
        if(!controller.signal.aborted){onConnection(current);setFeedback(current.available?'connected':'');}
      }
    } catch(cause) {
      if(controller.signal.aborted)return;
      setError((cause as Error).message);
      setFeedback(connect?'timeout':'error');
    } finally {if(operation.current===controller){operation.current=null;if(!controller.signal.aborted)setBusy('');}}
  }

  return <div className="codex-connection">
    <p>{apiProvider?say('AI is using the configured OpenAI API.','AI 正在使用已配置的 OpenAI API。'):say('Connect your computer’s Codex to Clarity using your existing sign-in and allowance. Keep this computer awake while using AI on other devices.','将电脑上的 Codex 连接到 Clarity，沿用已有登录和额度。在其他设备使用 AI 时，请保持这台电脑开机。')}</p>
    <p className="codex-status" role="status"><span className={`connection-dot ${connection.available?'':'offline'}`}/>{busy==='connect'?say('Waiting for this computer to connect…','正在等待本机连接…'):busy==='check'?say('Checking connection…','正在检查连接…'):connection.available?say('Available','可用'):say('Not connected','未连接')}</p>
    <div className="codex-actions">
      {!apiProvider&&windows&&<a className="primary" href={codexConnectURL} aria-disabled={!!busy} onClick={event=>{if(operation.current){event.preventDefault();return;}void check(true);}}>{busy==='connect'?<LoaderCircle size={16} className="spin"/>:<Link2 size={16}/>} {say('Connect Codex','连接 Codex')}</a>}
      <button type="button" className="secondary" disabled={!!busy} onClick={()=>void check()}><RefreshCw size={16} className={busy==='check'?'spin':''}/> {say('Check connection','检查连接')}</button>
      {busy==='connect'&&<button type="button" className="secondary" onClick={()=>{operation.current?.abort();operation.current=null;setBusy('');}}>{say('Stop waiting','停止等待')}</button>}
    </div>
    {!apiProvider&&<p className="muted">{windows?say('If prompted, allow your browser to open Clarity Codex. If nothing opens, run Start.bat once on this computer to register the connection button. If your Codex login has expired, complete the sign-in window that opens.','如浏览器询问，请允许打开 Clarity Codex。没有反应时，在这台电脑运行一次 Start.bat 注册按钮。Codex 登录失效时，按弹出的窗口完成登录。'):say('On the Windows computer where Codex is installed, open Clarity → Connection & data → Connect Codex. Then check the connection here.','请在安装 Codex 的 Windows 电脑上打开 Clarity → 连接与数据 → 连接 Codex，再回到这里检查连接。')}</p>}
    {!apiProvider&&windows&&<p className="muted">{say('No prompt? ','一直没有弹窗？')}<a className="text-button" href="/Connect-Clarity-Codex.cmd" download>{say('Download the local connector','下载本机连接器')}</a>{say(', double-click the downloaded file, then check the connection here. It starts your installed Clarity connector without using a browser protocol prompt.','，双击下载的文件运行，再点「检查连接」。它会直接启动已安装的 Clarity 连接程序，不依赖浏览器协议弹窗。')}</p>}
    {feedback==='connected'&&<p className="muted" role="status">{say('Connection is available. AI requests can now be submitted; sign-in, network or allowance errors will still be reported.','连接已可用，可以提交 AI 请求；登录、网络或额度错误仍会如实显示。')}</p>}
    {feedback==='timeout'&&<p className="codex-error" role="alert">{say('No connection was confirmed within 90 seconds. Allow the browser prompt and finish Codex sign-in. If nothing opened, run Start.bat once, then try again.','90 秒内未确认连接。请允许浏览器打开连接程序并完成 Codex 登录；若没有弹窗，先运行一次 Start.bat，再重试。')}{error!=='Codex connection timed out.'&&<> {error}</>}</p>}
    {feedback==='error'&&<p className="codex-error" role="alert">{error}</p>}
  </div>;
}
