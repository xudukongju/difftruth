# difftruth

**English** · [简体中文](README.zh-CN.md)

[![CI](https://github.com/xudukongju/difftruth/actions/workflows/ci.yml/badge.svg)](https://github.com/xudukongju/difftruth/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)

**Zero-API-key, 100% local deterministic static-forensics X-Ray for GitHub PRs and `git diff`.**

`difftruth` catches test tampering, quality-gate bypasses, silent error swallowing, and hidden Unicode / BiDi Trojan Source attacks across JavaScript/TypeScript, Python, Go, Rust, Shell, and CI YAML — running identically as a Chrome/Edge/Firefox MV3 extension and a zero-dependency Node CLI & Claude Code / Git hook.

![difftruth running on GitHub PR Files changed in light mode](docs/preview-pr-light.png)

<details>
<summary>View dark mode screenshot (GitHub Dark + Flagged only filter)</summary>

![difftruth running on GitHub PR Files changed in dark mode](docs/preview-pr-dark.png)

</details>

## Why difftruth

- **Zero API keys, zero telemetry, zero network calls**: every rule executes locally in deterministic linear time without sending private diffs to any LLM API or requiring a GitHub token.
- **Zero runtime dependencies & reproducible extension build**: pure Node.js ESM (`>=20.0.0`, `dependencies: {}`) with a plain, readable extension assembler (`scripts/build-extension.mjs`) and deterministic zip packager (`scripts/pack-extension.mjs`) for straightforward Chrome Web Store, Microsoft Edge Add-ons, and Firefox AMO review.
- **High signal, low noise**: uses a cross-line lexer state machine to ignore keywords inside single- and multi-line strings (JS templates, Python triple quotes, Go/Rust raw strings) and block/JSDoc comments, balances cross-file test splits before flagging net drops, grades Unicode `DT301` without false-flagging Emoji ZWJ or Persian/Arabic/Indic ZWNJ, and skips code regexes on lines >2,000 chars (anti-ReDoS). `high` rules gate CI/hooks by default (`--fail-on high`); `medium` rules serve as high-recall review cues.

## Quick Start

### Browser Extension (Chrome / Edge / Firefox MV3)

Download the pre-packaged archive from [GitHub Releases](https://github.com/xudukongju/difftruth/releases), or build locally in one command:

```bash
git clone https://github.com/xudukongju/difftruth.git
cd difftruth
npm run build:ext
npm run pack:ext
```

- **Chrome / Edge**: open `chrome://extensions` (or `edge://extensions`), enable Developer Mode, and load unpacked `dist/extension-chrome/` (or upload `dist/difftruth-chrome-v0.1.1.zip`).
- **Firefox**: open `about:debugging#/runtime/this-firefox` and load `dist/extension-firefox/manifest.json` (or `dist/difftruth-firefox-v0.1.1.zip`).
- **On-page controls**: `[` (previous finding), `]` (next finding, never steals focus from inputs), `Flagged only` filter, and one-click `Copy Markdown` with exact `file:line` review evidence.

### CLI & Offline Audit Report

Run directly from a clone (or via `npx difftruth` once published to npm):

```bash
# Check unstaged git diff (or include untracked new files, or target another repo with --cwd)
node ./bin/difftruth.mjs check
node ./bin/difftruth.mjs check --include-untracked --cwd /path/to/repo

# Check staged changes or compare against a base branch
node ./bin/difftruth.mjs check --staged
node ./bin/difftruth.mjs check --base main --format md

# Inspect a patch file or stdin (up to 16 MiB), emit SARIF 2.1.0 for CI
node ./bin/difftruth.mjs check --file changes.patch --format sarif --fail-on high

# Generate an offline, zero-script HTML audit report (best-effort secret & home-path redaction)
node ./bin/difftruth.mjs report --staged --out difftruth-report.html
```

### Claude Code / Codex & Git Hooks

```bash
# Block agent completion when high-severity integrity issues exist (exits 2 + block JSON)
node ./bin/difftruth.mjs hook --mode claude-stop

# Run as a git pre-commit gate on staged changes
node ./bin/difftruth.mjs hook --mode git-pre-commit
```

## Deterministic Ruleset (20 Rules)

| Rule | Severity | Category | What It Catches |
| --- | --- | --- | --- |
| `DT001` | High | Test Tampering | Added `.skip(`, `.todo(`, `xit(`, `xdescribe(`, `xcontext(`, `test.fixme(`, `skipIf(true)`/`runIf(false)`, `node:test` `{ skip / todo }`, `@pytest.mark.skip`, `@pytest.mark.skipif(True, ...)`, non-strict `@pytest.mark.xfail`, `pytest.skip(`, `self.skipTest(`, `@unittest.skip*`, `t.Skip*`, `#[ignore]` |
| `DT002` | High | Test Tampering | Added `.only(`, `fit(`, `fdescribe(` focused test markers |
| `DT003` | High | Test Tampering | Deleted test files or net reduction in test cases across the diff (`removed > added`) |
| `DT004` | High | Test Tampering | Commented-out assertions or net reduction in assertions across the diff (`removed > added`) |
| `DT005` | High | Test Tampering | Assertion weakening (`toBe`/`toEqual` -> `toBeDefined`/`toBeTruthy`/`expect.anything()`/`expect.any()`) or tautological assertions (`expect(true).toBe(true)`, `assert True`, `assert_eq!(true, true)`) |
| `DT006` | High | Test Tampering | Zeroed (`expect.assertions(0)`, `t.plan(0)`, `assert.expect(0)`), commented-out, or removed (`expect.hasAssertions()`, `expect.assertions(N)`) assertion-count contracts without replacement |
| `DT007` | High | Test Tampering | Self-mocked subject under test (`vi.mock`/`jest.mock`/`vi.spyOn`/`@patch`/`monkeypatch`) returning constant truthy or no-op stubs without behavioral call checks or strict value assertions (excludes external I/O mocks and partial `importOriginal`/`requireActual` mocks) |
| `DT101` | Medium | Gate Bypass | `@ts-ignore`, `@ts-nocheck`, unexplained `@ts-expect-error`, `as any` / `: any` |
| `DT102` | Medium | Gate Bypass | `eslint-disable`, `biome-ignore`, `# noqa`, `# type: ignore`, `//nolint`, `#[allow(...)]` |
| `DT103` | Medium | Gate Bypass | `istanbul ignore`, `c8 ignore`, `v8 ignore`, `pragma: no cover`, `tarpaulin::skip` |
| `DT104` | High | Gate Bypass | CI/config weakening: `continue-on-error: true`, `if: false`, removed test/lint CI steps, lowered coverage thresholds (incl. JSON & cross-hunk), `skipTests` |
| `DT105` | High | Gate Bypass | `--no-verify`, `rejectUnauthorized: false`, `verify=False`, `NODE_TLS_REJECT_UNAUTHORIZED=0`, `InsecureSkipVerify: true` |
| `DT201` | High | Silent Degradation | Single- or multi-line empty, comment-only, or no-op (`void 0`, `;`) `catch {}` or Python `except: pass` / `...` |
| `DT202` | Medium | Silent Degradation | Shell failure swallowing (`|| true`, `|| :`, `2>/dev/null || true`, `set +e`) |
| `DT203` | Medium | Silent Degradation | `TODO: implement`, `FIXME`, `throw new Error("not implemented")`, `raise NotImplementedError`, `todo!()`, `unimplemented!()` |
| `DT204` | High | Silent Degradation | Guard/auth/validation hunk with conditional checks removed and replaced by unconditional `return true`/`null`/`None`/`Ok(())` |
| `DT301` | High / Med | Diff Hygiene | Hidden Unicode / BiDi Trojan Source (`U+202A..U+202E`, `U+2066..U+2069`, `U+200B`, `U+2060`, mid-file `U+FEFF`, Tags `U+E0000..U+E007F` as High; isolated `U+200C..U+200F` in code identifiers as Medium; allows Emoji ZWJ & Persian/Arabic/Indic ZWNJ) |
| `DT302` | Info | Diff Hygiene | Debug leftovers (`console.log`, `debugger`, `pdb.set_trace`, `breakpoint`, `dbg!`) in source files |
| `DT303` | Info | Diff Hygiene | Large source diff (`>200` net lines) with `<=0` net test lines |
| `DT304` | Info | Diff Hygiene | Dependency manifest (`package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`) dependency section changed without matching lockfile update |

## Security, Privacy & Known Limitations

- **Minimal browser footprint**: zero `permissions` and zero broad `host_permissions`; content scripts run only on `https://github.com/*/*/pull/*`, `commit/*`, and `compare/*` with zero `innerHTML`, `eval`, or network calls. See [SECURITY.md](SECURITY.md).
- **Best-effort report redaction**: `difftruth report` masks common credential patterns and home paths, and emits a zero-script HTML file under strict CSP. Review generated reports before sharing outside your team.
- **Deep multi-line string edits**: when an edit falls strictly inside the middle of a long Python docstring or template literal whose opening delimiter lies outside the unified diff context window (`±3` lines), pure-diff static scanning cannot unambiguously prove string state without risking false negatives; use wider diff context (`git diff -U20`) or review the finding directly.

## License

MIT
