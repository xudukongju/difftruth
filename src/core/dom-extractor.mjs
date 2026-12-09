import { normalizePath } from './text-utils.mjs';

function parseLineNumber(raw) {
  if (raw === null || raw === undefined) return null;
  const n = Number.parseInt(String(raw).trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function getAttr(el, name) {
  if (!el) return '';
  if (typeof el.getAttribute === 'function') {
    return el.getAttribute(name) || '';
  }
  if (el.attributes && Object.prototype.hasOwnProperty.call(el.attributes, name)) {
    return el.attributes[name] || '';
  }
  return '';
}

function hasClass(el, cls) {
  if (!el) return false;
  if (el.classList && typeof el.classList.contains === 'function') {
    return el.classList.contains(cls);
  }
  const c = typeof el.className === 'string' ? el.className : getAttr(el, 'class');
  return c.split(/\s+/).includes(cls);
}

function isDifftruthUiNode(el) {
  if (!el || typeof el !== 'object') return false;
  return (
    getAttr(el, 'data-difftruth-ui') === 'true' ||
    hasClass(el, 'difftruth-inline-wrap') ||
    hasClass(el, 'difftruth-evidence-row') ||
    hasClass(el, 'difftruth-evidence-card')
  );
}

function extractCleanText(el) {
  if (!el) return '';
  if (isDifftruthUiNode(el)) return '';
  const children = el.childNodes;
  if (!children || typeof children.length !== 'number' || children.length === 0) {
    return String(el.textContent ?? '');
  }
  let out = '';
  for (let i = 0; i < children.length; i += 1) {
    const child = children[i];
    if (!child) continue;
    if (child.nodeType === 3) {
      out += String(child.nodeValue ?? child.textContent ?? '');
    } else if (child.nodeType === 1) {
      if (isDifftruthUiNode(child)) continue;
      out += extractCleanText(child);
    }
  }
  return out;
}

function cleanDiffCodeText(text, marker) {
  const raw = String(text ?? '').replace(/\r/g, '');
  if (marker && raw.startsWith(marker)) {
    return raw.slice(1);
  }
  return raw;
}

function parseHunkHeaderLine(text) {
  const m = /@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/.exec(String(text || ''));
  if (!m) return null;
  return {
    oldStart: Number.parseInt(m[1], 10),
    oldLines: m[2] ? Number.parseInt(m[2], 10) : 1,
    newStart: Number.parseInt(m[3], 10),
    newLines: m[4] ? Number.parseInt(m[4], 10) : 1,
    header: (m[5] || '').trim(),
  };
}

function extractFilePathFromContainer(container) {
  const candidates = [
    getAttr(container, 'data-tagsearch-path'),
    getAttr(container, 'data-path'),
    getAttr(container, 'data-file-path'),
  ];

  const headerLink =
    container.querySelector?.('.file-info a[title]') ||
    container.querySelector?.('[data-testid="diff-file-header"] a[title]') ||
    container.querySelector?.('[data-testid="diff-file-header"] a') ||
    container.querySelector?.('.file-header [data-path]') ||
    container.querySelector?.('.file-header a') ||
    container.querySelector?.('a.Link--primary[title]');

  if (headerLink) {
    candidates.push(
      getAttr(headerLink, 'data-path'),
      getAttr(headerLink, 'title'),
      headerLink.textContent?.trim(),
    );
  }

  for (const c of candidates) {
    if (c && c.trim()) {
      const cleaned = c.trim().replace(/\u200E/g, '');
      // Handle rename format "old/path → new/path"
      if (cleaned.includes('→')) {
        const parts = cleaned.split('→').map((s) => s.trim());
        return {
          oldPath: normalizePath(parts[0]),
          newPath: normalizePath(parts[1]),
          path: normalizePath(parts[1] || parts[0]),
          status: 'renamed',
        };
      }
      const norm = normalizePath(cleaned);
      return { oldPath: norm, newPath: norm, path: norm, status: 'modified' };
    }
  }
  return { oldPath: '', newPath: '', path: '', status: 'modified' };
}

function detectFileStatus(container, baseInfo) {
  const explicit = (
    getAttr(container, 'data-file-status') ||
    getAttr(container, 'data-change-type') ||
    ''
  ).toLowerCase();

  if (explicit === 'deleted' || explicit === 'removed') {
    return { ...baseInfo, newPath: '', status: 'deleted' };
  }
  if (explicit === 'added') {
    return { ...baseInfo, oldPath: '', status: 'added' };
  }
  if (explicit === 'renamed') {
    return { ...baseInfo, status: 'renamed' };
  }

  const deletedAttr = getAttr(container, 'data-file-deleted');
  if (deletedAttr === 'true') {
    return { ...baseInfo, newPath: '', status: 'deleted' };
  }

  const badgeText =
    container.querySelector?.('[data-testid="file-status-badge"], .diffstat, .file-info')?.textContent || '';
  if (/\bFile deleted\b/i.test(badgeText) || /\bDELETED\b/.test(badgeText)) {
    return { ...baseInfo, newPath: '', status: 'deleted' };
  }

  return baseInfo;
}

function extractClassicRows(container) {
  const rows = Array.from(container.querySelectorAll?.('tr') || []);
  const hunks = [];
  let currentHunk = null;

  function ensureHunk(headerText = '') {
    if (!currentHunk) {
      const parsed = parseHunkHeaderLine(headerText);
      currentHunk = {
        oldStart: parsed ? parsed.oldStart : 1,
        oldLines: parsed ? parsed.oldLines : 0,
        newStart: parsed ? parsed.newStart : 1,
        newLines: parsed ? parsed.newLines : 0,
        header: parsed ? parsed.header : '',
        lines: [],
      };
      hunks.push(currentHunk);
    }
  }

  for (const row of rows) {
    if (isDifftruthUiNode(row)) continue;
    // Check hunk header row
    const hunkCell = row.querySelector?.('td.blob-code-hunk, td[data-hunk-header]');
    if (hunkCell || hasClass(row, 'js-expandable-line')) {
      const parsed = parseHunkHeaderLine(hunkCell ? hunkCell.textContent : row.textContent);
      currentHunk = {
        oldStart: parsed ? parsed.oldStart : 1,
        oldLines: parsed ? parsed.oldLines : 0,
        newStart: parsed ? parsed.newStart : 1,
        newLines: parsed ? parsed.newLines : 0,
        header: parsed ? parsed.header : '',
        lines: [],
      };
      hunks.push(currentHunk);
      continue;
    }

    const codeCells = Array.from(row.querySelectorAll?.('td.blob-code') || []);
    if (codeCells.length === 0) continue;

    // Split diff row has 2 td.blob-code cells (left=old, right=new); unified has 1
    if (codeCells.length >= 2) {
      const numCells = Array.from(row.querySelectorAll?.('td.blob-num') || []);
      const leftCell = codeCells[0];
      const rightCell = codeCells[1];
      const leftNum = parseLineNumber(
        getAttr(numCells[0], 'data-line-number') || numCells[0]?.textContent,
      );
      const rightNum = parseLineNumber(
        getAttr(numCells[1], 'data-line-number') || numCells[1]?.textContent,
      );

      if (hasClass(leftCell, 'blob-code-deletion')) {
        ensureHunk();
        const inner = leftCell.querySelector?.('.blob-code-inner') || leftCell;
        const marker = getAttr(inner, 'data-code-marker') || '-';
        currentHunk.lines.push({
          type: 'del',
          content: cleanDiffCodeText(extractCleanText(inner), marker),
          oldLine: leftNum,
          newLine: null,
          domElement: leftCell,
        });
      }

      if (hasClass(rightCell, 'blob-code-addition')) {
        ensureHunk();
        const inner = rightCell.querySelector?.('.blob-code-inner') || rightCell;
        const marker = getAttr(inner, 'data-code-marker') || '+';
        currentHunk.lines.push({
          type: 'add',
          content: cleanDiffCodeText(extractCleanText(inner), marker),
          oldLine: null,
          newLine: rightNum,
          domElement: rightCell,
        });
      } else if (hasClass(rightCell, 'blob-code-context') || hasClass(leftCell, 'blob-code-context')) {
        ensureHunk();
        const ctxCell = hasClass(rightCell, 'blob-code-context') ? rightCell : leftCell;
        const inner = ctxCell.querySelector?.('.blob-code-inner') || ctxCell;
        currentHunk.lines.push({
          type: 'context',
          content: cleanDiffCodeText(extractCleanText(inner), getAttr(inner, 'data-code-marker')),
          oldLine: leftNum,
          newLine: rightNum,
          domElement: ctxCell,
        });
      }
      continue;
    }

    // Unified single-column classic row
    const cell = codeCells[0];
    const numCells = Array.from(row.querySelectorAll?.('td.blob-num') || []);
    const oldNum = parseLineNumber(getAttr(numCells[0], 'data-line-number') || numCells[0]?.textContent);
    const newNum = parseLineNumber(
      getAttr(numCells[1], 'data-line-number') || numCells[1]?.textContent,
    );
    const inner = cell.querySelector?.('.blob-code-inner') || cell;
    const marker = getAttr(inner, 'data-code-marker');

    if (hasClass(cell, 'blob-code-addition') || marker === '+') {
      ensureHunk();
      currentHunk.lines.push({
        type: 'add',
        content: cleanDiffCodeText(extractCleanText(inner), marker === '+' ? '+' : ''),
        oldLine: null,
        newLine: newNum ?? oldNum,
        domElement: row,
      });
    } else if (hasClass(cell, 'blob-code-deletion') || marker === '-') {
      ensureHunk();
      currentHunk.lines.push({
        type: 'del',
        content: cleanDiffCodeText(extractCleanText(inner), marker === '-' ? '-' : ''),
        oldLine: oldNum ?? newNum,
        newLine: null,
        domElement: row,
      });
    } else if (hasClass(cell, 'blob-code-context') || marker === ' ' || marker === '') {
      ensureHunk();
      currentHunk.lines.push({
        type: 'context',
        content: cleanDiffCodeText(extractCleanText(inner), marker),
        oldLine: oldNum,
        newLine: newNum,
        domElement: row,
      });
    }
  }

  return hunks;
}

function extractReactRows(container) {
  const hunks = [];
  let currentHunk = null;

  function ensureHunk(headerText = '') {
    if (!currentHunk) {
      const parsed = parseHunkHeaderLine(headerText);
      currentHunk = {
        oldStart: parsed ? parsed.oldStart : 1,
        oldLines: parsed ? parsed.oldLines : 0,
        newStart: parsed ? parsed.newStart : 1,
        newLines: parsed ? parsed.newLines : 0,
        header: parsed ? parsed.header : '',
        lines: [],
      };
      hunks.push(currentHunk);
    }
  }

  // React Files Changed DOM uses tr.diff-line-row or [data-testid="diff-line"] or [data-code-marker]
  const rows = Array.from(
    container.querySelectorAll?.(
      'tr.diff-line-row, tr.diff-hunk-row, [data-testid="diff-hunk-row"], [data-testid="diff-line-row"], tbody tr',
    ) || [],
  );

  for (const row of rows) {
    if (isDifftruthUiNode(row)) continue;
    // Hunk header
    const hunkAttr =
      hasClass(row, 'diff-hunk-row') ||
      getAttr(row, 'data-testid') === 'diff-hunk-row' ||
      Boolean(row.querySelector?.('.diff-hunk-cell, [data-testid="diff-hunk-header"]'));
    if (hunkAttr) {
      const parsed = parseHunkHeaderLine(row.textContent);
      currentHunk = {
        oldStart: parsed ? parsed.oldStart : 1,
        oldLines: parsed ? parsed.oldLines : 0,
        newStart: parsed ? parsed.newStart : 1,
        newLines: parsed ? parsed.newLines : 0,
        header: parsed ? parsed.header : '',
        lines: [],
      };
      hunks.push(currentHunk);
      continue;
    }

    const codeNodes = Array.from(
      row.querySelectorAll?.('[data-code-marker], td.diff-text-cell, [data-testid="diff-code-cell"]') || [],
    );
    if (codeNodes.length === 0) continue;

    // Deduplicate nested elements if both td and inner code have attributes
    const leafNodes = codeNodes.filter(
      (node) => !codeNodes.some((other) => other !== node && node.contains?.(other)),
    );

    const numNodes = Array.from(
      row.querySelectorAll?.('td.diff-line-number, [data-line-number]') || [],
    );

    // Split mode when two code cells exist on the same row
    if (leafNodes.length >= 2) {
      const leftNode = leafNodes[0];
      const rightNode = leafNodes[1];
      const leftMarker = getAttr(leftNode, 'data-code-marker');
      const rightMarker = getAttr(rightNode, 'data-code-marker');
      const leftNum = parseLineNumber(
        getAttr(leftNode, 'data-line-number') ||
          getAttr(numNodes[0], 'data-line-number') ||
          numNodes[0]?.textContent,
      );
      const rightNum = parseLineNumber(
        getAttr(rightNode, 'data-line-number') ||
          getAttr(numNodes[1], 'data-line-number') ||
          numNodes[1]?.textContent,
      );

      if (leftMarker === '-' || hasClass(leftNode, 'deletion')) {
        ensureHunk();
        currentHunk.lines.push({
          type: 'del',
          content: cleanDiffCodeText(extractCleanText(leftNode), leftMarker),
          oldLine: leftNum,
          newLine: null,
          domElement: leftNode.closest?.('td') || leftNode,
        });
      }
      if (rightMarker === '+' || hasClass(rightNode, 'addition')) {
        ensureHunk();
        currentHunk.lines.push({
          type: 'add',
          content: cleanDiffCodeText(extractCleanText(rightNode), rightMarker),
          oldLine: null,
          newLine: rightNum,
          domElement: rightNode.closest?.('td') || rightNode,
        });
      } else if (leftMarker === ' ' || rightMarker === ' ') {
        ensureHunk();
        currentHunk.lines.push({
          type: 'context',
          content: cleanDiffCodeText(extractCleanText(rightNode || leftNode), rightMarker || leftMarker),
          oldLine: leftNum,
          newLine: rightNum,
          domElement: row,
        });
      }
      continue;
    }

    // Unified single-column React row
    const node = leafNodes[0];
    const marker = getAttr(node, 'data-code-marker');
    const oldNum = parseLineNumber(
      getAttr(numNodes[0], 'data-line-number') || numNodes[0]?.textContent,
    );
    const newNum = parseLineNumber(
      getAttr(numNodes[1], 'data-line-number') || numNodes[1]?.textContent,
    );

    if (marker === '+' || hasClass(node, 'addition') || hasClass(row, 'addition')) {
      ensureHunk();
      currentHunk.lines.push({
        type: 'add',
        content: cleanDiffCodeText(extractCleanText(node), marker === '+' ? '+' : ''),
        oldLine: null,
        newLine: newNum ?? oldNum,
        domElement: row,
      });
    } else if (marker === '-' || hasClass(node, 'deletion') || hasClass(row, 'deletion')) {
      ensureHunk();
      currentHunk.lines.push({
        type: 'del',
        content: cleanDiffCodeText(extractCleanText(node), marker === '-' ? '-' : ''),
        oldLine: oldNum ?? newNum,
        newLine: null,
        domElement: row,
      });
    } else {
      ensureHunk();
      currentHunk.lines.push({
        type: 'context',
        content: cleanDiffCodeText(extractCleanText(node), marker),
        oldLine: oldNum,
        newLine: newNum,
        domElement: row,
      });
    }
  }

  return hunks;
}

/**
 * Extracts isomorphic DiffFile[] structures from both GitHub Classic DOM and
 * GitHub 2025-2026 React Files Changed DOM (unified and split views).
 */
export function extractDiffFilesFromDOM(rootDocument) {
  if (!rootDocument || typeof rootDocument.querySelectorAll !== 'function') {
    return [];
  }

  // Locate file containers across both Classic and React GitHub DOMs
  const classicNodes = Array.from(
    rootDocument.querySelectorAll('.file[data-tagsearch-path], .js-file, div.file[id^="diff-"]'),
  );
  const reactNodes = Array.from(
    rootDocument.querySelectorAll(
      '.diff-file, [data-testid="diff-file"], [class*="Diff-module__diff"]',
    ),
  );

  // Deduplicate containers (prefer outer unique file containers)
  const seen = new Set();
  const containers = [];
  for (const el of [...classicNodes, ...reactNodes]) {
    if (!el || seen.has(el)) continue;
    const isNested = containers.some((existing) => existing.contains?.(el));
    if (isNested) continue;
    seen.add(el);
    containers.push(el);
  }

  const files = [];

  for (const container of containers) {
    const baseInfo = extractFilePathFromContainer(container);
    if (!baseInfo.path) continue;
    const fileMeta = detectFileStatus(container, baseInfo);

    const isClassic = Boolean(container.querySelector?.('td.blob-code'));
    const hunks = isClassic ? extractClassicRows(container) : extractReactRows(container);

    let additions = 0;
    let deletions = 0;
    for (const h of hunks) {
      for (const ln of h.lines) {
        if (ln.type === 'add') additions += 1;
        else if (ln.type === 'del') deletions += 1;
      }
    }

    files.push({
      oldPath: fileMeta.oldPath,
      newPath: fileMeta.newPath,
      path: fileMeta.path,
      status: fileMeta.status,
      isBinary: false,
      hunks,
      additions,
      deletions,
      domContainer: container,
    });
  }

  return files;
}
