import { DIFFTRUTH_VERSION, SEVERITY_ORDER } from './constants.mjs';
import { parseUnifiedDiff } from './diff-parser.mjs';
import { evaluateFiles } from './rules.mjs';
import { matchGlob } from './text-utils.mjs';

function sortFindings(findings) {
  return [...findings].sort((a, b) => {
    const sevDiff = (SEVERITY_ORDER[b.severity] || 0) - (SEVERITY_ORDER[a.severity] || 0);
    if (sevDiff !== 0) return sevDiff;
    if (a.file !== b.file) return a.file.localeCompare(b.file);
    if (a.line !== b.line) return a.line - b.line;
    return a.ruleId.localeCompare(b.ruleId);
  });
}

function dedupeFindings(findings) {
  const seen = new Set();
  const out = [];
  for (const f of findings) {
    const key = `${f.ruleId}|${f.file}|${f.side}|${f.line}|${f.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  return out;
}

export function analyzeFiles(rawFiles, options = {}) {
  const ignorePatterns = Array.isArray(options.ignore) ? options.ignore.filter(Boolean) : [];

  const files = rawFiles.filter((file) => {
    const p = file.path || file.newPath || file.oldPath || '';
    if (!p) return false;
    return !ignorePatterns.some((pat) => matchGlob(p, pat));
  });

  const findings = sortFindings(dedupeFindings(evaluateFiles(files)));

  const byCategory = {
    'test-tampering': 0,
    'gate-bypass': 0,
    'silent-degradation': 0,
    'diff-hygiene': 0,
  };

  let high = 0;
  let medium = 0;
  let info = 0;
  const flaggedSet = new Set();

  for (const f of findings) {
    if (f.severity === 'high') high += 1;
    else if (f.severity === 'medium') medium += 1;
    else info += 1;
    if (Object.prototype.hasOwnProperty.call(byCategory, f.category)) {
      byCategory[f.category] += 1;
    }
    flaggedSet.add(f.file);
  }

  return {
    version: DIFFTRUTH_VERSION,
    summary: {
      total: findings.length,
      high,
      medium,
      info,
      byCategory,
      filesScanned: files.length,
      flaggedFiles: flaggedSet.size,
    },
    findings,
    files: files.map((f) => ({
      path: f.path || f.newPath || f.oldPath,
      oldPath: f.oldPath,
      newPath: f.newPath,
      status: f.status,
      isBinary: f.isBinary,
      additions: f.additions,
      deletions: f.deletions,
      findingCount: findings.filter((x) => x.file === (f.path || f.newPath || f.oldPath)).length,
    })),
  };
}

export function analyzeDiff(diffText, options = {}) {
  const files = parseUnifiedDiff(diffText);
  return analyzeFiles(files, options);
}

export function shouldFail(report, failOn = 'high') {
  if (!failOn || failOn === 'none') return false;
  const threshold = SEVERITY_ORDER[failOn];
  if (!threshold) return false;
  return report.findings.some((f) => (SEVERITY_ORDER[f.severity] || 0) >= threshold);
}
