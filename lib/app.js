'use strict';

const crypto = require('node:crypto');
const { getStore } = require('./store');
const {
  HttpError, uid, now, today, str, safeEq, drop, json, readJson, checkLoginLimit,
} = require('./http');
const {
  DEFAULT_PASSWORD, PERMS, hashPassword, checkPassword, signToken, userFromToken, need, safeUser, cleanUser,
} = require('./auth');
const {
  publicForm, cleanForm, cleanSubmission, toCsv, pushToSheet,
} = require('./forms');
const { EVENT_STATUSES, seed, normalize, upgradeDefaultForm } = require('./seed');

const POS_RE = /^\d{1,3}% \d{1,3}%$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

async function route(req, res) {
  const url = new URL(req.url, 'http://local');
  const p = url.pathname;
  const m = req.method;

  const store = getStore();
  const db = await store.getDb(seed);
  if (normalize(db)) await store.saveDb(db);
  const ctx = { db, store };
  if (!db.formsV2) await upgradeDefaultForm(ctx);

  let match;

  // --- Public site data ---
  if (p === '/api/site' && m === 'GET') {
    return json(res, 200, {
      announcements: db.announcements,
      photos: db.photos,
      forms: db.forms
        .filter(f => f.active)
        .map(f => ({ ...publicForm(f), fields: undefined, questions: f.fields.length })),
    });
  }

  // --- Public forms ---
  if ((match = p.match(/^\/api\/forms\/([a-f0-9]{12})$/)) && m === 'GET') {
    const form = db.forms.find(f => f.id === match[1] && f.active);
    if (!form) throw new HttpError(404, 'This form is closed or does not exist');
    return json(res, 200, publicForm(form));
  }

  if ((match = p.match(/^\/api\/forms\/([a-f0-9]{12})\/submit$/)) && m === 'POST') {
    const form = db.forms.find(f => f.id === match[1] && f.active);
    if (!form) throw new HttpError(404, 'This form is closed');
    const row = { id: uid(), at: now(), data: cleanSubmission(form, await readJson(req, 2e5)) };
    await store.addResponse(form.id, row);
    await pushToSheet(ctx, form, [row]);
    return json(res, 200, { ok: true });
  }

  // --- Uploaded photo serving (Postgres-backed deployments) ---
  if ((match = p.match(/^\/photo\/([a-f0-9]{12})$/)) && m === 'GET') {
    const photo = await store.getPhoto(match[1]);
    if (!photo) throw new HttpError(404, 'Not found');
    res.writeHead(200, {
      'Content-Type': photo.mime,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.end(photo.buf);
  }

  // --- Live CSV export (Excel From Web / Google Sheets IMPORTDATA) ---
  if ((match = p.match(/^\/export\/([a-f0-9]{12})\.csv$/)) && m === 'GET') {
    const form = db.forms.find(f => f.id === match[1]);
    if (!form || !safeEq(url.searchParams.get('key') || '', form.exportKey)) {
      throw new HttpError(404, 'Not found');
    }
    const name = form.title.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'responses';
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}.csv"`,
      'Cache-Control': 'no-store',
    });
    return res.end(toCsv(form, await store.listResponses(form.id)));
  }

  // --- Admin authentication ---
  if (p === '/api/admin/login' && m === 'POST') {
    const limiter = checkLoginLimit(req);
    const { username, password } = await readJson(req);
    const user = db.users.find(u => u.username === str(username, 60).toLowerCase());
    if (!user || !checkPassword(user, password || '')) {
      limiter.fail();
      await new Promise(r => setTimeout(r, 800));
      throw new HttpError(401, 'Wrong username or password');
    }
    limiter.ok();
    return json(res, 200, { token: signToken(db, user) });
  }

  if (p.startsWith('/api/admin/')) {
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    const user = userFromToken(db, token);
    if (!user) throw new HttpError(401, 'Please log in again');
    return handleAdmin(req, res, p, m, user, ctx);
  }

  throw new HttpError(404, 'Not found');
}

async function handleAdmin(req, res, p, m, user, ctx) {
  const { db, store } = ctx;
  const ok = () => json(res, 200, { ok: true });
  const save = () => store.saveDb(db);
  let match;

  if (p === '/api/admin/logout' && m === 'POST') return ok();

  if (p === '/api/admin/state' && m === 'GET') {
    const canData = user.perms.includes('responses');
    const canConn = user.perms.includes('connections');
    return json(res, 200, {
      me: { ...safeUser(user), defaultPassword: checkPassword(user, DEFAULT_PASSWORD) },
      perms: PERMS,
      announcements: db.announcements,
      photos: db.photos,
      forms: db.forms.map(f => ({
        ...publicForm(f),
        exportKey: canData || canConn ? f.exportKey : undefined,
        sheetWebhook: canConn ? f.sheetWebhook : undefined,
        sheetStatus: canConn ? f.sheetStatus : undefined,
      })),
      counts: await store.counts(),
    });
  }

  if (p === '/api/admin/me/password' && m === 'POST') {
    const body = await readJson(req);
    if (!checkPassword(user, body.current || '')) throw new HttpError(400, 'Current password is wrong');
    if (String(body.password || '').length < 8) {
      throw new HttpError(400, 'New password must be at least 8 characters');
    }
    Object.assign(user, hashPassword(String(body.password)));
    await save();
    return json(res, 200, { ok: true, token: signToken(db, user) });
  }

  // --- Announcements ---
  if (p === '/api/admin/announcements' && m === 'POST') {
    need(user, 'news');
    const body = await readJson(req);
    const title = str(body.title, 200);
    if (!title) throw new HttpError(400, 'Announcement needs a title');
    const status = EVENT_STATUSES.includes(body.status) ? body.status : 'upcoming';
    db.announcements.unshift({
      id: uid(),
      title,
      status,
      body: str(body.body, 4000),
      date: DATE_RE.test(body.date) ? body.date : today(),
    });
    await save();
    return ok();
  }

  if ((match = p.match(/^\/api\/admin\/announcements\/([a-f0-9]{12})$/))) {
    need(user, 'news');
    const item = db.announcements.find(x => x.id === match[1]);
    if (!item) throw new HttpError(404, 'Not found');
    if (m === 'PUT') {
      const body = await readJson(req);
      item.title = str(body.title, 200) || item.title;
      item.body = str(body.body, 4000);
      if (EVENT_STATUSES.includes(body.status)) item.status = body.status;
      if (DATE_RE.test(body.date)) item.date = body.date;
      await save();
      return ok();
    }
    if (m === 'DELETE') {
      drop(db.announcements, item.id);
      await save();
      return ok();
    }
  }

  // --- Photos ---
  if (p === '/api/admin/photos' && m === 'POST') {
    need(user, 'photos');
    const body = await readJson(req, 4.2e6);
    const img = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(body.dataUrl || '');
    if (!img) throw new HttpError(400, 'Only PNG, JPG, WEBP or GIF images');
    const id = uid();
    const mime = `image/${img[1]}`;
    const src = await store.putPhoto(id, mime, Buffer.from(img[2], 'base64'));
    const ev = str(body.event || body.caption, 140);
    db.photos.unshift({
      id,
      src,
      event: ev,
      caption: str(body.caption || ev, 200),
      date: str(body.date, 40),
      pos: POS_RE.test(body.pos) ? body.pos : '50% 30%',
    });
    await save();
    return ok();
  }

  if ((match = p.match(/^\/api\/admin\/photos\/([a-f0-9]{12})$/))) {
    need(user, 'photos');
    const index = db.photos.findIndex(x => x.id === match[1]);
    if (index < 0) throw new HttpError(404, 'Not found');
    if (m === 'PUT') {
      const body = await readJson(req);
      if ('event' in body) db.photos[index].event = str(body.event, 140);
      if ('caption' in body) db.photos[index].caption = str(body.caption, 200);
      if ('date' in body) db.photos[index].date = str(body.date, 40);
      if (POS_RE.test(body.pos)) db.photos[index].pos = body.pos;
      if (body.toFront) db.photos.unshift(...db.photos.splice(index, 1));
      await save();
      return ok();
    }
    if (m === 'DELETE') {
      const [photo] = db.photos.splice(index, 1);
      await save();
      await store.delPhoto(photo);
      return ok();
    }
  }

  // --- Forms & Responses ---
  if (p === '/api/admin/forms' && m === 'POST') {
    need(user, 'forms');
    const form = cleanForm(await readJson(req));
    db.forms.unshift(form);
    await save();
    return json(res, 200, { id: form.id });
  }

  if ((match = p.match(/^\/api\/admin\/forms\/([a-f0-9]{12})$/))) {
    need(user, 'forms');
    const index = db.forms.findIndex(f => f.id === match[1]);
    if (index < 0) throw new HttpError(404, 'Form not found');
    if (m === 'PUT') {
      db.forms[index] = cleanForm(await readJson(req), db.forms[index]);
      await save();
      return ok();
    }
    if (m === 'DELETE') {
      db.forms.splice(index, 1);
      await save();
      await store.delFormResponses(match[1]);
      return ok();
    }
  }

  if ((match = p.match(/^\/api\/admin\/forms\/([a-f0-9]{12})\/responses$/)) && m === 'GET') {
    need(user, 'responses');
    const form = db.forms.find(f => f.id === match[1]);
    if (!form) throw new HttpError(404, 'Form not found');
    return json(res, 200, {
      form: { ...publicForm(form), exportKey: form.exportKey },
      responses: await store.listResponses(form.id),
    });
  }

  if ((match = p.match(/^\/api\/admin\/forms\/([a-f0-9]{12})\/responses\/([a-f0-9]{12})$/)) && m === 'DELETE') {
    need(user, 'responses');
    if (!(await store.delResponse(match[1], match[2]))) throw new HttpError(404, 'Not found');
    return ok();
  }

  // --- Connections (Excel live link + Google Sheets push) ---
  if ((match = p.match(/^\/api\/admin\/forms\/([a-f0-9]{12})\/(sheet|sheet-test|sheet-sync|rotate-key)$/)) && (m === 'PUT' || m === 'POST')) {
    need(user, 'connections');
    const form = db.forms.find(f => f.id === match[1]);
    if (!form) throw new HttpError(404, 'Form not found');
    const action = match[2];

    if (action === 'sheet') {
      const link = str((await readJson(req)).url, 500);
      if (link && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(link)) {
        throw new HttpError(400, 'Paste the Web App URL from Apps Script (starts with https://script.google.com/macros/s/ and ends with /exec)');
      }
      form.sheetWebhook = link;
      form.sheetStatus = null;
      await save();
      return json(res, 200, link ? await pushToSheet(ctx, form, []) : { ok: true, msg: 'Disconnected' });
    }
    if (action === 'sheet-test') {
      return json(res, 200, (await pushToSheet(ctx, form, [])) || { ok: false, msg: 'Not connected' });
    }
    if (action === 'sheet-sync') {
      return json(res, 200, (await pushToSheet(ctx, form, await store.listResponses(form.id))) || { ok: false, msg: 'Not connected' });
    }
    if (action === 'rotate-key') {
      form.exportKey = crypto.randomBytes(16).toString('hex');
      await save();
      return ok();
    }
  }

  // --- Team & Roles ---
  const owners = () => db.users.filter(u => u.perms.includes('users'));

  if (p === '/api/admin/users' && m === 'GET') {
    need(user, 'users');
    return json(res, 200, db.users.map(safeUser));
  }

  if (p === '/api/admin/users' && m === 'POST') {
    need(user, 'users');
    db.users.push(cleanUser(db, await readJson(req)));
    await save();
    return ok();
  }

  if ((match = p.match(/^\/api\/admin\/users\/([a-f0-9]{12})$/))) {
    need(user, 'users');
    const index = db.users.findIndex(u => u.id === match[1]);
    if (index < 0) throw new HttpError(404, 'User not found');
    const target = db.users[index];
    const lastOwner = target.perms.includes('users') && owners().length === 1;

    if (m === 'PUT') {
      const updated = cleanUser(db, await readJson(req), target);
      if (lastOwner && !updated.perms.includes('users')) {
        throw new HttpError(400, 'Keep at least one person who can manage the team');
      }
      db.users[index] = updated;
      await save();
      return ok();
    }
    if (m === 'DELETE') {
      if (target.id === user.id) throw new HttpError(400, 'You cannot delete your own account');
      if (lastOwner) throw new HttpError(400, 'Keep at least one person who can manage the team');
      db.users.splice(index, 1);
      await save();
      return ok();
    }
  }

  throw new HttpError(404, 'Not found');
}

async function handle(req, res) {
  try {
    await route(req, res);
  } catch (err) {
    if (err instanceof HttpError || err.status) {
      return json(res, err.status, { error: err.message });
    }
    console.error('[Cultural Section API]', err);
    json(res, 500, { error: 'Server error' });
  }
}

module.exports = { handle };
