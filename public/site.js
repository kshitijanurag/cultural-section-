(() => {
  'use strict';

  const { $, h, icon, toDate, formatLongDate, fetchJson } = window.CS;

  // Public navigation links only.
  const NAV_LINKS = [
    ['/about', 'About'],
    ['/gallery', 'Gallery'],
    ['/early-bird', 'News'],
    ['/form', 'Forms'],
  ];

  const brand = () => h('a', { class: 'brand', href: '/', 'aria-label': 'Cultural Section — IIT Patna Hybrid Cultural Club home' },
    h('img', { src: '/logo.jpg', alt: '', width: 46, height: 46 }),
    h('span', { class: 'brand-meta' },
      h('span', { class: 'brand-tag' }, h('b', {}, 'CULTURAL'), h('i', {}, 'SECTION')),
      h('span', { class: 'brand-sub' }, 'IIT PATNA · HYBRID CULTURAL CLUB')));

  // ---------- Global Chrome: Sticky Nav, Mobile Drawer + Backdrop, Progress, Footer ----------
  (function initChrome() {
    const here = location.pathname.replace(/\/$/, '').replace(/\.html$/, '') || '/';
    const nav = $('[data-nav]');
    const foot = $('[data-foot]');

    const progress = h('div', { class: 'scroll-progress', 'aria-hidden': 'true' });
    document.body.prepend(progress);

    const topBtn = h('button', {
      class: 'back-top', type: 'button', 'aria-label': 'Back to top',
      onclick: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
    }, icon('arrow-up', 'icon-md'));
    document.body.append(topBtn);

    let navShell = null;
    if (nav) {
      navShell = nav.closest('.nav-shell');
      const backdrop = h('div', { class: 'nav-backdrop', 'aria-hidden': 'true' });
      document.body.append(backdrop);

      const linksEl = h('nav', { class: 'links', id: 'primary-nav', 'aria-label': 'Primary navigation' },
        ...NAV_LINKS.map(([href, label]) =>
          h('a', { class: 'nav-link', href, 'aria-current': here === href ? 'page' : false }, label)));

      let menuOpen = false;
      const toggleBtn = h('button', {
        class: 'nav-toggle', type: 'button',
        'aria-label': 'Toggle navigation menu',
        'aria-expanded': 'false',
        'aria-controls': 'primary-nav',
      }, icon('menu', 'icon-md'));

      const setMenu = open => {
        menuOpen = open;
        linksEl.classList.toggle('open', open);
        backdrop.classList.toggle('open', open);
        toggleBtn.setAttribute('aria-expanded', String(open));
        toggleBtn.replaceChildren(icon(open ? 'x' : 'menu', 'icon-md'));
      };
      toggleBtn.addEventListener('click', () => setMenu(!menuOpen));
      backdrop.addEventListener('click', () => setMenu(false));
      linksEl.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && menuOpen) setMenu(false); });

      nav.replaceChildren(brand(), toggleBtn, linksEl);
    }

    if (foot) {
      foot.replaceChildren(h('div', { class: 'wrap' },
        h('div', { class: 'foot-grid' },
          h('div', { class: 'foot-about' },
            brand(),
            h('p', {}, 'The official student-run cultural club for IIT Patna Hybrid & BS CSDA programmes — celebrating creativity online year-round and on campus during immersion weeks.')),
          h('div', { class: 'foot-col' },
            h('h4', {}, 'Explore'),
            h('ul', {},
              ...NAV_LINKS.map(([href, label]) => h('li', {}, h('a', { href }, label)))))),
        h('div', { class: 'foot-bottom' },
          h('span', {}, `© ${new Date().getFullYear()} Cultural Section · IIT Patna (Hybrid / BS CSDA)`))));
    }

    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        progress.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;
        if (navShell) navShell.classList.toggle('scrolled', y > 24);
        topBtn.classList.toggle('show', y > 420);
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  })();

  // Smooth scroll for in-page anchor CTAs (including the yellow circular hero badge)
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const href = a.getAttribute('href');
    if (href === '#') return;
    const target = document.querySelector(href);
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // ---------- Scroll Reveal with Clean Post-Reveal Delay Reset ----------
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver(entries => entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
          setTimeout(() => entry.target.style.removeProperty('--delay'), 650);
        }
      }), { threshold: .04, rootMargin: '0px 0px -20px 0px' })
    : null;

  function reveal() {
    document.querySelectorAll('[data-stagger]').forEach(container => {
      [...container.children].forEach((child, idx) => {
        child.style.setProperty('--delay', `${Math.min(idx * 55, 280)}ms`);
      });
    });
    document.querySelectorAll('.reveal:not(.in)').forEach(el => (io ? io.observe(el) : el.classList.add('in')));
  }
  reveal();

  // ---------- Events Classification & Rendering ----------
  function eventStatus(item) {
    const raw = String(item?.status || '').toLowerCase();
    if (raw === 'upcoming' || raw === 'completed' || raw === 'recap') return raw;
    const d = toDate(item?.date);
    if (d) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return d >= today ? 'upcoming' : 'completed';
    }
    return 'upcoming';
  }

  function statusBadge(status) {
    const map = {
      upcoming: ['status-tag status-upcoming', 'UPCOMING'],
      completed: ['status-tag status-completed', 'COMPLETED'],
      recap: ['status-tag status-recap', 'RECAP'],
    };
    const [cls, text] = map[status] || map.upcoming;
    return h('span', { class: cls }, text);
  }

  function renderSpotlight(announcements) {
    const box = $('#hero-spotlight');
    if (!box) return;
    const upcoming = announcements
      .filter(a => eventStatus(a) === 'upcoming')
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    const next = upcoming[0];

    if (!next) {
      box.replaceChildren(
        h('div', { class: 'spotlight-top' },
          statusBadge('upcoming'),
          h('span', { class: 'spotlight-date' }, icon('calendar', 'icon-sm'), 'IIT Patna · Hybrid')),
        h('h2', {}, 'Next Cultural Showcase & Recruitment Open'),
        h('p', {}, 'Registrations are live across Music, Dance, Drama, Art, Poetry, and Comedy. Step in early for upcoming online & immersion events.'),
        h('div', { class: 'spotlight-foot' },
          h('a', { class: 'spotlight-link', href: '/early-bird' }, 'All updates', icon('arrow-right', 'icon-sm icon-right'))));
      return;
    }

    box.replaceChildren(
      h('div', { class: 'spotlight-top' },
        statusBadge('upcoming'),
        next.date && h('span', { class: 'spotlight-date' }, icon('calendar', 'icon-sm'), formatLongDate(next.date))),
      h('h2', {}, next.title),
      next.body && h('p', {}, next.body),
      h('div', { class: 'spotlight-foot' },
        h('a', { class: 'spotlight-link', href: '/early-bird' }, 'Event details', icon('arrow-right', 'icon-sm icon-right'))));
  }

  function renderAnnouncementCard(a, featured = false) {
    const status = eventStatus(a);
    const d = toDate(a.date);
    const isPast = status !== 'upcoming';
    return h('article', { class: `news-item reveal${featured ? ' featured' : ''}${isPast ? ' past' : ''}` },
      h('div', { class: 'date-chip', 'aria-hidden': 'true' },
        h('b', {}, d ? String(d.getDate()) : '01'),
        h('span', {}, d ? d.toLocaleString('en', { month: 'short' }).toUpperCase() : 'NEWS')),
      h('div', {},
        h('div', { class: 'news-head' },
          statusBadge(status),
          d && h('time', { datetime: a.date, class: 'news-time' }, icon('calendar', 'icon-sm'), formatLongDate(a.date))),
        h('h3', {}, a.title),
        a.body && h('p', {}, a.body),
        !isPast && h('div', { class: 'news-actions' },
          h('a', { class: featured ? 'btn btn-saffron btn-sm' : 'btn btn-crimson btn-sm', href: '/form' },
            'Register', icon('arrow-right', 'icon-sm icon-right')))));
  }

  function renderEventsFeed(announcements, targetId = '#news-list', { filterable = false } = {}) {
    const box = $(targetId);
    if (!box) return;
    if (!announcements.length) {
      return box.replaceChildren(h('p', { class: 'empty' }, 'No announcements posted yet — check back soon for upcoming events.'));
    }

    const upcomingAll = announcements
      .filter(a => eventStatus(a) === 'upcoming')
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    const pastAll = announcements
      .filter(a => eventStatus(a) !== 'upcoming')
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

    let activeFilter = 'all';
    let query = '';
    const contentWrap = h('div', {});

    const matches = a => {
      if (!query) return true;
      return `${a.title || ''} ${a.body || ''} ${a.date || ''}`.toLowerCase().includes(query);
    };

    const draw = () => {
      const upcoming = upcomingAll.filter(matches);
      const past = pastAll.filter(matches);
      const nodes = [];

      if ((activeFilter === 'all' || activeFilter === 'upcoming') && upcoming.length) {
        nodes.push(h('div', { class: 'news-group' },
          h('h3', { class: 'news-group-title' }, 'Upcoming Events'),
          h('div', { class: 'news', 'data-stagger': true }, ...upcoming.map((a, i) => renderAnnouncementCard(a, i === 0)))));
      }
      if ((activeFilter === 'all' || activeFilter === 'past') && past.length) {
        nodes.push(h('div', { class: 'news-group' },
          h('h3', { class: 'news-group-title' }, 'Completed Events & Recaps'),
          h('div', { class: 'news', 'data-stagger': true }, ...past.map(a => renderAnnouncementCard(a, false)))));
      }
      if (!nodes.length) {
        nodes.push(h('p', { class: 'empty' }, query ? `No events matched “${query}”.` : 'No events in this category yet.'));
      }
      contentWrap.replaceChildren(...nodes);
      reveal();
    };

    if (filterable && (upcomingAll.length || pastAll.length)) {
      const bar = h('div', { class: 'filter-bar', role: 'group', 'aria-label': 'Filter events by status' });
      const tabs = [
        ['all', 'All Events', upcomingAll.length + pastAll.length],
        ['upcoming', 'Upcoming', upcomingAll.length],
        ['past', 'Completed & Recaps', pastAll.length],
      ];
      const drawBar = () => bar.replaceChildren(...tabs.map(([id, label, count]) =>
        h('button', {
          class: 'filter-pill', type: 'button',
          'aria-pressed': String(activeFilter === id),
          onclick: () => { activeFilter = id; drawBar(); draw(); },
        }, label, h('span', { class: 'pill-count' }, String(count)))));
      drawBar();

      const searchInput = h('input', {
        type: 'search',
        placeholder: 'Search events or topics…',
        'aria-label': 'Search events and announcements',
        oninput: e => { query = e.target.value.trim().toLowerCase(); draw(); },
      });
      box.replaceChildren(
        h('div', { class: 'toolbar' }, bar, h('div', { class: 'search-wrap' }, icon('search', 'icon-sm search-ico'), searchInput)),
        contentWrap,
      );
    } else {
      box.replaceChildren(contentWrap);
    }
    draw();
  }

  // ---------- Gallery with Event Filters, Hover Zoom & Preloading Lightbox ----------
  const asset = src => '/' + String(src).replace(/^\//, '');

  function renderGallery(photos, { filterable = false } = {}) {
    const grid = $('#gallery-grid');
    if (!grid) return;
    if (!photos.length) return grid.replaceChildren(h('p', { class: 'empty' }, 'Photos are coming soon.'));

    let currentList = photos;
    let current = 0;
    let touchStartX = 0;

    document.querySelector('dialog.lightbox')?.remove();

    const imgEl = h('img', { alt: '' });
    const titleEl = h('span', {});
    const dateEl = h('span', { class: 'gallery-date' });
    const countEl = h('span', { class: 'lb-count' });

    const box = h('dialog', { class: 'lightbox', 'aria-label': 'Photo viewer' },
      h('div', { class: 'lb-bar' },
        h('button', { class: 'btn btn-saffron', type: 'button', 'data-close': true }, 'Close', icon('x', 'icon-sm'))),
      h('button', { class: 'btn lb-nav lb-prev', type: 'button', 'data-step': -1, 'aria-label': 'Previous photo' },
        icon('chevron-left', 'icon-sm icon-left'), 'Prev'),
      h('button', { class: 'btn lb-nav lb-next', type: 'button', 'data-step': 1, 'aria-label': 'Next photo' },
        'Next', icon('chevron-right', 'icon-sm icon-right')),
      h('div', { class: 'lb-shell' },
        imgEl,
        h('div', { class: 'lb-caption' }, titleEl, dateEl, countEl),
        h('span', { class: 'lb-hint' }, 'Use Left / Right arrow keys to browse · Esc to close')));

    const preload = idx => {
      if (currentList.length < 2) return;
      const item = currentList[(idx + currentList.length) % currentList.length];
      if (item?.src) { const im = new Image(); im.src = asset(item.src); }
    };

    const updateSlide = i => {
      current = (i + currentList.length) % currentList.length;
      const item = currentList[current];
      const label = item.event || item.caption || 'Cultural Section Moment';
      imgEl.classList.add('switching');
      setTimeout(() => {
        imgEl.src = asset(item.src);
        imgEl.alt = item.caption || label;
        titleEl.textContent = label;
        dateEl.textContent = item.date || '';
        dateEl.hidden = !item.date;
        countEl.textContent = `${current + 1} / ${currentList.length}`;
        box.querySelectorAll('.lb-nav').forEach(b => { b.hidden = currentList.length < 2; });
        imgEl.classList.remove('switching');
        preload(current + 1);
        preload(current - 1);
      }, box.open ? 100 : 0);
    };

    const open = i => {
      updateSlide(i);
      if (!box.open) box.showModal();
    };

    box.addEventListener('click', e => {
      if (e.target === box || e.target.closest('[data-close]')) box.close();
      const step = e.target.closest('[data-step]');
      if (step) updateSlide(current + Number(step.dataset.step));
    });
    box.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') updateSlide(current + 1);
      if (e.key === 'ArrowLeft') updateSlide(current - 1);
    });
    box.addEventListener('touchstart', e => { touchStartX = e.changedTouches[0].clientX; }, { passive: true });
    box.addEventListener('touchend', e => {
      const dx = e.changedTouches[0].clientX - touchStartX;
      if (Math.abs(dx) > 45) updateSlide(current + (dx < 0 ? 1 : -1));
    }, { passive: true });
    document.body.append(box);

    const drawGrid = list => {
      currentList = list;
      grid.setAttribute('data-stagger', '');
      grid.replaceChildren(...list.map((p, i) => {
        const label = p.event || p.caption || 'Cultural Section Moment';
        const img = h('img', {
          src: asset(p.src),
          alt: p.caption || label,
          loading: 'lazy',
          decoding: 'async',
        });
        img.style.objectPosition = p.pos || '50% 30%';
        return h('figure', { class: 'reveal' },
          h('button', { type: 'button', 'aria-label': `View ${label} in larger view`, onclick: () => open(i) },
            img,
            h('span', { class: 'gallery-zoom', 'aria-hidden': 'true' }, icon('expand', 'icon-sm')),
            h('div', { class: 'gallery-meta' },
              h('span', { class: 'gallery-event' }, label),
              p.date && h('span', { class: 'gallery-date' }, p.date))));
      }));
      reveal();
    };

    const filterHost = $('#gallery-filters');
    if (filterable && filterHost) {
      const eventNames = [...new Set(photos.map(p => p.event || p.caption).filter(Boolean))];
      if (eventNames.length > 1) {
        let active = 'ALL';
        const drawFilters = () => filterHost.replaceChildren(
          ...[['ALL', photos.length], ...eventNames.map(n => [n, photos.filter(p => (p.event || p.caption) === n).length])].map(([name, count]) =>
            h('button', {
              class: 'filter-pill', type: 'button',
              'aria-pressed': String(active === name),
              onclick: () => {
                active = name;
                drawFilters();
                drawGrid(name === 'ALL' ? photos : photos.filter(p => (p.event || p.caption) === name));
              },
            }, name === 'ALL' ? 'All Moments' : name, h('span', { class: 'pill-count' }, String(count)))));
        drawFilters();
      }
    }

    drawGrid(currentList);
  }

  // ---------- Auto-Boot Per Page (zero inline scripts needed) ----------
  function bootPage(page) {
    if (page === 'about') return;
    fetchJson('/api/site').then(data => {
      if (page === 'home') {
        renderSpotlight(data.announcements || []);
      } else if (page === 'gallery') {
        renderGallery(data.photos || [], { filterable: true });
      } else if (page === 'news') {
        renderEventsFeed(data.announcements || [], '#news-list', { filterable: true });
      }
      reveal();
    }).catch(() => {
      for (const id of ['#gallery-grid', '#form-cards', '#news-list']) {
        const el = $(id);
        if (el) {
          el.replaceChildren(h('div', { class: 'error-state' },
            h('span', {}, 'Could not load the latest club content.'),
            h('button', {
              class: 'btn btn-line btn-sm', type: 'button',
              onclick: () => bootPage(page),
            }, icon('refresh', 'icon-sm'), 'Try Again')));
        }
      }
    });
  }

  const page = document.body.dataset.page;
  if (page) bootPage(page);
})();
