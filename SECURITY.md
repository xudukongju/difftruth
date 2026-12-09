# Security Policy

## Security Guarantees

`difftruth` is designed as a 100% local, zero-telemetry static-forensics tool:

- **Zero network requests**: Neither the CLI nor the MV3 browser extension sends diffs, code, filenames, or telemetry to any external endpoint.
- **Minimal browser permissions**: The extension requests no `host_permissions`, `cookies`, `tabs`, `webRequest`, or `storage` access. Content scripts run strictly on GitHub PR, commit, and compare URLs.
- **DOM XSS hardening**: All extension UI nodes are constructed exclusively with `document.createElement` and `textContent` inside an isolated Shadow DOM root (`innerHTML` is never used).
- **Safe process execution**: CLI invocations of `git` use `execFileSync` with argument arrays (never a shell) and reject `--base` references beginning with `-` to prevent git flag injection.
- **Linear-time scanning**: Code pattern checks skip lines exceeding 2,000 characters (while still running O(n) Unicode codepoint inspection for `DT301`), preventing catastrophic backtracking (ReDoS).
- **Offline HTML reports**: Generated reports embed zero `<script>` tags, enforce `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src data:;`, and redact detected API keys, Bearer tokens, JWTs, GitHub tokens, and local home paths.

## Reporting a Vulnerability

Please report security issues privately via GitHub Security Advisories on `https://github.com/xudukongju/difftruth/security/advisories`.
