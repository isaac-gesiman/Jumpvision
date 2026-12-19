import { mkdir, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const modelDir = join(root, 'public', 'models');
await mkdir(modelDir, { recursive: true });

const models = [
  {
    file: 'pose_landmarker_lite.task',
    url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
    minBytes: 4_000_000,
  },
  {
    file: 'hand_landmarker.task',
    url: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task',
    minBytes: 4_000_000,
  },
];

for (const model of models) {
  const destination = join(modelDir, model.file);
  if (existsSync(destination)) {
    const info = await stat(destination);
    if (info.size >= model.minBytes) {
      console.log(`[models] ${model.file} já existe (${(info.size / 1024 / 1024).toFixed(1)} MB).`);
      continue;
    }
  }

  console.log(`[models] baixando ${model.file}...`);
  const response = await fetch(model.url);
  if (!response.ok) {
    throw new Error(`Falha ao baixar ${model.url}: HTTP ${response.status}`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength < model.minBytes) {
    throw new Error(`Arquivo ${model.file} menor que o esperado (${bytes.byteLength} bytes).`);
  }
  await writeFile(destination, bytes);
  console.log(`[models] ${model.file} salvo (${(bytes.byteLength / 1024 / 1024).toFixed(1)} MB).`);
}

console.log('[models] Modelos locais prontos.');
