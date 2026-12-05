(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  const $ = selector => document.querySelector(selector);

  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) { if (v) el.addEventListener(k.slice(2), v); }
      else if (k === 'value') el.value = v ?? '';
      else if (k === 'checked' || k === 'selected' || k === 'disabled') el[k] = Boolean(v);
      else if (v === true) el.setAttribute(k, '');
      else if (v !== false && v != null) el.setAttribute(k, v);
    }
    el.append(...kids.flat().filter(k => k != null && k !== false));
    return el;
  }

  const ICON_PATHS = {
    'arrow-right': ['M5 12h14', 'M13 6l6 6-6 6'],
    'arrow-left': ['M19 12H5', 'M11 6l-6 6 6 6'],
    'arrow-up': ['M12 19V5', 'M6 11l6-6 6 6'],
    'arrow-up-right': ['M7 17L17 7', 'M8 7h9v9'],
    'chevron-right': ['M9 6l6 6-6 6'],
    'chevron-left': ['M15 6l-6 6 6 6'],
    'chevron-down': ['M6 9l6 6 6-6'],
    'corner-down-left': ['M9 10l-5 5 5 5', 'M20 4v7a4 4 0 0 1-4 4H4'],
    'x': ['M18 6L6 18', 'M6 6l12 12'],
    'check': ['M20 6L9 17l-5-5'],
    'menu': ['M4 7h16', 'M4 12h16', 'M4 17h16'],
    'calendar': ['M8 2v4', 'M16 2v4', 'M3 10h18', 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z'],
    'clock': ['M12 6v6l4 2', 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z'],
    'expand': ['M15 3h6v6', 'M9 21H3v-6', 'M21 3l-7 7', 'M3 21l7-7'],
    'search': ['M21 21l-4.35-4.35', 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z'],
    'refresh': ['M21 12a9 9 0 1 1-2.64-6.36', 'M21 3v6h-6'],
  };

  function icon(name, extraClass = '') {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', ['icon', extraClass].filter(Boolean).join(' '));
    for (const d of (ICON_PATHS[name] || ICON_PATHS['arrow-right'])) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    }
    return svg;
  }

  function toDate(str) {
    if (!str) return null;
    const d = new Date(String(str).slice(0, 10) + 'T00:00');
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function formatLongDate(str) {
    const d = toDate(str);
    return d ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  }

  async function fetchJson(url, options) {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Request failed. Please try again.');
    return data;
  }

  window.CS = Object.freeze({ $, h, icon, toDate, formatLongDate, fetchJson });
})();
