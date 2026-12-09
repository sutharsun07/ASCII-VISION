// Copies the TensorFlow.js runtime into public/ so it is served from YOUR origin.
import { cpSync, mkdirSync, existsSync } from "node:fs";
const f = "node_modules/@tensorflow/tfjs/dist/tf.min.js";
if (!existsSync(f)) { console.error("Run `npm install` first."); process.exit(1); }
mkdirSync("public", { recursive: true });
cpSync(f, "public/tf.min.js");
console.log("tf.min.js copied to public/");
