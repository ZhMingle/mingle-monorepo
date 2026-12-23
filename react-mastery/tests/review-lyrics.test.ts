import test from 'node:test';
import assert from 'node:assert/strict';
import type {EnglishCard} from '../shared/english.ts';
import {floatingCard, lyricLine, lyricsSettings, nextFloatingLine, openDesktopLyrics, portableDeck} from '../src/review-lyrics.ts';
import type {FloatingFrame} from '../src/review-lyrics.ts';

test('the floating window receives only display text and retains original example indexes', () => {
  const card = {
    term: 'walk', meaning: '走路', chunk: {english: 'walk me through', chinese: '带我了解'},
    examples: [{english: '', chinese: ''}, {english: 'Walk me through your approach.', chinese: '说说你的思路。'}],
  } as EnglishCard;
  assert.deepEqual(lyricLine(card), {english: 'walk me through', chinese: '带我了解', context: ''});
  assert.deepEqual(lyricLine(card, 1), {...card.examples[1], context: card.chunk!.english});
  assert.deepEqual(lyricLine(card, 0), lyricLine(card));
  assert.deepEqual(lyricLine(card, 3), lyricLine(card));
  assert.equal(lyricLine({...card, chunk: undefined}).english, card.term);
  assert.deepEqual(floatingCard({...card, id:'private', context:'source note'}), [card.chunk, ...card.examples]);
});

test('browser PiP cycles through valid examples and wraps within the selected cards', () => {
  const cards = [
    {term:'One', examples:[{english:'  '}, {english:'First sentence'}, {english:'Second sentence'}]},
    {term:'Two', examples:[]},
  ] as EnglishCard[];
  assert.deepEqual(nextFloatingLine(cards, 0, 0), {index:0, line:2});
  assert.deepEqual(nextFloatingLine(cards, 0, 2), {index:0, line:3});
  assert.deepEqual(nextFloatingLine(cards, 0, 3), {index:1, line:0});
  assert.deepEqual(nextFloatingLine(cards, 1, 0), {index:0, line:0});
  assert.deepEqual(nextFloatingLine([cards[1]], 0, 0), {index:0, line:0});
});

test('portable cards can leave the page without playback state, private fields or a local connection', () => {
  const card = {id:'private', term:'start', meaning:'开始', sourceNote:'private',
    examples:[{english:'Starting now.',chinese:'现在开始。', recording:'private'}]} as unknown as EnglishCard;
  const frame: FloatingFrame = {index:1, line:1, caption:'private', action:'Pause', playing:true,
    translation:false, zh:true, transparency:100, passthrough:true};
  const text = portableDeck([{...card,term:'first'}, card], frame);
  assert.deepEqual(JSON.parse(text), {
    format:'clarity-floating-cards-v1', index:1, line:1, translation:false, zh:true, transparency:75,
    cards:['first','start'].map(english=>[{english,chinese:'开始'}, {english:'Starting now.',chinese:'现在开始。'}]),
  });
  assert.equal(JSON.parse(portableDeck([card], {...frame, index:0, transparency:0})).transparency, 10);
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
  for (const [transparency, expected] of [[0,10],[10,10],[55,55],[75,75],[100,75],[-1,32],[101,32],[null,32],['25',32]]) {
    saved = JSON.stringify({transparency, translation: false, passthrough: true});
    assert.deepEqual(lyricsSettings(), {transparency: expected, translation: false});
  }
});

for (const mode of ['success', 'dismiss', 'detach', 'wrong proof', 'cancel', 'timeout']) {
  test('floating window session: ' + mode, t => {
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
    const cards = Array.from({length:25}, (_, i) => ({term:'card '+i, meaning:'meaning', context:'private'} as EnglishCard));
    const frame: FloatingFrame = {index: 0, line: 0, caption: '1 / 25', action: 'Play', playing:false,
      translation:true, zh: false, transparency: 100, passthrough: false};
    t.mock.timers.tick(1100);
    assert.equal(sockets[0].url, 'ws://127.0.0.1:43179/clarity-review/' + ticket.slice(0, 16) + '/');
    sockets[0].close();
    if (mode === 'cancel') handle.close();
    t.mock.timers.tick(800);
    if (mode === 'cancel') { assert.equal(sockets.length, 1); return; }
    const peer = sockets[1];
    handle.send(frame, cards);
    assert.equal(messages.length, 0);
    if (mode === 'timeout') t.mock.timers.tick(25000);
    peer.onmessage({data: mode === 'wrong proof' ? 'bad' : 'float2:' + ticket.slice(16)});
    handle.send(frame, cards);
    if (mode === 'detach' || mode === 'dismiss') {
      handle.close(mode === 'dismiss');
      assert.equal(messages.at(-1) === 'dismiss', mode === 'dismiss');
      assert.equal(peer.readyState, 3);
      return;
    }
    for (const data of ['next', 'transparency:0', 'transparency:100', 'transparency:101', 'transparency:-1', 'other', 'detach']) {
      peer.onmessage({data});
    }
    if (mode === 'success') {
      assert.deepEqual(events, ['connected', 'next', 10, 75, 'detach']);
      handle.send({...frame,index:1}, cards);
      assert.equal(messages.length, 4);
      assert.deepEqual(JSON.parse(messages[0]).cards, cards.slice(0,24).map(floatingCard));
      assert.deepEqual(JSON.parse(messages[1]).cards, [floatingCard(cards[24])]);
      assert.deepEqual(JSON.parse(messages[2]), {...frame, transparency:75});
      assert.ok(!messages.join('').includes('private'));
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
