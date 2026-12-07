import {useCallback, useEffect, useRef, useState} from 'react';
import {Link2, RefreshCw} from 'lucide-react';
import {request} from './api.ts';
import {useLanguage} from './language.tsx';
import {codexConnectURL, ConnectionWaitExpired, waitForCodex, type Connection} from './codex-connection.ts';
import MacConnection,{isMacDesktop} from './MacConnection.tsx';
import './codex-connection.css';

type Mode = 'launch' | 'check';
export default function CodexConnection({connection, cloud=false, onConnection}:{connection:Connection;cloud?:boolean;onConnection:(value:Connection)=>void}) {
  const {language}=useLanguage();
  const say=(en:string,zh:string)=>language==='zh'?zh:en;
  const [busy,setBusy]=useState<Mode|null>(null);
  const [error,setError]=useState('');
  const operation=useRef<AbortController|null>(null);
  const mac=isMacDesktop(navigator.userAgent,navigator.maxTouchPoints);
  const windows=/Windows/i.test(navigator.userAgent);
  const apiProvider=connection.provider==='OpenAI API';

  const check=useCallback(async (mode:Mode) => {
    operation.current?.abort();
    const controller=new AbortController();
    operation.current=controller;
    setBusy(mode);
    setError('');
    const read=async(signal:AbortSignal)=>{
      const current=await request<Connection>('codex/status',undefined,signal);
      signal.throwIfAborted();
      onConnection(current);
      return current;
    };
    try {
      if(mode==='launch') await waitForCodex(read,controller.signal);
      else await read(AbortSignal.any([controller.signal,AbortSignal.timeout(10000)]));
    } catch(cause) {
      if(controller.signal.aborted) return;
      if(cause instanceof ConnectionWaitExpired) setError('unconfirmed');
      else if(cause instanceof DOMException && cause.name==='TimeoutError') setError('slow');
      else setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if(operation.current===controller){operation.current=null;setBusy(null);}
    }
  },[onConnection]);

  useEffect(()=>{
    const refresh=()=>{if(!document.hidden && !operation.current) void check('check');};
    refresh();
    window.addEventListener('focus',refresh);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      window.removeEventListener('focus',refresh);
      document.removeEventListener('visibilitychange',refresh);
      operation.current?.abort();
      operation.current=null;
    };
  },[check]);

  let status=say('Not connected','未连接');
  if(error && error!=='unconfirmed') status=say('Status unknown','连接状态未知');
  else if(connection.available && connection.provider==='Paired Mac · Codex') status=say('Mac connected','Mac 已连接');
  else if(connection.available) status=apiProvider ? say('OpenAI API available','OpenAI API 可用') : say('Available','可用');
  else if(busy==='launch') status=say('Opening the connector…','正在打开本机连接器…');
  else if(busy==='check') status=say('Checking connection…','正在检查连接…');
  const launchLink=<a className="primary" href={codexConnectURL} onClick={()=>void check('launch')}><Link2 size={16}/> {say('Connect Codex','连接 Codex')}</a>;
  const fallback=<p className="muted">{say('If nothing opens, run Start.bat in your Clarity folder or ','如果没有弹窗，请运行 Clarity 文件夹里的 Start.bat，或')}<a className="text-button" href="/Connect-Clarity-Codex.cmd" download>{say('download the connector','下载本机连接器')}</a>{say(' and double-click it.','并双击运行。')}</p>;
  return <div className="codex-connection">
    <p className="codex-status" role="status"><span className={`connection-dot ${connection.available && !error?'':'offline'}`}/>{status}</p>
    {!apiProvider && mac && <MacConnection cloud={cloud}/>}
    <div className="codex-actions">
      {!cloud && !apiProvider && windows && !connection.available && launchLink}
      <button type="button" className="secondary" disabled={busy==='check'} onClick={()=>void check('check')}><RefreshCw size={16} className={busy==='check'?'spin':''}/> {say('Check connection','检查连接')}</button>
    </div>
    {error && <p className="codex-error" role="alert">{error==='unconfirmed'
      ? say('The connection has not been confirmed yet. Finish sign-in if prompted, then check again.','尚未确认连接。如果弹出了登录窗口，请完成登录，再点「检查连接」。')
      : error==='slow' ? say('The status request timed out. Check your network and try again.','状态请求超时，请检查网络后重试。') : error}</p>}
    {!apiProvider && windows && (cloud
      ? <details><summary>{say('Reconnect on the configured Windows computer','在原先配置连接的 Windows 电脑上重新连接')}</summary>
          <div className="codex-actions">{launchLink}</div>{fallback}
        </details>
      : !connection.available && fallback)}
  </div>;
}
