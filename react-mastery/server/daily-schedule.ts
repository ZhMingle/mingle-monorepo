import {dailyBrief,fillDaily,learningZone,scheduleDatabase} from './daily-english.ts';
import {generateInterviewBatch} from './interview-english.ts';

// Find the next change of local date, including 23- and 25-hour days.
export function nextLearningDay(zone:string,now:Date){
  const format=new Intl.DateTimeFormat('en-CA',{timeZone:zone,dateStyle:'short'});
  const today=format.format(now);
  let lower=now.getTime(),upper=lower+36*3600000;
  while(upper-lower>1){
    const middle=Math.floor((lower+upper)/2);
    if(format.format(middle)===today)lower=middle;
    else upper=middle;
  }
  return upper;
}

export async function processDailySubscription(now=new Date(), generate=generateInterviewBatch){
  const db=scheduleDatabase();
  const row=db.prepare('SELECT account,zone,wake FROM daily_subscriptions WHERE wake<=? ORDER BY wake LIMIT 1').get(now.getTime());
  if(!row)return false;
  const account=String(row.account),zone=String(row.zone);
  try{
    let next=nextLearningDay(zone,now);
    if(account==='owner'){
      const current=()=>!!db.prepare('SELECT 1 FROM daily_subscriptions WHERE account=? AND wake=?').get(account,row.wake);
      const ready=fillDaily(account,zone,now,false);
      if(ready.remaining && await generate(zone,current)>0)next=Date.now()+1000;
    }else fillDaily(account,zone,now);
    db.prepare('UPDATE daily_subscriptions SET wake=? WHERE account=? AND wake=?').run(next,account,row.wake);
  }catch(error){
    if(account==='owner'&&(error as {status?:number})?.status===503)checkOnConnect=true;
    db.prepare('UPDATE daily_subscriptions SET wake=? WHERE account=? AND wake=?').run(now.getTime()+15*60000,account,row.wake);
    throw error;
  }
  return true;
}

let timer:NodeJS.Timeout|undefined;
let processing=false;
// Check the first connection after a cold start, and again after an offline failure.
let checkOnConnect=true;
export function resumeInterviewOnConnection(now=new Date()){
  if(!checkOnConnect)return;
  checkOnConnect=false;
  try{
    const db=scheduleDatabase();
    const row=db.prepare("SELECT zone FROM daily_subscriptions WHERE account='owner'").get();
    if(!row||!dailyBrief('owner',String(row.zone),now).remaining)return;
    db.prepare("UPDATE daily_subscriptions SET wake=MIN(wake,?) WHERE account='owner'").run(+now);
    armDailySchedule();
  }catch{
    checkOnConnect=true;
    console.error('Could not resume daily English on reconnect. The scheduled retry is still active.');
  }
}
export function armDailySchedule(){
  clearTimeout(timer);
  if(processing)return;
  const next=scheduleDatabase().prepare('SELECT wake FROM daily_subscriptions ORDER BY wake LIMIT 1').get();
  if(!next)return;
  timer=setTimeout(async()=>{
    processing=true;
    try{await processDailySubscription();}catch{console.error('Daily English delivery failed. Retry scheduled.');}
    finally{processing=false;armDailySchedule();}
  },Math.max(1,Number(next.wake)-Date.now())).unref();
}

// Set for an explicitly requested owner subscription. A later opt-out survives restarts.
export function initializeDailySchedule(){
  if(process.env.CLARITY_ENABLE_OWNER_INTERVIEW==='1'){
    const db=scheduleDatabase();
    db.exec('CREATE TABLE IF NOT EXISTS daily_setup(name TEXT PRIMARY KEY)');
    db.exec('BEGIN IMMEDIATE');
    try{
      if(db.prepare("INSERT OR IGNORE INTO daily_setup VALUES('owner-interview-v1')").run().changes){
        db.prepare('INSERT OR IGNORE INTO daily_subscriptions VALUES(?,?,?)').run('owner',learningZone('owner','Pacific/Auckland'),Date.now());
      }
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  armDailySchedule();
}

export function dailySubscription(account:string,enabled?:unknown,timezone?:unknown){
  const db=scheduleDatabase();
  if(typeof enabled==='boolean'){
    if(enabled){
      const zone=learningZone(account,timezone);
      db.prepare('INSERT OR IGNORE INTO daily_subscriptions VALUES(?,?,?)').run(account,zone,Date.now());
    }else db.prepare('DELETE FROM daily_subscriptions WHERE account=?').run(account);
    armDailySchedule();
  }
  return {enabled:!!db.prepare('SELECT 1 FROM daily_subscriptions WHERE account=?').get(account)};
}
