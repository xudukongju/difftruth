import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Allow standard gitrevisions syntax (branches, tags, SHAs, HEAD~2, main@{upstream}, HEAD^!)
// while blocking leading "-", whitespace, control characters, and shell metacharacters.
const VALID_REF_RE = /^[A-Za-z0-9._/@^~:{}!-]+$/;

const DEFAULT_MAX_UNTRACKED_FILES = 100;
const DEFAULT_MAX_UNTRACKED_BYTES = 512 * 1024;

export function validateGitRef(ref) {
  if (typeof ref !== 'string' || !ref.trim()) {
    throw new Error('Git ref for --base must be a non-empty string.');
  }
  const trimmed = ref.trim();
  if (trimmed.startsWith('-')) {
    throw new Error(`Invalid --base ref "${trimmed}": refs starting with "-" are rejected to prevent git option injection.`);
  }
  if (!VALID_REF_RE.test(trimmed)) {
    throw new Error(`Invalid --base ref "${trimmed}": contains disallowed characters.`);
  }
  return trimmed;
}

function formatDiffPath(relPath, prefix) {
  const full = `${prefix}/${relPath}`;
  if (/[\s"\\]/.test(full)) {
    return `"${full.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  return full;
}

function isBinaryBuffer(buf) {
  const sampleLen = Math.min(buf.length, 8192);
  for (let i = 0; i < sampleLen; i += 1) {
    if (buf[i] === 0) return true;
  }
  return false;
}

/**
 * Synthesizes unified diff hunks for untracked non-ignored text files
 * (`git ls-files --others --exclude-standard -z`), capped by file count and size.
 */
export function readUntrackedFilesDiff(cwd, options = {}) {
  const workDir = cwd || process.cwd();
  const maxFiles = options.maxFiles ?? DEFAULT_MAX_UNTRACKED_FILES;
  const maxFileBytes = options.maxFileBytes ?? DEFAULT_MAX_UNTRACKED_BYTES;

  let rawBuf;
  try {
    rawBuf = execFileSync('git', ['ls-files', '--others', '--exclude-standard', '-z'], {
      cwd: workDir,
      maxBuffer: 10 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    return '';
  }

  if (!rawBuf || rawBuf.length === 0) return '';

  const relPaths = rawBuf
    .toString('utf8')
    .split('\0')
    .filter(Boolean)
    .slice(0, maxFiles);

  const chunks = [];
  for (const relPath of relPaths) {
    const absPath = resolve(workDir, relPath);
    let stat;
    try {
      stat = lstatSync(absPath);
    } catch {
      continue;
    }
    if (!stat.isFile() || stat.size > maxFileBytes) continue;

    let buf;
    try {
      buf = readFileSync(absPath);
    } catch {
      continue;
    }
    if (isBinaryBuffer(buf)) continue;

    const text = buf.toString('utf8').replace(/\r\n/g, '\n');
    const lines = text.length === 0 ? [] : text.endsWith('\n') ? text.slice(0, -1).split('\n') : text.split('\n');
    const aPath = formatDiffPath(relPath, 'a');
    const bPath = formatDiffPath(relPath, 'b');

    const header = [
      `diff --git ${aPath} ${bPath}`,
      'new file mode 100644',
      '--- /dev/null',
      `+++ ${bPath}`,
    ];

    if (lines.length > 0) {
      header.push(`@@ -0,0 +1,${lines.length} @@`);
      for (const ln of lines) {
        header.push(`+${ln}`);
      }
    }
    chunks.push(header.join('\n'));
  }

  return chunks.join('\n');
}

export function runGitDiff(options = {}) {
  const cwd = options.cwd || process.cwd();
  const args = ['diff', '--no-color', '--no-ext-diff', '--unified=3'];

  if (options.staged) {
    args.push('--cached');
  } else if (options.base) {
    const safeRef = validateGitRef(options.base);
    args.push(`${safeRef}...HEAD`);
  }

  let diffText = '';
  try {
    diffText = execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: 50 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    const stderr = err && err.stderr ? String(err.stderr).trim() : '';
    // Fallback for repos without merge-base (e.g., direct commit diff `ref..HEAD` or `ref`)
    if (options.base && stderr.includes('no merge base')) {
      const safeRef = validateGitRef(options.base);
      diffText = execFileSync('git', ['diff', '--no-color', '--no-ext-diff', '--unified=3', safeRef], {
        cwd,
        encoding: 'utf8',
        maxBuffer: 50 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } else {
      throw new Error(stderr || (err && err.message) || 'Failed to execute git diff.');
    }
  }

  if (options.includeUntracked) {
    const untrackedDiff = readUntrackedFilesDiff(cwd);
    if (untrackedDiff) {
      diffText = diffText ? `${diffText.trimEnd()}\n${untrackedDiff}\n` : `${untrackedDiff}\n`;
    }
  }

  return diffText;
}
