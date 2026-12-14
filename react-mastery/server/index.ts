import {readJSONBody as body} from './http-body.ts';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createServer as createViteServer } from 'vite';
import { lessons, getLesson, challengeFor } from '../shared/curriculum.ts';
import { testNames } from '../shared/test-spec.ts';
import { createSession, exportData, getSession, progressList, record, saveSession, sessionList } from './store.ts';
import { assess, aiConnection, codexLoginConnection } from './coach.ts';
import {cloudSettings,cloudAuthorized} from './cloud-access.ts';
import {MacPairing} from './mac-pairing.ts';
import {learnerNotebook} from './learner-notebook.ts';
import {addMaterial,changeMcpToken,dailyBrief,gradeReview,libraryCards,mcpAccount,memberCardAction,prepareDaily,reviewQueueFor,saveDaily} from './daily-english.ts';
import {initializeDailySchedule,dailySubscription,resumeInterviewOnConnection} from './daily-schedule.ts';
import {prepareRecentRecordings} from './recording-preparation.ts';
import {englishBatchInput,englishTermKey} from '../shared/english.ts';
import {aiEvents,macEvents,speechEvents} from './bridge-events.ts';
import {bridgeHeartbeat,claimAIJob,completeAIJob,hasAIWork} from './cloud-ai.ts';
import {hasSpeechWork} from './english-audio.ts';
import {importSnapshot,migrationStatus,repairSnapshot} from './cloud-migration.ts';
import { markReferenceViewed, referenceAnswerFor } from './reference-answers.ts';
import { codeHintsFor, codeReferenceFor } from './code-support.ts';
import { understandingAction, understandingPayload, understandingSessions } from './understanding.ts';
import { topicAction, topicProgress } from './topic-practice.ts';
import { studyAction, studyProgress, studyOverview, openStudy } from './study.ts';
import { translatePresentation } from './presentation.ts';
import {withPreparedPresentations} from './presentation.ts';
import { runtimeVersion } from '../shared/runtime-version.ts';
import { pathsVersion } from '../shared/paths.ts';
import { tutorReply } from './tutor.ts';
import {topicImportance} from './topic-importance.ts';
import {lookupEnglish,updateEnglishCard,deleteEnglishCard} from './english.ts';
import {planEnglishCards} from './english-plan.ts';
import {englishReminder} from './english-reminder.ts';
import {enrichEnglish} from './english-enrichment.ts';
import {englishAudio,speechAudio,speechRange,speechStatus,speechHeartbeat,claimSpeechJob,completeSpeechJob} from './english-audio.ts';
import {transcribeImage} from './english-ocr.ts';
import {visionBodyLimit} from '../shared/ocr.ts';
import type { LearningSession, RunReport, SessionMode, Stage } from '../shared/types.ts';

const macPairing=new MacPairing();
const port = Number(process.env.PORT ?? 4317);
const production = process.argv.includes('--production');
const cloud=cloudSettings();
if(cloud.enabled&&!production)throw new Error('Cloud mode requires the production build.');
const origins = new Set(cloud.enabled?[cloud.origin]:[`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
const busy = new Set<string>();
const browserTabs = new Set<ServerResponse>();
const payload = (session: LearningSession) => {
  const { answer: _a, explanation: _e, ...prediction } = getLesson(session.lessonId).prediction[session.variant];
  return { session, prediction, challenge: challengeFor(session.lessonId, session.variant), transferChallenge: challengeFor(session.lessonId, session.variant, true), progress: progressList(), referenceAnswers: Object.fromEntries((session.referenceViews ?? []).map(area => [area, area === 'build-code' || area === 'transfer-code' ? codeReferenceFor(session.lessonId, session.variant, area === 'transfer-code') : referenceAnswerFor(session.lessonId)])) };
};
function send(res: ServerResponse, code: number, body: unknown) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(JSON.stringify(body));
}
function text(value: unknown, max = 20000) { if (typeof value !== 'string' || value.length > max) throw Object.assign(new Error('Invalid text input'), { status: 400 }); return value; }
function stageReady(session: LearningSession, stage: Stage) {
  if (stage === 'build' && !session.prediction) throw new Error('Make a prediction first.');
  if (stage === 'explain' && !session.build?.passed) throw new Error('Pass the code tests before explaining.');
  if (stage === 'transfer' && !session.explanation?.passed) throw new Error('Complete the explanation check first.');
}
const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (!cloud.enabled&&![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host ?? '')) { send(res, 403, { error: 'Local access only' }); return; }
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
  try {
    if(cloud.enabled&&url.pathname==='/healthz'&&req.method==='GET'){send(res,200,{ok:true});return;}
    if(cloud.enabled && url.pathname.startsWith('/api/bridge/mac/')) {
      if(req.method!=='POST'){send(res,405,{error:'POST required'});return;}
      const token=req.headers['x-clarity-mac-session'];
      if(url.pathname==='/api/bridge/mac/redeem'){
        const grant=macPairing.redeem(token);
        send(res,grant?200:401,grant??{error:'Pairing code is invalid, expired or already used.'});return;
      }
      const session=macPairing.session(token);
      if(!session){send(res,401,{error:'Pair this Mac again.'});return;}
      const input=await body(req,1100000);
      switch(url.pathname){
        case '/api/bridge/mac/events': {
          if(session.stop.signal.aborted || session.expires<=Date.now()){send(res,401,{error:'Pair this Mac again.'});return;}
          macEvents.subscribe(res,hasAIWork);
          resumeInterviewOnConnection();
          const end=()=>{res.end();};
          const timer=setTimeout(end,Math.max(1,session.expires-Date.now()));
          session.stop.signal.addEventListener('abort',end,{once:true});
          res.once('close',()=>{clearTimeout(timer);session.stop.signal.removeEventListener('abort',end);});return;
        }
        case '/api/bridge/mac/claim': {
          const job=claimAIJob({imageInput:true});
          send(res,200,{job,more:!!job && hasAIWork()});return;
        }
        case '/api/bridge/mac/complete': send(res,200,completeAIJob(input));return;
        case '/api/bridge/mac/close': macPairing.close(token);send(res,200,{ok:true});return;
        default: send(res,404,{error:'Unknown device action.'});return;
      }
    }
    if(!cloudAuthorized(req,url.pathname)){send(res,401,{error:'Sign in through your private Clarity Site.'});return;}
    if(cloud.enabled&&url.pathname==='/api/admin/migration-status'&&req.method==='GET'){send(res,200,migrationStatus());return;}
    if(cloud.enabled&&req.method==='POST'&&url.pathname==='/api/admin/repair-migration'){send(res,200,await repairSnapshot(await body(req,20000000)));return;}
    if(cloud.enabled&&req.method==='POST'&&url.pathname==='/api/admin/migrate'){send(res,200,importSnapshot(await body(req,20000000)));return;}
    if(cloud.enabled&&req.method==='POST'&&url.pathname.startsWith('/api/bridge/')){
      const input=await body(req,url.pathname==='/api/bridge/speech/complete'?3000000:1100000);
      if(url.pathname==='/api/bridge/protocol'){send(res,200,{notifications:1});return;}
      if(url.pathname==='/api/bridge/events' && input.imageInput===true){aiEvents.subscribe(res,hasAIWork);resumeInterviewOnConnection();return;}
      if(url.pathname==='/api/bridge/speech/events'){speechEvents.subscribe(res,hasSpeechWork);return;}
      if(url.pathname==='/api/bridge/speech/heartbeat'){speechHeartbeat();send(res,200,{ok:true});return;}
      if(url.pathname==='/api/bridge/speech/claim'){const job=claimSpeechJob();send(res,200,{job,more:!!job && input.events===true && hasSpeechWork()});return;}
      if(url.pathname==='/api/bridge/speech/complete'){send(res,200,completeSpeechJob(input));return;}
      if(url.pathname==='/api/bridge/heartbeat'){bridgeHeartbeat(input);send(res,200,{ok:true});return;}
      if(url.pathname==='/api/bridge/claim'){const job=macEvents.connected?null:claimAIJob(input);send(res,200,{job,more:!!job && input.events===true && hasAIWork()});return;}
      if(url.pathname==='/api/bridge/complete'){send(res,200,completeAIJob(input));return;}
      send(res,404,{error:'Unknown bridge action.'});return;
    }
    if (url.pathname.startsWith('/api/')) {
      const library=String(req.headers['x-clarity-library']??'owner');
      if (req.method === 'GET') {
        if(!cloud.enabled&&url.pathname==='/api/codex/status'){send(res,200,await codexLoginConnection());return;}
        if(url.pathname==='/api/english/speech/status'){send(res,200,speechStatus());return;}
        if(url.pathname.startsWith('/api/english/speech/audio/')){
          const audio=speechAudio(url.pathname.slice('/api/english/speech/audio/'.length));
          if(!audio){send(res,404,{error:'Audio expired. Tap the reading button to generate it again.'});return;}
          const range=speechRange(req.headers.range,audio.length);
          if(!range){res.writeHead(416,{'Content-Range':`bytes */${audio.length}`,'Cache-Control':'private, no-store'});res.end();return;}
          res.writeHead(range.partial?206:200,{'Content-Type':'audio/wav','Content-Length':range.end-range.start+1,'Cache-Control':'private, no-store','Accept-Ranges':'bytes',...(range.partial?{'Content-Range':`bytes ${range.start}-${range.end}/${audio.length}`}:{})});res.end(audio.subarray(range.start,range.end+1));return;
        }
        if (url.pathname === '/api/english') { send(res, 200, {cards:libraryCards(library)}); return; }
        if (url.pathname === '/api/english/export') { res.setHeader('Content-Disposition', 'attachment; filename="clarity-english.json"'); send(res, 200, {version:1,cards:libraryCards(library)}); return; }
        if (url.pathname === '/api/runtime') { send(res, 200, { version: runtimeVersion, pathsVersion, pid: process.pid, root: resolve('.') }); return; }
        if (url.pathname === '/api/understanding') { send(res, 200, understandingPayload(understandingSessions()[0] ?? null)); return; }
        if (url.pathname === '/api/bootstrap') {
          send(res, 200, { lessons: lessons.map(({ prediction: _, ...lesson }) => lesson), progress: progressList(), sessions: sessionList(), connection: cloud.enabled?aiConnection():await codexLoginConnection(), storage:cloud.enabled?'cloud':'local', now: new Date().toISOString() }); return;
        }
        if (url.pathname === '/api/session') { send(res, 200, payload(getSession(url.searchParams.get('id') ?? ''))); return; }
        if (url.pathname === '/api/export') { res.setHeader('Content-Disposition', 'attachment; filename="clarity-learning-evidence.json"'); send(res, 200, exportData()); return; }
      }
      if (req.method !== 'POST') { send(res, 404, { error: 'Not found' }); return; }
      if (!origins.has(req.headers.origin ?? '') || req.headers['x-clarity-request'] !== '1' || !req.headers['content-type']?.startsWith('application/json')) { send(res, 403, { error: 'Only requests from the local application are accepted' }); return; }
      if (cloud.enabled && url.pathname.startsWith('/api/learner/')) {
        const input = await body(req,12000);
        send(res,200,learnerNotebook(req.headers['x-clarity-learner'],url.pathname.slice('/api/learner/'.length),input));return;
      }
      const internal=url.pathname.startsWith('/api/internal/mcp/');
      const input = await body(req,url.pathname==='/api/english/ocr'?visionBodyLimit:internal?150000:100000);
      if(internal||url.pathname.startsWith('/api/daily/')){
        const token=req.headers['x-clarity-mcp-token'];
        const account=internal&&token?mcpAccount(token):library;
        if(cloud.enabled&&!token&&!req.headers['x-clarity-library']){send(res,401,{error:'Sign in to Clarity.'});return;}
        const action=url.pathname.split('/').at(-1);
        if(action==='brief'){send(res,200,dailyBrief(account,input.timezone));return;}
        if(action==='material'){send(res,200,addMaterial(account,input.expressions));return;}
        if(action==='save'){send(res,200,saveDaily(account,input));return;}
        if(action==='prepare'){send(res,200,prepareDaily(account,input.cards));return;}
        if(action==='due'){send(res,200,reviewQueueFor(account));return;}
        if(!internal&&action==='subscription'){send(res,200,dailySubscription(account,input.enabled,input.timezone));return;}
        if(!internal&&action==='grade'){send(res,200,gradeReview(account,input));return;}
        if(!internal&&(action==='token'||action==='revoke')){send(res,200,changeMcpToken(account,action==='revoke'));return;}
        send(res,404,{error:'Unknown learning action.'});return;
      }
      if(library!=='owner'&&url.pathname.startsWith('/api/english/')){
        if(url.pathname==='/api/english/plan'){send(res,200,{items:englishBatchInput(text(input.value,10000))});return;}
        if(url.pathname==='/api/english/lookup'){
          const query=text(input.query,300),key=englishTermKey(query);
          const card=libraryCards(library).find(card=>[card.query,card.term,card.chunk?.english??''].some(value=>englishTermKey(value)===key));
          send(res,200,card?{card,cached:true}:{...addMaterial(library,[query]),pendingDaily:true});return;
        }
        if(url.pathname==='/api/english/update'||url.pathname==='/api/english/delete'){send(res,200,memberCardAction(library,url.pathname.endsWith('delete')?'delete':'update',input));return;}
        send(res,404,{error:'Unknown library action.'});return;
      }
      if(cloud.enabled && url.pathname==='/api/codex/mac/pair'){send(res,200,macPairing.issue());return;}
      if(url.pathname==='/api/english/ocr'){send(res,200,await transcribeImage(input));return;}
      if(url.pathname==='/api/english/speech'){send(res,200,await englishAudio(input));return;}
      if(url.pathname==='/api/english/reminder'){send(res,200,await englishReminder(input));return;}
      if(url.pathname==='/api/english/enrich'){send(res,200,await enrichEnglish(input));return;}
      if (url.pathname === '/api/topic-importance') { send(res, 200, await topicImportance(input)); return; }
      if (url.pathname === '/api/english/plan') { send(res, 200, {items:await planEnglishCards(input.value,undefined,input.mode??'auto')}); return; }
      if (url.pathname === '/api/english/lookup') { send(res, 200, await lookupEnglish(input)); return; }
      if (url.pathname === '/api/english/update') { send(res, 200, {card:updateEnglishCard(input)}); return; }
      if (url.pathname === '/api/english/delete') { send(res, 200, deleteEnglishCard(input)); return; }
      if (url.pathname === '/api/browser/wait') {
        browserTabs.add(res);
        const timer = setTimeout(() => { browserTabs.delete(res); send(res, 200, {refresh:false}); }, 20000);
        res.on('close', () => { clearTimeout(timer); browserTabs.delete(res); });
        return;
      }
      if (url.pathname === '/api/browser/refresh') {
        const reused = browserTabs.size > 0;
        for (const tab of browserTabs) { browserTabs.delete(tab); send(tab, 200, {refresh:true}); }
        send(res, 200, {reused}); return;
      }
      if (url.pathname === '/api/tutor') { send(res, 200, await tutorReply(input, req.headers['x-clarity-language'] === 'zh' ? 'zh' : 'en')); return; }
      if (url.pathname === '/api/presentation') { send(res, 200, await translatePresentation(input)); return; }
      if (url.pathname === '/api/study/overview') { send(res, 200, studyOverview()); return; }
      if (url.pathname === '/api/study/progress') {
        send(res, 200, studyProgress(text(input.pathId, 40))); return;
      }
      if (url.pathname.startsWith('/api/study/')) {
        const action=url.pathname.slice('/api/study/'.length);const language=req.headers['x-clarity-language']==='zh'?'zh':'en';
        send(res, 200, action==='open'?await openStudy(text(input.topicId,100),language):withPreparedPresentations(await studyAction(action,input,language))); return;
      }
      if (url.pathname === '/api/topic/progress') {
        send(res, 200, topicProgress(text(input.pathId, 40))); return;
      }
      if (url.pathname.startsWith('/api/topic/')) {
        send(res, 200, await topicAction(url.pathname.slice('/api/topic/'.length), input, req.headers['x-clarity-language'] === 'zh' ? 'zh' : 'en')); return;
      }
      if (url.pathname.startsWith('/api/understanding/')) {
        send(res, 200, await understandingAction(url.pathname.slice('/api/understanding/'.length), input, req.headers['x-clarity-language'] === 'zh' ? 'zh' : 'en')); return;
      }
      if (url.pathname === '/api/session') {
        const mode = input.mode as SessionMode; if (!['practice', 'assessment', 'review'].includes(mode)) throw new Error('Invalid session mode');
        send(res, 200, payload(createSession(text(input.lessonId, 40), mode))); return;
      }
      const session = getSession(text(input.sessionId, 80));
      const lesson = getLesson(session.lessonId);
      switch (url.pathname) {
        case '/api/reference': {
          const area = input.area;
          if (area !== 'explain' && area !== 'transfer' && area !== 'build-code' && area !== 'transfer-code') throw new Error('Unknown reference area');
          stageReady(session, area === 'build-code' ? 'build' : area === 'transfer-code' ? 'transfer' : area);
          if (markReferenceViewed(session, area)) record(session, 'reference-viewed', { area, assisted: true });
          send(res, 200, payload(session)); return;
        }
        case '/api/draft': {
          const stage = input.stage as Stage;
          if (!['learn', 'predict', 'build', 'explain', 'transfer'].includes(stage)) throw new Error('Invalid learning stage');
          stageReady(session, stage); session.stage = stage;
          if (typeof input.draft === 'string') {
            session.draft = text(input.draft);
            if (session.build && session.build.code !== session.draft) { session.build = null; session.explanation = null; session.transfer = null; session.transferExplanation = null; }
          }
          if (typeof input.transferDraft === 'string') {
            session.transferDraft = text(input.transferDraft);
            if (session.transfer && session.transfer.code !== session.transferDraft) { session.transfer = null; session.transferExplanation = null; }
          }
          if (typeof input.explanationText === 'string') {
            const answer = text(input.explanationText, 6000);
            if (answer.trim() !== session.explanationText.trim()) { session.explanation = null; session.transferExplanation = null; }
            session.explanationText = answer;
          }
          if (typeof input.transferText === 'string') {
            const answer = text(input.transferText, 6000);
            if (answer.trim() !== session.transferText.trim()) session.transferExplanation = null;
            session.transferText = answer;
          }
          saveSession(session); send(res, 200, { saved: true }); return;
        }
        case '/api/predict': {
          if (!Number.isInteger(input.choice) || Number(input.choice) < 0 || Number(input.choice) > 2) throw new Error('Choose one prediction');
          const q = lesson.prediction[session.variant];
          const firstTry = session.prediction === null;
          session.prediction = { choice: Number(input.choice), correct: input.choice === q.answer, firstTry: firstTry && input.choice === q.answer };
          record(session, 'prediction', session.prediction);
          send(res, 200, { ...payload(session), feedback: q.explanation }); return;
        }
        case '/api/hint': {
          const area = input.area;
          if (area !== 'build' && area !== 'transfer' && area !== 'explain') throw new Error('Unknown hint area');
          const hints = area === 'explain' ? lesson.hints : codeHintsFor(session.lessonId, area === 'transfer');
          const count = session.hintCounts?.[area] ?? 0;
          const hint = hints[Math.min(count, hints.length - 1)];
          session.hintCounts = { ...session.hintCounts, [area]: count + 1 };
          session.hintsUsed++; session.hints.push(hint);
          record(session, 'hint', { area: input.area, hint }); send(res, 200, { ...payload(session), hint }); return;
        }
        case '/api/run': {
          const transfer = input.transfer === true; stageReady(session, transfer ? 'transfer' : 'build');
          const report = input.report as RunReport;
          const expected = testNames[session.lessonId];
          if (!report || !Array.isArray(report.tests) || report.tests.length !== expected.length || report.tests.some((t, i) => t.name !== expected[i] || typeof t.passed !== 'boolean' || typeof t.detail !== 'string')) throw new Error('Incomplete test report. Run the exercise again.');
          report.code = text(report.code); report.runId = randomUUID(); report.passed = !report.error && report.tests.every(t => t.passed);
          if (transfer) { session.transfer = report; session.transferDraft = report.code; session.transferExplanation = null; } else { session.build = report; session.draft = report.code; session.explanation = null; session.transfer = null; session.transferExplanation = null; }
          record(session, transfer ? 'transfer-code' : 'code', report); send(res, 200, payload(session)); return;
        }
        case '/api/assess': {
          const transfer = input.transfer === true; stageReady(session, transfer ? 'transfer' : 'explain');
          if (transfer && !session.transfer?.passed) throw new Error('Pass the transfer code tests first.');
          const answer = text(input.answer, 6000).trim(); if (answer.length < 40) throw new Error('Write a few sentences explaining why it works, how to implement it, and a new example.');
          if (busy.has(session.id)) throw Object.assign(new Error('This session is already being assessed'), { status: 409 });
          if (transfer) session.transferText = answer; else session.explanationText = answer;
          record(session, transfer ? 'transfer-explanation-submitted' : 'explanation-submitted', { answer, codeRunId: transfer ? session.transfer?.runId : session.build?.runId }); busy.add(session.id);
          try {
            const assessment = await assess(session, answer, transfer, req.headers['x-clarity-language'] === 'zh' ? 'zh' : 'en');
            // Re-read so a concurrently saved draft/hint can never be lost.
            const latest = getSession(session.id);
            if ((transfer ? latest.transfer?.runId : latest.build?.runId) !== (transfer ? session.transfer?.runId : session.build?.runId)) throw Object.assign(new Error('The code has changed. Resubmit your explanation using the latest code that passed the checks.'), { status: 409 });
            if ((transfer ? latest.transferText : latest.explanationText).trim() !== answer) throw Object.assign(new Error('Your explanation has changed. Submit the latest version for a matching assessment.'), { status: 409 });
            if (transfer) { latest.transferText = answer; latest.transferExplanation = assessment; } else { latest.explanationText = answer; latest.explanation = assessment; }
            record(latest, transfer ? 'transfer-explanation' : 'explanation', assessment); send(res, 200, payload(latest));
          } finally { busy.delete(session.id); }
          return;
        }
        default: send(res, 404, { error: 'Not found' }); return;
      }
    }
    if (vite) { vite.middlewares(req, res, () => { res.statusCode = 404; res.end('Not found'); }); return; }
    const root = resolve('dist');
    const relative = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    let file = resolve(root, relative || 'index.html');
    if (file !== root && !file.startsWith(root + sep)) { send(res, 403, { error: 'Invalid path' }); return; }
    try { if (!(await stat(file)).isFile()) file = resolve(root, 'index.html'); } catch { file = resolve(root, 'index.html'); }
    const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
    // Pick up the latest hashed editor bundle after a build.
    res.setHeader('Cache-Control', extname(file) === '.html' ? 'no-store' : 'no-cache');
    res.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream'); res.end(await readFile(file));
  } catch (error) {
    const e = error as Error & { status?: number }; send(res, e.status ?? 400, { error: e.message });
  }
});
const vite = production ? null : await createViteServer({ server: { middlewareMode: true, hmr: { server } }, appType: 'spa' });
server.listen(port, cloud.host, () => {
  prepareRecentRecordings();
  initializeDailySchedule();
  console.log(`Clarity is ready on ${cloud.host}:${port}`);
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { server.close(); void vite?.close(); process.exit(0); });
