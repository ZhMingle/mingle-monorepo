import {useEffect,useState} from 'react';
import {ArrowLeft,ArrowRight,Pause,Play,RotateCcw,X} from 'lucide-react';
import type {ReactNode} from 'react';
import {englishMeaning,englishTitle} from '../shared/english.ts';
import type {EnglishCard} from '../shared/english.ts';
import type {PlaybackState,SpeechSelection} from './english-playback.ts';
import {playbackKey} from './english-playback.ts';
import {britishSpeechVoices} from '../shared/english-audio.ts';
import {reviewFromLine,reviewPosition,reviewQueue,reviewSettings,saveReviewPosition} from './english-review.ts';
import NotebookDialog from './NotebookDialog.tsx';
import EnglishAudioButton from './EnglishAudioButton.tsx';
import useFloatingWindow from './ReviewLyrics.tsx';
import {useLanguage} from './language.tsx';
import './english-review.css';

// The notebook owns one playback session. Either view can open or close without
// restarting that session or changing the other view's filtered deck.
export default function useEnglishReview({visible,numbers,initialId,scope,playback,feedback,neural,preferBrowser,onSequence,onStop}:{visible:EnglishCard[];numbers:Map<string,number>;initialId:string;scope:string;playback:PlaybackState;feedback:ReactNode;neural:boolean;preferBrowser:boolean;onSequence:(items:SpeechSelection[])=>void;onStop:()=>void}){
  const {language}=useLanguage(),zh=language==='zh',text=(cn:string,en:string)=>zh?cn:en;
  const [reviewOpen,setReviewOpen]=useState(false);
  const [windowAuto,setWindowAuto]=useState(true);
  const [deck,setDeck]=useState<{cards:EnglishCard[];scope:string;line:number}|null>(null);
  const [choice,setChoice]=useState<{id:string;scope:string}>();
  const [preferences,setPreferences]=useState(reviewSettings),[position,setIndex]=useState(0),[completed,setCompleted]=useState(0),[revealed,setRevealed]=useState(false),[paused,setPaused]=useState(false);
  const cards=deck?.cards??visible;
  const chosen=choice?.scope===scope&&choice.id===initialId;
  const bookmark=deck||chosen?undefined:reviewPosition(scope,visible);
  const index=deck?position:bookmark?.index??Math.max(0,visible.findIndex(card=>card.id===initialId));
  const resumeLine=deck?.line??bookmark?.line??0;
  const [pausedExample,setPausedExample]=useState<number>();
  const card=cards[index],current=playback.cardId===card?.id&&playback.iteration!==undefined;
  const active=current&&['loading','speaking','done'].includes(playback.phase);
  const completedNow=current&&playback.phase==='done'&&playback.iterationComplete!==false?playback.iteration!:completed;
  const end=completedNow>=preferences.repetitions;
  function start(position=index,options=preferences,firstRepeat=1,line=0,advance=reviewOpen?options.automatic:windowAuto){
    setIndex(position);setCompleted(firstRepeat-1);setPaused(false);setRevealed(false);
    const queue=reviewQueue(cards,position,options.repetitions,advance,firstRepeat,neural&&options.britishRotation?britishSpeechVoices:[]);
    onSequence(reviewFromLine(queue,line));
  }
  useEffect(()=>{
    if(!deck||playback.iteration===undefined)return;
    const position=cards.findIndex(card=>card.id===playback.cardId);if(position<0)return;
    if(position!==index){setIndex(position);setRevealed(false);}
    if(playback.phase==='done'&&playback.iterationComplete!==false)setCompleted(playback.iteration);
    else if(playback.phase==='loading')setCompleted(playback.iteration-1);
  },[playback.cardId,playback.iteration,playback.phase,playback.iterationComplete]);
  function configure(patch:Partial<typeof preferences>){const next={...preferences,...patch};setPreferences(next);try{localStorage.setItem('clarity.englishReview',JSON.stringify(next));}catch{}if(running)start(index,next);}
  function toggle(){
    if(active){
      setPausedExample(playback.part==='example'?playback.index:undefined);
      onStop();setPaused(true);
    }else start(index,preferences,end?1:Math.min(preferences.repetitions,completed+1),paused&&pausedExample!==undefined?pausedExample+1:0);
  }
  const exampleIndex=paused?pausedExample:current&&playback.part==='example'?playback.index:undefined;
  const status=paused?text('已暂停','Paused')
    :current&&playback.phase==='error'?text('朗读失败','Playback failed')
    :current&&playback.phase==='ready'?text('等待播放','Ready')
    :end?text('本张已读完','Complete')
    :text(`第 ${playback.iteration??1} / ${preferences.repetitions} 遍`,`Reading ${playback.iteration??1} / ${preferences.repetitions}`);
  const floating=useFloatingWindow({
    cards,index,exampleIndex,status,preferBrowser,resumeLine:deck?0:resumeLine,playing:active,onToggle:toggle,onMove:position=>start(position),
    automatic:reviewOpen?preferences.automatic:windowAuto,onAutomatic:automatic=>{
      if(reviewOpen){configure({automatic});return;}
      setWindowAuto(automatic);
      if(active)start(index,preferences,playback.iteration,exampleIndex===undefined?0:exampleIndex+1,automatic);
    },
    action:active?text('暂停','Pause'):paused?text('继续','Resume'):end?text('重读','Replay'):text('播放','Play'),
  });
  const running=reviewOpen||floating.active;
  const keepDeck=running||floating.waiting;
  useEffect(()=>{
    if(keepDeck&&!deck&&cards.length){setDeck({cards,scope,line:resumeLine});setChoice(undefined);setIndex(index);}
    if(!keepDeck&&deck){setDeck(null);setPaused(false);setCompleted(0);}
  },[keepDeck]);
  useEffect(()=>{
    if(deck&&card&&running&&(current||paused))saveReviewPosition(deck.scope,card.id,exampleIndex===undefined?0:exampleIndex+1);
  },[deck,card,running,exampleIndex,current,paused]);
  useEffect(()=>{
    if(!running||!cards.length)return;
    start(index,preferences,1,resumeLine);
    return onStop;
  },[running]);
  const onExit=()=>setReviewOpen(false);
  const dialog=reviewOpen&&card?<NotebookDialog className="english-review" labelledBy="english-review-title" onDismiss={onExit}>
    <header className="english-review-header">
      <div><h2 id="english-review-title">{text('过卡片','Card review')}</h2><span>{index+1} / {cards.length}</span></div>
      <div className="review-actions">
        {floating.controls}
        <button className="secondary" onClick={onExit}><X size={18}/>{text('退出','Exit')}</button>
      </div>
    </header>
    <div className="english-review-settings"><label>{text('每张读','Read each card')} <input aria-label={text('每张朗读遍数','Readings per card')} type="number" min={1} max={20} value={preferences.repetitions} onChange={event=>{const value=Number(event.target.value);if(Number.isInteger(value)&&value>=1&&value<=20)configure({repetitions:value});}}/> {text('遍','times')}</label><label>{text('切换方式','Advance')} <select aria-label={text('卡片切换方式','Card advance mode')} value={preferences.automatic?'auto':'manual'} onChange={event=>configure({automatic:event.target.value==='auto'})}><option value="manual">{text('自己点击下一张','I click Next')}</option><option value="auto">{text('读完自动下一张','Next after reading')}</option></select></label></div>
    {feedback}
    {card.examples?.length>0&&<div className="english-review-examples">{card.examples.map((example,exampleIndex)=><p key={exampleIndex} lang="en" data-speaking={current&&playback.part==='example'&&playback.index===exampleIndex}>{example.english}</p>)}</div>}
    <main className="english-review-body"><article className="english-review-card"><div className="english-review-ordinal">{numbers.get(card.id)} · {card.term} {card.partOfSpeech&&<span>{card.partOfSpeech}</span>}</div><h3 lang="en">{englishTitle(card)}</h3><div className="english-review-audio-row"><EnglishAudioButton playback={playback} target={current?playback.key!:playbackKey(card.id,'term')} label={text('播放或停止当前语块','Play or stop this chunk')} size={22} onClick={toggle}/><span role="status">{current&&playback.phase==='loading'?text(`准备第 ${playback.iteration} / ${preferences.repetitions} 遍…`,`Preparing ${playback.iteration} / ${preferences.repetitions}…`):current&&playback.phase==='speaking'?text(`朗读第 ${playback.iteration} / ${preferences.repetitions} 遍`,`Reading ${playback.iteration} / ${preferences.repetitions}`):paused?text('已暂停','Paused'):end?text(preferences.automatic&&index===cards.length-1?'本轮已完成':'本张已读完','Reading complete'):text(`已读 ${completedNow} / ${preferences.repetitions} 遍`,`Read ${completedNow} / ${preferences.repetitions}`)}</span></div><button className="english-review-reveal" aria-expanded={revealed} onClick={()=>setRevealed(!revealed)}>{revealed?text('隐藏释义与速记','Hide meaning & memory cue'):text('显示释义与速记','Show meaning & memory cue')}</button><div className="english-review-answer" data-revealed={revealed}><p>{englishMeaning(card)}</p>{card.memory&&<p className="english-review-memory">{card.memory.association}</p>}</div></article></main>
    <footer className="english-review-controls"><button className="secondary" disabled={index===0} onClick={()=>start(index-1)}><ArrowLeft size={18}/>{text('上一张','Previous')}</button><button className="secondary" onClick={toggle}>{active?<Pause size={18}/>:<Play size={18}/>} {active?text('暂停','Pause'):text(end?'重读本张':'继续朗读',end?'Read again':'Continue')}</button><button className="secondary" onClick={()=>start(index===cards.length-1?0:index)}><RotateCcw size={17}/>{text(index===cards.length-1?'从头开始':'重新读',index===cards.length-1?'Start over':'Restart')}</button><button className="dark-button" disabled={index===cards.length-1} onClick={()=>start(index+1)}>{text('下一张','Next')}<ArrowRight size={18}/></button></footer>
  </NotebookDialog>:null;
  return {dialog,reviewOpen,enterReview:()=>setReviewOpen(true),chooseReviewCard:(id:string)=>setChoice({id,scope}),running,floatingButton:floating.controls};
}
