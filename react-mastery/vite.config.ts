import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync } from 'node:fs';

// Non-Windows development hosts can link to the published Windows build.
const player = existsSync(new URL('./public/Clarity-Float.exe', import.meta.url))
  ? '/Clarity-Float.exe' : 'https://clarity-learning-lab-mingle.minglezhang7.chatgpt.site/Clarity-Float.exe';
export default defineConfig({
  plugins: [react()], server: { host: '127.0.0.1' }, build: { outDir: 'dist' },
  define: {'import.meta.env.VITE_FLOATING_APP_URL': JSON.stringify(player)},
});
