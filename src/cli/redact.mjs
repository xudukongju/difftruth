const NON_SECRET_LITERALS = new Set([
  'true',
  'false',
  'null',
  'undefined',
  'none',
  'nil',
  'empty',
  'changeme',
  'example',
  'placeholder',
]);

const SECRET_PATTERNS = [
  // Private keys
  {
    re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    rep: '[REDACTED_PRIVATE_KEY]',
  },
  // URLs with embedded credentials (e.g. postgres://user:pass@host, https://user:token@host)
  {
    re: /\b([a-z][a-z0-9+.-]*:\/\/[^/\s:@"'`<>]+:)([^/\s@"'`<>]+)(@)/gi,
    rep: '$1[REDACTED]$3',
  },
  // GitHub tokens (classic, fine-grained, OAuth, server, refresh)
  { re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, rep: '[REDACTED_GH_TOKEN]' },
  { re: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/g, rep: '[REDACTED_GH_PAT]' },
  // npm / PyPI / GitLab / Stripe / Slack tokens
  { re: /\bnpm_[A-Za-z0-9]{20,}\b/g, rep: '[REDACTED_NPM_TOKEN]' },
  { re: /\bpypi-AgEI[A-Za-z0-9_-]{20,}\b/g, rep: '[REDACTED_PYPI_TOKEN]' },
  { re: /\bglpat-[A-Za-z0-9_-]{16,}\b/g, rep: '[REDACTED_GITLAB_TOKEN]' },
  { re: /\b[sr]k_(?:live|test)_[A-Za-z0-9]{16,}\b/g, rep: '[REDACTED_STRIPE_KEY]' },
  { re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, rep: '[REDACTED_SLACK_TOKEN]' },
  { re: /\bxapp-\d-[A-Za-z0-9-]{16,}\b/g, rep: '[REDACTED_SLACK_TOKEN]' },
  // JWTs (header.payload.signature)
  { re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, rep: '[REDACTED_JWT]' },
  // Bearer / Basic authorization headers
  { re: /\b((?:Bearer|Basic)\s+)[A-Za-z0-9._~+/=-]{12,}/gi, rep: '$1[REDACTED_TOKEN]' },
  // Anthropic / OpenAI / Google / AWS keys
  { re: /\bsk-ant-[A-Za-z0-9_-]{12,}\b/g, rep: '[REDACTED_API_KEY]' },
  { re: /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}\b/g, rep: '[REDACTED_API_KEY]' },
  { re: /\bAIza[0-9A-Za-z_-]{30,}\b/g, rep: '[REDACTED_API_KEY]' },
  { re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, rep: '[REDACTED_AWS_KEY]' },
  {
    re: /\b(aws_secret_access_key\s*[:=]\s*['"]?)[A-Za-z0-9/+=]{20,}(['"]?)/gi,
    rep: '$1[REDACTED_AWS_SECRET]$2',
  },
  // Generic quoted or unquoted key/token/secret/password assignments (including ENV_VAR=val)
  {
    re: /\b([A-Za-z0-9_]*(?:api[_-]?key|secret[_-]?key|access[_-]?key|auth[_-]?token|access[_-]?token|private[_-]?key|client[_-]?secret|password|passwd|secret|token)\s*[:=]\s*['"]?)([^\s'"`,;)}\]]{8,})(['"]?)/gi,
    rep: (match, prefix, val, suffix) => {
      if (val.startsWith('[REDACTED')) return match;
      if (NON_SECRET_LITERALS.has(val.toLowerCase())) return match;
      // Preserve runtime variable references like process.env.X, os.environ, $VAR, ${VAR}
      if (/^(?:\$|process\.env\.|os\.environ|import\.meta\.env|ENV\[|os\.Getenv)/i.test(val)) {
        return match;
      }
      return `${prefix}[REDACTED]${suffix}`;
    },
  },
  // Local user home paths (macOS, Linux, Windows)
  { re: /\/Users\/[^/\s"'`<>]+/g, rep: '~' },
  { re: /\/home\/[^/\s"'`<>]+/g, rep: '~' },
  { re: /[A-Za-z]:\\Users\\[^\\\s"'`<>]+/g, rep: '~' },
];

export function redactText(input) {
  if (typeof input !== 'string' || !input) return '';
  let out = input;
  for (const { re, rep } of SECRET_PATTERNS) {
    out = out.replace(re, rep);
  }
  return out;
}

export function redactReport(report) {
  return {
    ...report,
    findings: report.findings.map(({ domElement: _dom, ...f }) => ({
      ...f,
      file: redactText(f.file),
      message: redactText(f.message),
      snippet: redactText(f.snippet),
    })),
    files: report.files.map((f) => ({
      ...f,
      path: redactText(f.path),
      oldPath: redactText(f.oldPath),
      newPath: redactText(f.newPath),
    })),
  };
}
