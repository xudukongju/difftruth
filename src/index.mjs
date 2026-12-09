export {
  DIFFTRUTH_VERSION,
  CATEGORY_LABELS,
  SEVERITY_ORDER,
  RULES_CATALOG,
} from './core/constants.mjs';
export { parseUnifiedDiff } from './core/diff-parser.mjs';
export { extractDiffFilesFromDOM } from './core/dom-extractor.mjs';
export { evaluateFiles } from './core/rules.mjs';
export { analyzeDiff, analyzeFiles, shouldFail } from './core/engine.mjs';
export { formatText, formatMarkdown, formatSarif, formatJson } from './core/formatters.mjs';
export { classifyFile, matchGlob, scanLineTokens } from './core/text-utils.mjs';
export { redactText, redactReport } from './cli/redact.mjs';
export { generateHtmlReport } from './cli/report-html.mjs';
