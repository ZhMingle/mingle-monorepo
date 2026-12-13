import { useCallback, useEffect, useRef, useState } from 'react';
import type { LearningOverview,ProgressSummary } from '../shared/learning-progress.ts';
import {resumePath} from '../shared/learning-progress.ts';
import { findLearningPath } from '../shared/paths.ts';
import { request } from './api.ts';
import { useLanguage } from './language.tsx';
import './learning-progress.css';

export function useLearningOverview(route:string,enabled=true){
  const [overview,setOverview]=useState<LearningOverview|null>(null);const [error,setError]=useState('');
  const mounted=useRef(false);const sequence=useRef(0);
  const reload=useCallback(()=>{
    const key=++sequence.current;
    void request<LearningOverview>('study/overview',{}).then(result=>{if(mounted.current&&key===sequence.current){setOverview(result);setError('');}}).catch(e=>{if(mounted.current&&key===sequence.current)setError(e.message);});
  },[]);
  useEffect(()=>{mounted.current=true;if(enabled)reload();return()=>{mounted.current=false;sequence.current++;};},[route,reload,enabled]);
  return {overview,error,reload};
}
export function ProgressMeter({value,label,showTopicCount=true}:{value:ProgressSummary;label:string;showTopicCount?:boolean}){
  const {language}=useLanguage();
  return <div className="learning-meter"><div><strong>{label}</strong><span>{value.completedChecks}/{value.totalChecks} · {value.percent}%</span></div><progress aria-label={label} value={value.completedChecks} max={value.totalChecks||1}/>{showTopicCount&&<small>{language==='zh'?`${value.completedTopics}/${value.totalTopics} 个知识点完成`:`${value.completedTopics}/${value.totalTopics} topics complete`}</small>}</div>;
}
export function LearningProgress({overview,pathId,error,onRetry}:{overview:LearningOverview|null;pathId?:string;error?:string;onRetry:()=>void}){
  const {language}=useLanguage();const say=(en:string,zh:string)=>language==='zh'?zh:en;
  const path=pathId?findLearningPath(pathId):null;
  return <section className="learning-progress" aria-label={say('Learning progress','学习进度')}>
    {error?<p role="alert">{say('Progress could not update.','进度暂时无法更新。')} <button onClick={onRetry}>{say('Retry','重试')}</button></p>:!overview?<p role="status">{say('Loading progress…','正在读取进度…')}</p>:<>
      {path&&overview.paths[path.id]&&<a className="learning-resume" href={resumePath(path,overview.paths[path.id])} aria-label={say(`Continue ${path.name.en} learning`,`继续学习 ${path.name.zh}`)} title={say('Continue where you left off','继续当前学习进度')}><ProgressMeter value={overview.paths[path.id]} label={`${path.name[language]} · ${say('path progress','路线进度')}`}/></a>}
      <a className="learning-resume" href="#roadmap" aria-label={say('View all learning paths','查看全部路线')}><ProgressMeter value={overview.overall} label={say('All available paths','全部已上线路线')}/><span className="learning-all-paths">{say('View all paths →','查看全部路线 →')}</span></a>
      <p>{path?.practiceMode==='response'?say('Practice completion: scenario choice + response. Includes earlier successful attempts; it does not verify life events or predict hiring results.','练习完成度：情境选择题 + 回答练习，保留历次通过结果；不核实经历或预测录用。'):say('Practice completion: choice + code or interview response. Includes earlier successful attempts; not a mastery or curriculum coverage score.','练习完成度：选择题 + 编程或面试回答，保留历次通过结果；不代表掌握程度或全部知识覆盖率。')}</p>
    </>}
  </section>;
}
