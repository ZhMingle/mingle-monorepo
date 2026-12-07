import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
export async function buildMacConnector(){
  await build({absWorkingDir:fileURLToPath(new URL('../',import.meta.url)),
    entryPoints:['scripts/mac-connector.ts'],outfile:'public/Connect-Clarity-Codex.mjs',
    bundle:true,platform:'node',format:'esm',target:'node24',logLevel:'warning'});
}
