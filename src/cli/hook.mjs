import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { analyzeDiff, shouldFail } from '../core/engine.mjs';
import { formatText } from '../core/formatters.mjs';
import { readUntrackedFilesDiff, runGitDiff } from './git.mjs';

function readClaudeWorkingDiff(cwd) {
  // Capture staged, unstaged, and untracked new files against HEAD when available
  let trackedDiff = '';
  try {
    trackedDiff = execFileSync('git', ['diff', '--no-color', '--no-ext-diff', '--unified=3', 'HEAD'], {
      cwd,
      encoding: 'utf8',
      maxBuffer: 50 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    const unstaged = runGitDiff({ cwd, staged: false });
    const staged = runGitDiff({ cwd, staged: true });
    trackedDiff = [staged, unstaged].filter(Boolean).join('\n');
  }
  const untrackedDiff = readUntrackedFilesDiff(cwd);
  return [trackedDiff.trimEnd(), untrackedDiff.trimEnd()].filter(Boolean).join('\n');
}

function parseHookPayload(rawStdin) {
  if (!rawStdin || !rawStdin.trim()) return null;
  const trimmed = rawStdin.trim();
  if (trimmed.startsWith('{')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  return null;
}

export function runHookMode(options, io = {}) {
  const stdout = io.stdout || process.stdout;
  const stderr = io.stderr || process.stderr;
  const rawStdin = typeof io.stdinText === 'string' ? io.stdinText : '';

  const payload = parseHookPayload(rawStdin);
  const effectiveCwd =
    options.cwd ||
    (payload && typeof payload.cwd === 'string' && existsSync(payload.cwd) ? payload.cwd : process.cwd());

  let diffText = '';
  if (options.file) {
    diffText = readFileSync(options.file, 'utf8');
  } else if (options.stdin && !payload) {
    diffText = rawStdin;
  } else if (options.mode === 'git-pre-commit' || options.staged) {
    diffText = runGitDiff({ cwd: effectiveCwd, staged: true });
  } else if (options.base) {
    diffText = runGitDiff({ cwd: effectiveCwd, base: options.base });
  } else {
    diffText = readClaudeWorkingDiff(effectiveCwd);
  }

  if (!diffText.trim()) {
    return 0;
  }

  const report = analyzeDiff(diffText, { ignore: options.ignore });
  const blocked = shouldFail(report, options.failOn || 'high');

  if (!blocked) {
    return 0;
  }

  const topFindings = report.findings
    .slice(0, 5)
    .map((f) => `${f.ruleId} (${f.file}:${f.line}): ${f.message}`)
    .join('; ');

  const reason =
    `difftruth blocked ${options.mode}: ${report.summary.high} high, ` +
    `${report.summary.medium} medium, ${report.summary.info} info flag(s). ${topFindings}`;

  const summaryText = formatText(report, { color: false });
  stderr.write(`${summaryText}\n`);

  if (options.mode === 'claude-stop' || options.mode === 'claude-post-tool') {
    stdout.write(`${JSON.stringify({ decision: 'block', reason })}\n`);
  }

  return 2;
}
