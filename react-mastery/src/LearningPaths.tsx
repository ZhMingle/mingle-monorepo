import { TopicCard } from './TopicCard.tsx';
import TopicPractice from './TopicPractice.tsx';
import MixedPractice from './MixedPractice.tsx';
import { ProgressMeter, useLearningOverview } from './LearningProgress.tsx';
import { ReactCoverage } from './ReactCoverage.tsx';
import { SearchMarketingGuide } from './SearchMarketingGuide.tsx';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { learningPaths, findLearningPath } from '../shared/paths.ts';
import { useLanguage } from './language.tsx';
import './learning-paths.css';

export function LearningPaths({reactRoadmap,webAccount,readOnly=false}:{reactRoadmap:ReactNode;webAccount?:'member'|'guest';readOnly?:boolean}) {
  const {language}=useLanguage();
  const say=(en:string,zh:string)=>language==='zh'?zh:en;
  const [selected,setSelected]=useState(()=>location.hash.split('/')[1]??'');
  const [topicId,setTopicId]=useState(()=>location.hash.split('/')[2]??'');
  const [route,setRoute]=useState(()=>location.hash);
  const [query,setQuery]=useState('');
  const [category,setCategory]=useState('all');
  const {overview,reload:reloadProgress}=useLearningOverview(route,!readOnly);
  useEffect(()=>{const sync=()=>{setRoute(location.hash);setSelected(location.hash.split('/')[1]??'');setTopicId(location.hash.split('/')[2]??'');};window.addEventListener('hashchange',sync);return()=>window.removeEventListener('hashchange',sync);},[]);
  const path=findLearningPath(selected);
  const progress=path?overview?.paths[path.id]?.topics??{}:{};
  const topic=path?.stages.flatMap(s=>s.topics).find(t=>t.id===topicId);
  if(readOnly&&path&&topic)return <section className="learning-paths"><a className="path-back" href={`#roadmap/${path.id}`}>{path.name[language]}</a>
    <h1>{topic.title[language]}</h1><p>{topic.goal[language]}</p><h2>{say('Test your understanding','验证理解')}</h2><p>{topic.check[language]}</p>
    <a href={topic.source} target="_blank" rel="noreferrer">{say('Official reference','官方资料')}</a></section>;
  if(path && topic)return route.split('/')[3]==='previous'?<TopicPractice key={topic.id} topic={topic} pathId={path.id}/>:<MixedPractice webAccount={webAccount} key={topic.id} topic={topic} pathId={path.id} reloadProgress={reloadProgress} progress={progress}/>;
  const stages={foundation:say('Foundations','基础'),practice:say('Practice','实践'),advanced:say('Advanced','进阶')};
  return <div className="learning-paths">
    {path ? <>
      <a className="path-back" href="#roadmap">← {say('All learning paths','全部学习路线')}</a>
      {path.id==='react'&&<ReactCoverage/>}
      <div className="page-heading"><div><span className="eyebrow">{path.mode==='labs'?say('Interactive labs','交互练习'):say('Interactive topic practice','知识点交互练习')}</span><h1>{path.name[language]}</h1><p>{path.description[language]}</p></div></div>
      <div className="path-intro"><p><strong>{say('Before you start: ','学习前提：')}</strong>{path.prerequisite[language]}</p><p>{path.category==='marketing'?say('Each topic offers a scenario choice and a short case response, calculation or measurement plan with a changed constraint. Feedback reviews the supplied evidence.','每个主题提供情境选择题，以及带变化条件的案例回答、计算或测量方案；反馈根据所给证据评审。'):path.practiceMode==='response'?say('Each topic offers a scenario choice and a written response with a follow-up. Use true examples; AI feedback assesses the answer, not your history or hiring prospects.','每个主题提供情境选择题和带追问的回答练习。请使用真实经历；AI 反馈只评估回答，不核实经历或预测录用。'):say('Each topic offers a practical choice and a coding task. Meaning matters; no long explanation required.','每个知识点提供选择题和编程题；按含义判分，无需长篇解释。')}</p><a href={path.source} target="_blank" rel="noreferrer">{say('Official reference ↗','官方资料 ↗')}</a></div>
      {path.category==='marketing'&&<SearchMarketingGuide current={path.id}/>}
      {path.stages.map((stage,i)=><section className="path-stage" key={`${path.id}-${stage.id}`}><header><span>0{i+1}</span><h2>{stages[stage.id]}</h2></header><p className="path-project"><strong>{say('Milestone: ','阶段项目：')}</strong>{stage.project[language]}</p><div className="path-topics">{stage.topics.map(topic=><TopicCard key={topic.id} topic={topic} pathId={path.id} progress={progress[topic.id]}/>)}</div></section>)}
      {path.id==='react'&&reactRoadmap&&<details className="path-stage"><summary>{say('Original React labs · executable browser checks','原有 React 实验室 · 浏览器运行检查')}</summary>{reactRoadmap}</details>}
    </>:<>
      <div className="page-heading"><div><span className="eyebrow">{say('YOUR LEARNING PATHS','你的学习路线')}</span><h1>{say('Choose your next skill.','选择下一个技能。')}</h1><p>{say('Learn from a roadmap. Start where your knowledge gets uncertain.','按路线学习，也可以直接从不确定的知识点开始。')}</p></div></div>
      <div className="path-filters"><input aria-label={say('Search paths and topics','搜索路线与知识点')} placeholder={say('Search paths or topics…','搜索路线或知识点…')} value={query} onChange={e=>setQuery(e.target.value)}/><div>{[['all','All','全部'],['frontend','Frontend','前端'],['backend','Backend','后端'],['database','Databases','数据库'],['cloud','Cloud & CI/CD','云平台与 CI/CD'],['tools','Engineering tools','工程工具'],['career','Interviews & career','面试与职业发展'],['marketing','Search Marketing','搜索营销']].map(([id,en,zh])=><button key={id} aria-pressed={category===id} onClick={()=>setCategory(id)}>{say(en,zh)}</button>)}</div></div>
      {category==='marketing'&&<SearchMarketingGuide/>}
      <div className="path-catalog">{learningPaths.filter(p=>(category==='all'||p.category===category)&&JSON.stringify([p.name,p.description,p.stages]).toLowerCase().includes(query.trim().toLowerCase())).map(p=><a key={p.id} className="path-card" href={`#roadmap/${p.id}`}><span className="path-mark">{p.mark}</span><h2>{p.name[language]}</h2><p>{p.description[language]}</p>{overview?.paths[p.id]&&<ProgressMeter value={overview.paths[p.id]} label={say('Practice progress','练习进度')} showTopicCount={false}/>}</a>)}</div>
      {!learningPaths.some(p=>(category==='all'||p.category===category)&&JSON.stringify([p.name,p.description,p.stages]).toLowerCase().includes(query.trim().toLowerCase()))&&<p role="status">{say('No matching paths. Try another topic.','没有匹配路线，请换个关键词。')}</p>}
    </>}
  </div>;
}
