import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildExtensions } from '../scripts/build-extension.mjs';
import { packExtensions } from '../scripts/pack-extension.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

describe('Extension build, manifest least-privilege, PNG icons, and ZIP packaging', () => {
  it('builds valid Chrome and Firefox MV3 artifacts with least privilege and zero innerHTML/network calls', () => {
    buildExtensions();
    const { chromeZip, firefoxZip } = packExtensions();

    const chromeDir = join(ROOT, 'dist/extension-chrome');
    const firefoxDir = join(ROOT, 'dist/extension-firefox');

    const chromeManifest = JSON.parse(readFileSync(join(chromeDir, 'manifest.json'), 'utf8'));
    const firefoxManifest = JSON.parse(readFileSync(join(firefoxDir, 'manifest.json'), 'utf8'));

    // Strict least-privilege checks
    assert.equal(chromeManifest.manifest_version, 3);
    assert.equal(chromeManifest.permissions, undefined);
    assert.equal(chromeManifest.host_permissions, undefined);
    assert.deepEqual(chromeManifest.content_scripts[0].matches, [
      'https://github.com/*/*/pull/*',
      'https://github.com/*/*/commit/*',
      'https://github.com/*/*/compare/*',
    ]);

    // Firefox AMO gecko metadata & zero data collection declaration
    assert.equal(firefoxManifest.browser_specific_settings.gecko.id, 'difftruth@xudukongju.dev');
    assert.deepEqual(
      firefoxManifest.browser_specific_settings.gecko.data_collection_permissions.required,
      ['none'],
    );

    // Verify bundled content.js syntax and security invariants
    const contentJs = readFileSync(join(chromeDir, 'content.js'), 'utf8');
    assert.doesNotMatch(contentJs, /\binnerHTML\b/);
    assert.doesNotMatch(contentJs, /\beval\s*\(/);
    assert.doesNotMatch(contentJs, /\bfetch\s*\(/);
    assert.doesNotMatch(contentJs, /\bXMLHttpRequest\b/);
    // Must parse cleanly as valid JavaScript
    assert.doesNotThrow(() => new Function(contentJs));

    // Verify generated PNG icons have valid PNG signatures and exact IHDR dimensions
    for (const size of [16, 32, 48, 128]) {
      const buf = readFileSync(join(chromeDir, `icons/icon${size}.png`));
      assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
      assert.equal(buf.readUInt32BE(16), size);
      assert.equal(buf.readUInt32BE(20), size);
    }

    // Verify ZIP archives exist, start with PK header, and have no .DS_Store entries
    for (const z of [chromeZip, firefoxZip]) {
      assert.ok(existsSync(z.outZipPath));
      const zipBuf = readFileSync(z.outZipPath);
      assert.equal(zipBuf.subarray(0, 4).toString('hex'), '504b0304');
      assert.equal(zipBuf.includes(Buffer.from('.DS_Store')), false);
      assert.ok(z.fileCount >= 9);
    }
  });
});
