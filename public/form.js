(() => {
  'use strict';
  const { $, h, icon, fetchJson } = window.CS;

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const KEYS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const isChoice = f => f.type === 'radio' || f.type === 'select' || (f.type === 'checkbox' && f.options.length);
const isMulti = f => f.type === 'checkbox' && f.options.length;

let form, otherForms = [], step = 0, answers = {}, busy = false, returnToReview = false;
// steps: 0 = about/intro (.register-box card), 1..n = questions, n+1 = review
const total = () => form.fields.length;
const draftKey = () => 'cs_draft_' + form.id;
const saveDraft = () => { try { sessionStorage.setItem(draftKey(), JSON.stringify(answers)); } catch {} };

// ---------- boot ----------
(async function boot() {
  const id = new URLSearchParams(location.search).get('f');
  try {
    if (id) return start(await fetchJson('/api/forms/' + encodeURIComponent(id)));
    const { forms } = await fetchJson('/api/site');
    if (!forms.length) return message('No open forms', 'There are no forms accepting responses right now. Check the Early Bird page on the website.');
    const main = forms.find(f => /^join the cultural section/i.test(f.title || '')) || forms[0];
    otherForms = forms.filter(f => f.id !== main.id);
    return start(await fetchJson('/api/forms/' + main.id));
  } catch (e) { message('Form not available', e.message); }
})();

function show(el, dir = 1) {
  const stage = $('#stage');
  const old = stage.firstElementChild;
  const enter = () => {
    stage.replaceChildren(el);
    if (!reduced) el.animate([{ opacity: 0, transform: `translateY(${dir * 3}rem)` }, { opacity: 1, transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.2,.7,.2,1)' });
    const focus = el.querySelector('[data-autofocus]');
    if (focus) focus.focus({ preventScroll: true });
    busy = false;
  };
  busy = true;
  if (!old || reduced) return enter();
  old.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(${dir * -3}rem)` }], { duration: 260, easing: 'ease-in', fill: 'forwards' });
  setTimeout(enter, 260); // timer, not onfinish: animation events don't fire while the tab is hidden
}

function setProgress() {
  const n = total();
  const qStep = Math.min(Math.max(step, 0), n);
  $('#bar').style.width = (step > n ? 100 : (qStep / n) * 100) + '%';
  $('#count').textContent = step === 0 ? `${n} questions` : step <= n ? (matchMedia('(max-width: 35em)').matches ? `${step} / ${n}` : `Question ${step} of ${n}`) : '';
}

function message(title, text) {
  $('#count').textContent = '';
  show(h('section', { class: 'step intro' },
    h('img', { class: 'logo', src: 'logo.jpg', alt: '' }),
    h('h1', { class: 'display' }, title), h('p', {}, text),
    h('div', { class: 'actions' }, h('a', { class: 'btn btn-saffron', href: '/' }, icon('arrow-left', 'icon-sm icon-left'), 'Back to website'))));
}

function chooser(forms) {
  $('#count').textContent = `${forms.length} open forms`;
  show(h('section', { class: 'step intro' },
    h('img', { class: 'logo', src: 'logo.jpg', alt: '' }),
    h('h1', { class: 'display' }, 'Pick a form'),
    h('p', {}, 'Choose what you want to sign up for.'),
    h('div', { class: 'chooser' }, forms.map(f => h('a', { href: '/form?f=' + f.id }, f.title, h('span', { class: 'chooser-meta' }, `${f.questions} questions`, icon('arrow-right', 'icon-sm icon-right')))))));
}

function start(f) {
  form = f;
  returnToReview = false;
  document.title = `${form.title} · Cultural Section`;
  try { answers = JSON.parse(sessionStorage.getItem(draftKey()) || '{}'); } catch { answers = {}; }
  go(0);
}

function go(to, dir = to >= step ? 1 : -1) {
  step = to;
  document.body.classList.toggle('on-intro', step === 0);
  setProgress();
  if (step === 0) return show(introView(), dir);
  if (step <= total()) return show(questionView(form.fields[step - 1]), dir);
  return show(reviewView(), dir);
}

// ---------- views ----------
function introView() {
  const resumed = Object.keys(answers).length > 0;
  const benefits = Array.isArray(form.benefits) && form.benefits.length ? form.benefits : [
    ['Perform & Showcase', 'Take the spotlight across Music, Dance, Drama, Art, Poetry, and Comedy events.'],
    ['Lead & Organise', 'Plan online showcases, manage immersion nights, and build real leadership skills.'],
    ['Nationwide Community', 'Connect with creative peers across IIT Patna’s hybrid & BS CSDA batches.'],
  ];
  const card = h('div', { class: 'register-box' },
    h('span', { class: 'sec-kicker' }, 'Recruitment & Sign-Ups'),
    h('h1', { class: 'sec-title display' }, form.title),
    form.description && h('p', { class: 'register-intro' }, form.description),
    h('ul', { class: 'benefit-list' }, benefits.map(([title, text]) =>
      h('li', {},
        h('b', {}, icon('check', 'icon-sm'), title),
        h('span', {}, text)))),
    form.note && h('aside', { class: 'note' }, h('b', {}, 'A quick note before you start'), h('p', {}, form.note)),
    h('div', { class: 'meta' },
      h('span', {}, `${total()} questions`),
      h('span', {}, `~${Math.max(1, Math.round(total() * 0.3))} min`),
      h('span', {}, 'One question at a time')),
    h('div', { class: 'actions' },
      h('button', { class: 'btn btn-saffron', type: 'button', 'data-autofocus': true, onclick: () => go(1) },
        resumed ? 'Continue' : 'Start', icon('arrow-right', 'icon-sm icon-right')),
      resumed && h('button', { class: 'btn btn-back', type: 'button', onclick: () => { answers = {}; saveDraft(); go(1); } }, 'Start over'),
      h('span', { class: 'hint' }, 'press ', h('kbd', {}, 'Enter', icon('corner-down-left', 'icon-sm')))));

  const more = otherForms.length ? h('div', { class: 'more-forms' },
    h('h2', { class: 'sub-heading' }, 'More open forms'),
    h('div', { class: 'form-cards' }, otherForms.map(f =>
      h('a', { class: 'form-tile', href: '/form?f=' + f.id },
        h('div', { class: 'form-tile-top' }, h('span', { class: 'status-tag status-open' }, 'OPEN NOW')),
        h('h3', { class: 'display' }, f.title),
        f.description && h('p', {}, f.description),
        h('div', { class: 'go' },
          h('small', {}, icon('clock', 'icon-sm'), `${f.questions} questions · ~${Math.max(1, Math.round(f.questions * 0.3))} min`),
          h('span', { class: 'go-pill' }, 'Start', icon('arrow-right', 'icon-sm icon-right'))))))) : null;

  return h('section', { class: 'step intro-wrap' }, card, more);
}

function questionView(f) {
  const err = h('p', { class: 'err', role: 'alert' });
  const n = step;
  let control;

  if (isChoice(f)) {
    const multi = isMulti(f);
    const picked = () => multi ? (answers[f.id] || []) : answers[f.id];
    control = h('div', { class: 'opts', role: multi ? 'group' : 'radiogroup', 'aria-label': f.label },
      f.options.map((o, i) => h('button', {
        class: 'opt', type: 'button', role: multi ? 'checkbox' : 'radio',
        'aria-checked': String(multi ? picked().includes(o) : picked() === o), 'data-key': KEYS[i],
        'data-autofocus': i === 0 || null,
        onclick: e => {
          err.textContent = '';
          if (multi) {
            const set = new Set(picked());
            set.has(o) ? set.delete(o) : set.add(o);
            answers[f.id] = f.options.filter(x => set.has(x));
            e.currentTarget.setAttribute('aria-checked', String(set.has(o)));
          } else {
            answers[f.id] = o;
            control.querySelectorAll('.opt').forEach(b => b.setAttribute('aria-checked', String(b === e.currentTarget)));
          }
          saveDraft();
        },
      }, h('span', { class: 'key', 'aria-hidden': 'true' }, KEYS[i]), o, h('span', { class: 'tick', 'aria-hidden': 'true' }, icon('check', 'icon-sm')))));
  } else if (f.type === 'checkbox') {
    control = h('div', { class: 'opts' }, h('button', {
      class: 'opt', type: 'button', role: 'checkbox', 'aria-checked': String(!!answers[f.id]), 'data-autofocus': true,
      onclick: e => { answers[f.id] = !answers[f.id]; e.currentTarget.setAttribute('aria-checked', String(answers[f.id])); err.textContent = ''; saveDraft(); },
    }, h('span', { class: 'key', 'aria-hidden': 'true' }, icon('check', 'icon-sm')), 'Yes, I agree'));
  } else if (f.type === 'textarea') {
    control = h('textarea', { 'aria-label': f.label, maxlength: 5000, placeholder: 'Type your answer here…', value: answers[f.id], 'data-autofocus': true,
      oninput: e => { answers[f.id] = e.target.value; saveDraft(); } });
  } else if (f.type === 'tel') {
    const cleanPhone = raw => {
      let d = String(raw || '').replace(/\D/g, '');
      if (d.length > 10 && d.startsWith('91')) d = d.slice(2);
      if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
      return d.slice(0, 10);
    };
    const initial = cleanPhone(answers[f.id]);
    const telInput = h('input', {
      type: 'tel', 'aria-label': `${f.label} (10-digit mobile number, +91 prefix included)`,
      maxlength: 15, value: initial, 'data-autofocus': true,
      placeholder: '98765 43210',
      autocomplete: 'tel-national',
      inputmode: 'numeric',
      oninput: e => {
        const digits = cleanPhone(e.target.value);
        e.target.value = digits;
        answers[f.id] = digits ? `+91 ${digits}` : '';
        err.textContent = '';
        saveDraft();
      },
    });
    control = h('div', { class: 'tel-field' },
      h('span', { class: 'tel-prefix', 'aria-hidden': 'true' }, '+91'),
      telInput);
  } else {
    control = h('input', {
      type: f.type, 'aria-label': f.label, maxlength: 5000, value: answers[f.id], 'data-autofocus': true,
      placeholder: { email: 'name@example.com', number: '0' }[f.type] || 'Type your answer here…',
      autocomplete: { email: 'email' }[f.type] || (/name/i.test(f.label) ? 'name' : 'off'),
      inputmode: { number: 'decimal', email: 'email' }[f.type],
      oninput: e => { answers[f.id] = e.target.value; err.textContent = ''; saveDraft(); },
    });
  }

  const last = n === total();
  const view = h('section', { class: 'step', 'data-err': '' },
    h('div', { class: 'eyebrow' }, h('span', { class: 'n' }, String(n)), icon('arrow-right', 'icon-sm')),
    h('h1', { class: 'q' + (f.label.length > 70 ? ' long' : '') }, f.label, f.required &&h('span', { class: 'req', 'aria-label': 'required' }, ' *')),
    h('p', { class: 'help' }, f.help || (isMulti(f) ? 'Choose as many as you like.' : isChoice(f) ? 'Choose one.' : '')),
    h('div', { class: 'answer' }, control),
    err,
    h('div', { class: 'actions' },
      h('button', { class: 'btn btn-saffron', type: 'button', onclick: () => next() },
        returnToReview ? 'Save & Return to Review' : (last ? 'Review answers' : 'OK'),
        icon(returnToReview || !last ? 'check' : 'arrow-right', returnToReview || !last ? 'icon-sm' : 'icon-sm icon-right')),
      h('button', { class: 'btn btn-back', type: 'button', onclick: () => { if (returnToReview) { returnToReview = false; go(total() + 1); } else { go(n - 1); } } },
        icon('arrow-left', 'icon-sm icon-left'), returnToReview ? 'Back to Review' : 'Back'),
      h('span', { class: 'hint' }, f.type === 'textarea' ? h('span', {}, 'press ', h('kbd', {}, 'Ctrl + Enter', icon('corner-down-left', 'icon-sm'))) : isChoice(f) ? h('span', {}, 'press ', h('kbd', {}, KEYS[0] + '–' + KEYS[f.options.length - 1]), ' to pick') : h('span', {}, 'press ', h('kbd', {}, 'Enter', icon('corner-down-left', 'icon-sm'))))));
  view.err = err;
  return view;
}

function problem(f) {
  const v = answers[f.id];
  const empty = v == null || v === '' || v === false || (Array.isArray(v) && !v.length);
  if (empty) return f.required ? (isChoice(f) ? 'Please pick an option.' : 'This one is required.') : '';
  if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v).trim())) return 'That email doesn’t look right.';
  if (f.type === 'number' && !Number.isFinite(Number(v))) return 'Please enter a number.';
  if (f.type === 'tel' && !/^\+91\s?\d{10}$/.test(String(v).trim())) return 'Please enter a valid 10-digit mobile number.';
  return '';
}

function next() {
  if (busy) return;
  const f = form.fields[step - 1];
  const msg = problem(f);
  if (msg) {
    const view = $('#stage').firstElementChild;
    view.err.textContent = msg;
    if (!reduced) view.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-0.625rem)' }, { transform: 'translateX(0.625rem)' }, { transform: 'translateX(0)' }], { duration: 300 });
    return;
  }
  if (returnToReview) {
    returnToReview = false;
    return go(total() + 1);
  }
  go(step + 1);
}

function display(f) {
  const v = answers[f.id];
  if (Array.isArray(v)) return v.join(', ') || '—';
  if (v === true) return 'Yes';
  return (v ?? '').toString().trim() || '—';
}

function reviewView() {
  const err = h('p', { class: 'err', role: 'alert' });
  const send = h('button', { class: 'btn btn-saffron', type: 'button', 'data-autofocus': true, onclick: submit }, 'Submit', icon('check', 'icon-sm'));
  async function submit() {
    send.disabled = true; send.textContent = 'Sending…'; err.textContent = '';
    const data = {};
    for (const f of form.fields) {
      const v = answers[f.id];
      data[f.id] = f.type === 'checkbox' ? (f.options.length ? (v || []) : !!v) : (v ?? '').toString();
    }
    try {
      const res = await fetch(`/api/forms/${form.id}/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || 'Something went wrong. Please try again.');
      answers = {}; saveDraft();
      step = total() + 2; $('#bar').style.width = '100%'; $('#count').textContent = '';
      show(h('section', { class: 'step done' },
        h('h1', { class: 'display' }, 'Thank ', h('span', {}, 'you!')),
        h('p', { class: 'help' }, form.thanks || 'Your response has been received.'),
        h('div', { class: 'actions' },
          h('a', { class: 'btn btn-saffron', href: '/', 'data-autofocus': true }, icon('arrow-left', 'icon-sm icon-left'), 'Back to website'),
          h('button', { class: 'btn btn-back', type: 'button', onclick: () => go(0, -1) }, 'Fill another response'))));
    } catch (e) {
      err.textContent = e.message; send.disabled = false; send.replaceChildren('Submit', icon('check', 'icon-sm'));
    }
  }
  return h('section', { class: 'step review-step' },
    h('div', { class: 'eyebrow' }, 'Almost done'),
    h('h1', { class: 'q' }, 'Check your answers'),
    h('div', { class: 'review-panel' },
      h('ul', { class: 'review' }, form.fields.map((f, i) => h('li', {},
        h('div', { class: 'review-q' },
          h('b', {}, f.label),
          h('button', { type: 'button', onclick: () => { returnToReview = true; go(i + 1, -1); } }, 'Edit')),
        h('div', { class: 'review-a' }, display(f)))))),
    err,
    h('div', { class: 'actions' }, send, h('button', { class: 'btn btn-back', type: 'button', onclick: () => { returnToReview = false; go(total()); } }, icon('arrow-left', 'icon-sm icon-left'), 'Back')));
}

// ---------- keyboard ----------
document.addEventListener('keydown', e => {
  if (!form || busy || e.altKey || e.metaKey) return;
  const inTextarea = e.target.tagName === 'TEXTAREA';
  if (e.key === 'Enter' && !e.shiftKey && (!inTextarea || e.ctrlKey)) {
    if (e.target.tagName === 'BUTTON' || e.target.tagName === 'A') return; // let focused buttons act natively
    e.preventDefault();
    if (step === 0) go(1); else if (step <= total()) next();
    return;
  }
  if (step >= 1 && step <= total() && !inTextarea && e.target.tagName !== 'INPUT' && !e.ctrlKey && /^[a-z]$/i.test(e.key)) {
    const btn = document.querySelector(`.opt[data-key="${e.key.toUpperCase()}"]`);
    if (btn) { btn.click(); btn.focus(); }
  }
});
})()