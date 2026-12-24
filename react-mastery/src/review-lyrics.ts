import type {EnglishCard} from '../shared/english.ts';
import {englishMeaning, englishTitle} from '../shared/english.ts';

export const lyricsKey = 'clarity.reviewLyrics';
export const minTransparency = 10, maxTransparency = 75;
export function clampTransparency(value: number) {
  return Math.min(maxTransparency, Math.max(minTransparency, value));
}

export function lyricsSettings() {
  const defaults = {transparency: 32, translation: true};
  try {
    const saved = JSON.parse(localStorage.getItem(lyricsKey) ?? '{}');
    return {
      transparency: Number.isInteger(saved.transparency) && saved.transparency >= 0 && saved.transparency <= 100
        ? clampTransparency(saved.transparency) : defaults.transparency,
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

// Only the content needed for offline display goes to the local window.
// Retain empty example slots so the audio player's original indexes still match.
export function floatingCard(card: EnglishCard) {
  return [
    {english: englishTitle(card), chinese: englishMeaning(card)},
    ...(card.examples ?? []).map(({english, chinese}) => ({english, chinese})),
  ];
}

export type FloatingFrame = {
  index: number; line: number; caption: string; action: string; playing: boolean;
  translation: boolean; zh: boolean; transparency: number; passthrough: boolean;
};

// A portable deck is a snapshot, independent of the browser's audio queue.
// Never serialize a card or frame wholesale (notes, identifiers, click-through).
export function portableDeck(cards: EnglishCard[], frame: FloatingFrame) {
  const {index, line, translation, zh, transparency} = frame;
  return JSON.stringify({
    format: 'clarity-floating-cards-v1', cards: cards.map(floatingCard),
    index, line, translation, zh, transparency: clampTransparency(transparency),
  });
}

export type LyricsCommand = 'previous' | 'next' | 'toggle' | 'translate' | 'detach' | number;
export function reviewShortcut(event: KeyboardEvent): LyricsCommand | undefined {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
  const target = event.target as HTMLElement | null;
  if (target?.isContentEditable || target?.closest?.('input,textarea,select,a,[role="textbox"],[role="slider"]')) return;
  if (event.key === 'ArrowLeft') return 'previous';
  if (event.key === 'ArrowRight') return 'next';
  if (event.key === 'Enter' && !event.repeat) {
    if (target?.closest?.('button') && !target.closest('.lyrics-trigger,.lyrics-playback')) return;
    return 'toggle';
  }
}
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
  let connected = false, disposed = false, loaded = false;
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
        if (data !== 'float2:' + ticket.slice(16)) { finish('failed'); return; }
        connected = true;
        clearTimeout(timeout);
        onStatus('connected');
      } else if (data === 'previous' || data === 'next' || data === 'toggle' || data === 'translate' || data === 'detach') {
        onCommand(data);
      } else if (/^transparency:(?:[0-9]{1,2}|100)$/.test(data)) {
        onCommand(clampTransparency(Number(data.slice('transparency:'.length))));
      }
    };
  }

  retry = setTimeout(connect, 1100);
  return {
    send(frame: FloatingFrame, cards: EnglishCard[]) {
      if (!connected || disposed || socket?.readyState !== WebSocket.OPEN || !cards.length) return;
      if (!loaded) {
        for (let i = 0; i < cards.length; i += 24) {
          socket.send(JSON.stringify({cards: cards.slice(i, i + 24).map(floatingCard)}));
        }
        loaded = true;
      }
      socket.send(JSON.stringify({...frame, transparency: clampTransparency(frame.transparency)}));
    },
    close(dismiss = false) {
      if (dismiss && connected && socket?.readyState === WebSocket.OPEN) socket.send('dismiss');
      finish();
    },
  };
}
