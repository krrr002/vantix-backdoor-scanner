// The score formula. The README documents it with a worked example; tests/snapshot.json pins it.
const POINTS = { critical: 40, high: 20, medium: 8, low: 2 };
const FACTOR = { certain: 1, likely: 0.7, review: 0.35 };
const SEVERITIES = ['critical', 'high', 'medium', 'low'];
const CONFIDENCES = ['certain', 'likely', 'review'];
// The first few warnings count in full; from there on each one counts less.
const FULL_WEIGHT = 3;
// Medium and low warnings grow with the size of a resource, so they are measured per 1000 lines.
// A resource under 1000 lines is treated as 1000, and nothing is divided by more than 5.
const LINES_FLOOR = 1000;
const MAX_DILUTION = 5;

function weight(finding) {
  return POINTS[finding.severity] * FACTOR[finding.confidence];
}

function diminishing(weights) {
  return weights
    .sort((a, b) => b - a)
    .reduce((sum, w, i) => sum + (i < FULL_WEIGHT ? w : w / (i - FULL_WEIGHT + 2)), 0);
}

function resource(findings, lines) {
  const serious = [];
  const minor = [];
  for (const f of findings) {
    if (f.suppressed) continue;
    (f.severity === 'critical' || f.severity === 'high' ? serious : minor).push(weight(f));
  }
  const dilution = Math.min(MAX_DILUTION, Math.max(lines, LINES_FLOOR) / LINES_FLOOR);
  const seriousPoints = diminishing(serious);
  const minorPoints = diminishing(minor) / dilution;
  const round = (n) => Math.round(n * 10) / 10;
  return {
    score: Math.max(0, Math.round(100 - seriousPoints - minorPoints)),
    breakdown: { serious: round(seriousPoints), minor: round(minorPoints), dilution: round(dilution), lines },
  };
}

// A plain average: with two or more resources, none of them can sink the overall score alone.
function overall(scores) {
  if (!scores.length) return null;
  return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
}

function rank(finding) {
  return SEVERITIES.indexOf(finding.severity) * 3 + CONFIDENCES.indexOf(finding.confidence);
}

function compare(a, b) {
  return rank(a) - rank(b) || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) || a.line - b.line;
}

module.exports = { POINTS, FACTOR, SEVERITIES, CONFIDENCES, FULL_WEIGHT, LINES_FLOOR, MAX_DILUTION, resource, overall, rank, compare };
