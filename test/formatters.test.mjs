import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDiff } from '../src/core/engine.mjs';
import { formatJson, formatMarkdown, formatSarif, formatText } from '../src/core/formatters.mjs';

const SAMPLE_PATCH = [
  'diff --git a/test/a.test.ts b/test/a.test.ts',
  '--- a/test/a.test.ts',
  '+++ b/test/a.test.ts',
  '@@ -5,3 +5,4 @@',
  ' describe("x", () => {',
  '+  it.skip("broken", () => {});',
  ' });',
  '',
].join('\n');

describe('Output formatters (text, markdown, json, sarif)', () => {
  it('formats high-signal text, markdown with file:line evidence, clean JSON, and valid SARIF 2.1.0', () => {
    const report = analyzeDiff(SAMPLE_PATCH);

    const text = formatText(report, { color: false });
    assert.match(text, /DT001/);
    assert.match(text, /test\/a\.test\.ts:6/);

    const md = formatMarkdown(report);
    assert.match(md, /\| Severity \| Rule \| Category \| Location \| Evidence \|/);
    assert.match(md, /`test\/a\.test\.ts:6`/);
    assert.match(md, /DT001/);

    const json = JSON.parse(formatJson(report));
    assert.equal(json.summary.high, 1);
    assert.equal(json.findings[0].ruleId, 'DT001');

    const sarif = JSON.parse(formatSarif(report));
    assert.equal(sarif.version, '2.1.0');
    assert.equal(sarif.runs[0].tool.driver.name, 'difftruth');
    assert.equal(sarif.runs[0].results.length, 1);
    assert.equal(sarif.runs[0].results[0].ruleId, 'DT001');
    assert.equal(sarif.runs[0].results[0].level, 'error');
    assert.equal(
      sarif.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri,
      'test/a.test.ts',
    );
    assert.equal(
      sarif.runs[0].results[0].locations[0].physicalLocation.region.startLine,
      6,
    );
  });

  it('formats clean reports gracefully', () => {
    const clean = analyzeDiff('');
    assert.match(formatText(clean), /Clean/);
    assert.match(formatMarkdown(clean), /Clean: 0 integrity flags/);
    const sarif = JSON.parse(formatSarif(clean));
    assert.equal(sarif.runs[0].results.length, 0);
  });
});
