import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Captions, MonitorUp, PictureInPicture2, X} from 'lucide-react';
import type {EnglishCard} from '../shared/english.ts';
import {useLanguage} from './language.tsx';
import {lyricLine, lyricsKey, lyricsSettings, openDesktopLyrics} from './review-lyrics.ts';
import type {DesktopStatus, LyricsCommand, LyricsFrame} from './review-lyrics.ts';
import './review-lyrics.css';
import playerCss from './lyrics-player.css?inline';

type DocumentPiP = {requestWindow: (options: {width: number; height: number}) => Promise<Window>};
type Props = {
  card: EnglishCard; exampleIndex?: number; index: number; count: number;
  status: string; action: string; onToggle: () => void; onMove: (index: number) => void;
};

export default function ReviewLyrics({card, exampleIndex, index, count, status, action, onToggle, onMove}: Props) {
  const zh = useLanguage().language === 'zh';
  const t = (cn: string, en: string) => zh ? cn : en;
  const windows = /Windows/i.test(navigator.userAgent);
  const pip = (window as Window & {documentPictureInPicture?: DocumentPiP}).documentPictureInPicture;
  const [options, setOptions] = useState(lyricsSettings);
  const [passthrough, setPassthrough] = useState(false);
  const [desktop, setDesktop] = useState<DesktopStatus>('closed');
  const [player, setPlayer] = useState<Window | null>(null);
  const [pipFailed, setPipFailed] = useState(false);
  const connection = useRef<ReturnType<typeof openDesktopLyrics> | null>(null);
  const session = useRef<{window?: Window} | null>(null);
  const connected = desktop === 'connected', waiting = desktop === 'waiting';
  const {english, chinese, context} = lyricLine(card, exampleIndex);
  const caption = [`${index + 1} / ${count}`, context, status].filter(Boolean).join('  ·  ');
  const frame: LyricsFrame = {
    english, chinese: options.translation ? chinese : '', caption, zh, action,
    previous: index > 0, next: index < count - 1, transparency: options.transparency, passthrough,
  };

  function command(value: LyricsCommand) {
    if (value === 'previous' && frame.previous) onMove(index - 1);
    if (value === 'next' && frame.next) onMove(index + 1);
    if (value === 'toggle') onToggle();
    if (value === 'translate') setOptions(old => ({...old, translation: !old.translation}));
    if (typeof value === 'number') setOptions(old => ({...old, transparency: value}));
  }
  const latest = useRef(command);
  latest.current = command;
  useEffect(() => {
    try { localStorage.setItem(lyricsKey, JSON.stringify(options)); } catch { /* Private browsing */ }
  }, [options]);
  useEffect(() => {
    if (connected) connection.current?.send(frame);
  }, [connected, frame.english, frame.chinese, caption, zh, action, frame.previous, frame.next, options.transparency, passthrough]);

  function disconnect() {
    connection.current?.close();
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
    disconnect();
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
      child.document.title = t('过卡片', 'Card review');
      child.document.documentElement.lang = zh ? 'zh-CN' : 'en';
      child.addEventListener('pagehide', () => {
        if (session.current === request) { session.current = null; setPlayer(null); }
      }, {once: true});
      setPlayer(child);
    } catch { if (session.current === request) setPipFailed(true); }
  }

  const title = t('桌面歌词', 'Desktop lyrics');
  const translation = t('显示中文', 'Show Chinese');
  const lines = <>
    <small>{caption}</small>
    <strong lang="en">{english}</strong>
    {frame.chinese && <span lang="zh-CN">{frame.chinese}</span>}
  </>;
  return <>
    <button className="secondary lyrics-trigger" popoverTarget="review-lyrics" aria-pressed={connected || !!player}>
      <Captions size={19}/>{connected || player ? t('歌词已置顶', 'Lyrics on top') : title}
    </button>
    <section id="review-lyrics" className="lyrics-panel" popover="auto" aria-label={title}>
      <div className="lyrics-heading"><strong>{title}</strong>
        <button aria-label={t('收起设置', 'Hide settings')} popoverTarget="review-lyrics" popoverTargetAction="hide"><X size={18}/></button>
      </div>
      <div className="lyrics-sample">
        <div style={{backgroundColor: `rgba(19,39,32,${windows && !player ? 1 - options.transparency / 100 : 1})`}}>{lines}</div>
      </div>
      {windows && !player && <label className="lyrics-slider">{t('背景透明度', 'Transparency')}
        <input type="range" min="0" max="100" value={options.transparency} onChange={event => command(event.target.valueAsNumber)}/>
        <output>{options.transparency}%</output>
      </label>}
      <div className="lyrics-options">
        <label><input type="checkbox" checked={options.translation} onChange={() => command('translate')}/>{translation}</label>
        {connected && <label><input type="checkbox" checked={passthrough} onChange={event => setPassthrough(event.target.checked)}/>{t('鼠标穿透', 'Click through')}</label>}
      </div>
      {windows && !player && <>
        <button className="dark-button lyrics-open" onClick={toggleDesktop}><MonitorUp size={17}/>
          {connected ? t('关闭桌面歌词', 'Close desktop lyrics') : waiting ? t('取消连接', 'Cancel') : t('开启桌面歌词', 'Open desktop lyrics')}
        </button>
        <p role="status">{connected ? passthrough
          ? t('鼠标会穿过小窗，取消勾选即可恢复操作。', 'Turn off click-through here to use the window controls.')
          : t('拖动歌词可移动小窗，鼠标停留时显示工具栏。', 'Drag the lyrics to move them. Hover to show controls.')
          : waiting ? t('正在连接。请允许浏览器打开本机程序和访问本地网络。', 'Connecting… Allow the browser to launch the helper and access the local network.')
          : desktop === 'failed' ? t('未能连接。请在这台电脑上运行最新版 Start.bat，允许浏览器打开程序和访问本地网络后重试。', 'Connection failed. Run the latest Start.bat on this PC and allow the browser to open the helper and access the local network.')
          : t('首次使用前，在这台电脑上运行一次 Start.bat。想免手动翻页，可选「读完自动下一张」。', 'Run Start.bat once on this PC. Choose “Next after reading” to advance automatically.')}</p>
      </>}
      {pip && !connected && !waiting && <>
        <button className="secondary lyrics-open" onClick={togglePiP}><PictureInPicture2 size={17}/>
          {player ? t('关闭画中画', 'Close picture-in-picture') : t('浏览器画中画', 'Browser picture-in-picture')}
        </button>
        <p>{t('无需本机程序，画中画背景不透明。', 'No helper required. The picture-in-picture background is opaque.')}</p>
      </>}
      {!windows && !pip && <p>{t('当前浏览器不支持置顶小窗，请在电脑上使用新版 Chrome 或 Edge。', 'Try a desktop browser with picture-in-picture support, such as Chrome or Edge.')}</p>}
      {pipFailed && <p role="alert">{t('无法打开画中画，请在独立浏览器标签页中重试。', 'Could not open picture-in-picture. Retry in a top-level browser tab.')}</p>}
    </section>
    {player && createPortal(<>
      <style>{playerCss}</style>
      <main>{lines}</main>
      <nav>
        <button disabled={!frame.previous} onClick={() => command('previous')}>{t('上一张', 'Previous')}</button>
        <button onClick={onToggle}>{action}</button>
        <button disabled={!frame.next} onClick={() => command('next')}>{t('下一张', 'Next')}</button>
        <button aria-label={translation} aria-pressed={options.translation} onClick={() => command('translate')}>中文</button>
      </nav>
    </>, player.document.body)}
  </>;
}
