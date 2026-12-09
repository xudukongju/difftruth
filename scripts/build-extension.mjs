#!/usr/bin/env node
/**
 * Transparent zero-dependency extension builder for Chrome / Edge & Firefox MV3.
 * Concatenates src/core/ + src/extension/ into an unminified IIFE content.js,
 * generates deterministic SVG + PNG icons (16/32/48/128), and emits target manifests.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const BUNDLE_ORDER = [
  'src/core/constants.mjs',
  'src/core/text-utils.mjs',
  'src/core/diff-parser.mjs',
  'src/core/rules.mjs',
  'src/core/engine.mjs',
  'src/core/formatters.mjs',
  'src/core/dom-extractor.mjs',
  'src/extension/content-entry.mjs',
];

function stripEsmSyntax(source, relPath) {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inImport = false;
  let inExportList = false;

  for (const line of lines) {
    if (inImport) {
      if (line.includes(';') || /\bfrom\s+['"][^'"]+['"]/.test(line)) {
        inImport = false;
      }
      continue;
    }
    if (inExportList) {
      if (line.includes('}')) inExportList = false;
      continue;
    }

    if (/^\s*import\s+/.test(line)) {
      if (!line.includes(';') && !/\bfrom\s+['"][^'"]+['"]/.test(line)) {
        inImport = true;
      }
      continue;
    }

    if (/^\s*export\s*\{/.test(line)) {
      if (!line.includes('}')) inExportList = true;
      continue;
    }

    const stripped = line.replace(/^(\s*)export\s+(?=(?:async\s+)?(?:function|const|let|var|class)\b)/, '$1');
    out.push(stripped);
  }

  return `  // --- ${relPath} ---\n${out.join('\n')}\n`;
}

export function assembleContentScript() {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const parts = [
    `/* difftruth v${pkg.version} — Deterministic Local GitHub PR Integrity X-Ray */`,
    `/* Built transparently by scripts/build-extension.mjs (zero external dependencies) */`,
    '(() => {',
    "  'use strict';",
    '',
  ];

  for (const rel of BUNDLE_ORDER) {
    const abs = join(ROOT, rel);
    const src = readFileSync(abs, 'utf8');
    parts.push(stripEsmSyntax(src, rel));
  }

  parts.push('})();\n');
  return parts.join('\n');
}

// --- Pure Node deterministic CRC32 + PNG generator (4x supersampled vector mark) ---

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function insideRoundedRect(x, y, rx, ry, rw, rh, radius) {
  const cx = Math.max(rx + radius, Math.min(x, rx + rw - radius));
  const cy = Math.max(ry + radius, Math.min(y, ry + rh - radius));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function sampleIconPixel(nx, ny) {
  // Normalized [0, 1] coordinates
  const inBg = insideRoundedRect(nx, ny, 0.04, 0.04, 0.92, 0.92, 0.22);
  if (!inBg) return [0, 0, 0, 0];

  // Outer slate border ring
  const inInner = insideRoundedRect(nx, ny, 0.08, 0.08, 0.84, 0.84, 0.18);
  if (!inInner) return [51, 65, 85, 255]; // #334155

  // Horizontal X-Ray diagnostic scan bar (crisp sky blue)
  if (ny >= 0.475 && ny <= 0.525 && nx >= 0.16 && nx <= 0.84) {
    return [56, 189, 248, 255]; // #38BDF8
  }

  // Left diff addition column (emerald #10B981)
  if (insideRoundedRect(nx, ny, 0.23, 0.24, 0.20, 0.52, 0.05)) {
    return [16, 185, 129, 255];
  }

  // Right diff integrity flag column (coral-red #EF4444)
  if (insideRoundedRect(nx, ny, 0.57, 0.24, 0.20, 0.52, 0.05)) {
    return [239, 68, 68, 255];
  }

  // Deep slate canvas (#0F172A)
  return [15, 23, 42, 255];
}

function renderIconPng(size) {
  const samples = 4;
  const raw = Buffer.alloc(size * (1 + size * 4));

  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // PNG filter type 0 (None)
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const nx = (x + (sx + 0.5) / samples) / size;
          const ny = (y + (sy + 0.5) / samples) / size;
          const [pr, pg, pb, pa] = sampleIconPixel(nx, ny);
          r += pr;
          g += pg;
          b += pb;
          a += pa;
        }
      }
      const total = samples * samples;
      const off = rowStart + 1 + x * 4;
      raw[off] = Math.round(r / total);
      raw[off + 1] = Math.round(g / total);
      raw[off + 2] = Math.round(b / total);
      raw[off + 3] = Math.round(a / total);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = deflateSync(raw, { level: 9 });
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    sig,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', idat),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" fill="none">
  <rect x="5" y="5" width="118" height="118" rx="28" fill="#0F172A" stroke="#334155" stroke-width="5"/>
  <rect x="29" y="31" width="26" height="66" rx="6" fill="#10B981"/>
  <rect x="73" y="31" width="26" height="66" rx="6" fill="#EF4444"/>
  <rect x="20" y="61" width="88" height="6" rx="3" fill="#38BDF8"/>
</svg>
`;

export function buildExtensions() {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const baseManifest = JSON.parse(
    readFileSync(join(ROOT, 'src/extension/manifest.base.json'), 'utf8'),
  );
  baseManifest.version = pkg.version;

  const contentJs = assembleContentScript();
  const popupHtml = readFileSync(join(ROOT, 'src/extension/popup.html'), 'utf8');
  const popupCss = readFileSync(join(ROOT, 'src/extension/popup.css'), 'utf8');
  const popupJs = readFileSync(join(ROOT, 'src/extension/popup.mjs'), 'utf8');

  const iconSizes = [16, 32, 48, 128];
  const iconPngs = new Map(iconSizes.map((s) => [s, renderIconPng(s)]));

  const targets = [
    {
      name: 'chrome',
      dir: join(ROOT, 'dist/extension-chrome'),
      manifest: { ...baseManifest },
    },
    {
      name: 'firefox',
      dir: join(ROOT, 'dist/extension-firefox'),
      manifest: {
        ...baseManifest,
        browser_specific_settings: {
          gecko: {
            id: 'difftruth@xudukongju.dev',
            strict_min_version: '121.0',
            data_collection_permissions: {
              required: ['none'],
            },
          },
        },
      },
    },
  ];

  for (const target of targets) {
    rmSync(target.dir, { recursive: true, force: true });
    mkdirSync(join(target.dir, 'icons'), { recursive: true });

    writeFileSync(join(target.dir, 'manifest.json'), `${JSON.stringify(target.manifest, null, 2)}\n`, 'utf8');
    writeFileSync(join(target.dir, 'content.js'), contentJs, 'utf8');
    writeFileSync(join(target.dir, 'popup.html'), popupHtml, 'utf8');
    writeFileSync(join(target.dir, 'popup.css'), popupCss, 'utf8');
    writeFileSync(join(target.dir, 'popup.js'), popupJs, 'utf8');
    writeFileSync(join(target.dir, 'icons/icon.svg'), ICON_SVG, 'utf8');

    for (const [size, buf] of iconPngs.entries()) {
      writeFileSync(join(target.dir, `icons/icon${size}.png`), buf);
    }
  }

  return targets.map((t) => t.dir);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dirs = buildExtensions();
  for (const d of dirs) {
    console.log(`Built extension: ${d}`);
  }
}
