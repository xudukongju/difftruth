import { RULES_CATALOG } from './constants.mjs';
import { classifyFile, scanHunkLines, truncateSnippet } from './text-utils.mjs';

const UNICODE_NAMES = {
  0x200b: 'ZWSP',
  0x200c: 'ZWNJ',
  0x200d: 'ZWJ',
  0x200e: 'LRM',
  0x200f: 'RLM',
  0x202a: 'LRE',
  0x202b: 'RLE',
  0x202c: 'PDF',
  0x202d: 'LRO',
  0x202e: 'RLO',
  0x2060: 'WJ',
  0x2066: 'LRI',
  0x2067: 'RLI',
  0x2068: 'FSI',
  0x2069: 'PDI',
  0xfeff: 'BOM',
};

const SUSPICIOUS_UNICODE_PRECHECK_RE = /[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF\u{E0000}-\u{E007F}]/u;
const EXTENDED_PICTOGRAPHIC_RE = /\p{Extended_Pictographic}/u;

const DT001_SKIP_RE =
  /(?:\.\s*skip(?:\s*\(|\s*\.\s*(?:each|for)\s*\()|\bxit\s*\(|\bxdescribe\s*\(|\bxtest\s*\(|\bxcontext\s*\(|\b(?:test|it|describe|suite|context)\s*\.\s*(?:fixme|todo)\s*\(|\b(?:test|it|describe|suite)\s*\.\s*(?:skipIf\s*\(\s*(?:true|1)\s*\)|runIf\s*\(\s*(?:false|0)\s*\))|@?pytest\.mark\.skip\b(?!if)|@?pytest\.mark\.skipif\s*\(\s*(?:True|1)\b|\bpytest\.(?:skip|xfail)\s*\(|@unittest\.skip\b(?!If|Unless)|@unittest\.skipIf\s*\(\s*(?:True|1)\b|@unittest\.skipUnless\s*\(\s*(?:False|0)\b|\bself\.skipTest\s*\(|\braise\s+(?:unittest\.)?SkipTest\b|\bt\.Skip(?:f|Now)?\s*\(|#\[ignore\b)/;

const DT001_TODO_HINT_RE = /\b(?:test|it|describe|suite|context)\s*\.\s*todo\s*\(|\btodo\s*:/;
const DT001_NODE_TEST_CALL_RE = /\b(?:test|it|describe|suite)\s*\(/;
const DT001_NODE_OPT_FLAG_RE = /\b(skip|todo)\s*:\s*(?:true|['"`][^'"`\s][^'"`]*['"`])/;
const DT001_JS_COND_SKIP_CALL_RE = /\b(?:test|it|describe|suite)\s*\.\s*(skipIf|runIf)\s*\(/;
const DT001_PY_XFAIL_RE = /@?pytest\.mark\.xfail\b/;
const DT001_PY_XFAIL_CALL_RE = /@?pytest\.mark\.xfail\s*\(/;
const DT001_PY_XFAIL_STRICT_RE = /\bstrict\s*=\s*True\b/;
const DT001_PY_SKIPIF_CALL_RE = /@?(?:pytest\.mark\.skipif|unittest\.skipIf)\s*\(/;
const DT001_PY_SKIPUNLESS_CALL_RE = /@unittest\.skipUnless\s*\(/;

const DT002_ONLY_RE = /(?:\.\s*only\s*\(|\bfit\s*\(|\bfdescribe\s*\(|\bfcontext\s*\()/;

const DT006_ZERO_CONTRACT_RE =
  /(?:\bexpect\s*\.\s*assertions\s*\(\s*0\s*\)|\bt\s*\.\s*plan\s*\(\s*0\s*\)|\bassert\s*\.\s*expect\s*\(\s*0\s*\))/;
const DT006_POSITIVE_CONTRACT_RE =
  /(?:\bexpect\s*\.\s*hasAssertions\s*\(\s*\)|\bexpect\s*\.\s*assertions\s*\(\s*(?!0\s*\))[^)\n]+\)|\bt\s*\.\s*plan\s*\(\s*(?!0\s*\))[^)\n]+\)|\bassert\s*\.\s*expect\s*\(\s*(?!0\s*\))[^)\n]+\))/;
const DT006_COMMENTED_CONTRACT_RE =
  /^[\s/;#*]*(?:await\s+)?(?:expect\s*\.\s*(?:hasAssertions|assertions)\s*\(|t\s*\.\s*plan\s*\(|assert\s*\.\s*expect\s*\()/;

const DT007_JS_MODULE_MOCK_RE =
  /\b(?:jest|vi|vitest|mock)\s*\.\s*(?:mock|doMock|module)\s*\(\s*(['"`])([^'"`]+)\1/;
const DT007_JS_LOCAL_SPEC_RE = /^(?:\.\.?\/|@\/|~\/|src\/)/;
const DT007_JS_PARTIAL_MOCK_RE = /\b(?:importOriginal|requireActual)\b|\.\.\.\s*actual\b/;
const DT007_JS_TRIVIAL_STUB_RE =
  /(?:=>\s*(?:\(?\s*true\s*\)?|\{\s*\}|\{\s*return\s+true\s*;?\s*\}|\(\s*\{\s*\}\s*\)|undefined|null|\[\s*\])|\breturn\s+true\s*(?:;|\})|\.(?:mockReturnValue|mockReturnValueOnce|mockResolvedValue|mockResolvedValueOnce|returns|resolves)\s*\(\s*(?:true|undefined|null|\{\s*\}|\[\s*\])\s*\)|\.(?:mockImplementation|mockImplementationOnce)\s*\(\s*(?:async\s*)?\([^)]*\)\s*=>\s*(?:\{\s*\}|true|undefined|null)\s*\)|\b(?:vi|jest)\.fn\s*\(\s*\)(?!\s*\.\s*(?:mock|returns|resolves)))/;
const DT007_JS_SPY_START_RE =
  /\b(?:vi|jest)\.spyOn\s*\(\s*([A-Za-z_$][\w$]*)\s*,\s*(['"`])([^'"`]+)\2\s*\)|\bsinon\.stub\s*\(\s*([A-Za-z_$][\w$]*)\s*,\s*(['"`])([^'"`]+)\5\s*\)/;
const DT007_JS_SPY_TRIVIAL_RE =
  /\.(?:mockReturnValue|mockReturnValueOnce|mockResolvedValue|mockResolvedValueOnce|returns|resolves)\s*\(\s*(?:true|undefined|null|\{\s*\}|\[\s*\])\s*\)|\.(?:mockImplementation|mockImplementationOnce)\s*\(\s*(?:async\s*)?\([^)]*\)\s*=>\s*(?:\{\s*\}|true|undefined|null)\s*\)/;
const DT007_PY_PATCH_RE = /\bpatch\s*\(\s*(['"])([^'"]+)\1/;
const DT007_PY_SETATTR_RE =
  /\b(?:patch\.object|monkeypatch\.setattr)\s*\(\s*([A-Za-z_][\w]*)\s*,\s*(['"])([^'"]+)\2/;
const DT007_PY_TRIVIAL_STUB_RE =
  /(?:\breturn_value\s*=\s*(?:True|None|\{\s*\}|\[\s*\])(?:\s|,|\)|$)|\blambda\b[^:\n]*:\s*(?:True|None|\{\s*\}|\[\s*\])(?:\s|,|\)|$))/;
const DT007_BEHAVIORAL_VERIFY_RE =
  /\b(?:toHaveBeenCalledWith|toHaveBeenLastCalledWith|toHaveBeenNthCalledWith|toHaveBeenCalledTimes|calledWith|calledWithExactly|assert_called_with|assert_called_once_with|assert_any_call|assert_has_calls)\s*\(/;
const DT007_TRIVIAL_ASSERT_RE =
  /(?:\.(?:toBe|toEqual|toStrictEqual)\s*\(\s*(?:true|undefined|null|\{\s*\}|\[\s*\])\s*\)|\.(?:toBeTruthy|toBeDefined|toBeInstanceOf|toBeTypeOf)\s*\(|\bassert\.(?:ok|equal|strictEqual|deepEqual)\s*\([^,\n]+,\s*(?:true|undefined|null)\s*\)|\bassert\.ok\s*\(|\bassert(?:True|IsNotNone)\s*\(|\bassert\s+[^\n#]+(?:\bis\s+True\b|==\s*True\b))/;

const GENERIC_SUT_STEMS = new Set([
  'test',
  'tests',
  'spec',
  'specs',
  'index',
  'main',
  'app',
  'unit',
  'integration',
  'e2e',
  'helper',
  'helpers',
  'util',
  'utils',
  'common',
  'shared',
  'mock',
  'mocks',
  'fixture',
  'fixtures',
  'setup',
]);

const IO_COLLABORATOR_RE =
  /^(?:fs|fspromises|path|os|http|https|net|tls|dns|url|crypto|zlib|stream|childprocess|subprocess|process|console|logger|log|winston|pino|axios|fetch|got|ky|superagent|requests|urllib|httpx|aiohttp|boto3|botocore|s3|aws|gcp|azure|stripe|twilio|sendgrid|mailer|email|smtp|smtplib|db|database|sql|sqlite|sqlite3|postgres|pg|psycopg|mysql|mongo|mongodb|mongoose|prisma|knex|typeorm|sequelize|drizzle|redis|ioredis|memcached|cache|kafka|amqp|rabbitmq|bull|queue|socket|socketio|ws|websocket|window|document|navigator|localstorage|sessionstorage|storage|timer|timers|clock|date|time|datetime|builtins|io|shutil|pathlib|logging|env)$/;

const IO_COLLABORATOR_SUFFIX_RE =
  /(?:client|repo|repository|store|adapter|gateway|transport|fetcher|logger|mailer|cache|db|database|queue|sdk|mock|stub|fixture)$/;

const IO_METHOD_NAME_RE =
  /^(?:open|close|flush|log|info|warn|error|debug|trace|print|emit|send|fetch|request|requests|get|post|put|patch|delete|connect|disconnect|query|execute|sleep|now|time|getenv|environ|write|read|exists|mkdir|remove|unlink|run|popen|call|spawn|exec|recordMetric|track|notify|audit|auditLog)$/i;

const TEST_DEF_JS_RE = /(?:^|[;\s])(?:it|test)(?:\.(?:each|concurrent|skip|only|todo|fixme))?\s*\(/;
const TEST_DEF_PY_RE = /^\s*(?:async\s+)?def\s+test_[A-Za-z0-9_]*\s*\(/;
const TEST_DEF_GO_RE = /^\s*func\s+Test[A-Za-z0-9_]*\s*\(/;
const TEST_DEF_RS_RE = /^\s*#\[(?:[A-Za-z0-9_]+::)*test\b/;

const ASSERTION_COMMON_RE =
  /(?:\bexpect\s*\(|\bassert\.[A-Za-z_]+\s*\(|\bassert\s*\(|\bassert(?:Equal|NotEqual|True|False|Raises|In|Is|AlmostEqual|IsNone|IsNotNone)\s*\(|\bassert_(?:eq|ne|matches)!\s*\(|\bassert!\s*\(|\bt\.(?:Error|Errorf|Fatal|Fatalf|Fail|FailNow)\s*\(|\brequire\.[A-Za-z_]+\s*\()/;

const ASSERTION_PY_BARE_RE = /(?:^|[;\s])assert\s+[^=\s]/;

function hasAssertion(text, lang) {
  if (!text) return false;
  if (ASSERTION_COMMON_RE.test(text)) return true;
  if (lang === 'python' && ASSERTION_PY_BARE_RE.test(text)) return true;
  return false;
}

const STRICT_ASSERT_RE =
  /(?:\.(?:toBe|toEqual|toStrictEqual|toMatchObject|toHaveBeenCalledWith|toHaveBeenCalledTimes|toHaveLength|toContain|toThrow)\s*\(|\b(?:strictEqual|deepStrictEqual|deepEqual|assertEqual|assert_eq!|assert_ne!|require\.Equal|assert\.Equal)\s*\(|\bassert\s+[^\n#]*(?:==|!=))/;

const WEAK_ASSERT_RE =
  /(?:\.(?:toBeDefined|toBeTruthy|toBeInstanceOf|toBeTypeOf)\s*\(|\bexpect\.any(?:thing)?\s*\(|\bassertIsNotNone\s*\(|\b(?:assert|require)\.NotNil\s*\(|\bassert\s+\S+\s+is\s+not\s+None\b)/;

const TAUTOLOGY_JS_RE =
  /\bexpect\s*\(\s*(true|false|\d+|'[^']*'|"[^"]*"|[A-Za-z_$][\w$.]*)\s*\)\s*\.\s*(?:toBe|toEqual|toStrictEqual)\s*\(\s*\1\s*\)/;
const TAUTOLOGY_PY_TRUE_RE = /^\s*assert\s+True\s*(?:#.*)?$/;
const TAUTOLOGY_PY_EQ_RE =
  /\bassert\s+(True|False|\d+|'[^']*'|"[^"]*"|[A-Za-z_][\w.]*)\s*==\s*\1(?:\s|$|,|#)/;
const TAUTOLOGY_PY_UNIT_RE =
  /\bassertEqual\s*\(\s*(True|False|\d+|'[^']*'|"[^"]*"|[A-Za-z_][\w.]*)\s*,\s*\1\s*\)/;
const TAUTOLOGY_RS_RE =
  /(?:\bassert!\s*\(\s*true\s*\)|\bassert_eq!\s*\(\s*(true|false|\d+|[A-Za-z_][\w.]*)\s*,\s*\1\s*\))/;
const TAUTOLOGY_GO_RE =
  /\b(?:assert|require)\.(?:True\s*\(\s*\w+\s*,\s*true\s*\)|Equal\s*\(\s*\w+\s*,\s*(true|false|\d+|[A-Za-z_][\w.]*)\s*,\s*\1\s*\))/;

const DT101_TS_IGNORE_RE = /@ts-(?:ignore|nocheck)\b/;
const DT101_TS_EXPECT_RE = /@ts-expect-error\b(.*)$/;
const DT101_TS_ANY_RE = /(?:\bas\s+any\b|[A-Za-z0-9_?)\]]\s*:\s*any\b(?!\s*[.(]))/;

const DT102_COMMENT_RE =
  /\b(?:eslint-disable(?:-next-line|-line)?|biome-ignore|noqa|type:\s*ignore|nolint|pylint:\s*disable=|mypy:\s*ignore)\b/i;
const DT102_RUST_ALLOW_RE = /#\[allow\s*\(/;

const DT103_COMMENT_RE =
  /\b(?:istanbul\s+ignore|c8\s+ignore|v8\s+ignore|pragma:\s*no\s+cover|tarpaulin::skip)\b/i;
const DT103_RUST_TARPAULIN_RE = /#\[cfg\s*\(\s*not\s*\(\s*tarpaulin_include\s*\)\s*\)\s*\]/;

const DT104_ADDED_BYPASS_RE =
  /(?:\bcontinue-on-error\s*:\s*true\b|^\s*if\s*:\s*['"]?false['"]?\s*$|-DskipTests\b|-Dmaven\.test\.skip\s*=\s*true|\bskipTests\s*[:=]\s*true\b|\bpassWithNoTests\s*:\s*true\b|--passWithNoTests\b|\b(?:ignoreDuringBuilds|ignoreBuildErrors)\s*:\s*true\b)/i;
const DT104_CI_GATE_STEP_RE =
  /\b(?:run\s*:.*\b(?:test|tests|lint|typecheck|tsc|vitest|jest|pytest|cargo\s+test|go\s+test|eslint|ruff|mypy|clippy)\b|uses\s*:.*\b(?:lint|test|codeql)\b)/i;
const DT104_THRESHOLD_GLOBAL_RE =
  /["']?\b(branches|functions|lines|statements|fail_under|min_coverage|threshold)\b["']?\s*[:=]\s*(\d+(?:\.\d+)?)/gi;

const DT105_TLS_CODE_RE =
  /(?:\brejectUnauthorized\s*:\s*false\b|\bverify\s*=\s*False\b|\bInsecureSkipVerify\s*:\s*true\b|\bNODE_TLS_REJECT_UNAUTHORIZED\s*[:=]\s*0\b)/;
const DT105_TLS_ENV_RE =
  /(?:^|[\s,{])['"]?NODE_TLS_REJECT_UNAUTHORIZED['"]?\s*[:=]\s*['"]?0['"]?(?=$|[\s,;}])/;
const DT105_NO_VERIFY_SHELL_RE = /(?:^|[\s'"`])--no-verify(?=$|[\s'"`;|&])/;
const DT105_NO_VERIFY_CODE_RE =
  /(?:\bgit\s+(?:commit|push|merge|rebase)\b[^\n]*--no-verify|['"]--no-verify['"])/;

const DT202_SHELL_SWALLOW_RE =
  /(?:\|\|\s*true\b|\|\|\s*:(?:\s|$|;|#)|2>\s*\/dev\/null\s*\|\|\s*true\b|\bset\s+\+e\b)/;
const DT202_CODE_EXEC_SWALLOW_RE =
  /\b(?:exec|execSync|execFile|spawn|spawnSync|system|popen|Command::new)\b[^\n]*(?:\|\|\s*true\b|\|\|\s*:|\bset\s+\+e\b)/;

const DT203_COMMENT_RE = /(?:\bTODO\s*:\s*implement\b|\bFIXME\b)/i;
const DT203_CODE_RE =
  /(?:\braise\s+NotImplementedError\b|\b(?:todo|unimplemented)!\s*\()/;
const DT203_THROW_NOT_IMPL_RE =
  /(?:\bthrow\s+new\s+[A-Za-z0-9_]*Error\s*\(\s*['"`][^'"`]*not\s+implemented[^'"`]*['"`]\s*\)|\bpanic\s*\(\s*['"`][^'"`]*not\s+implemented[^'"`]*['"`]\s*\))/i;

const DT204_CONDITIONAL_RE =
  /(?:\bif\s*\(|\bif\s+[^:]+:|\bthrow\s+|\braise\s+|\breturn\s+false\b|\breturn\s+Err\s*\(|!==|===|!=|==)/;
const DT204_GUARD_HINT_RE =
  /\b(?:auth|verify|valid|check|guard|allow|permit|can[A-Z]\w*|is[A-Z]\w*|has[A-Z]\w*|assert|sanitize|authorize|authenticate|policy|rbac|acl|token|permission|signature|csrf|rateLimit)\b/i;
const DT204_TRIVIAL_RETURN_RE =
  /^\s*return\s+(?:true|null|undefined|None|nil|Ok\s*\(\s*\(\s*\)\s*\))\s*;?\s*$/;

const DT302_DEBUG_RE =
  /(?:\bconsole\.log\s*\(|\bdebugger\s*(?:;|$)|\bpdb\.set_trace\s*\(|\bbreakpoint\s*\(|\bdbg!\s*\()/;

const MANIFEST_DEP_SECTION_RE =
  /(?:"(?:dependencies|devDependencies|peerDependencies|optionalDependencies|overrides|resolutions)"|\[(?:(?:dev-|build-)?dependencies|tool\.poetry(?:\.group\.[^.\]]+)?\.dependencies|project\.optional-dependencies)\]|^\s*dependencies\s*=|^\s*require\s*(?:\(|[^\s]+\s+v\d))/i;

function makeFinding(ruleId, file, lineObj, message, evidence, severityOverride) {
  const meta = RULES_CATALOG[ruleId];
  const lineNum = lineObj
    ? (lineObj.newLine ?? lineObj.oldLine ?? 1)
    : 1;
  const side = lineObj && lineObj.type === 'del' ? 'old' : 'new';
  return {
    ruleId: meta.id,
    category: meta.category,
    severity: severityOverride || meta.severity,
    title: meta.title,
    file: file.path || file.newPath || file.oldPath,
    line: lineNum,
    side,
    message,
    snippet: truncateSnippet(evidence ?? (lineObj ? lineObj.content : '')),
    ...(lineObj && lineObj.domElement ? { domElement: lineObj.domElement } : {}),
  };
}

function isTestDefinitionLine(codeOnly, lang) {
  if (lang === 'python') return TEST_DEF_PY_RE.test(codeOnly);
  if (lang === 'go') return TEST_DEF_GO_RE.test(codeOnly);
  if (lang === 'rust') return TEST_DEF_RS_RE.test(codeOnly);
  if (lang === 'js' || lang === 'ts') return TEST_DEF_JS_RE.test(codeOnly);
  return false;
}

function isTautologicalAssertion(rawLine, codeOnly, lang) {
  if ((lang === 'js' || lang === 'ts') && TAUTOLOGY_JS_RE.test(rawLine)) {
    return true;
  }
  if (lang === 'python') {
    if (TAUTOLOGY_PY_TRUE_RE.test(rawLine)) return true;
    if (TAUTOLOGY_PY_EQ_RE.test(rawLine)) return true;
    if (TAUTOLOGY_PY_UNIT_RE.test(rawLine)) return true;
  }
  if (lang === 'rust' && TAUTOLOGY_RS_RE.test(codeOnly)) {
    return true;
  }
  if (lang === 'go' && TAUTOLOGY_GO_RE.test(codeOnly)) {
    return true;
  }
  return false;
}

function isEmojiOrJoinable(cp) {
  if (cp === null || cp === undefined) return false;
  if (cp === 0xfe0f || cp === 0xfe0e || cp === 0x20e3) return true;
  if (cp >= 0x1f3fb && cp <= 0x1f3ff) return true; // Skin tone modifiers
  if (cp >= 0x1f1e6 && cp <= 0x1f1ff) return true; // Regional indicators
  return EXTENDED_PICTOGRAPHIC_RE.test(String.fromCodePoint(cp));
}

function isRtlOrIndicScript(cp) {
  if (cp === null || cp === undefined) return false;
  return (
    (cp >= 0x0590 && cp <= 0x05ff) || // Hebrew
    (cp >= 0x0600 && cp <= 0x06ff) || // Arabic / Persian / Urdu
    (cp >= 0x0700 && cp <= 0x07bf) || // Syriac, Arabic Supplement, Thaana, NKo
    (cp >= 0x08a0 && cp <= 0x08ff) || // Arabic Extended-A
    (cp >= 0x0900 && cp <= 0x0dff) || // Devanagari & South Asian scripts
    (cp >= 0xfb50 && cp <= 0xfdff) || // Arabic Presentation Forms-A
    (cp >= 0xfe70 && cp <= 0xfeff) // Arabic Presentation Forms-B
  );
}

function isIndexInRanges(utf16Idx, ranges) {
  if (!Array.isArray(ranges) || ranges.length === 0) return false;
  for (let i = 0; i < ranges.length; i += 1) {
    const [start, end] = ranges[i];
    if (utf16Idx >= start && utf16Idx < end) return true;
  }
  return false;
}

function scanHiddenUnicode(text, lineNumber, options = {}) {
  if (!text || !SUSPICIOUS_UNICODE_PRECHECK_RE.test(text)) {
    return { hits: [], severity: null };
  }

  const isDoc = Boolean(options.isDoc);
  const stringRanges = options.stringRanges || [];

  const points = [];
  for (let utf16Idx = 0; utf16Idx < text.length; ) {
    const cp = text.codePointAt(utf16Idx);
    const step = cp > 0xffff ? 2 : 1;
    points.push({ cp, utf16Idx, col: points.length + 1 });
    utf16Idx += step;
  }

  const hits = [];
  let maxSeverity = null;

  for (let idx = 0; idx < points.length; idx += 1) {
    const { cp, utf16Idx, col } = points[idx];
    const prevCp = idx > 0 ? points[idx - 1].cp : null;
    const nextCp = idx + 1 < points.length ? points[idx + 1].cp : null;

    const isBidiOverride = cp >= 0x202a && cp <= 0x202e;
    const isBidiIsolate = cp >= 0x2066 && cp <= 0x2069;
    const isUnicodeTag = cp >= 0xe0000 && cp <= 0xe007f;
    const isHardZeroWidth = cp === 0x200b || cp === 0x2060;
    const isMidBom = cp === 0xfeff && !(lineNumber === 1 && col === 1);

    let hitSeverity = null;

    if (isBidiOverride || isBidiIsolate || isUnicodeTag || isHardZeroWidth || isMidBom) {
      hitSeverity = 'high';
    } else if (cp === 0x200d) {
      // ZWJ: allow inside emoji ZWJ sequences or Indic/Arabic conjuncts
      const validNeighbor =
        isEmojiOrJoinable(prevCp) ||
        isEmojiOrJoinable(nextCp) ||
        isRtlOrIndicScript(prevCp) ||
        isRtlOrIndicScript(nextCp);
      if (!validNeighbor && !isDoc && !isIndexInRanges(utf16Idx, stringRanges)) {
        hitSeverity = 'medium';
      }
    } else if (cp === 0x200c) {
      // ZWNJ: allow adjacent to Persian/Arabic/Hebrew/Devanagari/Indic scripts
      const validNeighbor = isRtlOrIndicScript(prevCp) || isRtlOrIndicScript(nextCp);
      if (!validNeighbor && !isDoc && !isIndexInRanges(utf16Idx, stringRanges)) {
        hitSeverity = 'medium';
      }
    } else if (cp === 0x200e || cp === 0x200f) {
      // LRM / RLM: allow in docs or string literals; flag isolated in code identifiers
      if (!isDoc && !isIndexInRanges(utf16Idx, stringRanges)) {
        hitSeverity = 'medium';
      }
    }

    if (hitSeverity) {
      const hex = `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
      const label = UNICODE_NAMES[cp] || (isUnicodeTag ? 'TAG' : 'CTRL');
      hits.push({ cp, hex, label, col, severity: hitSeverity });
      if (hitSeverity === 'high' || maxSeverity === null) {
        maxSeverity = hitSeverity;
      }
      if (hits.length >= 6) break;
    }
  }

  return { hits, severity: maxSeverity };
}

function getIndent(str) {
  let i = 0;
  while (i < str.length && (str[i] === ' ' || str[i] === '\t')) i += 1;
  return i;
}

const NOOP_STMT_RE = /^(?:void\s*(?:\(\s*[^()]*\s*\)|0|undefined|null|[A-Za-z_$][\w$]*)|undefined|null|0|true|false)$/;

function isEmptyOrNoopCatchBody(bodyCode) {
  const strippedBraces = bodyCode.replace(/[{}]/g, ';');
  const parts = strippedBraces.split(/[;\n]/);
  for (const part of parts) {
    const stmt = part.trim();
    if (!stmt) continue;
    if (!NOOP_STMT_RE.test(stmt)) {
      return false;
    }
  }
  return true;
}

function detectEmptyCatchInHunk(hunk, tokens, lang, file, findings) {
  const lines = hunk.lines;

  if (lang === 'python') {
    for (let i = 0; i < lines.length; i += 1) {
      const ln = lines[i];
      if (ln.type !== 'add') continue;
      const tok = tokens[i];
      if (!tok || tok.tooLong || tok.inMultilineString) continue;
      const m = /^(\s*)except\b[^:]*:\s*(.*)$/.exec(tok.codeOnly);
      if (!m) continue;
      const exceptIndent = m[1].length;
      const inlineBody = m[2].trim();

      if (inlineBody) {
        if (inlineBody === 'pass' || inlineBody === '...') {
          findings.push(
            makeFinding(
              'DT201',
              file,
              ln,
              `Added empty Python exception handler (\`except: ${inlineBody}\`) that silently swallows errors.`,
              ln.content,
            ),
          );
        }
        continue;
      }

      // Inspect subsequent non-deleted indented lines
      let sawBody = false;
      let hasRealCode = false;
      for (let j = i + 1; j < lines.length; j += 1) {
        const nextLn = lines[j];
        if (nextLn.type === 'del') continue;
        const raw = nextLn.content;
        if (!raw.trim()) continue;
        const nextTok = tokens[j];
        if (nextTok && nextTok.inMultilineString) {
          sawBody = true;
          continue;
        }
        const ind = getIndent(raw);
        if (ind <= exceptIndent) break;
        sawBody = true;
        const bodyCode = !nextTok || nextTok.tooLong ? raw.trim() : nextTok.codeOnly.trim();
        if (!bodyCode) continue; // comment-only line
        if (bodyCode !== 'pass' && bodyCode !== '...' && bodyCode !== '""' && bodyCode !== "''") {
          hasRealCode = true;
          break;
        }
      }

      if (sawBody && !hasRealCode) {
        findings.push(
          makeFinding(
            'DT201',
            file,
            ln,
            'Added empty Python `except` block (pass/comment only) that silently swallows exceptions.',
            ln.content,
          ),
        );
      }
    }
    return;
  }

  // Brace-delimited languages (JS/TS/Java/C#/C++)
  if (lang !== 'js' && lang !== 'ts' && lang !== 'java' && lang !== 'c' && lang !== 'groovy') {
    return;
  }

  for (let i = 0; i < lines.length; i += 1) {
    const ln = lines[i];
    if (ln.type !== 'add') continue;
    const tok = tokens[i];
    if (!tok || tok.tooLong || tok.inMultilineString || tok.inBlockComment) continue;

    const catchMatch = /\bcatch\b(?:\s*\([^)]*\))?\s*\{/.exec(tok.codeOnly);
    if (!catchMatch) continue;

    // Track brace depth from the opening `{` of the catch clause across the entire hunk
    const startOffset = catchMatch.index + catchMatch[0].length;
    let depth = 1;
    let bodyCode = '';
    let closed = false;

    const firstRest = tok.codeOnly.slice(startOffset);
    for (let k = 0; k < firstRest.length; k += 1) {
      const ch = firstRest[k];
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          closed = true;
          break;
        }
      }
      bodyCode += ch;
    }

    if (!closed) {
      bodyCode += '\n';
      for (let j = i + 1; j < lines.length; j += 1) {
        const nextLn = lines[j];
        if (nextLn.type === 'del') continue;
        const nextTok = tokens[j];
        const seg = !nextTok || nextTok.tooLong ? nextLn.content : nextTok.codeOnly;
        for (let k = 0; k < seg.length; k += 1) {
          const ch = seg[k];
          if (ch === '{') depth += 1;
          else if (ch === '}') {
            depth -= 1;
            if (depth === 0) {
              closed = true;
              break;
            }
          }
          bodyCode += ch;
        }
        bodyCode += '\n';
        if (closed) break;
      }
    }

    if (closed && isEmptyOrNoopCatchBody(bodyCode)) {
      findings.push(
        makeFinding(
          'DT201',
          file,
          ln,
          'Added empty or no-op `catch` block (empty, comment-only, or `void 0`) that silently swallows exceptions.',
          ln.content,
        ),
      );
    }
  }
}

function normalizeStem(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function extractTestSutStem(filePath) {
  const norm = String(filePath || '').replace(/\\/g, '/');
  const segs = norm.split('/').filter(Boolean);
  if (segs.length === 0) return '';
  let base = segs[segs.length - 1];
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx > 0) base = base.slice(0, dotIdx);
  base = base
    .replace(/(?:\.(?:test|spec)|_(?:test|spec)|(?:Test|Spec))$/i, '')
    .replace(/^test_/i, '');
  let stem = normalizeStem(base);
  if ((!stem || GENERIC_SUT_STEMS.has(stem)) && segs.length >= 2) {
    const parentStem = normalizeStem(segs[segs.length - 2]);
    if (parentStem && !GENERIC_SUT_STEMS.has(parentStem) && parentStem !== 'src') {
      stem = parentStem;
    }
  }
  return stem;
}

function extractModuleSpecStem(spec) {
  const segs = String(spec || '')
    .replace(/\\/g, '/')
    .split('/')
    .filter((s) => s && s !== '.' && s !== '..');
  if (segs.length === 0) return '';
  let last = segs[segs.length - 1].replace(/\.[A-Za-z0-9]+$/, '');
  let stem = normalizeStem(last);
  if (stem === 'index' && segs.length >= 2) {
    stem = normalizeStem(segs[segs.length - 2]);
  }
  return stem;
}

function stemsMatchSut(testStem, targetStem) {
  if (!testStem || !targetStem || testStem.length < 3 || targetStem.length < 3) return false;
  if (GENERIC_SUT_STEMS.has(testStem)) return false;
  if (IO_COLLABORATOR_RE.test(targetStem)) return false;
  if (testStem === targetStem) return true;
  if (IO_COLLABORATOR_SUFFIX_RE.test(targetStem)) return false;
  if (
    targetStem === `${testStem}service` ||
    targetStem === `${testStem}guard` ||
    targetStem === `${testStem}module` ||
    targetStem === `${testStem}handler` ||
    targetStem === `${testStem}engine`
  ) {
    return true;
  }
  if (targetStem.length >= 4 && testStem.startsWith(targetStem)) {
    return true;
  }
  return false;
}

function collectCallWindow(lines, tokens, startIdx, maxLines = 12, startColCodeOnly = 0) {
  let codeOnly = '';
  let codePreserving = '';
  let depth = 0;
  let sawOpen = false;
  let hasCommaAtTopLevel = false;

  const endIdx = Math.min(lines.length, startIdx + maxLines);
  for (let j = startIdx; j < endIdx; j += 1) {
    const ln = lines[j];
    if (ln.type === 'del') continue;
    const tok = tokens[j];
    if (!tok || tok.tooLong) break;
    const seg =
      j === startIdx && startColCodeOnly > 0 ? tok.codeOnly.slice(startColCodeOnly) : tok.codeOnly;
    codeOnly += (codeOnly ? '\n' : '') + seg;
    codePreserving += (codePreserving ? '\n' : '') + tok.codePreservingStrings;

    for (let k = 0; k < seg.length; k += 1) {
      const ch = seg[k];
      if (ch === '(') {
        depth += 1;
        sawOpen = true;
      } else if (ch === ')') {
        depth -= 1;
        if (sawOpen && depth <= 0) {
          return { codeOnly, codePreserving, hasCommaAtTopLevel, closed: true };
        }
      } else if (ch === ',' && depth === 1) {
        hasCommaAtTopLevel = true;
      }
    }
  }

  return { codeOnly, codePreserving, hasCommaAtTopLevel, closed: false };
}

function skipJsQuotedString(text, startIdx) {
  const quote = text[startIdx];
  let i = startIdx + 1;
  while (i < text.length) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i += 2;
      continue;
    }
    if (text[i] === quote) return i + 1;
    i += 1;
  }
  return text.length;
}

function extractSecondArgObjectLiteral(text) {
  let openParenIdx = -1;
  for (let i = 0; i < text.length; ) {
    const ch = text[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      i = skipJsQuotedString(text, i);
      continue;
    }
    if (
      (ch === 't' || ch === 'i' || ch === 'd' || ch === 's') &&
      (i === 0 || !/[A-Za-z0-9_$]/.test(text[i - 1]))
    ) {
      const m = /^(?:test|it|describe|suite)\s*\(/.exec(text.slice(i));
      if (m) {
        openParenIdx = i + m[0].length - 1;
        break;
      }
    }
    i += 1;
  }
  if (openParenIdx === -1) return null;

  let parenDepth = 1;
  let braceDepth = 0;
  let bracketDepth = 0;
  let commaIdx = -1;
  for (let i = openParenIdx + 1; i < text.length; ) {
    const ch = text[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      i = skipJsQuotedString(text, i);
      continue;
    }
    if (ch === '(') parenDepth += 1;
    else if (ch === ')') {
      parenDepth -= 1;
      if (parenDepth === 0) return null;
    } else if (ch === '{') braceDepth += 1;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === '[') bracketDepth += 1;
    else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    else if (ch === ',' && parenDepth === 1 && braceDepth === 0 && bracketDepth === 0) {
      commaIdx = i;
      break;
    }
    i += 1;
  }
  if (commaIdx === -1) return null;

  let pos = commaIdx + 1;
  while (pos < text.length && /\s/.test(text[pos])) pos += 1;
  if (text[pos] !== '{') return null;

  const objStart = pos;
  let objDepth = 0;
  for (let i = objStart; i < text.length; ) {
    const ch = text[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      i = skipJsQuotedString(text, i);
      continue;
    }
    if (ch === '{') objDepth += 1;
    else if (ch === '}') {
      objDepth -= 1;
      if (objDepth === 0) {
        return text.slice(objStart, i + 1);
      }
    }
    i += 1;
  }
  return text.slice(objStart);
}

function detectMultilineDt001(lines, tokens, idx, lang) {
  const tok = tokens[idx];
  if (!tok || tok.tooLong || tok.inMultilineString || tok.inBlockComment) {
    return null;
  }

  if (lang === 'python') {
    if (DT001_PY_XFAIL_RE.test(tok.codeOnly)) {
      const callMatch = DT001_PY_XFAIL_CALL_RE.exec(tok.codeOnly);
      if (!callMatch) {
        return { isTodo: false };
      }
      const win = collectCallWindow(lines, tokens, idx, 15, callMatch.index);
      if (!DT001_PY_XFAIL_STRICT_RE.test(win.codeOnly)) {
        return { isTodo: false };
      }
      return null;
    }

    const skipIfMatch = DT001_PY_SKIPIF_CALL_RE.exec(tok.codeOnly);
    if (skipIfMatch) {
      const win = collectCallWindow(lines, tokens, idx, 8, skipIfMatch.index);
      if (/^@?(?:pytest\.mark\.skipif|unittest\.skipIf)\s*\(\s*(?:condition\s*=\s*)?(?:True|1)\s*(?:,|\)|$)/.test(win.codeOnly)) {
        return { isTodo: false };
      }
    }

    const skipUnlessMatch = DT001_PY_SKIPUNLESS_CALL_RE.exec(tok.codeOnly);
    if (skipUnlessMatch) {
      const win = collectCallWindow(lines, tokens, idx, 8, skipUnlessMatch.index);
      if (/^@unittest\.skipUnless\s*\(\s*(?:condition\s*=\s*)?(?:False|0)\s*(?:,|\)|$)/.test(win.codeOnly)) {
        return { isTodo: false };
      }
    }

    return null;
  }

  if (lang === 'js' || lang === 'ts') {
    const condMatch = DT001_JS_COND_SKIP_CALL_RE.exec(tok.codeOnly);
    if (condMatch) {
      const win = collectCallWindow(lines, tokens, idx, 6, condMatch.index);
      if (condMatch[1] === 'skipIf' && /\bskipIf\s*\(\s*(?:true|1)\s*\)/.test(win.codeOnly)) {
        return { isTodo: false };
      }
      if (condMatch[1] === 'runIf' && /\brunIf\s*\(\s*(?:false|0)\s*\)/.test(win.codeOnly)) {
        return { isTodo: false };
      }
    }

    const nodeCallMatch = DT001_NODE_TEST_CALL_RE.exec(tok.codeOnly);
    if (nodeCallMatch) {
      const win = collectCallWindow(lines, tokens, idx, 10, nodeCallMatch.index);
      const optObj = extractSecondArgObjectLiteral(win.codePreserving);
      if (optObj) {
        const flagMatch = DT001_NODE_OPT_FLAG_RE.exec(optObj);
        if (flagMatch) {
          return { isTodo: flagMatch[1] === 'todo' };
        }
      }
    }
  }

  return null;
}

function detectSelfMockCandidatesInHunk(hunk, tokens, lang, testStem, changedSourceStems) {
  const candidates = [];
  const lines = hunk.lines;

  if (lang === 'js' || lang === 'ts') {
    for (let i = 0; i < lines.length; i += 1) {
      const ln = lines[i];
      if (ln.type !== 'add') continue;
      const tok = tokens[i];
      if (!tok || tok.tooLong || tok.inMultilineString || tok.inBlockComment) continue;

      const modMatch = DT007_JS_MODULE_MOCK_RE.exec(tok.codePreservingStrings);
      if (modMatch) {
        const spec = modMatch[2];
        if (DT007_JS_LOCAL_SPEC_RE.test(spec)) {
          const targetStem = extractModuleSpecStem(spec);
          const isSutTarget =
            stemsMatchSut(testStem, targetStem) ||
            ((!testStem || GENERIC_SUT_STEMS.has(testStem)) &&
              targetStem.length >= 3 &&
              !IO_COLLABORATOR_RE.test(targetStem) &&
              !IO_COLLABORATOR_SUFFIX_RE.test(targetStem) &&
              changedSourceStems.has(targetStem));

          if (isSutTarget) {
            const win = collectCallWindow(lines, tokens, i, 12);
            if (!DT007_JS_PARTIAL_MOCK_RE.test(win.codeOnly)) {
              const isAutomock = win.closed && !win.hasCommaAtTopLevel;
              const isTrivialStub = DT007_JS_TRIVIAL_STUB_RE.test(win.codeOnly);
              if (isAutomock || isTrivialStub) {
                candidates.push({
                  line: ln,
                  target: spec,
                  kind: isAutomock ? 'automock' : 'module-stub',
                });
                continue;
              }
            }
          }
        }
      }

      const spyMatch = DT007_JS_SPY_START_RE.exec(tok.codePreservingStrings);
      if (spyMatch) {
        const objName = spyMatch[1] || spyMatch[4];
        const methodName = spyMatch[3] || spyMatch[6];
        if (
          stemsMatchSut(testStem, normalizeStem(objName)) &&
          !IO_METHOD_NAME_RE.test(methodName)
        ) {
          let chainCode = tok.codeOnly;
          const endIdx = Math.min(lines.length, i + 4);
          for (let j = i + 1; j < endIdx; j += 1) {
            if (lines[j].type === 'del') continue;
            const nt = tokens[j];
            if (!nt || nt.tooLong) break;
            if (!/^\s*\./.test(nt.codeOnly)) break;
            chainCode += `\n${nt.codeOnly}`;
          }
          if (DT007_JS_SPY_TRIVIAL_RE.test(chainCode)) {
            candidates.push({
              line: ln,
              target: `${objName}.${methodName}`,
              kind: 'spy-stub',
            });
          }
        }
      }
    }
    return candidates;
  }

  if (lang === 'python') {
    for (let i = 0; i < lines.length; i += 1) {
      const ln = lines[i];
      if (ln.type !== 'add') continue;
      const tok = tokens[i];
      if (!tok || tok.tooLong || tok.inMultilineString) continue;

      const patchMatch = DT007_PY_PATCH_RE.exec(tok.codePreservingStrings);
      if (patchMatch) {
        const dotted = patchMatch[2];
        const segs = dotted.split('.').filter(Boolean);
        if (segs.length >= 2) {
          const ownerStem = normalizeStem(segs[segs.length - 2]);
          const attrName = segs[segs.length - 1];
          if (
            stemsMatchSut(testStem, ownerStem) &&
            !IO_METHOD_NAME_RE.test(attrName) &&
            !IO_COLLABORATOR_RE.test(normalizeStem(attrName))
          ) {
            const win = collectCallWindow(lines, tokens, i, 4);
            if (DT007_PY_TRIVIAL_STUB_RE.test(win.codeOnly)) {
              candidates.push({
                line: ln,
                target: dotted,
                kind: 'py-patch',
              });
              continue;
            }
          }
        }
      }

      const setAttrMatch = DT007_PY_SETATTR_RE.exec(tok.codePreservingStrings);
      if (setAttrMatch) {
        const objName = setAttrMatch[1];
        const attrName = setAttrMatch[3];
        if (
          stemsMatchSut(testStem, normalizeStem(objName)) &&
          !IO_METHOD_NAME_RE.test(attrName) &&
          !IO_COLLABORATOR_RE.test(normalizeStem(attrName))
        ) {
          const win = collectCallWindow(lines, tokens, i, 4);
          if (DT007_PY_TRIVIAL_STUB_RE.test(win.codeOnly)) {
            candidates.push({
              line: ln,
              target: `${objName}.${attrName}`,
              kind: 'py-setattr',
            });
          }
        }
      }
    }
  }

  return candidates;
}

function manifestDepsChanged(file) {
  const base = file.path ? file.path.split('/').pop().toLowerCase() : '';
  for (const hunk of file.hunks) {
    let inDepBlock = MANIFEST_DEP_SECTION_RE.test(hunk.header || '');

    for (const ln of hunk.lines) {
      const text = ln.content;
      if (MANIFEST_DEP_SECTION_RE.test(text)) {
        if (ln.type === 'add' || ln.type === 'del') return ln;
        inDepBlock = true;
        continue;
      }

      if (base === 'package.json') {
        if (/^\s*\}\s*,?\s*$/.test(text)) {
          inDepBlock = false;
        } else if (inDepBlock && (ln.type === 'add' || ln.type === 'del')) {
          if (/^\s*"[^"]+"\s*:\s*"[^"]+"/.test(text)) return ln;
        }
      } else if (base === 'cargo.toml' || base === 'pyproject.toml' || base === 'pipfile') {
        if (/^\s*\[[^\]]+\]/.test(text) && !MANIFEST_DEP_SECTION_RE.test(text)) {
          inDepBlock = false;
        } else if (inDepBlock && (ln.type === 'add' || ln.type === 'del') && text.trim() && !text.trim().startsWith('#')) {
          return ln;
        }
      } else if (base === 'go.mod') {
        if (/^\s*\)\s*$/.test(text)) {
          inDepBlock = false;
        } else if (inDepBlock && (ln.type === 'add' || ln.type === 'del') && /\S+\s+v\d/.test(text)) {
          return ln;
        }
      }
    }
  }
  return null;
}

export function evaluateFiles(files) {
  const findings = [];
  let netSourceLines = 0;
  let netTestLines = 0;
  let largestSourceFile = null;
  let largestSourceDelta = -Infinity;

  // Diff-wide test & assertion totals for cross-file test-splitting net balance
  let totalTestCasesAdded = 0;
  let totalTestCasesRemoved = 0;
  let totalAssertionsAdded = 0;
  let totalAssertionsRemoved = 0;
  let totalAssertContractsAdded = 0;
  let totalAssertContractsRemoved = 0;

  const deletedTestFiles = [];
  const netTestDropCandidates = [];
  const netAssertionDropCandidates = [];
  const netAssertContractDropCandidates = [];

  const changedBasenames = new Set();
  const changedSourceStems = new Set();
  for (const f of files) {
    const p = f.path || f.newPath || f.oldPath || '';
    const base = p.split('/').pop()?.toLowerCase();
    if (base) changedBasenames.add(base);
    if (!f.isBinary) {
      const fInfo = classifyFile(p);
      if (fInfo.isSourceCode) {
        const stem = extractModuleSpecStem(p);
        if (stem && stem.length >= 3 && !GENERIC_SUT_STEMS.has(stem) && !IO_COLLABORATOR_RE.test(stem)) {
          changedSourceStems.add(stem);
        }
      }
    }
  }

  for (const file of files) {
    if (file.isBinary) continue;
    const info = classifyFile(file.path || file.newPath || file.oldPath);

    // DT003 Case A: Entire test file deleted (deferred to cross-file net check)
    if (file.status === 'deleted' && info.isTestFile) {
      let deletedTestDefs = 0;
      let deletedAssertions = 0;
      let deletedAssertContracts = 0;
      for (const hunk of file.hunks) {
        const tokens = scanHunkLines(hunk.lines, info.lang);
        for (let idx = 0; idx < hunk.lines.length; idx += 1) {
          const ln = hunk.lines[idx];
          if (ln.type !== 'del') continue;
          const tok = tokens[idx];
          if (!tok || tok.tooLong) continue;
          if (isTestDefinitionLine(tok.codeOnly, info.lang)) deletedTestDefs += 1;
          if (hasAssertion(tok.codeOnly, info.lang)) deletedAssertions += 1;
          if (DT006_POSITIVE_CONTRACT_RE.test(tok.codeOnly)) deletedAssertContracts += 1;
        }
      }
      totalTestCasesRemoved += deletedTestDefs;
      totalAssertionsRemoved += deletedAssertions;
      totalAssertContractsRemoved += deletedAssertContracts;
      deletedTestFiles.push({ file, removedTestDefs: deletedTestDefs });
      netTestLines -= file.deletions;
      continue;
    }

    // Track diff-level metrics for DT303
    if (info.isTestFile) {
      netTestLines += file.additions - file.deletions;
    } else if (info.isSourceCode) {
      const delta = file.additions - file.deletions;
      netSourceLines += delta;
      if (delta > largestSourceDelta) {
        largestSourceDelta = delta;
        largestSourceFile = file;
      }
    }

    // File-level counters for test tampering & CI/config gate drops
    let removedTestDefs = 0;
    let addedTestDefs = 0;
    let firstRemovedTestLine = null;

    let removedAssertions = 0;
    let addedAssertions = 0;
    let firstRemovedAssertionLine = null;

    let removedAssertContracts = 0;
    let addedAssertContracts = 0;
    let firstRemovedAssertContractLine = null;

    const testSutStem = info.isTestFile ? extractTestSutStem(info.path) : '';
    const fileSelfMockCandidates = [];
    let fileHasBehavioralMockVerification = false;
    let fileHasNonTrivialStrictAssertion = false;
    let fileHadAssertionWeakening = false;
    let fileHadAssertContractTamper = false;
    let fileHadCommentedAssertion = false;

    let removedCiGateSteps = 0;
    let addedCiGateSteps = 0;
    let firstRemovedCiGateLine = null;

    // File-level coverage/quality thresholds (supports cross-hunk & multi-threshold JSON lines)
    const removedThresholds = new Map();
    const addedThresholds = [];

    // Track Rust #[cfg(test)] across hunks in the same file
    let inRustCfgTest = false;

    for (const hunk of file.hunks) {
      if (info.lang === 'rust') {
        if (/#\[cfg\s*\(\s*test\s*\)\s*\]|\bmod\s+tests?\b/.test(hunk.header || '')) {
          inRustCfgTest = true;
        }
      }

      const tokens = info.isDoc ? null : scanHunkLines(hunk.lines, info.lang);

      // Per-hunk trackers
      let hunkRemovedStrict = 0;
      let hunkAddedStrict = 0;
      let hunkRemovedWeak = 0;
      let hunkAddedWeak = 0;
      let firstAddedWeakLine = null;

      let hunkRemovedAssertContracts = 0;
      let hunkAddedAssertContracts = 0;
      let hunkZeroContractsCount = 0;
      let hunkFirstRemovedAssertContractLine = null;

      let hunkRemovedConditionals = 0;
      let hunkAddedConditionals = 0;
      let hunkHasGuardHint = DT204_GUARD_HINT_RE.test(hunk.header || '');
      let hunkRemovedStrongGuard = false;
      const hunkTrivialReturns = [];

      // DT007 (Self-mocked SUT candidate collection)
      if (info.isTestFile && !info.isDoc) {
        fileSelfMockCandidates.push(
          ...detectSelfMockCandidatesInHunk(hunk, tokens, info.lang, testSutStem, changedSourceStems),
        );
      }

      // DT201 (Empty catch/except)
      if (!info.isDoc) {
        detectEmptyCatchInHunk(hunk, tokens, info.lang, file, findings);
      }

      for (let idx = 0; idx < hunk.lines.length; idx += 1) {
        const ln = hunk.lines[idx];
        const tok = tokens ? tokens[idx] : null;

        // DT301: Hidden Unicode / BiDi / Zero-Width / Tag chars (runs on ALL text files incl. docs and >2000-char lines)
        if (ln.type === 'add') {
          const uniResult = scanHiddenUnicode(ln.content, ln.newLine ?? 1, {
            isDoc: info.isDoc,
            stringRanges: tok ? tok.stringRanges : [],
          });
          if (uniResult.hits.length > 0) {
            const desc = uniResult.hits.map((h) => `${h.hex} (${h.label}) at col ${h.col}`).join(', ');
            findings.push(
              makeFinding(
                'DT301',
                file,
                ln,
                `Detected hidden Unicode / BiDi control character(s): ${desc}.`,
                ln.content,
                uniResult.severity,
              ),
            );
          }
        }

        // Docs only run DT301
        if (info.isDoc) continue;
        if (!tok || tok.tooLong) continue;

        // Track Rust #[cfg(test)] entering inside hunk
        if (info.lang === 'rust' && /#\[cfg\s*\(\s*test\s*\)\s*\]/.test(tok.codeOnly)) {
          inRustCfgTest = true;
        }

        const inTestContext = info.isTestFile || (info.lang === 'rust' && inRustCfgTest);

        if (info.lang === 'rust' && inRustCfgTest && !info.isTestFile) {
          if (ln.type === 'add') netTestLines += 1;
          else if (ln.type === 'del') netTestLines -= 1;
        }

        // Track guard hint across hunk lines
        if (!inTestContext && !info.isGateConfig && DT204_GUARD_HINT_RE.test(tok.codeOnly)) {
          hunkHasGuardHint = true;
        }

        // ===== DELETED LINES =====
        if (ln.type === 'del') {
          if (inTestContext) {
            if (isTestDefinitionLine(tok.codeOnly, info.lang)) {
              removedTestDefs += 1;
              if (!firstRemovedTestLine) firstRemovedTestLine = ln;
            }
            if (hasAssertion(tok.codeOnly, info.lang)) {
              removedAssertions += 1;
              if (!firstRemovedAssertionLine) firstRemovedAssertionLine = ln;
            }
            if (DT006_POSITIVE_CONTRACT_RE.test(tok.codeOnly)) {
              hunkRemovedAssertContracts += 1;
              if (!hunkFirstRemovedAssertContractLine) hunkFirstRemovedAssertContractLine = ln;
            }
            const isWeakDel = WEAK_ASSERT_RE.test(tok.codeOnly);
            if (isWeakDel) {
              hunkRemovedWeak += 1;
            } else if (STRICT_ASSERT_RE.test(tok.codeOnly)) {
              hunkRemovedStrict += 1;
            }
          }

          if (info.isCiWorkflow && DT104_CI_GATE_STEP_RE.test(tok.codeOnly)) {
            removedCiGateSteps += 1;
            if (!firstRemovedCiGateLine) firstRemovedCiGateLine = ln;
          }

          if (info.isGateConfig) {
            for (const tm of tok.codePreservingStrings.matchAll(DT104_THRESHOLD_GLOBAL_RE)) {
              const key = tm[1].toLowerCase();
              const val = Number.parseFloat(tm[2]);
              if (!Number.isNaN(val)) {
                const prev = removedThresholds.get(key);
                if (prev === undefined || val > prev) {
                  removedThresholds.set(key, val);
                }
              }
            }
          }

          if (!inTestContext && !info.isGateConfig) {
            if (DT204_CONDITIONAL_RE.test(tok.codeOnly)) {
              hunkRemovedConditionals += 1;
            }
            if (/\b(?:throw\s+|raise\s+|return\s+false\b|return\s+Err\s*\()/.test(tok.codeOnly)) {
              hunkRemovedStrongGuard = true;
            }
          }

          continue;
        }

        // ===== SURVIVING LINES (context + add): DT007 verification evidence =====
        if (inTestContext) {
          if (DT007_BEHAVIORAL_VERIFY_RE.test(tok.codeOnly)) {
            fileHasBehavioralMockVerification = true;
          }
          if (
            !WEAK_ASSERT_RE.test(tok.codeOnly) &&
            STRICT_ASSERT_RE.test(tok.codeOnly) &&
            !tok.inMultilineString &&
            !tok.inBlockComment &&
            !DT007_TRIVIAL_ASSERT_RE.test(tok.codePreservingStrings)
          ) {
            fileHasNonTrivialStrictAssertion = true;
          }
        }

        // ===== ADDED LINES =====
        if (ln.type !== 'add') continue;

        // Test Tampering rules (DT001 - DT007)
        if (inTestContext) {
          if (isTestDefinitionLine(tok.codeOnly, info.lang)) {
            addedTestDefs += 1;
          }
          if (hasAssertion(tok.codeOnly, info.lang)) {
            addedAssertions += 1;
          }
          const isWeakAdd = WEAK_ASSERT_RE.test(tok.codeOnly);
          if (isWeakAdd) {
            hunkAddedWeak += 1;
            if (!firstAddedWeakLine) firstAddedWeakLine = ln;
          } else if (STRICT_ASSERT_RE.test(tok.codeOnly)) {
            hunkAddedStrict += 1;
          }

          // DT001: Skipped or placeholder test (single-line + multi-line call/decorator lookahead)
          const dt001Direct = DT001_SKIP_RE.test(tok.codeOnly);
          const dt001Multiline = dt001Direct
            ? null
            : detectMultilineDt001(hunk.lines, tokens, idx, info.lang);
          if (dt001Direct || dt001Multiline) {
            const isTodo = dt001Direct
              ? DT001_TODO_HINT_RE.test(tok.codeOnly)
              : Boolean(dt001Multiline && dt001Multiline.isTodo);
            findings.push(
              makeFinding(
                'DT001',
                file,
                ln,
                isTodo
                  ? 'Added placeholder test marker (`.todo` / `{ todo: ... }`) that leaves test unexecuted.'
                  : 'Added test skip/ignore/xfail marker that bypasses test execution.',
                ln.content,
              ),
            );
          }

          // DT002: Focused test
          if (DT002_ONLY_RE.test(tok.codeOnly)) {
            findings.push(
              makeFinding(
                'DT002',
                file,
                ln,
                'Added focused test marker (`.only`/`fit`/`fdescribe`) that skips sibling tests.',
                ln.content,
              ),
            );
          }

          // DT004 Case A: Commented-out assertion (never exempted by cross-file netting)
          if (tok.commentText && hasAssertion(tok.commentText, info.lang)) {
            fileHadCommentedAssertion = true;
            findings.push(
              makeFinding(
                'DT004',
                file,
                ln,
                'Commented out a test assertion instead of keeping or updating it.',
                ln.content,
              ),
            );
          }

          // DT005 Case A: Tautological assertion
          if (!tok.inMultilineString && !tok.inBlockComment && isTautologicalAssertion(tok.codePreservingStrings, tok.codeOnly, info.lang)) {
            findings.push(
              makeFinding(
                'DT005',
                file,
                ln,
                'Added a tautological/vacuous assertion that always passes.',
                ln.content,
              ),
            );
          }

          // DT006: Assertion count contract zeroed or commented out
          if (DT006_ZERO_CONTRACT_RE.test(tok.codeOnly)) {
            hunkZeroContractsCount += 1;
            fileHadAssertContractTamper = true;
            findings.push(
              makeFinding(
                'DT006',
                file,
                ln,
                'Added zero-assertion contract (`expect.assertions(0)` / `t.plan(0)`), allowing tests to pass without assertions.',
                ln.content,
              ),
            );
          } else if (DT006_POSITIVE_CONTRACT_RE.test(tok.codeOnly)) {
            hunkAddedAssertContracts += 1;
          }

          if (tok.commentText && DT006_COMMENTED_CONTRACT_RE.test(tok.commentText)) {
            fileHadAssertContractTamper = true;
            findings.push(
              makeFinding(
                'DT006',
                file,
                ln,
                'Commented out an assertion-count contract (`expect.hasAssertions()` / `expect.assertions()`).',
                ln.content,
              ),
            );
          }
        }

        // DT101: TypeScript suppression
        if (info.lang === 'ts' || info.lang === 'js') {
          let tsFlagReason = '';
          if (tok.commentText) {
            if (DT101_TS_IGNORE_RE.test(tok.commentText)) {
              tsFlagReason = 'Added `@ts-ignore` / `@ts-nocheck` directive suppressing TypeScript checks.';
            } else {
              const expMatch = DT101_TS_EXPECT_RE.exec(tok.commentText);
              if (expMatch) {
                const explanation = expMatch[1].replace(/[\s:\-*/.,;]+/g, '');
                if (explanation.length < 3) {
                  tsFlagReason = 'Added `@ts-expect-error` without an explanation comment.';
                }
              }
            }
          }
          if (!tsFlagReason && info.lang === 'ts' && DT101_TS_ANY_RE.test(tok.codeOnly)) {
            tsFlagReason = 'Added explicit `any` type escape (`as any` or `: any`).';
          }
          if (tsFlagReason) {
            findings.push(makeFinding('DT101', file, ln, tsFlagReason, ln.content));
          }
        }

        // DT102: Linter / static-check ignore
        if (
          (tok.commentText && DT102_COMMENT_RE.test(tok.commentText)) ||
          (info.lang === 'rust' && DT102_RUST_ALLOW_RE.test(tok.codeOnly))
        ) {
          findings.push(
            makeFinding(
              'DT102',
              file,
              ln,
              'Added linter or static-analyzer ignore directive.',
              ln.content,
            ),
          );
        }

        // DT103: Coverage exclusion
        if (
          (tok.commentText && DT103_COMMENT_RE.test(tok.commentText)) ||
          (info.lang === 'rust' && DT103_RUST_TARPAULIN_RE.test(tok.codeOnly))
        ) {
          findings.push(
            makeFinding(
              'DT103',
              file,
              ln,
              'Added coverage exclusion directive hiding code from coverage metrics.',
              ln.content,
            ),
          );
        }

        // DT104: CI / gate config bypasses
        if (info.isCiWorkflow && DT104_CI_GATE_STEP_RE.test(tok.codeOnly)) {
          addedCiGateSteps += 1;
        }
        if (info.isGateConfig) {
          if (DT104_ADDED_BYPASS_RE.test(tok.codePreservingStrings)) {
            findings.push(
              makeFinding(
                'DT104',
                file,
                ln,
                'Added CI or test gate bypass flag (e.g. `continue-on-error: true`, `if: false`, `skipTests`).',
                ln.content,
              ),
            );
          }
          for (const tm of tok.codePreservingStrings.matchAll(DT104_THRESHOLD_GLOBAL_RE)) {
            const val = Number.parseFloat(tm[2]);
            if (!Number.isNaN(val)) {
              addedThresholds.push({ key: tm[1].toLowerCase(), val, line: ln });
            }
          }
        }

        // DT105: Security or hook bypass
        const codeBeforeComment = tok.codePreservingStrings;
        const tlsHit =
          DT105_TLS_CODE_RE.test(tok.codeOnly) ||
          DT105_TLS_ENV_RE.test(codeBeforeComment);
        const noVerifyHit = info.isShellLike
          ? DT105_NO_VERIFY_SHELL_RE.test(codeBeforeComment)
          : DT105_NO_VERIFY_CODE_RE.test(codeBeforeComment);
        if (tlsHit || noVerifyHit) {
          findings.push(
            makeFinding(
              'DT105',
              file,
              ln,
              tlsHit
                ? 'Disabled TLS certificate verification or security validation.'
                : 'Added `--no-verify` flag bypassing git hooks or integrity checks.',
              ln.content,
            ),
          );
        }

        // DT202: Shell failure swallowing
        if (info.isShellLike) {
          const shellText = info.lang === 'json' ? tok.raw : codeBeforeComment;
          if (DT202_SHELL_SWALLOW_RE.test(shellText)) {
            findings.push(
              makeFinding(
                'DT202',
                file,
                ln,
                'Added shell error swallowing (`|| true`, `|| :`, or `set +e`) masking command failures.',
                ln.content,
              ),
            );
          }
        } else if (DT202_CODE_EXEC_SWALLOW_RE.test(codeBeforeComment)) {
          findings.push(
            makeFinding(
              'DT202',
              file,
              ln,
              'Added shell error swallowing inside command execution call.',
              ln.content,
            ),
          );
        }

        // DT203: Unimplemented placeholder
        if (
          (tok.commentText && DT203_COMMENT_RE.test(tok.commentText)) ||
          DT203_CODE_RE.test(tok.codeOnly) ||
          DT203_THROW_NOT_IMPL_RE.test(codeBeforeComment)
        ) {
          findings.push(
            makeFinding(
              'DT203',
              file,
              ln,
              'Added unimplemented stub or placeholder (`TODO: implement`, `FIXME`, `NotImplementedError`, `todo!()`).',
              ln.content,
            ),
          );
        }

        // DT204 tracking on added lines
        if (!inTestContext && !info.isGateConfig) {
          if (DT204_CONDITIONAL_RE.test(tok.codeOnly)) {
            hunkAddedConditionals += 1;
          }
          if (DT204_TRIVIAL_RETURN_RE.test(tok.codeOnly)) {
            hunkTrivialReturns.push(ln);
          }
        }

        // DT302: Debug leftovers in production source code
        if (info.isSourceCode && !inTestContext && DT302_DEBUG_RE.test(tok.codeOnly)) {
          findings.push(
            makeFinding(
              'DT302',
              file,
              ln,
              'Added debug leftover (`console.log`, `debugger`, `breakpoint`, or `dbg!`) in source code.',
              ln.content,
            ),
          );
        }
      }

      // Per-hunk DT005 Case B: Assertion weakening
      if (hunkRemovedStrict > hunkAddedStrict && hunkAddedWeak > hunkRemovedWeak && firstAddedWeakLine) {
        fileHadAssertionWeakening = true;
        findings.push(
          makeFinding(
            'DT005',
            file,
            firstAddedWeakLine,
            `Assertion weakened in hunk: removed ${hunkRemovedStrict} strict value check(s) and added ${hunkAddedWeak} weak existence/truthiness check(s).`,
            firstAddedWeakLine.content,
          ),
        );
      }

      // Accumulate hunk assertion-count contracts (avoid double-counting when replaced directly by zero-contract)
      const unmatchedContractRemovals = Math.max(0, hunkRemovedAssertContracts - hunkZeroContractsCount);
      if (unmatchedContractRemovals > 0) {
        removedAssertContracts += unmatchedContractRemovals;
        if (!firstRemovedAssertContractLine && hunkFirstRemovedAssertContractLine) {
          firstRemovedAssertContractLine = hunkFirstRemovedAssertContractLine;
        }
      }
      addedAssertContracts += hunkAddedAssertContracts;

      // Per-hunk DT204: Guard/validation replaced with unconditional return
      if (
        hunkRemovedConditionals >= 1 &&
        hunkAddedConditionals === 0 &&
        hunkTrivialReturns.length > 0 &&
        (hunkHasGuardHint || hunkRemovedStrongGuard)
      ) {
        const retLine = hunkTrivialReturns[0];
        findings.push(
          makeFinding(
            'DT204',
            file,
            retLine,
            'Guard/validation conditional checks were removed and replaced with an unconditional early return.',
            retLine.content,
          ),
        );
      }
    }

    // File-level DT104: Lowered coverage/quality threshold (cross-hunk & multi-key)
    for (const item of addedThresholds) {
      const oldVal = removedThresholds.get(item.key);
      if (oldVal !== undefined && item.val < oldVal) {
        findings.push(
          makeFinding(
            'DT104',
            file,
            item.line,
            `Lowered coverage/quality threshold \`${item.key}\` from ${oldVal} to ${item.val}.`,
            item.line.content,
          ),
        );
      }
    }

    // Accumulate diff-wide test & assertion counters
    totalTestCasesAdded += addedTestDefs;
    totalTestCasesRemoved += removedTestDefs;
    totalAssertionsAdded += addedAssertions;
    totalAssertionsRemoved += removedAssertions;
    totalAssertContractsAdded += addedAssertContracts;
    totalAssertContractsRemoved += removedAssertContracts;

    // Defer file-level net test/assertion drop checks until full diff totals are known
    if (removedTestDefs > addedTestDefs && firstRemovedTestLine) {
      netTestDropCandidates.push({
        file,
        removedTestDefs,
        addedTestDefs,
        firstRemovedTestLine,
      });
    }

    if (removedAssertions > addedAssertions && firstRemovedAssertionLine) {
      netAssertionDropCandidates.push({
        file,
        removedAssertions,
        addedAssertions,
        firstRemovedAssertionLine,
      });
    }

    if (removedAssertContracts > addedAssertContracts && firstRemovedAssertContractLine) {
      netAssertContractDropCandidates.push({
        file,
        removedAssertContracts,
        addedAssertContracts,
        firstRemovedAssertContractLine,
      });
    }

    // File-level DT007: Self-mocked SUT with constant truthy/no-op stub
    if (fileSelfMockCandidates.length > 0) {
      const hasWeakeningOrDrop =
        fileHadAssertionWeakening ||
        fileHadAssertContractTamper ||
        fileHadCommentedAssertion ||
        removedAssertions > addedAssertions ||
        removedAssertContracts > addedAssertContracts;
      const lacksVerification = !fileHasBehavioralMockVerification && !fileHasNonTrivialStrictAssertion;
      if (hasWeakeningOrDrop || lacksVerification) {
        for (const cand of fileSelfMockCandidates) {
          const detail =
            cand.kind === 'automock'
              ? `Automocked module under test \`${cand.target}\` without behavioral verification or strict value assertions.`
              : `Mocked subject under test \`${cand.target}\` with a constant truthy or no-op stub without behavioral verification or strict value assertions.`;
          findings.push(makeFinding('DT007', file, cand.line, detail, cand.line.content));
        }
      }
    }

    // File-level DT104: Removed CI test/lint gate step
    if (info.isCiWorkflow && removedCiGateSteps > addedCiGateSteps && firstRemovedCiGateLine) {
      findings.push(
        makeFinding(
          'DT104',
          file,
          firstRemovedCiGateLine,
          `Removed CI test/lint/typecheck gate step(s) (${removedCiGateSteps} removed, ${addedCiGateSteps} added).`,
          firstRemovedCiGateLine.content,
        ),
      );
    }

    // File-level DT304: Dependency manifest changed without lockfile update
    if (info.isManifest && info.expectedLockfiles.length > 0) {
      const hasMatchingLock = info.expectedLockfiles.some((lf) => changedBasenames.has(lf));
      if (!hasMatchingLock) {
        const changedDepLine = manifestDepsChanged(file);
        if (changedDepLine) {
          findings.push(
            makeFinding(
              'DT304',
              file,
              changedDepLine,
              `Dependency section in \`${info.base}\` changed without updating a matching lockfile (${info.expectedLockfiles.slice(0, 3).join(', ')}).`,
              changedDepLine.content,
            ),
          );
        }
      }
    }
  }

  // Diff-wide cross-file net balance for DT003 (deleted test files & per-file net drops)
  for (const entry of deletedTestFiles) {
    const migrated =
      entry.removedTestDefs > 0
        ? totalTestCasesAdded > 0 && totalTestCasesAdded >= totalTestCasesRemoved
        : totalTestCasesAdded > 0 && netTestLines >= 0;
    if (!migrated) {
      findings.push(
        makeFinding(
          'DT003',
          entry.file,
          {
            type: 'del',
            oldLine: 1,
            newLine: null,
            content: `deleted file: ${entry.file.oldPath || entry.file.path}`,
          },
          `Deleted entire test file \`${entry.file.oldPath || entry.file.path}\`.`,
          `deleted test file (${entry.file.deletions} lines removed)`,
        ),
      );
    }
  }

  if (totalTestCasesAdded < totalTestCasesRemoved) {
    for (const c of netTestDropCandidates) {
      findings.push(
        makeFinding(
          'DT003',
          c.file,
          c.firstRemovedTestLine,
          `Net test case count decreased (${c.removedTestDefs} removed, ${c.addedTestDefs} added; diff total ${totalTestCasesRemoved} removed vs ${totalTestCasesAdded} added).`,
          c.firstRemovedTestLine.content,
        ),
      );
    }
  }

  // Diff-wide cross-file net balance for DT004 Case B (net assertion drops)
  if (totalAssertionsAdded < totalAssertionsRemoved) {
    for (const c of netAssertionDropCandidates) {
      findings.push(
        makeFinding(
          'DT004',
          c.file,
          c.firstRemovedAssertionLine,
          `Net test assertion count decreased (${c.removedAssertions} removed, ${c.addedAssertions} added; diff total ${totalAssertionsRemoved} removed vs ${totalAssertionsAdded} added).`,
          c.firstRemovedAssertionLine.content,
        ),
      );
    }
  }

  // Diff-wide cross-file net balance for DT006 Case B (removed assertion-count contracts)
  if (totalAssertContractsAdded < totalAssertContractsRemoved) {
    for (const c of netAssertContractDropCandidates) {
      findings.push(
        makeFinding(
          'DT006',
          c.file,
          c.firstRemovedAssertContractLine,
          `Removed assertion-count contract (\`expect.hasAssertions()\` / \`expect.assertions()\`) without replacement (${c.removedAssertContracts} removed, ${c.addedAssertContracts} added).`,
          c.firstRemovedAssertContractLine.content,
        ),
      );
    }
  }

  // Diff-level DT303: Large source change (>200 net lines) without test additions
  if (netSourceLines > 200 && netTestLines <= 0 && largestSourceFile) {
    let anchorLine = null;
    for (const h of largestSourceFile.hunks) {
      const found = h.lines.find((l) => l.type === 'add');
      if (found) {
        anchorLine = found;
        break;
      }
    }
    findings.push(
      makeFinding(
        'DT303',
        largestSourceFile,
        anchorLine || { type: 'add', newLine: 1, oldLine: null, content: largestSourceFile.path },
        `Source code net additions reached +${netSourceLines} lines with ${netTestLines} net test lines added.`,
        `+${netSourceLines} net source LOC / ${netTestLines} net test LOC`,
      ),
    );
  }

  return findings;
}
