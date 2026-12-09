// AI person segmentation: MediaPipe "Selfie Segmentation" (Apache-2.0), TF.js graph-model conversion
// by vladmandic/human (MIT). Runs fully in the browser on WebGL (CPU fallback). Model is bundled: no downloads, no uploads.
import modelJson from "./model/selfie.json";
import binUrl from "./model/selfie.bin?url";
import { segment as colorSegment, ovalMask } from "./ascii.js";

const TF_URL = import.meta.env.VITE_TF_URL || new URL("tf.min.js", document.baseURI).href;
const withTimeout = (p, ms, label) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(label + " timed out")), ms))]);

let tfLoading = null;
function loadTF() {
  if (window.tf) return Promise.resolve();
  if (!tfLoading) tfLoading = new Promise((res, rej) => {
    const s = document.createElement("script"); s.src = TF_URL; s.onload = res;
    s.onerror = () => rej(new Error("could not load TensorFlow.js runtime")); document.head.appendChild(s);
  });
  return tfLoading;
}
async function loadBin() {
  if (binUrl.startsWith("data:")) { // single-file build: decode without any network request
    const b = atob(binUrl.split(",")[1]), u = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer;
  }
  return (await fetch(binUrl)).arrayBuffer();
}

let model = null, ready = null;
function getModel() {
  if (!ready) ready = (async () => {
    await withTimeout(loadTF(), 20000, "loading TensorFlow.js");
    const tf = window.tf;
    try { await tf.setBackend("webgl"); } catch { await tf.setBackend("cpu"); }
    await tf.ready();
    const specs = modelJson.weightsManifest.flatMap(g => g.weights);
    const buf = await loadBin();
    model = await tf.loadGraphModel(tf.io.fromMemory({
      modelTopology: modelJson.modelTopology, weightSpecs: specs, weightData: buf,
      format: modelJson.format, generatedBy: modelJson.generatedBy, convertedBy: modelJson.convertedBy, signature: modelJson.signature }));
    return model;
  })();
  return ready;
}

// Run the network on one image region (canvas), averaged with its mirror image for stability.
async function infer(m, tf, src, sx, sy, sw, sh) {
  const N = 256, c = document.createElement("canvas"); c.width = N; c.height = N;
  c.getContext("2d").drawImage(src, sx, sy, sw, sh, 0, 0, N, N);
  const out = tf.tidy(() => {
    const x = tf.browser.fromPixels(c).toFloat().div(255).expandDims(0);
    const a = m.predict(x), b = m.predict(x.reverse(2)).reverse(2);
    return a.add(b).div(2);
  });
  const raw = await out.data(); out.dispose(); return raw;
}
const bil = (raw, N, fx, fy) => {
  fx = Math.max(0, Math.min(N - 1.001, fx)); fy = Math.max(0, Math.min(N - 1.001, fy));
  const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
  const a = raw[y0 * N + x0], b = raw[y0 * N + x0 + 1], d = raw[(y0 + 1) * N + x0], e = raw[(y0 + 1) * N + x0 + 1];
  return (a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + e * tx) * ty;
};

// Returns { w, h, p } where p[i] in 0..1 is the probability that pixel i belongs to the person.
// Stage 1 finds the person; stage 2 re-runs the network zoomed in on the person for sharper hair/edges.
export async function personProbability(img) {
  const m = await withTimeout(getModel(), 30000, "model load"), tf = window.tf, N = 256;
  const IW = img.naturalWidth, IH = img.naturalHeight;
  const r1 = await infer(m, tf, img, 0, 0, IW, IH);
  let minx = 1, maxx = 0, miny = 1, maxy = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (r1[y * N + x] > 0.5) {
    const u = x / N, v = y / N; if (u < minx) minx = u; if (u > maxx) maxx = u; if (v < miny) miny = v; if (v > maxy) maxy = v; }
  let r2 = null, cx0 = 0, cy0 = 0, cx1 = 1, cy1 = 1;
  if (maxx > minx && maxy > miny && (maxx - minx) * (maxy - miny) < 0.8) {
    const pw = (maxx - minx) * 0.12 + 0.02, ph = (maxy - miny) * 0.12 + 0.02;
    cx0 = Math.max(0, minx - pw); cx1 = Math.min(1, maxx + pw); cy0 = Math.max(0, miny - ph); cy1 = Math.min(1, maxy + ph);
    r2 = await infer(m, tf, img, cx0 * IW, cy0 * IH, (cx1 - cx0) * IW, (cy1 - cy0) * IH);
  }
  const mw = Math.min(480, IW), mh = Math.max(8, Math.round(mw * IH / IW)), p = new Float32Array(mw * mh);
  for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
    const u = (x + .5) / mw, v = (y + .5) / mh;
    p[y * mw + x] = (r2 && u >= cx0 && u <= cx1 && v >= cy0 && v <= cy1)
      ? bil(r2, N, (u - cx0) / (cx1 - cx0) * N - .5, (v - cy0) / (cy1 - cy0) * N - .5)
      : bil(r1, N, u * N - .5, v * N - .5);
  }
  return { w: mw, h: mh, p };
}

// Turn a probability map into a clean mask object understood by toAscii()
export function maskFromProbability(prob, thr, cleanup, boxBlur) {
  const { w, h, p } = prob, sm = boxBlur(p, w, h, 1), n = w * h, b = new Uint8Array(n);
  for (let i = 0; i < n; i++) b[i] = sm[i] > thr ? 1 : 0;
  const f = cleanup(b, w, h), f2 = new Float32Array(n); for (let i = 0; i < n; i++) f2[i] = f[i];
  const e = boxBlur(f2, w, h, 1), m = new Uint8Array(n);
  let minx = w, maxx = 0, miny = h, maxy = 0, c = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x;
    if (e[i] > 0.34) { m[i] = 1; c++; if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; } }
  if (c < n * 0.02) return null;
  return { w, h, m, box: [minx / w, miny / h, (maxx + 1) / w, (maxy + 1) / h] };
}
export { colorSegment, ovalMask };
