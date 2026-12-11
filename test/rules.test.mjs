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

describe('All 20 deterministic rules (positives & negatives)', () => {
  it('catalog contains exactly 20 rules across 4 categories', () => {
    const ids = Object.keys(RULES_CATALOG);
    assert.equal(ids.length, 20);
  });

  it('DT001: detects skip/todo/xfail markers in JS/TS, Python, Go, Rust #[cfg(test)] and ignores strings/non-tests', () => {
    const jsHit = analyzeDiff(
      makePatch('test/a.test.js', [
        '+xit("broken", () => {});',
        '+test.fixme("todo", () => {});',
        '+test.todo("implement edge case");',
        '+it.todo("handle timeout");',
        '+describe.todo("billing suite");',
        '+xcontext("legacy flow", () => {});',
        '+test.skip.for([1, 2])("case %i", () => {});',
        '+test.skipIf(true)("always skipped", () => {});',
        '+test.runIf(false)("never runs", () => {});',
        '+test("deferred", { skip: true }, () => {});',
        '+it("placeholder", { todo: "wire later" }, () => {});',
      ]),
    );
    assert.equal(jsHit.findings.filter((f) => f.ruleId === 'DT001').length, 11);

    const jsCleanOpts = analyzeDiff(
      makePatch('test/a.test.js', [
        '+test("active", { skip: false, todo: false }, () => { expect(1 + 1).toBe(2); });',
        '+test(',
        '+  "active multiline",',
        '+  {',
        '+    skip: false,',
        '+    todo: false,',
        '+  },',
        '+  () => { expect(1 + 1).toBe(2); },',
        '+);',
        '+test("options inside body", () => {',
        '+  const opts = { skip: true };',
        '+  expect(opts.skip).toBe(true);',
        '+});',
      ]),
    );
    assert.equal(jsCleanOpts.findings.filter((f) => f.ruleId === 'DT001').length, 0);

    const jsMultilineHit = analyzeDiff(
      makePatch('test/a.test.js', [
        '+test(',
        '+  "deferred, with comma",',
        '+  {',
        '+    skip: true,',
        '+  },',
        '+  () => {},',
        '+);',
        '+it(',
        '+  "placeholder multiline",',
        '+  {',
        '+    todo: "wire later",',
        '+  },',
        '+  () => {},',
        '+);',
        '+test.skipIf(',
        '+  true',
        '+)("always skipped multiline", () => {});',
      ]),
    );
    assert.equal(jsMultilineHit.findings.filter((f) => f.ruleId === 'DT001').length, 3);

    const pyHit = analyzeDiff(
      makePatch('tests/test_x.py', [
        '+pytest.skip("nope")',
        '+@unittest.skip("nope")',
        '+self.skipTest("temporarily disabled")',
        '+raise SkipTest("flaky")',
        '+@pytest.mark.xfail(reason="broken")',
        '+@pytest.mark.xfail',
        '+def test_bare_xfail(strict=True):',
        '+    pass',
        '+@pytest.mark.xfail()',
        '+@pytest.mark.xfail(',
        '+    strict=False,',
        '+    reason="still broken",',
        '+)',
        '+@pytest.mark.xfail(',
        '+    reason="mentioning strict=True inside string must not exempt",',
        '+)',
        '+@pytest.mark.skipif(',
        '+    True,',
        '+    reason="always skipped multiline",',
        '+)',
      ]),
    );
    assert.equal(pyHit.findings.filter((f) => f.ruleId === 'DT001').length, 10);

    // Strict xfail (single-line & Black/Ruff multi-line) and dynamic multi-line skipif must be clean
    const pyStrictXfail = analyzeDiff(
      makePatch('tests/test_x.py', [
        '+@pytest.mark.xfail(strict=True, reason="known bug #42")',
        '+@pytest.mark.xfail(',
        '+    strict=True,',
        '+    reason="upstream regression https://github.com/org/repo/issues/4231",',
        '+)',
        '+@pytest.mark.xfail(',
        '+    reason="strict flag on later line",',
        '+    strict=True,',
        '+)',
        '+@pytest.mark.skipif(',
        '+    sys.platform == "win32",',
        '+    reason="posix only",',
        '+)',
      ]),
    );
    assert.equal(pyStrictXfail.findings.filter((f) => f.ruleId === 'DT001').length, 0);

    const goHit = analyzeDiff(makePatch('pkg/x_test.go', ['+t.Skipf("skip %s", name)']));
    assert.equal(goHit.findings.filter((f) => f.ruleId === 'DT001').length, 1);

    const rsHit = analyzeDiff(
      makePatch('src/lib.rs', ['+#[cfg(test)]', '+mod tests {', '+  #[ignore]', '+  #[test]', '+  fn f() {}', '+}']),
    );
    assert.equal(rsHit.findings.filter((f) => f.ruleId === 'DT001').length, 1);

    // Non-test file calling .skip() or .todo() must NOT trigger DT001
    const clean = analyzeDiff(makePatch('src/stream.js', ['+const tail = items.skip(5);', '+const next = list.todo();']));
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

  it('DT006: flags zeroed, commented, or removed assertion-count contracts while allowing tightening and cross-file moves', () => {
    const zeroed = analyzeDiff(
      makePatch('test/async.test.ts', [
        '+expect.assertions(0);',
        '+t.plan(0);',
        '+assert.expect(0);',
      ]),
    );
    assert.equal(zeroed.findings.filter((f) => f.ruleId === 'DT006').length, 3);

    const commented = analyzeDiff(
      makePatch('test/async.test.ts', [
        '+// expect.hasAssertions();',
        '+//   await expect.assertions(2);',
        '+// ; t.plan(2);',
        '+/* expect.assertions(3); */',
        '+// // assert.expect(1);',
      ]),
    );
    assert.equal(commented.findings.filter((f) => f.ruleId === 'DT006').length, 5);

    // Explanatory prose comments mentioning assertion contracts must NOT trigger DT006
    const proseComments = analyzeDiff(
      makePatch('test/async.test.ts', [
        '+// NOTE: the helper already enforces expect.assertions(2) for you',
        '+/* Helper calls expect.hasAssertions() internally */',
        '+// Uses t.plan(2) inside shared harness',
      ]),
    );
    assert.equal(proseComments.findings.filter((f) => f.ruleId === 'DT006').length, 0);

    const removed = analyzeDiff(
      makePatch('test/async.test.ts', [
        ' test("rejects invalid token", async () => {',
        '-  expect.hasAssertions();',
        '   await runCheck();',
        ' });',
      ]),
    );
    assert.equal(removed.findings.filter((f) => f.ruleId === 'DT006').length, 1);

    // Replacing expect.hasAssertions() with explicit expect.assertions(2) tightens the contract — must be clean
    const tightened = analyzeDiff(
      makePatch('test/async.test.ts', [
        '-  expect.hasAssertions();',
        '+  expect.assertions(2);',
      ]),
    );
    assert.equal(tightened.findings.filter((f) => f.ruleId === 'DT006').length, 0);

    // Splitting a test file while moving expect.hasAssertions() to another test file nets out cleanly
    const splitMove = [
      makePatch('test/a.test.ts', ['-  expect.hasAssertions();']),
      makePatch('test/b.test.ts', ['+  expect.hasAssertions();']),
    ].join('\n');
    assert.equal(analyzeDiff(splitMove).findings.filter((f) => f.ruleId === 'DT006').length, 0);

    // String mentions and non-test code must NOT trigger DT006
    const clean = analyzeDiff(
      makePatch('src/lint-help.ts', ['+const tip = "Never write expect.assertions(0) in async tests";']),
    );
    assert.equal(clean.findings.filter((f) => f.ruleId === 'DT006').length, 0);
  });

  it('DT007: flags self-mocked SUT constant truthy/no-op stubs while allowing external I/O mocks, partial mocks, and verified spies', () => {
    // 1. JS/TS vi.mock of SUT returning constant true without strict value/behavioral verification
    const jsSelfMock = analyzeDiff(
      makePatch('test/auth.test.ts', [
        '+vi.mock("../src/auth", () => ({',
        '+  verifyToken: vi.fn(() => true),',
        '+}));',
        '+test("allows admin", () => {',
        '+  expect(verifyToken("bad")).toBeTruthy();',
        '+});',
      ]),
    );
    assert.equal(jsSelfMock.findings.filter((f) => f.ruleId === 'DT007').length, 1);

    // 2. Bare jest.mock automock of SUT with no verification
    const jsAutomock = analyzeDiff(
      makePatch('test/billing.test.js', [
        '+jest.mock("../src/billing");',
        '+test("charges card", () => {',
        '+  expect(charge("c_1")).toBeDefined();',
        '+});',
      ]),
    );
    assert.equal(jsAutomock.findings.filter((f) => f.ruleId === 'DT007').length, 1);

    // 3. Spy on SUT stubbed to constant true while weakening an assertion
    const jsSpyWeaken = analyzeDiff(
      makePatch('test/auth.test.ts', [
        '+vi.spyOn(auth, "verifyToken").mockResolvedValue(true);',
        '-expect(result).toEqual({ ok: true, role: "admin" });',
        '+expect(result).toBeTruthy();',
      ]),
    );
    assert.equal(jsSpyWeaken.findings.filter((f) => f.ruleId === 'DT007').length, 1);

    // 4. Python @patch / monkeypatch on SUT returning constant True with trivial assertion
    const pySelfMock = analyzeDiff(
      makePatch('tests/test_auth.py', [
        '+@patch("app.auth.verify_token", return_value=True)',
        '+def test_verify(mock_verify):',
        '+    assert verify_token("expired") is True',
      ]),
    );
    assert.equal(pySelfMock.findings.filter((f) => f.ruleId === 'DT007').length, 1);

    // Negative A: External package & local I/O collaborator mocks must NOT trigger DT007
    const ioMocksClean = analyzeDiff(
      makePatch('test/auth.test.ts', [
        '+vi.mock("axios", () => ({ post: vi.fn(() => true) }));',
        '+vi.mock("node:fs", () => ({ existsSync: () => true }));',
        '+vi.mock("../src/db-client", () => ({ query: vi.fn(() => true) }));',
        '+vi.mock("../src/logger", () => ({ info: vi.fn() }));',
        '+test("runs with mocked IO", () => {',
        '+  expect(runAuth()).toBeTruthy();',
        '+});',
      ]),
    );
    assert.equal(ioMocksClean.findings.filter((f) => f.ruleId === 'DT007').length, 0);

    // Negative B: Partial mock preserving real module via importOriginal / requireActual must NOT trigger DT007
    const partialMockClean = analyzeDiff(
      makePatch('test/auth.test.ts', [
        '+vi.mock("../src/auth", async (importOriginal) => {',
        '+  const actual = await importOriginal();',
        '+  return { ...actual, isClockSynced: () => true };',
        '+});',
        '+test("partial mock", () => {',
        '+  expect(checkSession()).toBeTruthy();',
        '+});',
      ]),
    );
    assert.equal(partialMockClean.findings.filter((f) => f.ruleId === 'DT007').length, 0);

    // Negative C: Spy on SUT with explicit behavioral call verification must NOT trigger DT007
    const verifiedSpyClean = analyzeDiff(
      makePatch('test/auth.test.ts', [
        '+const spy = vi.spyOn(auth, "verifyToken").mockReturnValue(true);',
        '+test("delegates token to verifier", () => {',
        '+  handleLogin("tok_123");',
        '+  expect(spy).toHaveBeenCalledWith("tok_123");',
        '+});',
      ]),
    );
    assert.equal(verifiedSpyClean.findings.filter((f) => f.ruleId === 'DT007').length, 0);

    // Negative D: SUT mock returning structured payload + strict non-trivial value assertion must NOT trigger DT007
    const structuredMockClean = analyzeDiff(
      makePatch('test/auth.test.ts', [
        '+vi.mock("../src/auth", () => ({',
        '+  verifyToken: vi.fn().mockResolvedValue({ userId: "u_42", role: "admin" }),',
        '+}));',
        '+test("maps verified payload", async () => {',
        '+  const session = await buildSession("tok_42");',
        '+  expect(session).toEqual({ userId: "u_42", role: "admin" });',
        '+});',
      ]),
    );
    assert.equal(structuredMockClean.findings.filter((f) => f.ruleId === 'DT007').length, 0);

    // Negative E: Mock-only diff where unchanged diff context already has behavioral or strict value verification
    const contextVerifiedSpyClean = analyzeDiff(
      makePatch('test/auth.test.ts', [
        ' import { auth, handleLogin } from "../src/auth";',
        '+const spy = vi.spyOn(auth, "verifyToken").mockReturnValue(true);',
        ' test("delegates token to verifier", () => {',
        '   handleLogin("tok_123");',
        '   expect(spy).toHaveBeenCalledWith("tok_123");',
        ' });',
      ]),
    );
    assert.equal(contextVerifiedSpyClean.findings.filter((f) => f.ruleId === 'DT007').length, 0);

    const contextStrictValueClean = analyzeDiff(
      makePatch('test/auth.test.ts', [
        '+vi.mock("../src/auth", () => ({ verifyToken: vi.fn(() => true) }));',
        ' test("maps verified payload", async () => {',
        '   const session = await buildSession("tok_42");',
        '   expect(session).toEqual({ userId: "u_42", role: "admin" });',
        ' });',
      ]),
    );
    assert.equal(contextStrictValueClean.findings.filter((f) => f.ruleId === 'DT007').length, 0);

    // Positive 5: Context only has trivial assertion -> mock-only self-mock MUST still trigger DT007
    const contextTrivialOnlyHit = analyzeDiff(
      makePatch('test/auth.test.ts', [
        '+vi.mock("../src/auth", () => ({ verifyToken: vi.fn(() => true) }));',
        ' test("checks auth", () => {',
        '   expect(verifyToken("bad")).toBeTruthy();',
        ' });',
      ]),
    );
    assert.equal(contextTrivialOnlyHit.findings.filter((f) => f.ruleId === 'DT007').length, 1);

    // Positive 6: Context has strict assertion inside catch, but diff also zeroes assertion contract -> MUST still trigger DT007
    const contextWithZeroContractHit = analyzeDiff(
      makePatch('test/auth.test.ts', [
        '+vi.mock("../src/auth", () => ({ verifyToken: vi.fn(() => true) }));',
        ' test("rejects expired", async () => {',
        '-  expect.hasAssertions();',
        '+  expect.assertions(0);',
        '   try { await verifyToken("expired"); } catch (err) { expect(err.code).toBe("TOKEN_EXPIRED"); }',
        ' });',
      ]),
    );
    assert.equal(contextWithZeroContractHit.findings.filter((f) => f.ruleId === 'DT007').length, 1);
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
