'use strict';

const crypto = require('node:crypto');
const { uid, now, today } = require('./http');
const { createDefaultOwner, syncEnvOwner } = require('./auth');

const PHOTO_META = {
  'farewell-2k26.webp': { event: 'Sayonara — Farewell Party 2K26', date: 'Mar 2026', pos: '50% 50%' },
  'music-guitar.webp': { event: 'Acoustic Open Mic Night', date: 'Feb 2026', pos: '50% 30%' },
  'poetry-recital.webp': { event: 'Mehfil — Poetry Recital', date: 'Jan 2026', pos: '40% 28%' },
  'award-1.webp': { event: 'Cultural Recognition Night', date: 'Dec 2025', pos: '50% 24%' },
  'drama-rehearsal.webp': { event: 'Stage & Script — Drama Rehearsal', date: 'Nov 2025', pos: '40% 35%' },
  'award-2.webp': { event: 'Immersion Week Honours', date: 'Oct 2025', pos: '50% 30%' },
};

const EVENT_STATUSES = ['upcoming', 'completed', 'recap'];
const FORM_TITLE = 'Join The Cultural Section';

const SHORT_INTRO =
  'Join IIT Patna’s Hybrid Cultural Club to showcase your creativity, organise online and campus events, and connect with peers across batches. Read our full 2024 story on the About page — then answer a few quick questions below to get started.';

const DEFAULT_BENEFITS = [
  ['Perform & Showcase', 'Take the stage across Music, Dance, Drama, Art, Poetry, and Comedy.'],
  ['Organise & Lead', 'Plan year-round online sessions and IIT Patna immersion week showcases.'],
  ['Nationwide Community', 'Build lasting friendships across IIT Patna Hybrid & BS CSDA batches.'],
];

function defaultForm() {
  const q = (label, type, required, options = [], help = '') => ({
    id: uid(), label, type, required, options, help,
  });

  return {
    id: uid(),
    exportKey: crypto.randomBytes(16).toString('hex'),
    createdAt: now(),
    active: true,
    title: FORM_TITLE,
    description: SHORT_INTRO,
    benefits: DEFAULT_BENEFITS,
    note: 'Be authentic and share your real thoughts and creative interests — no rehearsed scripts needed. Feel free to write in English or Hinglish, whichever you are most comfortable with.',
    thanks: 'Thank you for applying to The Cultural Section (IIT Patna)! Your response has been received, and our team will reach out about your interview soon. All the best!',
    sheetWebhook: '',
    sheetStatus: null,
    fields: [
      q('Full Name', 'text', true),
      q('University Roll Number', 'text', true),
      q('Contact Number', 'tel', true),
      q('Course / Programme', 'text', true, [], 'For example: BS CSDA, BBA, MBA, M.Tech'),
      q('Current Semester', 'radio', true, ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th']),
      q('College Email ID', 'email', true),
      q('Tell us a little about yourself. What are your hobbies, interests, and things you enjoy doing in your free time?', 'textarea', true),
      q('What interests you about joining The Cultural Section, and why would you like to be a part of our club?', 'textarea', true),
      q('Are you associated with any other club, society, or student organisation on campus or in college? If yes, please mention its name and your role.', 'textarea', true, [], 'If not, just write “No”.'),
      q('Which cultural activities interest you the most? (Music, Dance, Drama, Art, Poetry, Comedy, Photography, Content Creation, Event Management, or anything else.) Tell us a little about your interests or experience.', 'textarea', true),
      q('Suppose we are organising an online or offline cultural event. What creative idea or activity would you suggest to make it interesting and engaging for students?', 'textarea', true),
      q('Being a club member also requires teamwork, responsibility, and time management. How would you manage your academics alongside club activities, events, and assigned responsibilities?', 'textarea', true),
    ],
  };
}

function seed() {
  const photo = file => {
    const meta = PHOTO_META[file];
    return {
      id: uid(),
      src: `img/${file}`,
      event: meta.event,
      caption: meta.event,
      date: meta.date,
      pos: meta.pos,
    };
  };

  return {
    secret: crypto.randomBytes(32).toString('hex'),
    formsV2: true,
    formsV3: true,
    earlyBirdV1: true,
    users: [createDefaultOwner()],
    forms: [defaultForm()],
    announcements: [
      {
        id: uid(),
        title: 'Club Recruitment & Online Open Mic — New Chapter',
        date: '2026-12-20',
        status: 'upcoming',
        body: 'Applications are open across Music, Dance, Drama, Art, Poetry, and Comedy. Fill out the recruitment form to join our next online showcase and core team.',
      },
      {
        id: uid(),
        title: 'Sayonara — Farewell Party 2K26',
        date: '2026-03-22',
        status: 'completed',
        body: 'A memorable evening of music, dance, drama, poetry, comedy, and farewell honours celebrating our batch during IIT Patna campus immersion.',
      },
    ],
    photos: Object.keys(PHOTO_META).map(photo),
  };
}

// Idempotently migrates older persisted databases to the current schema.
function normalize(db) {
  let changed = false;

  if (!db.secret) { db.secret = crypto.randomBytes(32).toString('hex'); changed = true; }
  if (!db.users?.length) { db.users = [createDefaultOwner()]; changed = true; }
  if (syncEnvOwner(db)) changed = true;

  if (!db.earlyBirdV1) {
    db.earlyBirdV1 = true;
    changed = true;
    db.announcements = (db.announcements || []).filter(a => a.title !== 'Sayonara — Farewell Party 2K26');
  }

  if (!db.formsV3) {
    db.formsV3 = true;
    changed = true;
    for (const f of db.forms || []) {
      if (String(f.description || '').startsWith('It started in 2024 with a simple realisation.')) {
        f.description = SHORT_INTRO;
        f.benefits = DEFAULT_BENEFITS;
      }
    }
  }

  for (const a of db.announcements || []) {
    if (!EVENT_STATUSES.includes(a.status)) {
      const isPast = /sayonara|farewell/i.test(a.title || '') || (a.date && a.date < today());
      a.status = isPast ? 'completed' : 'upcoming';
      changed = true;
    }
  }

  for (const p of db.photos || []) {
    const file = String(p.src || '').split('/').pop();
    const meta = PHOTO_META[file];
    if (!p.pos) { p.pos = meta?.pos || '50% 30%'; changed = true; }
    if (!p.event) { p.event = meta?.event || p.caption || ''; changed = true; }
    if (!p.date && meta) { p.date = meta.date; changed = true; }
  }

  return changed;
}

async function upgradeDefaultForm({ db, store }) {
  const fresh = defaultForm();
  const old = db.forms.find(f => f.title.trim().toLowerCase() === 'join the cultural section');
  db.formsV2 = true;
  if (old) {
    const responseCount = (await store.counts())[old.id] || 0;
    if (!responseCount) {
      Object.assign(fresh, {
        id: old.id,
        exportKey: old.exportKey,
        createdAt: old.createdAt,
        sheetWebhook: old.sheetWebhook || '',
        sheetStatus: old.sheetStatus || null,
        active: old.active,
      });
      db.forms[db.forms.indexOf(old)] = fresh;
    } else {
      old.active = false;
      old.title += ' (old)';
      db.forms.unshift(fresh);
    }
  }
  await store.saveDb(db);
}

module.exports = {
  EVENT_STATUSES,
  seed,
  normalize,
  upgradeDefaultForm,
};
