(() => {
  'use strict';
  const { $, h, icon } = window.CS;

  const btn = (label, onclick, cls = 'btn-line', type = 'button') =>
    h('button', { class: 'btn ' + cls, type, onclick }, label);

  const store = {
    get() { try { return sessionStorage.getItem('cs_admin') || ''; } catch { return ''; } },
    set(v) { try { v ? sessionStorage.setItem('cs_admin', v) : sessionStorage.removeItem('cs_admin'); } catch {} },
  };

  let toastTimer;

function toast(msg, bad = false) {
  const t = $('#toast');
  t.textContent = msg; t.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.className = '', 3200);
}
const fmt = iso => iso ? new Date(iso).toLocaleString() : '';

let token = store.get();
let state = null;     // { me, perms, announcements, photos, forms, counts }
let view = '';
let current = null;   // form being edited, or { form, responses }
const can = p => state.me.perms.includes(p);

const PERM_LABELS = {
  forms: 'Create & edit forms', responses: 'View, export & delete responses', connections: 'Excel / Google Sheets connections',
  news: 'Post & edit Early Bird announcements', photos: 'Upload & manage photos', users: 'Manage team & roles',
};
const ROLES = {
  'Owner (everything)': ['forms', 'responses', 'connections', 'news', 'photos', 'users'],
  'Editor': ['forms', 'responses', 'news', 'photos'],
  'Data manager': ['responses', 'connections'],
  'Content manager': ['news', 'photos'],
  'Responses viewer': ['responses'],
};
const roleOf = perms => Object.entries(ROLES).find(([, p]) => p.length === perms.length && p.every(x => perms.includes(x)))?.[0] || 'Custom';

async function api(url, method = 'GET', body) {
  const res = await fetch(url, {
    method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && url !== '/api/admin/login') { token = ''; store.set(''); showLogin('Session expired — please log in again.'); throw new Error('Logged out'); }
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}
// run an action; show any error as a toast
const act = fn => async (...a) => { try { await fn(...a); } catch (e) { if (e.message !== 'Logged out') toast(e.message, true); } };
const confirmAct = (msg, fn) => act(async (...a) => { if (confirm(msg)) await fn(...a); });

// ---------- login ----------
function showLogin(msg = '') {
  const user = h('input', { autocomplete: 'username', required: true, 'aria-label': 'Username', placeholder: 'Username' });
  const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true, 'aria-label': 'Password', placeholder: 'Password' });
  const err = h('p', { class: 'err', role: 'alert' }, msg);
  const go = h('button', { class: 'btn btn-crimson', type: 'submit' }, 'Log in');
  $('#root').replaceChildren(h('div', { class: 'login' },
    h('form', { onsubmit: async e => {
      e.preventDefault(); go.disabled = true; err.textContent = '';
      try {
        token = (await api('/api/admin/login', 'POST', { username: user.value, password: pw.value })).token;
        store.set(token); start();
      } catch (e2) { err.textContent = e2.message; go.disabled = false; pw.select(); }
    } },
      h('img', { src: 'logo.jpg', alt: 'Cultural Section logo' }),
      h('h1', { class: 'display' }, 'Admin'),
      user, pw, go, err,
      h('a', { href: '/', class: 'hint', style: 'display:inline-flex;align-items:center;gap:0.375rem' }, icon('arrow-left', 'icon-sm icon-left'), 'Back to website'))));
  user.focus();
}

const TABS = [
  ['forms', 'Forms & responses', () => can('forms') || can('responses')],
  ['connections', 'Excel & Sheets', () => can('connections')],
  ['news', 'Early Bird', () => can('news')],
  ['photos', 'Photos', () => can('photos')],
  ['team', 'Team & roles', () => can('users')],
  ['account', 'My account', () => true],
];

async function start() {
  try { state = await api('/api/admin/state'); } catch { return; }
  const tabs = TABS.filter(([, , ok]) => ok());
  if (!tabs.some(([k]) => k === view)) view = tabs[0][0];
  $('#root').replaceChildren(
    h('header', { class: 'top' }, h('div', { class: 'wrap top-in' },
      h('a', { class: 'brand', href: '/' }, h('img', { src: 'logo.jpg', alt: '', width: 44, height: 44 }), h('span', { class: 'brand-tag' }, h('b', {}, 'CULTURAL'), h('i', {}, 'ADMIN'))),
      h('div', { class: 'top-actions' },
        h('span', { class: 'who' }, `${state.me.name} · ${roleOf(state.me.perms)}`),
        h('a', { class: 'btn btn-ghost', href: '/', target: '_blank', rel: 'noopener' }, 'View site'),
        btn('Log out', act(async () => { await api('/api/admin/logout', 'POST'); token = ''; store.set(''); showLogin(); }), 'btn-saffron')))),
    h('div', { class: 'wrap main' },
      state.me.defaultPassword && h('div', { class: 'banner', role: 'alert' }, 'You are still using the default password. Change it before sharing the site.', btn('Change now', () => go('account'), 'btn-crimson')),
      h('nav', { class: 'tabs', 'aria-label': 'Admin sections' },
        tabs.map(([k, t]) => h('button', { class: 'tab', type: 'button', 'data-tab': k, onclick: () => go(k) }, t))),
      h('main', { id: 'main' })));
  render();
}
async function refresh() { state = await api('/api/admin/state'); render(); }
function go(v) { view = v; render(); window.scrollTo(0, 0); }
function render() {
  const tab = ['editor', 'responses'].includes(view) ? 'forms' : view;
  document.querySelectorAll('[data-tab]').forEach(t => t.setAttribute('aria-pressed', t.dataset.tab === tab));
  Promise.resolve(views[view]()).then(el => $('#main').replaceChildren(el)).catch(e => { if (e.message !== 'Logged out') toast(e.message, true); });
}

// ---------- views ----------
const FIELD_TYPES = [['text', 'Short text'], ['textarea', 'Long text'], ['email', 'Email'], ['tel', 'Phone'], ['number', 'Number'], ['date', 'Date'], ['radio', 'Pick one'], ['checkbox', 'Pick many / agree box'], ['select', 'Dropdown (pick one)']];
// Where to keep the crop when a photo is cut to a tile: faces are usually in the upper part.
const FOCUS = [['50% 12%', 'Top (heads)'], ['50% 30%', 'Upper (faces)'], ['50% 50%', 'Center'], ['50% 80%', 'Bottom']];
const formLink = f => `${location.origin}/form?f=${f.id}`;
const csvLink = f => `${location.origin}/export/${f.id}.csv?key=${f.exportKey}`;
const copy = (text, msg = 'Copied') => act(async () => { await navigator.clipboard.writeText(text); toast(msg); });

const views = {
  forms() {
    return h('section', { class: 'card' },
      h('div', { class: 'bar' }, h('h2', { class: 'display' }, 'Forms'),
        can('forms') && btn('+ New form', () => {
          current = { title: '', description: '', thanks: '', active: true, fields: [{ label: 'What is your full name?', type: 'text', required: true, options: [], help: '' }] };
          go('editor');
        }, 'btn-crimson')),
      h('p', { class: 'hint' }, 'Every form opens on its own page, one question at a time. Copy the link to share it anywhere.'),
      state.forms.length ? state.forms.map(f => h('div', { class: 'item' },
        h('div', {},
          h('strong', {}, f.title), h('span', { class: 'chip ' + (f.active ? 'on' : 'off') }, f.active ? 'Open' : 'Closed'),
          h('small', {}, `${state.counts[f.id] || 0} responses · ${f.fields.length} questions`)),
        h('div', { class: 'actions' },
          can('responses') && btn('Responses', act(async () => { current = await api(`/api/admin/forms/${f.id}/responses`); go('responses'); }), 'btn-crimson'),
          f.active && btn('Copy link', copy(formLink(f), 'Form link copied')),
          f.active && h('a', { class: 'btn btn-line', href: formLink(f), target: '_blank', rel: 'noopener' }, 'Preview'),
          can('forms') && btn('Edit', () => { current = structuredClone(f); go('editor'); }),
          can('forms') && btn('Duplicate', act(async () => {
            const dup = structuredClone(f); delete dup.id; dup.title += ' (copy)'; dup.active = false;
            dup.fields.forEach(x => delete x.id);
            await api('/api/admin/forms', 'POST', dup); toast('Duplicated as a closed draft'); await refresh();
          })),
          can('forms') && btn(f.active ? 'Close' : 'Open', act(async () => { await api(`/api/admin/forms/${f.id}`, 'PUT', { ...f, active: !f.active }); toast(f.active ? 'Form closed' : 'Form is live'); await refresh(); })),
          can('forms') && btn('Delete', confirmAct(`Delete "${f.title}" and all ${state.counts[f.id] || 0} responses? This cannot be undone.`, async () => {
            await api(`/api/admin/forms/${f.id}`, 'DELETE'); toast('Form deleted'); await refresh();
          }), 'btn-danger'))))
        : h('p', { class: 'empty' }, 'No forms yet — create your first one.'));
  },

  editor() {
    const f = current;
    const list = h('div');
    const draw = () => list.replaceChildren(...f.fields.map((fd, i) => {
      const hasOpts = ['select', 'radio', 'checkbox'].includes(fd.type);
      const move = d => () => { [f.fields[i], f.fields[i + d]] = [f.fields[i + d], f.fields[i]]; draw(); };
      return h('div', { class: 'frow' },
        h('label', { class: 'lbl' }, h('span', {}, h('span', { class: 'num' }, `Q${i + 1} `), 'Question'),
          h('input', { value: fd.label, required: true, maxlength: 300, oninput: e => fd.label = e.target.value })),
        h('label', { class: 'lbl' }, 'Answer type',
          h('select', { onchange: e => { fd.type = e.target.value; draw(); } },
            FIELD_TYPES.map(([v, t]) => h('option', { value: v, selected: fd.type === v }, t)))),
        h('div', { class: 'row-actions' },
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: fd.required, onchange: e => fd.required = e.target.checked }), 'Required'),
          i > 0 && btn('Up', move(-1)),
          i < f.fields.length - 1 && btn('Down', move(1)),
          btn('Remove', () => { f.fields.splice(i, 1); draw(); }, 'btn-danger')),
        hasOpts && h('label', { class: 'lbl wide' },
          fd.type === 'checkbox' ? 'Options, comma separated (leave empty for a single “I agree” box)' : 'Options, comma separated',
          h('input', { value: (fd.options || []).join(', '), placeholder: 'e.g. Music, Dance, Drama', required: fd.type !== 'checkbox',
            oninput: e => fd.options = e.target.value.split(',').map(s => s.trim()).filter(Boolean) })),
        h('label', { class: 'lbl wide' }, 'Helper text (optional, shown under the question)',
          h('input', { value: fd.help, maxlength: 300, oninput: e => fd.help = e.target.value })));
    }));
    draw();
    const save = h('button', { class: 'btn btn-crimson', type: 'submit' }, f.id ? 'Save changes' : 'Create form');
    return h('form', { class: 'card', onsubmit: act(async e => {
      e.preventDefault(); save.disabled = true;
      try {
        await api(f.id ? `/api/admin/forms/${f.id}` : '/api/admin/forms', f.id ? 'PUT' : 'POST', f);
        toast(f.id ? 'Form saved' : 'Form created');
        state = await api('/api/admin/state'); go('forms');
      } finally { save.disabled = false; }
    }) },
      h('div', { class: 'bar' }, h('h2', { class: 'display' }, f.id ? 'Edit form' : 'New form'), btn('Cancel', () => go('forms'))),
      h('div', { class: 'grid2' },
        h('label', { class: 'lbl' }, 'Form title', h('input', { value: f.title, required: true, maxlength: 200, placeholder: 'e.g. Dance auditions 2026', oninput: e => f.title = e.target.value })),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: f.active, onchange: e => f.active = e.target.checked }), 'Open — accepting responses'),
        h('label', { class: 'lbl wide' }, 'About (first screen of the form, before the questions)', h('textarea', { value: f.description, maxlength: 8000, style: 'min-height:200px', oninput: e => f.description = e.target.value })),
        h('label', { class: 'lbl wide' }, 'Note (shown in a highlighted box under the About text)', h('textarea', { value: f.note || '', maxlength: 3000, style: 'min-height:140px', oninput: e => f.note = e.target.value })),
        h('label', { class: 'lbl wide' }, 'Thank-you message (shown after submit)', h('input', { value: f.thanks, maxlength: 500, placeholder: 'Thanks! We will contact you soon.', oninput: e => f.thanks = e.target.value }))),
      h('h3', {}, 'Questions'),
      h('p', { class: 'hint' }, 'People see one question per screen, in this order. Editing a question keeps its old answers.'),
      list,
      h('div', { class: 'actions' }, btn('+ Add question', () => { f.fields.push({ label: '', type: 'text', required: false, options: [], help: '' }); draw(); list.lastChild.querySelector('input').focus(); }), save));
  },

  responses() {
    const { form, responses } = current;
    const rows = [...responses].reverse();
    const search = h('input', { type: 'search', placeholder: 'Search responses…', 'aria-label': 'Search responses' });
    const tbody = h('tbody');
    const drawRows = () => {
      const q = search.value.trim().toLowerCase();
      const shown = q ? rows.filter(r => Object.values(r.data).join(' ').toLowerCase().includes(q)) : rows;
      tbody.replaceChildren(...shown.map(r => h('tr', {},
        h('td', {}, fmt(r.at)),
        form.fields.map(f => h('td', {}, r.data[f.id] ?? '')),
        h('td', {}, btn('Delete', confirmAct('Delete this response? This cannot be undone.', async () => {
          await api(`/api/admin/forms/${form.id}/responses/${r.id}`, 'DELETE');
          current = await api(`/api/admin/forms/${form.id}/responses`); state = await api('/api/admin/state'); render();
        }), 'btn-danger')))));
      if (!shown.length) tbody.replaceChildren(h('tr', {}, h('td', { colspan: form.fields.length + 2 }, 'No matching responses.')));
    };
    search.addEventListener('input', drawRows);
    drawRows();
    return h('div', {},
      h('section', { class: 'card' },
        h('div', { class: 'bar' }, h('h2', { class: 'display' }, form.title), h('button', { class: 'btn btn-line', type: 'button', onclick: () => go('forms') }, icon('arrow-left', 'icon-sm icon-left'), 'All forms')),
        h('div', { class: 'actions' },
          h('span', { class: 'chip on' }, `${responses.length} responses`),
          h('a', { class: 'btn btn-crimson', href: csvLink(form), download: '' }, 'Download for Excel (CSV)'),
          can('connections') && h('button', { class: 'btn btn-line', type: 'button', onclick: () => go('connections') }, 'Google Sheets / live Excel', icon('arrow-right', 'icon-sm icon-right')))),
      h('section', { class: 'card' },
        rows.length ? h('div', {},
          h('div', { class: 'table-tools' }, search),
          h('div', { class: 'table-wrap' }, h('table', {},
            h('thead', {}, h('tr', {}, h('th', {}, 'Submitted'), form.fields.map(f => h('th', {}, f.label)), h('th', {}, h('span', { class: 'sr-only' }, 'Actions')))),
            tbody)))
          : h('p', { class: 'empty' }, 'No responses yet. Share the form link!')));
  },

  connections() {
    const script = `function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  if (sheet.getLastRow() === 0) sheet.appendRow(data.headers);
  data.rows.forEach(function (row) { sheet.appendRow(row); });
  return ContentService.createTextOutput('ok');
}`;
    return h('div', {},
      h('section', { class: 'card' },
        h('div', { class: 'bar' }, h('h2', { class: 'display' }, 'Excel & Google Sheets')),
        h('p', { class: 'hint' }, 'All responses always stay in this admin panel. These connections also copy them into your spreadsheets.'),
        h('details', {}, h('summary', { style: 'cursor:pointer;font-weight:700' }, 'One-time setup for Google Sheets auto-sync (2 minutes)'),
          h('ol', { class: 'steps' },
            h('li', {}, 'Create a new Google Sheet → Extensions → Apps Script.'),
            h('li', {}, 'Delete everything there and paste this script:'),
            h('li', { style: 'list-style:none' }, h('pre', {}, script), btn('Copy script', copy(script, 'Script copied'))),
            h('li', {}, 'Deploy → New deployment → type "Web app" → Execute as: Me → Who has access: Anyone → Deploy (allow access).'),
            h('li', {}, 'Copy the Web app URL (ends with /exec) and paste it below for the form you want. Every new response then lands in the sheet instantly.')))),
      state.forms.length ? state.forms.map(f => {
        const url = h('input', { value: f.sheetWebhook, placeholder: 'https://script.google.com/macros/s/…/exec', 'aria-label': `Google Sheets web app URL for ${f.title}` });
        const st = f.sheetStatus;
        return h('section', { class: 'card' },
          h('div', { class: 'bar' }, h('h3', { style: 'margin:0' }, f.title), h('span', { class: 'chip on' }, `${state.counts[f.id] || 0} responses`)),
          h('div', { class: 'conn' },
            h('h3', {}, 'Google Sheets — auto-sync'),
            f.sheetWebhook
              ? h('p', { class: 'hint' }, h('span', { class: 'chip ' + (st?.ok ? 'on' : st ? 'bad' : 'off') }, st?.ok ? 'Connected' : st ? 'Error' : 'Not tested'), st ? `${st.msg} · ${fmt(st.at)}` : '')
              : h('p', { class: 'hint' }, h('span', { class: 'chip off' }, 'Not connected'), 'Paste your Apps Script web app URL to start syncing.'),
            h('div', { class: 'linkrow' }, url,
              btn(f.sheetWebhook ? 'Update' : 'Connect', act(async e => {
                const b = e.currentTarget; b.disabled = true;
                try { const r = await api(`/api/admin/forms/${f.id}/sheet`, 'PUT', { url: url.value }); toast(r.msg, !r.ok); await refresh(); }
                finally { b.disabled = false; }
              }), 'btn-crimson'),
              f.sheetWebhook && btn('Test', act(async () => { const r = await api(`/api/admin/forms/${f.id}/sheet-test`, 'POST'); toast(r.msg, !r.ok); await refresh(); })),
              f.sheetWebhook && btn('Send all past responses', confirmAct('Send every existing response to the sheet now? Use this once, on an empty sheet, to avoid duplicates.', async () => {
                const r = await api(`/api/admin/forms/${f.id}/sheet-sync`, 'POST'); toast(r.msg, !r.ok); await refresh();
              })),
              f.sheetWebhook && btn('Disconnect', confirmAct('Stop sending responses to this sheet?', async () => {
                await api(`/api/admin/forms/${f.id}/sheet`, 'PUT', { url: '' }); toast('Disconnected'); await refresh();
              }), 'btn-danger'))),
          h('div', { class: 'conn' },
            h('h3', {}, 'Excel — live link'),
            h('p', { class: 'hint' }, 'Excel: Data → Get Data → From Web → paste the link → Load. Click Refresh All any time for new responses. Google Sheets can also use =IMPORTDATA("link").'),
            h('div', { class: 'linkrow' },
              h('input', { readonly: true, value: csvLink(f), 'aria-label': `Live CSV link for ${f.title}`, onclick: e => e.target.select() }),
              btn('Copy link', copy(csvLink(f), 'Excel link copied'), 'btn-crimson'),
              btn('Copy IMPORTDATA formula', copy(`=IMPORTDATA("${csvLink(f)}")`, 'Formula copied')),
              h('a', { class: 'btn btn-line', href: csvLink(f), download: '' }, 'Download CSV'),
              btn('Reset link', confirmAct('Create a new private link? The old link stops working everywhere it is used.', async () => {
                await api(`/api/admin/forms/${f.id}/rotate-key`, 'POST'); toast('New link created'); await refresh();
              }), 'btn-danger')),
            h('p', { class: 'hint' }, 'Keep this link private — anyone who has it can read the responses.')));
      }) : h('section', { class: 'card' }, h('p', { class: 'empty' }, 'Create a form first.')));
  },

  news() {
    const draft = { title: '', date: new Date().toISOString().slice(0, 10), status: 'upcoming', body: '' };
    let editing = null;
    const title = h('input', { required: true, maxlength: 200, placeholder: 'e.g. Open Mic Night — Spring Edition', oninput: e => draft.title = e.target.value });
    const date = h('input', { type: 'date', value: draft.date, oninput: e => draft.date = e.target.value });
    const status = h('select', { onchange: e => draft.status = e.target.value },
      [['upcoming', 'Upcoming (Spotlight)'], ['completed', 'Completed'], ['recap', 'Recap']].map(([v, t]) =>
        h('option', { value: v, selected: v === draft.status }, t)));
    const body = h('textarea', { maxlength: 4000, placeholder: 'Details, venue, time…', oninput: e => draft.body = e.target.value });
    const heading = h('h2', { class: 'display' }, 'New Early Bird announcement');
    const submit = h('button', { class: 'btn btn-crimson', type: 'submit' }, 'Post announcement');
    const cancel = btn('Cancel edit', () => render());
    cancel.hidden = true;
    const startEdit = a => {
      editing = a.id; Object.assign(draft, { title: a.title, date: a.date, status: a.status || 'upcoming', body: a.body || '' });
      title.value = a.title; date.value = a.date; status.value = draft.status; body.value = a.body || '';
      heading.textContent = 'Edit announcement'; submit.textContent = 'Save changes'; cancel.hidden = false;
      window.scrollTo({ top: 0, behavior: 'smooth' }); title.focus();
    };
    return h('div', {},
      h('form', { class: 'card', onsubmit: act(async e => {
        e.preventDefault();
        await api(editing ? `/api/admin/announcements/${editing}` : '/api/admin/announcements', editing ? 'PUT' : 'POST', draft);
        toast(editing ? 'Announcement updated' : 'Announcement posted'); await refresh();
      }) },
        h('div', { class: 'bar' }, heading),
        h('div', { class: 'grid2' },
          h('label', { class: 'lbl wide' }, 'Title', title),
          h('label', { class: 'lbl' }, 'Date', date),
          h('label', { class: 'lbl' }, 'Status', status),
          h('label', { class: 'lbl wide' }, 'Details (optional)', body)),
        h('div', { class: 'actions', style: 'margin-top:0.875rem' }, submit, cancel)),
      h('section', { class: 'card' },
        h('div', { class: 'bar' }, h('h2', { class: 'display' }, 'Posted')),
        h('p', { class: 'hint' }, 'Upcoming items are featured in the Hero spotlight and top of News. Completed/Recap items are shown in the past events section.'),
        state.announcements.length ? state.announcements.map(a => h('div', { class: 'item' },
          h('div', {},
            h('strong', {}, a.title),
            h('span', { class: 'chip ' + ((a.status || 'upcoming') === 'upcoming' ? 'on' : 'off') }, (a.status || 'upcoming').toUpperCase()),
            h('small', {}, a.date + (a.body ? ' · ' + a.body.slice(0, 90) : ''))),
          h('div', { class: 'actions' },
            btn('Edit', () => startEdit(a)),
            btn('Delete', confirmAct(`Delete "${a.title}"?`, async () => {
              await api(`/api/admin/announcements/${a.id}`, 'DELETE'); toast('Deleted'); await refresh();
            }), 'btn-danger'))))
          : h('p', { class: 'empty' }, 'Nothing posted yet.')));
  },

  photos() {
    const files = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', multiple: true, required: true });
    const eventName = h('input', { maxlength: 140, placeholder: 'e.g. Sayonara — Farewell Party 2K26' });
    const dateTag = h('input', { maxlength: 40, placeholder: 'e.g. Mar 2026' });
    const up = h('button', { class: 'btn btn-crimson', type: 'submit' }, 'Upload');
    return h('div', {},
      h('form', { class: 'card', onsubmit: act(async e => {
        e.preventDefault(); up.disabled = true;
        try {
          const list = [...files.files];
          for (const [i, file] of list.entries()) {
            up.textContent = `Uploading ${i + 1}/${list.length}…`;
            const dataUrl = await shrink(file);
            if (dataUrl.length > 4e6) throw new Error(`"${file.name}" is too big (limit ≈ 3 MB). Pick a smaller photo or GIF.`);
            await api('/api/admin/photos', 'POST', { dataUrl, event: eventName.value, caption: eventName.value, date: dateTag.value });
          }
          toast(`${list.length} photo${list.length > 1 ? 's' : ''} added`); await refresh();
        } finally { up.disabled = false; up.textContent = 'Upload'; }
      }) },
        h('div', { class: 'bar' }, h('h2', { class: 'display' }, 'Add photos')),
        h('div', { class: 'grid2' },
          h('label', { class: 'lbl wide' }, 'Choose photos', files),
          h('label', { class: 'lbl' }, 'Event name (shown on gallery & lightbox)', eventName),
          h('label', { class: 'lbl' }, 'Date tag (e.g. Mar 2026)', dateTag)),
        h('div', { class: 'actions', style: 'margin-top:0.875rem' }, up)),
      h('section', { class: 'card' },
        h('div', { class: 'bar' }, h('h2', { class: 'display' }, 'Gallery')),
        h('p', { class: 'hint' }, 'The first photo is shown big on the Gallery page. Event names and date tags appear on the cards and in the lightbox.'),
        state.photos.length ? h('div', { class: 'photos' }, state.photos.map((p, i) => {
          const ev = h('input', { value: p.event || p.caption || '', maxlength: 140, 'aria-label': 'Event name', placeholder: 'Event name' });
          const dt = h('input', { value: p.date || '', maxlength: 40, 'aria-label': 'Date tag', placeholder: 'Date tag (e.g. Mar 2026)' });
          const img = h('img', { src: p.src, alt: p.event || p.caption || 'Club photo', loading: 'lazy', style: `object-position:${p.pos || '50% 30%'}` });
          const focus = h('select', { 'aria-label': 'Which part of the photo to keep when it is cropped', onchange: act(async e => {
            await api(`/api/admin/photos/${p.id}`, 'PUT', { pos: e.target.value }); img.style.objectPosition = e.target.value; toast('Framing saved');
          }) }, FOCUS.map(([v, t]) => h('option', { value: v, selected: v === (p.pos || '50% 30%') }, t)));
          return h('figure', {},
            img,
            h('figcaption', {},
              h('label', { class: 'lbl' }, 'Event name', ev),
              h('label', { class: 'lbl' }, 'Date tag', dt),
              h('label', { class: 'lbl' }, 'Keep in frame', focus),
              h('div', { class: 'actions' },
                btn('Save', act(async () => { await api(`/api/admin/photos/${p.id}`, 'PUT', { event: ev.value, caption: ev.value, date: dt.value }); toast('Photo details saved'); await refresh(); })),
                i > 0 && btn('Make first', act(async () => { await api(`/api/admin/photos/${p.id}`, 'PUT', { toFront: true }); toast('Moved to the front'); await refresh(); })),
                btn('Delete', confirmAct('Delete this photo?', async () => { await api(`/api/admin/photos/${p.id}`, 'DELETE'); toast('Photo deleted'); await refresh(); }), 'btn-danger'))));
        }))
          : h('p', { class: 'empty' }, 'No photos yet.')));
  },

  async team() {
    const users = await api('/api/admin/users');
    const editor = u => {
      const d = { name: u?.name || '', username: u?.username || '', password: '', perms: [...(u?.perms || ROLES['Editor'])] };
      const boxes = h('div', { class: 'perms' });
      const role = h('select', { onchange: e => { if (ROLES[e.target.value]) { d.perms = [...ROLES[e.target.value]]; drawBoxes(); } } },
        [...Object.keys(ROLES), 'Custom'].map(r => h('option', { value: r, selected: roleOf(d.perms) === r }, r)));
      const drawBoxes = () => boxes.replaceChildren(...state.perms.map(p => h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: d.perms.includes(p), onchange: e => { d.perms = e.target.checked ? [...d.perms, p] : d.perms.filter(x => x !== p); role.value = roleOf(d.perms); } }), PERM_LABELS[p])));
      drawBoxes();
      return h('form', { class: 'card', onsubmit: act(async e => {
        e.preventDefault();
        await api(u ? `/api/admin/users/${u.id}` : '/api/admin/users', u ? 'PUT' : 'POST', d);
        toast(u ? 'Member updated' : 'Member added — share their username and password with them'); await refresh();
      }) },
        h('div', { class: 'bar' }, h('h2', { class: 'display' }, u ? `Edit ${u.name}` : 'Add a team member'), u && btn('Cancel', () => render())),
        h('div', { class: 'grid2' },
          h('label', { class: 'lbl' }, 'Name', h('input', { required: true, maxlength: 80, value: d.name, oninput: e => d.name = e.target.value })),
          h('label', { class: 'lbl' }, 'Username (for login)', h('input', { required: true, maxlength: 40, value: d.username, autocomplete: 'off', oninput: e => d.username = e.target.value })),
          h('label', { class: 'lbl' }, u ? 'New password (leave empty to keep)' : 'Password (min 8 characters)', h('input', { type: 'password', minlength: 8, required: !u, autocomplete: 'new-password', oninput: e => d.password = e.target.value })),
          h('label', { class: 'lbl' }, 'Role', role),
          h('div', { class: 'lbl wide' }, 'What they can see and change', boxes)),
        h('div', { class: 'actions', style: 'margin-top:0.875rem' }, h('button', { class: 'btn btn-crimson', type: 'submit' }, u ? 'Save member' : 'Add member')));
    };
    const slot = h('div', {}, editor());
    return h('div', {},
      h('section', { class: 'card' },
        h('div', { class: 'bar' }, h('h2', { class: 'display' }, 'Team & roles')),
        h('p', { class: 'hint' }, 'Give other people their own login. Their role decides which tabs they see and what they can change.'),
        users.map(u => h('div', { class: 'item' },
          h('div', {}, h('strong', {}, u.name), h('span', { class: 'chip on' }, roleOf(u.perms)), u.id === state.me.id && h('span', { class: 'chip off' }, 'You'),
            h('small', {}, `@${u.username} · ${u.perms.map(p => PERM_LABELS[p]).join(', ')}`)),
          h('div', { class: 'actions' },
            btn('Edit', () => { slot.replaceChildren(editor(u)); slot.scrollIntoView({ behavior: 'smooth' }); }),
            u.id !== state.me.id && btn('Remove', confirmAct(`Remove ${u.name}? They will be logged out immediately.`, async () => {
              await api(`/api/admin/users/${u.id}`, 'DELETE'); toast('Member removed'); await refresh();
            }), 'btn-danger'))))),
      slot);
  },

  account() {
    const cur = h('input', { type: 'password', required: true, autocomplete: 'current-password' });
    const pw = h('input', { type: 'password', required: true, minlength: 8, autocomplete: 'new-password' });
    const pw2 = h('input', { type: 'password', required: true, minlength: 8, autocomplete: 'new-password' });
    return h('div', {},
      h('section', { class: 'card' },
        h('div', { class: 'bar' }, h('h2', { class: 'display' }, 'My account')),
        h('p', {}, h('b', {}, state.me.name), ` · @${state.me.username} · `, h('span', { class: 'chip on' }, roleOf(state.me.perms))),
        h('p', { class: 'hint' }, 'You can: ' + state.me.perms.map(p => PERM_LABELS[p]).join(', ') + '.')),
      h('form', { class: 'card', onsubmit: act(async e => {
        e.preventDefault();
        if (pw.value !== pw2.value) throw new Error('New passwords do not match');
        const r = await api('/api/admin/me/password', 'POST', { current: cur.value, password: pw.value });
        token = r.token; store.set(token); // old tokens stop working after a password change
        toast('Password changed'); await start();
      }) },
        h('div', { class: 'bar' }, h('h2', { class: 'display' }, 'Change password')),
        h('div', { class: 'grid2' },
          h('label', { class: 'lbl wide' }, 'Current password', cur),
          h('label', { class: 'lbl' }, 'New password (min 8)', pw),
          h('label', { class: 'lbl' }, 'Repeat new password', pw2)),
        h('div', { class: 'actions', style: 'margin-top:0.875rem' }, h('button', { class: 'btn btn-crimson', type: 'submit' }, 'Change password'))));
  },
};

// Resize big phone photos to max 1800px WebP before upload (keeps the site fast).
async function shrink(file) {
  if (file.type === 'image/gif') return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
  const img = await createImageBitmap(file);
  const k = Math.min(1, 1800 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/webp', .85);
}

token ? start() : showLogin();
})();
