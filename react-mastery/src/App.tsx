import CloudSettings from './CloudSettings.tsx';
import {LearnerNotebook,LearnerSignIn,LearnerSignInPrompt} from './LearnerNotebook.tsx';
import CodexConnection from './CodexConnection.tsx';
import CodeBlock from './CodeBlock.tsx';
import EnglishNotebook, {EnglishNotebookHeading} from './EnglishNotebook.tsx';
import {DailyEnglishReview} from './DailyEnglish.tsx';
import CodeEditor from './CodeEditor.tsx';
import { LearningProgress, useLearningOverview } from './LearningProgress.tsx';
import { LearningPaths } from './LearningPaths.tsx';
import { useLanguage } from './language.tsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Braces, Check, CheckCheck, CheckCircle2, ChevronRight, Circle, Code2, Compass, FileCheck2, GraduationCap, Layers3, Lightbulb, Link2, LoaderCircle, Map, MessageCircle, Play, RefreshCw, Settings2, ShieldCheck, Sparkles, Target, Terminal, Timer, X } from 'lucide-react';
import type { Assessment, Bootstrap, Challenge, Lesson, LessonId, LearningSession, SessionMode, SessionPayload, Stage } from '../shared/types.ts';
import { roadmap } from '../shared/curriculum.ts';
import { evidenceGates } from '../shared/mastery.ts';
import { bootstrap, loadSession, request } from './api.ts';
import { runCode } from './sandbox.ts';
import { explanationRequirements } from '../shared/explanation-guide.ts';
import UnderstandingLab from './UnderstandingLab.tsx';
import {findLearningPath} from '../shared/paths.ts';
import { usePresentation } from './usePresentation.ts';

const retiredPages=new Set(['lab','review','evidence']);
type Page = 'english' | 'home' | 'roadmap' | 'review' | 'evidence' | 'settings' | 'lesson' | 'lab';
const stageInfo: { id: Stage; title: string; label: string }[] = [
  { id: 'learn', title: 'Understand', label: 'Mental model' }, { id: 'predict', title: 'Predict', label: 'Recall' },
  { id: 'build', title: 'Build', label: 'Practice' }, { id: 'explain', title: 'Explain', label: 'Teach back' }, { id: 'transfer', title: 'Transfer', label: 'New context' }
];
const statusLabel: Record<string, string> = { learning: 'Learning', provisional: 'First proof', retained: 'Retained', review_due: 'Review due' };


function Rubric({ value: original }: { value: Assessment }) {
  const { t,language } = useLanguage();
  const {view,switchingLanguage,translationError,retryTranslation}=usePresentation(original,language);
  const value=view!;
  const labels = { correctness: t("Correctness"), causality: t("Causality"), clarity: t("Clarity"), transfer: t("Transfer") };
  return <section className={`rubric ${value.passed ? 'passed' : ''}`}>
    {switchingLanguage&&<p role="status">{language==='zh'?'正在切换反馈语言…':'Translating feedback…'}</p>}
    {translationError&&<p role="alert">{translationError} <button onClick={retryTranslation}>{language==='zh'?'重试翻译':'Retry translation'}</button></p>}
    <div className="rubric-title"><ShieldCheck size={18} /><strong>{value.passed ? t("Explanation verified") : t("Let’s make this clearer")}</strong><span>{t("AI rubric · v1")}</span></div>
    <p>{value.summary}</p>
    <div className="score-grid">{Object.entries(value.scores).map(([key, score]) => <div key={key}><span>{labels[key as keyof typeof labels]}</span><strong>{score}<small>/3</small></strong><div className="score-track"><i style={{ width: `${score / 3 * 100}%` }} /></div></div>)}</div>
    {value.evidence.length > 0 && <div className="quotes"><span className="tiny-label">{t("IN YOUR OWN WORDS")}</span>{value.evidence.map((quote, i) => <blockquote key={i}>“{quote}”</blockquote>)}</div>}
    {value.misconceptions.map((item, i) => <p className="misconception" key={i}>{item}</p>)}
    <div className="followup"><MessageCircle size={17} /><div><strong>{t("Think one step further")}</strong><p>{value.followUp}</p></div></div>
    <p className="muted">{value.nextStep}</p>
  </section>;
}

export default function App() {
  const { language, setLanguage, t } = useLanguage();
  const date = (value: string) => new Date(value).toLocaleString(language === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const [textIncrease, setTextIncrease] = useState(() => {
    try {
      const stored = Number(localStorage.getItem('clarity.smallTextIncrease'));
      return Number.isFinite(stored) ? Math.min(8, Math.max(0, Math.round(stored))) : 0;
    } catch { return 0; }
  });
  useEffect(() => {
    try { localStorage.setItem('clarity.smallTextIncrease', String(textIncrease)); } catch { /* Keep the control usable when storage is unavailable. */ }
  }, [textIncrease]);
  const [data, setData] = useState<Bootstrap | null>(null);
  const updateConnection = useCallback((connection: Bootstrap['connection']) => {
    setData(current => current ? {...current, connection} : current);
  }, []);
  const visitor=data?.storage==='browser';
  const topbarRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const topbar = topbarRef.current;
    if (!topbar) return;
    const update = () => document.documentElement.style.setProperty('--topbar-height', `${topbar.getBoundingClientRect().height}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(topbar);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--topbar-height');
    };
  }, [!!data]);
  const [pathId,setPathId]=useState(()=>location.hash.split('/')[1]??'');
  const activePath=findLearningPath(pathId);
  const [recentPathId,setRecentPathId]=useState(()=>{
    const routeId=location.hash.startsWith('#roadmap/')?location.hash.split('/')[1]:'';
    if(findLearningPath(routeId))return routeId;
    try{const stored=localStorage.getItem('clarity.lastLearningPath');if(stored&&findLearningPath(stored))return stored;}catch{/* Use the default path when storage is unavailable. */}
    return 'react';
  });
  const [page, setPage] = useState<Page>(()=>{const name=location.hash.slice(1).split('/')[0]||'home';return (retiredPages.has(name)?'home':name) as Page;});
  useEffect(()=>{
    const syncRecentPath=()=>{
      // Keep the current route authoritative while learning; a desk tab follows
      // the newest stored route, including visits made in another tab.
      const routeId=location.hash.startsWith('#roadmap/')?location.hash.split('/')[1]:'';
      if(findLearningPath(routeId))return;
      try{const stored=localStorage.getItem('clarity.lastLearningPath');if(stored&&findLearningPath(stored))setRecentPathId(stored);}catch{/* Keep the current in-memory selection. */}
    };
    const storage=(event:StorageEvent)=>{if(event.key==='clarity.lastLearningPath')syncRecentPath();};
    const visible=()=>{if(document.visibilityState==='visible')syncRecentPath();};
    syncRecentPath();
    window.addEventListener('storage',storage);
    window.addEventListener('focus',syncRecentPath);
    window.addEventListener('hashchange',syncRecentPath);
    document.addEventListener('visibilitychange',visible);
    return()=>{window.removeEventListener('storage',storage);window.removeEventListener('focus',syncRecentPath);window.removeEventListener('hashchange',syncRecentPath);document.removeEventListener('visibilitychange',visible);};
  },[]);
  const {overview,error:progressError,reload:reloadProgress}=useLearningOverview(page);
  const [payload, setPayload] = useState<SessionPayload | null>(null);
  const [stage, setStage] = useState<Stage>('learn');
  const [working, setWorking] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [openReference, setOpenReference] = useState('');
  const [draft, setDraft] = useState(''); const [transferDraft, setTransferDraft] = useState('');
  const [answer, setAnswer] = useState(''); const [transferAnswer, setTransferAnswer] = useState('');
  const [choice, setChoice] = useState<number | null>(null);
  const [predictionFeedback, setPredictionFeedback] = useState('');
  const [showSaved, setShowSaved] = useState(false);
  const activeSessionId = useRef<string | null>(null);
  const session = payload?.session;
  const lesson = data?.lessons.find(l => l.id === session?.lessonId);
  const proved = data?.progress.filter(p => ['provisional', 'retained'].includes(p.status)).length ?? 0;
  const due = data?.progress.filter(p => p.status === 'review_due') ?? [];

  function go(next: Page, id?: string) { if(retiredPages.has(next))next='home'; setPage(next); location.hash = next === 'lesson' ? `lesson/${id ?? activeSessionId.current ?? ''}` : next === 'roadmap' && id ? `roadmap/${id}` : next; setError(''); }
  function apply(next: SessionPayload, replaceDraft = false) {
    activeSessionId.current = next.session.id;
    setPayload(next);
    setData(old => old ? { ...old, progress: next.progress, sessions: [next.session, ...old.sessions.filter(s => s.id !== next.session.id)] } : old);
    if (replaceDraft) { setDraft(next.session.draft || next.challenge.starter); setTransferDraft(next.session.transferDraft || next.transferChallenge.starter); setAnswer(next.session.explanationText); setTransferAnswer(next.session.transferText); setStage(next.session.stage); setChoice(next.session.prediction?.choice ?? null); setPredictionFeedback(''); }
  }
  async function start(id: LessonId, mode: SessionMode = 'practice', force = false) {
    if(visitor){go('roadmap',`react/react.${id}`);return;}
    setError(''); setWorking("Opening your lesson");
    try {
      const old = !force && mode === 'practice' ? data?.sessions.find(s => s.lessonId === id) : null;
      const next = old ? await loadSession(old.id) : await request<SessionPayload>('session', { lessonId: id, mode });
      apply(next, true); go('lesson', next.session.id);
    } catch (e) { setError((e as Error).message); } finally { setWorking(''); }
  }
  useEffect(() => {
    let live = true;
    const route = () => {
      const [requested, id] = location.hash.slice(1).split('/');
      const name=retiredPages.has(requested)?'home':requested;
      if(name!==requested)location.replace('#home');
      setPage((name || 'home') as Page);
      setPathId(name==='roadmap'?id??'':'');
      if(name==='roadmap'&&findLearningPath(id)){
        setRecentPathId(id);
        try{localStorage.setItem('clarity.lastLearningPath',id);}catch{/* Keep the current selection in memory. */}
      }
      if (name === 'lesson' && id && id !== activeSessionId.current) void loadSession(id).then(value => { if (live) apply(value, true); }).catch(e => { if (live) setError(e.message); });
    };
    bootstrap().then(value => { if (live) { setData(value); route(); } }).catch(e => { if (live) setError(e.message); });
    window.addEventListener('hashchange', route); return () => { live = false; window.removeEventListener('hashchange', route); };
  }, []);
  // Save drafts only; grading and mastery are separate explicit actions.
  useEffect(() => {
    if (!session) return;
    const timeout = setTimeout(() => { void request('draft', { sessionId: session.id, stage, draft, transferDraft, explanationText: answer, transferText: transferAnswer }).then(() => { setShowSaved(true); }).catch(() => { setShowSaved(false); }); }, 650);
    return () => clearTimeout(timeout);
  }, [session?.id, stage, draft, transferDraft, answer, transferAnswer]);
  useEffect(() => { setShowSaved(false); }, [draft, transferDraft, answer, transferAnswer]);
  async function move(next: Stage) {
    if (!session) return;
    try { await request('draft', { sessionId: session.id, stage: next, draft, transferDraft, explanationText: answer, transferText: transferAnswer }); setStage(next); setError(''); }
    catch (e) { setError((e as Error).message); }
  }
  async function predict() {
    if (!session || choice === null) return; setWorking("Checking your prediction"); setError('');
    try { const next = await request<SessionPayload & { feedback: string }>('predict', { sessionId: session.id, choice }); apply(next); setPredictionFeedback(next.feedback); }
    catch (e) { setError((e as Error).message); } finally { setWorking(''); }
  }
  async function hint(area?: 'build' | 'explain' | 'transfer') {
    if (!session) return;
    try { const next = await request<SessionPayload & { hint: string }>('hint', { sessionId: session.id, area: area ?? (stage === 'explain' ? 'explain' : stage === 'transfer' ? 'transfer' : 'build') }); apply(next); setNotice(next.hint); }
    catch (e) { setError((e as Error).message); }
  }
  async function viewReference(transfer = false, code = false) {
    if (!session) return;
    setWorking("Opening the reference answer"); setError('');
    try {
      const next = await request<SessionPayload>('reference', { sessionId: session.id, area: code ? (transfer ? 'transfer-code' : 'build-code') : (transfer ? 'transfer' : 'explain') });
      apply(next);
      setOpenReference(`${session.id}:${code ? (transfer ? 'transfer-code' : 'build-code') : (transfer ? 'transfer' : 'explain')}`);
    } catch (e) { setError((e as Error).message); } finally { setWorking(''); }
  }
  async function run(transfer = false) {
    if (!payload) return; setWorking("Running React in the isolated browser"); setError('');
    try { const report = await runCode(transfer ? payload.transferChallenge : payload.challenge, transfer ? transferDraft : draft); const next = await request<SessionPayload>('run', { sessionId: payload.session.id, transfer, report }); apply(next); }
    catch (e) { setError((e as Error).message); } finally { setWorking(''); }
  }
  async function explain(transfer = false) {
    if (!session) return; setWorking("Codex is checking your reasoning"); setError('');
    try { const next = await request<SessionPayload>('assess', { sessionId: session.id, transfer, answer: transfer ? transferAnswer : answer }); apply(next); }
    catch (e) { setError((e as Error).message); } finally { setWorking(''); }
  }
  function editor(challenge: Challenge, transfer = false) {
    const code = transfer ? transferDraft : draft; const report = transfer ? session?.transfer : session?.build;
    const fresh = report?.code === code;
    const reference = payload?.referenceAnswers?.[transfer ? 'transfer-code' : 'build-code'];
    return <div className="coding-workspace">
      <div className="challenge-brief"><span className="eyebrow">{transfer ? t("NEW CONTEXT · NO COPY-PASTE") : t("YOUR HANDS, YOUR UNDERSTANDING")}</span><h2>{t(challenge.title)}</h2><p>{t(challenge.brief)}</p><ul>{challenge.criteria.map(c => <li key={c}><Check size={14}/>{t(c)}</li>)}</ul></div>
      <section className="code-support" aria-label={transfer ? t("Transfer coding help") : t("Coding help")}>
        <h3>{t("Need a hand with this task?")}</h3>
        <p>{t("Edit Exercise only. The runner supplies inputs. Keep test identifiers and match the required output.")}</p>
        <div className="reference-actions"><button className="secondary" disabled={!!working} onClick={() => void hint(transfer ? 'transfer' : 'build')}><Lightbulb size={16}/> {" " + t("Get a hint")}</button><button className="secondary" disabled={!!working} onClick={() => void viewReference(transfer, true)}><BookOpen size={16}/> {" " + t("View reference code")}</button></div>
        <p>{t("Help marks assisted practice; your code stays unchanged.")}</p>
        {reference && <details className="reference-answer" open={openReference === `${session!.id}:${transfer ? 'transfer-code' : 'build-code'}`}><summary>{t("Reference code ·") + " "}{transfer ? t("transfer task") : t("build task")}</summary>{reference.paragraphs.map(p => <p key={p}>{t(p)}</p>)}<CodeBlock code={reference.code} language="JSX" pathId="react" label={t("Reference code")}/><p>{t("Read the changes, then edit your own code and run the checks. Viewing this solution does not pass the exercise automatically.")}</p></details>}
      </section>
      <div className="editor"><div className="editor-bar"><span><span className="file-dot"/> {" " + t("Exercise.jsx")}</span><span>{t("React provided · JSX supported")}</span></div><CodeEditor key={`${session!.id}:${transfer ? "transfer" : "build"}`} language="JSX" pathId="react" value={code} starter={challenge.starter} maxLength={20000} label={transfer ? t("Transfer code editor") : t("React code editor")} disabled={!!working} onChange={next=>(transfer ? setTransferDraft : setDraft)(next)}/><div className="editor-footer"><span><ShieldCheck size={13}/> {" " + t("Isolated browser · no server execution")}</span><button className="run-button" disabled={!!working} onClick={() => void run(transfer)}>{working ? <LoaderCircle size={15} className="spin"/> : <Play size={15}/>} {" " + t("Run checks")}</button></div></div>
      {report && <div className="test-panel"><div className="test-heading"><Terminal size={16}/><strong>{fresh ? `${report.tests.filter(t => t.passed).length} / ${report.tests.length} ${t("checks passed")}` : t("Code changed · run checks again")}</strong>{fresh && report.passed && <CheckCircle2 size={17} className="green"/>}</div>{report.tests.map(check => <div className="test-row" key={check.name}>{fresh && check.passed ? <CheckCircle2 size={15} className="green"/> : <Circle size={15}/>}<span>{t(check.name)}</span>{fresh && !check.passed && <small>{t(check.detail)}</small>}</div>)}{report.error && <p className="misconception">{report.error}</p>}</div>}
    </div>;
  }
  function explanation(transfer = false) {
    const text = transfer ? transferAnswer : answer; const result = transfer ? session?.transferExplanation : session?.explanation;
    const reference = payload?.referenceAnswers?.[transfer ? 'transfer' : 'explain'];
    const requirements = lesson ? explanationRequirements(lesson.id, transfer) : [];
    const guidance = <>
      <section className="answer-requirements" aria-label={t("Answer requirements")}>
        <h3>{t("Cover these four points")}</h3>
        <ol>{requirements.map(item => <li key={item}>{t(item)}</li>)}</ol>
        <details className="pass-requirement"><summary>{t("Passing criteria")}</summary><p>{t("Each dimension needs 2/3 or more, grounded in your explanation, with no conceptual errors. Hints or answers make this assisted practice.")}</p></details>
      </section>
      <div className="reference-actions"><button className="secondary" disabled={!!working} onClick={() => void viewReference(transfer)}><BookOpen size={16}/> {" " + t("View reference answer")}</button><p>{t("Marks assisted practice. Your draft stays unchanged.")}</p></div>
      {reference && <details className="reference-answer" open={openReference === `${session!.id}:${transfer ? 'transfer' : 'explain'}`}><summary>{t("Reference answer · authored learning example")}</summary><p className="reference-notice">{t("Read, then explain in your own words.")}</p>{reference.paragraphs.map(p => <p key={p}>{t(p)}</p>)}<CodeBlock code={reference.code} language="JSX" pathId="react" label={t("Reference code")}/>{transfer && <><h3>{t("Applying it to the transfer task")}</h3><p>{t(reference.transfer)}</p><p>{t("Also answer your previous AI follow-up below. It is specific to your earlier response and is not answered automatically by this reference.")}</p></>}<a className="text-button" href={lesson?.source} target="_blank" rel="noreferrer">{t("Read the official React explanation") + " "}<ArrowUpRight size={14}/></a><p>{t("Ready to try without help?")}</p><button className="primary" disabled={!!working} onClick={() => void start(session!.lessonId, 'assessment', true)}>{t("Start a fresh independent check") + " "}<ArrowRight size={16}/></button></details>}
    </>;
    return <div className="explanation-workspace"><span className="eyebrow">{transfer ? t("PROVE YOU CAN TRANSFER IT") : t("THE FEYNMAN CHECK")}</span><h2>{transfer ? t("A new context. The same principle?") : t("Explain your solution.")}</h2><p className="description">{transfer ? t("Explain the new task and answer the follow-up.") : t("Explain why it works and give a new example. Any language is fine.")}</p>{guidance}{transfer && session?.explanation?.followUp && <div className="followup"><MessageCircle size={17}/><div><strong>{t("Previous follow-up")}</strong><p>{session.explanation.followUp}</p></div></div>}<textarea className="explain-input" aria-label={transfer ? t("Transfer explanation") : t("Explain your understanding")} value={text} onChange={e => (transfer ? setTransferAnswer : setAnswer)(e.target.value)} placeholder={t("What it does, why it works, and a new example…")} disabled={!!working}/><div className="writing-footer"><span>{text.length} {" " + t("characters · Codex usage only on submission")}</span><button className="primary" disabled={!!working || text.trim().length < 40} onClick={() => void explain(transfer)}>{working ? <LoaderCircle size={16} className="spin"/> : <Sparkles size={16}/>} {" " + t("Check my understanding")}</button></div>{result && <Rubric value={result}/>}</div>;
  }
  if (!data) return <div className="loading-page"><div className="brand-mark">c</div><h2>{t("Opening your learning desk")}</h2>{error ? <p role="alert">{t(error)}</p> : <LoaderCircle className="spin"/>}</div>;
  const suggested = data.lessons.find(l => !data.progress.find(p => p.lessonId === l.id && ['provisional', 'retained'].includes(p.status))) ?? data.lessons[0];
  const gates = session ? evidenceGates(session) : null;
  const cloud=data.storage==='cloud';
  const member=data.workspaceAccess==='other-account';
  const hosted=cloud||visitor;
  const allContentPassed = session && session.build?.passed && session.explanation?.passed && session.transfer?.passed && session.transferExplanation?.passed;
  return <div className={`app-shell ${page === 'lab' ? 'lab-mode' : ''} ${page === 'roadmap' ? 'paths-mode' : ''}`} style={{ '--small-text-increase': `${textIncrease}px` } as CSSProperties}>
    <aside className="sidebar"><button className="brand" onClick={() => go('home')}><span className="brand-mark">c<span/></span><span>clarity<small>{t("DEVELOPER LEARNING LAB")}</small></span></button><div className="workspace-label">{t("PERSONAL WORKSPACE")}</div><nav>{[{ id: 'home', icon: Compass, name: t("Learning desk") },  { id: 'roadmap', icon: Map, name: t("Learning paths") }, { id: 'english', icon: BookOpen, name: language==='zh'?'英语积累':'English notebook' }].map(({ id, icon: Icon, name }) => <button key={id} className={page === id ? 'active' : ''} onClick={() => go(id as Page)}><Icon size={19}/>{t(name)}{id === 'review' && due.length > 0 && <span className="nav-count">{due.length}</span>}{id === 'home' && page === 'home' && <i/>}</button>)}</nav><div className="sidebar-path"><div className="sidebar-path-icon"><Braces size={22}/></div><strong>{t("React Developer")}</strong><span>{t("From foundations to fluency")}</span><div className="path-track"><i style={{ width: `${proved / data.lessons.length * 100}%` }}/></div><div className="path-small"><span>{proved} {" " + t("of") + " "}{data.lessons.length} {" " + t("topics proved")}</span><span>{Math.round(proved / data.lessons.length * 100)}%</span></div><button onClick={() => go('roadmap')}>{t("Explore your path") + " "}<ArrowUpRight size={14}/></button></div><div className="sidebar-bottom"><button className="connection" onClick={() => go('settings')}><span className={`connection-dot ${(hosted ? member||cloud : data.connection.available) ? '' : 'offline'}`}/><span>{hosted?(language==='zh'?'我的账号':'My account'):t("Codex local connection")}<small>{hosted?(member||cloud?(language==='zh'?'已登录':'Signed in'):(language==='zh'?'登录':'Sign in')):data.connection.available?(language==='zh'?'已登录 · 可使用 Codex':'Signed in · Codex available'):t("Setup needed")}</small></span><Settings2 size={16}/></button><div className="local-person"><span>{t("ME")}</span><div><strong>{t("Your learning space")}</strong><small>{visitor?(language==='zh'?'个人进度保持私密':'Personal progress stays private'):cloud?(language==='zh'?'私密 · 云端保存':'Private · saved online'):t("Private · stored on this computer")}</small></div></div></div></aside>
    <main className="main"><header className={`topbar ${page==='english'?'english-topbar':''}`} ref={topbarRef}>{page==='english'?<EnglishNotebookHeading/>:<span>{t("My workspace") + " "}<ChevronRight size={14}/><strong>{page === 'lesson' ? t(lesson?.english ?? "Lesson") : { english: language==='zh'?'英语积累':'English notebook', home: t("Learning desk"), lab: t("Understanding lab"), roadmap: t("Learning paths"), review: t("Review queue"), evidence: t("Evidence journal"), settings: t("Connection & data") }[page] ?? t("Learning desk")}</strong>{page==='roadmap'&&activePath&&<><ChevronRight size={14}/><a href={`#roadmap/${activePath.id}`}>{activePath.name[language]}</a></>}</span>}<div className="topbar-controls"><div className="language-control"><span>{t("Language")}</span><button type="button" className="language-toggle" lang={language === "en" ? "zh-CN" : "en"} aria-label={language === "en" ? "Switch to Chinese" : "切换到英文"} title={language === "en" ? "Switch to Chinese" : "切换到英文"} onClick={() => setLanguage(language === "en" ? "zh" : "en")}>{language === "en" ? "中文" : "English"}<span aria-hidden="true"> ⇄</span></button></div><label className="text-size-control"><span>{t("Small text")}</span><input type="range" min="0" max="8" step="1" value={textIncrease} aria-label={t("Small text size increase")} aria-valuetext={`+${textIncrease} pixels from default`} onChange={event => setTextIncrease(Number(event.target.value))}/><output>+{textIncrease}px</output><button type="button" onClick={() => setTextIncrease(0)} disabled={textIncrease === 0}>{t("Reset")}</button></label><button className="storage-status" onClick={()=>go('settings')}>{visitor&&!member?(language==='zh'?'登录保存记录':'Sign in to save'):hosted?(language==='zh'?'云端保存':'Saved online'):t("LOCAL FIRST")}</button><button className="icon-button export-evidence-button" data-tooltip={t("Export learning evidence")} aria-label={t("Export learning evidence")} disabled={visitor} onClick={() => { location.href = '/api/export'; }}><ArrowDownToLine size={18}/></button></div></header>
      <div className={`page-content ${page === 'lesson' ? 'lesson-page' : ''}`}>
      {data.workspaceAccess==='signed-out'&&<LearnerSignInPrompt/>}
      {error && <div className="error-banner" role="alert"><span>{t(error)}</span><button aria-label={t("Dismiss error")} onClick={() => setError('')}><X size={16}/></button></div>}
      {page === 'lab' && <UnderstandingLab/>}
      {page==='home'&&hosted&&<section className="learner-notebook">{member||cloud?<a className="primary" href="#english">{language==='zh'?'打开我的单词本':'Open my wordbook'}</a>:<><h2>{language==='zh'?'登录保存单词和学习笔记':'Sign in to save words and study notes'}</h2><LearnerSignIn returnTo="#english"/></>}</section>}
      {(page==='home'||page==='english')&&(!hosted||member||cloud)&&<DailyEnglishReview/>}
      {page === 'english' && <>
        {(!hosted||cloud||member)&&<EnglishNotebook member={member}/>}
        {(cloud||member)&&<LearnerNotebook savedWordsOnly/>}
        {hosted&&!cloud&&!member&&<section className="learner-notebook"><h2>{language==='zh'?'登录保存自己的单词':'Sign in to save your words'}</h2><LearnerSignIn returnTo="#english"/></section>}
      </>}
      {page === 'home' && <><div className="page-heading"><div><span className="eyebrow">{t("A LITTLE DEEPER, EVERY DAY")}</span><h1>{t("Your learning desk")}<span className="heading-dot">.</span></h1><p>{t("Make each concept something you can use and explain with confidence.")}</p></div><div className="date-chip"><span className="tiny-label">{t("YOUR FOCUS")}</span><strong>{findLearningPath(recentPathId)?.name[language]} · {t("One topic at a time")}</strong></div></div>
        <section className="hero"><div className="hero-content"><span className="hero-tag"><Sparkles size={13}/> {" " + t("LEARN FOR UNDERSTANDING")}</span><h2>{t("Understand it.")}<br/>{t("Build it.") + " "}<em>{t("Explain it.")}</em></h2><p>{t("Build the confidence to solve it independently and explain why.")}<br/>{t("Prove your understanding through practice, AI questions, and new contexts.")}</p><button className="dark-button" onClick={() => go('roadmap')} disabled={!!working}>{t("Browse learning paths") + " "}<ArrowRight size={18}/></button><div className="hero-caption"><ShieldCheck size={14}/> {" " + t("Progress backed by evidence, not watch time.")}</div></div><div className="hero-art" aria-label={t("Understand, build, explain: three connected proofs of learning")}><div className="art-grid"/><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="art-card art-understand"><span className="art-icon purple"><Lightbulb size={21}/></span><div><small>{t("01 / MAKE SENSE OF IT")}</small><strong>{t("I understand why.")}</strong></div><CheckCircle2 size={17}/></div><div className="art-card art-build"><span className="art-icon lime"><Code2 size={21}/></span><div><small>{t("02 / MAKE IT WORK")}</small><strong>{t("I can build it.")}</strong></div><CheckCircle2 size={17}/></div><div className="art-card art-explain"><span className="art-icon peach"><MessageCircle size={21}/></span><div><small>{t("03 / MAKE IT CLEAR")}</small><strong>{t("I can teach it.")}</strong></div><CheckCircle2 size={17}/></div><span className="art-spark star-one">✦</span><span className="art-spark star-two">✧</span><span className="art-bottom">{t("ONE CONCEPT. THREE KINDS OF PROOF.")}</span></div></section>
        <LearningProgress overview={overview} pathId={recentPathId} error={progressError} onRetry={reloadProgress}/>
        <div className="home-stats"><div><span className="stat-icon"><Target size={20}/></span><div><strong>{proved}<small> / {data.lessons.length}</small></strong><span>{t("Topics with independent proof")}</span></div></div><div><span className="stat-icon lavender"><CheckCheck size={20}/></span><div><strong>{data.progress.filter(p => p.status === 'retained').length}</strong><span>{t("Passed a delayed recall check")}</span></div></div><div><span className="stat-icon sand"><RefreshCw size={20}/></span><div><strong>{due.length}</strong><span>{t("Topics ready for review")}</span></div></div></div>
        <div className="home-bottom"><section className="next-lesson"><div className="section-heading"><h3>{t("Your next small breakthrough")}</h3><button className="text-button" onClick={() => go('roadmap')}>{t("View roadmap") + " "}<ArrowUpRight size={15}/></button></div><div className="next-content"><div className="lesson-visual"><span>{t("&lt; / &gt;")}</span><small>{t("REACT FOUNDATIONS")}</small><div className="mini-code-lines"><i/><i/><i/></div></div><div className="next-details"><span className="pill">{t(suggested.level)}</span><h3>{t(suggested.english)}</h3><p>{t(suggested.title)}</p><div className="lesson-meta"><span><Timer size={14}/>{suggested.minutes} {" " + t("min")}</span><span><Layers3 size={14}/>{t("2 question types")}</span></div><button className="primary" onClick={() => go('roadmap', `react/react.${suggested.id}`)}>{t("Open learning lab") + " "}<ArrowRight size={16}/></button></div></div></section><section className="how-card"><span className="small-icon"><ShieldCheck size={21}/></span><h3>{t("What counts as “I know it”?")}</h3><p>{t("A correct answer is a start. Show you can apply a concept independently, explain why it works, and use it in a new context.")}</p><div className="how-step"><span>01</span><p><strong>{t("Make it work")}</strong>{t("Run real code and check boundary cases")}</p></div><div className="how-step"><span>02</span><p><strong>{t("Make it make sense")}</strong>{t("Get AI feedback grounded in your own explanation")}</p></div><div className="how-step"><span>03</span><p><strong>{t("Make it stick")}</strong>{t("Return later to test recall with a different task")}</p></div></section></div>
      </>}
      {page === 'roadmap' && <LearningPaths webAccount={hosted?(cloud||member?'member':'guest'):undefined} reactRoadmap={<div className="roadmap-list">{roadmap.map(phase => <section className="roadmap-phase" key={phase.phase}><div className="phase-number">{phase.phase}</div><div className="phase-body"><span className="eyebrow">{t(phase.subtitle)}</span><h2>{t(phase.title)}</h2><div className="topic-grid">{phase.items?.map(id => { const l = data.lessons.find(l => l.id === id)!; const p = data.progress.find(p => p.lessonId === id); return <button className="topic-card" key={id} onClick={() => void start(l.id)}><span className="topic-top"><Braces size={20}/><span className={`pill ${p ? 'mint' : ''}`}>{p ? t(statusLabel[p.status]) : t("Ready to learn")}</span></span><h3>{t(l.english)}</h3><p>{t(l.title)}</p><div><span>{l.minutes} {" " + t("min · Understand / Build / Explain")}</span><ArrowRight size={17}/></div></button>; })}{phase.planned?.map(name => <div className="planned-topic" key={name}><Circle size={15}/><span>{t(name)}</span><small>{t("Planned")}</small></div>)}</div></div></section>)}</div>}/>}
      {page === 'review' && <><div className="page-heading"><div><span className="eyebrow">{t("MAKE IT STICK")}</span><h1>{t("Meet your knowledge again.")}</h1><p>{t("After an independent pass, return for a delayed check. Practice anytime; retention evidence requires the scheduled review.")}</p></div></div>{data.progress.filter(p => p.reviewAt).length === 0 ? <div className="empty-state"><RefreshCw size={36}/><h2>{t("Your review queue starts with a first proof.")}</h2><p>{t("Pass an independent concept check to start your review schedule.")}</p><button className="primary" onClick={() => void start(suggested.id)}>{t("Build my first proof") + " "}<ArrowRight size={16}/></button></div> : <div className="review-grid">{data.progress.filter(p => p.reviewAt).map(p => { const l = data.lessons.find(l => l.id === p.lessonId)!; const ready = p.status === 'review_due'; return <div className="review-card" key={p.lessonId}><span className={`pill ${ready ? 'mint' : ''}`}>{ready ? t("Ready for recall") : t("Scheduled")}</span><h2>{t(l.english)}</h2><p>{t(l.title)}</p><div className="review-time"><Timer size={17}/>{date(p.reviewAt!)}</div><button className={ready ? 'primary' : 'secondary'} onClick={() => void start(l.id, ready ? 'review' : 'practice', true)}>{ready ? t("Take delayed check") : t("Practice without advancing review")}<ArrowRight size={16}/></button></div>; })}</div>}</>}
      {page === 'evidence' && <><div className="page-heading"><div><span className="eyebrow">{t("YOUR UNDERSTANDING, MADE VISIBLE")}</span><h1>{t("A journal of real progress.")}</h1><p>{t("Your predictions, code checks, hints, and AI assessments are saved locally.")}</p></div><a className="secondary" href="/api/export"><ArrowDownToLine size={16}/> {" " + t("Export evidence")}</a></div>{data.sessions.length === 0 ? <div className="empty-state"><FileCheck2 size={36}/><h2>{t("No borrowed confidence. Just your own evidence.")}</h2><p>{t("Start a practice session to build your first learning record.")}</p><button className="primary" onClick={() => void start(suggested.id)}>{t("Start learning") + " "}<ArrowRight size={16}/></button></div> : <div className="journal-list">{data.sessions.map(s => { const l = data.lessons.find(l => l.id === s.lessonId)!; const g = evidenceGates(s); return <button className="journal-row" key={s.id} onClick={() => { void loadSession(s.id).then(p => { apply(p, true); go('lesson'); }); }}><span className="journal-icon"><FileCheck2 size={22}/></span><div><h3>{t(l.english)}</h3><p>{date(s.createdAt)} · {t(s.mode)} · {s.hintsUsed} {" " + t("hints")}</p></div><div className="evidence-dots">{Object.entries(g).map(([key, pass]) => <span key={key} className={pass ? 'checked' : ''} title={t(key)}>{pass ? <Check size={13}/> : <Circle size={12}/>}</span>)}</div><ChevronRight size={18}/></button>; })}</div>}</>}
      {page === 'settings' && (hosted?<CloudSettings signedIn={member||cloud} owner={cloud}/>:<><div className="page-heading"><div><span className="eyebrow">{t("LOCAL BY DESIGN")}</span><h1>{t("Your workspace, your evidence.")}</h1><p>{t("This version runs locally for individual learning. No additional account or API key is needed.")}</p></div></div><section className="settings-card"><div className="settings-icon"><Sparkles size={26}/></div><div><h2>{t("Codex local sign-in")}</h2><p>{t(data.connection.message)}</p><CodexConnection connection={data.connection} onConnection={updateConnection}/></div></section><section className="settings-card"><div className="settings-icon"><ShieldCheck size={26}/></div><div><h2>{t("Learning evidence stays local")}</h2><p>{t("Answers, code, and assessments are saved in react-mastery/data/learning.sqlite. Only the code and explanations you submit for assessment are sent to Codex.")}</p><p className="muted">{t("Code checks run in an isolated browser frame for personal practice feedback, not certification. AI assessments can make mistakes; review the quoted evidence alongside the official React documentation.")}</p><a className="secondary" href="/api/export">{t("Export my evidence") + " "}<ArrowDownToLine size={15}/></a></div></section><section className="settings-card"><div className="settings-icon"><BookOpen size={26}/></div><div><h2>{t("Built for a long learning journey")}</h2><p>{t("Curriculum, assessment rules, AI integration, and mastery decisions are maintained separately. A pass requires code checks, four explanation dimensions, and transfer to a new context. Delayed reviews provide retention evidence.")}</p><a href="https://react.dev/learn" target="_blank" rel="noreferrer" className="text-button">{t("React official learning guide") + " "}<ArrowUpRight size={15}/></a></div></section></>)}
      {page === 'lesson' && (!payload || !lesson ? <div className="empty-state"><GraduationCap size={36}/><h2>{t("Choose a concept to begin.")}</h2><button className="primary" onClick={() => go('roadmap')}>{t("Open roadmap") + " "}<ArrowRight size={16}/></button></div> : <><div className="lesson-title"><button className="text-button" onClick={() => go('roadmap')}><ArrowLeft size={15}/> {" " + t("Your roadmap")}</button><div><span className="pill">{t(lesson.level)}</span><span className={`independent-badge ${session!.hintsUsed ? 'assisted' : ''}`}><ShieldCheck size={13}/>{session!.hintsUsed ? t("Assisted practice") : t("Independent attempt")}</span><span className="save-label">{showSaved ? <><Check size={13}/> {" " + t("Draft saved locally")}</> : t("Draft autosave")}</span></div><h1>{t(lesson.title)}</h1><p>{t(lesson.english)} <span>·</span> {lesson.minutes} {" " + t("min focused practice")}</p></div><div className="stage-tabs">{stageInfo.map((s, i) => <button key={s.id} onClick={() => void move(s.id)} className={stage === s.id ? 'active' : ''}><span>{i + 1}</span><div><strong>{t(s.title)}</strong><small>{t(s.label)}</small></div>{i < 4 && <ChevronRight size={15}/>}</button>)}</div><div className="lab-layout"><section className="lab-main">
        {stage === 'learn' && <article className="lesson-article"><span className="eyebrow">{t("START WITH A MENTAL MODEL")}</span><h2>{t(lesson.summary)}</h2><p className="lesson-why">{t(lesson.why)}</p>{lesson.paragraphs.map((p, i) => <section key={p.title}><div className="article-number">0{i + 1}</div><div><h3>{t(p.title)}</h3><p>{t(p.body)}</p></div></section>)}<pre className="example-code"><code>{lesson.example}</code></pre><div className="takeaway"><Lightbulb size={20}/><p>{t(lesson.takeaway)}</p></div><div className="article-bottom"><a href={lesson.source} target="_blank" rel="noreferrer"><Link2 size={14}/> {" " + t("React official reference") + " "}<ArrowUpRight size={13}/></a><button className="primary" onClick={() => void move('predict')}>{t("Try it from memory") + " "}<ArrowRight size={16}/></button></div></article>}
        {stage === 'predict' && <section className="prediction-card"><span className="eyebrow">{t("RETRIEVE BEFORE YOU REVEAL")}</span><h2>{t(payload.prediction.prompt)}</h2><p>{t("Predict independently first. Only a correct first prediction counts toward independent mastery in this attempt. You can keep learning after a mistake.")}</p><pre className="example-code"><code>{payload.prediction.code}</code></pre><div className="choices">{payload.prediction.choices.map((c, i) => <button key={i} disabled={!!session!.prediction} className={`${choice === i ? 'selected' : ''} ${session!.prediction && choice === i ? session!.prediction.correct ? 'correct' : 'incorrect' : ''}`} onClick={() => setChoice(i)}><span>{String.fromCharCode(65 + i)}</span>{t(c)}{choice === i && <Check size={17}/>}</button>)}</div>{predictionFeedback && <div className="prediction-feedback"><Lightbulb size={18}/><p>{t(predictionFeedback)}</p></div>}{session!.prediction && !session!.prediction.firstTry && <p className="muted">{t("Use this attempt to learn. When ready, start a fresh independent check.")}</p>}<div className="action-row">{!session!.prediction ? <button className="primary" disabled={choice === null || !!working} onClick={() => void predict()}>{t("Check prediction") + " "}<ArrowRight size={16}/></button> : <button className="primary" onClick={() => void move('build')}>{t("Now make it work") + " "}<Code2 size={16}/></button>}</div></section>}
        {stage === 'build' && <>{editor(payload.challenge)}<div className="action-row"><button className="secondary" onClick={() => void hint()}><Lightbulb size={16}/> {" " + t("Give me a nudge")}</button><button className="primary" disabled={!session!.build?.passed || session!.build.code !== draft || !!working} onClick={() => void move('explain')}>{t("Explain why it works") + " "}<ArrowRight size={16}/></button></div></>}
        {stage === 'explain' && <>{explanation()}<div className="action-row"><button className="text-button" onClick={() => void move('build')}><ArrowLeft size={15}/> {" " + t("Back to code")}</button><button className="primary" disabled={!session!.explanation?.passed || session!.explanationText.trim() !== answer.trim() || !!working} onClick={() => void move('transfer')}>{t("Try a new context") + " "}<ArrowRight size={16}/></button></div></>}
        {stage === 'transfer' && <>{editor(payload.transferChallenge, true)}{session!.transfer?.passed && session!.transfer.code === transferDraft && explanation(true)}{allContentPassed && <div className={`completion-card ${Object.values(gates!).every(Boolean) ? '' : 'assisted-completion'}`}><span className="completion-icon"><GraduationCap size={30}/></span><span className="eyebrow">{Object.values(gates!).every(Boolean) ? t("FIRST INDEPENDENT PROOF") : t("PRACTICE COMPLETED")}</span><h2>{Object.values(gates!).every(Boolean) ? t("You have your first proof of understanding.") : t("Practice complete. Try it independently next.")}</h2><p>{Object.values(gates!).every(Boolean) ? t("Recorded as a provisional pass. Return for a delayed check with a different task to add retention evidence.") : t("This attempt included hints, a reference answer, or an incorrect first prediction, so it does not grant independent mastery. Start a fresh check when ready.")}</p><button className="primary" onClick={() => void start(session!.lessonId, 'assessment', true)}>{t("Start a fresh independent check") + " "}<ArrowRight size={16}/></button><button className="text-button" onClick={() => go('review')}>{t("View my review schedule") + " "}<ChevronRight size={15}/></button></div>}</>}
      </section><aside className="lab-aside"><div className="proof-card"><span className="eyebrow">{t("THIS ATTEMPT")}</span><h3>{t("Your progress")}</h3>{gates && [{ key: 'predict', title: t("Predict independently") }, { key: 'build', title: t("Pass the code checks") }, { key: 'explain', title: t("Explain the why") }, { key: 'transfer', title: t("Transfer to a new context") }, { key: 'independent', title: t("No hints or reference answers") }].map(g => <div className={gates[g.key as keyof typeof gates] ? 'proof-done' : ''} key={g.key}>{gates[g.key as keyof typeof gates] ? <CheckCircle2 size={17}/> : <Circle size={17}/>}<span>{t(g.title)}</span></div>)}<p>{t("Complete all checks independently for a first proof.")}</p></div></aside></div></>)}
      <footer className="page-footer"><span>clarity <span>·</span> {" " + t("Understanding, made yours.")}</span><span>{t("LOCAL MVP 0.1") + " "}<i/> {" " + t("DEVELOPER LEARNING PATHS")}</span></footer></div>
    </main>{working && <div className="working-toast" role="status"><LoaderCircle size={18} className="spin"/>{t(working)}{working.includes('Codex') && <small>{t("Answer saved · Waiting for AI assessment")}</small>}</div>}{notice && <div className="modal-backdrop" onClick={() => setNotice('')}><section className="hint-modal" role="dialog" aria-modal="true" aria-label={t("Learning hint")} onClick={e => e.stopPropagation()}><button className="modal-close icon-button" aria-label={t("Close hint")} onClick={() => setNotice('')}><X size={19}/></button><Lightbulb size={30}/><span className="eyebrow">{t("A NUDGE, NOT THE ANSWER")}</span><h2>{t("Take one more step from here.")}</h2><p>{t(notice)}</p><small>{t("This hint has been recorded. Finish practicing, then start a fresh check without hints to demonstrate independent mastery.")}</small><button className="primary" onClick={() => setNotice('')}>{t("Back to thinking") + " "}<ArrowRight size={16}/></button></section></div>}
  </div>;
}
