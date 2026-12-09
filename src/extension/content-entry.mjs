import { CATEGORY_LABELS, DIFFTRUTH_VERSION } from '../core/constants.mjs';
import { extractDiffFilesFromDOM } from '../core/dom-extractor.mjs';
import { analyzeFiles } from '../core/engine.mjs';
import { formatMarkdown } from '../core/formatters.mjs';

const STRIP_HOST_ID = 'difftruth-strip-host';
const INLINE_STYLE_ID = 'difftruth-inline-styles';

const INLINE_STYLES = `
tr.difftruth-row-high > td:first-child,
td.difftruth-row-high {
  box-shadow: inset 3px 0 0 #cf222e !important;
}
tr.difftruth-row-medium > td:first-child,
td.difftruth-row-medium {
  box-shadow: inset 3px 0 0 #bf8700 !important;
}
tr.difftruth-row-info > td:first-child,
td.difftruth-row-info {
  box-shadow: inset 3px 0 0 #0969da !important;
}
tr.difftruth-row-active > td {
  box-shadow: inset 0 1.5px 0 #0969da, inset 0 -1.5px 0 #0969da !important;
}
tr.difftruth-row-active.difftruth-row-high > td:first-child {
  box-shadow: inset 3px 0 0 #cf222e, inset 0 1.5px 0 #0969da, inset 0 -1.5px 0 #0969da !important;
}
tr.difftruth-row-active.difftruth-row-medium > td:first-child {
  box-shadow: inset 3px 0 0 #bf8700, inset 0 1.5px 0 #0969da, inset 0 -1.5px 0 #0969da !important;
}
tr.difftruth-row-active.difftruth-row-info > td:first-child {
  box-shadow: inset 3px 0 0 #0969da, inset 0 1.5px 0 #0969da, inset 0 -1.5px 0 #0969da !important;
}
td.difftruth-row-active {
  outline: 2px solid #0969da !important;
  outline-offset: -2px;
}
.difftruth-inline-wrap {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-left: 10px;
  vertical-align: 1px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
.difftruth-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 18px;
  padding: 0 6px;
  border-radius: 4px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1;
  cursor: pointer;
  border: 1px solid transparent;
  background: transparent;
  transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
}
.difftruth-chip:focus-visible {
  outline: 2px solid #0969da;
  outline-offset: 1px;
}
.difftruth-chip-high {
  color: #cf222e;
  background: #ffebe9;
  border-color: rgba(207, 34, 46, 0.36);
}
.difftruth-chip-high:hover {
  background: #ffd7d5;
  border-color: rgba(207, 34, 46, 0.55);
}
.difftruth-chip-high[aria-expanded="true"] {
  color: #ffffff;
  background: #cf222e;
  border-color: #cf222e;
}
.difftruth-chip-medium {
  color: #9a6700;
  background: #fff8c5;
  border-color: rgba(154, 103, 0, 0.35);
}
.difftruth-chip-medium:hover {
  background: #fae17d;
  border-color: rgba(154, 103, 0, 0.55);
}
.difftruth-chip-medium[aria-expanded="true"] {
  color: #ffffff;
  background: #9a6700;
  border-color: #9a6700;
}
.difftruth-chip-info {
  color: #0969da;
  background: #ddf4ff;
  border-color: rgba(9, 105, 218, 0.34);
}
.difftruth-chip-info:hover {
  background: #b6e3ff;
  border-color: rgba(9, 105, 218, 0.55);
}
.difftruth-chip-info[aria-expanded="true"] {
  color: #ffffff;
  background: #0969da;
  border-color: #0969da;
}
tr.difftruth-evidence-row > td.difftruth-evidence-cell {
  padding: 8px 14px 10px 108px;
  background: #f6f8fa;
  border-top: 1px solid #d0d7de;
  border-bottom: 1px solid #d0d7de;
  white-space: normal;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
}
tr.difftruth-evidence-row:last-child > td.difftruth-evidence-cell {
  border-bottom: none;
}
.difftruth-evidence-card {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  max-width: 780px;
  padding: 9px 12px 9px 13px;
  border-radius: 6px;
  background: #ffffff;
  border: 1px solid #d0d7de;
  border-left: 3px solid #0969da;
  color: #1f2328;
  font-size: 12px;
  line-height: 1.45;
  white-space: normal;
  box-shadow: 0 1px 2px rgba(31, 35, 40, 0.04);
}
.difftruth-evidence-card-inline {
  margin: 6px 0 4px;
}
.difftruth-evidence-card[data-severity="high"] {
  border-left-color: #cf222e;
}
.difftruth-evidence-card[data-severity="medium"] {
  border-left-color: #bf8700;
}
.difftruth-evidence-card[data-severity="info"] {
  border-left-color: #0969da;
}
.difftruth-evidence-body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.difftruth-evidence-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
  font-size: 11px;
  line-height: 1.3;
  color: #59636e;
}
.difftruth-evidence-rule {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-weight: 700;
  color: #1f2328;
}
.difftruth-evidence-sev {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  padding: 1px 5px;
  border-radius: 3px;
}
.difftruth-evidence-sev-high {
  color: #cf222e;
  background: #ffebe9;
}
.difftruth-evidence-sev-medium {
  color: #9a6700;
  background: #fff8c5;
}
.difftruth-evidence-sev-info {
  color: #0969da;
  background: #ddf4ff;
}
.difftruth-evidence-loc {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11px;
  color: #59636e;
}
.difftruth-evidence-dot {
  color: #8c959f;
}
.difftruth-evidence-msg {
  color: #1f2328;
  font-size: 12px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.difftruth-evidence-close {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: #59636e;
  border-radius: 4px;
  padding: 2px 6px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 11px;
  font-weight: 500;
  line-height: 1.3;
  cursor: pointer;
  flex-shrink: 0;
}
.difftruth-evidence-close:hover {
  color: #1f2328;
  background: #f3f4f6;
  border-color: #d0d7de;
}
[data-color-mode="dark"] tr.difftruth-row-high > td:first-child,
[data-color-mode="dark"] td.difftruth-row-high {
  box-shadow: inset 3px 0 0 #f85149 !important;
}
[data-color-mode="dark"] tr.difftruth-row-medium > td:first-child,
[data-color-mode="dark"] td.difftruth-row-medium {
  box-shadow: inset 3px 0 0 #d29922 !important;
}
[data-color-mode="dark"] tr.difftruth-row-info > td:first-child,
[data-color-mode="dark"] td.difftruth-row-info {
  box-shadow: inset 3px 0 0 #58a6ff !important;
}
[data-color-mode="dark"] tr.difftruth-row-active > td {
  box-shadow: inset 0 1.5px 0 #58a6ff, inset 0 -1.5px 0 #58a6ff !important;
}
[data-color-mode="dark"] tr.difftruth-row-active.difftruth-row-high > td:first-child {
  box-shadow: inset 3px 0 0 #f85149, inset 0 1.5px 0 #58a6ff, inset 0 -1.5px 0 #58a6ff !important;
}
[data-color-mode="dark"] tr.difftruth-row-active.difftruth-row-medium > td:first-child {
  box-shadow: inset 3px 0 0 #d29922, inset 0 1.5px 0 #58a6ff, inset 0 -1.5px 0 #58a6ff !important;
}
[data-color-mode="dark"] tr.difftruth-row-active.difftruth-row-info > td:first-child {
  box-shadow: inset 3px 0 0 #58a6ff, inset 0 1.5px 0 #58a6ff, inset 0 -1.5px 0 #58a6ff !important;
}
[data-color-mode="dark"] td.difftruth-row-active {
  outline-color: #58a6ff !important;
}
[data-color-mode="dark"] .difftruth-chip-high {
  color: #ff7b72;
  background: rgba(248, 81, 73, 0.18);
  border-color: rgba(248, 81, 73, 0.44);
}
[data-color-mode="dark"] .difftruth-chip-high:hover {
  background: rgba(248, 81, 73, 0.28);
  border-color: rgba(248, 81, 73, 0.65);
}
[data-color-mode="dark"] .difftruth-chip-high[aria-expanded="true"] {
  color: #0d1117;
  background: #ff7b72;
  border-color: #ff7b72;
}
[data-color-mode="dark"] .difftruth-chip-medium {
  color: #e3b341;
  background: rgba(210, 153, 34, 0.18);
  border-color: rgba(210, 153, 34, 0.44);
}
[data-color-mode="dark"] .difftruth-chip-medium:hover {
  background: rgba(210, 153, 34, 0.28);
  border-color: rgba(210, 153, 34, 0.65);
}
[data-color-mode="dark"] .difftruth-chip-medium[aria-expanded="true"] {
  color: #0d1117;
  background: #e3b341;
  border-color: #e3b341;
}
[data-color-mode="dark"] .difftruth-chip-info {
  color: #79c0ff;
  background: rgba(56, 139, 253, 0.18);
  border-color: rgba(56, 139, 253, 0.44);
}
[data-color-mode="dark"] .difftruth-chip-info:hover {
  background: rgba(56, 139, 253, 0.28);
  border-color: rgba(56, 139, 253, 0.65);
}
[data-color-mode="dark"] .difftruth-chip-info[aria-expanded="true"] {
  color: #0d1117;
  background: #79c0ff;
  border-color: #79c0ff;
}
[data-color-mode="dark"] tr.difftruth-evidence-row > td.difftruth-evidence-cell {
  background: #0d1117;
  border-top-color: #30363d;
  border-bottom-color: #30363d;
}
[data-color-mode="dark"] .difftruth-evidence-card {
  background: #161b22;
  border-color: #30363d;
  color: #e6edf3;
  box-shadow: none;
}
[data-color-mode="dark"] .difftruth-evidence-card[data-severity="high"] {
  border-left-color: #f85149;
}
[data-color-mode="dark"] .difftruth-evidence-card[data-severity="medium"] {
  border-left-color: #d29922;
}
[data-color-mode="dark"] .difftruth-evidence-card[data-severity="info"] {
  border-left-color: #58a6ff;
}
[data-color-mode="dark"] .difftruth-evidence-rule {
  color: #f0f6fc;
}
[data-color-mode="dark"] .difftruth-evidence-meta,
[data-color-mode="dark"] .difftruth-evidence-loc {
  color: #8b949e;
}
[data-color-mode="dark"] .difftruth-evidence-dot {
  color: #484f58;
}
[data-color-mode="dark"] .difftruth-evidence-msg {
  color: #e6edf3;
}
[data-color-mode="dark"] .difftruth-evidence-sev-high {
  color: #ff7b72;
  background: rgba(248, 81, 73, 0.16);
}
[data-color-mode="dark"] .difftruth-evidence-sev-medium {
  color: #e3b341;
  background: rgba(210, 153, 34, 0.16);
}
[data-color-mode="dark"] .difftruth-evidence-sev-info {
  color: #79c0ff;
  background: rgba(56, 139, 253, 0.16);
}
[data-color-mode="dark"] .difftruth-evidence-close {
  color: #8b949e;
}
[data-color-mode="dark"] .difftruth-evidence-close:hover {
  color: #e6edf3;
  background: #21262d;
  border-color: #30363d;
}
[data-difftruth-hidden="true"] {
  display: none !important;
}
`;

const SHADOW_STYLES = `
:host {
  display: block;
  margin: 0 0 12px 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
}
.strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  height: 36px;
  padding: 0 12px;
  border-radius: 6px;
  border: 1px solid var(--dt-border);
  background: var(--dt-bg);
  color: var(--dt-ink);
  font-size: 12px;
  line-height: 1;
  box-sizing: border-box;
}
.strip[data-theme="light"] {
  --dt-bg: #f6f8fa;
  --dt-border: #d0d7de;
  --dt-divider: #d8dee4;
  --dt-ink: #1f2328;
  --dt-muted: #59636e;
  --dt-focus: #0969da;
  --dt-btn-bg: #ffffff;
  --dt-btn-hover: #f3f4f6;
  --dt-btn-active-bg: #0969da;
  --dt-btn-active-ink: #ffffff;
  --dt-high-ink: #cf222e;
  --dt-high-bg: #ffebe9;
  --dt-high-bd: #ffcecb;
  --dt-med-ink: #9a6700;
  --dt-med-bg: #fff8c5;
  --dt-med-bd: #fae17d;
  --dt-info-ink: #0969da;
  --dt-info-bg: #ddf4ff;
  --dt-info-bd: #b6e3ff;
  --dt-clean-ink: #1a7f37;
  --dt-clean-bg: #dafbe1;
  --dt-clean-bd: #aceebb;
  --dt-cat-bg: rgba(255, 255, 255, 0.7);
}
.strip[data-theme="dark"] {
  --dt-bg: #161b22;
  --dt-border: #30363d;
  --dt-divider: #30363d;
  --dt-ink: #e6edf3;
  --dt-muted: #8b949e;
  --dt-focus: #58a6ff;
  --dt-btn-bg: #21262d;
  --dt-btn-hover: #30363d;
  --dt-btn-active-bg: #1f6feb;
  --dt-btn-active-ink: #ffffff;
  --dt-high-ink: #ff7b72;
  --dt-high-bg: rgba(248, 81, 73, 0.15);
  --dt-high-bd: rgba(248, 81, 73, 0.4);
  --dt-med-ink: #e3b341;
  --dt-med-bg: rgba(210, 153, 34, 0.15);
  --dt-med-bd: rgba(210, 153, 34, 0.4);
  --dt-info-ink: #79c0ff;
  --dt-info-bg: rgba(56, 139, 253, 0.15);
  --dt-info-bd: rgba(56, 139, 253, 0.4);
  --dt-clean-ink: #3fb950;
  --dt-clean-bg: rgba(46, 160, 67, 0.15);
  --dt-clean-bd: rgba(46, 160, 67, 0.4);
  --dt-cat-bg: rgba(13, 17, 23, 0.35);
}
.left, .right {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.brand {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--dt-ink);
  white-space: nowrap;
}
.divider {
  width: 1px;
  height: 14px;
  background: var(--dt-divider);
  flex-shrink: 0;
}
.pills {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow: hidden;
  white-space: nowrap;
}
.pill {
  display: inline-flex;
  align-items: center;
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  border: 1px solid transparent;
  white-space: nowrap;
}
.pill-high { color: var(--dt-high-ink); background: var(--dt-high-bg); border-color: var(--dt-high-bd); }
.pill-med { color: var(--dt-med-ink); background: var(--dt-med-bg); border-color: var(--dt-med-bd); }
.pill-info { color: var(--dt-info-ink); background: var(--dt-info-bg); border-color: var(--dt-info-bd); }
.pill-clean { color: var(--dt-clean-ink); background: var(--dt-clean-bg); border-color: var(--dt-clean-bd); }
.pill-cat {
  color: var(--dt-muted);
  border-color: var(--dt-border);
  background: var(--dt-cat-bg);
  font-weight: 500;
}
.nav-group {
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--dt-border);
  border-radius: 5px;
  overflow: hidden;
  background: var(--dt-btn-bg);
}
.nav-count {
  padding: 0 8px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--dt-muted);
  border-left: 1px solid var(--dt-border);
  border-right: 1px solid var(--dt-border);
  line-height: 24px;
}
.btn {
  appearance: none;
  border: 1px solid var(--dt-border);
  background: var(--dt-btn-bg);
  color: var(--dt-ink);
  border-radius: 5px;
  height: 24px;
  padding: 0 9px;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
}
.btn:hover:not(:disabled) {
  background: var(--dt-btn-hover);
}
.btn:focus-visible {
  outline: 2px solid var(--dt-focus);
  outline-offset: -1px;
}
.btn:disabled {
  opacity: 0.45;
  cursor: default;
}
.nav-group .btn {
  border: none;
  border-radius: 0;
  height: 24px;
  padding: 0 8px;
}
.btn-active {
  background: var(--dt-btn-active-bg);
  color: var(--dt-btn-active-ink);
  border-color: var(--dt-btn-active-bg);
}
.btn-active:hover:not(:disabled) {
  background: var(--dt-btn-active-bg);
  opacity: 0.92;
}
@media (max-width: 860px) {
  .pill-cat, .divider-cat { display: none; }
}
`;

const state = {
  report: null,
  extractedFiles: [],
  navigableFindings: [],
  activeIndex: -1,
  flaggedOnly: false,
  isRendering: false,
  debounceTimer: null,
  activeRowEl: null,
  lastFingerprint: '',
  domObserver: null,
};

function isDiffPage() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false;
  if (document.documentElement?.dataset?.difftruthDemo === 'true') return true;
  const path = window.location.pathname || '';
  return (
    /^\/[^/]+\/[^/]+\/pull\/\d+(?:\/(?:files|changes|commits)(?:\/.*)?)?\/?$/.test(path) ||
    /^\/[^/]+\/[^/]+\/commit\/[0-9a-f]+/i.test(path) ||
    /^\/[^/]+\/[^/]+\/compare\//.test(path)
  );
}

function detectTheme() {
  const html = document.documentElement;
  const colorMode = html?.getAttribute('data-color-mode') || '';
  if (colorMode === 'dark') return 'dark';
  if (colorMode === 'light') return 'light';
  if (colorMode === 'auto' && typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  const darkTheme = html?.getAttribute('data-dark-theme');
  if (darkTheme && colorMode !== 'light' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

function ensureInlineStyles() {
  if (document.getElementById(INLINE_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = INLINE_STYLE_ID;
  style.setAttribute('data-difftruth-ui', 'true');
  style.textContent = INLINE_STYLES;
  (document.head || document.documentElement).appendChild(style);
}

function clearInlineMarkers() {
  for (const el of document.querySelectorAll(
    '.difftruth-inline-wrap, .difftruth-evidence-row, .difftruth-evidence-card',
  )) {
    el.remove();
  }
  for (const el of document.querySelectorAll(
    '.difftruth-row-high, .difftruth-row-medium, .difftruth-row-info, .difftruth-row-active',
  )) {
    el.classList.remove(
      'difftruth-row-high',
      'difftruth-row-medium',
      'difftruth-row-info',
      'difftruth-row-active',
    );
  }
  for (const el of document.querySelectorAll('[data-difftruth-hidden="true"]')) {
    el.removeAttribute('data-difftruth-hidden');
  }
  state.activeRowEl = null;
}

function teardown() {
  clearInlineMarkers();
  const host = document.getElementById(STRIP_HOST_ID);
  if (host) host.remove();
  state.report = null;
  state.extractedFiles = [];
  state.navigableFindings = [];
  state.activeIndex = -1;
  state.lastFingerprint = '';
}

function findMountAnchor(extractedFiles) {
  const selectors = [
    '#files',
    '[data-testid="diff-list"]',
    '.js-diff-progressive-container',
    '.diff-view',
    'main',
  ];
  for (const sel of selectors) {
    const el = document.querySelector(sel);
    if (el && el.parentElement) return el;
  }
  const firstFileEl = extractedFiles[0]?.domContainer;
  if (firstFileEl && firstFileEl.parentElement) return firstFileEl;
  return document.body?.firstElementChild || null;
}

function findAnchorCellForRow(el) {
  if (!el) return null;
  if (el.tagName === 'TD') {
    return el.querySelector('.blob-code-inner, [data-code-marker]') || el;
  }
  return (
    el.querySelector('td.blob-code .blob-code-inner') ||
    el.querySelector('td.blob-code') ||
    el.querySelector('[data-code-marker]') ||
    el.querySelector('td:last-child') ||
    el
  );
}

function applyFlaggedFilter() {
  if (!state.report) return;
  const flaggedPaths = new Set(state.report.findings.map((f) => f.file));
  for (const ef of state.extractedFiles) {
    if (!ef.domContainer) continue;
    if (state.flaggedOnly && !flaggedPaths.has(ef.path)) {
      ef.domContainer.setAttribute('data-difftruth-hidden', 'true');
    } else {
      ef.domContainer.removeAttribute('data-difftruth-hidden');
    }
  }
}

function buildEvidenceCard(finding, onClose, inlineMode = false) {
  const card = document.createElement('div');
  card.className = inlineMode
    ? 'difftruth-evidence-card difftruth-evidence-card-inline'
    : 'difftruth-evidence-card';
  card.setAttribute('data-difftruth-ui', 'true');
  card.setAttribute('data-severity', finding.severity);
  card.setAttribute('role', 'note');

  const body = document.createElement('div');
  body.className = 'difftruth-evidence-body';

  const meta = document.createElement('div');
  meta.className = 'difftruth-evidence-meta';

  const rule = document.createElement('span');
  rule.className = 'difftruth-evidence-rule';
  rule.textContent = finding.ruleId;
  meta.appendChild(rule);

  const sev = document.createElement('span');
  sev.className = `difftruth-evidence-sev difftruth-evidence-sev-${finding.severity}`;
  sev.textContent = finding.severity;
  meta.appendChild(sev);

  const catLabel = CATEGORY_LABELS[finding.category] || finding.category;
  if (catLabel) {
    const dot1 = document.createElement('span');
    dot1.className = 'difftruth-evidence-dot';
    dot1.textContent = '·';
    meta.appendChild(dot1);

    const cat = document.createElement('span');
    cat.textContent = catLabel;
    meta.appendChild(cat);
  }

  if (finding.file) {
    const dot2 = document.createElement('span');
    dot2.className = 'difftruth-evidence-dot';
    dot2.textContent = '·';
    meta.appendChild(dot2);

    const loc = document.createElement('span');
    loc.className = 'difftruth-evidence-loc';
    loc.textContent = finding.line ? `${finding.file}:${finding.line}` : finding.file;
    meta.appendChild(loc);
  }

  const msg = document.createElement('div');
  msg.className = 'difftruth-evidence-msg';
  msg.textContent = finding.message;

  body.appendChild(meta);
  body.appendChild(msg);
  card.appendChild(body);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'difftruth-evidence-close';
  closeBtn.textContent = 'Dismiss';
  closeBtn.setAttribute('aria-label', `Dismiss ${finding.ruleId} evidence`);
  closeBtn.addEventListener('click', (evt) => {
    evt.stopPropagation();
    onClose();
  });
  card.appendChild(closeBtn);

  return card;
}

function applyInlineMarkers(report, extractedFiles) {
  ensureInlineStyles();
  const fileContainerByPath = new Map();
  for (const ef of extractedFiles) {
    if (ef.domContainer) fileContainerByPath.set(ef.path, ef.domContainer);
  }

  // Group findings by target DOM element so multiple findings on one line share a clean wrapper
  const byElement = new Map();
  const navigable = [];

  for (const finding of report.findings) {
    const targetEl = finding.domElement || fileContainerByPath.get(finding.file) || null;
    navigable.push({ finding, targetEl });
    if (!targetEl) continue;
    if (!byElement.has(targetEl)) byElement.set(targetEl, []);
    byElement.get(targetEl).push(finding);
  }

  // Order keyboard navigation (] / [) top-to-bottom by DOM position so jumping never bounces erratically
  navigable.sort((a, b) => {
    if (a.targetEl && b.targetEl && a.targetEl !== b.targetEl && typeof a.targetEl.compareDocumentPosition === 'function') {
      const pos = a.targetEl.compareDocumentPosition(b.targetEl);
      if (pos & 4) return -1; // DOCUMENT_POSITION_FOLLOWING
      if (pos & 2) return 1; // DOCUMENT_POSITION_PRECEDING
    }
    return 0;
  });

  state.navigableFindings = navigable;

  for (const [el, list] of byElement.entries()) {
    const topSev = list.some((f) => f.severity === 'high')
      ? 'high'
      : list.some((f) => f.severity === 'medium')
        ? 'medium'
        : 'info';

    if (el.tagName === 'TR' || el.tagName === 'TD') {
      el.classList.add(`difftruth-row-${topSev}`);
    }

    const hostCell = findAnchorCellForRow(el);
    if (!hostCell) continue;

    const wrap = document.createElement('span');
    wrap.className = 'difftruth-inline-wrap';
    wrap.setAttribute('data-difftruth-ui', 'true');

    for (const f of list) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `difftruth-chip difftruth-chip-${f.severity}`;
      chip.textContent = f.ruleId;
      chip.title = `${f.ruleId} (${f.severity.toUpperCase()}): ${f.message}`;
      chip.setAttribute('aria-expanded', 'false');

      let panelEl = null;

      const closePanel = () => {
        if (panelEl) {
          panelEl.remove();
          panelEl = null;
        }
        chip.setAttribute('aria-expanded', 'false');
      };

      chip.addEventListener('click', (evt) => {
        evt.stopPropagation();
        if (panelEl && panelEl.isConnected) {
          closePanel();
          return;
        }
        panelEl = null;

        if (el.tagName === 'TR' && el.parentElement) {
          const evRow = document.createElement('tr');
          evRow.className = 'difftruth-evidence-row';
          evRow.setAttribute('data-difftruth-ui', 'true');

          const evCell = document.createElement('td');
          evCell.className = 'difftruth-evidence-cell';
          const colCount = Math.max(1, el.cells?.length || 3);
          evCell.colSpan = colCount;
          evCell.appendChild(buildEvidenceCard(f, closePanel, false));
          evRow.appendChild(evCell);

          // Insert after any already-open evidence rows for this same code row
          let insertAfter = el;
          while (insertAfter.nextElementSibling?.classList?.contains('difftruth-evidence-row')) {
            insertAfter = insertAfter.nextElementSibling;
          }
          insertAfter.parentElement.insertBefore(evRow, insertAfter.nextSibling);
          panelEl = evRow;
        } else {
          const card = buildEvidenceCard(f, closePanel, true);
          hostCell.appendChild(card);
          panelEl = card;
        }

        chip.setAttribute('aria-expanded', 'true');

        const navIdx = state.navigableFindings.findIndex((item) => item.finding === f);
        if (navIdx >= 0) {
          focusFindingAt(navIdx, { scroll: false });
        }
      });

      wrap.appendChild(chip);
    }

    hostCell.appendChild(wrap);
  }
}

function focusFindingAt(index, options = {}) {
  if (state.navigableFindings.length === 0) return;
  const total = state.navigableFindings.length;
  const nextIdx = ((index % total) + total) % total;
  state.activeIndex = nextIdx;

  if (state.activeRowEl) {
    state.activeRowEl.classList.remove('difftruth-row-active');
    state.activeRowEl = null;
  }

  const item = state.navigableFindings[nextIdx];
  if (item && item.targetEl) {
    item.targetEl.classList.add('difftruth-row-active');
    state.activeRowEl = item.targetEl;
    if (options.scroll !== false) {
      item.targetEl.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    }
  }
  updateStripCounter();
}

function updateStripCounter() {
  const host = document.getElementById(STRIP_HOST_ID);
  const countEl = host?.shadowRoot?.querySelector('[data-dt-counter]');
  if (!countEl) return;
  const total = state.navigableFindings.length;
  const current = state.activeIndex >= 0 ? state.activeIndex + 1 : 0;
  countEl.textContent = total > 0 ? `${current}/${total}` : '0/0';
}

async function copyMarkdownReport(btn) {
  if (!state.report) return;
  const md = formatMarkdown(state.report);
  let ok = false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(md);
      ok = true;
    }
  } catch {
    ok = false;
  }

  if (!ok) {
    const ta = document.createElement('textarea');
    ta.setAttribute('data-difftruth-ui', 'true');
    ta.value = md;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      ok = true;
    } catch {
      ok = false;
    }
    ta.remove();
  }

  if (btn) {
    const orig = btn.textContent;
    btn.textContent = ok ? 'Copied' : 'Copy failed';
    setTimeout(() => {
      btn.textContent = orig;
    }, 1600);
  }
}

function renderStrip(report, extractedFiles) {
  let host = document.getElementById(STRIP_HOST_ID);
  if (!host) {
    host = document.createElement('div');
    host.id = STRIP_HOST_ID;
    host.setAttribute('data-difftruth-ui', 'true');
    host.setAttribute('data-difftruth-version', DIFFTRUTH_VERSION);
    host.attachShadow({ mode: 'open' });
    const anchor = findMountAnchor(extractedFiles);
    if (anchor && anchor.parentElement) {
      anchor.parentElement.insertBefore(host, anchor);
    } else if (document.body) {
      document.body.prepend(host);
    }
  }

  const shadow = host.shadowRoot;
  while (shadow.firstChild) shadow.firstChild.remove();

  const style = document.createElement('style');
  style.textContent = SHADOW_STYLES;
  shadow.appendChild(style);

  const strip = document.createElement('div');
  strip.className = 'strip';
  strip.setAttribute('role', 'region');
  strip.setAttribute('aria-label', 'difftruth Integrity Strip');
  strip.setAttribute('data-theme', detectTheme());

  // Left: wordmark + pills
  const left = document.createElement('div');
  left.className = 'left';

  const brand = document.createElement('span');
  brand.className = 'brand';
  brand.textContent = 'difftruth';
  left.appendChild(brand);

  const brandDiv = document.createElement('span');
  brandDiv.className = 'divider';
  brandDiv.setAttribute('aria-hidden', 'true');
  left.appendChild(brandDiv);

  const pills = document.createElement('div');
  pills.className = 'pills';

  const { summary } = report;
  if (summary.total === 0) {
    const cleanPill = document.createElement('span');
    cleanPill.className = 'pill pill-clean';
    cleanPill.textContent = `Clean · 0 flags`;
    pills.appendChild(cleanPill);
  } else {
    if (summary.high > 0) {
      const p = document.createElement('span');
      p.className = 'pill pill-high';
      p.textContent = `${summary.high} High`;
      pills.appendChild(p);
    }
    if (summary.medium > 0) {
      const p = document.createElement('span');
      p.className = 'pill pill-med';
      p.textContent = `${summary.medium} Medium`;
      pills.appendChild(p);
    }
    if (summary.info > 0) {
      const p = document.createElement('span');
      p.className = 'pill pill-info';
      p.textContent = `${summary.info} Info`;
      pills.appendChild(p);
    }
    const catEntries = Object.entries(summary.byCategory).filter(([, count]) => count > 0);
    if (catEntries.length > 0) {
      const catDiv = document.createElement('span');
      catDiv.className = 'divider divider-cat';
      catDiv.setAttribute('aria-hidden', 'true');
      pills.appendChild(catDiv);
    }
    for (const [catKey, count] of catEntries) {
      const p = document.createElement('span');
      p.className = 'pill pill-cat';
      p.textContent = `${CATEGORY_LABELS[catKey] || catKey} ${count}`;
      pills.appendChild(p);
    }
  }

  left.appendChild(pills);
  strip.appendChild(left);

  // Right: 3 restrained controls (Prev/Next, Flagged only, Copy Markdown)
  const right = document.createElement('div');
  right.className = 'right';

  const navGroup = document.createElement('div');
  navGroup.className = 'nav-group';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'btn';
  prevBtn.textContent = 'Prev';
  prevBtn.title = 'Previous finding ([)';
  prevBtn.disabled = summary.total === 0;
  prevBtn.addEventListener('click', () => {
    focusFindingAt(state.activeIndex <= 0 ? state.navigableFindings.length - 1 : state.activeIndex - 1);
  });

  const counter = document.createElement('span');
  counter.className = 'nav-count';
  counter.setAttribute('data-dt-counter', 'true');
  counter.textContent = summary.total > 0 ? `0/${summary.total}` : '0/0';

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'btn';
  nextBtn.textContent = 'Next';
  nextBtn.title = 'Next finding (])';
  nextBtn.disabled = summary.total === 0;
  nextBtn.addEventListener('click', () => {
    focusFindingAt(state.activeIndex + 1);
  });

  navGroup.appendChild(prevBtn);
  navGroup.appendChild(counter);
  navGroup.appendChild(nextBtn);
  right.appendChild(navGroup);

  const filterBtn = document.createElement('button');
  filterBtn.type = 'button';
  filterBtn.className = state.flaggedOnly ? 'btn btn-active' : 'btn';
  filterBtn.textContent = 'Flagged only';
  filterBtn.setAttribute('aria-pressed', String(state.flaggedOnly));
  filterBtn.disabled = summary.total === 0;
  filterBtn.addEventListener('click', () => {
    state.flaggedOnly = !state.flaggedOnly;
    filterBtn.className = state.flaggedOnly ? 'btn btn-active' : 'btn';
    filterBtn.setAttribute('aria-pressed', String(state.flaggedOnly));
    applyFlaggedFilter();
  });
  right.appendChild(filterBtn);

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'btn';
  copyBtn.textContent = 'Copy Markdown';
  copyBtn.addEventListener('click', () => {
    copyMarkdownReport(copyBtn);
  });
  right.appendChild(copyBtn);

  strip.appendChild(right);
  shadow.appendChild(strip);
}

export function computeDiffFingerprint(extracted) {
  if (!Array.isArray(extracted) || extracted.length === 0) return '';
  const parts = [];
  for (const file of extracted) {
    parts.push(`${file.path}|${file.status}|${file.additions}|${file.deletions}|${file.hunks.length}`);
    for (const h of file.hunks) {
      parts.push(`@${h.oldStart},${h.newStart}:${h.lines.length}`);
      for (const ln of h.lines) {
        parts.push(`${ln.type[0]}${ln.newLine ?? ln.oldLine ?? 0}:${ln.content}`);
      }
    }
  }
  return parts.join('\n');
}

export function scanAndRender(options = {}) {
  if (state.isRendering) return false;
  state.isRendering = true;
  let rendered = false;
  try {
    if (!isDiffPage()) {
      teardown();
      return false;
    }

    // Extract non-destructively (dom-extractor ignores [data-difftruth-ui="true"] nodes)
    // so unchanged diffs skip redraw and preserve expanded evidence cards.
    const extracted = extractDiffFilesFromDOM(document);
    if (extracted.length === 0) {
      teardown();
      return false;
    }

    const fingerprint = computeDiffFingerprint(extracted);
    if (!options.force && fingerprint === state.lastFingerprint && document.getElementById(STRIP_HOST_ID)) {
      return false;
    }

    clearInlineMarkers();

    const report = analyzeFiles(extracted);
    state.report = report;
    state.extractedFiles = extracted;
    state.activeIndex = -1;
    state.lastFingerprint = fingerprint;

    renderStrip(report, extracted);
    applyInlineMarkers(report, extracted);
    applyFlaggedFilter();
    rendered = true;
    return true;
  } finally {
    // Drain MutationRecords produced by our own DOM updates before releasing the guard
    state.domObserver?.takeRecords?.();
    state.isRendering = false;
  }
}

function isOwnUiNode(node) {
  if (!node || typeof node !== 'object') return false;
  if (node.id === STRIP_HOST_ID || node.id === INLINE_STYLE_ID) return true;
  if (node.getAttribute?.('data-difftruth-ui') === 'true') return true;
  if (node.closest?.('[data-difftruth-ui="true"]')) return true;
  return false;
}

export function isDiffRelevantMutation(mutation) {
  if (!mutation) return false;
  if (isOwnUiNode(mutation.target)) return false;

  const inspectList = (list) => {
    if (!list || list.length === 0) return false;
    for (const node of list) {
      if (!node || node.nodeType !== 1) continue;
      if (isOwnUiNode(node)) continue;
      return true;
    }
    return false;
  };

  return inspectList(mutation.addedNodes) || inspectList(mutation.removedNodes);
}

function scheduleScan() {
  if (state.debounceTimer) clearTimeout(state.debounceTimer);
  state.debounceTimer = setTimeout(() => {
    state.debounceTimer = null;
    scanAndRender();
  }, 200);
}

function isEditableTarget(event) {
  const path = typeof event.composedPath === 'function' ? event.composedPath() : [event.target];
  for (const el of path) {
    if (!el || typeof el !== 'object') continue;
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
  }
  return false;
}

function handleKeydown(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (isEditableTarget(event)) return;

  if (event.key === 'Escape') {
    const openRows = document.querySelectorAll('.difftruth-evidence-row, .difftruth-evidence-card');
    if (openRows.length > 0) {
      for (const el of openRows) el.remove();
      for (const chip of document.querySelectorAll('.difftruth-chip[aria-expanded="true"]')) {
        chip.setAttribute('aria-expanded', 'false');
      }
    }
    return;
  }

  if (event.key !== '[' && event.key !== ']') return;
  if (state.navigableFindings.length === 0) return;

  event.preventDefault();
  if (event.key === ']') {
    focusFindingAt(state.activeIndex + 1);
  } else {
    focusFindingAt(state.activeIndex <= 0 ? state.navigableFindings.length - 1 : state.activeIndex - 1);
  }
}

function updateThemeOnStrip() {
  const host = document.getElementById(STRIP_HOST_ID);
  const strip = host?.shadowRoot?.querySelector('.strip');
  if (strip) {
    strip.setAttribute('data-theme', detectTheme());
  }
}

export function initDifftruthExtension() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__difftruthInitialized) {
    scanAndRender();
    return;
  }
  window.__difftruthInitialized = true;

  scanAndRender();

  document.addEventListener('turbo:load', scheduleScan);
  document.addEventListener('turbo:render', scheduleScan);
  document.addEventListener('pjax:end', scheduleScan);
  window.addEventListener('popstate', scheduleScan);
  document.addEventListener('keydown', handleKeydown);

  if (typeof MutationObserver !== 'undefined') {
    const domObserver = new MutationObserver((mutations) => {
      if (state.isRendering) return;
      for (const m of mutations) {
        if (isDiffRelevantMutation(m)) {
          scheduleScan();
          break;
        }
      }
    });
    state.domObserver = domObserver;
    if (document.body) {
      domObserver.observe(document.body, { childList: true, subtree: true });
    }

    const themeObserver = new MutationObserver(updateThemeOnStrip);
    if (document.documentElement) {
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-color-mode', 'data-light-theme', 'data-dark-theme'],
      });
    }
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  initDifftruthExtension();
}
