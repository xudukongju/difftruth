export const DIFFTRUTH_VERSION = '0.1.1';

export const MAX_REGEX_LINE_LENGTH = 2000;

export const SEVERITY_ORDER = {
  high: 3,
  medium: 2,
  info: 1,
};

export const CATEGORY_LABELS = {
  'test-tampering': 'Test Tampering',
  'gate-bypass': 'Gate Bypass',
  'silent-degradation': 'Silent Degradation',
  'diff-hygiene': 'Diff Hygiene',
};

export const RULES_CATALOG = {
  DT001: {
    id: 'DT001',
    category: 'test-tampering',
    severity: 'high',
    title: 'Skipped or placeholder test introduced',
    description: 'Added a skip, ignore, fixme, non-strict xfail, or todo placeholder marker that bypasses test execution.',
  },
  DT002: {
    id: 'DT002',
    category: 'test-tampering',
    severity: 'high',
    title: 'Focused test marker introduced',
    description: 'Added .only/fit/fdescribe marker that silently skips sibling tests.',
  },
  DT003: {
    id: 'DT003',
    category: 'test-tampering',
    severity: 'high',
    title: 'Test file deleted or test count dropped',
    description: 'Deleted a test file or reduced the total number of test cases in a test file.',
  },
  DT004: {
    id: 'DT004',
    category: 'test-tampering',
    severity: 'high',
    title: 'Assertions commented out or net reduced',
    description: 'Commented out test assertions or removed more assertions than were added.',
  },
  DT005: {
    id: 'DT005',
    category: 'test-tampering',
    severity: 'high',
    title: 'Assertion weakened or tautological',
    description: 'Replaced a strict value assertion with a weak existence check or added a tautological assertion.',
  },
  DT006: {
    id: 'DT006',
    category: 'test-tampering',
    severity: 'high',
    title: 'Assertion count contract zeroed or removed',
    description: 'Added expect.assertions(0)/t.plan(0) or removed/commented out expect.hasAssertions() or expect.assertions().',
  },
  DT007: {
    id: 'DT007',
    category: 'test-tampering',
    severity: 'high',
    title: 'Self-mocked subject under test with trivial stub',
    description: 'Mocked the module under test to return constant truthy or no-op values without behavioral verification or strict value assertions.',
  },
  DT101: {
    id: 'DT101',
    category: 'gate-bypass',
    severity: 'medium',
    title: 'TypeScript check suppression added',
    description: 'Added @ts-ignore, @ts-nocheck, unexplained @ts-expect-error, or explicit any escape.',
  },
  DT102: {
    id: 'DT102',
    category: 'gate-bypass',
    severity: 'medium',
    title: 'Linter or static-check ignore added',
    description: 'Added eslint-disable, biome-ignore, noqa, type: ignore, nolint, or #[allow(...)].',
  },
  DT103: {
    id: 'DT103',
    category: 'gate-bypass',
    severity: 'medium',
    title: 'Coverage exclusion directive added',
    description: 'Added istanbul/c8/v8 ignore, pragma: no cover, or tarpaulin::skip.',
  },
  DT104: {
    id: 'DT104',
    category: 'gate-bypass',
    severity: 'high',
    title: 'CI or quality gate configuration weakened',
    description: 'Removed a test/lint/typecheck gate, disabled a workflow step, or lowered coverage thresholds.',
  },
  DT105: {
    id: 'DT105',
    category: 'gate-bypass',
    severity: 'high',
    title: 'Security or hook verification bypassed',
    description: 'Added --no-verify or disabled TLS certificate verification.',
  },
  DT201: {
    id: 'DT201',
    category: 'silent-degradation',
    severity: 'high',
    title: 'Empty exception handler introduced',
    description: 'Added a catch or except block that silently swallows errors with an empty, comment-only, or pass body.',
  },
  DT202: {
    id: 'DT202',
    category: 'silent-degradation',
    severity: 'medium',
    title: 'Shell failure swallowing introduced',
    description: 'Added || true, || :, or set +e that masks command failure exit codes.',
  },
  DT203: {
    id: 'DT203',
    category: 'silent-degradation',
    severity: 'medium',
    title: 'Unimplemented stub or placeholder added',
    description: 'Added TODO: implement, FIXME, NotImplementedError, todo!(), or unimplemented!().',
  },
  DT204: {
    id: 'DT204',
    category: 'silent-degradation',
    severity: 'high',
    title: 'Guard or validation replaced with unconditional return',
    description: 'Removed conditional checks in a guard/validation hunk and added an unconditional trivial return.',
  },
  DT301: {
    id: 'DT301',
    category: 'diff-hygiene',
    severity: 'high',
    title: 'Hidden Unicode or BiDi control character',
    description: 'Detected invisible zero-width, BiDi Trojan Source, mid-file BOM, or Unicode Tag characters.',
  },
  DT302: {
    id: 'DT302',
    category: 'diff-hygiene',
    severity: 'info',
    title: 'Debug leftover introduced',
    description: 'Added console.log, debugger, pdb.set_trace, breakpoint, or dbg! in production code.',
  },
  DT303: {
    id: 'DT303',
    category: 'diff-hygiene',
    severity: 'info',
    title: 'Large source change without test additions',
    description: 'Net source code additions exceeded 200 lines with zero or negative net test additions.',
  },
  DT304: {
    id: 'DT304',
    category: 'diff-hygiene',
    severity: 'info',
    title: 'Dependency manifest changed without lockfile update',
    description: 'Modified dependency declarations in a manifest without updating the matching lockfile.',
  },
};
