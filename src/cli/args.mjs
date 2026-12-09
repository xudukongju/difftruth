import { parseArgs } from 'node:util';

const VALID_COMMANDS = new Set(['check', 'hook', 'report', 'rules', 'help', 'version']);
const VALID_FORMATS = new Set(['text', 'md', 'markdown', 'json', 'sarif']);
const VALID_FAIL_ON = new Set(['high', 'medium', 'info', 'none']);
const VALID_HOOK_MODES = new Set(['claude-stop', 'claude-post-tool', 'git-pre-commit']);

export function parseCliArgs(argv) {
  const tokens = Array.isArray(argv) ? [...argv] : [];
  let command = 'check';

  if (tokens.length > 0 && !tokens[0].startsWith('-')) {
    const candidate = tokens[0].toLowerCase();
    if (!VALID_COMMANDS.has(candidate)) {
      throw new Error(`Unknown command "${tokens[0]}". Expected one of: check, hook, report, rules.`);
    }
    command = candidate;
    tokens.shift();
  }

  let parsed;
  try {
    parsed = parseArgs({
      args: tokens,
      strict: true,
      allowPositionals: true,
      options: {
        staged: { type: 'boolean', default: false },
        'include-untracked': { type: 'boolean', default: false },
        base: { type: 'string' },
        file: { type: 'string', short: 'f' },
        stdin: { type: 'boolean', default: false },
        format: { type: 'string', default: 'text' },
        'fail-on': { type: 'string', default: 'high' },
        ignore: { type: 'string', multiple: true, default: [] },
        'no-color': { type: 'boolean', default: false },
        mode: { type: 'string', default: 'claude-stop' },
        out: { type: 'string', short: 'o' },
        title: { type: 'string' },
        cwd: { type: 'string' },
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', short: 'v', default: false },
      },
    });
  } catch (err) {
    throw new Error(err && err.message ? err.message : 'Invalid CLI arguments.');
  }

  const opts = parsed.values;

  if (opts.help) command = 'help';
  if (opts.version) command = 'version';

  const format = opts.format === 'markdown' ? 'md' : opts.format;
  if (!VALID_FORMATS.has(format)) {
    throw new Error(`Invalid --format "${opts.format}". Expected one of: text, md, json, sarif.`);
  }

  const failOn = opts['fail-on'];
  if (!VALID_FAIL_ON.has(failOn)) {
    throw new Error(`Invalid --fail-on "${failOn}". Expected one of: high, medium, info, none.`);
  }

  if (!VALID_HOOK_MODES.has(opts.mode)) {
    throw new Error(
      `Invalid --mode "${opts.mode}". Expected one of: claude-stop, claude-post-tool, git-pre-commit.`,
    );
  }

  return {
    command,
    positionals: parsed.positionals,
    staged: opts.staged,
    includeUntracked: opts['include-untracked'],
    base: opts.base,
    file: opts.file,
    stdin: opts.stdin,
    format,
    failOn,
    ignore: opts.ignore,
    noColor: opts['no-color'],
    mode: opts.mode,
    out: opts.out,
    title: opts.title,
    cwd: opts.cwd,
  };
}
