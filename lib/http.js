'use strict';

const crypto = require('node:crypto');

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const uid = () => crypto.randomBytes(6).toString('hex');
const now = () => new Date().toISOString();
const today = () => now().slice(0, 10);
const str = (v, max = 5000) => String(v ?? '').trim().slice(0, max);

const safeEq = (a, b) => crypto.timingSafeEqual(
  crypto.createHash('sha256').update(String(a)).digest(),
  crypto.createHash('sha256').update(String(b)).digest(),
);

function drop(arr, id) {
  const index = arr.findIndex(x => x.id === id);
  if (index < 0) throw new HttpError(404, 'Not found');
  return arr.splice(index, 1)[0];
}

function json(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function readJson(req, limit = 1e5) {
  // Vercel pre-parses JSON bodies into req.body; local Node requires stream reading.
  if (req.body !== undefined) {
    const body = req.body;
    if (JSON.stringify(body ?? '').length > limit) {
      throw new HttpError(413, 'Upload too large');
    }
    try {
      return Promise.resolve(typeof body === 'string' ? JSON.parse(body || '{}') : body || {});
    } catch {
      throw new HttpError(400, 'Bad request');
    }
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size <= limit) chunks.push(chunk);
    });
    req.on('end', () => {
      if (size > limit) return reject(new HttpError(413, 'Upload too large'));
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}'));
      } catch {
        reject(new HttpError(400, 'Bad request'));
      }
    });
    req.on('error', reject);
  });
}

// Bounded in-memory IP login rate limiter (10 failed attempts / 15 min window).
const LOGIN_ATTEMPTS = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

function pruneLoginAttempts(nowMs) {
  if (LOGIN_ATTEMPTS.size < 250) return;
  for (const [key, rec] of LOGIN_ATTEMPTS) {
    if (rec.resetAt <= nowMs) LOGIN_ATTEMPTS.delete(key);
  }
}

function checkLoginLimit(req) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'local')
    .split(',')[0]
    .trim();
  const nowMs = Date.now();
  pruneLoginAttempts(nowMs);

  const rec = LOGIN_ATTEMPTS.get(ip);
  if (rec && rec.resetAt > nowMs && rec.count >= MAX_ATTEMPTS) {
    throw new HttpError(429, 'Too many login attempts. Please try again in 15 minutes.');
  }

  return {
    fail() {
      const cur = LOGIN_ATTEMPTS.get(ip);
      if (!cur || cur.resetAt <= nowMs) {
        LOGIN_ATTEMPTS.set(ip, { count: 1, resetAt: nowMs + WINDOW_MS });
      } else {
        cur.count += 1;
      }
    },
    ok() {
      LOGIN_ATTEMPTS.delete(ip);
    },
  };
}

module.exports = {
  HttpError,
  uid,
  now,
  today,
  str,
  safeEq,
  drop,
  json,
  readJson,
  checkLoginLimit,
};
