import type {EnglishCard} from '../shared/english.ts';
import {englishMeaning, englishTitle} from '../shared/english.ts';

export const lyricsKey = 'clarity.reviewLyrics';

export function lyricsSettings() {
  const defaults = {transparency: 32, translation: true};
  try {
    const saved = JSON.parse(localStorage.getItem(lyricsKey) ?? '{}');
    return {
      transparency: Number.isInteger(saved.transparency) && saved.transparency >= 0 && saved.transparency <= 100
        ? saved.transparency as number : defaults.transparency,
      translation: saved.translation !== false,
    };
  } catch { return defaults; }
}

export function lyricLine(card: EnglishCard, exampleIndex?: number) {
  const example = exampleIndex === undefined ? undefined : card.examples?.[exampleIndex];
  if (example?.english.trim()) {
    return {english: example.english, chinese: example.chinese, context: englishTitle(card)};
  }
  return {english: englishTitle(card), chinese: englishMeaning(card), context: ''};
}

export type LyricsFrame = {
  english: string; chinese: string; caption: string; action: string;
  previous: boolean; next: boolean; zh: boolean; transparency: number; passthrough: boolean;
};
export type LyricsCommand = 'previous' | 'next' | 'toggle' | 'translate' | number;
export type DesktopStatus = 'waiting' | 'connected' | 'closed' | 'failed';

// The URI goes to Windows. Only the first half goes into the loopback URL.
// Wait for the second half from the launched helper before sharing any text.
export function openDesktopLyrics(
  onStatus: (status: DesktopStatus) => void,
  onCommand: (command: LyricsCommand) => void,
) {
  const ticket = crypto.randomUUID().replaceAll('-', '');
  const link = document.createElement('a');
  link.href = 'clarity-lyrics://open/' + ticket;
  link.click();
  let socket: WebSocket | undefined;
  let retry: ReturnType<typeof setTimeout>;
  let connected = false, disposed = false;
  const timeout = setTimeout(() => finish('failed'), 25000);

  function finish(status?: DesktopStatus) {
    if (disposed) return;
    disposed = true;
    clearTimeout(timeout);
    clearTimeout(retry);
    socket?.close();
    if (status) onStatus(status);
  }

  function connect() {
    if (disposed) return;
    try {
      socket = new WebSocket('ws://127.0.0.1:43179/clarity-review/' + ticket.slice(0, 16) + '/');
    } catch { finish('failed'); return; }
    socket.onclose = () => {
      if (disposed) return;
      if (connected) finish('closed');
      else retry = setTimeout(connect, 800);
    };
    socket.onmessage = ({data}) => {
      if (disposed || typeof data !== 'string') return;
      if (!connected) {
        if (data !== ticket.slice(16)) { finish('failed'); return; }
        connected = true;
        clearTimeout(timeout);
        onStatus('connected');
      } else if (data === 'previous' || data === 'next' || data === 'toggle' || data === 'translate') {
        onCommand(data);
      } else if (/^transparency:(?:[0-9]{1,2}|100)$/.test(data)) {
        onCommand(Number(data.slice('transparency:'.length)));
      }
    };
  }

  retry = setTimeout(connect, 1100);
  return {
    send(frame: LyricsFrame) {
      if (connected && !disposed && socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(frame));
    },
    close() { finish(); },
  };
}
