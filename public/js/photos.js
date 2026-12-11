// Photos of the things you did. One picker, one strip, one viewer, used by
// every page that has a record: the item sheet, a recipe's page, a place's
// page, Made it, the rows under Done together and the recipe book.
//
// The picture is shrunk HERE before it goes anywhere — a phone's photo is
// 4 MB and 4000 px wide, and what is shown is a few hundred pixels. Redrawing
// it onto a canvas also drops everything the camera wrote beside the pixels,
// where it was taken included. The server keeps what it is sent (lib/photos.js).
//
// A photo is fetched THROUGH its item (`/api/item/:id/photo/:name`), so it is
// seen by whoever can see the item and nobody else. Nothing here decides who
// may add or take one down: `canRemove` is the server's answer, on the wire.
import { S } from './state.js';
import { $, esc, toast, shortDate } from './util.js';
import { applyWire } from './api.js';
import { icon } from './icons.js';
import { haptic } from './motion.js';

const EDGE = 1600;        // the long side, after shrinking
const QUALITY = 0.85;

export const photosOf = (it) => (it && Array.isArray(it.photos) ? it.photos : []);
// Newest first, the way they are shown; stored oldest first.
const shown = (it) => photosOf(it).slice().reverse();
export const coverOf = (it) => shown(it)[0] || null;
export const photoSrc = (it, p) => `/api/item/${encodeURIComponent(it.id)}/photo/${encodeURIComponent(p.name)}`;
const max = () => (S.wire && S.wire.photos && S.wire.photos.max) || 12;
const itemOf = (id) => (S.items || []).find(x => x.id === id);

/* ── shrinking and sending ──────────────────────────────────────────────── */

async function decode(file) {
  // The orientation the camera recorded is applied here, or a portrait photo
  // arrives lying on its side.
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (_) { /* older Safari */ }
  return new Promise((res, rej) => {
    const im = new Image();
    const url = URL.createObjectURL(file);
    im.onload = () => { URL.revokeObjectURL(url); res(im); };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('decode')); };
    im.src = url;
  });
}

export async function shrink(file) {
  let src;
  try { src = await decode(file); } catch (_) {
    // Something this browser cannot draw. Sent as it is when it is a kind the
    // server takes; otherwise there is nothing to send.
    if (/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    throw Object.assign(new Error('unreadable'), { why: 'unreadable' });
  }
  const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
  const k = Math.min(1, EDGE / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  if (src.close) src.close();
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', QUALITY));
  if (!blob) throw Object.assign(new Error('unreadable'), { why: 'unreadable' });
  return blob;
}

async function send(itemId, file) {
  const body = await shrink(file);
  const r = await fetch(`/api/item/${encodeURIComponent(itemId)}/photo`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body });
  if (r.status === 401) { location.reload(); throw new Error('401'); }
  const b = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error((b && b.error) || r.status), { status: r.status, why: b && b.error });
  return b;
}

const SAID = {
  full: 'That’s as many photos as one thing holds',
  unreadable: 'That photo couldn’t be read',
  'only once it is done': 'Photos wait until it’s done',
  'slow down': 'That’s a lot of photos. Try again in a little while',
};
const sayWhy = (e) => toast(SAID[e && e.why] || (e && e.status === 413 ? 'That photo is too big' : 'Could not add that photo'));

// Whoever needs to redraw when an item's photos change: the list, and any
// page open on it. Registered by space.js, so this file imports no screens.
const listeners = [];
export const onPhotos = (fn) => { listeners.push(fn); };
function landed(b) {
  if (b.state) applyWire(b.state);
  const i = (S.items || []).findIndex(x => x.id === b.item.id);
  if (i >= 0) S.items[i] = { ...S.items[i], photos: b.item.photos };
  for (const fn of listeners) { try { fn(b.item); } catch (_) { /* one screen's redraw must not stop the rest */ } }
}

// Send several, one after another, to one item. Returns how many landed.
export async function addPhotos(itemId, files) {
  let n = 0, last = null, err = null;
  for (const f of files) {
    try { last = await send(itemId, f); n++; } catch (e) { err = e; if (e.why === 'full') break; }
  }
  if (last) landed(last);
  if (err) sayWhy(err);
  return n;
}

/* ── choosing ───────────────────────────────────────────────────────────── */

// The one file input, in index.html. Must be called from inside the tap: a
// phone opens its picker only for a gesture.
export function pick({ many = true } = {}) {
  const input = $('photoPick');
  return new Promise((res) => {
    input.value = '';
    input.multiple = many;
    input.onchange = () => res([...input.files]);
    input.oncancel = () => res([]);
    input.click();
  });
}

async function pickAndAdd(itemId, btn) {
  const it = itemOf(itemId);
  const room = max() - photosOf(it).length;
  if (room <= 0) return toast(SAID.full);
  const files = (await pick()).slice(0, room);
  if (!files.length) return;
  if (btn) { btn.disabled = true; btn.classList.add('busy'); const s = btn.querySelector('span'); if (s) s.textContent = 'Adding…'; }
  const n = await addPhotos(itemId, files);
  if (n) haptic('tick');
  // The strip was redrawn by whoever listens; a button that failed comes back.
  if (!n && btn && btn.isConnected) { btn.disabled = false; btn.classList.remove('busy'); const s = btn.querySelector('span'); if (s) s.textContent = 'Add a photo'; }
}

/* ── the strip ──────────────────────────────────────────────────────────── */

// The photos on a thing, newest first, and — once it is done — a way to add
// one. Nothing at all for a thing with no photos that is not done yet.
export function stripHtml(it, { add = !!it.done } = {}) {
  const ps = shown(it);
  if (!ps.length && !add) return '';
  const room = add && ps.length < max();
  const label = (p) => `Photo${p.byName ? ` from ${p.mine ? 'you' : p.byName}` : ''}, ${shortDate(p.at)}`;
  return `<div class="pstrip${ps.length ? '' : ' none'}" data-photos="${esc(it.id)}">
    ${room ? `<button type="button" class="padd" data-photo-add>${icon('camera', 22)}<span>${ps.length ? 'Add' : 'Add a photo'}</span></button>` : ''}
    ${ps.map(p => `<button type="button" class="pthumb" data-photo="${esc(p.name)}" aria-label="${esc(label(p))}"><img src="${esc(photoSrc(it, p))}" alt="" loading="lazy" decoding="async"></button>`).join('')}
  </div>${room && it.visibility === 'public' ? '<small class="phint">Everyone who can see this sees its photos.</small>' : ''}`;
}

export function bindStrip(root) {
  root.querySelectorAll('[data-photos]').forEach((strip) => {
    const id = strip.dataset.photos;
    strip.querySelectorAll('[data-photo]').forEach(b => b.addEventListener('click', () => openPhoto(id, b.dataset.photo)));
    strip.querySelectorAll('[data-photo-add]').forEach(b => b.addEventListener('click', () => pickAndAdd(id, b)));
    // A photo that will not load (taken down a moment ago, on another phone)
    // leaves no hole.
    strip.querySelectorAll('.pthumb img').forEach(img => img.addEventListener('error', () => img.closest('.pthumb').remove(), { once: true }));
  });
}

/* ── the viewer ─────────────────────────────────────────────────────────── */

let view = null;   // { id, name }

export function openPhoto(itemId, name = null) {
  const it = itemOf(itemId);
  const ps = shown(it);
  if (!ps.length) return;
  view = { id: itemId, name: ps.some(p => p.name === name) ? name : ps[0].name };
  paintView();
  $('photoView').hidden = false;
}
function closePhoto() { $('photoView').hidden = true; view = null; }

function paintView() {
  const it = view && itemOf(view.id);
  const ps = shown(it);
  const i = ps.findIndex(p => p.name === view.name);
  if (!it || i < 0) return closePhoto();
  const p = ps[i];
  $('pvImg').src = photoSrc(it, p);
  $('pvCap').textContent = [it.title, [p.byName ? (p.mine ? 'You' : p.byName) : null, shortDate(p.at)].filter(Boolean).join(' · ')].filter(Boolean).join('\n');
  $('pvCount').textContent = ps.length > 1 ? `${i + 1} of ${ps.length}` : '';
  $('pvPrev').hidden = i === 0;
  $('pvNext').hidden = i === ps.length - 1;
  $('pvDelete').hidden = !p.canRemove;
}

function step(d) {
  const ps = shown(view && itemOf(view.id));
  const i = ps.findIndex(p => p.name === view.name) + d;
  if (i < 0 || i >= ps.length) return;
  view.name = ps[i].name;
  paintView();
}

async function takeDown() {
  if (!view || !confirm('Take this photo down?')) return;
  const { id, name } = view;
  try {
    const r = await fetch(`/api/item/${encodeURIComponent(id)}/photo/${encodeURIComponent(name)}`, { method: 'DELETE' });
    const b = await r.json().catch(() => null);
    if (!r.ok) throw new Error((b && b.error) || r.status);
    // On to its neighbour, or shut when that was the last.
    const ps = shown(itemOf(id));
    const i = ps.findIndex(p => p.name === name);
    const next = ps[i + 1] || ps[i - 1] || null;
    landed(b);
    if (next && view) { view.name = next.name; paintView(); } else closePhoto();
  } catch (_) { toast('Could not take that down'); }
}

/* ── the offer ──────────────────────────────────────────────────────────
   Ticking something off is one tap and stays one tap. For a few seconds
   afterwards a pill offers the picture of it: an action, not a caption — the
   tick's own animation still says what happened. */
let offerT = null;
let offerFor = null;
export function offerPhoto(itemId) {
  const el = $('photoOffer');
  offerFor = itemId;
  el.hidden = false;
  clearTimeout(offerT);
  offerT = setTimeout(hideOffer, 7000);
}
export function hideOffer() {
  clearTimeout(offerT);
  $('photoOffer').hidden = true;
  offerFor = null;
}

export function initPhotos() {
  $('pvClose').addEventListener('click', closePhoto);
  $('pvPrev').addEventListener('click', () => step(-1));
  $('pvNext').addEventListener('click', () => step(1));
  $('pvDelete').addEventListener('click', takeDown);
  // A tap on the dark around the picture closes it, as a scrim does.
  $('photoView').addEventListener('click', (e) => { if (e.target === e.currentTarget || e.target.classList.contains('pv-stage')) closePhoto(); });
  document.addEventListener('keydown', (e) => {
    if ($('photoView').hidden) return;
    if (e.key === 'Escape') closePhoto();
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
  });
  // A swipe across the picture turns to the next one.
  let x0 = null;
  $('photoView').addEventListener('touchstart', (e) => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  $('photoView').addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
  }, { passive: true });
  $('photoOffer').addEventListener('click', async () => {
    const id = offerFor;
    hideOffer();
    if (!id) return;
    const files = (await pick()).slice(0, max());
    if (!files.length) return;
    toast('Adding…', 20000);
    const n = await addPhotos(id, files);
    if (n) { haptic('tick'); toast(n === 1 ? 'Photo added' : `${n} photos added`); }
  });
}
