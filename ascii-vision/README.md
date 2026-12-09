# ASCII VISION

Turns any uploaded portrait into a huge full-screen ASCII artwork. 100% in-browser: no server, no login, photos never leave your device.

## Run
    npm install
    npm run dev      # http://localhost:5173
    npm run build    # static site in dist/ (host anywhere)

`dev` and `build` first copy the MediaPipe model files from node_modules into `public/mediapipe/`, so everything is served from your own origin.

## How it works
1. AI person cut-out: Google MediaPipe Selfie Segmentation (local WebGL/WASM) finds the person, so only the person becomes ASCII.
2. The mask is cleaned (smoothing, largest shape, holes filled) and the image is cropped around the person.
3. Canvas pixels -> brightness -> contrast stretch + local sharpening -> characters from `@ % # * + = - : .` with extra letter/line spacing.
4. The portrait page scales the text to fill the screen while keeping the photo's aspect ratio.

If the AI model cannot load (e.g. no WebGL) it falls back to a colour-based cut-out, then to an oval.

## Portrait page controls (appear on mouse move / tap)
BACK (or Esc) - BG: AI CUT / OVAL CUT / KEPT - TIGHT slider - LIGHT = DENSE / DARK = DENSE
