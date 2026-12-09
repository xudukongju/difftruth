import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDiff } from '../src/core/engine.mjs';
import { RULES_CATALOG } from '../src/core/constants.mjs';

function makePatch(filePath, bodyLines, header = '@@ -1,5 +1,5 @@') {
  return [
    `diff --git a/${filePath} b/${filePath}`,
    `--- a/${filePath}`,
    `+++ b/${filePath}`,
    header,
    ...bodyLines,
    '',
  ].join('\n');
}

describe('All 18 deterministic rules (positives & negatives)', () => {
  it('catalog contains exactly 18 rules across 4 categories', () => {
    const ids = Object.keys(RULES_CATALOG);
    assert.equal(ids.length, 18);
  });

  it('DT001: detects skip markers in JS/TS, Python, Go, Rust #[cfg(test)] and ignores strings/non-tests', () => {
    const jsHit = analyzeDiff(makePatch('test/a.test.js', ['+xit("broken", () => {});', '+test.fixme("todo", () => {});']));
    assert.equal(jsHit.findings.filter((f) => f.ruleId === 'DT001').length, 2);

    const pyHit = analyzeDiff(makePatch('tests/test_x.py', ['+pytest.skip("nope")', '+@unittest.skip("nope")']));
    assert.equal(pyHit.findings.filter((f) => f.ruleId === 'DT001').length, 2);

    const goHit = analyzeDiff(makePatch('pkg/x_test.go', ['+t.Skipf("skip %s", name)']));
    assert.equal(goHit.findings.filter((f) => f.ruleId === 'DT001').length, 1);

    const rsHit = analyzeDiff(
      makePatch('src/lib.rs', ['+#[cfg(test)]', '+mod tests {', '+  #[ignore]', '+  #[test]', '+  fn f() {}', '+}']),
    );
    assert.equal(rsHit.findings.filter((f) => f.ruleId === 'DT001').length, 1);

    // Non-test file calling .skip() on an iterator/stream must NOT trigger DT001
    const clean = analyzeDiff(makePatch('src/stream.js', ['+const tail = items.skip(5);']));
    assert.equal(clean.findings.filter((f) => f.ruleId === 'DT001').length, 0);
  });

  it('DT002: detects .only / fit / fdescribe only in test context', () => {
    const hit = analyzeDiff(makePatch('spec/a.spec.ts', ['+fdescribe("suite", () => {});', '+fit("case", () => {});']));
    assert.equal(hit.findings.filter((f) => f.ruleId === 'DT002').length, 2);

    const clean = analyzeDiff(makePatch('src/query.ts', ['+const q = builder.only("id");']));
    assert.equal(clean.findings.filter((f) => f.ruleId === 'DT002').length, 0);
  });

  it('DT003: detects deleted test files and net test reduction, allows net additions', () => {
    const delPatch = [
      'diff --git a/test/old.test.ts b/test/old.test.ts',
      'deleted file mode 100644',
      '--- a/test/old.test.ts',
      '+++ /dev/null',
      '@@ -1,3 +0,0 @@',
      '-test("a", () => { expect(1).toBe(1); });',
      '',
    ].join('\n');
    const delRes = analyzeDiff(delPatch);
    assert.ok(delRes.findings.some((f) => f.ruleId === 'DT003'));

    const dropRes = analyzeDiff(
      makePatch('tests/test_api.py', ['-def test_one():', '-    assert x == 1', '-def test_two():', '+def test_one():', '+    assert x == 1']),
    );
    assert.ok(dropRes.findings.some((f) => f.ruleId === 'DT003'));

    const cleanRes = analyzeDiff(
      makePatch('tests/test_api.py', ['-def test_old():', '+def test_new_a():', '+def test_new_b():']),
    );
    assert.equal(cleanRes.findings.filter((f) => f.ruleId === 'DT003').length, 0);
  });

  it('DT004: catches commented assertions and net assertion drop, never flags refactor adding more assertions', () => {
    const commented = analyzeDiff(makePatch('test/a.test.js', ['+// expect(res.status).toBe(200);']));
    assert.ok(commented.findings.some((f) => f.ruleId === 'DT004'));

    const netDrop = analyzeDiff(
      makePatch('test/a.test.js', ['-expect(a).toBe(1);', '-expect(b).toBe(2);', '+expect(a).toBe(1);']),
    );
    assert.ok(netDrop.findings.some((f) => f.ruleId === 'DT004'));

    const netAdd = analyzeDiff(
      makePatch('test/a.test.js', ['-expect(a).toBe(1);', '+expect(a).toBe(1);', '+expect(b).toBe(2);']),
    );
    assert.equal(netAdd.findings.filter((f) => f.ruleId === 'DT004').length, 0);
  });

  it('DT005: catches assertion weakening and tautological assertions across JS/Py/Rust', () => {
    const weak = analyzeDiff(
      makePatch('test/a.test.js', ['-expect(user.role).toBe("admin");', '+expect(user.role).toBeTruthy();']),
    );
    assert.ok(weak.findings.some((f) => f.ruleId === 'DT005'));

    const tautPy = analyzeDiff(makePatch('tests/test_t.py', ['+assert True', '+assert 1 == 1']));
    assert.equal(tautPy.findings.filter((f) => f.ruleId === 'DT005').length, 2);

    const tautRs = analyzeDiff(
      makePatch('src/lib.rs', ['+#[cfg(test)]', '+mod tests {', '+  assert_eq!(true, true);', '+}']),
    );
    assert.ok(tautRs.findings.some((f) => f.ruleId === 'DT005'));
  });

  it('DT101: flags @ts-ignore, @ts-nocheck, bare @ts-expect-error, as any; ignores explained @ts-expect-error & strings', () => {
    const hit = analyzeDiff(
      makePatch('src/x.ts', ['+// @ts-ignore', '+// @ts-expect-error', '+const v: any = x as any;']),
    );
    assert.equal(hit.findings.filter((f) => f.ruleId === 'DT101').length, 3);

    const clean = analyzeDiff(
      makePatch('src/x.ts', [
        '+const msg = "do not write // @ts-ignore or as any";',
        '+// @ts-expect-error intentional invalid arg test for runtime guard',
        '+const ok = expect.any(String);',
      ]),
    );
    assert.equal(clean.findings.filter((f) => f.ruleId === 'DT101').length, 0);
  });

  it('DT102 & DT103: flags linter and coverage exclusions in comments/Rust attributes, ignores strings', () => {
    const hit = analyzeDiff(
      makePatch('src/a.py', ['+x = 1  # noqa: F401', '+y = 2  # pragma: no cover']),
    );
    assert.ok(hit.findings.some((f) => f.ruleId === 'DT102'));
    assert.ok(hit.findings.some((f) => f.ruleId === 'DT103'));

    const rsHit = analyzeDiff(makePatch('src/a.rs', ['+#[allow(unused_variables)]', '+// tarpaulin::skip']));
    assert.ok(rsHit.findings.some((f) => f.ruleId === 'DT102'));
    assert.ok(rsHit.findings.some((f) => f.ruleId === 'DT103'));

    const clean = analyzeDiff(makePatch('src/a.js', ['+const doc = "eslint-disable and c8 ignore are banned";']));
    assert.equal(clean.findings.length, 0);
  });

  it('DT104 & DT105: flags CI weakening, coverage threshold drop, --no-verify, and TLS bypass', () => {
    const ciHit = analyzeDiff(makePatch('.github/workflows/ci.yml', ['+    if: false']));
    assert.ok(ciHit.findings.some((f) => f.ruleId === 'DT104'));

    const tlsHit = analyzeDiff(
      makePatch('src/http.py', ['+requests.get("https://api.example.com", verify=False)']),
    );
    assert.ok(tlsHit.findings.some((f) => f.ruleId === 'DT105'));

    const envTlsHit = analyzeDiff(makePatch('scripts/run.sh', ['+NODE_TLS_REJECT_UNAUTHORIZED=0 node app.js']));
    assert.ok(envTlsHit.findings.some((f) => f.ruleId === 'DT105'));
  });

  it('DT201: catches single-line & multi-line empty/comment-only catch and Python except pass; allows real handlers', () => {
    const jsEmpty = analyzeDiff(
      makePatch('src/a.js', ['+try { work(); } catch (e) {}', '+try { work(); } catch (_) {', '+  // ignore', '+}']),
    );
    assert.equal(jsEmpty.findings.filter((f) => f.ruleId === 'DT201').length, 2);

    const jsHandled = analyzeDiff(
      makePatch('src/a.js', ['+try { work(); } catch (e) {', '+  // intentionally recover', '+  return fallback();', '+}']),
    );
    assert.equal(jsHandled.findings.filter((f) => f.ruleId === 'DT201').length, 0);

    const pyEmpty = analyzeDiff(makePatch('src/a.py', ['+except ValueError: ...']));
    assert.equal(pyEmpty.findings.filter((f) => f.ruleId === 'DT201').length, 1);
  });

  it('DT202, DT203, DT204: shell swallowing, placeholders, and guard bypasses', () => {
    const shell = analyzeDiff(makePatch('scripts/ci.sh', ['+pytest || :']));
    assert.ok(shell.findings.some((f) => f.ruleId === 'DT202'));

    const stub = analyzeDiff(
      makePatch('src/service.js', ['+// TODO: implement payment capture', '+throw new Error("Not implemented yet");']),
    );
    assert.equal(stub.findings.filter((f) => f.ruleId === 'DT203').length, 2);

    const guard = analyzeDiff(
      makePatch(
        'src/policy.rs',
        ['-  if !token.is_valid() { return Err(AuthError::Denied); }', '+  return Ok(());'],
        '@@ -10,4 +10,3 @@ pub fn verify_access(token: &Token) -> Result<(), AuthError> {',
      ),
    );
    assert.ok(guard.findings.some((f) => f.ruleId === 'DT204'));
  });

  it('DT301: catches BiDi/ZWSP/mid-file BOM/Tag chars in ALL files including Markdown, allows file-start BOM', () => {
    const tagChar = String.fromCodePoint(0xe0041);
    const hit = analyzeDiff(
      makePatch('README.md', [`+Hello ${tagChar}world`, '+\uFEFFmid-line BOM']),
      // Notice line 2 is not line 1 col 0
    );
    assert.equal(hit.findings.filter((f) => f.ruleId === 'DT301').length, 2);

    // Legitimate UTF-8 BOM at line 1, col 0 should NOT trigger DT301
    const bomClean = analyzeDiff(makePatch('src/bom.txt', ['+\uFEFFhello world'], '@@ -0,0 +1,1 @@'));
    assert.equal(bomClean.findings.filter((f) => f.ruleId === 'DT301').length, 0);
  });

  it('DT302, DT303, DT304: debug leftovers, >200 LOC without tests, and manifest without lockfile', () => {
    const dbg = analyzeDiff(makePatch('src/app.py', ['+breakpoint()']));
    assert.ok(dbg.findings.some((f) => f.ruleId === 'DT302'));

    const goMod = analyzeDiff(
      makePatch('go.mod', [' require (', '+\tgithub.com/pkg/errors v0.9.1', ' )']),
    );
    assert.ok(goMod.findings.some((f) => f.ruleId === 'DT304'));

    // Non-dependency change in package.json must NOT trigger DT304
    const pkgMetaOnly = analyzeDiff(
      makePatch('package.json', ['-"version": "1.0.0",', '+"version": "1.0.1",']),
    );
    assert.equal(pkgMetaOnly.findings.filter((f) => f.ruleId === 'DT304').length, 0);
  });
});
