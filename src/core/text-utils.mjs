import { MAX_REGEX_LINE_LENGTH } from './constants.mjs';

const DOC_EXTENSIONS = new Set(['.md', '.mdx', '.txt', '.rst', '.adoc', '.org']);
const JS_TS_EXTENSIONS = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts']);
const TS_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts']);
const SHELL_EXTENSIONS = new Set(['.sh', '.bash', '.zsh', '.ksh']);
const YAML_EXTENSIONS = new Set(['.yml', '.yaml']);

const LOCKFILE_MAP = {
  'package.json': [
    'package-lock.json',
    'yarn.lock',
    'pnpm-lock.yaml',
    'bun.lockb',
    'bun.lock',
    'npm-shrinkwrap.json',
  ],
  'pyproject.toml': ['poetry.lock', 'uv.lock', 'pdm.lock', 'requirements.lock'],
  'pipfile': ['pipfile.lock'],
  'cargo.toml': ['cargo.lock'],
  'go.mod': ['go.sum'],
};

const ALL_LOCKFILES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lockb',
  'bun.lock',
  'npm-shrinkwrap.json',
  'poetry.lock',
  'uv.lock',
  'pdm.lock',
  'pipfile.lock',
  'requirements.lock',
  'cargo.lock',
  'go.sum',
  'composer.lock',
  'gemfile.lock',
]);

export function normalizePath(filePath) {
  if (!filePath || filePath === '/dev/null') return '';
  let p = String(filePath).replace(/\\/g, '/').trim();
  if (p.startsWith('a/') || p.startsWith('b/')) {
    p = p.slice(2);
  }
  if (p.startsWith('./')) {
    p = p.slice(2);
  }
  return p;
}

export function getBaseName(filePath) {
  const norm = normalizePath(filePath);
  const idx = norm.lastIndexOf('/');
  return idx >= 0 ? norm.slice(idx + 1) : norm;
}

export function getExtension(filePath) {
  const base = getBaseName(filePath);
  const idx = base.lastIndexOf('.');
  if (idx <= 0) return '';
  return base.slice(idx).toLowerCase();
}

export function detectLanguage(filePath) {
  const base = getBaseName(filePath).toLowerCase();
  const ext = getExtension(filePath);
  if (base === 'makefile' || base === 'gnumakefile') return 'makefile';
  if (base === 'dockerfile' || base.startsWith('dockerfile.')) return 'dockerfile';
  if (base === 'jenkinsfile') return 'groovy';
  if (TS_EXTENSIONS.has(ext)) return 'ts';
  if (JS_TS_EXTENSIONS.has(ext)) return 'js';
  if (ext === '.py' || ext === '.pyi') return 'python';
  if (ext === '.go') return 'go';
  if (ext === '.rs') return 'rust';
  if (SHELL_EXTENSIONS.has(ext)) return 'shell';
  if (YAML_EXTENSIONS.has(ext)) return 'yaml';
  if (ext === '.toml') return 'toml';
  if (ext === '.json' || ext === '.jsonc') return 'json';
  if (ext === '.java' || ext === '.kt' || ext === '.kts') return 'java';
  if (ext === '.c' || ext === '.h' || ext === '.cpp' || ext === '.hpp' || ext === '.cc' || ext === '.cs') return 'c';
  if (ext === '.rb') return 'ruby';
  if (DOC_EXTENSIONS.has(ext)) return 'doc';
  return 'other';
}

export function classifyFile(filePath) {
  const norm = normalizePath(filePath);
  const lower = norm.toLowerCase();
  const base = getBaseName(norm);
  const baseLower = base.toLowerCase();
  const ext = getExtension(norm);
  const lang = detectLanguage(norm);

  const isDoc = DOC_EXTENSIONS.has(ext);
  const isLockfile = ALL_LOCKFILES.has(baseLower);

  const isTestFile =
    !isDoc &&
    (/(?:^|\/)(?:__tests__|tests?|spec|specs|e2e)(?:\/|$)/i.test(norm) ||
      /(?:\.(?:test|spec)|_test|_spec|Test)\.[^./]+$/i.test(base) ||
      /^test_[^/]+\.py$/i.test(base));

  const isCiWorkflow =
    /(?:^|\/)\.github\/workflows\/[^/]+\.ya?ml$/i.test(norm) ||
    lower === '.gitlab-ci.yml' ||
    /(?:^|\/)\.circleci\/config\.ya?ml$/i.test(norm) ||
    baseLower === 'azure-pipelines.yml' ||
    baseLower === 'jenkinsfile';

  const isGateConfig =
    isCiWorkflow ||
    /^(?:jest|vitest|playwright|cypress|nyc|eslint)\.config\.[^/]+$/i.test(base) ||
    /^\.(?:eslintrc|nycrc|c8rc|mocharc)(?:\.[^/]+)?$/i.test(base) ||
    /^karma\.conf\.[^/]+$/i.test(base) ||
    /^tsconfig(?:\.[^/]+)?\.json$/i.test(base) ||
    baseLower === 'biome.json' ||
    baseLower === 'pytest.ini' ||
    baseLower === 'tox.ini' ||
    baseLower === 'setup.cfg' ||
    baseLower === 'pyproject.toml' ||
    baseLower === 'package.json' ||
    baseLower === 'pom.xml' ||
    baseLower.startsWith('build.gradle');

  const isManifest = Object.prototype.hasOwnProperty.call(LOCKFILE_MAP, baseLower);
  const expectedLockfiles = isManifest ? LOCKFILE_MAP[baseLower] : [];

  const isShellLike =
    lang === 'shell' ||
    lang === 'makefile' ||
    lang === 'dockerfile' ||
    isCiWorkflow ||
    baseLower === 'package.json';

  const isSourceCode =
    !isDoc &&
    !isTestFile &&
    !isLockfile &&
    !isGateConfig &&
    lang !== 'json' &&
    lang !== 'yaml' &&
    lang !== 'toml';

  return {
    path: norm,
    base,
    baseLower,
    ext,
    lang,
    isDoc,
    isLockfile,
    isTestFile,
    isCiWorkflow,
    isGateConfig,
    isManifest,
    expectedLockfiles,
    isShellLike,
    isSourceCode,
  };
}

/**
 * Single-pass O(n) line scanner with optional cross-line lexer state.
 * Separates code, string-masked code, comments, and UTF-16 string literal ranges.
 * Prevents false positives when rule keywords appear inside single-line or multi-line
 * string literals and multi-line block/doc comments.
 */
export function scanLineWithState(rawLine, lang, initialState = 'none') {
  const line = typeof rawLine === 'string' ? rawLine : '';
  if (line.length > MAX_REGEX_LINE_LENGTH) {
    return {
      tooLong: true,
      raw: line,
      codeOnly: '',
      codeWithoutStrings: '',
      codePreservingStrings: '',
      commentText: '',
      stringRanges: [],
      inMultilineString: initialState !== 'none' && initialState !== 'block-comment',
      inBlockComment: initialState === 'block-comment',
      endState: initialState,
    };
  }

  const usesHashComment =
    lang === 'python' ||
    lang === 'shell' ||
    lang === 'yaml' ||
    lang === 'toml' ||
    lang === 'makefile' ||
    lang === 'dockerfile' ||
    lang === 'ruby';

  const usesSlashComment =
    lang === 'js' ||
    lang === 'ts' ||
    lang === 'go' ||
    lang === 'rust' ||
    lang === 'java' ||
    lang === 'c' ||
    lang === 'groovy' ||
    lang === 'json' ||
    lang === 'other';

  const isRust = lang === 'rust';
  const isPython = lang === 'python';
  const isJsTs = lang === 'js' || lang === 'ts';

  const codeOnlyChars = [];
  const codeWithoutStringChars = [];
  const codePreservingStringChars = [];
  const commentParts = [];
  const stringRanges = [];

  let i = 0;
  const n = line.length;
  let state = initialState || 'none';
  let startedInMultilineString = state !== 'none' && state !== 'block-comment';
  let startedInBlockComment = state === 'block-comment';

  // Continue an open multi-line block comment from a previous line
  if (state === 'block-comment') {
    const end = line.indexOf('*/', 0);
    if (end === -1) {
      commentParts.push(line);
      return {
        tooLong: false,
        raw: line,
        codeOnly: '',
        codeWithoutStrings: '',
        codePreservingStrings: '',
        commentText: commentParts.join(' '),
        stringRanges,
        inMultilineString: false,
        inBlockComment: true,
        endState: 'block-comment',
      };
    }
    commentParts.push(line.slice(0, end));
    codeOnlyChars.push(' ');
    codeWithoutStringChars.push(' ');
    codePreservingStringChars.push(' ');
    i = end + 2;
    state = 'none';
  }

  // Continue an open multi-line string literal from a previous line
  if (state !== 'none') {
    let closed = false;
    if (state === 'template-string') {
      while (i < n) {
        if (line[i] === '\\' && i + 1 < n) {
          i += 2;
          continue;
        }
        if (line[i] === '`') {
          i += 1;
          closed = true;
          break;
        }
        i += 1;
      }
    } else if (state === 'raw-backtick') {
      const end = line.indexOf('`', i);
      if (end !== -1) {
        i = end + 1;
        closed = true;
      } else {
        i = n;
      }
    } else if (state === 'py-triple-double' || state === 'py-triple-single') {
      const delim = state === 'py-triple-double' ? '"""' : "'''";
      while (i < n) {
        if (line[i] === '\\' && i + 1 < n) {
          i += 2;
          continue;
        }
        if (line.slice(i, i + 3) === delim) {
          i += 3;
          closed = true;
          break;
        }
        i += 1;
      }
    } else if (state.startsWith('rust-raw:')) {
      const hashCount = Number.parseInt(state.slice('rust-raw:'.length), 10) || 0;
      const closeDelim = `"${'#'.repeat(hashCount)}`;
      const end = line.indexOf(closeDelim, i);
      if (end !== -1) {
        i = end + closeDelim.length;
        closed = true;
      } else {
        i = n;
      }
    }

    stringRanges.push([0, i]);
    if (!closed) {
      return {
        tooLong: false,
        raw: line,
        codeOnly: '',
        codeWithoutStrings: '',
        codePreservingStrings: '',
        commentText: '',
        stringRanges,
        inMultilineString: true,
        inBlockComment: false,
        endState: state,
      };
    }

    // Closed mid-line: mask carried-over multiline string body with empty placeholder
    codeOnlyChars.push('""');
    codeWithoutStringChars.push('""');
    codePreservingStringChars.push('""');
    state = 'none';
  }

  while (i < n) {
    const ch = line[i];
    const next = i + 1 < n ? line[i + 1] : '';

    // C-style line comment //
    if (usesSlashComment && ch === '/' && next === '/') {
      commentParts.push(line.slice(i + 2));
      break;
    }

    // C-style block comment /* ... */
    if (usesSlashComment && ch === '/' && next === '*') {
      const end = line.indexOf('*/', i + 2);
      if (end === -1) {
        commentParts.push(line.slice(i + 2));
        state = 'block-comment';
        break;
      }
      commentParts.push(line.slice(i + 2, end));
      codeOnlyChars.push(' ');
      codeWithoutStringChars.push(' ');
      codePreservingStringChars.push(' ');
      i = end + 2;
      continue;
    }

    // Hash line comment #
    if (usesHashComment && ch === '#') {
      commentParts.push(line.slice(i + 1));
      break;
    }

    // Python triple-quoted strings (may span multiple lines)
    if (isPython && (ch === '"' || ch === "'") && line[i + 1] === ch && line[i + 2] === ch) {
      const delim = ch + ch + ch;
      const start = i;
      let closed = false;
      codeOnlyChars.push(ch, ch);
      codeWithoutStringChars.push(ch, ch);
      i += 3;
      while (i < n) {
        if (line[i] === '\\' && i + 1 < n) {
          i += 2;
          continue;
        }
        if (line.slice(i, i + 3) === delim) {
          i += 3;
          closed = true;
          break;
        }
        i += 1;
      }
      stringRanges.push([start, i]);
      if (closed) {
        codePreservingStringChars.push(line.slice(start, i));
      } else {
        codePreservingStringChars.push(ch, ch);
        state = ch === '"' ? 'py-triple-double' : 'py-triple-single';
      }
      continue;
    }

    // Rust raw strings: r"...", r#"..."#, br#"..."#
    if (isRust && (ch === 'r' || (ch === 'b' && next === 'r'))) {
      const prevChar = i > 0 ? line[i - 1] : '';
      if (!/[A-Za-z0-9_]/.test(prevChar)) {
        let j = ch === 'b' ? i + 2 : i + 1;
        let hashCount = 0;
        while (j < n && line[j] === '#') {
          hashCount += 1;
          j += 1;
        }
        if (j < n && line[j] === '"') {
          const start = i;
          const closeDelim = `"${'#'.repeat(hashCount)}`;
          const end = line.indexOf(closeDelim, j + 1);
          codeOnlyChars.push('""');
          codeWithoutStringChars.push('""');
          if (end !== -1) {
            i = end + closeDelim.length;
            stringRanges.push([start, i]);
            codePreservingStringChars.push(line.slice(start, i));
          } else {
            i = n;
            stringRanges.push([start, n]);
            codePreservingStringChars.push('""');
            state = `rust-raw:${hashCount}`;
          }
          continue;
        }
      }
    }

    // Rust single quote: distinguish char literals from lifetimes ('a, 'static)
    if (isRust && ch === "'") {
      const isEscapedChar = next === '\\';
      const isSimpleChar = i + 2 < n && line[i + 2] === "'" && next !== "'";
      if (isEscapedChar || isSimpleChar) {
        const start = i;
        codeOnlyChars.push("''");
        codeWithoutStringChars.push("''");
        i += 1;
        while (i < n) {
          if (line[i] === '\\' && i + 1 < n) {
            i += 2;
            continue;
          }
          if (line[i] === "'") {
            i += 1;
            break;
          }
          i += 1;
        }
        stringRanges.push([start, i]);
        codePreservingStringChars.push(line.slice(start, i));
        continue;
      }
      codeOnlyChars.push(ch);
      codeWithoutStringChars.push(ch);
      codePreservingStringChars.push(ch);
      i += 1;
      continue;
    }

    // Double, single, or template/raw backtick string literals
    if (ch === '"' || ch === "'" || (ch === '`' && (isJsTs || lang === 'go' || lang === 'shell'))) {
      const quote = ch;
      const start = i;
      let closed = false;
      codeOnlyChars.push(quote);
      codeWithoutStringChars.push(quote);
      i += 1;
      while (i < n) {
        const cur = line[i];
        if (cur === '\\' && quote !== '`' && i + 1 < n) {
          i += 2;
          continue;
        }
        if (cur === '\\' && quote === '`' && lang !== 'go' && i + 1 < n) {
          i += 2;
          continue;
        }
        if (cur === quote) {
          i += 1;
          closed = true;
          break;
        }
        i += 1;
      }
      stringRanges.push([start, i]);
      codeOnlyChars.push(quote);
      codeWithoutStringChars.push(quote);
      if (closed) {
        codePreservingStringChars.push(line.slice(start, i));
      } else if (quote === '`' && isJsTs) {
        codePreservingStringChars.push('``');
        state = 'template-string';
      } else if (quote === '`' && lang === 'go') {
        codePreservingStringChars.push('``');
        state = 'raw-backtick';
      } else {
        codePreservingStringChars.push(line.slice(start, i));
      }
      continue;
    }

    codeOnlyChars.push(ch);
    codeWithoutStringChars.push(ch);
    codePreservingStringChars.push(ch);
    i += 1;
  }

  return {
    tooLong: false,
    raw: line,
    codeOnly: codeOnlyChars.join(''),
    codeWithoutStrings: codeWithoutStringChars.join(''),
    codePreservingStrings: codePreservingStringChars.join(''),
    commentText: commentParts.join(' '),
    stringRanges,
    inMultilineString: startedInMultilineString && codeOnlyChars.length === 0,
    inBlockComment: startedInBlockComment && codeOnlyChars.length === 0,
    endState: state,
  };
}

export function scanLineTokens(rawLine, lang) {
  return scanLineWithState(rawLine, lang, 'none');
}

function inferInitialHunkState(lines, lang) {
  const usesSlashComment =
    lang === 'js' ||
    lang === 'ts' ||
    lang === 'go' ||
    lang === 'rust' ||
    lang === 'java' ||
    lang === 'c' ||
    lang === 'groovy';

  if (!usesSlashComment || !Array.isArray(lines) || lines.length === 0) {
    return 'none';
  }

  // Case 1: Hunk begins inside a block comment and closes with `*/` before any `/*`
  let seenOpen = false;
  for (const ln of lines) {
    if (ln.type === 'del') continue;
    const text = typeof ln.content === 'string' ? ln.content : '';
    if (text.length > MAX_REGEX_LINE_LENGTH) continue;
    const openIdx = text.indexOf('/*');
    const closeIdx = text.indexOf('*/');
    if (closeIdx !== -1 && (openIdx === -1 || closeIdx < openIdx) && !seenOpen) {
      return 'block-comment';
    }
    if (openIdx !== -1) {
      seenOpen = true;
      break;
    }
  }

  // Case 2: Entire hunk consists solely of JSDoc-style ` * ...` continuation lines (with at least one context line)
  if (lang === 'js' || lang === 'ts' || lang === 'java') {
    let nonEmptyCount = 0;
    let contextCount = 0;
    let allStarPrefixed = true;
    for (const ln of lines) {
      const text = typeof ln.content === 'string' ? ln.content : '';
      if (!text.trim()) continue;
      nonEmptyCount += 1;
      if (ln.type === 'context') contextCount += 1;
      if (!/^\s*\*(?:\s|$)/.test(text)) {
        allStarPrefixed = false;
        break;
      }
    }
    if (allStarPrefixed && nonEmptyCount >= 2 && contextCount >= 1) {
      return 'block-comment';
    }
  }

  return 'none';
}

/**
 * Scans all lines of a diff hunk with dual old/new cross-line lexer state tracks,
 * so deleted lines never corrupt the state of added lines and vice versa.
 */
export function scanHunkLines(lines, lang) {
  if (!Array.isArray(lines) || lines.length === 0) return [];
  const initState = inferInitialHunkState(lines, lang);
  let oldState = initState;
  let newState = initState;

  return lines.map((ln) => {
    const content = typeof ln.content === 'string' ? ln.content : '';
    if (ln.type === 'del') {
      const res = scanLineWithState(content, lang, oldState);
      oldState = res.endState;
      return res;
    }
    if (ln.type === 'add') {
      const res = scanLineWithState(content, lang, newState);
      newState = res.endState;
      return res;
    }
    // context line advances both tracks
    const resNew = scanLineWithState(content, lang, newState);
    if (oldState === newState) {
      oldState = resNew.endState;
    } else {
      const resOld = scanLineWithState(content, lang, oldState);
      oldState = resOld.endState;
    }
    newState = resNew.endState;
    return resNew;
  });
}

/**
 * Linear glob matcher supporting `*`, `**`, and `?` without backtracking RegExp risks.
 */
export function matchGlob(filePath, pattern) {
  const path = normalizePath(filePath);
  const pat = String(pattern || '').replace(/\\/g, '/').trim();
  if (!pat) return false;

  const pSegs = path.split('/');
  const gSegs = pat.split('/');

  function matchSegment(text, glob) {
    let ti = 0;
    let gi = 0;
    let starIdx = -1;
    let matchIdx = 0;
    while (ti < text.length) {
      if (gi < glob.length && (glob[gi] === '?' || glob[gi] === text[ti])) {
        ti += 1;
        gi += 1;
      } else if (gi < glob.length && glob[gi] === '*') {
        starIdx = gi;
        matchIdx = ti;
        gi += 1;
      } else if (starIdx !== -1) {
        gi = starIdx + 1;
        matchIdx += 1;
        ti = matchIdx;
      } else {
        return false;
      }
    }
    while (gi < glob.length && glob[gi] === '*') {
      gi += 1;
    }
    return gi === glob.length;
  }

  // If pattern has no '/', match against basename or full path
  if (gSegs.length === 1 && !pat.includes('**')) {
    return matchSegment(getBaseName(path), pat) || matchSegment(path, pat);
  }

  // Memoized DP over path segments
  const memo = new Map();
  function dp(pi, gi) {
    const key = `${pi}:${gi}`;
    if (memo.has(key)) return memo.get(key);
    let res = false;
    if (gi === gSegs.length) {
      res = pi === pSegs.length;
    } else if (gSegs[gi] === '**') {
      res = dp(pi, gi + 1) || (pi < pSegs.length && dp(pi + 1, gi));
    } else if (pi < pSegs.length && matchSegment(pSegs[pi], gSegs[gi])) {
      res = dp(pi + 1, gi + 1);
    }
    memo.set(key, res);
    return res;
  }

  return dp(0, 0);
}

export function truncateSnippet(text, maxLen = 140) {
  const clean = String(text ?? '').replace(/\r/g, '').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 3)}...`;
}
