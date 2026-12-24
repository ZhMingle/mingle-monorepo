import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {ChevronDown, MonitorUp, PictureInPicture2, X, Download, Copy, FileDown, GripVertical} from 'lucide-react';
import type {EnglishCard} from '../shared/english.ts';
import {useLanguage} from './language.tsx';
import {openCompactPlayer, supportsCompactPlayer} from './compact-player.ts';
import {lyricLine, lyricsKey, lyricsSettings, openDesktopLyrics, minTransparency, maxTransparency, clampTransparency, portableDeck, reviewShortcut} from './review-lyrics.ts';
import type {DesktopStatus, LyricsCommand, FloatingFrame} from './review-lyrics.ts';
import './review-lyrics.css';
import playerCss from './lyrics-player.css?inline';

type DocumentPiP = {requestWindow: (options: {width: number; height: number}) => Promise<Window>};
type CompactPlayer = ReturnType<typeof openCompactPlayer>;
type Session = {window?: Window; compact?: CompactPlayer};
type Props = {
  cards: EnglishCard[]; exampleIndex?: number; index: number; playing: boolean; preferBrowser: boolean;
  resumeLine: number;
  automatic: boolean; onAutomatic: (value: boolean) => void;
  status: string; action: string; onToggle: () => void; onMove: (index: number) => void;
};

export default function useFloatingWindow({cards, exampleIndex, index, playing, preferBrowser, resumeLine, automatic, onAutomatic, status, action, onToggle, onMove}: Props) {
  const zh = useLanguage().language === 'zh';
  const t = (cn: string, en: string) => zh ? cn : en;
  const windows = /Windows/i.test(navigator.userAgent);
  const [standalone, setStandalone] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'copied' | 'failed'>();
  const [showDesktop, setShowDesktop] = useState(windows && !preferBrowser);
  const pip = window.top === window ? (window as Window & {documentPictureInPicture?: DocumentPiP}).documentPictureInPicture : undefined;
  const canCompact = supportsCompactPlayer();
  const [interactive, setInteractive] = useState(false);
  const useCompact = canCompact && (!interactive || !pip);
  const settings = useRef<HTMLElement>(null);
  const [options, setOptions] = useState(lyricsSettings);
  const [passthrough, setPassthrough] = useState(false);
  const [desktop, setDesktop] = useState<DesktopStatus>('closed');
  const [player, setPlayer] = useState<Session | null>(null);
  const [pipFailed, setPipFailed] = useState(false);
  const connection = useRef<ReturnType<typeof openDesktopLyrics> | null>(null);
  const session = useRef<Session | null>(null);
  const connected = desktop === 'connected', waiting = desktop === 'waiting';
  const card = cards[index], count = cards.length;
  const currentLine = exampleIndex === undefined ? resumeLine : exampleIndex + 1;
  const shownExample = currentLine ? currentLine - 1 : undefined;
  const {english, chinese, context} = card ? lyricLine(card, shownExample) : {english:'', chinese:'', context:''};
  const caption = [`${index + 1} / ${count}`, context, status].filter(Boolean).join('  ·  ');
  const compactFrame = {caption: `${index + 1} / ${count}  ·  ${status}`, english, chinese: options.translation ? chinese : ''};
  const frame: FloatingFrame = {
    index, line: currentLine, playing, caption, zh, action,
    ...options, passthrough,
  };

  useEffect(() => {
    player?.compact?.update(compactFrame);
  }, [player, compactFrame.caption, compactFrame.english, compactFrame.chinese]);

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
    if (!player && !connected) return;
    const keydown = (event: KeyboardEvent) => {
      const value = reviewShortcut(event);
      if (!value) return;
      event.preventDefault();
      latest.current(value);
    };
    window.addEventListener('keydown', keydown);
    player?.window?.addEventListener('keydown', keydown);
    return () => {
      window.removeEventListener('keydown', keydown);
      player?.window?.removeEventListener('keydown', keydown);
    };
  }, [player, connected]);
  useEffect(() => {
    if (!player?.compact || !navigator.mediaSession) return;
    const media = navigator.mediaSession;
    const installed: MediaSessionAction[] = [];
    function bind(action: MediaSessionAction, fn: () => void) {
      try { media.setActionHandler(action, fn); installed.push(action); } catch { /* Optional browser action */ }
    }
    bind('previoustrack', () => latest.current('previous'));
    bind('nexttrack', () => latest.current('next'));
    bind('play', () => { if (!playing) latest.current('toggle'); });
    bind('pause', () => { if (playing) latest.current('toggle'); });
    media.playbackState = playing ? 'playing' : 'paused';
    return () => {
      for (const action of installed) media.setActionHandler(action, null);
      media.playbackState = 'none';
    };
  }, [player, playing]);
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
    const previous = session.current;
    session.current = null;
    previous?.compact?.close();
    previous?.window?.close();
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
    if (!useCompact && !pip) { settings.current?.showPopover(); return; }
    const request: Session = {};
    session.current = request;
    const closed = () => {
      if (session.current === request) { session.current = null; setPlayer(null); }
    };
    try {
      if (useCompact) {
        request.compact = openCompactPlayer(compactFrame, closed);
        await request.compact.ready;
        if (session.current !== request) return;
      } else if (pip) {
        const child = await pip.requestWindow({width: 550, height: 225});
        if (session.current !== request) { child.close(); return; }
        request.window = child;
        child.document.title = t('悬浮窗', 'Floating window');
        child.document.documentElement.lang = zh ? 'zh-CN' : 'en';
        child.addEventListener('pagehide', closed, {once: true});
      }
      setPlayer(request);
      if (request.compact) settings.current?.showPopover();
      else settings.current?.hidePopover();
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
  const playbackControls = <>
    <button disabled={index === 0} onClick={() => command('previous')} title={t('上一张 (←)', 'Previous (←)')}>{t('上一张', 'Previous')}</button>
    <button onClick={onToggle} title={t('暂停或继续 (Enter)', 'Pause or resume (Enter)')}>{action}</button>
    <button disabled={index >= count - 1} onClick={() => command('next')} title={t('下一张 (→)', 'Next (→)')}>{t('下一张', 'Next')}</button>
  </>;
  const controls = <>
    <div className="lyrics-launch">
      <button className="secondary lyrics-trigger" onClick={synced ? toggleDesktop : player?.compact ? () => settings.current?.showPopover() : togglePiP}
        title={active || waiting ? undefined : t('打开置顶小窗，浏览器可以最小化', 'Open on top, even when the browser is minimized')}
        aria-pressed={active} disabled={!count && !waiting && !active}>
        <PictureInPicture2 size={17}/>{player?.compact ? t('悬浮窗控制', 'Window controls') : active ? t('关闭悬浮窗', 'Close window') : waiting ? t('取消连接', 'Cancel') : title}
      </button>
      <button className="secondary lyrics-settings" popoverTarget="review-lyrics" aria-label={settingsTitle} title={settingsTitle}>
        <ChevronDown size={16}/>
      </button>
    </div>
    <section ref={settings} id="review-lyrics" className="lyrics-panel" popover="auto" aria-label={settingsTitle}>
      <div className="lyrics-heading"><strong>{player?.compact ? t('悬浮窗控制', 'Window controls') : settingsTitle}</strong>
        <button aria-label={t('收起设置', 'Hide settings')} popoverTarget="review-lyrics" popoverTargetAction="hide"><X size={18}/></button>
      </div>
      {!active && !waiting && (windows || (canCompact && pip)) && <div className="lyrics-modes">
        {canCompact && <button aria-pressed={!standalone && useCompact} onClick={() => {setStandalone(false);setInteractive(false);}}>{t('精简模式', 'Compact')}</button>}
        {(pip || !canCompact) && <button aria-pressed={!standalone && !useCompact} onClick={() => {setStandalone(false);setInteractive(true);}}>{t('带按钮', 'Interactive')}</button>}
        {windows && <button aria-pressed={standalone} onClick={() => setStandalone(true)}>{t('Windows 透明窗', 'Windows app')}</button>}
      </div>}
      {!standalone && (useCompact || pip ? <>
        {player?.compact ? <>
          <p className="lyrics-current">{compactFrame.caption}</p>
          <div className="lyrics-playback">{playbackControls}</div>
          <p className="lyrics-keys">{t('悬停小窗查看播放控件。网页内 ← → 翻页，Enter 暂停或继续。', 'Hover over the window for playback controls. On this page, ← → change cards and Enter pauses or resumes.')}</p>
        </> : <p>{useCompact
          ? t('小窗自动朗读，网页里可暂停或翻页。可以最小化浏览器，请保留此标签页。', 'Cards are read aloud. Pause or navigate here. Minimize your browser and keep this tab open.')
          : t('小窗内可翻页和朗读。浏览器会显示来源网址，请保留此标签页。', 'Control playback inside the window. The browser displays the site address. Keep this tab open.')}</p>}
        {pipFailed && <p role="alert">{t('浏览器未能打开画中画，请检查此网站的画中画权限后重试。', 'Could not open picture-in-picture. Check site permissions and try again.')}</p>}
        <button className={player ? 'secondary lyrics-open' : 'dark-button lyrics-open'} onClick={togglePiP} disabled={!count && !player}><PictureInPicture2 size={17}/>
          {player ? t('关闭悬浮窗', 'Close window') : t('打开置顶悬浮窗', 'Open on top')}
        </button>
      </> : window.top !== window ? <>
        <p>{t('当前页面嵌在其他应用里。在浏览器标签页打开英语积累后，再点击「悬浮窗」。', 'Open the notebook in its own browser tab, then select Floating window.')}</p>
        <a href="/#english" target="_blank" rel="noopener noreferrer" className="dark-button lyrics-open">{t('在新标签页打开', 'Open in new tab')}</a>
      </> : <p role="status">{t('当前浏览器不支持网页画中画。请用电脑上的新版 Chrome 或 Edge 打开英语积累。', 'This browser does not support document picture-in-picture. Try a recent desktop version of Chrome or Edge.')}</p>)}
      {standalone && <>
      {exportable && <p>{t('下方仅为透明度预览。把卡片拖入 Windows 小窗，即可自动朗读英文。关闭网页也能继续。', 'Preview only. Drag cards into the Windows app for automatic offline narration, even with the browser closed.')}</p>}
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
          <Download size={17}/>{t('下载 Windows 朗读版 1.2', 'Download Windows app 1.2 with audio')}
        </a>
        <p>{t('免安装版尚未签名，浏览器可能显示安全提示。上次卡组和进度保存在本机，可在小窗的「•••」菜单中清除。', 'This unsigned app may trigger a security warning. Clear the last deck and local progress from its ••• menu.')}</p>
      </>}
      {standalone && showDesktop && <>
        <button className="dark-button lyrics-open" onClick={toggleDesktop} disabled={!count && !waiting}><MonitorUp size={17}/>
          {connected ? t('断开并关闭', 'Disconnect and close') : waiting ? t('取消连接', 'Cancel') : t('打开已配置的同步版', 'Open configured sync app')}
        </button>
        <p role="status">{connected ? passthrough
          ? t('鼠标会穿过小窗，取消勾选即可恢复操作。', 'Turn off click-through here to use the window controls.')
          : t('拖动卡片可移动悬浮窗。点击「独立模式」或关闭网页，改用 Windows 离线朗读。', 'Drag to move. Select Standalone in the window or close this page to use offline speech.')
          : waiting ? t('正在连接 Windows 悬浮窗…', 'Connecting to the Windows floating window…')
          : desktop === 'failed' ? t('未连接到同步版。请尝试浏览器画中画。', 'Could not connect to the sync app. Try browser picture-in-picture.')
          : t('仅用于已配置网页朗读同步的电脑。', 'For computers already set up to sync web audio.')}</p>
      </>}
      {exportable && !showDesktop && <button className="text-button lyrics-open" onClick={()=>setShowDesktop(true)}>
        {t('已配置网页朗读同步','Already set up to sync web audio')}
      </button>}
    </section>
    {player?.window && createPortal(<>
      <style>{playerCss}</style>
      <main>{lines}</main>
      <nav className="lyrics-playback">
        {playbackControls}
        <button aria-label={translation} aria-pressed={options.translation} onClick={() => command('translate')}>中文</button>
      </nav>
    </>, player.window.document.body)}
  </>;
  return {active, waiting, controls};
}
