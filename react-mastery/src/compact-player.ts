// A video PiP window has browser playback chrome, with the interactive
// controls remaining in the notebook. The stream contains only drawn text.
export type CompactFrame = {caption: string; english: string; chinese: string};

export function supportsCompactPlayer() {
  return window.top === window && document.pictureInPictureEnabled &&
    typeof HTMLVideoElement.prototype.requestPictureInPicture === 'function' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

function draw(ctx: CanvasRenderingContext2D, frame: CompactFrame) {
  const {width, height} = ctx.canvas;
  const maxWidth = width - 92;
  const font = (size: number, bold = false) => {
    ctx.font = (bold ? '600 ' : '400 ') + size + 'px "Segoe UI", "Microsoft YaHei UI", sans-serif';
  };
  function wrap(text: string, size: number, english: boolean) {
    font(size, english);
    const lines: string[] = [];
    let buffer = '';
    for (const word of english ? text.trim().split(/\s+/) : Array.from(text.trim())) {
      const next = buffer + (english && buffer ? ' ' : '') + word;
      if (buffer && ctx.measureText(next).width > maxWidth) {
        lines.push(buffer);
        buffer = word;
      } else buffer = next;
    }
    if (buffer) lines.push(buffer);
    return lines;
  }
  let size = 90;
  const layout = () => {
    const english = wrap(frame.english, size, true);
    const chinese = wrap(frame.chinese, Math.round(size * .74), false);
    return {english, chinese, height: english.length * size * 1.22 + chinese.length * size + (chinese.length ? 22 : 0)};
  };
  let lines = layout();
  while (size > 22 && lines.height > height - 128) {
    size -= 4;
    lines = layout();
  }
  ctx.fillStyle = '#132720';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ccdbd2';
  font(37);
  ctx.fillText(frame.caption, width / 2, 52, maxWidth);
  let y = 84 + Math.max(0, height - 116 - lines.height) / 2;
  ctx.fillStyle = '#fff';
  font(size, true);
  for (const line of lines.english) {
    ctx.fillText(line, width / 2, y + size * .61, maxWidth);
    y += size * 1.22;
  }
  ctx.fillStyle = '#d7f8ae';
  font(Math.round(size * .74));
  y += 22;
  for (const line of lines.chinese) {
    ctx.fillText(line, width / 2, y + size * .5, maxWidth);
    y += size;
  }
}

export function openCompactPlayer(initial: CompactFrame, onClose: () => void) {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 540;
  const ctx = canvas.getContext('2d', {alpha: false});
  if (!ctx) throw new Error('Canvas unavailable');
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.hidden = true;
  const stream = canvas.captureStream();
  video.srcObject = stream;
  document.body.appendChild(video);
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    video.removeEventListener('leavepictureinpicture', leave);
    if (document.pictureInPictureElement === video) void document.exitPictureInPicture().catch(() => {});
    stream.getTracks().forEach(track => track.stop());
    video.srcObject = null;
    video.remove();
  }
  function leave() { close(); onClose(); }
  video.addEventListener('leavepictureinpicture', leave);
  async function start() {
    draw(ctx!, initial);
    await video.play();
    if (!closed) await video.requestPictureInPicture();
  }
  return {ready: start(), close, update: (frame: CompactFrame) => draw(ctx, frame)};
}
