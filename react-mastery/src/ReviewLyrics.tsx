import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {PanelsTopLeft, MonitorUp, PictureInPicture2, X, Download, Copy, FileDown, GripVertical} from 'lucide-react';
import type {EnglishCard} from '../shared/english.ts';
import {useLanguage} from './language.tsx';
import {lyricLine, lyricsKey, lyricsSettings, openDesktopLyrics, minTransparency, maxTransparency, clampTransparency, portableDeck} from './review-lyrics.ts';
import type {DesktopStatus, LyricsCommand, FloatingFrame} from './review-lyrics.ts';
import './review-lyrics.css';
import playerCss from './lyrics-player.css?inline';

type DocumentPiP = {requestWindow: (options: {width: number; height: number}) => Promise<Window>};
type Props = {
  cards: EnglishCard[]; exampleIndex?: number; index: number; playing: boolean; preferBrowser: boolean;
  automatic: boolean; onAutomatic: (value: boolean) => void;
  status: string; action: string; onToggle: () => void; onMove: (index: number) => void;
};

export default function useFloatingWindow({cards, exampleIndex, index, playing, preferBrowser, automatic, onAutomatic, status, action, onToggle, onMove}: Props) {
  const zh = useLanguage().language === 'zh';
  const t = (cn: string, en: string) => zh ? cn : en;
  const windows = /Windows/i.test(navigator.userAgent);
  const [standalone, setStandalone] = useState(windows);
  const [copyStatus, setCopyStatus] = useState<'copied' | 'failed'>();
  const [showDesktop, setShowDesktop] = useState(windows && !preferBrowser);
  const pip = (window as Window & {documentPictureInPicture?: DocumentPiP}).documentPictureInPicture;
  const [options, setOptions] = useState(lyricsSettings);
  const [passthrough, setPassthrough] = useState(false);
  const [desktop, setDesktop] = useState<DesktopStatus>('closed');
  const [player, setPlayer] = useState<Window | null>(null);
  const [pipFailed, setPipFailed] = useState(false);
  const connection = useRef<ReturnType<typeof openDesktopLyrics> | null>(null);
  const session = useRef<{window?: Window} | null>(null);
  const connected = desktop === 'connected', waiting = desktop === 'waiting';
  const card = cards[index], count = cards.length;
  const {english, chinese, context} = card ? lyricLine(card, exampleIndex) : {english:'', chinese:'', context:''};
  const caption = [`${index + 1} / ${count}`, context, status].filter(Boolean).join('  ·  ');
  const frame: FloatingFrame = {
    index, line: exampleIndex === undefined ? 0 : exampleIndex + 1, playing, caption, zh, action,
    ...options, passthrough,
  };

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
    disconnect();
    setDesktop('closed');
    setPipFailed(false);
    if (!pip || player) { setPlayer(null); return; }
    const request: {window?: Window} = {};
    session.current = request;
    try {
      const child = await pip.requestWindow({width: 550, height: 215});
      if (session.current !== request) { child.close(); return; }
      request.window = child;
      child.document.title = t('悬浮窗', 'Floating window');
      child.document.documentElement.lang = zh ? 'zh-CN' : 'en';
      child.addEventListener('pagehide', () => {
        if (session.current === request) { session.current = null; setPlayer(null); }
      }, {once: true});
      setPlayer(child);
    } catch { if (session.current === request) setPipFailed(true); }
  }

  const title = t('悬浮窗', 'Floating window');
  const translation = t('显示中文', 'Show Chinese');
  const lines = <>
    <small>{standalone ? `${index + 1} / ${count}${context ? '  ·  ' + context : ''}` : caption}</small>
    <strong lang="en">{english}</strong>
    {options.translation && chinese && <span lang="zh-CN">{chinese}</span>}
  </>;
  const active = connected || !!player;
  const adjustable = standalone || (showDesktop && !player);
  const controls = <>
    <button className="secondary lyrics-trigger" popoverTarget="review-lyrics" aria-pressed={active} disabled={!count && !waiting}>
      <PanelsTopLeft size={17}/>{active ? t('悬浮窗已开启', 'Window open') : title}
    </button>
    <section id="review-lyrics" className="lyrics-panel" popover="auto" aria-label={title}>
      <div className="lyrics-heading"><strong>{title}</strong>
        <button aria-label={t('收起设置', 'Hide settings')} popoverTarget="review-lyrics" popoverTargetAction="hide"><X size={18}/></button>
      </div>
      {windows && !active && !waiting && <div className="lyrics-modes">
        <button aria-pressed={standalone} onClick={() => setStandalone(true)}>{t('独立悬浮窗', 'Standalone')}</button>
        <button aria-pressed={!standalone} onClick={() => setStandalone(false)}>{t('跟随网页朗读', 'Follow web audio')}</button>
      </div>}
      {standalone && <>
        <a className="dark-button lyrics-open" href={import.meta.env.VITE_FLOATING_APP_URL} download="Clarity-Float.exe">
          <Download size={17}/>{t('下载 Windows 悬浮窗', 'Download for Windows')}
        </a>
        <p>{t('首次下载后双击打开，无需安装。把下方卡片拖进小窗，关掉网页也能置顶轮播。', 'Open the download once, then drag the preview into the window. Cards keep cycling on top after you close the browser.')}</p>
      </>}
      <div className="lyrics-sample" draggable={standalone && count > 0} onDragStart={event => {
        if (!standalone) return;
        event.dataTransfer.effectAllowed = 'copy';
        event.dataTransfer.setData('text/plain', portableDeck(cards, frame));
      }}>
        <div style={{opacity: adjustable ? 1 - options.transparency / 100 : 1}}>{lines}</div>
        {standalone && <b><GripVertical size={16}/>{t(`拖入悬浮窗 · ${count} 张卡片`, `Drag to the window · ${count} cards`)}</b>}
      </div>
      {adjustable && <label className="lyrics-slider">{t('整体透明度', 'Window transparency')}
        <input type="range" min={minTransparency} max={maxTransparency} value={options.transparency} onChange={event => command(event.target.valueAsNumber)}/>
        <output>{options.transparency}%</output>
      </label>}
      <div className="lyrics-options">
        <label><input type="checkbox" checked={options.translation} onChange={() => command('translate')}/>{translation}</label>
        {!standalone && <label><input type="checkbox" checked={automatic} onChange={event => onAutomatic(event.target.checked)}/>{t('读完自动下一张', 'Next after reading')}</label>}
        {connected && <label><input type="checkbox" checked={passthrough} onChange={event => setPassthrough(event.target.checked)}/>{t('鼠标穿透', 'Click through')}</label>}
      </div>
      {standalone ? <>
        <p>{t('载入时应用以上设置，每 5 秒静音切换一句。鼠标悬停在小窗上可暂停、翻页或调节透明度。', 'Settings apply when you load cards. Each line stays for 5 seconds without audio. Hover to pause, turn pages or adjust transparency.')}</p>
        <div className="lyrics-export">
          <button className="secondary" disabled={!count} onClick={copyCards}><Copy size={16}/>{t('复制卡片', 'Copy cards')}</button>
          <button className="secondary" disabled={!count} onClick={saveCards}><FileDown size={16}/>{t('保存卡片文件', 'Save card file')}</button>
        </div>
        {copyStatus && <p role="status">{copyStatus === 'copied'
          ? t('已复制。在小窗中按 Ctrl + V 即可载入。', 'Copied. Press Ctrl + V in the floating window.')
          : t('无法复制，请直接拖入卡片或保存文件后在小窗中打开。', 'Could not copy. Drag the cards or open a saved file in the window.')}</p>}
      </> : <>
      {showDesktop && !player && <>
        <button className="dark-button lyrics-open" onClick={toggleDesktop} disabled={!count && !waiting}><MonitorUp size={17}/>
          {connected ? t('关闭悬浮窗', 'Close floating window') : waiting ? t('取消连接', 'Cancel') : t('开启悬浮窗', 'Open floating window')}
        </button>
        <p role="status">{connected ? passthrough
          ? t('鼠标会穿过小窗，取消勾选即可恢复操作。', 'Turn off click-through here to use the window controls.')
          : t('拖动卡片可移动悬浮窗。点击小窗里的「独立模式」或关闭网页，即可改用静音轮播。', 'Drag to move. Select Standalone in the window or close this page to switch to silent playback.')
          : waiting ? t('正在连接 Windows 悬浮窗…', 'Connecting to the Windows floating window…')
          : desktop === 'failed' ? (pip ? t('未连接到 Windows 悬浮窗，可以直接使用下方的画中画。', 'Could not connect. You can use picture-in-picture below.') : t('无法连接悬浮窗，仍可在网页里过卡片。', 'Could not connect. You can still review cards here.'))
          : t(`将这 ${count} 张卡片载入已配置的 Windows 悬浮窗，关闭网页后仍可翻页。`, `Load these ${count} cards into a configured Windows floating window. You can keep reviewing after closing the page.`)}</p>
      </>}
      {pip && !connected && !waiting && <>
        <button className={showDesktop?'secondary lyrics-open':'dark-button lyrics-open'} onClick={togglePiP}><PictureInPicture2 size={17}/>
          {player ? t('关闭画中画', 'Close picture-in-picture') : t('浏览器画中画', 'Browser picture-in-picture')}
        </button>
        <p>{t('画中画需保留网页，无法调节窗口透明度。', 'Picture-in-picture requires this page to stay open and has fixed opacity.')}</p>
      </>}
      {!showDesktop && !pip && <p>{t('当前浏览器不支持画中画，仍可在网页里过卡片。', 'Picture-in-picture is unavailable in this browser. You can still review cards here.')}</p>}
      {windows && !showDesktop && !player && <button className="text-button lyrics-open" onClick={()=>setShowDesktop(true)}>
        {t('使用已配置的 Windows 悬浮窗','Use a configured Windows floating window')}
      </button>}
      {pipFailed && <p role="alert">{t('无法打开画中画，请在独立浏览器标签页中重试。', 'Could not open picture-in-picture. Retry in a top-level browser tab.')}</p>}
      </>}
    </section>
    {player && createPortal(<>
      <style>{playerCss}</style>
      <main>{lines}</main>
      <nav>
        <button disabled={index === 0} onClick={() => command('previous')}>{t('上一张', 'Previous')}</button>
        <button onClick={onToggle}>{action}</button>
        <button disabled={index >= count - 1} onClick={() => command('next')}>{t('下一张', 'Next')}</button>
        <button aria-label={translation} aria-pressed={options.translation} onClick={() => command('translate')}>中文</button>
      </nav>
    </>, player.document.body)}
  </>;
  return {active, waiting, controls};
}
