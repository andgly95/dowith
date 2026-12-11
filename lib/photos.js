// Photos of the things you did: the plate you cooked, the two of you at the
// rink. Taken by the people on the list, and kept here.
//
// These are NOT lib/img.js's photos, and they are kept apart from them on
// purpose. A recipe site's picture is public already, so `/api/img/:name` asks
// only that you are signed in. A photo somebody took is theirs:
//
//   · it lives in `data/photos/`, a directory `/api/img` cannot reach;
//   · it is served by ONE route, `GET /api/item/:id/photo/:name`, which goes
//     through the same `myItem()` as everything else — so a photo is seen by
//     exactly the people who can see the thing it is a photo of, and is a 404
//     to everybody else. Knowing its name is not a way in;
//   · the name is random (16 bytes), never the content's hash: it says nothing
//     about the picture, and two items given the same photo each own a file, so
//     deleting one cannot blank the other;
//   · the type is SNIFFED from the bytes — JPEG, PNG, WebP — as in lib/img.js;
//   · a photo belongs to the record, so it waits until the thing is done (the
//     route says 409), like "what was it like?" on a place.
//
// Who may take one down: whoever added it, or whoever may edit the item (its
// author, or an admin). Putting one up is anyone who can see the item — doing
// the thing together is the point, and so is the picture of it.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const img = require('./img');

const MAX_BYTES = 6 * 1024 * 1024;   // the phone shrinks it to a few hundred KB first; this is the ceiling
const MAX_PER_ITEM = 12;
const NAME = /^[a-f0-9]{32}\.(jpg|png|webp)$/;
const DIR = () => path.join(path.dirname(process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'store.json')), 'photos');

const valid = (name) => NAME.test(String(name || ''));
const pathOf = (name) => (valid(name) ? path.join(DIR(), name) : null);

// Keep it; returns its name, or null when it is not an image we take.
function save(buf) {
  if (!Buffer.isBuffer(buf) || !buf.length || buf.length > MAX_BYTES) return null;
  const ext = img.sniff(buf);
  if (!ext) return null;
  const name = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
  const dir = DIR();
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, buf, { mode: 0o600 });
  fs.renameSync(tmp, file);
  return name;
}

function remove(name) {
  const f = pathOf(name);
  if (!f) return;
  try { fs.unlinkSync(f); } catch (_) { /* gone already */ }
}

/* ── the rules, pure ───────────────────────────────────────────────────── */

const of = (item) => (item && Array.isArray(item.photos) ? item.photos.filter(p => p && valid(p.name)) : []);
const find = (item, name) => of(item).find(p => p.name === name) || null;
const full = (item) => of(item).length >= MAX_PER_ITEM;

// Whoever added it, or whoever may edit the thing it is on. `canEdit` is the
// caller's answer from SP.canEdit — which has canSee inside it.
const canRemove = (photo, uid, { canEdit = false } = {}) => !!photo && !!uid && (photo.by === uid || canEdit === true);

// Every photo file some item still points at, for the sweep.
function referenced(items) {
  const out = new Set();
  for (const it of items || []) for (const p of of(it)) out.add(p.name);
  return out;
}

// Everything no item points at, older than a day, goes — an upload whose item
// was deleted a moment later, or a crash between the file and the store.
function sweep(used, { now = Date.now(), minAgeMs = 24 * 60 * 60 * 1000 } = {}) {
  let gone = 0;
  let names = [];
  try { names = fs.readdirSync(DIR()); } catch (_) { return 0; }
  for (const n of names) {
    if (!valid(n) || used.has(n)) continue;
    const f = path.join(DIR(), n);
    try {
      if (now - fs.statSync(f).mtimeMs < minAgeMs) continue;
      fs.unlinkSync(f);
      gone++;
    } catch (_) { /* gone already */ }
  }
  return gone;
}

module.exports = { MAX_BYTES, MAX_PER_ITEM, NAME, DIR, valid, pathOf, save, remove, of, find, full, canRemove, referenced, sweep };
