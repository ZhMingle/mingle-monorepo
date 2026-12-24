import {execFile} from 'node:child_process';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

// The portable player has no installer or runtime dependency on the project.
// Compile with the in-box .NET Framework toolchain on the Windows build host.
export async function buildFloatingApp() {
  if (process.platform !== 'win32') return;
  const framework = join(process.env.WINDIR, 'Microsoft.NET', 'Framework', 'v4.0.30319');
  const wpf = ['WindowsBase', 'PresentationCore', 'PresentationFramework', 'System.Speech'];
  try {
    await promisify(execFile)(join(framework, 'csc.exe'), [
      '/nologo', '/target:winexe', '/platform:anycpu', '/optimize+', '/codepage:65001', '/define:PORTABLE',
      '/out:' + join('public', 'Clarity-Float.exe'), '/resource:' + join('scripts', 'DesktopLyrics.xaml') + ',DesktopLyrics.xaml',
      '/reference:System.Xaml.dll', '/reference:System.Web.Extensions.dll', '/reference:System.Security.dll',
      ...wpf.map(name => '/reference:' + join(framework, 'WPF', name + '.dll')),
      join('scripts', 'DesktopLyrics.cs'), join('scripts', 'FloatingApp.cs'), join('scripts', 'FloatingProgress.cs'),
    ], {cwd: fileURLToPath(new URL('../', import.meta.url)), windowsHide: true});
  } catch (error) {
    throw new Error(error.stdout || error.message, {cause: error});
  }
}
