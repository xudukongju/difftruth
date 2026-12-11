import { CATEGORY_LABELS, DIFFTRUTH_VERSION, RULES_CATALOG } from '../core/constants.mjs';
import { redactReport, redactText } from './redact.mjs';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function severityClass(sev) {
  if (sev === 'high') return 'sev-high';
  if (sev === 'medium') return 'sev-medium';
  return 'sev-info';
}

export function generateHtmlReport(report, options = {}) {
  const safe = redactReport(report);
  const title = redactText(options.title || 'Diff Integrity Audit');
  const sourceLabel = redactText(options.source || 'local git diff');
  const generatedAt = new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
  const { summary, findings, files } = safe;

  const verdictLabel =
    summary.high > 0
      ? 'Action Required'
      : summary.medium > 0
        ? 'Review Advised'
        : summary.total > 0
          ? 'Informational Notes'
          : 'Clean Diff';

  const verdictClass =
    summary.high > 0
      ? 'verdict-high'
      : summary.medium > 0
        ? 'verdict-medium'
        : summary.total > 0
          ? 'verdict-info'
          : 'verdict-clean';

  const categoryRows = Object.entries(CATEGORY_LABELS)
    .map(([key, label]) => {
      const count = summary.byCategory[key] || 0;
      return `      <div class="cat-item">
        <span class="cat-name">${escapeHtml(label)}</span>
        <span class="cat-count${count > 0 ? ' has-count' : ''}">${count}</span>
      </div>`;
    })
    .join('\n');

  const findingsMarkup =
    findings.length === 0
      ? `    <div class="empty-state">
      <p class="empty-title">No integrity anomalies detected</p>
      <p class="empty-sub">Scanned ${summary.filesScanned} file(s) across ${Object.keys(RULES_CATALOG).length} deterministic static-forensics rules.</p>
    </div>`
      : findings
          .map((f, idx) => {
            const catLabel = CATEGORY_LABELS[f.category] || f.category;
            return `    <details class="finding-card ${severityClass(f.severity)}"${idx < 5 ? ' open' : ''}>
      <summary class="finding-head">
        <span class="badge ${severityClass(f.severity)}">${escapeHtml(f.severity.toUpperCase())}</span>
        <code class="rule-id">${escapeHtml(f.ruleId)}</code>
        <span class="finding-loc">${escapeHtml(f.file)}:${f.line}</span>
        <span class="finding-cat">${escapeHtml(catLabel)}</span>
      </summary>
      <div class="finding-body">
        <p class="finding-msg">${escapeHtml(f.message)}</p>
        ${f.snippet ? `<pre class="snippet"><code>${escapeHtml(f.snippet)}</code></pre>` : ''}
      </div>
    </details>`;
          })
          .join('\n');

  const fileRows = files
    .map(
      (f) => `          <tr>
            <td><code>${escapeHtml(f.path)}</code></td>
            <td>${escapeHtml(f.status)}</td>
            <td class="num">+${f.additions} / -${f.deletions}</td>
            <td class="num">${f.findingCount > 0 ? `<strong class="flag-num">${f.findingCount}</strong>` : '0'}</td>
          </tr>`,
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;">
  <title>${escapeHtml(title)} — difftruth v${escapeHtml(safe.version || DIFFTRUTH_VERSION)}</title>
  <style>
    :root {
      --bg: #f8fafc;
      --surface: #ffffff;
      --border: #e2e8f0;
      --border-strong: #cbd5e1;
      --ink: #0f172a;
      --muted: #475569;
      --subtle: #64748b;
      --high: #b91c1c;
      --high-bg: #fef2f2;
      --high-bd: #fecaca;
      --med: #b45309;
      --med-bg: #fffbeb;
      --med-bd: #fde68a;
      --info: #0369a1;
      --info-bg: #f0f9ff;
      --info-bd: #bae6fd;
      --clean: #047857;
      --clean-bg: #ecfdf5;
      --clean-bd: #a7f3d0;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
      --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: var(--sans);
      font-size: 14px;
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
    }
    .page {
      max-width: 960px;
      margin: 0 auto;
      padding: 40px 24px 64px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 24px;
      padding-bottom: 24px;
      border-bottom: 1px solid var(--border);
    }
    .eyebrow {
      font-family: var(--mono);
      font-size: 11px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--subtle);
      margin: 0 0 6px;
    }
    h1 {
      margin: 0;
      font-size: 24px;
      font-weight: 600;
      letter-spacing: -0.02em;
      color: var(--ink);
    }
    .meta {
      margin: 8px 0 0;
      color: var(--muted);
      font-size: 13px;
    }
    .verdict {
      padding: 6px 12px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
      border: 1px solid transparent;
    }
    .verdict-high { color: var(--high); background: var(--high-bg); border-color: var(--high-bd); }
    .verdict-medium { color: var(--med); background: var(--med-bg); border-color: var(--med-bd); }
    .verdict-info { color: var(--info); background: var(--info-bg); border-color: var(--info-bd); }
    .verdict-clean { color: var(--clean); background: var(--clean-bg); border-color: var(--clean-bd); }

    .metrics {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin: 24px 0 20px;
    }
    .metric {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 16px;
    }
    .metric-label {
      font-size: 12px;
      color: var(--subtle);
      margin-bottom: 4px;
    }
    .metric-val {
      font-family: var(--mono);
      font-size: 26px;
      font-weight: 600;
      letter-spacing: -0.02em;
      color: var(--ink);
    }
    .metric-val.is-high { color: var(--high); }
    .metric-val.is-med { color: var(--med); }
    .metric-val.is-clean { color: var(--clean); }

    .categories {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 32px;
    }
    .cat-item {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 999px;
      padding: 4px 12px;
      font-size: 12px;
      color: var(--muted);
    }
    .cat-count {
      font-family: var(--mono);
      font-weight: 600;
      color: var(--subtle);
    }
    .cat-count.has-count { color: var(--ink); }

    h2 {
      font-size: 15px;
      font-weight: 600;
      margin: 32px 0 12px;
      color: var(--ink);
    }
    .findings-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .finding-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-left: 3px solid var(--border-strong);
      border-radius: 8px;
      overflow: hidden;
    }
    .finding-card.sev-high { border-left-color: var(--high); }
    .finding-card.sev-medium { border-left-color: var(--med); }
    .finding-card.sev-info { border-left-color: var(--info); }

    .finding-head {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 11px 14px;
      cursor: pointer;
      list-style: none;
    }
    .finding-head::-webkit-details-marker { display: none; }
    .badge {
      font-family: var(--mono);
      font-size: 10px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 4px;
      border: 1px solid transparent;
    }
    .badge.sev-high { color: var(--high); background: var(--high-bg); border-color: var(--high-bd); }
    .badge.sev-medium { color: var(--med); background: var(--med-bg); border-color: var(--med-bd); }
    .badge.sev-info { color: var(--info); background: var(--info-bg); border-color: var(--info-bd); }

    .rule-id {
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 600;
      color: var(--ink);
    }
    .finding-loc {
      font-family: var(--mono);
      font-size: 12px;
      color: var(--muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      flex: 1;
    }
    .finding-cat {
      font-size: 11px;
      color: var(--subtle);
    }
    .finding-body {
      padding: 0 14px 14px;
      border-top: 1px solid var(--border);
    }
    .finding-msg {
      margin: 10px 0 8px;
      color: var(--ink);
      font-size: 13px;
    }
    .snippet {
      margin: 0;
      padding: 10px 12px;
      background: #f1f5f9;
      border-radius: 6px;
      overflow-x: auto;
      font-family: var(--mono);
      font-size: 12px;
      color: #1e293b;
    }

    .empty-state {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 28px;
      text-align: center;
    }
    .empty-title { margin: 0 0 4px; font-weight: 600; color: var(--clean); }
    .empty-sub { margin: 0; color: var(--muted); font-size: 13px; }

    table {
      width: 100%;
      border-collapse: collapse;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow: hidden;
      font-size: 13px;
    }
    th, td {
      text-align: left;
      padding: 9px 12px;
      border-bottom: 1px solid var(--border);
    }
    th {
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--subtle);
      background: #f8fafc;
    }
    tr:last-child td { border-bottom: none; }
    td code { font-family: var(--mono); font-size: 12px; }
    .num { text-align: right; font-family: var(--mono); white-space: nowrap; }
    .flag-num { color: var(--high); }

    footer {
      margin-top: 40px;
      padding-top: 16px;
      border-top: 1px solid var(--border);
      font-size: 12px;
      color: var(--subtle);
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
    @media (max-width: 680px) {
      .metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .header { flex-direction: column; }
    }
  </style>
</head>
<body>
  <main class="page">
    <header class="header">
      <div>
        <p class="eyebrow">difftruth v${escapeHtml(safe.version || DIFFTRUTH_VERSION)} · Offline Static Forensics</p>
        <h1>${escapeHtml(title)}</h1>
        <p class="meta">Source: ${escapeHtml(sourceLabel)} · Generated ${escapeHtml(generatedAt)} · Best-effort redaction applied to common secrets and home paths; review before sharing</p>
      </div>
      <span class="verdict ${verdictClass}">${escapeHtml(verdictLabel)}</span>
    </header>

    <section class="metrics" aria-label="Summary">
      <div class="metric">
        <div class="metric-label">High Severity</div>
        <div class="metric-val${summary.high > 0 ? ' is-high' : ' is-clean'}">${summary.high}</div>
      </div>
      <div class="metric">
        <div class="metric-label">Medium Severity</div>
        <div class="metric-val${summary.medium > 0 ? ' is-med' : ''}">${summary.medium}</div>
      </div>
      <div class="metric">
        <div class="metric-label">Info Signals</div>
        <div class="metric-val">${summary.info}</div>
      </div>
      <div class="metric">
        <div class="metric-label">Flagged / Scanned Files</div>
        <div class="metric-val">${summary.flaggedFiles}/${summary.filesScanned}</div>
      </div>
    </section>

    <section class="categories" aria-label="Categories">
${categoryRows}
    </section>

    <section aria-label="Findings">
      <h2>Findings (${summary.total})</h2>
      <div class="findings-list">
${findingsMarkup}
      </div>
    </section>

    <section aria-label="Files">
      <h2>Scanned Files (${files.length})</h2>
      <table>
        <thead>
          <tr>
            <th>File</th>
            <th>Status</th>
            <th class="num">Churn</th>
            <th class="num">Flags</th>
          </tr>
        </thead>
        <tbody>
${fileRows || '          <tr><td colspan="4">No diff files present.</td></tr>'}
        </tbody>
      </table>
    </section>

    <footer>
      <span>difftruth v${escapeHtml(safe.version || DIFFTRUTH_VERSION)} · Best-effort redaction applied to common secrets and home paths; review before sharing.</span>
      <span>CSP: default-src 'none'; style-src 'unsafe-inline'</span>
    </footer>
  </main>
</body>
</html>
`;
}
