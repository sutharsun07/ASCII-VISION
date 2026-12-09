import React, { useState, useEffect, useRef, useCallback } from "react";
import { OK, SP, LH, PALETTE, charRatio, boxBlur, cleanup, toAscii } from "./ascii.js";
import { personProbability, maskFromProbability, colorSegment, ovalMask } from "./segmentML.js";

function useSize() {
  const [s, set] = useState([innerWidth, innerHeight]);
  useEffect(() => { let t; const f = () => { clearTimeout(t); t = setTimeout(() => set([innerWidth, innerHeight]), 200); };
    addEventListener("resize", f); return () => removeEventListener("resize", f); }, []);
  return s;
}
function useHash() {
  const [x, set] = useState(location.hash);
  useEffect(() => { const f = () => set(location.hash); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  return x;
}

function Home({ url, onFile, onView, err, clear }) {
  const inp = useRef(null); const [over, setOver] = useState(false);
  return (
    <main className="home">
      <div><h1>ASCII VISION</h1><p className="sub" style={{ marginTop: "1.2rem" }}>YOUR PHOTO. REIMAGINED.</p></div>
      <div className={"drop" + (over ? " over" : "")} role="button" tabIndex={0} aria-label="Upload a photograph"
        onClick={() => inp.current.click()}
        onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inp.current.click(); } }}
        onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); e.dataTransfer.files[0] && onFile(e.dataTransfer.files[0]); }}>
        {url ? <img src={url} alt="Uploaded photograph preview" />
             : <p><b>DROP YOUR PHOTO HERE</b>or click to browse · JPG, PNG, WEBP</p>}
      </div>
      <input ref={inp} type="file" hidden accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        onChange={e => { e.target.files[0] && onFile(e.target.files[0]); e.target.value = ""; }} />
      <p className="err" role="alert">{err}</p>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: ".6rem" }}>
        <button className="btn" disabled={!url} onClick={onView}>VIEW PORTRAIT →</button>
        {url && <button className="link" onClick={clear}>CHOOSE ANOTHER PHOTO</button>}
      </div>
      <p className="sub" style={{ fontSize: ".6rem", letterSpacing: ".25em" }}>PROCESSED IN YOUR BROWSER · NOTHING IS UPLOADED</p>
    </main>
  );
}


// Draws the ASCII art on canvas and lets the cursor repel the characters like a magnet; they spring back when it leaves.
function ArtCanvas({ art, fs, cw }) {
  const wrap = useRef(null), sRef = useRef(null), oRef = useRef(null);
  const cellW = (cw + SP) * fs, cellH = LH * fs, W = Math.ceil(art.cols * cellW), H = Math.ceil(art.rows * cellH);
  useEffect(() => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), S = sRef.current, O = oRef.current;
    for (const c of [S, O]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const sx = S.getContext("2d"), ox = O.getContext("2d");
    // glyph atlas
    const gw = Math.ceil(cellW * dpr) + 2, gh = Math.ceil(cellH * dpr) + 2, atlas = {};
    for (const ch of PALETTE) { if (ch === " ") continue;
      const g = document.createElement("canvas"); g.width = gw; g.height = gh; const gx = g.getContext("2d");
      gx.fillStyle = "#fff"; gx.font = `700 ${fs * dpr}px ui-monospace,'SFMono-Regular',Menlo,Consolas,'Courier New',monospace`;
      gx.textBaseline = "middle"; gx.fillText(ch, 1, gh / 2); atlas[ch] = g; }
    const lines = art.text.split("\n"), cols = art.cols, rows = art.rows, n = cols * rows;
    const chr = new Array(n).fill(null);
    for (let y = 0; y < rows; y++) { const L = lines[y] || ""; for (let x = 0; x < Math.min(cols, L.length); x++) if (L[x] !== " " && atlas[L[x]]) chr[y * cols + x] = L[x]; }
    const drawHome = i => { const x = i % cols, y = (i / cols) | 0; sx.drawImage(atlas[chr[i]], x * cellW * dpr - 1, y * cellH * dpr - 1); };
    const clearHome = i => { const x = i % cols, y = (i / cols) | 0; sx.clearRect(x * cellW * dpr - 1, y * cellH * dpr, cellW * dpr + 1, cellH * dpr); };
    for (let i = 0; i < n; i++) if (chr[i]) drawHome(i);
    const offx = new Float32Array(n), offy = new Float32Array(n), vx = new Float32Array(n), vy = new Float32Array(n);
    const rnd = new Float32Array(n).map(() => 0.6 + Math.random() * 0.9), on = new Uint8Array(n);
    let list = [], mx = -1e9, my = -1e9, raf = 0;
    const R = Math.max(60, Math.min(innerWidth, innerHeight) * 0.13);
    const step = () => {
      raf = 0;
      if (mx > -1e8) {
        const c0 = Math.max(0, Math.floor((mx - R) / cellW)), c1 = Math.min(cols - 1, Math.ceil((mx + R) / cellW));
        const r0 = Math.max(0, Math.floor((my - R) / cellH)), r1 = Math.min(rows - 1, Math.ceil((my + R) / cellH));
        for (let y = r0; y <= r1; y++) for (let x = c0; x <= c1; x++) {
          const i = y * cols + x; if (!chr[i]) continue;
          const dx = x * cellW + offx[i] - mx, dy = y * cellH + offy[i] - my, d = Math.hypot(dx, dy);
          if (d < R && d > 0.01) {
            if (!on[i]) { on[i] = 1; list.push(i); clearHome(i); }
            const f = Math.pow(1 - d / R, 1.5) * 7 * rnd[i];
            vx[i] += dx / d * f; vy[i] += dy / d * f;
          }
        }
      }
      ox.clearRect(0, 0, O.width, O.height);
      const keep = [];
      for (const i of list) {
        vx[i] += -offx[i] * 0.075; vy[i] += -offy[i] * 0.075; vx[i] *= 0.85; vy[i] *= 0.85;
        offx[i] += vx[i]; offy[i] += vy[i];
        if (Math.abs(offx[i]) + Math.abs(offy[i]) < 0.25 && Math.abs(vx[i]) + Math.abs(vy[i]) < 0.1) {
          offx[i] = offy[i] = vx[i] = vy[i] = 0; on[i] = 0; drawHome(i); continue; }
        keep.push(i);
        const x = i % cols, y = (i / cols) | 0;
        ox.drawImage(atlas[chr[i]], (x * cellW + offx[i]) * dpr - 1, (y * cellH + offy[i]) * dpr - 1);
      }
      list = keep;
      if (list.length || mx > -1e8) raf = requestAnimationFrame(step);
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(step); };
    const move = e => { const r = wrap.current.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; kick(); };
    const leave = () => { mx = my = -1e9; kick(); };
    const up = e => { if (e.pointerType !== "mouse") leave(); };
    addEventListener("pointermove", move); addEventListener("pointerdown", move); addEventListener("pointerup", up);
    addEventListener("pointercancel", leave); document.documentElement.addEventListener("pointerleave", leave); addEventListener("blur", leave);
    return () => { cancelAnimationFrame(raf); removeEventListener("pointermove", move); removeEventListener("pointerdown", move);
      removeEventListener("pointerup", up); removeEventListener("pointercancel", leave);
      document.documentElement.removeEventListener("pointerleave", leave); removeEventListener("blur", leave); };
  }, [art, fs, cw, W, H]);
  const cs = { position: "absolute", left: 0, top: 0, width: W + "px", height: H + "px" };
  return (
    <div ref={wrap} role="img" aria-label="ASCII portrait of the uploaded photograph" style={{ position: "relative", width: W + "px", height: H + "px", touchAction: "none" }}>
      <canvas ref={sRef} style={cs} /><canvas ref={oRef} style={cs} />
    </div>
  );
}

function Portrait({ img, cw, onBack }) {
  const [vw, vh] = useSize();
  const [lightDense, setLD] = useState(true);
  const [mode, setMode] = useState("auto");
  const [T, setT] = useState(42);
  const [prob, setProb] = useState(undefined); // undefined = loading, null = failed
  const [art, setArt] = useState(null);
  const [aiErr, setAiErr] = useState("");
  const [show, setShow] = useState(true);
  const has = useRef(false), tm = useRef(0);
  const cols = Math.max(250, Math.min(350, Math.round(vw / 4)));
  const poke = useCallback(() => { setShow(true); clearTimeout(tm.current); tm.current = setTimeout(() => setShow(false), 3500); }, []);
  useEffect(() => { poke(); return () => clearTimeout(tm.current); }, [poke]);

  useEffect(() => { // run the neural person-segmentation once per photo
    let dead = false; setProb(undefined); setArt(null); has.current = false;
    const min = new Promise(r => setTimeout(r, 900));
    personProbability(img).then(async p => { await min; !dead && setProb(p); })
      .catch(async e => { console.warn("ML segmentation unavailable, using colour fallback:", e); await min; !dead && (setAiErr(String(e && e.message || e)), setProb(null)); });
    return () => { dead = true; };
  }, [img]);

  useEffect(() => {
    if (prob === undefined) return;
    const t = setTimeout(() => {
      try {
        let seg = null;
        if (mode === "oval") seg = ovalMask(img);
        else if (mode === "auto") {
          seg = (prob && maskFromProbability(prob, T / 100, cleanup, boxBlur)) || colorSegment(img, 40) || ovalMask(img);
        }
        setArt(toAscii(img, cols, cw, { invert: lightDense, seg, mode })); has.current = true;
      } catch (e) { console.error(e); }
    }, has.current ? 60 : 0);
    return () => clearTimeout(t);
  }, [img, prob, cols, lightDense, mode, T, cw]);

  useEffect(() => { const f = e => { if (e.key === "Escape") onBack(); }; addEventListener("keydown", f); return () => removeEventListener("keydown", f); }, [onBack]);
  const fs = art ? 0.92 * Math.min(vw / (art.cols * (cw + SP)), vh / (art.rows * LH)) : 10;
  return (
    <div className="stage" onPointerMove={poke} onPointerDown={poke}>
      <div className={"bar" + (show || !art ? " show" : "")}>
        <button onClick={onBack}>← BACK</button>
        {art && <div className="ctl">
          <button onClick={() => setMode(m => m === "auto" ? "oval" : m === "oval" ? "off" : "auto")}>
            {mode === "auto" ? (prob ? "BG: AI CUT" : "BG: BASIC CUT (AI OFF)") : mode === "oval" ? "BG: OVAL CUT" : "BG: KEPT"}</button>
          {mode === "auto" && prob && <label>TIGHT<input type="range" min={25} max={75} value={T} onChange={e => setT(+e.target.value)} aria-label="Background removal tightness" /></label>}
          <button onClick={() => setLD(v => !v)}>{lightDense ? "LIGHT = DENSE" : "DARK = DENSE"}</button>
        </div>}
      </div>
      {art && !prob && aiErr && <div className="why">AI cutout unavailable - {aiErr}</div>}
      {art
        ? <ArtCanvas art={art} fs={fs} cw={cw} />
        : <div className="loader" role="status"><div className="chars">@#%*+=-:.</div><div className="scan" />GENERATING PORTRAIT</div>}
    </div>
  );
}

export default function App() {
  const hash = useHash();
  const [url, setUrl] = useState(null);
  const [img, setImg] = useState(null);
  const [err, setErr] = useState("");
  const cw = useRef(charRatio()).current || 0.6;
  const onFile = useCallback(f => {
    setErr("");
    if (!OK.includes(f.type) && !/\.(jpe?g|png|webp)$/i.test(f.name)) { setErr("Please choose a JPG, JPEG, PNG or WEBP image."); return; }
    const u = URL.createObjectURL(f), im = new Image();
    im.onload = () => { setUrl(old => { old && URL.revokeObjectURL(old); return u; }); setImg(im); };
    im.onerror = () => { URL.revokeObjectURL(u); setErr("That file could not be read as an image."); };
    im.src = u;
  }, []);
  const back = useCallback(() => { location.hash = "home"; }, []);
  useEffect(() => { if (hash === "#portrait" && !img) location.hash = "home"; }, [hash, img]);
  if (hash === "#portrait" && img) return <Portrait img={img} cw={cw} onBack={back} />;
  return <Home url={url} onFile={onFile} onView={() => { location.hash = "portrait"; }} err={err} clear={() => { setUrl(null); setImg(null); }} />;
}
