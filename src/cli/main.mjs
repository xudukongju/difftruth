import { readFileSync, readSync, statSync, writeFileSync } from 'node:fs';
import { CATEGORY_LABELS, DIFFTRUTH_VERSION, RULES_CATALOG } from '../core/constants.mjs';
import { analyzeDiff, shouldFail } from '../core/engine.mjs';
import { formatJson, formatMarkdown, formatSarif, formatText } from '../core/formatters.mjs';
import { parseCliArgs } from './args.mjs';
import { runGitDiff, validateGitRef } from './git.mjs';
import { runHookMode } from './hook.mjs';
import { generateHtmlReport } from './report-html.mjs';

export const MAX_INPUT_BYTES = 16 * 1024 * 1024;
const RULE_COUNT = Object.keys(RULES_CATALOG).length;

const HELP_TEXT = `difftruth v${DIFFTRUTH_VERSION} — Zero-API-key deterministic static forensics for diffs & GitHub PRs

Usage:
  difftruth [check] [options]        Analyze git diff or unified patch file
  difftruth hook [options]           Gate Claude Code / Codex hooks or git pre-commit
  difftruth report [options]         Generate offline, zero-script, redacted HTML audit report
  difftruth rules                    List all ${RULE_COUNT} built-in deterministic rules

Diff sources:
  --staged                           Inspect staged changes (git diff --cached)
  --base <ref>                       Compare <ref>...HEAD (rejects leading "-" refs)
  --include-untracked                Include untracked non-ignored text files (up to 100 files, 512 KB each)
  --cwd <dir>                        Run git commands in the specified repository directory
  -f, --file <path>                  Read unified diff from a patch file (max 16 MiB)
  --stdin                            Read unified diff from stdin (max 16 MiB)

Check options:
  --format text|md|json|sarif        Output format (default: text)
  --fail-on high|medium|info|none    Exit code 1 threshold (default: high)
  --ignore <glob>                    Exclude matching file paths (repeatable)
  --no-color                         Disable ANSI colors in text output

Hook options:
  --mode <mode>                      claude-stop | claude-post-tool | git-pre-commit
  --cwd <dir>                        Repository directory (overrides hook payload cwd)
  --fail-on high|medium|info|none    Block with exit code 2 threshold (default: high)

Report options:
  -o, --out <path>                   Write HTML report to file (stdout if omitted)
  --title <text>                     Custom report heading
`;

function readStdinBounded(maxBytes = MAX_INPUT_BYTES) {
  if (process.stdin.isTTY) return '';
  const chunks = [];
  let total = 0;
  const buf = Buffer.allocUnsafe(64 * 1024);
  while (true) {
    let bytesRead = 0;
    try {
      bytesRead = readSync(0, buf, 0, buf.length, null);
    } catch (err) {
      if (err && err.code === 'EAGAIN') continue;
      if (total === 0) return '';
      throw err;
    }
    if (bytesRead === 0) break;
    total += bytesRead;
    if (total > maxBytes) {
      throw new Error(`Input from stdin exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MiB).`);
    }
    chunks.push(Buffer.from(buf.subarray(0, bytesRead)));
  }
  return Buffer.concat(chunks, total).toString('utf8');
}

function readPatchFileBounded(filePath, maxBytes = MAX_INPUT_BYTES) {
  const st = statSync(filePath);
  if (st.size > maxBytes) {
    throw new Error(
      `Patch file "${filePath}" (${st.size} bytes) exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MiB).`,
    );
  }
  return readFileSync(filePath, 'utf8');
}

function loadDiffSource(opts, io) {
  if (opts.file) {
    return {
      diffText: readPatchFileBounded(opts.file),
      sourceLabel: opts.file,
    };
  }
  if (opts.stdin) {
    let text;
    if (typeof io.stdinText === 'string') {
      if (Buffer.byteLength(io.stdinText, 'utf8') > MAX_INPUT_BYTES) {
        throw new Error(
          `Input from stdin exceeds maximum allowed size (${Math.round(MAX_INPUT_BYTES / (1024 * 1024))} MiB).`,
        );
      }
      text = io.stdinText;
    } else {
      text = readStdinBounded();
    }
    return {
      diffText: text,
      sourceLabel: 'stdin',
    };
  }
  if (opts.base) {
    validateGitRef(opts.base);
    return {
      diffText: runGitDiff({
        cwd: opts.cwd,
        base: opts.base,
        includeUntracked: opts.includeUntracked,
      }),
      sourceLabel: `git diff ${opts.base}...HEAD`,
    };
  }
  if (opts.staged) {
    return {
      diffText: runGitDiff({
        cwd: opts.cwd,
        staged: true,
        includeUntracked: opts.includeUntracked,
      }),
      sourceLabel: 'git diff --staged',
    };
  }
  return {
    diffText: runGitDiff({
      cwd: opts.cwd,
      staged: false,
      includeUntracked: opts.includeUntracked,
    }),
    sourceLabel: 'git diff',
  };
}

function formatRulesTable() {
  const lines = [`difftruth v${DIFFTRUTH_VERSION} — ${RULE_COUNT} Deterministic Rules`, ''];
  for (const rule of Object.values(RULES_CATALOG)) {
    const sev = rule.severity.toUpperCase().padEnd(6);
    const cat = (CATEGORY_LABELS[rule.category] || rule.category).padEnd(18);
    lines.push(`${rule.id}  ${sev}  ${cat}  ${rule.title}`);
  }
  return lines.join('\n');
}

export function runCli(argv, io = {}) {
  const stdout = io.stdout || process.stdout;
  const stderr = io.stderr || process.stderr;

  let opts;
  try {
    opts = parseCliArgs(argv);
  } catch (err) {
    stderr.write(`Error: ${err.message}\nRun "difftruth --help" for usage.\n`);
    return 2;
  }

  if (opts.command === 'help') {
    stdout.write(HELP_TEXT);
    return 0;
  }

  if (opts.command === 'version') {
    stdout.write(`${DIFFTRUTH_VERSION}\n`);
    return 0;
  }

  if (opts.command === 'rules') {
    stdout.write(`${formatRulesTable()}\n`);
    return 0;
  }

  if (opts.command === 'hook') {
    try {
      const stdinText = typeof io.stdinText === 'string' ? io.stdinText : readStdinBounded();
      return runHookMode(opts, { stdout, stderr, stdinText });
    } catch (err) {
      stderr.write(`Error: ${err.message}\n`);
      return 2;
    }
  }

  let loaded;
  try {
    loaded = loadDiffSource(opts, io);
  } catch (err) {
    stderr.write(`Error: ${err.message}\n`);
    return 2;
  }

  const diffText = loaded.diffText;
  if (!diffText.trim()) {
    if (opts.command === 'check') {
      const emptyReport = analyzeDiff('', { ignore: opts.ignore });
      if (opts.format === 'json') {
        stdout.write(`${formatJson(emptyReport)}\n`);
      } else if (opts.format === 'sarif') {
        stdout.write(`${formatSarif(emptyReport)}\n`);
      } else if (opts.format === 'md') {
        stdout.write(`${formatMarkdown(emptyReport)}\n`);
      } else {
        stdout.write(
          'No diff changes found. Try --staged, --base <ref>, --file <patch>, or --stdin.\n',
        );
      }
      return 0;
    }
  }

  const report = analyzeDiff(diffText, { ignore: opts.ignore });

  if (opts.command === 'report') {
    const html = generateHtmlReport(report, {
      title: opts.title || 'Diff Integrity Audit',
      source: loaded.sourceLabel,
    });
    if (opts.out) {
      writeFileSync(opts.out, html, 'utf8');
      stdout.write(`Wrote offline redacted HTML report to ${opts.out} (${report.summary.total} flag(s)).\n`);
    } else {
      stdout.write(html);
    }
    return 0;
  }

  // `check` command output
  if (opts.format === 'json') {
    stdout.write(`${formatJson(report)}\n`);
  } else if (opts.format === 'sarif') {
    stdout.write(`${formatSarif(report)}\n`);
  } else if (opts.format === 'md') {
    stdout.write(`${formatMarkdown(report)}\n`);
  } else {
    const useColor = !opts.noColor && Boolean(stdout.isTTY);
    stdout.write(`${formatText(report, { color: useColor })}\n`);
  }

  return shouldFail(report, opts.failOn) ? 1 : 0;
}
