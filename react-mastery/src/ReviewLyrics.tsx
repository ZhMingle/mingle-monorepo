import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {ChevronDown, MonitorUp, PictureInPicture2, X, Download, Copy, FileDown, GripVertical} from 'lucide-react';
import type {EnglishCard} from '../shared/english.ts';
import {useLanguage} from './language.tsx';
import {lyricLine, lyricsKey, lyricsSettings, nextFloatingLine, openDesktopLyrics, minTransparency, maxTransparency, clampTransparency, portableDeck} from './review-lyrics.ts';
import type {DesktopStatus, LyricsCommand, FloatingFrame} from './review-lyrics.ts';
import './review-lyrics.css';
import playerCss from './lyrics-player.css?inline';

type DocumentPiP = {requestWindow: (options: {width: number; height: number}) => Promise<Window>};
type Props = {
  cards: EnglishCard[]; exampleIndex?: number; index: number; playing: boolean; preferBrowser: boolean;
  reviewOpen: boolean; onBrowse: (index: number) => void;
  automatic: boolean; onAutomatic: (value: boolean) => void;
  status: string; action: string; onToggle: () => void; onMove: (index: number) => void;
};

export default function useFloatingWindow({cards, exampleIndex, index, playing, preferBrowser, reviewOpen, onBrowse, automatic, onAutomatic, status, action, onToggle, onMove}: Props) {
  const zh = useLanguage().language === 'zh';
  const t = (cn: string, en: string) => zh ? cn : en;
  const windows = /Windows/i.test(navigator.userAgent);
  const [standalone, setStandalone] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'copied' | 'failed'>();
  const [showDesktop, setShowDesktop] = useState(windows && !preferBrowser);
  const pip = window.top === window ? (window as Window & {documentPictureInPicture?: DocumentPiP}).documentPictureInPicture : undefined;
  const settings = useRef<HTMLElement>(null);
  const [options, setOptions] = useState(lyricsSettings);
  const [passthrough, setPassthrough] = useState(false);
  const [desktop, setDesktop] = useState<DesktopStatus>('closed');
  const [player, setPlayer] = useState<Window | null>(null);
  const [readAloud, setReadAloud] = useState(false);
  const [paused, setPaused] = useState(false);
  const [line, setLine] = useState(0);
  const silent = !!player && !readAloud && !reviewOpen;
  const [pipFailed, setPipFailed] = useState(false);
  const connection = useRef<ReturnType<typeof openDesktopLyrics> | null>(null);
  const session = useRef<{window?: Window} | null>(null);
  const connected = desktop === 'connected', waiting = desktop === 'waiting';
  const card = cards[index], count = cards.length;
  const shownExample = silent ? (line ? line - 1 : undefined) : exampleIndex;
  const {english, chinese, context} = card ? lyricLine(card, shownExample) : {english:'', chinese:'', context:''};
  const progress = silent ? paused ? t('已暂停', 'Paused') : t('静音轮播', 'Silent playback') : status;
  const caption = [`${index + 1} / ${count}`, context, progress].filter(Boolean).join('  ·  ');
  const frame: FloatingFrame = {
    index, line: exampleIndex === undefined ? 0 : exampleIndex + 1, playing, caption, zh, action,
    ...options, passthrough,
  };

  // The visible PiP window owns the timer, even when its opener is minimized.
  useEffect(() => {
    if (!silent || !player || !count || paused) return;
    const timer = player.setInterval(() => {
      const next = nextFloatingLine(cards, index, line);
      setLine(next.line);
      onBrowse(next.index);
    }, 5000);
    return () => player.clearInterval(timer);
  }, [silent, player, count, paused, cards, index, line, onBrowse]);
  useEffect(() => {
    if (reviewOpen && player) setReadAloud(true);
  }, [reviewOpen, player]);

  function command(value: LyricsCommand) {
    if (value === 'previous' && index > 0) onMove(index - 1);
    if (value === 'next' && index < count - 1) onMove(index + 1);
    if (value === 'toggle') onToggle();
    if (value === 'detach') {
      disconnect();
      setDesktop('closed');
      setPassthrough(false);
      if (playing) onToggle();
    }
    if (value === 'translate') setOptions(old => ({...old, translation: !old.translation}));
    if (typeof value === 'number') setOptions(old => ({...old, transparency: clampTransparency(value)}));
  }
  const latest = useRef(command);
  latest.current = command;
  useEffect(() => {
    try { localStorage.setItem(lyricsKey, JSON.stringify(options)); } catch { /* Private browsing */ }
  }, [options]);
  useEffect(() => { setCopyStatus(undefined); }, [cards, index, frame.line, options, zh, standalone]);

  async function copyCards() {
    try {
      await navigator.clipboard.writeText(portableDeck(cards, frame));
      setCopyStatus('copied');
    } catch { setCopyStatus('failed'); }
  }

  function saveCards() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([portableDeck(cards, frame)], {type: 'application/json'}));
    link.download = 'Clarity-Cards.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }
  useEffect(() => {
    if (connected) connection.current?.send(frame, cards);
  }, [connected, cards, index, frame.line, playing, caption, zh, action, options, passthrough]);

  function disconnect(dismiss = false) {
    connection.current?.close(dismiss);
    connection.current = null;
    const child = session.current?.window;
    session.current = null;
    child?.close();
  }
  useEffect(() => {
    function leave() {
      disconnect();
      setDesktop('closed');
      setPlayer(null);
      setPassthrough(false);
    }
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); disconnect(); };
  }, []);

  function toggleDesktop() {
    disconnect(true);
    setPlayer(null);
    setPipFailed(false);
    setPassthrough(false);
    if (connected || waiting) { setDesktop('closed'); return; }
    setDesktop('waiting');
    try {
      connection.current = openDesktopLyrics(setDesktop, value => latest.current(value));
    } catch { setDesktop('failed'); }
  }

  async function togglePiP() {
    if (connected || waiting || (session.current && !player)) return;
    disconnect();
    setStandalone(false);
    setDesktop('closed');
    setPipFailed(false);
    if (player) { setPlayer(null); return; }
    if (!pip) { settings.current?.showPopover(); return; }
    const request: {window?: Window} = {};
    session.current = request;
    try {
      // Keep requestWindow in the originating click, before any awaits.
      const child = await pip.requestWindow({width: 550, height: 225});
      if (session.current !== request) { child.close(); return; }
      request.window = child;
      child.document.title = t('悬浮窗', 'Floating window');
      child.document.documentElement.lang = zh ? 'zh-CN' : 'en';
      child.addEventListener('pagehide', () => {
        if (session.current === request) { session.current = null; setPlayer(null); }
      }, {once: true});
      setLine(0);
      setReadAloud(reviewOpen);
      setPaused(false);
      setPlayer(child);
      settings.current?.hidePopover();
    } catch {
      if (session.current !== request) return;
      disconnect();
      setPipFailed(true);
      settings.current?.showPopover();
    }
  }

  const title = t('悬浮窗', 'Floating window');
  const settingsTitle = t('悬浮窗设置', 'Floating window settings');
  const translation = t('显示中文', 'Show Chinese');
  const lines = <>
    <small>{standalone ? `${index + 1} / ${count}${context ? '  ·  ' + context : ''}` : caption}</small>
    <strong lang="en">{english}</strong>
    {options.translation && chinese && <span lang="zh-CN">{chinese}</span>}
  </>;
  const active = connected || !!player;
  const synced = connected || waiting;
  const exportable = standalone && !synced;
  const browse = (position: number) => {
    if (!silent) return onMove(position);
    setLine(0);
    onBrowse(position);
  };
  const controls = <>
    <div className="lyrics-launch">
      <button className="secondary lyrics-trigger" onClick={synced ? toggleDesktop : togglePiP}
        title={active || waiting ? undefined : t('打开置顶小窗，浏览器可以最小化', 'Open on top, even when the browser is minimized')}
        aria-pressed={active} disabled={!count && !waiting && !active}>
        <PictureInPicture2 size={17}/>{active ? t('关闭悬浮窗', 'Close window') : waiting ? t('取消连接', 'Cancel') : title}
      </button>
      <button className="secondary lyrics-settings" popoverTarget="review-lyrics" aria-label={settingsTitle} title={settingsTitle}>
        <ChevronDown size={16}/>
      </button>
    </div>
    <section ref={settings} id="review-lyrics" className="lyrics-panel" popover="auto" aria-label={settingsTitle}>
      <div className="lyrics-heading"><strong>{settingsTitle}</strong>
        <button aria-label={t('收起设置', 'Hide settings')} popoverTarget="review-lyrics" popoverTargetAction="hide"><X size={18}/></button>
      </div>
      {windows && !active && !waiting && <div className="lyrics-modes">
        <button aria-pressed={!standalone} onClick={() => setStandalone(false)}>{t('浏览器置顶', 'Browser')}</button>
        <button aria-pressed={standalone} onClick={() => setStandalone(true)}>{t('Windows 透明窗', 'Windows app')}</button>
      </div>}
      {!standalone && (pip ? <>
        <p>{t('无需下载。保留英语积累标签页即可最小化浏览器。小窗默认静音轮播，点「朗读」播放英文。画中画的透明度固定。', 'No download needed. Keep the notebook tab open and minimize the browser. Choose Read aloud for audio. Picture-in-picture has fixed opacity.')}</p>
        {pipFailed && <p role="alert">{t('浏览器未能打开画中画，请检查此网站的画中画权限后重试。', 'Could not open picture-in-picture. Check site permissions and try again.')}</p>}
        <button className="dark-button lyrics-open" onClick={togglePiP} disabled={!count && !player}><PictureInPicture2 size={17}/>
          {player ? t('关闭悬浮窗', 'Close window') : t('打开置顶悬浮窗', 'Open on top')}
        </button>
      </> : window.top !== window ? <>
        <p>{t('当前页面嵌在其他应用里。在浏览器标签页打开英语积累后，再点击「悬浮窗」。', 'Open the notebook in its own browser tab, then select Floating window.')}</p>
        <a href="/#english" target="_blank" rel="noopener noreferrer" className="dark-button lyrics-open">{t('在新标签页打开', 'Open in new tab')}</a>
      </> : <p role="status">{t('当前浏览器不支持网页画中画。请用电脑上的新版 Chrome 或 Edge 打开英语积累。', 'This browser does not support document picture-in-picture. Try a recent desktop version of Chrome or Edge.')}</p>)}
      {standalone && <>
      {exportable && <p>{t('下方仅为透明度预览。把卡片拖入 Windows 小窗，点「朗读」即可离线播放英文。关闭网页也能继续。', 'Preview only. Drag cards into the Windows app and select Read aloud for offline audio, even with the browser closed.')}</p>}
      <div className="lyrics-sample" draggable={exportable && count > 0} onDragStart={event => {
        if (!exportable) return;
        event.dataTransfer.effectAllowed = 'copy';
        event.dataTransfer.setData('text/plain', portableDeck(cards, frame));
      }}>
        <div style={{opacity: 1 - options.transparency / 100}}>{lines}</div>
        {exportable && <b><GripVertical size={16}/>{t(`拖入 Windows 程序 · ${count} 张卡片`, `Drag into Windows app · ${count} cards`)}</b>}
      </div>
      <label className="lyrics-slider">{t('整体透明度', 'Window transparency')}
        <input type="range" min={minTransparency} max={maxTransparency} value={options.transparency} onChange={event => command(event.target.valueAsNumber)}/>
        <output>{options.transparency}%</output>
      </label>
      </>}
      <div className="lyrics-options">
        <label><input type="checkbox" checked={options.translation} onChange={() => command('translate')}/>{translation}</label>
        {(!standalone || synced) && <label><input type="checkbox" checked={automatic} onChange={event => onAutomatic(event.target.checked)}/>{t('读完自动下一张', 'Next after reading')}</label>}
        {connected && <label><input type="checkbox" checked={passthrough} onChange={event => setPassthrough(event.target.checked)}/>{t('鼠标穿透', 'Click through')}</label>}
      </div>
      {exportable && <>
        <div className="lyrics-export">
          <button className="secondary" disabled={!count} onClick={copyCards}><Copy size={16}/>{t('复制卡片', 'Copy cards')}</button>
          <button className="secondary" disabled={!count} onClick={saveCards}><FileDown size={16}/>{t('保存卡片文件', 'Save card file')}</button>
        </div>
        {copyStatus && <p role="status">{copyStatus === 'copied'
          ? t('已复制。在小窗中按 Ctrl + V 即可载入。', 'Copied. Press Ctrl + V in the floating window.')
          : t('无法复制，请直接拖入卡片或保存文件后在小窗中打开。', 'Could not copy. Drag the cards or open a saved file in the window.')}</p>}
        <a className="secondary lyrics-open" href={import.meta.env.VITE_FLOATING_APP_URL} download="Clarity-Float.exe">
          <Download size={17}/>{t('下载 Windows 朗读版 1.1', 'Download Windows app 1.1 with audio')}
        </a>
        <p>{t('免安装版尚未签名，浏览器可能显示安全提示。仅需置顶时，选「浏览器置顶」即可。', 'This portable app is unsigned and may trigger a security warning. Use Browser for always-on-top cards without downloading.')}</p>
      </>}
      {standalone && showDesktop && <>
        <button className="dark-button lyrics-open" onClick={toggleDesktop} disabled={!count && !waiting}><MonitorUp size={17}/>
          {connected ? t('断开并关闭', 'Disconnect and close') : waiting ? t('取消连接', 'Cancel') : t('打开已配置的同步版', 'Open configured sync app')}
        </button>
        <p role="status">{connected ? passthrough
          ? t('鼠标会穿过小窗，取消勾选即可恢复操作。', 'Turn off click-through here to use the window controls.')
          : t('拖动卡片可移动悬浮窗。点击小窗里的「独立模式」或关闭网页，即可改用静音轮播。', 'Drag to move. Select Standalone in the window or close this page to switch to silent playback.')
          : waiting ? t('正在连接 Windows 悬浮窗…', 'Connecting to the Windows floating window…')
          : desktop === 'failed' ? t('未连接到同步版。可改用「浏览器置顶」。', 'Could not connect to the sync app. Try Browser instead.')
          : t('仅用于已配置网页朗读同步的电脑。', 'For computers already set up to sync web audio.')}</p>
      </>}
      {exportable && !showDesktop && <button className="text-button lyrics-open" onClick={()=>setShowDesktop(true)}>
        {t('已配置网页朗读同步','Already set up to sync web audio')}
      </button>}
    </section>
    {player && createPortal(<>
      <style>{playerCss}</style>
      <main>{lines}</main>
      <nav>
        <button disabled={index === 0} onClick={() => browse(index - 1)}>{t('上一张', 'Previous')}</button>
        <button onClick={silent ? () => setPaused(!paused) : onToggle}>{silent ? paused ? t('继续', 'Resume') : t('暂停', 'Pause') : action}</button>
        <button disabled={index >= count - 1} onClick={() => browse(index + 1)}>{t('下一张', 'Next')}</button>
        {!reviewOpen && <button className="lyrics-audio" onClick={() => {
          if (!silent) setLine(frame.line);
          setPaused(false);
          setReadAloud(!readAloud);
        }}>{silent ? t('朗读', 'Read aloud') : t('静音轮播', 'Silent playback')}</button>}
        <button aria-label={translation} aria-pressed={options.translation} onClick={() => command('translate')}>中文</button>
      </nav>
    </>, player.document.body)}
  </>;
  return {active, reading: active && !silent, firstLine: player && !reviewOpen ? line : 0, waiting, controls};
}
