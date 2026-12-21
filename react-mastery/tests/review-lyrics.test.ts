import test from 'node:test';
import assert from 'node:assert/strict';
import type {EnglishCard} from '../shared/english.ts';
import {lyricLine, lyricsSettings, openDesktopLyrics} from '../src/review-lyrics.ts';
import type {LyricsFrame} from '../src/review-lyrics.ts';

test('lyrics use the chunk and the exact saved example index, with the matching translation', () => {
  const card = {
    term: 'walk', meaning: '走路', chunk: {english: 'walk me through', chinese: '带我了解'},
    examples: [{english: '', chinese: ''}, {english: 'Walk me through your approach.', chinese: '说说你的思路。'}],
  } as EnglishCard;
  assert.deepEqual(lyricLine(card), {english: 'walk me through', chinese: '带我了解', context: ''});
  assert.deepEqual(lyricLine(card, 1), {...card.examples[1], context: card.chunk!.english});
  assert.deepEqual(lyricLine(card, 0), lyricLine(card));
  assert.deepEqual(lyricLine(card, 3), lyricLine(card));
  assert.equal(lyricLine({...card, chunk: undefined}).english, card.term);
});

test('display preferences validate both slider limits and never restore click-through', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  let saved = '{';
  Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: {getItem: () => saved}});
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
  assert.deepEqual(lyricsSettings(), {transparency: 32, translation: true});
  for (const transparency of [0, 100, -1, 101, null, '25']) {
    saved = JSON.stringify({transparency, translation: false, passthrough: true});
    assert.deepEqual(lyricsSettings(), {transparency: transparency === 0 || transparency === 100 ? transparency : 32, translation: false});
  }
});

for (const mode of ['success', 'wrong proof', 'cancel', 'timeout']) {
  test('desktop lyrics session: ' + mode, t => {
    t.mock.timers.enable({apis: ['setTimeout']});
    let uri = '';
    const messages: string[] = [], events: (string | number)[] = [];
    const sockets: Socket[] = [];
    class Socket {
      static OPEN = 1;
      readyState = 1;
      url: string;
      constructor(url: string) { this.url = url; sockets.push(this); }
      onmessage = (_event: {data: string}) => {};
      onclose = () => {};
      send(data: string) { messages.push(data); }
      close() { this.readyState = 3; this.onclose(); }
    }
    const original = globalThis.WebSocket;
    Object.assign(globalThis, {
      WebSocket: Socket,
      document: {createElement() { return {href: '', click() { uri = this.href; }}; }},
    });
    t.after(() => {
      globalThis.WebSocket = original;
      Reflect.deleteProperty(globalThis, 'document');
    });
    const handle = openDesktopLyrics(state => events.push(state), command => events.push(command));
    assert.match(uri, /^clarity-lyrics:\/\/open\/[0-9a-f]{32}$/);
    const ticket = uri.slice(-32);
    const frame: LyricsFrame = {english: 'private', chinese: '', caption: '1 / 1', action: 'Play',
      previous: false, next: false, zh: false, transparency: 10, passthrough: false};
    t.mock.timers.tick(1100);
    assert.equal(sockets[0].url, 'ws://127.0.0.1:43179/clarity-review/' + ticket.slice(0, 16) + '/');
    sockets[0].close();
    if (mode === 'cancel') handle.close();
    t.mock.timers.tick(800);
    if (mode === 'cancel') { assert.equal(sockets.length, 1); return; }
    const peer = sockets[1];
    handle.send(frame);
    assert.equal(messages.length, 0);
    if (mode === 'timeout') t.mock.timers.tick(25000);
    peer.onmessage({data: mode === 'wrong proof' ? 'bad' : ticket.slice(16)});
    handle.send(frame);
    for (const data of ['next', 'transparency:0', 'transparency:100', 'transparency:101', 'transparency:-1', 'other']) {
      peer.onmessage({data});
    }
    if (mode === 'success') {
      assert.deepEqual(events, ['connected', 'next', 0, 100]);
      assert.deepEqual(messages, [JSON.stringify(frame)]);
      peer.close();
      assert.equal(events.at(-1), 'closed');
    } else {
      assert.deepEqual(events, ['failed']);
      assert.equal(messages.length, 0);
    }
    handle.close();
    assert.equal(peer.readyState, 3);
  });
}
