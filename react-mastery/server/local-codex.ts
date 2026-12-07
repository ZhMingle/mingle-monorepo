import { spawn, execFile } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type {AiImage} from '../shared/ocr.ts';
import {writingStyle} from './writing-style.ts';

export function findCodex(): string | null {
  if (process.env.CODEX_BIN && existsSync(process.env.CODEX_BIN)) return process.env.CODEX_BIN;
  for (const dir of (process.env.PATH ?? '').split(process.platform === 'win32' ? ';' : ':')) {
    const file = join(dir.replaceAll('"', ''), process.platform === 'win32' ? 'codex.exe' : 'codex');
    if (existsSync(file)) return file;
  }
  if (process.platform === 'darwin') {
    const bundled = '/Applications/Codex.app/Contents/Resources/codex';
    return existsSync(bundled) ? bundled : null;
  }
  if (process.platform !== 'win32') return null;
  const root = join(process.env.LOCALAPPDATA ?? '', 'OpenAI', 'Codex', 'bin');
  if (existsSync(root)) for (const dir of readdirSync(root).sort((a, b) => statSync(join(root, b)).mtimeMs - statSync(join(root, a)).mtimeMs)) {
    const exe = join(root, dir, 'codex.exe'); if (existsSync(exe)) return exe;
  }
  return null;
}
// `login status` confirms saved sign-in; it does not spend assessment allowance.
export async function codexLoginConnection() {
  const executable=findCodex();
  const available=executable?await new Promise<boolean>(resolveStatus=>{
    execFile(executable,['login','status'],{windowsHide:true,timeout:8000,maxBuffer:16000},error=>resolveStatus(!error));
  }):false;
  return {available,provider:'Codex local sign-in',message:available?'Codex is signed in. AI requests verify network and allowance.':executable?'Codex sign-in is needed. Click Connect Codex.':'Codex CLI not found. Install Codex and run Start.bat.'};
}
export async function runLocalCodex<T>(prompt:string, outputSchema:unknown, images:AiImage[], work:string):Promise<T> {
  const executable = findCodex();
  if (!executable) throw Object.assign(new Error('Codex was not found. Install it and sign in, or set CODEX_BIN. No AI score was generated.'), { status: 503 });
  const id = randomUUID(); const output = join(work, `${id}.json`); const schemaFile = join(work, `${id}.schema.json`);
  const imageFile=join(work,`${id}.jpg`);
  try {
    await mkdir(work, { recursive: true }); await writeFile(schemaFile, JSON.stringify(outputSchema));
    if(images.length)await writeFile(imageFile,Buffer.from(images[0].data,'base64'));
    await new Promise<void>((resolveRun, reject) => {
      const child = spawn(executable, ['exec', '--ephemeral', '--ignore-user-config', '--skip-git-repo-check', '--sandbox', 'read-only', '--disable', 'shell_tool', '-c', 'mcp_servers={}', '-c', 'web_search="disabled"', '--output-schema', schemaFile, '--output-last-message', output, '--color', 'never', ...(images.length?['--image',imageFile]:[]), '-'], { cwd: work, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      let timedOut=false;
      const timeout = setTimeout(() => { timedOut=true;child.kill(); }, 150000);
      child.stdout.resume(); child.stderr.resume();
      child.on('error', () => { clearTimeout(timeout); reject(new Error('Could not start Codex. Check your local sign-in.')); });
      child.on('close', code => { clearTimeout(timeout); if(timedOut)reject(Object.assign(new Error('AI assessment timed out. Your answer is saved; you can retry later.'), { status: 504 }));else code === 0 ? resolveRun() : reject(Object.assign(new Error('Codex could not assess this answer. Check your sign-in, allowance, or network. Your answer is saved.'), { status: 503 })); });
      child.stdin.on('error', () => {}); child.stdin.end(`${writingStyle}\n\n${prompt}`);
    });
    const raw = JSON.parse(await readFile(output, 'utf8'));
    return raw as T;
  } finally { await Promise.all([rm(output, { force: true }),rm(schemaFile,{force:true}),rm(imageFile,{force:true})]); }
}
