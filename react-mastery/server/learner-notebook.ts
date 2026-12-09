import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import { learningPaths } from '../shared/paths.ts';

const topics = new Set(learningPaths.flatMap(path => path.stages.flatMap(stage => stage.topics.map(topic => topic.id))));
let database: DatabaseSync | undefined;

function connection() {
  if (!database) {
    // Keep member data outside legacy owner exports and snapshot imports.
    const db = new DatabaseSync(resolve(process.env.DATA_DIR ?? 'data', 'learner-notebooks.sqlite'));
    db.exec(`PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS entries (
        account TEXT NOT NULL, kind TEXT NOT NULL, entry_key TEXT NOT NULL, label TEXT NOT NULL,
        note TEXT NOT NULL, reviewed INTEGER NOT NULL DEFAULT 0, modified INTEGER NOT NULL,
        PRIMARY KEY(account, kind, entry_key)
      ) WITHOUT ROWID;`);
    database = db;
  }
  return database;
}

function invalid(message: string): never { throw Object.assign(new Error(message), {status: 400}); }

export function learnerNotebook(account: unknown, action: string, input: Record<string, unknown>) {
  if (typeof account !== 'string' || !/^[a-f0-9]{64}$/.test(account)) {
    throw Object.assign(new Error('Please sign in to save your learning. / 请先登录。'), {status: 401});
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid('Invalid request.');
  const db = connection();
  const kind = input.kind;
  if (kind !== 'word' && kind !== 'topic') invalid('Unknown entry type.');
  if (action === 'list') {
    if (kind === 'topic' && typeof input.topicId === 'string') {
      const entries = db.prepare('SELECT entry_key AS key,label,note,reviewed FROM entries WHERE account=? AND kind=? AND entry_key=?').all(account,kind,input.topicId);
      return {entries};
    }
    const entries = db.prepare('SELECT entry_key AS key, label, note, reviewed FROM entries WHERE account=? AND kind=? ORDER BY modified DESC, entry_key').all(account,kind);
    return {entries};
  }
  if (typeof input.label !== 'string' || !input.label.trim() || input.label.length > 180) invalid('Enter a word or topic (1–180 characters). / 请输入单词或知识点。');
  const label = input.label.trim();
  const key = kind === 'word' ? label.normalize('NFKC').toLowerCase() : label;
  if (kind === 'topic' && !topics.has(key)) invalid('Unknown topic.');
  if (action === 'save') {
    if (typeof input.note !== 'string' || input.note.length > 2400) invalid('Note is too long. / 笔记过长。');
    db.prepare(`INSERT INTO entries(account,kind,entry_key,label,note,modified) VALUES(?,?,?,?,?,?)
      ON CONFLICT(account,kind,entry_key) DO UPDATE SET note=CASE WHEN excluded.note='' THEN entries.note ELSE excluded.note END,modified=excluded.modified`).run(account,kind,key,label,input.note.trim(),Date.now());
  } else if (action === 'review') {
    if (typeof input.reviewed !== 'boolean') invalid('Invalid review status.');
    const row = db.prepare('UPDATE entries SET reviewed=?,modified=? WHERE account=? AND kind=? AND entry_key=?').run(Number(input.reviewed),Date.now(),account,kind,key);
    if (!row.changes) throw Object.assign(new Error('Entry not found.'),{status:404});
  } else throw Object.assign(new Error('Unknown notebook action.'), {status:404});
  return {entry:db.prepare('SELECT entry_key AS key,label,note,reviewed FROM entries WHERE account=? AND kind=? AND entry_key=?').get(account,kind,key)};
}
