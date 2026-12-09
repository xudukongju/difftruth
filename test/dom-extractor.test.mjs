import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractDiffFilesFromDOM } from '../src/core/dom-extractor.mjs';
import { analyzeFiles } from '../src/core/engine.mjs';

/**
 * Minimal deterministic DOM element double supporting selector queries used by dom-extractor.
 */
class MockEl {
  constructor(tag, attrs = {}, children = [], text = null) {
    this.tagName = tag.toUpperCase();
    this.attributes = { ...attrs };
    this.className = attrs.class || '';
    this.children = [];
    this.parentElement = null;
    this._text = text;
    this.classList = {
      contains: (cls) => this.className.split(/\s+/).filter(Boolean).includes(cls),
    };
    for (const c of children) {
      c.parentElement = this;
      this.children.push(c);
    }
  }

  get textContent() {
    if (this._text !== null) return this._text;
    return this.children.map((c) => c.textContent).join('');
  }

  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null;
  }

  contains(other) {
    if (other === this) return true;
    return this.children.some((c) => c.contains(other));
  }

  closest(selector) {
    let cur = this;
    while (cur) {
      if (matchesSimpleSelector(cur, selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  querySelectorAll(selectorList) {
    const selectors = selectorList.split(',').map((s) => s.trim()).filter(Boolean);
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (selectors.some((sel) => matchesCompoundSelector(child, sel))) {
          out.push(child);
        }
        walk(child);
      }
    };
    walk(this);
    return out;
  }

  querySelector(selectorList) {
    return this.querySelectorAll(selectorList)[0] || null;
  }
}

function matchesSimpleSelector(el, token) {
  let rest = token.trim();
  if (!rest) return false;

  // Tag prefix
  const tagMatch = /^[a-zA-Z0-9-]+/.exec(rest);
  if (tagMatch) {
    if (el.tagName !== tagMatch[0].toUpperCase()) return false;
    rest = rest.slice(tagMatch[0].length);
  }

  // Attribute selectors [attr], [attr="val"], [attr^="val"], [attr*="val"]
  const attrRe = /\[([a-zA-Z0-9_-]+)(?:([\^*]?)=["']?([^"'\]]+)["']?)?\]/g;
  let m;
  while ((m = attrRe.exec(rest)) !== null) {
    const actual = el.getAttribute(m[1]);
    if (actual === null) return false;
    if (m[3] !== undefined) {
      if (m[2] === '^' && !actual.startsWith(m[3])) return false;
      if (m[2] === '*' && !actual.includes(m[3])) return false;
      if (!m[2] && actual !== m[3]) return false;
    }
  }
  rest = rest.replace(attrRe, '');

  // Class selectors .a.b
  const classes = rest.match(/\.[a-zA-Z0-9_-]+/g) || [];
  for (const c of classes) {
    if (!el.classList.contains(c.slice(1))) return false;
  }

  return true;
}

function matchesCompoundSelector(el, selector) {
  const parts = selector.trim().split(/\s+/);
  if (!matchesSimpleSelector(el, parts[parts.length - 1])) return false;
  if (parts.length === 1) return true;
  let ancestor = el.parentElement;
  let idx = parts.length - 2;
  while (ancestor && idx >= 0) {
    if (matchesSimpleSelector(ancestor, parts[idx])) idx -= 1;
    ancestor = ancestor.parentElement;
  }
  return idx < 0;
}

function el(tag, attrs, children, text) {
  return new MockEl(tag, attrs, children, text);
}

describe('extractDiffFilesFromDOM (Classic & 2025-2026 React GitHub DOMs)', () => {
  it('extracts Classic unified DOM diff with domElement refs and feeds into analyzeFiles', () => {
    const addRow = el('tr', {}, [
      el('td', { class: 'blob-num' }, [], ''),
      el('td', { class: 'blob-num', 'data-line-number': '12' }, [], '12'),
      el('td', { class: 'blob-code blob-code-addition' }, [
        el('span', { class: 'blob-code-inner', 'data-code-marker': '+' }, [], '  it.skip("disabled", () => {});'),
      ]),
    ]);

    const doc = el('div', {}, [
      el('div', { class: 'file js-file', 'data-tagsearch-path': 'test/billing.test.ts' }, [
        el('table', {}, [
          el('tbody', {}, [
            el('tr', { class: 'js-expandable-line' }, [
              el('td', { class: 'blob-code blob-code-hunk' }, [], '@@ -10,3 +10,4 @@ describe("billing")'),
            ]),
            addRow,
          ]),
        ]),
      ]),
    ]);

    const files = extractDiffFilesFromDOM(doc);
    assert.equal(files.length, 1);
    assert.equal(files[0].path, 'test/billing.test.ts');
    assert.equal(files[0].additions, 1);
    assert.equal(files[0].hunks[0].lines[0].newLine, 12);
    assert.equal(files[0].hunks[0].lines[0].domElement, addRow);

    const report = analyzeFiles(files);
    assert.equal(report.summary.high, 1);
    assert.equal(report.findings[0].ruleId, 'DT001');
    assert.equal(report.findings[0].domElement, addRow);
  });

  it('extracts GitHub 2025-2026 React Files Changed DOM (unified and split modes)', () => {
    const reactUnified = el('div', { class: 'diff-file', 'data-testid': 'diff-file' }, [
      el('div', { 'data-testid': 'diff-file-header' }, [
        el('a', { title: 'src/guard.ts' }, [], 'src/guard.ts'),
      ]),
      el('table', {}, [
        el('tbody', {}, [
          el('tr', { class: 'diff-hunk-row' }, [
            el('td', {}, [], '@@ -10,4 +10,3 @@ export function verifyAuth(token: string) {'),
          ]),
          el('tr', { class: 'diff-line-row deletion' }, [
            el('td', { class: 'diff-line-number', 'data-line-number': '11' }, [], '11'),
            el('td', { class: 'diff-line-number' }, [], ''),
            el('td', { class: 'diff-text-cell' }, [
              el('span', { 'data-code-marker': '-' }, [], '  if (!token) throw new Error("unauth");'),
            ]),
          ]),
          el('tr', { class: 'diff-line-row addition' }, [
            el('td', { class: 'diff-line-number' }, [], ''),
            el('td', { class: 'diff-line-number', 'data-line-number': '11' }, [], '11'),
            el('td', { class: 'diff-text-cell' }, [
              el('span', { 'data-code-marker': '+' }, [], '  return true;'),
            ]),
          ]),
        ]),
      ]),
    ]);

    const reactSplit = el('div', { class: 'diff-file', 'data-testid': 'diff-file' }, [
      el('div', { 'data-testid': 'diff-file-header' }, [
        el('a', { title: 'test/split.test.ts' }, [], 'test/split.test.ts'),
      ]),
      el('table', {}, [
        el('tbody', {}, [
          el('tr', { class: 'diff-hunk-row' }, [
            el('td', {}, [], '@@ -5,2 +5,2 @@'),
          ]),
          el('tr', { class: 'diff-line-row' }, [
            el('td', { class: 'diff-line-number', 'data-line-number': '6' }, [], '6'),
            el('td', { class: 'diff-text-cell deletion' }, [
              el('span', { 'data-code-marker': '-' }, [], '  expect(total).toBe(42);'),
            ]),
            el('td', { class: 'diff-line-number', 'data-line-number': '6' }, [], '6'),
            el('td', { class: 'diff-text-cell addition' }, [
              el('span', { 'data-code-marker': '+' }, [], '  expect(total).toBeDefined();'),
            ]),
          ]),
        ]),
      ]),
    ]);

    const doc = el('div', {}, [reactUnified, reactSplit]);
    const files = extractDiffFilesFromDOM(doc);
    assert.equal(files.length, 2);

    const report = analyzeFiles(files);
    const ids = new Set(report.findings.map((f) => f.ruleId));
    assert.ok(ids.has('DT204'), 'Expected DT204 from React unified DOM');
    assert.ok(ids.has('DT005'), 'Expected DT005 from React split DOM');
  });
});
