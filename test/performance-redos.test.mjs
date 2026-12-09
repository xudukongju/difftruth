import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { analyzeDiff } from '../src/core/engine.mjs';

describe('Anti-ReDoS and long-line linear performance guarantees', () => {
  it('scans a 100KB single-line minified diff in under 50ms while still catching DT301 Unicode', () => {
    const padding = 'a'.repeat(50_000) + '('.repeat(10_000) + 'expect(true)'.repeat(3_000);
    const lineWithHidden = `${padding}\u202E${'b'.repeat(5_000)}`;
    assert.ok(lineWithHidden.length > 100_000);

    const patch = [
      'diff --git a/dist/bundle.min.js b/dist/bundle.min.js',
      '--- a/dist/bundle.min.js',
      '+++ b/dist/bundle.min.js',
      '@@ -0,0 +1,2 @@',
      `+const minified = "${padding}";`,
      `+const sneaky = "${lineWithHidden}";`,
      '',
    ].join('\n');

    const t0 = performance.now();
    const report = analyzeDiff(patch);
    const elapsedMs = performance.now() - t0;

    assert.ok(elapsedMs < 50, `Expected < 50ms for 100KB+ line, took ${elapsedMs.toFixed(2)}ms`);
    assert.equal(report.findings.length, 1);
    assert.equal(report.findings[0].ruleId, 'DT301');
  });
});
