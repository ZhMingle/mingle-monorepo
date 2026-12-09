import {useEffect,useState} from 'react';
import {useLanguage} from './language.tsx';
import {request} from './api.ts';
import {learningPaths} from '../shared/paths.ts';
import NotebookDialog from './NotebookDialog.tsx';
import './learner-notebook.css';

type Entry = {key:string;label:string;note:string;reviewed:number};
type Kind = 'word'|'topic';
const topicLinks = new Map(learningPaths.flatMap(path=>path.stages.flatMap(stage=>stage.topics.map(topic=>[topic.id,{path:path.id,title:topic.title}] as const))));

export function LearnerSignIn({returnTo}:{returnTo:string}) {
  const {language}=useLanguage();
  return <a className="primary" target="_top" href={'/signin-with-chatgpt?return_to='+encodeURIComponent('/'+returnTo)}>{language==='zh'?'使用 ChatGPT 账号登录':'Sign in with ChatGPT'}</a>;
}

export function LearnerSignInPrompt(){
  const {language}=useLanguage();
  const [dismissed,setDismissed]=useState(false);
  if(dismissed)return null;
  return <NotebookDialog className="learner-sign-in" labelledBy="learner-sign-in-title" onDismiss={()=>setDismissed(true)}>
    <h2 id="learner-sign-in-title">{language==='zh'?'登录 Clarity 继续学习':'Sign in to Clarity to continue learning'}</h2>
    <LearnerSignIn returnTo={location.search+location.hash}/>
    <button className="text-button" type="button" onClick={()=>setDismissed(true)}>{language==='zh'?'稍后':'Later'}</button>
  </NotebookDialog>;
}

export function LearnerNotebook({kind='word',topicId,savedWordsOnly=false}:{kind?:Kind;topicId?:string;savedWordsOnly?:boolean}) {
  const {language}=useLanguage();
  const say=(zh:string,en:string)=>language==='zh'?zh:en;
  const [entries,setEntries]=useState<Entry[]>([]);
  const [label,setLabel]=useState('');
  const [note,setNote]=useState('');
  const [busy,setBusy]=useState(false);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState('');
  const [saved,setSaved]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setReady(false);setError('');
    request<{entries:Entry[]}>('learner/list',{kind,...(topicId?{topicId}:{})},controller.signal).then(result=>{
      if(controller.signal.aborted)return;
      setEntries(result.entries);
      if(topicId)setNote(result.entries.find(entry=>entry.key===topicId)?.note??'');
      setReady(true);
    }).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[kind,topicId,retry]);
  async function change(action:'save'|'review',data:{label:string;note?:string;reviewed?:boolean}){
    if(busy || !ready)return;
    setBusy(true);setSaved(false);setError('');
    try{
      const {entry}=await request<{entry:Entry}>('learner/'+action,{kind,...data});
      setEntries(previous=>[entry,...previous.filter(row=>row.key!==entry.key)]);
      if(action==='save'&&!topicId){setLabel('');setNote('');}
      setSaved(true);
    } catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  if(savedWordsOnly&&!entries.length&&!error)return null;
  return <section className="learner-notebook">
    <h2>{savedWordsOnly?say('已手动保存的词条','Previously saved words'):topicId?say('我的学习笔记','My study note'):kind==='word'?say('我的单词本','My wordbook'):say('已保存的学习笔记','Saved study notes')}</h2>
    {!savedWordsOnly&&(kind==='word'||topicId)&&<form onSubmit={e=>{e.preventDefault();void change('save',{label:topicId??label,note});}}>
      {!topicId&&<label>{say('单词或短语','Word or phrase')}<input required maxLength={180} value={label} onChange={e=>{setLabel(e.target.value);setSaved(false);}}/></label>}
      <label>{topicId?say('写下你的理解','Your understanding'):say('释义或例句（选填）','Meaning or example (optional)')}<textarea required={!!topicId} maxLength={2400} rows={2} value={note} onChange={e=>{setNote(e.target.value);setSaved(false);}}/></label>
      <button className="primary" disabled={!ready||busy||!(topicId?note:label).trim()}>{topicId?say('保存笔记','Save note'):say('保存单词','Save word')}</button>
    </form>}
    {saved&&<p role="status">{say('已保存到你的账号','Saved to your account')}</p>}
    {!ready&&!error&&<p role="status">{say('正在读取…','Loading…')}</p>}
    {error&&<p role="alert">{error} {!ready&&<button className="text-button" onClick={()=>setRetry(value=>value+1)}>{say('重试','Retry')}</button>}</p>}
    {ready&&!topicId&&<ul>{entries.map(row=>{
      const topic=kind==='topic'?topicLinks.get(row.key):undefined;
      return <li key={row.key}>{topic?<a href={'#roadmap/'+topic.path+'/'+row.key}>{topic.title[language]}</a>:<strong>{row.label}</strong>}
        {row.note&&<details><summary>{say('查看笔记','Show note')}</summary><p>{row.note}</p></details>}
        {kind==='word'&&<button type="button" className="secondary" disabled={busy} aria-pressed={!!row.reviewed} onClick={()=>void change('review',{label:row.label,reviewed:!row.reviewed})}>{row.reviewed?say('已复习','Reviewed'):say('标记已复习','Mark reviewed')}</button>}
      </li>;
    })}</ul>}
    {ready&&!topicId&&entries.length===0&&<p className="muted">{kind==='word'?say('保存第一个单词后，可以在这里复习。','Save your first word to review it here.'):say('在课程中写下笔记后，可以从这里继续。','Save a note in a lesson to resume here.')}</p>}
  </section>;
}
