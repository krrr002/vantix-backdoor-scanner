// The result as a JSON file, with the text of every warning in the chosen language.
function render(result, t) {
  const worded = (f) => Object.assign({}, f, {
    title: t.rule(f.rule, 'title', f.vars),
    what: t.rule(f.rule, 'what', f.vars),
    fix: t.rule(f.rule, 'fix', f.vars),
  });
  const resources = result.resources.map((r) => Object.assign({}, r, { findings: r.findings.map(worded), suppressed: (r.suppressed || []).map(worded) }));
  return JSON.stringify(Object.assign({ language: t.lang }, result, { resources }), null, 2);
}

module.exports = { render };
