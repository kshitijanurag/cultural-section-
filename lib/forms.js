'use strict';

const crypto = require('node:crypto');
const { HttpError, uid, now, str } = require('./http');

const FIELD_TYPES = ['text', 'email', 'tel', 'number', 'date', 'textarea', 'select', 'radio', 'checkbox'];
const CHOICE_TYPES = ['select', 'radio', 'checkbox'];

const publicForm = ({ exportKey, sheetWebhook, sheetStatus, ...rest }) => rest;

function cleanForm(body, old = {}) {
  const title = str(body.title, 200);
  if (!title) throw new HttpError(400, 'Form needs a title');

  const fields = (Array.isArray(body.fields) ? body.fields : []).slice(0, 60).map(f => {
    const type = FIELD_TYPES.includes(f.type) ? f.type : 'text';
    const label = str(f.label, 300);
    if (!label) throw new HttpError(400, 'Every question needs a label');

    const raw = Array.isArray(f.options) ? f.options : String(f.options || '').split(',');
    const options = CHOICE_TYPES.includes(type)
      ? [...new Set(raw.map(o => str(o, 200)).filter(Boolean))]
      : [];
    if ((type === 'select' || type === 'radio') && !options.length) {
      throw new HttpError(400, `"${label}" needs options`);
    }

    return {
      id: /^[a-f0-9]{12}$/.test(f.id) ? f.id : uid(),
      label,
      type,
      required: !!f.required,
      options,
      help: str(f.help, 300),
    };
  });

  if (!fields.length) throw new HttpError(400, 'Add at least one question');

  return {
    id: old.id || uid(),
    exportKey: old.exportKey || crypto.randomBytes(16).toString('hex'),
    createdAt: old.createdAt || now(),
    sheetWebhook: old.sheetWebhook || '',
    sheetStatus: old.sheetStatus || null,
    title,
    description: str(body.description, 8000),
    benefits: Array.isArray(body.benefits) ? body.benefits : (old.benefits || undefined),
    note: str(body.note, 3000),
    thanks: str(body.thanks, 500),
    active: body.active !== false,
    fields,
  };
}

function cleanSubmission(form, data = {}) {
  const out = {};
  for (const field of form.fields) {
    let val = data[field.id];
    if (field.type === 'checkbox') {
      val = field.options.length
        ? (Array.isArray(val) ? val.map(String).filter(o => field.options.includes(o)).join(', ') : '')
        : (val === true ? 'Yes' : '');
    } else {
      val = str(val);
    }

    if (field.required && !val) throw new HttpError(400, `"${field.label}" is required`);
    if (val && field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
      throw new HttpError(400, `"${field.label}" must be a valid email`);
    }
    if (val && field.type === 'number' && !Number.isFinite(Number(val))) {
      throw new HttpError(400, `"${field.label}" must be a number`);
    }
    if (val && (field.type === 'select' || field.type === 'radio') && !field.options.includes(val)) {
      throw new HttpError(400, `Pick a valid option for "${field.label}"`);
    }
    out[field.id] = val;
  }
  return out;
}

// Guard against spreadsheet formula injection while preserving phone numbers like +91 98765.
function sheetCell(value) {
  const s = String(value ?? '');
  return /^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d\s().-]+$/.test(s) ? "'" + s : s;
}

const headersOf = form => ['Submitted at', ...form.fields.map(f => f.label)];
const rowOf = (form, r) => [
  r.at.replace('T', ' ').slice(0, 19),
  ...form.fields.map(f => r.data[f.id] ?? ''),
].map(sheetCell);

const toCsv = (form, responses) =>
  '\uFEFF' + [headersOf(form), ...responses.map(r => rowOf(form, r))]
    .map(row => row.map(cell => '"' + String(cell).replace(/"/g, '""') + '"').join(','))
    .join('\r\n');

async function pushToSheet(ctx, form, rows) {
  if (!form.sheetWebhook) return null;
  let status;
  try {
    const res = await fetch(form.sheetWebhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        form: form.title,
        headers: headersOf(form),
        rows: rows.map(r => rowOf(form, r)),
      }),
      signal: AbortSignal.timeout(8000),
    });
    const text = (await res.text()).trim();
    if (!res.ok || text !== 'ok') {
      throw new Error('Script did not reply "ok" — check it is deployed with access "Anyone"');
    }
    status = {
      ok: true,
      at: now(),
      msg: rows.length ? `Sent ${rows.length} row(s)` : 'Connected — header row sent',
    };
  } catch (err) {
    status = {
      ok: false,
      at: now(),
      msg: err.name === 'TimeoutError' ? 'Google did not answer in time' : err.message,
    };
  }
  form.sheetStatus = status;
  await ctx.store.saveDb(ctx.db);
  return status;
}

module.exports = {
  publicForm,
  cleanForm,
  cleanSubmission,
  toCsv,
  pushToSheet,
};
