import {fillDaily,learningZone,scheduleDatabase} from './daily-english.ts';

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

export function processDailySubscription(now=new Date()){
  const db=scheduleDatabase();
  const row=db.prepare('SELECT account,zone FROM daily_subscriptions WHERE wake<=? ORDER BY wake LIMIT 1').get(now.getTime());
  if(!row)return false;
  const account=String(row.account),zone=String(row.zone);
  try{
    fillDaily(account,zone,now);
    db.prepare('UPDATE daily_subscriptions SET wake=? WHERE account=?').run(nextLearningDay(zone,now),account);
  }catch(error){
    db.prepare('UPDATE daily_subscriptions SET wake=? WHERE account=?').run(now.getTime()+15*60000,account);
    throw error;
  }
  return true;
}

let timer:NodeJS.Timeout|undefined;
export function armDailySchedule(){
  clearTimeout(timer);
  const next=scheduleDatabase().prepare('SELECT wake FROM daily_subscriptions ORDER BY wake LIMIT 1').get();
  if(!next)return;
  timer=setTimeout(()=>{
    try{processDailySubscription();}catch{console.error('Daily English delivery failed. Retry scheduled.');}
    armDailySchedule();
  },Math.max(1,Number(next.wake)-Date.now())).unref();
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
