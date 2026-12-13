import {useEffect,useState} from 'react';
import type {Bootstrap} from '../shared/types.ts';
import App from './App.tsx';
import {bootstrap} from './api.ts';
import {LearningPaths} from './LearningPaths.tsx';
import {useLanguage} from './language.tsx';
import './desk-entry.css';

export default function DeskEntry(){
  const {language,setLanguage}=useLanguage();
  const zh=language==='zh';
  const [data,setData]=useState<Bootstrap>();
  const [loading,setLoading]=useState(true);
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    let live=true;
    const timeout=setTimeout(()=>controller.abort(),5000);
    bootstrap(controller.signal).then(value=>{if(live)setData(value);})
      .catch(()=>{if(live)setFailed(true);})
      .finally(()=>{clearTimeout(timeout);if(live)setLoading(false);});
    return ()=>{live=false;clearTimeout(timeout);controller.abort();};
  },[attempt]);
  if(data)return <App initialData={data}/>;
  if(!failed)return <div className="loading-page" role="status"><div className="brand-mark">c</div><h2>{zh?'正在打开学习桌':'Opening your learning desk'}</h2></div>;
  return <main className="desk-offline">
    <header><h1>{zh?'学习桌':'Learning desk'}</h1><button className="language-toggle" onClick={()=>setLanguage(zh?'en':'zh')}>{zh?'English':'中文'}</button></header>
    <div className="desk-offline-notice"><p role="status">{zh?'个人卡库和学习进度暂时无法读取。你可以继续浏览公开课程。':'Your cards and progress are temporarily unavailable. You can still browse the courses.'}</p>
      <button type="button" className="secondary" disabled={loading} onClick={()=>{setLoading(true);setAttempt(n=>n+1);}}>{loading?(zh?'正在重试…':'Retrying…'):(zh?'重新连接':'Reconnect')}</button></div>
    <LearningPaths readOnly reactRoadmap={null}/>
  </main>;
}
