import {englishTitle} from '../shared/english.ts';
import type {EnglishCard} from '../shared/english.ts';
import {playbackKey} from './english-playback.ts';
import type {SpeechSelection} from './english-playback.ts';

const positionKey = 'clarity.englishReview.positions.v1';
type Bookmark = {scope: string; id: string; line: number};

// Keep search text out of local storage. A position only applies if the card
// still belongs to this view, even when the notebook has been reordered.
export function reviewScope(tab: string, filter: string) {
  const query = filter.trim().toLowerCase();
  if (!query) return tab;
  let hash = 0;
  for (const c of query) hash = (Math.imul(hash, 31) + c.codePointAt(0)!) >>> 0;
  return tab + '/' + hash.toString(36);
}

function bookmarks(): Bookmark[] {
  try {
    const entries = JSON.parse(localStorage.getItem(positionKey) ?? '[]');
    if (Array.isArray(entries)) return entries.filter(entry =>
      typeof entry?.scope === 'string' && typeof entry.id === 'string' && Number.isSafeInteger(entry.line) && entry.line >= 0);
  } catch { /* Storage can be unavailable. */ }
  return [];
}

export function saveReviewPosition(scope: string, id: string, line: number) {
  if (!id || !Number.isSafeInteger(line) || line < 0) return;
  const recent = bookmarks().filter(item => item.scope !== scope);
  try { localStorage.setItem(positionKey, JSON.stringify([{scope, id, line}, ...recent.slice(0, 31)])); }
  catch { /* Private browsing or storage quota */ }
}

export function reviewPosition(scope: string, cards: EnglishCard[]) {
  const saved = bookmarks().find(item => item.scope === scope);
  if (!saved) return;
  const index = cards.findIndex(card => card.id === saved.id);
  if (index < 0) return;
  const line = cards[index].examples?.[saved.line - 1]?.english.trim() ? saved.line : 0;
  return {index, line};
}

export function reviewFromLine(queue: SpeechSelection[], line: number) {
  if (!line) return queue;
  const start = queue.findIndex(item => item.cardId === queue[0].cardId && item.iteration === queue[0].iteration
    && item.part === 'example' && item.index === line - 1);
  return start > 0 ? queue.slice(start) : queue;
}
export function reviewSettings(){try{const saved=JSON.parse(localStorage.getItem('clarity.englishReview')??'{}');return {repetitions:Number.isInteger(saved.repetitions)&&saved.repetitions>=1&&saved.repetitions<=20?saved.repetitions:3,automatic:saved.automatic===true,britishRotation:saved.britishRotation!==false};}catch{return {repetitions:3,automatic:false,britishRotation:true};}}
export function reviewQueue(cards:EnglishCard[],start:number,repetitions:number,automatic:boolean,firstRepeat=1,voices:readonly string[]=[]):SpeechSelection[]{
  if(!Number.isInteger(repetitions)||repetitions<1||repetitions>20||!Number.isInteger(start)||start<0||start>=cards.length||!Number.isInteger(firstRepeat)||firstRepeat<1||firstRepeat>repetitions)throw new Error('Invalid review settings.');
  const voiceOffset=voices.length?Math.floor(Math.random()*voices.length):0;
  return cards.slice(start,automatic?undefined:start+1).flatMap((card,index)=>Array.from({length:repetitions-(index===0?firstRepeat-1:0)},(_,offset)=>{
    const iteration=offset+(index===0?firstRepeat:1),voice=voices.length?voices[(voiceOffset+index*repetitions+iteration-1)%voices.length]:undefined;
    const examples=(card.examples??[]).map((example,exampleIndex)=>({example,exampleIndex})).filter(({example})=>example.english.trim());
    const common={cardId:card.id,iteration,repetitions,...(voice?{voice}:{})};
    return [{...common,key:playbackKey(card.id,'term'),part:'term' as const,text:englishTitle(card),iterationComplete:examples.length===0},...examples.map(({example,exampleIndex},position)=>({...common,key:playbackKey(card.id,'example',exampleIndex),part:'example' as const,index:exampleIndex,text:example.english,iterationComplete:position===examples.length-1}))];
  }).flat());
}
