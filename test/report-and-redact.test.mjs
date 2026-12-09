import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDiff } from '../src/core/engine.mjs';
import { redactText } from '../src/cli/redact.mjs';
import { generateHtmlReport } from '../src/cli/report-html.mjs';

describe('Secret & path redaction and offline zero-script HTML report', () => {
  it('redacts API keys, GitHub tokens, Bearer tokens, JWTs, and OS home paths', () => {
    const sample = [
      'key=sk-proj-abc12345678901234567890',
      'ant=sk-ant-api03-abcdef1234567890',
      // Fixture tokens stay below real-world lengths (ghp_: 36, pat: 82 chars)
      // so secret scanners never mistake them for leaked credentials.
      'gh=ghp_1234567890abcdefghij1234',
      'pat=github_pat_11ABCDEF1234_example99',
      'auth=Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature123456',
      'mac=/Users/alice/projects/secret-app/src/index.ts',
      'lin=/home/bob/work/app.py',
      'win=C:\\Users\\charlie\\code\\main.go',
    ].join('\n');

    const redacted = redactText(sample);
    assert.doesNotMatch(redacted, /sk-proj-/);
    assert.doesNotMatch(redacted, /sk-ant-/);
    assert.doesNotMatch(redacted, /ghp_/);
    assert.doesNotMatch(redacted, /github_pat_/);
    assert.doesNotMatch(redacted, /eyJhbGci/);
    assert.doesNotMatch(redacted, /\/Users\/alice/);
    assert.doesNotMatch(redacted, /\/home\/bob/);
    assert.doesNotMatch(redacted, /C:\\Users\\charlie/);
    assert.match(redacted, /~\/projects\/secret-app/);
    assert.match(redacted, /~\/work\/app\.py/);
  });

  it('generates offline HTML report with zero <script>, strict CSP, and redacted secrets', () => {
    const leakyPatch = [
      'diff --git a/src/auth/client.ts b/src/auth/client.ts',
      '--- a/src/auth/client.ts',
      '+++ b/src/auth/client.ts',
      '@@ -1,3 +1,5 @@',
      '+// @ts-ignore ghp_1234567890abcdefghij1234 /Users/devuser/repo',
      '+const hdr = "Bearer supersecrettokenvalue12345"; // FIXME',
      '',
    ].join('\n');

    const report = analyzeDiff(leakyPatch);
    const html = generateHtmlReport(report, {
      title: 'Audit for /Users/devuser/repo',
      source: '/Users/devuser/repo/pr.patch',
    });

    assert.doesNotMatch(html, /<script\b/i, 'HTML report must contain zero <script> tags');
    assert.match(
      html,
      /http-equiv="Content-Security-Policy"\s+content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;"/,
    );
    assert.doesNotMatch(html, /ghp_1234567890/);
    assert.doesNotMatch(html, /ghp_/);
    assert.doesNotMatch(html, /supersecrettokenvalue12345/);
    assert.doesNotMatch(html, /\/Users\/devuser/);
    assert.match(html, /DT101/);
    assert.match(html, /DT203/);
  });
});
