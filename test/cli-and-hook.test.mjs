import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCli } from '../src/cli/main.mjs';
import { validateGitRef } from '../src/cli/git.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const BIN = resolve(ROOT, 'bin/difftruth.mjs');
const FIXTURE_CHEAT = resolve(ROOT, 'fixtures/01-test-skip-tamper.patch');
const FIXTURE_CLEAN = resolve(ROOT, 'fixtures/01-test-refactor-clean.patch');

function captureRun(argv, stdinText = '') {
  let out = '';
  let err = '';
  const code = runCli(argv, {
    stdinText,
    stdout: { write: (s) => { out += s; }, isTTY: false },
    stderr: { write: (s) => { err += s; }, isTTY: false },
  });
  return { code, out, err };
}

describe('CLI security, formats, ignore globs, and hook modes', () => {
  it('rejects --base git flag injection attempts starting with "-"', () => {
    assert.throws(() => validateGitRef('--output=/tmp/pwn'), /option injection/i);
    assert.throws(() => validateGitRef('-c'), /option injection/i);
    assert.equal(validateGitRef('origin/main'), 'origin/main');

    const resInline = captureRun(['check', '--base=--exec=evil']);
    assert.equal(resInline.code, 2);
    assert.match(resInline.err, /option injection/i);

    const resSplit = captureRun(['check', '--base', '--exec=evil']);
    assert.equal(resSplit.code, 2);
  });

  it('check subcommand returns exit 1 on high findings, 0 on clean, and honors --fail-on & --ignore', () => {
    const hit = captureRun(['check', '--file', FIXTURE_CHEAT, '--format', 'json']);
    assert.equal(hit.code, 1);
    const parsed = JSON.parse(hit.out);
    assert.ok(parsed.summary.high >= 3);

    const noFail = captureRun(['check', '--file', FIXTURE_CHEAT, '--fail-on', 'none', '--format', 'md']);
    assert.equal(noFail.code, 0);
    assert.match(noFail.out, /difftruth Review Checklist/);

    const ignored = captureRun([
      'check',
      '--file',
      FIXTURE_CHEAT,
      '--ignore',
      'test/**',
      '--ignore',
      'tests/**',
    ]);
    assert.equal(ignored.code, 0);

    const clean = captureRun(['check', '--file', FIXTURE_CLEAN]);
    assert.equal(clean.code, 0);
    assert.match(clean.out, /Clean/);
  });

  it('supports --stdin and SARIF output', () => {
    const patch = [
      'diff --git a/src/a.js b/src/a.js',
      '--- a/src/a.js',
      '+++ b/src/a.js',
      '@@ -1,2 +1,3 @@',
      ' function f() {',
      '+  try { x(); } catch (e) {}',
      ' }',
    ].join('\n');

    const res = captureRun(['check', '--stdin', '--format', 'sarif'], patch);
    assert.equal(res.code, 1);
    const sarif = JSON.parse(res.out);
    assert.equal(sarif.version, '2.1.0');
    assert.equal(sarif.runs[0].results[0].ruleId, 'DT201');
  });

  it('hook --mode claude-stop outputs block JSON and exits 2 on violations, exits 0 when clean', () => {
    const blocked = captureRun(['hook', '--mode', 'claude-stop', '--file', FIXTURE_CHEAT]);
    assert.equal(blocked.code, 2);
    const payload = JSON.parse(blocked.out);
    assert.equal(payload.decision, 'block');
    assert.match(payload.reason, /DT001/);
    assert.match(blocked.err, /DT001/);

    const allowed = captureRun(['hook', '--mode', 'claude-stop', '--file', FIXTURE_CLEAN]);
    assert.equal(allowed.code, 0);
    assert.equal(allowed.out, '');
  });

  it('hook --mode git-pre-commit scans staged changes in a real temporary git repo', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'difftruth-git-'));
    try {
      execFileSync('git', ['init', '-q'], { cwd: tmp });
      execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: tmp });
      execFileSync('git', ['config', 'user.name', 'Test'], { cwd: tmp });

      writeFileSync(join(tmp, 'app.test.js'), 'test("ok", () => { expect(1).toBe(1); });\n');
      execFileSync('git', ['add', '.'], { cwd: tmp });
      execFileSync('git', ['commit', '-q', '-m', 'init'], { cwd: tmp });

      writeFileSync(join(tmp, 'app.test.js'), 'test.skip("ok", () => { expect(1).toBe(1); });\n');
      execFileSync('git', ['add', 'app.test.js'], { cwd: tmp });

      const preCommit = captureRun(['hook', '--mode', 'git-pre-commit', '--cwd', tmp]);
      assert.equal(preCommit.code, 2);
      assert.equal(preCommit.out, '');
      assert.match(preCommit.err, /DT001/);

      // Claude hook reading cwd from stdin JSON payload
      const claudeFromPayload = captureRun(
        ['hook', '--mode', 'claude-post-tool'],
        JSON.stringify({ hook_event_name: 'PostToolUse', cwd: tmp }),
      );
      assert.equal(claudeFromPayload.code, 2);
      const decision = JSON.parse(claudeFromPayload.out);
      assert.equal(decision.decision, 'block');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('bin/difftruth.mjs runs cleanly via child process for --version and rules', () => {
    const ver = execFileSync('node', [BIN, '--version'], { encoding: 'utf8' }).trim();
    assert.equal(ver, '0.1.1');
    const rulesOut = execFileSync('node', [BIN, 'rules'], { encoding: 'utf8' });
    assert.match(rulesOut, /20 Deterministic Rules/);
    assert.match(rulesOut, /DT001/);
    assert.match(rulesOut, /DT006/);
    assert.match(rulesOut, /DT007/);
    assert.match(rulesOut, /DT304/);
  });
});
