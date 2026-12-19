import { cp, mkdir, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const target = join(root, 'public', 'wasm');

if (!existsSync(source)) {
  console.warn('[mediapipe] wasm directory not found yet; run npm install first.');
  process.exit(0);
}

await mkdir(target, { recursive: true });
await cp(source, target, { recursive: true });

const files = await readdir(target);
let bytes = 0;
for (const file of files) {
  const info = await stat(join(target, file));
  if (info.isFile()) bytes += info.size;
}
console.log(`[mediapipe] ${files.length} arquivos WASM copiados (${(bytes / 1024 / 1024).toFixed(1)} MB).`);
