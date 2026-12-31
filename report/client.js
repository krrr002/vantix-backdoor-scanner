// Filters and search for the report. It only hides and shows what is already on the page,
// and writes text with textContent: nothing here builds HTML.
(function () {
  var all = function (selector, from) {
    return Array.prototype.slice.call((from || document).querySelectorAll(selector));
  };
  var filters = document.getElementById('filters');
  if (!filters) return;

  var chips = all('.chip[data-kind]');
  var search = document.getElementById('search');
  var category = document.getElementById('category');
  var counter = document.getElementById('counter');
  var empty = document.getElementById('empty');
  var clear = document.getElementById('clear');
  var resources = all('.res');
  var entries = all('.entry').map(function (node) {
    var group = node.closest('.group');
    var resource = node.closest('.res');
    return {
      node: node,
      group: group,
      severity: node.getAttribute('data-sev'),
      confidence: node.getAttribute('data-conf'),
      category: group.getAttribute('data-cat'),
      text: (resource.getAttribute('data-name') + ' ' + group.textContent).toLowerCase(),
    };
  });

  function chosen(kind) {
    return chips
      .filter(function (chip) {
        return chip.getAttribute('data-kind') === kind && chip.getAttribute('aria-pressed') === 'true';
      })
      .map(function (chip) {
        return chip.getAttribute('data-value');
      });
  }

  function apply() {
    var severities = chosen('sev');
    var confidences = chosen('conf');
    var wanted = search.value.trim().toLowerCase();
    var active = severities.length > 0 || confidences.length > 0 || category.value !== '' || wanted !== '';
    var shown = 0;

    entries.forEach(function (entry) {
      var visible =
        (!severities.length || severities.indexOf(entry.severity) >= 0) &&
        (!confidences.length || confidences.indexOf(entry.confidence) >= 0) &&
        (!category.value || category.value === entry.category) &&
        (!wanted || entry.text.indexOf(wanted) >= 0);
      entry.node.hidden = !visible;
      if (visible) shown++;
    });
    all('.group').forEach(function (group) {
      group.hidden = all('.entry', group).every(function (node) {
        return node.hidden;
      });
    });
    // while a filter is on, a resource with nothing left to show only gets in the way
    resources.forEach(function (resource) {
      var groups = all('.group', resource);
      resource.hidden = active && groups.every(function (group) {
        return group.hidden;
      });
    });

    counter.textContent = counter.getAttribute('data-template').replace('{shown}', shown).replace('{total}', entries.length);
    empty.hidden = shown > 0 || !active;
    clear.hidden = !active;
  }

  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      chip.setAttribute('aria-pressed', chip.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
      apply();
    });
  });
  search.addEventListener('input', apply);
  category.addEventListener('change', apply);
  clear.addEventListener('click', function () {
    chips.forEach(function (chip) {
      chip.setAttribute('aria-pressed', 'false');
    });
    search.value = '';
    category.value = '';
    apply();
  });
  window.addEventListener('beforeprint', function () {
    all('details').forEach(function (details) {
      details.open = true;
    });
  });

  filters.hidden = false;
  apply();
})();
