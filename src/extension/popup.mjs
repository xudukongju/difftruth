(() => {
  'use strict';

  const CATEGORIES = [
    { name: 'Test Tampering', count: 'DT001-007' },
    { name: 'Gate Bypass', count: 'DT101-105' },
    { name: 'Silent Degradation', count: 'DT201-204' },
    { name: 'Diff Hygiene', count: 'DT301-304' },
  ];

  const container = document.getElementById('dt-categories');
  if (!container) return;

  for (const item of CATEGORIES) {
    const pill = document.createElement('div');
    pill.className = 'cat-pill';

    const name = document.createElement('span');
    name.textContent = item.name;

    const num = document.createElement('span');
    num.className = 'cat-num';
    num.textContent = item.count;

    pill.appendChild(name);
    pill.appendChild(num);
    container.appendChild(pill);
  }
})();
