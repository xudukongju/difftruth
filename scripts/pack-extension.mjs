#!/usr/bin/env node
/**
 * Cross-platform deterministic zero-dependency ZIP packager for Chrome & Firefox MV3 artifacts.
 * Produces byte-reproducible ZIP archives with sorted entries and zero OS junk files.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { buildExtensions } from './build-extension.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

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

function collectFiles(rootDir, currentDir = rootDir) {
  const entries = readdirSync(currentDir).sort();
  const out = [];
  for (const name of entries) {
    if (name.startsWith('.') || name === '__MACOSX' || name.endsWith('~')) continue;
    const abs = join(currentDir, name);
    const st = statSync(abs);
    if (st.isDirectory()) {
      out.push(...collectFiles(rootDir, abs));
    } else if (st.isFile()) {
      const rel = relative(rootDir, abs).split('\\').join('/');
      out.push({ abs, rel: posix.normalize(rel) });
    }
  }
  return out;
}

export function createDeterministicZip(sourceDir, outZipPath) {
  const files = collectFiles(sourceDir);
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  // Fixed DOS timestamp: 2026-01-01 00:00:00 (deterministic across runs & OS)
  const dosTime = 0x0000;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  for (const file of files) {
    const data = readFileSync(file.abs);
    const compressed = deflateRawSync(data, { level: 9 });
    const useDeflate = compressed.length < data.length;
    const payload = useDeflate ? compressed : data;
    const method = useDeflate ? 8 : 0;
    const checksum = crc32(data);
    const nameBuf = Buffer.from(file.rel, 'utf8');

    // Local File Header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, payload);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(0x0314, 4); // version made by (UNIX, 2.0)
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk number
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0x81a40000, 38); // external attrs (-rw-r--r--)
    centralHeader.writeUInt32LE(offset, 42); // relative offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralParts);

  // End of Central Directory (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  const zipBuffer = Buffer.concat([...localParts, centralBuf, eocd]);
  writeFileSync(outZipPath, zipBuffer);
  return { outZipPath, fileCount: files.length, bytes: zipBuffer.length };
}

export function packExtensions() {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const chromeDir = join(ROOT, 'dist/extension-chrome');
  const firefoxDir = join(ROOT, 'dist/extension-firefox');

  if (!existsSync(chromeDir) || !existsSync(firefoxDir)) {
    buildExtensions();
  }

  const chromeZip = createDeterministicZip(
    chromeDir,
    join(ROOT, `dist/difftruth-chrome-v${pkg.version}.zip`),
  );
  const firefoxZip = createDeterministicZip(
    firefoxDir,
    join(ROOT, `dist/difftruth-firefox-v${pkg.version}.zip`),
  );

  return { chromeZip, firefoxZip };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { chromeZip, firefoxZip } = packExtensions();
  console.log(`Packed Chrome:  ${chromeZip.outZipPath} (${chromeZip.fileCount} files, ${chromeZip.bytes} bytes)`);
  console.log(`Packed Firefox: ${firefoxZip.outZipPath} (${firefoxZip.fileCount} files, ${firefoxZip.bytes} bytes)`);
}
