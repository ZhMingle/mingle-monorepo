import {createHash} from 'node:crypto';
import {db} from './store.ts';
import {speechEvents} from './bridge-events.ts';
import {speechModel,speechRecordingKey,speechVoices} from '../shared/english-audio.ts';
import {englishTitle,type EnglishCard} from '../shared/english.ts';

db.exec(`CREATE TABLE IF NOT EXISTS speech_cache(id TEXT PRIMARY KEY,voice TEXT NOT NULL,audio BLOB NOT NULL,used_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS cloud_speech_preparation(id TEXT PRIMARY KEY,text TEXT NOT NULL,voice TEXT NOT NULL,priority INTEGER NOT NULL,available_at INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS cloud_speech_preparation_available ON cloud_speech_preparation(available_at);
  CREATE TABLE IF NOT EXISTS cloud_speech_backfills(model TEXT PRIMARY KEY);`);

export function recordingId(text:string,voice:string){
  return createHash('sha256').update(speechRecordingKey(text,voice)).digest('hex');
}

const enqueue=db.prepare(`INSERT OR IGNORE INTO cloud_speech_preparation(id,text,voice,priority)
  SELECT ?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM speech_cache WHERE id=?)`);
let notifyQueued=false;
export function queueCardRecordings(card:EnglishCard){
  const title=englishTitle(card);
  const texts=new Set([title,...card.examples.map(example=>example.english)]);
  let added=0;
  for(const text of texts){
    if(!text?.trim()||text.length>300)continue;
    for(const {id:voice} of speechVoices){
      const id=recordingId(text,voice);
      // The first sound on each card comes before the longer example recordings.
      const priority=(text===title?0:2)+(voice==='bf_emma'?0:1);
      added+=Number(enqueue.run(id,text,voice,priority,id).changes);
    }
  }
  if(added&&!notifyQueued){
    notifyQueued=true;
    queueMicrotask(()=>{notifyQueued=false;speechEvents.notify();});
  }
}

export function prepareRecentRecordings(){
  db.exec('BEGIN IMMEDIATE');
  try{
    if(db.prepare('SELECT 1 FROM english_cards LIMIT 1').get()&&db.prepare('INSERT OR IGNORE INTO cloud_speech_backfills VALUES(?)').run(speechModel).changes){
      const recent=db.prepare('SELECT payload FROM english_cards ORDER BY created_at DESC,rowid DESC LIMIT 30').all();
      for(const row of recent)queueCardRecordings(JSON.parse(String(row.payload)));
    }
    db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
}
