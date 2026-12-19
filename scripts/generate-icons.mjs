/**
 * Gera os ícones PNG do JumpVision (PWA + Android) sem dependências externas.
 *
 * Uso: node scripts/generate-icons.mjs
 * Saída:
 *   public/icons/icon-192.png
 *   public/icons/icon-512.png
 *   public/icons/icon-maskable-512.png
 *   public/icons/icon-foreground-432.png
 *   public/icons/icon-background-432.png
 *   public/icons/splash-2732.png
 *   android/app/src/main/res/mipmap-* e drawable/splash.png (se android/ existir)
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const COLORS = {
  bg: [0x07, 0x0b, 0x11],
  lime: [0xc6, 0xff, 0x3d],
  cyan: [0x57, 0xd8, 0xff],
};

// ---------------------------------------------------------------------------
// Codificador PNG mínimo (RGBA, 8 bits, sem filtro)
// ---------------------------------------------------------------------------
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData), 0);
  return Buffer.concat([length, typeAndData, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // profundidade de bits
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Geometria (mesmas formas do favicon.svg, viewBox 64x64)
// ---------------------------------------------------------------------------
function cubicPoints(p0, p1, p2, p3, steps = 22) {
  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const u = 1 - t;
    points.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return points;
}

function polyline(points, halfWidth, color) {
  const segments = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    segments.push([points[i], points[i + 1]]);
  }
  return { kind: 'stroke', segments, joints: points, halfWidth, color };
}

const curve = [
  ...cubicPoints([14, 39], [22, 38], [28, 33], [32, 24]),
  ...cubicPoints([32, 24], [35, 17], [40, 13], [50, 12]).slice(1),
];

const SHAPES = [
  polyline(curve, 2.5, COLORS.lime),
  polyline(
    [
      [38, 11],
      [50, 12],
      [48, 24],
    ],
    2.5,
    COLORS.lime,
  ),
  polyline(
    [
      [18, 49],
      [46, 49],
    ],
    2,
    COLORS.cyan,
  ),
  { kind: 'circle', cx: 47, cy: 44, r: 4, color: COLORS.lime },
];

function distanceToSegment(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  let t = lengthSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lengthSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Renderiza pixels RGBA do ícone com supersampling.
 * @param {number} size
 * @param {{ bg: 'rounded' | 'square' | 'circle' | 'none', scale?: number }} options
 * @returns {Buffer} RGBA
 */
function renderIconRgba(size, { bg, scale = 1 }) {
  const rgba = Buffer.alloc(size * size * 4);
  const ss = 3;
  const samples = ss * ss;
  const unit = 64 / size;
  const corner = bg === 'rounded' ? 15 : 0;

  const toView = (p) => 32 + (p - 32) / scale;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      for (let sy = 0; sy < ss; sy += 1) {
        for (let sx = 0; sx < ss; sx += 1) {
          const px = (x + (sx + 0.5) / ss) * unit;
          const py = (y + (sy + 0.5) / ss) * unit;
          let cr = 0;
          let cg = 0;
          let cb = 0;
          let ca = 0;

          if (bg !== 'none') {
            let cover = 1;
            if (bg === 'rounded') {
              const rx = Math.max(corner - px, 0, px - (64 - corner));
              const ry = Math.max(corner - py, 0, py - (64 - corner));
              const d = Math.hypot(rx, ry) - corner;
              cover = Math.max(0, Math.min(1, 0.5 - d / unit));
            } else if (bg === 'circle') {
              const d = Math.hypot(px - 32, py - 32) - 31.5;
              cover = Math.max(0, Math.min(1, 0.5 - d / unit));
            }
            if (cover > 0) {
              cr = COLORS.bg[0];
              cg = COLORS.bg[1];
              cb = COLORS.bg[2];
              ca = cover;
            }
          }

          for (const shape of SHAPES) {
            const vx = toView(px);
            const vy = toView(py);
            let dist;
            if (shape.kind === 'circle') {
              dist = Math.hypot(vx - shape.cx, vy - shape.cy) - shape.r / scale;
            } else {
              dist = Infinity;
              for (const [p1, p2] of shape.segments) {
                dist = Math.min(dist, distanceToSegment(vx, vy, p1, p2));
              }
              // Junta arredondada (round join) nos vértices.
              for (const [jx, jy] of shape.joints) {
                dist = Math.min(dist, Math.hypot(vx - jx, vy - jy));
              }
              dist -= shape.halfWidth / scale;
            }
            const cover = Math.max(0, Math.min(1, 0.5 - dist / (unit / scale)));
            if (cover <= 0) continue;
            const outA = cover + ca * (1 - cover);
            if (outA <= 0) continue;
            cr = (shape.color[0] * cover + cr * ca * (1 - cover)) / outA;
            cg = (shape.color[1] * cover + cg * ca * (1 - cover)) / outA;
            cb = (shape.color[2] * cover + cb * ca * (1 - cover)) / outA;
            ca = outA;
          }

          // Acumula em pré-multiplicado para preservar bordas suaves.
          r += cr * ca;
          g += cg * ca;
          b += cb * ca;
          a += ca;
        }
      }

      const alpha = a / samples;
      const index = (y * size + x) * 4;
      if (alpha > 0) {
        rgba[index] = Math.round(Math.min(255, r / samples / alpha));
        rgba[index + 1] = Math.round(Math.min(255, g / samples / alpha));
        rgba[index + 2] = Math.round(Math.min(255, b / samples / alpha));
      }
      rgba[index + 3] = Math.round(alpha * 255);
    }
  }
  return rgba;
}

function renderIconPng(size, options) {
  return encodePng(size, size, renderIconRgba(size, options));
}

function renderSplashPng(size = 2732) {
  // Fundo sólido #040609 com o símbolo centralizado.
  const iconSize = 720;
  const iconRgba = renderIconRgba(iconSize, { bg: 'none', scale: 1 });
  const bg = [0x04, 0x06, 0x09];
  const rgba = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i += 1) {
    rgba[i * 4] = bg[0];
    rgba[i * 4 + 1] = bg[1];
    rgba[i * 4 + 2] = bg[2];
    rgba[i * 4 + 3] = 255;
  }
  const offset = Math.floor((size - iconSize) / 2);
  for (let y = 0; y < iconSize; y += 1) {
    for (let x = 0; x < iconSize; x += 1) {
      const si = (y * iconSize + x) * 4;
      const a = iconRgba[si + 3] / 255;
      if (a === 0) continue;
      const di = ((y + offset) * size + (x + offset)) * 4;
      rgba[di] = Math.round(iconRgba[si] * a + rgba[di] * (1 - a));
      rgba[di + 1] = Math.round(iconRgba[si + 1] * a + rgba[di + 1] * (1 - a));
      rgba[di + 2] = Math.round(iconRgba[si + 2] * a + rgba[di + 2] * (1 - a));
    }
  }
  return encodePng(size, size, rgba);
}

// ---------------------------------------------------------------------------
// Geração dos arquivos
// ---------------------------------------------------------------------------
async function main() {
  const iconsDir = join(root, 'public', 'icons');
  await mkdir(iconsDir, { recursive: true });

  const outputs = [
    ['icon-192.png', renderIconPng(192, { bg: 'rounded' })],
    ['icon-512.png', renderIconPng(512, { bg: 'rounded' })],
    ['icon-maskable-512.png', renderIconPng(512, { bg: 'square', scale: 0.78 })],
    ['icon-foreground-432.png', renderIconPng(432, { bg: 'none', scale: 0.72 })],
  ];

  for (const [name, data] of outputs) {
    await writeFile(join(iconsDir, name), data);
    console.log(`[icons] public/icons/${name} (${data.length} bytes)`);
  }

  const bgRgba = Buffer.alloc(432 * 432 * 4);
  for (let i = 0; i < 432 * 432; i += 1) {
    bgRgba[i * 4] = COLORS.bg[0];
    bgRgba[i * 4 + 1] = COLORS.bg[1];
    bgRgba[i * 4 + 2] = COLORS.bg[2];
    bgRgba[i * 4 + 3] = 255;
  }
  await writeFile(
    join(iconsDir, 'icon-background-432.png'),
    encodePng(432, 432, bgRgba),
  );
  console.log('[icons] public/icons/icon-background-432.png');

  const splashPath = join(iconsDir, 'splash-2732.png');
  await writeFile(splashPath, renderSplashPng(2732));
  console.log('[icons] public/icons/splash-2732.png');

  // Se o projeto Android já existir, atualiza mipmaps e splash.
  const resDir = join(root, 'android', 'app', 'src', 'main', 'res');
  if (!existsSync(resDir)) {
    console.log(
      '[icons] pasta android/ ainda não existe — execute "npx cap add android" e rode novamente.',
    );
    return;
  }

  const densities = {
    mdpi: { launcher: 48, foreground: 108 },
    hdpi: { launcher: 72, foreground: 162 },
    xhdpi: { launcher: 96, foreground: 216 },
    xxhdpi: { launcher: 144, foreground: 324 },
    xxxhdpi: { launcher: 192, foreground: 432 },
  };

  for (const [density, sizes] of Object.entries(densities)) {
    const dir = join(resDir, `mipmap-${density}`);
    if (!existsSync(dir)) continue;
    await writeFile(
      join(dir, 'ic_launcher.png'),
      renderIconPng(sizes.launcher, { bg: 'rounded' }),
    );
    await writeFile(
      join(dir, 'ic_launcher_round.png'),
      renderIconPng(sizes.launcher, { bg: 'circle' }),
    );
    await writeFile(
      join(dir, 'ic_launcher_foreground.png'),
      renderIconPng(sizes.foreground, { bg: 'none', scale: 0.72 }),
    );
    console.log(`[icons] android mipmap-${density}`);
  }

  const drawableDir = join(resDir, 'drawable');
  if (existsSync(drawableDir)) {
    const splash = await readFile(splashPath);
    await writeFile(join(drawableDir, 'splash.png'), splash);
    console.log('[icons] android drawable/splash.png');
  }
}

main().catch((error) => {
  console.error('[icons] Falha ao gerar ícones:', error);
  process.exitCode = 1;
});
