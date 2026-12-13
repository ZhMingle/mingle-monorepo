import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {resolve} from 'node:path';
import {createEmptyCard,fsrs,Rating,type CardInput} from 'ts-fsrs';
import {db as ownerDb} from './store.ts';
import {englishCards,savePreparedEnglishCard} from './english.ts';
import {englishTermKey,englishTitle,validateEnglishPoint,type EnglishCard,type EnglishPoint} from '../shared/english.ts';
import {dailyCatalog} from './daily-catalog.ts';

const scheduler=fsrs();
const limit=30;
const invalid=(message:string,status=400)=>Object.assign(new Error(message),{status});
let members:DatabaseSync;
const prepared=new WeakSet<DatabaseSync>();
function memberDatabase(){return members??=new DatabaseSync(resolve(process.env.DATA_DIR??'data','member-english.sqlite'));}
function storage(account:string){
  if(account!=='owner'&&!/^[a-f0-9]{64}$/.test(account))throw invalid('Sign in to Clarity.',401);
  const db=account==='owner'?ownerDb:memberDatabase();
  if(!prepared.has(db)){
    db.exec(`PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS cloud_english_material(account TEXT,key TEXT,expression TEXT,PRIMARY KEY(account,key));
      CREATE TABLE IF NOT EXISTS cloud_english_days(account TEXT,day TEXT,key TEXT,card_id TEXT,PRIMARY KEY(account,key),UNIQUE(account,card_id));
      CREATE INDEX IF NOT EXISTS cloud_english_day_count ON cloud_english_days(account,day);
      CREATE TABLE IF NOT EXISTS cloud_english_zones(account TEXT PRIMARY KEY,zone TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS cloud_english_member_cards(account TEXT,id TEXT,number INTEGER,payload TEXT,PRIMARY KEY(account,id),UNIQUE(account,number));
      CREATE TABLE IF NOT EXISTS cloud_english_reviews(account TEXT,card_id TEXT,state TEXT,revision INTEGER,PRIMARY KEY(account,card_id));
      CREATE TABLE IF NOT EXISTS cloud_english_prepared(account TEXT,key TEXT,point TEXT NOT NULL,source TEXT NOT NULL,PRIMARY KEY(account,key));`);
    prepared.add(db);
  }
  return db;
}
function tokens(){
  const db=memberDatabase();
  db.exec('CREATE TABLE IF NOT EXISTS mcp_tokens(account TEXT PRIMARY KEY,digest TEXT UNIQUE NOT NULL,expires INTEGER NOT NULL)');
  return db;
}
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
export function changeMcpToken(account:string,revoke:boolean){
  storage(account);
  const db=tokens();
  if(revoke){db.prepare('DELETE FROM mcp_tokens WHERE account=?').run(account);return {revoked:true};}
  const token='clarity_'+randomBytes(32).toString('base64url'),expires=Date.now()+90*86400000;
  db.prepare('INSERT OR REPLACE INTO mcp_tokens VALUES(?,?,?)').run(account,hash(token),expires);
  return {token,expires};
}
export function mcpAccount(token:unknown){
  if(typeof token!=='string'||!/^clarity_[A-Za-z0-9_-]{43}$/.test(token))throw invalid('Connect your Clarity account.',401);
  const account=tokens().prepare('SELECT account FROM mcp_tokens WHERE digest=? AND expires>?').get(hash(token),Date.now())?.account;
  if(typeof account!=='string')throw invalid('Clarity authorization expired or revoked.',401);
  return account;
}
function localDay(account:string,zone:unknown,now:Date){
  const db=storage(account);
  let stored=db.prepare('SELECT zone FROM cloud_english_zones WHERE account=?').get(account)?.zone as string|undefined;
  if(!stored){
    stored=typeof zone==='string'&&zone.length<=80?zone:(account==='owner'?'Pacific/Auckland':'UTC');
    try{new Intl.DateTimeFormat('en',{timeZone:stored});}catch{throw invalid('Invalid timezone.');}
    db.prepare('INSERT OR IGNORE INTO cloud_english_zones VALUES(?,?)').run(account,stored);
  }
  return new Intl.DateTimeFormat('en-CA',{timeZone:stored,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
export function libraryCards(account:string):EnglishCard[]{
  const db=storage(account);
  if(account==='owner')return englishCards();
  return db.prepare('SELECT payload FROM cloud_english_member_cards WHERE account=? ORDER BY number DESC').all(account).map(r=>JSON.parse(String(r.payload)));
}
export function memberCardAction(account:string,action:'update'|'delete',input:Record<string,unknown>){
  const db=storage(account);
  if(account==='owner'||typeof input.id!=='string')throw invalid('Invalid card.');
  const row=db.prepare('SELECT payload FROM cloud_english_member_cards WHERE account=? AND id=?').get(account,input.id);
  if(!row)throw invalid('Card not found.',404);
  if(action==='delete'){
    db.prepare('DELETE FROM cloud_english_member_cards WHERE account=? AND id=?').run(account,input.id);
    return {deleted:true};
  }
  if(typeof input.favorite!=='boolean')throw invalid('Invalid favorite.');
  const card:EnglishCard={...JSON.parse(String(row.payload)),favorite:input.favorite};
  db.prepare('UPDATE cloud_english_member_cards SET payload=? WHERE account=? AND id=?').run(JSON.stringify(card),account,input.id);
  return {card};
}
function knownKeys(cards:EnglishCard[]){
  return new Set(cards.flatMap(card=>[card.query,card.term,englishTitle(card)].map(englishTermKey)));
}
export function addMaterial(account:string,values:unknown){
  if(!Array.isArray(values)||!values.length||values.length>60||values.some(v=>typeof v!=='string'||!v.trim()||v.length>300))throw invalid('Send 1–60 short learning expressions.');
  const db=storage(account),known=knownKeys(libraryCards(account));
  const insert=db.prepare('INSERT OR IGNORE INTO cloud_english_material VALUES(?,?,?)');
  const done=db.prepare('SELECT 1 FROM cloud_english_days WHERE account=? AND key=?');
  let added=0;
  db.exec('BEGIN IMMEDIATE');
  try{
    for(const value of values){const key=englishTermKey(value);if(!known.has(key)&&!done.get(account,key))added+=Number(insert.run(account,key,value.trim()).changes);}
    db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  return {added};
}
export function interviewDayCount(day:string){
  return Number(storage('owner').prepare(`SELECT COUNT(DISTINCT d.day) AS n FROM cloud_english_days d
    JOIN english_cards c ON c.id=d.card_id WHERE d.account='owner' AND d.day<? AND json_extract(c.payload,'$.speakingPrompt') IS NOT NULL`).get(day)!.n);
}
export function dailyBrief(account:string,zone?:unknown,now=new Date()){
  const db=storage(account),day=localDay(account,zone,now);
  const added=Number(db.prepare('SELECT COUNT(*) AS n FROM cloud_english_days WHERE account=? AND day=?').get(account,day)!.n);
  const cards=libraryCards(account),known=knownKeys(cards);
  const material=db.prepare('SELECT key,expression FROM cloud_english_material WHERE account=? ORDER BY rowid').all(account);
  return {day,added,remaining:Math.max(0,limit-added),expressions:material.filter(r=>!known.has(String(r.key))).slice(0,limit).map(r=>String(r.expression)),recent:cards.slice(0,90).map(card=>card.term)};
}
function parseCards(cards:unknown){
  if(!Array.isArray(cards)||!cards.length||cards.length>30)throw invalid('Send up to 30 cards.');
  return cards.map(raw=>{
    if(!raw||typeof raw.expression!=='string'||!raw.expression.trim()||raw.expression.length>300||!['chat','spoken','interview'].includes(raw.source))throw invalid('Invalid learning expression or source.');
    return {point:validateEnglishPoint(raw),expression:raw.expression.trim() as string,source:raw.source as string};
  });
}
type Proposal={expression:string;point:EnglishPoint;source:string};
function insertPoint(account:string,db:DatabaseSync,day:string,proposal:Proposal,known:Set<string>,now:Date){
  const {point,expression}=proposal;
  const keys=[expression,point.term,englishTitle(point)].map(englishTermKey);
  if(keys.some(key=>known.has(key))||db.prepare('SELECT 1 FROM cloud_english_days WHERE account=? AND key=?').get(account,keys[0]))return false;
  const card={...point,id:randomUUID(),createdAt:now.toISOString(),query:expression,context:'',favorite:false};
  if(account==='owner')savePreparedEnglishCard(card);
  else{
    const number=Number(db.prepare('SELECT COALESCE(MAX(number),0)+1 AS next FROM cloud_english_member_cards WHERE account=?').get(account)!.next);
    db.prepare('INSERT INTO cloud_english_member_cards VALUES(?,?,?,?)').run(account,card.id,number,JSON.stringify({...card,number}));
  }
  db.prepare('INSERT INTO cloud_english_days VALUES(?,?,?,?)').run(account,day,keys[0],card.id);
  keys.forEach(key=>known.add(key));
  return true;
}
export function saveDaily(account:string,input:Record<string,unknown>,now=new Date()){
  const proposals=parseCards(input.cards);
  const db=storage(account);
  db.exec('BEGIN IMMEDIATE');
  try{
    const brief=dailyBrief(account,input.timezone,now);
    if(input.day!==brief.day)throw invalid('The learning day changed. Read the daily brief again.',409);
    const known=knownKeys(libraryCards(account));
    const waiting=new Set(brief.expressions.map(englishTermKey));
    let added=0;
    for(const {expression,source,point} of proposals.sort((a,b)=>Number(b.source==='chat')-Number(a.source==='chat'))){
      if(added===brief.remaining)break;
      const key=englishTermKey(expression);
      if(source==='chat'&&!waiting.has(key))continue;
      if(source!=='chat'&&waiting.size)continue;
      if(source==='chat')waiting.delete(key);
      if(insertPoint(account,db,brief.day,{expression,point,source},known,now))added++;
      db.prepare('DELETE FROM cloud_english_material WHERE account=? AND key=?').run(account,key);
    }
    db.exec('COMMIT');return {added,total:brief.added+added,remaining:brief.remaining-added};
  }catch(e){db.exec('ROLLBACK');throw e;}
}
export function prepareDaily(account:string,cards:unknown){
  const proposals=parseCards(cards),db=storage(account);
  const known=knownKeys(libraryCards(account));
  db.exec('BEGIN IMMEDIATE');
  try{
    const queue=db.prepare('INSERT OR IGNORE INTO cloud_english_prepared VALUES(?,?,?,?)');
    let queued=0;
    for(const proposal of proposals){
      const key=englishTermKey(proposal.expression);
      if(!known.has(key)&&!db.prepare('SELECT 1 FROM cloud_english_days WHERE account=? AND key=?').get(account,key)){
        queued+=Number(queue.run(account,key,JSON.stringify(proposal),proposal.source).changes);
      }
    }
    db.exec('COMMIT');return {queued};
  }catch(error){db.exec('ROLLBACK');throw error;}
}
export function fillDaily(account:string,zone:string,now:Date,includeCatalog=true){
  const db=storage(account);
  db.exec('BEGIN IMMEDIATE');
  try{
    const {day,remaining}=dailyBrief(account,zone,now);
    const known=knownKeys(libraryCards(account));
    let added=0;
    if(remaining){
      const pending=db.prepare('SELECT key,point,source FROM cloud_english_prepared WHERE account=? ORDER BY rowid').all(account);
      const vocabulary=new Map(dailyCatalog.map(point=>[englishTermKey(point.term),point]));
      const matches=db.prepare('SELECT key FROM cloud_english_material WHERE account=? ORDER BY rowid').all(account)
        .flatMap(({key})=>{
          const point=vocabulary.get(String(key));
          return point?[{key,point:JSON.stringify({point,expression:point.term,source:'chat'})}]:[];
        });
      for(const row of [...pending.filter(r=>r.source==='chat'),...matches,...pending.filter(r=>r.source!=='chat')]){
        if(added===remaining)break;
        const proposal=JSON.parse(String(row.point)) as Proposal;
        if(insertPoint(account,db,day,proposal,known,now))added++;
        db.prepare('DELETE FROM cloud_english_prepared WHERE account=? AND key=?').run(account,row.key);
        db.prepare('DELETE FROM cloud_english_material WHERE account=? AND key=?').run(account,row.key);
      }
      for(const point of includeCatalog?dailyCatalog:[]){
        if(added===remaining)break;
        if(insertPoint(account,db,day,{point,expression:point.term,source:'catalog'},known,now))added++;
      }
    }
    db.exec('COMMIT');return {added,remaining:remaining-added};
  }catch(error){db.exec('ROLLBACK');throw error;}
}

export function scheduleDatabase(){
  const db=memberDatabase();
  db.exec('CREATE TABLE IF NOT EXISTS daily_subscriptions(account TEXT PRIMARY KEY,zone TEXT NOT NULL,wake INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS daily_wake ON daily_subscriptions(wake)');
  return db;
}
export function learningZone(account:string,zone:unknown){
  localDay(account,zone,new Date());
  return String(storage(account).prepare('SELECT zone FROM cloud_english_zones WHERE account=?').get(account)!.zone);
}
export function reviewQueueFor(account:string,now=new Date()){
  const db=storage(account);
  const states=new Map(db.prepare('SELECT card_id,state,revision FROM cloud_english_reviews WHERE account=?').all(account).map(row=>[String(row.card_id),{state:JSON.parse(String(row.state)) as CardInput,revision:Number(row.revision)}]));
  const due=libraryCards(account).map(card=>({card,record:states.get(card.id)}))
    .filter(({record})=>!record||new Date(record.state.due)<=now)
    .sort((a,b)=>Number(!a.record)-Number(!b.record)||(a.record&&b.record?+new Date(a.record.state.due)-+new Date(b.record.state.due):0));
  const first=due[0];
  return {count:due.length,next:first?{id:first.card.id,expression:englishTitle(first.card),meaning:first.card.chunk?.chinese??first.card.meaning,example:first.card.examples[0]?.english,revision:first.record?.revision??0}:null};
}
export function gradeReview(account:string,input:Record<string,unknown>,now=new Date()){
  if(typeof input.id!=='string'||!Number.isSafeInteger(input.revision)||!['again','good'].includes(String(input.grade)))throw invalid('Invalid review.');
  const db=storage(account);
  db.exec('BEGIN IMMEDIATE');
  try{
    if(!libraryCards(account).some(card=>card.id===input.id))throw invalid('Card not found.',404);
    const record=db.prepare('SELECT state,revision FROM cloud_english_reviews WHERE account=? AND card_id=?').get(account,input.id);
    if((record?.revision??0)===input.revision){
      const card=record?JSON.parse(String(record.state)):createEmptyCard(now);
      if(record&&new Date(card.due)>now)throw invalid('This card is not due.',409);
      const next=scheduler.next(card,now,input.grade==='again'?Rating.Again:Rating.Good).card;
      db.prepare('INSERT OR REPLACE INTO cloud_english_reviews VALUES(?,?,?,?)').run(account,input.id,JSON.stringify(next),Number(input.revision)+1);
    }
    db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  return reviewQueueFor(account,now);
}
