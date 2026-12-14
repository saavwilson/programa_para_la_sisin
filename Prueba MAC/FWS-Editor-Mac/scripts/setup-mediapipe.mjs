import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const srcWasmDir = path.join(
  projectRoot,
  'node_modules',
  '@mediapipe',
  'tasks-vision',
  'wasm'
);
const destRoot = path.join(projectRoot, 'src', 'renderer', 'public', 'mediapipe');
const destWasmDir = path.join(destRoot, 'wasm');
const modelDestPath = path.join(destRoot, 'selfie_segmenter.tflite');
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

async function main() {
  if (!fs.existsSync(srcWasmDir)) {
    throw new Error(
      `No se encontró ${srcWasmDir}. Ejecuta primero "npm install".`
    );
  }

  fs.mkdirSync(destWasmDir, { recursive: true });
  for (const entry of fs.readdirSync(srcWasmDir, { withFileTypes: true })) {
    if (entry.isFile()) {
      fs.copyFileSync(
        path.join(srcWasmDir, entry.name),
        path.join(destWasmDir, entry.name)
      );
    }
  }
  console.log(`Copied MediaPipe WASM files into ${destWasmDir}`);

  if (
    fs.existsSync(modelDestPath) &&
    fs.statSync(modelDestPath).size > 50 * 1024
  ) {
    console.log('selfie_segmenter.tflite already present, skipping download.');
    return;
  }

  console.log('Downloading selfie_segmenter.tflite...');
  const response = await fetch(MODEL_URL, { redirect: 'follow' });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} al descargar selfie_segmenter.tflite`);
  }
  const arrayBuffer = await response.arrayBuffer();
  const buf = Buffer.from(arrayBuffer);
  if (buf.byteLength < 50 * 1024) {
    throw new Error(`Modelo incompleto (${buf.byteLength} bytes)`);
  }
  fs.writeFileSync(modelDestPath, buf);
  console.log(`Saved ${modelDestPath} (${buf.byteLength} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
