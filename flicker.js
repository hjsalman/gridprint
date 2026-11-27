// Gridprint: decode a user's video in the browser into per-frame row means and column means
// (plus frame timestamps) for engine/video.js. Nothing leaves the device.
//
//   import { videoToRows } from './flicker.js';
//   const v = await videoToRows(file, p => console.log(p.fraction));
//   const ext = videoENF({ rows: v.rows, cols: v.cols, times: v.times });   // engine/video.js
//
// Method 1 (preferred): play the video muted and use requestVideoFrameCallback, which hands us
// each presented frame together with its presentation timestamp (metadata.mediaTime).
// Supported in Chrome/Edge and in Safari / iOS Safari 15.4+ (https://caniuse.com/mdn-api_htmlvideoelement_requestvideoframecallback,
// https://web.dev/articles/requestvideoframecallback-rvfc). Frames the browser skips are simply
// missing; the engine copes with gaps because every frame keeps its own timestamp.
// Method 2 (fallback): seek frame by frame to n / fps. Slow, and the timestamps are only right
// for constant-frame-rate files whose fps is known (opts.fps, default 30).
//
// Limits (see docs/flicker.md): the browser hands us decoded, colour-managed 8-bit frames, after
// the phone's own compression; electronic image stabilisation shifts rows between frames;
// canvas downscaling may not average all source pixels; memory grows with length
// (~(rows+cols) x 4 bytes per frame, about 50 MB for 10 min at 30 fps with the defaults).

const luma = (d, i) => (d[i] * 54 + d[i + 1] * 183 + d[i + 2] * 19) >> 8; // Rec.709 weights on gamma-coded values

function once(el, ev, ms = 20000) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => { cleanup(); rej(new Error(`video: timed out waiting for ${ev}`)); }, ms);
    const ok = () => { cleanup(); res(); }, bad = () => { cleanup(); rej(new Error('video: this browser cannot decode the file (' + (el.error?.message || 'unsupported format') + ')')); };
    const cleanup = () => { clearTimeout(t); el.removeEventListener(ev, ok); el.removeEventListener('error', bad); };
    el.addEventListener(ev, ok); el.addEventListener('error', bad);
  });
}

export async function videoToRows(file, onProgress = () => {}, opts = {}) {
  const maxRows = opts.maxRows || 360, maxCols = opts.maxCols || 360, maxSeconds = opts.maxSeconds || 600;
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true; video.defaultMuted = true; video.playsInline = true;
  video.setAttribute('playsinline', ''); video.setAttribute('muted', ''); video.setAttribute('webkit-playsinline', '');
  video.preload = 'auto'; video.crossOrigin = 'anonymous';
  // iOS Safari is more reliable when the element is in the document (kept invisible).
  Object.assign(video.style, { position: 'fixed', left: '0', top: '0', width: '2px', height: '2px', opacity: '0', pointerEvents: 'none' });
  document.body.appendChild(video);
  try {
    video.src = url;
    await once(video, 'loadedmetadata');
    const vw = video.videoWidth, vh = video.videoHeight;                 // display orientation (rotation applied)
    if (!vw || !vh) throw new Error('video: no picture track found');
    const duration = Math.min(video.duration || maxSeconds, maxSeconds);
    const H = Math.min(vh, maxRows), W = Math.min(vw, maxCols);
    const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
    const g = canvas.getContext('2d', { willReadFrequently: true, alpha: false });
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    const rows = [], cols = [], times = [];
    const grab = (t) => {
      g.drawImage(video, 0, 0, W, H);
      const d = g.getImageData(0, 0, W, H).data, r = new Float32Array(H), c = new Float32Array(W);
      for (let y = 0, i = 0; y < H; y++) { let s = 0; for (let x = 0; x < W; x++, i += 4) { const v = luma(d, i); s += v; c[x] += v; } r[y] = s / W; }
      for (let x = 0; x < W; x++) c[x] /= H;
      rows.push(r); cols.push(c); times.push(t);
    };
    const signal = opts.signal;
    let method;
    if ('requestVideoFrameCallback' in HTMLVideoElement.prototype && opts.method !== 'seek') {
      method = 'rvfc';
      video.playbackRate = opts.rate || 1;
      await new Promise((resolve, reject) => {
        let last = -1, done = false;
        const finish = () => { if (!done) { done = true; video.pause(); resolve(); } };
        const onFrame = (now, md) => {
          if (done) return;
          if (signal?.aborted) { done = true; video.pause(); reject(new DOMException('aborted', 'AbortError')); return; }
          const t = md.mediaTime;
          if (t > last) { grab(t); last = t; onProgress({ fraction: Math.min(1, t / duration), frames: times.length, method }); }
          if (t >= duration) return finish();
          video.requestVideoFrameCallback(onFrame);
        };
        video.requestVideoFrameCallback(onFrame);
        video.addEventListener('ended', finish, { once: true });
        video.addEventListener('error', () => reject(new Error('video: decode error during playback')), { once: true });
        video.play().catch(reject);
      });
    } else {
      method = 'seek';
      const fps = opts.fps || 30, n = Math.floor(duration * fps);
      for (let i = 0; i < n; i++) {
        if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
        const t = i / fps;
        video.currentTime = t + 0.25 / fps;            // land inside frame i, away from the boundary
        await once(video, 'seeked');
        grab(t);
        if (i % 15 === 0) onProgress({ fraction: i / n, frames: i, method });
      }
    }
    onProgress({ fraction: 1, frames: times.length, method });
    if (times.length < 60) throw new Error('video: too few frames decoded (' + times.length + ')');
    const tt = Float64Array.from(times), dts = []; for (let i = 1; i < tt.length; i++) dts.push(tt[i] - tt[i - 1]);
    dts.sort((a, b) => a - b);
    const fps = 1 / dts[dts.length >> 1], expected = Math.round((tt[tt.length - 1] - tt[0]) * fps) + 1;
    return { rows, cols, times: tt, width: W, height: H, videoWidth: vw, videoHeight: vh, fps, method, duration: tt[tt.length - 1] - tt[0], missingFrames: Math.max(0, expected - tt.length) };
  } finally {
    video.removeAttribute('src'); video.load(); video.remove(); URL.revokeObjectURL(url);
  }
}
