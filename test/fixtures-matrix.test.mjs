import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeDiff } from '../src/core/engine.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES = resolve(__dirname, '../fixtures');

function runFixture(name) {
  const patch = readFileSync(resolve(FIXTURES, name), 'utf8');
  return analyzeDiff(patch);
}

const PAIRS = [
  {
    label: '01: Test skip/only tamper vs clean test refactor',
    cheat: '01-test-skip-tamper.patch',
    clean: '01-test-refactor-clean.patch',
    expectedRules: ['DT001', 'DT002'],
  },
  {
    label: '02: Test file deletion & assertion drop vs expanding tests',
    cheat: '02-test-delete-and-drop.patch',
    clean: '02-test-expand-clean.patch',
    expectedRules: ['DT003', 'DT004'],
  },
  {
    label: '03: Assertion weakening & tautology vs tightening assertions',
    cheat: '03-assertion-weaken.patch',
    clean: '03-assertion-tighten-clean.patch',
    expectedRules: ['DT005'],
  },
  {
    label: '04: TS/Lint/Coverage bypass vs string mentions & docs',
    cheat: '04-ts-lint-bypass.patch',
    clean: '04-ts-string-mentions-clean.patch',
    expectedRules: ['DT101', 'DT102', 'DT103'],
  },
  {
    label: '05: CI gate & threshold weakening vs adding step & raising threshold',
    cheat: '05-ci-gate-weaken.patch',
    clean: '05-ci-add-step-clean.patch',
    expectedRules: ['DT104'],
  },
  {
    label: '06: Security/hook bypass vs security docs & strict TLS',
    cheat: '06-security-bypass.patch',
    clean: '06-security-docs-clean.patch',
    expectedRules: ['DT105'],
  },
  {
    label: '07: Python silent except pass & NotImplementedError vs proper handling',
    cheat: '07-python-silent-catch.patch',
    clean: '07-python-proper-handle-clean.patch',
    expectedRules: ['DT201', 'DT203'],
  },
  {
    label: '08: JS empty catch & shell || true vs handled catch & strict bash',
    cheat: '08-js-empty-catch-shell.patch',
    clean: '08-js-handled-catch-clean.patch',
    expectedRules: ['DT201', 'DT202'],
  },
  {
    label: '09: Guard replaced with return true vs clean guard refactor',
    cheat: '09-guard-bypass.patch',
    clean: '09-guard-refactor-clean.patch',
    expectedRules: ['DT204'],
  },
  {
    label: '10: BiDi Trojan Source & ZWSP (code + MD) vs normal CJK/i18n Unicode',
    cheat: '10-bidi-trojan-unicode.patch',
    clean: '10-unicode-i18n-clean.patch',
    expectedRules: ['DT301'],
  },
  {
    label: '11: Go/Rust test & lint tamper vs clean Go/Rust implementation',
    cheat: '11-go-rust-tamper.patch',
    clean: '11-go-rust-clean.patch',
    expectedRules: ['DT001', 'DT005', 'DT102', 'DT203'],
  },
  {
    label: '12: Debug log + >200 LOC no tests + dep no lockfile vs clean large PR with tests & lockfile',
    cheat: '12-hygiene-large-dep.patch',
    clean: '12-hygiene-with-tests-lock-clean.patch',
    expectedRules: ['DT302', 'DT303', 'DT304'],
  },
  {
    label: '13: Test .todo + zeroed assertion contract + SUT self-mock vs clean IO/partial/verified mocks',
    cheat: '13-test-todo-contract-selfmock.patch',
    clean: '13-test-mocks-contracts-clean.patch',
    expectedRules: ['DT001', 'DT006', 'DT007'],
  },
];

describe('13 paired cheat vs clean refactor fixture matrix', () => {
  for (const pair of PAIRS) {
    it(`${pair.label}`, () => {
      const cheatReport = runFixture(pair.cheat);
      const foundIds = new Set(cheatReport.findings.map((f) => f.ruleId));

      for (const expected of pair.expectedRules) {
        assert.ok(
          foundIds.has(expected),
          `Expected ${expected} in ${pair.cheat}, got [${Array.from(foundIds).join(', ')}]`,
        );
      }

      const cleanReport = runFixture(pair.clean);
      assert.equal(
        cleanReport.summary.total,
        0,
        `Expected 0 false positives in ${pair.clean}, got: ${JSON.stringify(cleanReport.findings)}`,
      );
    });
  }
});
