import { CATEGORY_LABELS, DIFFTRUTH_VERSION, RULES_CATALOG } from './constants.mjs';

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
};

const ANSI_OSC_RE = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const ANSI_CSI_RE = /\x1b\[[0-?]*[ -/]*[@-~]/g;
const ANSI_ESC_RE = /\x1b[@-Z\\-_]/g;
// Strip C0/C1 control chars (except \t) to prevent terminal injection via malicious filenames/snippets
const CONTROL_CHARS_RE = /[\x00-\x08\x0a-\x1f\x7f-\x9f]/g;

export function stripAnsiAndControl(value) {
  return String(value ?? '')
    .replace(ANSI_OSC_RE, '')
    .replace(ANSI_CSI_RE, '')
    .replace(ANSI_ESC_RE, '')
    .replace(CONTROL_CHARS_RE, '');
}

function paint(text, code, useColor) {
  if (!useColor) return text;
  return `${code}${text}${ANSI.reset}`;
}

export function formatText(report, options = {}) {
  const useColor = options.color === true;
  const { summary, findings } = report;

  if (summary.total === 0) {
    return [
      paint(`difftruth v${report.version} — Clean (0 flags across ${summary.filesScanned} file(s))`, ANSI.green, useColor),
    ].join('\n');
  }

  const lines = [];
  lines.push(
    `${paint(`difftruth v${report.version}`, ANSI.bold, useColor)} — ` +
      `${summary.total} flag(s) in ${summary.flaggedFiles}/${summary.filesScanned} file(s) ` +
      `[${paint(`${summary.high} high`, ANSI.red, useColor)}, ` +
      `${paint(`${summary.medium} medium`, ANSI.yellow, useColor)}, ` +
      `${paint(`${summary.info} info`, ANSI.cyan, useColor)}]`,
  );
  lines.push('');

  for (const f of findings) {
    const sevColor = f.severity === 'high' ? ANSI.red : f.severity === 'medium' ? ANSI.yellow : ANSI.cyan;
    const sevLabel = paint(f.severity.toUpperCase().padEnd(6), sevColor, useColor);
    const ruleLabel = paint(f.ruleId, ANSI.bold, useColor);
    const safeFile = stripAnsiAndControl(f.file);
    const safeMsg = stripAnsiAndControl(f.message);
    const loc = `${safeFile}:${f.line}`;
    lines.push(`${sevLabel} ${ruleLabel}  ${loc}`);
    lines.push(`       ${safeMsg}`);
    if (f.snippet) {
      lines.push(paint(`       > ${stripAnsiAndControl(f.snippet)}`, ANSI.dim, useColor));
    }
  }

  return lines.join('\n');
}

function escapeMdCell(str) {
  return stripAnsiAndControl(str)
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ');
}

export function formatMarkdown(report) {
  const { summary, findings } = report;

  if (summary.total === 0) {
    return [
      `### difftruth Review Checklist`,
      '',
      `Clean: 0 integrity flags across ${summary.filesScanned} file(s).`,
      '',
      `_Generated locally by difftruth v${report.version} (deterministic static analysis, zero external API calls)._`,
    ].join('\n');
  }

  const lines = [
    `### difftruth Review Checklist`,
    '',
    `**Summary:** ${summary.total} flag(s) across ${summary.flaggedFiles}/${summary.filesScanned} file(s) — ` +
      `**${summary.high} high**, **${summary.medium} medium**, **${summary.info} info**.`,
    '',
    '| Severity | Rule | Category | Location | Evidence |',
    '| --- | --- | --- | --- | --- |',
  ];

  for (const f of findings) {
    const cat = CATEGORY_LABELS[f.category] || f.category;
    const loc = `\`${escapeMdCell(f.file)}:${f.line}\``;
    const detail = escapeMdCell(f.message);
    lines.push(`| ${f.severity.toUpperCase()} | \`${f.ruleId}\` | ${cat} | ${loc} | ${detail} |`);
  }

  lines.push('');
  lines.push(`_Generated locally by difftruth v${report.version} (deterministic static analysis, zero external API calls)._`);
  return lines.join('\n');
}

export function formatJson(report) {
  const cleanReport = {
    version: report.version,
    summary: report.summary,
    findings: report.findings.map(({ domElement: _dom, ...rest }) => rest),
    files: report.files,
  };
  return JSON.stringify(cleanReport, null, 2);
}

export function formatSarif(report) {
  const usedRuleIds = Array.from(new Set(report.findings.map((f) => f.ruleId)));
  const rules = usedRuleIds.map((id) => {
    const meta = RULES_CATALOG[id];
    const level = meta.severity === 'high' ? 'error' : meta.severity === 'medium' ? 'warning' : 'note';
    return {
      id: meta.id,
      name: meta.id,
      shortDescription: { text: meta.title },
      fullDescription: { text: meta.description },
      defaultConfiguration: { level },
      properties: {
        category: meta.category,
        severity: meta.severity,
      },
    };
  });

  const results = report.findings.map((f) => {
    const level = f.severity === 'high' ? 'error' : f.severity === 'medium' ? 'warning' : 'note';
    return {
      ruleId: f.ruleId,
      level,
      message: { text: f.message },
      locations: [
        {
          physicalLocation: {
            artifactLocation: { uri: f.file },
            region: {
              startLine: Math.max(1, Number(f.line) || 1),
              snippet: f.snippet ? { text: f.snippet } : undefined,
            },
          },
        },
      ],
    };
  });

  const sarif = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'difftruth',
            version: report.version || DIFFTRUTH_VERSION,
            informationUri: 'https://github.com/xudukongju/difftruth',
            rules,
          },
        },
        results,
      },
    ],
  };

  return JSON.stringify(sarif, null, 2);
}
