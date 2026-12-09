import { normalizePath } from './text-utils.mjs';

const DIFF_GIT_RE = /^diff --git ("(?:[^"\\]|\\.)*"|\S+) ("(?:[^"\\]|\\.)*"|\S+)$/;
const HUNK_HEADER_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/;

const UTF8_ENCODER = new TextEncoder();
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: false });

function unquoteGitPath(raw) {
  if (!raw) return '';
  const s = raw.trim();
  if (!(s.startsWith('"') && s.endsWith('"'))) {
    return s;
  }
  const inner = s.slice(1, -1);
  const bytes = [];
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (ch === '\\' && i + 1 < inner.length) {
      const next = inner[i + 1];
      // Git encodes non-ASCII UTF-8 bytes as 3-digit octal sequences (\303\251)
      if (i + 3 < inner.length && /^[0-7]{3}$/.test(inner.slice(i + 1, i + 4))) {
        bytes.push(Number.parseInt(inner.slice(i + 1, i + 4), 8));
        i += 3;
        continue;
      }
      if (next === 't') bytes.push(0x09);
      else if (next === 'n') bytes.push(0x0a);
      else if (next === 'r') bytes.push(0x0d);
      else if (next === 'b') bytes.push(0x08);
      else if (next === 'f') bytes.push(0x0c);
      else if (next === 'a') bytes.push(0x07);
      else if (next === 'v') bytes.push(0x0b);
      else {
        for (const b of UTF8_ENCODER.encode(next)) bytes.push(b);
      }
      i += 1;
      continue;
    }
    const cp = inner.codePointAt(i);
    const charStr = String.fromCodePoint(cp);
    if (cp > 0xffff) i += 1;
    for (const b of UTF8_ENCODER.encode(charStr)) bytes.push(b);
  }
  return UTF8_DECODER.decode(new Uint8Array(bytes));
}

function parseHeaderPath(line, prefix) {
  const rest = line.slice(prefix.length).trim();
  // Strip optional tab timestamp in plain unified diffs (e.g. "--- a/foo.js\t2026-01-01")
  const tabIdx = rest.indexOf('\t');
  const raw = tabIdx >= 0 ? rest.slice(0, tabIdx) : rest;
  if (raw === '/dev/null') return '';
  return normalizePath(unquoteGitPath(raw));
}

function createEmptyFile(oldPath = '', newPath = '') {
  return {
    oldPath,
    newPath,
    path: newPath || oldPath,
    status: 'modified',
    isBinary: false,
    hunks: [],
    additions: 0,
    deletions: 0,
  };
}

/**
 * Parses standard git diff and plain unified diff text into normalized DiffFile[] objects.
 */
export function parseUnifiedDiff(diffText) {
  if (!diffText || typeof diffText !== 'string') return [];

  const rawLines = diffText.replace(/\r\n/g, '\n').split('\n');
  const files = [];
  let currentFile = null;
  let currentHunk = null;
  let oldCursor = 0;
  let newCursor = 0;

  function finalizeFile(file) {
    if (!file) return;
    if (!file.path) {
      file.path = file.newPath || file.oldPath;
    }
    if (file.status === 'modified') {
      if (!file.oldPath && file.newPath) file.status = 'added';
      else if (file.oldPath && !file.newPath) file.status = 'deleted';
      else if (file.oldPath && file.newPath && file.oldPath !== file.newPath) file.status = 'renamed';
    }
    files.push(file);
  }

  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i];

    // Start of a new git file diff
    if (line.startsWith('diff --git ')) {
      finalizeFile(currentFile);
      currentHunk = null;
      const m = DIFF_GIT_RE.exec(line);
      const oldP = m ? normalizePath(unquoteGitPath(m[1])) : '';
      const newP = m ? normalizePath(unquoteGitPath(m[2])) : '';
      currentFile = createEmptyFile(oldP, newP);
      continue;
    }

    // Start of plain unified diff without `diff --git`
    if (!currentHunk && line.startsWith('--- ') && i + 1 < rawLines.length && rawLines[i + 1].startsWith('+++ ')) {
      const oldP = parseHeaderPath(line, '--- ');
      const newP = parseHeaderPath(rawLines[i + 1], '+++ ');
      if (!currentFile || currentFile.hunks.length > 0 || (currentFile.oldPath && oldP && currentFile.oldPath !== oldP && currentFile.newPath !== newP)) {
        finalizeFile(currentFile);
        currentFile = createEmptyFile(oldP, newP);
      } else {
        if (oldP) currentFile.oldPath = oldP;
        if (newP) currentFile.newPath = newP;
        else if (rawLines[i + 1].includes('/dev/null')) currentFile.newPath = '';
        if (line.includes('/dev/null')) currentFile.oldPath = '';
        currentFile.path = currentFile.newPath || currentFile.oldPath;
      }
      i += 1;
      continue;
    }

    if (!currentFile) continue;

    // File metadata lines before hunks
    if (!currentHunk) {
      if (line.startsWith('new file mode ')) {
        currentFile.status = 'added';
        currentFile.oldPath = '';
        continue;
      }
      if (line.startsWith('deleted file mode ')) {
        currentFile.status = 'deleted';
        currentFile.newPath = '';
        currentFile.path = currentFile.oldPath;
        continue;
      }
      if (line.startsWith('rename from ')) {
        currentFile.status = 'renamed';
        currentFile.oldPath = normalizePath(unquoteGitPath(line.slice('rename from '.length)));
        continue;
      }
      if (line.startsWith('rename to ')) {
        currentFile.status = 'renamed';
        currentFile.newPath = normalizePath(unquoteGitPath(line.slice('rename to '.length)));
        currentFile.path = currentFile.newPath;
        continue;
      }
      if (line.startsWith('Binary files ') || line === 'GIT binary patch') {
        currentFile.isBinary = true;
        continue;
      }
      if (line.startsWith('--- ')) {
        const oldP = parseHeaderPath(line, '--- ');
        currentFile.oldPath = oldP;
        if (!oldP && currentFile.status === 'modified') currentFile.status = 'added';
        continue;
      }
      if (line.startsWith('+++ ')) {
        const newP = parseHeaderPath(line, '+++ ');
        currentFile.newPath = newP;
        if (!newP && currentFile.status === 'modified') currentFile.status = 'deleted';
        currentFile.path = currentFile.newPath || currentFile.oldPath;
        continue;
      }
    }

    // Hunk header
    const hunkMatch = HUNK_HEADER_RE.exec(line);
    if (hunkMatch) {
      const oldStart = Number.parseInt(hunkMatch[1], 10);
      const oldLines = hunkMatch[2] !== undefined ? Number.parseInt(hunkMatch[2], 10) : 1;
      const newStart = Number.parseInt(hunkMatch[3], 10);
      const newLines = hunkMatch[4] !== undefined ? Number.parseInt(hunkMatch[4], 10) : 1;
      const header = (hunkMatch[5] || '').trim();

      currentHunk = {
        oldStart,
        oldLines,
        newStart,
        newLines,
        header,
        lines: [],
      };
      currentFile.hunks.push(currentHunk);
      oldCursor = oldStart;
      newCursor = newStart;
      continue;
    }

    if (!currentHunk) continue;

    // Inside a hunk
    if (line.startsWith('\\ No newline at end of file')) {
      continue;
    }

    const prefix = line[0];
    if (prefix === '+') {
      currentHunk.lines.push({
        type: 'add',
        content: line.slice(1),
        oldLine: null,
        newLine: newCursor,
      });
      newCursor += 1;
      currentFile.additions += 1;
    } else if (prefix === '-') {
      currentHunk.lines.push({
        type: 'del',
        content: line.slice(1),
        oldLine: oldCursor,
        newLine: null,
      });
      oldCursor += 1;
      currentFile.deletions += 1;
    } else if (prefix === ' ') {
      currentHunk.lines.push({
        type: 'context',
        content: line.slice(1),
        oldLine: oldCursor,
        newLine: newCursor,
      });
      oldCursor += 1;
      newCursor += 1;
    } else if (line === '') {
      // Trailing newline at end of diff text, or blank context line in stripped patches
      const remainingOld = currentHunk.oldStart + currentHunk.oldLines - oldCursor;
      const remainingNew = currentHunk.newStart + currentHunk.newLines - newCursor;
      if (remainingOld > 0 && remainingNew > 0 && i < rawLines.length - 1) {
        currentHunk.lines.push({
          type: 'context',
          content: '',
          oldLine: oldCursor,
          newLine: newCursor,
        });
        oldCursor += 1;
        newCursor += 1;
      } else {
        currentHunk = null;
      }
    } else {
      // Non-hunk metadata (e.g. next diff header or git footer)
      currentHunk = null;
    }
  }

  finalizeFile(currentFile);
  return files;
}
