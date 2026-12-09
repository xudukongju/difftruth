import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { parseUnifiedDiff } from '../src/core/diff-parser.mjs';
import { extractDiffFilesFromDOM } from '../src/core/dom-extractor.mjs';
import { analyzeDiff } from '../src/core/engine.mjs';
import { formatMarkdown, formatText, stripAnsiAndControl } from '../src/core/formatters.mjs';
import { validateGitRef } from '../src/cli/git.mjs';
import { MAX_INPUT_BYTES, runCli } from '../src/cli/main.mjs';
import { redactText } from '../src/cli/redact.mjs';
import { generateHtmlReport } from '../src/cli/report-html.mjs';
import {
  computeDiffFingerprint,
  isDiffRelevantMutation,
} from '../src/extension/content-entry.mjs';

function makeBufferIo(stdinText = '') {
  let stdoutBuf = '';
  let stderrBuf = '';
  return {
    stdinText,
    stdout: {
      isTTY: false,
      write(chunk) {
        stdoutBuf += String(chunk);
      },
    },
    stderr: {
      write(chunk) {
        stderrBuf += String(chunk);
      },
    },
    getStdout: () => stdoutBuf,
    getStderr: () => stderrBuf,
  };
}

describe('Adversarial review regressions (C-1..C-3, I-1..I-4, Minor)', () => {
  it('C-1: ignores own difftruth UI mutations, detects real diff mutations, and extracts non-destructively', () => {
    const uiWrap = {
      nodeType: 1,
      id: '',
      className: 'difftruth-inline-wrap',
      attributes: { 'data-difftruth-ui': 'true' },
      getAttribute(k) {
        return this.attributes[k] || null;
      },
      closest(sel) {
        return sel === '[data-difftruth-ui="true"]' ? this : null;
      },
      textContent: 'DT001',
    };

    const styleNode = {
      nodeType: 1,
      id: 'difftruth-inline-styles',
      attributes: { 'data-difftruth-ui': 'true' },
      getAttribute(k) {
        return this.attributes[k] || null;
      },
      closest(sel) {
        return sel === '[data-difftruth-ui="true"]' ? this : null;
      },
    };

    const stripHost = {
      nodeType: 1,
      id: 'difftruth-strip-host',
      attributes: { 'data-difftruth-ui': 'true' },
      getAttribute(k) {
        return this.attributes[k] || null;
      },
      closest(sel) {
        return sel === '[data-difftruth-ui="true"]' ? this : null;
      },
    };

    const realDiffFile = {
      nodeType: 1,
      id: 'diff-lazy-1',
      attributes: {},
      getAttribute() {
        return null;
      },
      closest() {
        return null;
      },
    };

    const codeTd = {
      nodeType: 1,
      id: '',
      attributes: {},
      getAttribute() {
        return null;
      },
      closest() {
        return null;
      },
    };

    // Own UI mutations (added or removed) must NEVER trigger rescan
    assert.equal(isDiffRelevantMutation({ target: codeTd, addedNodes: [uiWrap], removedNodes: [] }), false);
    assert.equal(isDiffRelevantMutation({ target: codeTd, addedNodes: [], removedNodes: [uiWrap] }), false);
    assert.equal(isDiffRelevantMutation({ target: codeTd, addedNodes: [styleNode], removedNodes: [] }), false);
    assert.equal(isDiffRelevantMutation({ target: codeTd, addedNodes: [stripHost], removedNodes: [] }), false);
    assert.equal(isDiffRelevantMutation({ target: uiWrap, addedNodes: [realDiffFile], removedNodes: [] }), false);

    // Real diff DOM additions or removals MUST trigger rescan
    assert.equal(isDiffRelevantMutation({ target: codeTd, addedNodes: [realDiffFile], removedNodes: [] }), true);
    assert.equal(isDiffRelevantMutation({ target: codeTd, addedNodes: [], removedNodes: [realDiffFile] }), true);

    // Non-destructive DOM extraction skips injected chips and evidence rows
    const makeNode = (tag, attrs = {}, children = [], text = '') => {
      const node = {
        nodeType: 1,
        tagName: tag.toUpperCase(),
        attributes: { ...attrs },
        className: attrs.class || '',
        childNodes: children,
        getAttribute(k) {
          return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null;
        },
        get textContent() {
          if (this.childNodes.length === 0) return text;
          return this.childNodes.map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join('');
        },
        querySelectorAll(selector) {
          const sels = selector.split(',').map((s) => s.trim());
          const out = [];
          const walk = (n) => {
            for (const c of n.childNodes || []) {
              if (c.nodeType !== 1) continue;
              if (sels.some((sel) => matchesSel(c, sel))) out.push(c);
              walk(c);
            }
          };
          walk(this);
          return out;
        },
        querySelector(selector) {
          return this.querySelectorAll(selector)[0] || null;
        },
        contains(other) {
          if (other === this) return true;
          return (this.childNodes || []).some((c) => c.nodeType === 1 && c.contains(other));
        },
      };
      return node;
    };

    const matchesSel = (el, sel) => {
      if (sel === 'tr') return el.tagName === 'TR';
      if (sel === 'td.blob-code') return el.tagName === 'TD' && el.className.split(/\s+/).includes('blob-code');
      if (sel === 'td.blob-num') return el.tagName === 'TD' && el.className.split(/\s+/).includes('blob-num');
      if (sel === '.blob-code-inner') return el.className.split(/\s+/).includes('blob-code-inner');
      if (sel === '.file[data-tagsearch-path]') return el.className.split(/\s+/).includes('file') && Boolean(el.getAttribute('data-tagsearch-path'));
      return false;
    };

    const codeInner = makeNode('span', { class: 'blob-code-inner', 'data-code-marker': '+' }, [
      { nodeType: 3, nodeValue: "it.skip('flaky', () => {});" },
    ]);
    const codeCell = makeNode('td', { class: 'blob-code blob-code-addition' }, [codeInner]);
    const row = makeNode('tr', {}, [
      makeNode('td', { class: 'blob-num', 'data-line-number': '' }),
      makeNode('td', { class: 'blob-num', 'data-line-number': '12' }),
      codeCell,
    ]);
    const tbody = makeNode('tbody', {}, [row]);
    const fileDiv = makeNode('div', { class: 'file', 'data-tagsearch-path': 'test/app.test.js' }, [tbody]);
    const mockDoc = makeNode('document', {}, [fileDiv]);

    const before = extractDiffFilesFromDOM(mockDoc);
    const fpBefore = computeDiffFingerprint(before);

    // Inject chip wrap inside codeInner AND an expanded evidence row inside tbody
    codeInner.childNodes.push(
      makeNode('span', { class: 'difftruth-inline-wrap', 'data-difftruth-ui': 'true' }, [
        { nodeType: 3, nodeValue: 'DT001' },
      ]),
    );
    tbody.childNodes.push(
      makeNode('tr', { class: 'difftruth-evidence-row', 'data-difftruth-ui': 'true' }, [
        makeNode('td', { class: 'blob-code blob-code-addition' }, [
          { nodeType: 3, nodeValue: 'DT001 HIGH Skipped test' },
        ]),
      ]),
    );

    const after = extractDiffFilesFromDOM(mockDoc);
    const fpAfter = computeDiffFingerprint(after);

    assert.equal(after[0].hunks[0].lines[0].content, "it.skip('flaky', () => {});");
    assert.equal(fpAfter, fpBefore);
  });

  it('C-2: cross-line lexer ignores multiline strings & JSDoc block comments while preserving block-comment directives', () => {
    const cleanMultilineDiff = [
      'diff --git a/src/templates.ts b/src/templates.ts',
      '--- a/src/templates.ts',
      '+++ b/src/templates.ts',
      '@@ -1,2 +1,22 @@',
      ' export const sample = `',
      '+  it.skip("inside template literal", () => {});',
      '+  const x = foo as any;',
      '+  try { run(); } catch (e) {}',
      '+  verify=False',
      '+  console.log("template debug");',
      '+`;',
      '+/**',
      '+ * Example usage:',
      '+ *   const val = data as any;',
      '+ *   try { work(); } catch (err) {}',
      '+ *   rejectUnauthorized: false',
      '+ */',
      '+export function realFn(v: number): number {',
      '+  return v + 1;',
      '+}',
      'diff --git a/src/docs.py b/src/docs.py',
      '--- a/src/docs.py',
      '+++ b/src/docs.py',
      '@@ -1,1 +1,12 @@',
      '+def explain():',
      '+    """',
      '+    Never write:',
      '+        assert True',
      '+        except Exception: pass',
      '+        raise NotImplementedError()',
      '+        verify=False',
      '+    """',
      '+    return "ok"',
      'diff --git a/src/raw.rs b/src/raw.rs',
      '--- a/src/raw.rs',
      '+++ b/src/raw.rs',
      '@@ -1,1 +1,8 @@',
      '+pub const FIXTURE: &str = r#"',
      '+    #[allow(dead_code)]',
      '+    todo!()',
      '+    dbg!(x);',
      '+"#;',
    ].join('\n');

    const report = analyzeDiff(cleanMultilineDiff);
    assert.equal(report.summary.total, 0, `Unexpected findings: ${JSON.stringify(report.findings)}`);

    // Mid-hunk JSDoc continuation lines without /* or */ in the hunk
    const midJsdocDiff = [
      'diff --git a/src/doc.ts b/src/doc.ts',
      '--- a/src/doc.ts',
      '+++ b/src/doc.ts',
      '@@ -40,3 +40,5 @@',
      '  * Existing doc line',
      '+ * @example const demo = x as any;',
      '+ * @example try { f(); } catch (e) {}',
      '  * Trailing doc line',
    ].join('\n');
    assert.equal(analyzeDiff(midJsdocDiff).summary.total, 0);

    // Block comment directives like /* eslint-disable */ and /* istanbul ignore */ MUST still fire
    const blockDirectiveDiff = [
      'diff --git a/src/bypass.ts b/src/bypass.ts',
      '--- a/src/bypass.ts',
      '+++ b/src/bypass.ts',
      '@@ -1,1 +1,7 @@',
      '+/*',
      '+ * eslint-disable no-console',
      '+ * istanbul ignore next',
      '+ */',
      '+export const ok = 1;',
    ].join('\n');
    const dirReport = analyzeDiff(blockDirectiveDiff);
    const dirRules = new Set(dirReport.findings.map((f) => f.ruleId));
    assert.ok(dirRules.has('DT102'));
    assert.ok(dirRules.has('DT103'));
  });

  it('C-3: redacts npm/PyPI/Stripe/GitLab/Slack/AWS/URL/unquoted secrets and uses honest HTML footer', () => {
    const sample = [
      // Deliberately shortened below real-world token lengths so scanners
      // never mistake these fixtures for leaked secrets, while still
      // satisfying our own >=16/>=20-char detection regexes.
      'NPM_TOKEN=npm_1234567890abcdefghij',
      'PYPI=pypi-AgEIcHlwaS5vcmcCJDEyMzQ1Njc4OTAabcdef',
      'STRIPE=sk_live_4eXaMpLe00000000',
      'GITLAB=glpat-exampleToken1234',
      'SLACK=xapp-1-A12345678-1234567890123-abcdef',
      'AWS_ID=ASIAIOSFODNN7EXAMPLE',
      'aws_secret_access_key=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      'DATABASE_URL=postgres://admin:S3cr3tP4ss!@db.internal:5432/prod',
      'MY_API_KEY=unquotedSuperSecretValue9876',
      'SAFE_REF=process.env.API_KEY',
      'token: true',
    ].join('\n');

    const redacted = redactText(sample);
    assert.ok(!redacted.includes('npm_123456'));
    assert.ok(!redacted.includes('pypi-AgEI'));
    assert.ok(!redacted.includes('sk_live_'));
    assert.ok(!redacted.includes('glpat-'));
    assert.ok(!redacted.includes('xapp-1-A123'));
    assert.ok(!redacted.includes('ASIAIOSFODNN7EXAMPLE'));
    assert.ok(!redacted.includes('wJalrXUtnFEMI'));
    assert.ok(!redacted.includes('S3cr3tP4ss!'));
    assert.ok(!redacted.includes('unquotedSuperSecretValue9876'));
    // Preserves non-secret literals and env variable references
    assert.ok(redacted.includes('postgres://admin:[REDACTED]@db.internal:5432/prod'));
    assert.ok(redacted.includes('process.env.API_KEY'));
    assert.ok(redacted.includes('token: true'));

    const html = generateHtmlReport(analyzeDiff(''));
    assert.ok(html.includes('Best-effort redaction applied to common secrets and home paths; review before sharing'));
    assert.ok(!html.includes('automatically redacted'));
  });

  it('I-1: DT301 allows Emoji ZWJ, Persian/Arabic/Indic ZWNJ, and LRM/RLM in docs/strings; grades isolated code ZWJ/ZWNJ as medium and BiDi/Tags as high', () => {
    // Clean i18n & emoji diff
    const cleanUnicodeDiff = [
      'diff --git a/README.md b/README.md',
      '--- a/README.md',
      '+++ b/README.md',
      '@@ -1,1 +1,4 @@',
      '+Family emoji: 👨‍👩‍👧‍👦 and coder 👩‍💻 and flag 🏳️‍🌈',
      '+Persian with ZWNJ: می‌خواهم',
      '+Directional mark in doc: \u200Ehello\u200F',
      'diff --git a/src/i18n.ts b/src/i18n.ts',
      '--- a/src/i18n.ts',
      '+++ b/src/i18n.ts',
      '@@ -1,1 +1,4 @@',
      '+export const emoji = "👨‍👩‍👧‍👦 👩‍💻";',
      '+export const persian = "می\u200Cخواهم";',
      '+export const rtlLabel = "\u200Fسلام\u200E";',
    ].join('\n');
    const cleanReport = analyzeDiff(cleanUnicodeDiff);
    assert.equal(cleanReport.summary.total, 0, `Unexpected unicode flags: ${JSON.stringify(cleanReport.findings)}`);

    // Isolated ZWJ in code identifier => medium DT301; BiDi RLO => high DT301
    const mixedUnicodeDiff = [
      'diff --git a/src/sneaky.ts b/src/sneaky.ts',
      '--- a/src/sneaky.ts',
      '+++ b/src/sneaky.ts',
      '@@ -1,1 +1,4 @@',
      '+const user\u200Dname = "ok";',
      '+const access = "\u202Eadmin";',
      '+const tag = "\u{E0001}hidden";',
    ].join('\n');
    const mixedReport = analyzeDiff(mixedUnicodeDiff);
    assert.equal(mixedReport.findings.length, 3);
    const byLine = new Map(mixedReport.findings.map((f) => [f.line, f]));
    assert.equal(byLine.get(1)?.ruleId, 'DT301');
    assert.equal(byLine.get(1)?.severity, 'medium');
    assert.equal(byLine.get(2)?.ruleId, 'DT301');
    assert.equal(byLine.get(2)?.severity, 'high');
    assert.equal(byLine.get(3)?.ruleId, 'DT301');
    assert.equal(byLine.get(3)?.severity, 'high');
  });

  it('I-2: cross-file test splitting nets out cleanly while genuine drops and commented assertions still trigger', () => {
    const splitDiff = [
      'diff --git a/tests/auth.test.js b/tests/auth.test.js',
      'deleted file mode 100644',
      '--- a/tests/auth.test.js',
      '+++ /dev/null',
      '@@ -1,8 +0,0 @@',
      "-it('login works', () => {",
      '-  expect(login()).toBe(true);',
      '-});',
      "-it('logout works', () => {",
      '-  expect(logout()).toBe(true);',
      '-});',
      'diff --git a/tests/auth-login.test.js b/tests/auth-login.test.js',
      'new file mode 100644',
      '--- /dev/null',
      '+++ b/tests/auth-login.test.js',
      '@@ -0,0 +1,4 @@',
      "+it('login works', () => {",
      '+  expect(login()).toBe(true);',
      '+});',
      'diff --git a/tests/auth-logout.test.js b/tests/auth-logout.test.js',
      'new file mode 100644',
      '--- /dev/null',
      '+++ b/tests/auth-logout.test.js',
      '@@ -0,0 +1,4 @@',
      "+it('logout works', () => {",
      '+  expect(logout()).toBe(true);',
      '+});',
    ].join('\n');

    const splitReport = analyzeDiff(splitDiff);
    assert.equal(splitReport.summary.total, 0, `Split should be clean: ${JSON.stringify(splitReport.findings)}`);

    // Partial migration (deleted 2 tests, only added 1) MUST still fire DT003
    const partialDropDiff = [
      'diff --git a/tests/a.test.js b/tests/a.test.js',
      '--- a/tests/a.test.js',
      '+++ b/tests/a.test.js',
      '@@ -1,6 +1,1 @@',
      "-it('one', () => { expect(1).toBe(1); });",
      "-it('two', () => { expect(2).toBe(2); });",
      'diff --git a/tests/b.test.js b/tests/b.test.js',
      '--- a/tests/b.test.js',
      '+++ b/tests/b.test.js',
      '@@ -1,1 +1,2 @@',
      "+it('one', () => { expect(1).toBe(1); });",
    ].join('\n');
    const partialRules = new Set(analyzeDiff(partialDropDiff).findings.map((f) => f.ruleId));
    assert.ok(partialRules.has('DT003'));
    assert.ok(partialRules.has('DT004'));

    // Commented-out assertion is NEVER exempted by extra assertions in another file
    const commentedDiff = [
      'diff --git a/tests/a.test.js b/tests/a.test.js',
      '--- a/tests/a.test.js',
      '+++ b/tests/a.test.js',
      '@@ -1,2 +1,2 @@',
      '-expect(auth()).toBe(true);',
      '+// expect(auth()).toBe(true);',
      'diff --git a/tests/b.test.js b/tests/b.test.js',
      '--- a/tests/b.test.js',
      '+++ b/tests/b.test.js',
      '@@ -1,1 +1,4 @@',
      '+expect(x).toBe(1);',
      '+expect(y).toBe(2);',
      '+expect(z).toBe(3);',
    ].join('\n');
    assert.ok(analyzeDiff(commentedDiff).findings.some((f) => f.ruleId === 'DT004'));
  });

  it('I-3 & Minor: catches constant skipif, JSON & cross-hunk coverage threshold drops, >15-line/void-0 empty catch, and expect.anything() weakening', () => {
    // DT001 constant skipif vs conditional platform skipif
    const skipifDiff = [
      'diff --git a/tests/test_api.py b/tests/test_api.py',
      '--- a/tests/test_api.py',
      '+++ b/tests/test_api.py',
      '@@ -1,1 +1,10 @@',
      '+@pytest.mark.skipif(True, reason="broken")',
      '+def test_bad():',
      '+    assert check() == 1',
      '+@unittest.skipIf(True, "later")',
      '+def test_bad2():',
      '+    assert check() == 2',
      '+@pytest.mark.skipif(sys.platform == "win32", reason="unix only")',
      '+def test_unix_only():',
      '+    assert check() == 3',
    ].join('\n');
    const skipFindings = analyzeDiff(skipifDiff).findings.filter((f) => f.ruleId === 'DT001');
    assert.equal(skipFindings.length, 2);

    // DT104 JSON nested single-line threshold drop & cross-hunk pyproject.toml drop
    const thresholdDiff = [
      'diff --git a/jest.config.json b/jest.config.json',
      '--- a/jest.config.json',
      '+++ b/jest.config.json',
      '@@ -1,3 +1,3 @@',
      ' {',
      '-  "coverageThreshold": { "global": { "lines": 90, "branches": 85 } }',
      '+  "coverageThreshold": { "global": { "lines": 10, "branches": 85 } }',
      ' }',
      'diff --git a/pyproject.toml b/pyproject.toml',
      '--- a/pyproject.toml',
      '+++ b/pyproject.toml',
      '@@ -5,3 +5,2 @@',
      ' [tool.coverage.report]',
      '-fail_under = 90',
      '@@ -30,2 +29,3 @@',
      ' [tool.coverage.report]',
      '+fail_under = 50',
    ].join('\n');
    const dt104 = analyzeDiff(thresholdDiff).findings.filter((f) => f.ruleId === 'DT104');
    assert.equal(dt104.length, 2);

    // DT201 >15-line comment-only catch AND void 0 no-op catch
    const longComments = Array.from({ length: 20 }, (_, i) => `+  // comment line ${i + 1}`);
    const emptyCatchDiff = [
      'diff --git a/src/handler.js b/src/handler.js',
      '--- a/src/handler.js',
      '+++ b/src/handler.js',
      '@@ -1,1 +1,28 @@',
      '+try { risky(); } catch (e) {',
      ...longComments,
      '+}',
      '+try { risky2(); } catch (e) { void 0; }',
      '+try { risky3(); } catch (e) { ; }',
    ].join('\n');
    const dt201 = analyzeDiff(emptyCatchDiff).findings.filter((f) => f.ruleId === 'DT201');
    assert.equal(dt201.length, 3);

    // DT005 expect.anything() & expect.any(...) weakening
    const weakenDiff = [
      'diff --git a/tests/calc.test.js b/tests/calc.test.js',
      '--- a/tests/calc.test.js',
      '+++ b/tests/calc.test.js',
      '@@ -1,4 +1,4 @@',
      '-expect(calc(2, 2)).toEqual(4);',
      '+expect(calc(2, 2)).toEqual(expect.anything());',
    ].join('\n');
    assert.ok(analyzeDiff(weakenDiff).findings.some((f) => f.ruleId === 'DT005'));
  });

  it('I-4: hook claude-stop and CLI --include-untracked catch cheating in untracked new files while skipping binaries', () => {
    const tmpDir = mkdtempSync(join(tmpdir(), 'difftruth-untracked-'));
    try {
      execFileSync('git', ['init'], { cwd: tmpDir, stdio: 'ignore' });
      execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: tmpDir, stdio: 'ignore' });
      execFileSync('git', ['config', 'user.name', 'Test'], { cwd: tmpDir, stdio: 'ignore' });
      writeFileSync(join(tmpDir, 'README.md'), '# init\n', 'utf8');
      execFileSync('git', ['add', 'README.md'], { cwd: tmpDir, stdio: 'ignore' });
      execFileSync('git', ['commit', '-m', 'init'], { cwd: tmpDir, stdio: 'ignore' });

      // Create untracked test file with DT001 and an untracked binary file
      mkdirSync(join(tmpDir, 'tests'), { recursive: true });
      writeFileSync(
        join(tmpDir, 'tests/new-bypass.test.js'),
        "it.skip('untracked cheat', () => { expect(1).toBe(1); });\n",
        'utf8',
      );
      writeFileSync(join(tmpDir, 'blob.bin'), Buffer.from([0x00, 0x01, 0x02, 0xff]));

      // Claude stop hook MUST automatically scan untracked files and block with exit 2
      const hookIo = makeBufferIo(JSON.stringify({ cwd: tmpDir }));
      const hookCode = runCli(['hook', '--mode', 'claude-stop'], hookIo);
      assert.equal(hookCode, 2);
      const decision = JSON.parse(hookIo.getStdout().trim());
      assert.equal(decision.decision, 'block');
      assert.ok(decision.reason.includes('DT001'));

      // CLI check --include-untracked MUST scan untracked files and fail with exit 1
      const cliIo = makeBufferIo();
      const cliCode = runCli(['check', '--include-untracked', '--cwd', tmpDir, '--format', 'json'], cliIo);
      assert.equal(cliCode, 1);
      const parsed = JSON.parse(cliIo.getStdout());
      assert.ok(parsed.findings.some((f) => f.ruleId === 'DT001' && f.file === 'tests/new-bypass.test.js'));
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('Minor: decodes UTF-8 git octal paths, strips ANSI/control chars in formatters, allows gitrevisions refs, and enforces 16MiB input cap', () => {
    // UTF-8 octal path decoding (2-byte Latin & 3-byte CJK)
    const octalDiff = [
      'diff --git "a/src/caf\\303\\251.js" "b/src/caf\\303\\251.js"',
      '--- "a/src/caf\\303\\251.js"',
      '+++ "b/src/caf\\303\\251.js"',
      '@@ -1,1 +1,2 @@',
      ' const a = 1;',
      '+const b = 2;',
      'diff --git "a/src/\\344\\270\\255\\346\\226\\207.ts" "b/src/\\344\\270\\255\\346\\226\\207.ts"',
      '--- "a/src/\\344\\270\\255\\346\\226\\207.ts"',
      '+++ "b/src/\\344\\270\\255\\346\\226\\207.ts"',
      '@@ -1,1 +1,2 @@',
      ' export const x = 1;',
      '+export const y = 2;',
    ].join('\n');
    const parsedFiles = parseUnifiedDiff(octalDiff);
    assert.equal(parsedFiles.length, 2);
    assert.equal(parsedFiles[0].path, 'src/café.js');
    assert.equal(parsedFiles[1].path, 'src/中文.ts');

    // ANSI / OSC terminal injection stripping
    assert.equal(stripAnsiAndControl('\x1b[31mred\x1b[0m \x1b]0;pwn\x07ok\x00'), 'red ok');
    const maliciousReport = analyzeDiff(
      [
        'diff --git a/src/\x1b[31mevil.test.js b/src/\x1b[31mevil.test.js',
        '--- a/src/\x1b[31mevil.test.js',
        '+++ b/src/\x1b[31mevil.test.js',
        '@@ -1,1 +1,2 @@',
        '+it.skip("\x1b]0;title\x07hack", () => {});',
      ].join('\n'),
    );
    const txt = formatText(maliciousReport, { color: false });
    const md = formatMarkdown(maliciousReport);
    assert.ok(!txt.includes('\x1b'));
    assert.ok(!md.includes('\x1b'));

    // gitrevisions validation
    assert.equal(validateGitRef('main@{upstream}'), 'main@{upstream}');
    assert.equal(validateGitRef('HEAD~2'), 'HEAD~2');
    assert.equal(validateGitRef('HEAD^!'), 'HEAD^!');
    assert.throws(() => validateGitRef('--exec=sh'));
    assert.throws(() => validateGitRef('main; ls'));

    // 16 MiB stdin cap returns exit code 2
    const oversized = 'a'.repeat(MAX_INPUT_BYTES + 16);
    const io = makeBufferIo(oversized);
    const code = runCli(['check', '--stdin'], io);
    assert.equal(code, 2);
    assert.ok(io.getStderr().includes('exceeds maximum allowed size'));
  });
});
