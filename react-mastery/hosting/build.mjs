import {mkdir, readFile, readdir, writeFile, copyFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build as viteBuild} from 'vite';
import {build} from 'esbuild';
import {gzipSync} from 'node:zlib';
import {buildMacConnector} from '../scripts/build-mac-connector.mjs';
import {buildOcrAssets} from '../scripts/build-ocr.mjs';
import {buildFloatingApp} from '../scripts/build-floating-app.mjs';

const appRoot = fileURLToPath(new URL('../', import.meta.url));
const outputRoot = resolve(process.argv[2] || '.');
await Promise.all([buildOcrAssets(),buildMacConnector(),buildFloatingApp()]);
// The Site checkout includes the last Windows release. Preserve it on hosts
// without the Windows build tools before Vite clears dist-client.
const player = resolve(appRoot, 'public/Clarity-Float.exe');
const release = resolve(outputRoot, 'dist-client/Clarity-Float.exe');
if (!existsSync(player) && existsSync(release)) await copyFile(release, player);
if (!existsSync(player)) throw new Error('Build the Windows floating window on Windows before packaging the Site.');
await build({absWorkingDir:appRoot,entryPoints:['src/sandbox/runner.tsx'],outfile:'public/sandbox-runner.js',bundle:true,format:'iife',minify:true,define:{'process.env.NODE_ENV':'"production"'},logLevel:'warning'});
// This is the original app entry, components and styles. No second frontend.
await viteBuild({root:appRoot, configFile:resolve(appRoot,'vite.config.ts'), build:{outDir:resolve(outputRoot,'dist-client'),emptyOutDir:true}});
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.gz':'application/gzip','.txt':'text/plain; charset=utf-8','.cmd':'application/octet-stream','.mjs':'application/octet-stream','.exe':'application/octet-stream'};
const assets = {};
async function collect(directory, prefix = '') {
  for (const entry of await readdir(directory,{withFileTypes:true})) {
    const name = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) await collect(resolve(directory,entry.name),name);
    else {
      if (!types[extname(entry.name)]) throw new Error(`Unexpected app asset: ${name}`);
      assets[name] = {type:types[extname(entry.name)],encoding:'gzip',body:gzipSync(await readFile(resolve(directory,entry.name))).toString('base64')};
    }
  }
}
await collect(resolve(outputRoot,'dist-client'));
await mkdir(resolve(outputRoot,'dist/server'),{recursive:true});
await mkdir(resolve(outputRoot,'dist/.openai'),{recursive:true});
await build({stdin:{contents:`import {createGateway} from './hosting/gateway.mjs';\nimport {visitorWorkspace} from './shared/visitor-workspace.ts';\nexport default createGateway(${JSON.stringify(assets)},visitorWorkspace);`,resolveDir:appRoot},bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,outfile:resolve(outputRoot,'dist/server/index.js')});
await copyFile(resolve(outputRoot,'.openai/hosting.json'),resolve(outputRoot,'dist/.openai/hosting.json'));
console.log(`Built the original Clarity app for all visitors (${Object.keys(assets).length} assets).`);
