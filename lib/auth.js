'use strict';

const crypto = require('node:crypto');
const { HttpError, uid, str, safeEq } = require('./http');

const DEFAULT_PASSWORD = 'cultural123';
const PERMS = ['forms', 'responses', 'connections', 'news', 'photos', 'users'];
const TOKEN_HOURS = 12;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return {
    salt,
    hash: crypto.scryptSync(password, salt, 64).toString('hex'),
  };
}

function checkPassword(user, password) {
  return crypto.timingSafeEqual(
    crypto.scryptSync(String(password), user.salt, 64),
    Buffer.from(user.hash, 'hex'),
  );
}

const mac = (db, body) => crypto.createHmac('sha256', db.secret).update(body).digest('base64url');

// Stateless HMAC token (serverless-friendly). Password changes alter `p`, invalidating older tokens.
function signToken(db, user) {
  const payload = {
    u: user.id,
    e: Date.now() + TOKEN_HOURS * 36e5,
    p: user.hash.slice(0, 8),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${mac(db, body)}`;
}

function userFromToken(db, token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig || !safeEq(sig, mac(db, body))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString());
    const user = db.users.find(u => u.id === parsed.u);
    return user && parsed.e > Date.now() && parsed.p === user.hash.slice(0, 8) ? user : null;
  } catch {
    return null;
  }
}

function need(user, perm) {
  if (!user.perms.includes(perm)) {
    throw new HttpError(403, 'Your role does not allow this');
  }
}

const safeUser = u => ({ id: u.id, name: u.name, username: u.username, perms: u.perms });

function createDefaultOwner() {
  return {
    id: uid(),
    name: 'Owner',
    username: 'admin',
    ...hashPassword(process.env.ADMIN_PASSWORD || DEFAULT_PASSWORD),
    perms: [...PERMS],
  };
}

// Syncs ADMIN_USER / ADMIN_PASSWORD env variables with the main owner account.
function syncEnvOwner(db) {
  const pass = (process.env.ADMIN_PASSWORD || '').trim();
  if (!pass) return false;
  const name = (process.env.ADMIN_USER || 'admin').trim().toLowerCase() || 'admin';
  const sig = crypto.createHash('sha256').update(`${name}\n${pass}`).digest('hex');
  const owner = db.users.find(x => x.envOwner) || db.users.find(x => x.perms.includes('users')) || db.users[0];
  if (owner.envOwner && owner.envSig === sig) return false;
  if (db.users.some(x => x !== owner && x.username === name)) return false;
  Object.assign(owner, {
    username: name,
    envOwner: true,
    envSig: sig,
    perms: [...PERMS],
    ...hashPassword(pass),
  });
  return true;
}

function cleanUser(db, body, old) {
  const name = str(body.name, 80);
  const username = str(body.username, 40).toLowerCase();
  if (!name) throw new HttpError(400, 'Name is required');
  if (!/^[a-z0-9._@+-]{3,40}$/.test(username)) {
    throw new HttpError(400, 'Username: 3–40 letters, numbers, dot, dash, underscore or @');
  }
  if (db.users.some(u => u.username === username && u.id !== old?.id)) {
    throw new HttpError(400, 'That username is taken');
  }
  const perms = PERMS.filter(p => Array.isArray(body.perms) && body.perms.includes(p));
  if (!perms.length) throw new HttpError(400, 'Give at least one permission');

  const user = { ...(old || { id: uid() }), name, username, perms };
  if (body.password || !old) {
    if (String(body.password || '').length < 8) {
      throw new HttpError(400, 'Password must be at least 8 characters');
    }
    Object.assign(user, hashPassword(String(body.password)));
  }
  return user;
}

module.exports = {
  DEFAULT_PASSWORD,
  PERMS,
  hashPassword,
  checkPassword,
  signToken,
  userFromToken,
  need,
  safeUser,
  createDefaultOwner,
  syncEnvOwner,
  cleanUser,
};
