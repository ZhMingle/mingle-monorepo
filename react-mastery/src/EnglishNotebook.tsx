import {useEffect,useState,useRef} from 'react';
import {ArrowDownToLine,ArrowUpRight,BookOpen,LoaderCircle,Search,Sparkles,Star,Maximize2,X,GalleryHorizontalEnd} from 'lucide-react';
import {request} from './api.ts';
import {useLanguage} from './language.tsx';
import type {EnglishCard,EnglishLookupItem} from '../shared/english.ts';
import {englishBatchInput,englishTermKey,englishTitle,englishMeaning,hasEnglishLearning,needsEnglishPlan} from '../shared/english.ts';
import {englishVoices,isNaturalVoice} from './english-speech.ts';
import {createEnglishPlayback,idlePlayback,playbackKey} from './english-playback.ts';
import type {PlaybackState} from './english-playback.ts';
import EnglishAudioButton,{EnglishPlaybackNotice} from './EnglishAudioButton.tsx';
import {britishSpeechVoices,speechVoices,validSpeechVoice,type SpeechVoice} from '../shared/english-audio.ts';
import EnglishCardDetail from './EnglishCardDetail.tsx';
import EnglishCardWall from './EnglishCardWall.tsx';
import useEnglishReview from './EnglishReview.tsx';
import {reviewScope} from './english-review.ts';
import {reviewSettings} from './english-review.ts';
import {createReviewAudioCache} from './english-review-audio.ts';
import EnglishImageInput from './EnglishImageInput.tsx';
import {appendOcrText,clipboardImage} from './english-ocr.ts';
import type {SpeechSelection} from './english-playback.ts';
import {searchEnglishCards,visibleEnglishCard} from './english-search.ts';
import type {EnglishCardFilter} from './english-search.ts';
import './english-notebook.css';

type LookupResult = EnglishLookupItem & {id:number;plan:boolean;status:'queued'|'generating'|'saved'|'opened'|'collected'|'failed';error?:string};

export function EnglishNotebookHeading(){
  const {language}=useLanguage();
  return <div className="english-page-title"><h1>{language==='zh'?'把遇到的英语，变成自己的。':'Make everyday English your own.'}<span className="heading-dot">.</span></h1></div>;
}
export default function EnglishNotebook({member=false}:{member?:boolean}){
  const {language}=useLanguage();
  const zh=language==='zh';
  const text=(cn:string,en:string)=>zh?cn:en;
  const [cards,setCards]=useState<EnglishCard[]>([]);
  const [selected,setSelected]=useState('');
  const [searchSelected,setSearchSelected]=useState('');
  const [wallOpen,setWallOpen]=useState(false);
  const [enriching,setEnriching]=useState(false),[enrichProgress,setEnrichProgress]=useState({done:0,total:0}),[enrichError,setEnrichError]=useState('');
  const enrichingRun=useRef(false);
  const wallEntry=useRef<HTMLButtonElement>(null);
  const cardList=useRef<HTMLDivElement>(null);
  const returnPosition=useRef({x:0,y:0,list:0});
  function resetPlayback(){player.current?.stop();}
  const reviewing=useRef(false);
  function enterWall(){
    returnPosition.current={x:window.scrollX,y:window.scrollY,list:cardList.current?.scrollTop??0};
    if(!reviewing.current)resetPlayback();
    setWallOpen(true);
  }
  function exitWall(){
    if(!reviewing.current)resetPlayback();
    setWallOpen(false);
    requestAnimationFrame(()=>{
      wallEntry.current?.focus({preventScroll:true});
      if(cardList.current)cardList.current.scrollTop=returnPosition.current.list;
      window.scrollTo(returnPosition.current.x,returnPosition.current.y);
    });
  }
  const [query,setQuery]=useState('');
  const [ocrImage,setOcrImage]=useState<File|null>(null);
  const [filter,setFilter]=useState('');
  const [tab,setTab]=useState<EnglishCardFilter>('all');
  function changeFilter(value:string){setFilter(value);setSearchSelected('');setSelected('');}
  function changeTab(value:EnglishCardFilter){setTab(value);setSearchSelected('');setSelected('');}
  const [loading,setLoading]=useState(true);
  const nextJobId=useRef(0);
  const lookupQueue=useRef(Promise.resolve());
  const queryInput=useRef<HTMLTextAreaElement>(null);
  const [results,setResults]=useState<LookupResult[]>([]);
  const pendingResults=results.filter(item=>item.status==='queued'||item.status==='generating');
  const finishedResults=results.filter(item=>item.status!=='queued'&&item.status!=='generating');
  const working=pendingResults.length>0;
  const [editing,setEditing]=useState(false);
  const [error,setError]=useState('');
  const [voices,setVoices]=useState<SpeechSynthesisVoice[]>([]);
  const [voiceURI,setVoiceURI]=useState(()=>{try{return localStorage.getItem('clarity.englishVoice')||'';}catch{return '';}});
  const [speechRate,setSpeechRate]=useState(1);
  const [playback,setPlayback]=useState<PlaybackState>(idlePlayback);
  const player=useRef<ReturnType<typeof createEnglishPlayback>|null>(null);
  const mounted=useRef(true);
  const [speechEngine,setSpeechEngine]=useState<'neural'|'browser'>(member?'browser':'neural');
  const [neuralVoice,setNeuralVoice]=useState<SpeechVoice>(()=>{try{const saved=localStorage.getItem('clarity.neuralVoice');return validSpeechVoice(saved)?saved:'bf_emma';}catch{return 'bf_emma';}});
  const audioCache=useRef<ReturnType<typeof createReviewAudioCache>|null>(null);
  const warmVoice=useRef({speechEngine,neuralVoice});
  warmVoice.current={speechEngine,neuralVoice};
  function reviewAudio(){return audioCache.current??=createReviewAudioCache();}
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;player.current?.dispose();player.current=null;audioCache.current?.dispose();audioCache.current=null;};},[]);
  useEffect(()=>{player.current?.setRate(speechRate);},[speechRate]);
  useEffect(()=>{
    if(!('speechSynthesis' in window))return;
    const update=()=>setVoices(englishVoices(window.speechSynthesis.getVoices()));
    update();window.speechSynthesis.addEventListener('voiceschanged',update);
    return()=>window.speechSynthesis.removeEventListener('voiceschanged',update);
  },[]);
  async function load(){
    setLoading(true);setError('');
    try{const result=await request<{cards:EnglishCard[]}>('english');setCards(result.cards);setSelected(id=>result.cards.some(c=>c.id===id)?id:result.cards[0]?.id??'');void enrichLibrary(result.cards);}
    catch(e){setError((e as Error).message);}finally{setLoading(false);}
  }
  useEffect(()=>{void load();},[]);
  async function enrichLibrary(library=cards){
    if(member||enrichingRun.current)return;
    const missing=library.filter(card=>!hasEnglishLearning(card));if(!missing.length)return;
    enrichingRun.current=true;setEnriching(true);setEnrichError('');setEnrichProgress({done:0,total:missing.length});
    try{for(let index=0;index<missing.length&&mounted.current;index+=6){
      const result=await request<{cards:EnglishCard[]}>('english/enrich',{ids:missing.slice(index,index+6).map(card=>card.id)});
      if(!mounted.current)break;
      setCards(old=>old.map(card=>{const enriched=result.cards.find(item=>item.id===card.id);return enriched?{...card,partOfSpeech:enriched.partOfSpeech,chunk:enriched.chunk,memory:enriched.memory}:card;}));
      setEnrichProgress({done:Math.min(index+6,missing.length),total:missing.length});
    }}catch(cause){if(mounted.current)setEnrichError((cause as Error).message);}finally{enrichingRun.current=false;if(mounted.current)setEnriching(false);}
  }
  // Stored numbers preserve insertion order; visible ordinals close deletion gaps.
  const orderedCards=cards.toSorted((a,b)=>b.number-a.number);
  const displayNumbers=new Map(orderedCards.map((card,index)=>[card.id,orderedCards.length-index]));
  const visible=searchEnglishCards(orderedCards,filter,tab,displayNumbers);
  // Background generation and speech may select a card, but cannot replace a search result.
  const active=visibleEnglishCard(visible,filter.trim()||tab!=='all'?searchSelected:selected);
  const today=new Date().toDateString();
  const todayCount=cards.filter(c=>new Date(c.createdAt).toDateString()===today).length;
  function newRow(item:EnglishLookupItem,plan=false):LookupResult{
    return {...item,id:++nextJobId.current,plan,status:'queued'};
  }
  function updateRow(id:number,status:LookupResult['status'],error?:string){
    setResults(rows=>rows.map(row=>row.id===id?{...row,status,error}:row));
  }
  async function generate(job:LookupResult,remind:boolean){
    updateRow(job.id,'generating');
    let rows=[job];
    if(job.plan){
      try{
        const {items}=await request<{items:EnglishLookupItem[]}>('english/plan',{value:job.query,mode:'auto'});
        if(!items.length)throw new Error(text('没有可生成的卡片。','No cards to generate.'));
        rows=items.map(item=>newRow(item));
        setResults(old=>old.flatMap(row=>row.id===job.id?rows:row));
      }catch(e){updateRow(job.id,'failed',(e as Error).message);return;}
    }
    const reminders:EnglishCard[]=[];
    for(const row of rows){
      updateRow(row.id,'generating');
      try{
        const response=await request<{card:EnglishCard;cached:boolean}|{pendingDaily:true}>('english/lookup',{query:row.query,context:row.context,comparison:row.comparison});
        if('pendingDaily' in response){updateRow(row.id,'collected');continue;}
        const {card,cached}=response;
        setCards(old=>[card,...old.filter(c=>c.id!==card.id)]);
        setSelected(card.id);
        updateRow(row.id,cached?'opened':'saved');
        const {speechEngine,neuralVoice}=warmVoice.current;
        if(mounted.current&&speechEngine==='neural'){
          reviewAudio().warm(card,reviewSettings().britishRotation?britishSpeechVoices:[neuralVoice]);
        }
        if(!member&&remind&&cached&&[card.term,card.query].some(value=>englishTermKey(value)===englishTermKey(row.query)))reminders.push(card);
      }catch(e){updateRow(row.id,'failed',(e as Error).message);}
    }
    if(reminders.length&&mounted.current&&!reviewing.current)ensurePlayer().sequence(reminders.map(card=>({key:playbackKey(card.id,'term'),cardId:card.id,part:'reminder',text:card.term,label:card.term})),speechOptions());
  }
  function lookup(value?:string,retry:LookupResult|false=false,remind=true){
    const input=(value??query).trim();
    if(loading||!input)return;
    setError('');
    let job:LookupResult;
    if(retry){
      job=retry;updateRow(job.id,'queued');
    }else{
      try{
        const items=englishBatchInput(input);
        job=needsEnglishPlan(items)?newRow({query:input,context:''},true):newRow(items[0]);
      }catch(e){setError((e as Error).message);return;}
      setResults(old=>[...old.filter(row=>working||row.status==='failed'||row.status==='queued'||row.status==='generating'),job]);
      if(value===undefined){setQuery('');queryInput.current?.focus();}
      if(remind)resetPlayback();
    }
    lookupQueue.current=lookupQueue.current.then(()=>generate(job,remind)).catch(e=>updateRow(job.id,'failed',(e as Error).message));
  }
  async function favorite(card:EnglishCard){
    setEditing(true);setError('');
    try{const result=await request<{card:EnglishCard}>('english/update',{id:card.id,favorite:!card.favorite});setCards(old=>old.map(c=>c.id===card.id?result.card:c));}
    catch(e){setError((e as Error).message);}finally{setEditing(false);}
  }
  async function remove(card:EnglishCard){
    if(!window.confirm(text(`删除“${card.term}”这张卡片？`,`Delete the card for “${card.term}”?`)))return;
    resetPlayback();setEditing(true);setError('');
    try{await request('english/delete',{id:card.id});const next=cards.filter(c=>c.id!==card.id);setCards(next);setSelected(id=>id===card.id?next[0]?.id??'':id);}
    catch(e){setError((e as Error).message);}finally{setEditing(false);}
  }
  const speechOptions=()=>({engine:speechEngine,voice:speechEngine==='neural'?neuralVoice:voiceURI,rate:speechRate});
  function ensurePlayer(){
    return player.current??=createEnglishPlayback({
      loadClip:(selection,voice,signal)=>reviewAudio().load(selection,voice,signal),
      prepare:async(selection,signal)=>{const message=await request<{id:string;text:string}>('english/reminder',{cardId:selection.cardId},signal);return {...selection,text:message.text,reminderId:message.id};},
      createAudio:()=>new Audio(),synth:'speechSynthesis' in window?window.speechSynthesis:undefined,
      createUtterance:content=>new SpeechSynthesisUtterance(content),onChange:state=>{setPlayback(state);if(state.part==='reminder'&&state.phase==='loading'&&state.cardId)setSelected(state.cardId);}
    });
  }
  function speak(value:string,part:'preview'|'term'|'example'='term',index?:number,cardId=active?.id){
    ensurePlayer().toggle({key:playbackKey(part==='preview'?undefined:cardId,part,index),text:value,cardId,part,index},{engine:speechEngine,voice:speechEngine==='neural'?neuralVoice:voiceURI,rate:speechRate});
  }
  const readCard=(card:EnglishCard,part:'term'|'example',index?:number)=>void speak(part==='term'?englishTitle(card):card.examples[index!].english,part,index,card.id);
  const reviewSequence=(items:SpeechSelection[])=>ensurePlayer().sequence(items,speechOptions());
  const voiceSettings=(<div className="english-voice-settings"><label>{text('朗读方式','Speech source')} <select value={speechEngine} onChange={e=>{resetPlayback();setSpeechEngine(e.target.value as 'neural'|'browser');}}>{!member&&<option value="neural">{text('自然语音（本机模型）','Neural speech (local model)')}</option>}{'speechSynthesis' in window&&<option value="browser">{text('浏览器语音','Browser voice')}</option>}</select></label>
      {speechEngine==='neural'?<label>{text('声音','Voice')} <select value={neuralVoice} onChange={e=>{resetPlayback();setNeuralVoice(e.target.value as SpeechVoice);try{localStorage.setItem('clarity.neuralVoice',e.target.value);}catch{}}}>{speechVoices.map(voice=><option key={voice.id} value={voice.id}>{zh?voice.zh:voice.name}</option>)}</select></label>:<label>{text('浏览器声音','Browser voice')} <select value={voices.some(voice=>voice.voiceURI===voiceURI)?voiceURI:''} onChange={e=>{resetPlayback();setVoiceURI(e.target.value);try{localStorage.setItem('clarity.englishVoice',e.target.value);}catch{}}}><option value="">{text('自动选择','Automatic')}</option>{voices.map(voice=><option key={voice.voiceURI} value={voice.voiceURI}>{voice.name} · {voice.lang}</option>)}</select></label>}
      <label>{text('语速','Speed')} <select value={speechRate} onChange={e=>setSpeechRate(Number(e.target.value))}><option value={.85}>{text('稍慢','Slower')}</option><option value={1}>{text('正常','Normal')}</option><option value={1.1}>{text('稍快','Faster')}</option></select></label><EnglishAudioButton playback={playback} target={playbackKey(undefined,'preview')} label={text('试听声音','Preview voice')} className="english-preview-audio" size={17} onClick={()=>speak('Could you give me a hand? I am trying to figure this out.','preview')}>{text('试听声音','Preview voice')}</EnglishAudioButton>
      {speechEngine==='browser'&&<small>{voices.some(isNaturalVoice)?text('使用浏览器提供的英语声音。','Uses English voices supplied by your browser.'):text('使用当前设备提供的英语声音。','Uses English voices available on this device.')}</small>}
    </div>);
  const browserSpeech=typeof window.speechSynthesis?.speak==='function'&&typeof window.SpeechSynthesisUtterance==='function';
  function continueInBrowser(){
    setSpeechEngine('browser');
    player.current?.retry({engine:'browser',voice:voiceURI,rate:speechRate});
  }
  const playbackFeedback=<EnglishPlaybackNotice playback={playback} onRetry={()=>player.current?.retry()} onDismiss={resetPlayback}
    onBrowser={speechEngine==='neural'&&browserSpeech&&playback.part!=='reminder'?continueInBrowser:undefined}/>;
  const {dialog,reviewOpen,enterReview,chooseReviewCard,running,floatingButton}=useEnglishReview({
    visible,numbers:displayNumbers,initialId:active?.id??'',scope:reviewScope(tab,filter),playback,feedback:playbackFeedback,
    neural:speechEngine==='neural',preferBrowser:member,onSequence:reviewSequence,onStop:resetPlayback,
  });
  reviewing.current=running;
  return <div className="english-notebook">
    <section className="english-search-panel" aria-label={text('添加英语卡片','Add English cards')}>
      <form className="english-entry-row" onSubmit={e=>{e.preventDefault();void lookup();}}>
        <div className="english-query"><textarea ref={queryInput} aria-label={text('输入单词、短语或英文原句','Enter words, phrases or English sentences')} maxLength={10000} rows={2} value={query} onChange={e=>setQuery(e.target.value)} onPaste={event=>{const image=clipboardImage(event.clipboardData.items);if(image){event.preventDefault();setOcrImage(image);}}}
          onKeyDown={event=>{
            if(event.key!=='Enter'||event.shiftKey||event.nativeEvent.isComposing||event.keyCode===229)return;
            event.preventDefault();
            if(!event.repeat&&!loading&&query.trim())event.currentTarget.form?.requestSubmit();
          }} placeholder={text('输入单词、短语或原句…','Enter words, phrases or sentences…')} required/>{query&&<button type="button" className="english-clear" aria-label={text('清空输入','Clear input')} title={text('清空输入','Clear input')} onClick={()=>{setQuery('');setError('');queryInput.current?.focus();}}><X size={18}/></button>}</div>
        <div className="english-entry-actions">
          <a className="secondary" href="/api/english/export"><ArrowDownToLine size={16}/>{text('导出卡片','Export cards')}</a>
          <button type="submit" className="dark-button english-generate-button" disabled={loading||!query.trim()}><Sparkles size={17}/> {text('生成卡片','Generate cards')}</button>
        </div>
      </form>
      <EnglishImageInput localOnly={member} image={ocrImage} onImage={setOcrImage} onText={value=>{setQuery(appendOcrText(query,value));setOcrImage(null);queryInput.current?.focus();}}>
        <div className="english-generation-queue" aria-live="polite">
          {pendingResults.map(row=><span key={row.id}><strong>{row.query}</strong> {row.status==='generating'?text('正在生成…','Generating…'):text('排队中','Queued')}</span>)}
        </div>
      </EnglishImageInput>
      <div className="english-card-counts"><span>{text('今日','Today')} <strong>{todayCount}</strong></span><span>{text('累计','Total')} <strong>{cards.length}</strong></span></div>
      <div className="english-entry-results" aria-live="polite" aria-relevant="additions text">
        {finishedResults.length>0&&<ul>{finishedResults.map(item=><li key={item.id}>
          <strong>{item.query}</strong>
          <span>{item.status==='collected'?text('已加入每日素材','Added to daily material'):item.status==='failed'?text('生成失败','Failed'):item.status==='opened'?text('已打开','Opened'):text('已保存','Saved')}</span>
          {item.error&&<span>{item.error}</span>}
          {item.status==='failed'&&<button type="button" className="secondary" onClick={()=>void lookup(item.query,item)}>{text('重试此项','Retry this item')}</button>}
        </li>)}</ul>}
      </div>
    </section>
    {error&&<div className="error-banner" role="alert"><span>{error}</span>{loading?null:<button onClick={()=>void load()}>{text('刷新卡片库','Reload notebook')}</button>}</div>}
    <div className="english-library-heading"><h2><BookOpen size={20}/>{text('我的英语积累','My English notebook')}</h2><div className="english-library-actions">{(enriching||enrichError)&&<button className="secondary" disabled={enriching} title={enrichError} onClick={()=>void enrichLibrary()}>{enriching?<LoaderCircle size={16} className="spin"/>:<Sparkles size={16}/>} {enriching?text(`整理语块 ${enrichProgress.done}/${enrichProgress.total}`,`Preparing chunks ${enrichProgress.done}/${enrichProgress.total}`):text('继续整理语块','Retry chunk preparation')}</button>}<button className="secondary" disabled={!visible.length} onClick={enterReview}><GalleryHorizontalEnd size={17}/>{text('过卡片','Review cards')}</button>{!wallOpen&&!reviewOpen&&floatingButton}<button ref={wallEntry} className="secondary" onClick={enterWall}><Maximize2 size={17}/>{text('全屏卡片','Full-screen cards')}</button></div></div>
    {enrichError&&<p className="english-status" role="alert">{enrichError}</p>}
    {!wallOpen&&!reviewOpen&&<>{voiceSettings}{playbackFeedback}</>}
    <div className="english-library">
      <aside className="english-card-list" aria-label={text('已保存的英语卡片','Saved English cards')}>
        <label className="english-filter"><Search size={16}/><input value={filter} onChange={e=>changeFilter(e.target.value)} placeholder={text('搜索已存的卡片','Search saved cards')} aria-label={text('搜索已存的卡片','Search saved cards')}/></label>
        <div className="english-tabs" role="group" aria-label={text('筛选卡片','Filter cards')}>{(['all','word','expression','favorite'] as const).map(id=><button key={id} aria-pressed={tab===id} className={tab===id?'active':''} onClick={()=>changeTab(id)}>{({all:text('全部','All'),word:text('单词','Words'),expression:text('表达','Phrases'),favorite:text('收藏','Starred')})[id]}</button>)}</div>
        <div className="english-card-scroll" ref={cardList}>{loading?<p role="status" className="english-list-empty">{text('正在读取卡片…','Loading cards…')}</p>:visible.length?visible.map(card=><button className={`english-card-item ${active?.id===card.id?'active':''}`} key={card.id} aria-pressed={active?.id===card.id} onClick={()=>{if(playback.part==='reminder')resetPlayback();chooseReviewCard(card.id);setSelected(card.id);setSearchSelected(card.id);}}><span><strong lang="en">{displayNumbers.get(card.id)} · {englishTitle(card)}</strong>{card.favorite&&<Star size={14} fill="currentColor"/>}</span><p>{englishMeaning(card)}</p><small>{card.partOfSpeech??(card.kind==='word'?text('词汇语块','Vocabulary chunk'):text('表达语块','Expression chunk'))} · {new Date(card.createdAt).toLocaleDateString(zh?'zh-CN':'en-NZ',{month:'short',day:'numeric'})}</small></button>):<p className="english-list-empty">{cards.length?text('没有符合筛选条件的卡片。','No matching cards.'):text('查过的词和表达会自动出现在这里。','Your words and expressions will appear here.')}</p>}</div>
      </aside>
      {active?<EnglishCardDetail key={active.id} playback={playback} card={active} number={displayNumbers.get(active.id)} editing={editing} working={working} onFavorite={card=>void favorite(card)} onRemove={card=>void remove(card)} onSpeak={readCard} onLookup={term=>void lookup(term,false,false)}/>:<div className="english-welcome"><span className="english-welcome-icon"><BookOpen size={32}/></span><span className="english-kicker">YOUR EVERYDAY WORDS</span><h2>{text('从今天遇到的那个词开始。','Start with a word from your day.')}</h2><p>{text('不必一次学很多。把看过却不会用的表达留在这里，下次遇到，就熟悉一点。','You don’t need a long word list. Save an expression you want to use, and get a little more familiar with it.')}</p><div>{['figure out','I’m down','take your time'].map(term=><button key={term} disabled={working} onClick={()=>void lookup(term,false,false)}>{term}<ArrowUpRight size={14}/></button>)}</div><small>{text('每张卡片：简短意思 · 使用场景 · 例句 · 一个易错点','Each card: meaning · usage · examples · one common pitfall')}</small></div>}
    </div>
    {wallOpen&&!reviewOpen&&<EnglishCardWall floatingButton={floatingButton} cards={cards} visible={visible} numbers={displayNumbers} filter={filter} onFilter={changeFilter} tab={tab} onTab={changeTab} loading={loading} editing={editing} working={working} error={error} onReload={()=>void load()} onExit={exitWall} onReview={enterReview} onResetPlayback={resetPlayback} voiceSettings={voiceSettings} playback={playback} playbackFeedback={playbackFeedback} onFavorite={card=>void favorite(card)} onRemove={card=>void remove(card)} onSpeak={readCard} onLookup={term=>{exitWall();void lookup(term,false,false);}}/>}
    {dialog}
  </div>;
}
