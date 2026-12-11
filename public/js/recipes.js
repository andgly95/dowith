// The Recipes tab: a shelf of cards, like Films, with your pantry and your list
// to buy at the top — and the sheet that reads a recipe from its link.
//
// Reading follows CLAUDE.md's choosing, not guessing: the read is SHOWN to the
// person who asked for it — what came with it, what you are short — and nothing
// is saved until they press Save. The title stays exactly as typed.
//
// The same sheet is how a recipe with no link gets one: FIND looks on the web
// and offers the pages it could read, to choose from; WRITE has one written.
// Either way it ends on the same "here is what you would be saving" and the
// same Save (lib/cookbook.js on the server).
import { S } from './state.js';
import { $, esc, toast, openSheet, closeSheet, leadEmoji } from './util.js';
import { haptic } from './motion.js';
import { post, patch, applyWire } from './api.js';
import { icon, iconFor } from './icons.js';
import { refresh, changed, kindList, kindOrDefault } from './space.js';
import { getKitchen, openKitchen, pantryCount, buyCount } from './kitchen.js';
import { imgSrc, minutesLabel, openRecipe, repaintRecipe, currentRecipe } from './recipe.js';
import { coverOf, photoSrc, photosOf } from './photos.js';

const me = () => S.wire && S.wire.me && S.wire.me.id;
export const cookKindId = () => (kindList().find(k => k.cook) || {}).id || 'recipe';
const URL_RE = /\bhttps?:\/\/[^\s<>"']+/i;
export const urlIn = (text) => ((String(text || '').match(URL_RE) || [])[0] || null);

// The leading emoji RUN, up to two (💍🐣): a 4:3 tile has the room. Rows keep
// leadEmoji, which takes one.
export function leadRun(title) {
  const a = leadEmoji(title);
  if (!a.emoji) return '';
  const b = leadEmoji(a.rest);
  return b.emoji && b.rest !== a.rest ? a.emoji + b.emoji : a.emoji;
}
const restAfterRun = (title) => {
  const a = leadEmoji(title);
  const b = a.emoji ? leadEmoji(a.rest) : a;
  return (b.emoji ? b.rest : a.rest) || title;
};

/* ── the shelf ──────────────────────────────────────────────────────────── */

// `made` is what has been cooked (the done recipes): once there is one, the
// recipe book has a row of its own under the tiles — the same place the Done
// together toggle goes, said by name where somebody looking for it will look.
export function tilesHtml(made = []) {
  const k = S.kitchens && S.kitchens[me()];
  const n = (x) => (k ? `${x} ${x === 1 ? 'thing' : 'things'}` : '…');
  const covers = made.map(it => ({ it, p: coverOf(it) })).filter(x => x.p).slice(0, 3);
  const shots = made.reduce((a, it) => a + photosOf(it).length, 0);
  return `<div class="ktiles">
    <button type="button" class="ktile" data-kitchen="pantry"><i class="sage">${icon('basket', 22)}</i>
      <span><b>Pantry</b><small data-kcount="pantry">${n(pantryCount(k))}</small></span></button>
    <button type="button" class="ktile" data-kitchen="buy"><i class="coral">${icon('list', 22)}</i>
      <span><b>To buy</b><small data-kcount="buy">${n(buyCount(k))}</small></span></button>
  </div>${made.length ? `<button type="button" class="kbook" data-book>
    <i class="sage">${icon('book', 22)}</i>
    <span class="kb-t"><b>Recipe book</b><small>${made.length} made${shots ? ` · ${shots} photo${shots === 1 ? '' : 's'}` : ''}</small></span>
    ${covers.length ? `<span class="kb-shots" aria-hidden="true">${covers.map(x => `<img src="${esc(photoSrc(x.it, x.p))}" alt="" loading="lazy">`).join('')}</span>` : ''}
    <span class="kb-go" aria-hidden="true">${icon('chev', 18)}</span>
  </button>` : ''}`;
}

/* ── the recipe book ────────────────────────────────────────────────────── */

const AGAIN = { soon: 'Can’t wait to make it again', maybe: 'Maybe again someday', once: 'Once was enough' };
const madeDay = (ts) => new Date(ts).toLocaleDateString('en-US',
  { month: 'short', day: 'numeric', ...(new Date(ts).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });

// What you have made, as a book: each recipe under the picture YOU took of it
// (the site's until you have one), with how often, when last, and whether
// again. Most recently made first — the list arrives in that order. The same
// card as the shelf, so it opens, un-ticks and celebrates the same way.
export function bookCardHtml(it) {
  const r = it.mod && it.mod.recipe;
  const own = coverOf(it);
  const src = own ? photoSrc(it, own) : r && r.image ? imgSrc(r.image) : null;
  const run = leadRun(it.title);
  const cooked = Array.isArray(it.cooked) ? it.cooked : [];
  const last = cooked.length ? cooked[cooked.length - 1] : null;
  const when = (last && last.at) || it.doneAt;
  const times = cooked.length > 1 ? `Made ${cooked.length === 2 ? 'twice' : `${cooked.length} times`} · last ${madeDay(when)}` : when ? `Made ${madeDay(when)}` : 'Made';
  const n = photosOf(it).length;
  return `<div class="rcard done book" data-it="${esc(it.id)}">
    <div class="rtile${src ? ' photo' : ''}${own ? ' own' : ''}" data-open>
      ${src ? `<img class="fade" src="${esc(src)}" alt="" loading="lazy">` : `<span class="remoji" aria-hidden="true">${
        run ? esc(run) : iconFor(kindOrDefault(it), 40)}</span>`}
      ${n > 1 ? `<span class="rsite shots">${icon('camera', 13)}${n}</span>` : !own && r && r.image && r.site ? `<span class="rsite">${esc(r.site)}</span>` : ''}
      <button class="tick" data-tick aria-label="Not made after all">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12.4l4.3 4.3L18.6 7.6"/></svg>
      </button>
    </div>
    <div class="rcap" data-open>
      <b>${esc(r ? it.title : restAfterRun(it.title))}</b>
      <small>${esc(times)}</small>
      ${last && AGAIN[last.again] ? `<small class="again ${esc(last.again)}">${esc(AGAIN[last.again])}</small>` : ''}
    </div>
  </div>`;
}

export function bookHtml(made, { together = false } = {}) {
  if (!made.length) {
    return `<div class="record-empty">Nothing made yet.<br>
      Cook something and it lands here, with the photo you take of it.</div>`;
  }
  const shots = made.reduce((a, it) => a + photosOf(it).length, 0);
  return `<div class="book-hd"><h2>${together ? 'Our' : 'Your'} recipe book</h2>
      <p>${made.length} made${shots ? ` · ${shots} photo${shots === 1 ? '' : 's'}` : ''}</p></div>
    <div class="rgrid">${made.map(bookCardHtml).join('')}</div>`;
}

export function cardHtml(it, { sectioned = false } = {}) {
  const r = it.mod && it.mod.recipe;
  const link = it.mod && it.mod.link && it.mod.link.url;
  const ready = it.ready && it.ready[me()];
  const run = leadRun(it.title);
  const via = sectioned && !it.mine && it.ideaBy !== it.author.id ? `via ${it.author.name}` : null;
  const time = r && (r.total || r.cook || r.prep);
  const facts = r ? [time ? minutesLabel(time) : null, r.yield ? `serves ${r.yield.n}` : null].filter(Boolean).join(' · ') : '';
  const have = ready ? ready.filter(Boolean).length : null;
  return `<div class="rcard ${it.done ? 'done' : ''}" data-it="${esc(it.id)}">
    <div class="rtile${r && r.image ? ' photo' : ''}" data-open>
      ${r && r.image ? `<img class="fade" src="${esc(imgSrc(r.image))}" alt="" loading="lazy">` : `<span class="remoji" aria-hidden="true">${
        run ? esc(run) : iconFor(kindOrDefault(it), 40)}</span>`}
      ${r && r.image && r.site ? `<span class="rsite">${esc(r.site)}</span>` : ''}
      <button class="tick" data-tick aria-label="${it.done ? 'Not made after all' : 'Made it'}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12.4l4.3 4.3L18.6 7.6"/></svg>
      </button>
    </div>
    <div class="rcap" data-open>
      <b>${esc(r ? it.title : restAfterRun(it.title))}</b>
      ${facts ? `<small>${esc(facts)}</small>` : ''}
      ${via ? `<small>${esc(via)}</small>` : ''}
      ${have !== null ? `<span class="rhave${have === ready.length ? ' all' : ''}">${
        have === ready.length ? 'Have everything' : `Have ${have} of ${ready.length}`}</span>` : ''}
    </div>
    ${!r ? `<button type="button" class="addrec" data-addrec="${esc(it.id)}"${link ? ` data-url="${esc(link)}"` : ''}>${icon('link', 17)}${
      link ? 'Read the recipe' : 'Add the recipe'}</button>` : ''}
  </div>`;
}

// `book`: the recipe book has no kitchen tiles, so there is no kitchen to fetch.
export function bindRecipes(list, { book = false } = {}) {
  list.querySelectorAll('[data-kitchen]').forEach(b => b.addEventListener('click', () => openKitchen({ tab: b.dataset.kitchen })));
  list.querySelectorAll('[data-addrec]').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    openRead({ itemId: b.dataset.addrec, url: b.dataset.url || '' });
  }));
  list.querySelectorAll('.rtile img').forEach(img => img.addEventListener('error', () => {
    const tile = img.closest('.rtile');
    tile.classList.remove('photo');
    img.replaceWith(Object.assign(document.createElement('span'), { className: 'remoji', textContent: '🍳' }));
  }, { once: true }));
  list.querySelectorAll('.kb-shots img').forEach(img => img.addEventListener('error', () => img.remove(), { once: true }));
  // Your kitchen, for the tiles and the "Have 8 of 11" — fetched once, then
  // kept fresh by whatever changes it.
  if (!book && !(S.kitchens && S.kitchens[me()])) {
    getKitchen(me()).then((k) => {
      const set = (sel, v) => list.querySelectorAll(sel).forEach((el) => { el.textContent = `${v} ${v === 1 ? 'thing' : 'things'}`; });
      set('[data-kcount="pantry"]', pantryCount(k));
      set('[data-kcount="buy"]', buyCount(k));
    }).catch(() => {});
  }
}

/* ── reading a link ─────────────────────────────────────────────────────── */

let rd = null;   // { itemId, url, title, mode, recipe, ready, why, site, text, q, found, caution, said }

// Whether this server can look for a recipe, or write one: only with a key.
const can = (what) => !!(S.wire && S.wire.recipes && S.wire.recipes[what]);
// What a find or a write could not do, as words.
const NO = {
  find: {
    none: 'Couldn’t find a page that shares its recipe. Try other words, or have one written.',
    declined: 'Couldn’t look for that one.',
    busy: 'Busy just now. Try again in a minute.',
    'slow-down': 'That’s a lot of looking. Try again in a little while.',
    down: 'Couldn’t search just now.',
  },
  write: {
    none: 'That doesn’t look like something to cook. Try other words.',
    declined: 'Couldn’t write that one.',
    busy: 'Busy just now. Try again in a minute.',
    'slow-down': 'That’s a lot of writing. Try again in a little while.',
    down: 'Couldn’t write one just now.',
  },
};

const WHY = {
  'no-recipe': 'This page doesn’t share its recipe',
  refused: 'That link can’t be read from here',
  unreachable: 'Couldn’t reach that page',
  'too-big': 'That page is too big to read',
  'slow-down': 'That’s a lot of reading — try again in a little while',
};
const NUMWORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const nw = (n) => NUMWORD[n] || String(n);
const shortUrl = (u) => String(u || '').replace(/^https?:\/\/(www\.)?/, '');

// itemId: attach to an existing item. url: read it now. title: what was typed
// around the link. paste: open on the paste box. find / write: start looking
// for one, or writing one, for the item's own title, straight away.
export function openRead({ itemId = null, url = '', title = '', paste = false, find = false, write = false } = {}) {
  const it = itemId ? itemOf(itemId) : null;
  rd = { itemId, url: url || '', title: title || '', mode: url && !paste ? 'reading' : paste ? 'paste' : 'ask', recipe: null, ready: null, why: null, site: null, text: '',
    // What to look for, or to have written: the title without its emoji.
    q: restAfterRun(title || (it && it.title) || '').trim(), found: null, caution: null, said: null };
  const go = (find && can('find') && 'find') || (write && can('write') && 'write') || null;
  if (go && rd.q) rd.mode = go === 'find' ? 'finding' : 'writing';
  paint();
  openSheet('readSheet');
  if (rd.mode === 'reading') read();
  else if (rd.mode === 'finding') find_();
  else if (rd.mode === 'writing') write_();
}

// Look on the web. What comes back is a shortlist of pages this server could
// read, to choose from. Nothing is saved.
async function find_() {
  const mine = rd;
  Object.assign(mine, { mode: 'finding', said: null });
  paint();
  let b;
  try { b = await post(`/api/space/${S.spaceId}/recipe/find`, { q: mine.q }); } catch (_) { b = { ok: false, why: 'down' }; }
  if (rd !== mine) return;
  if (b.ok) Object.assign(mine, { mode: 'choices', found: b.found });
  else Object.assign(mine, { mode: 'ask', said: NO.find[b.why] || NO.find.down });
  paint();
}

// Have one written. It is shown like any recipe that was read, and says what
// it is; nothing is saved until Save.
async function write_() {
  const mine = rd;
  Object.assign(mine, { mode: 'writing', said: null });
  paint();
  let b;
  try { b = await post(`/api/space/${S.spaceId}/recipe/write`, { q: mine.q }); } catch (_) { b = { ok: false, why: 'down' }; }
  if (rd !== mine) return;
  if (b.ok) Object.assign(mine, { mode: 'found', recipe: b.recipe, ready: b.ready, caution: b.caution || null, url: '' });
  else Object.assign(mine, { mode: mine.found ? 'choices' : 'ask', said: NO.write[b.why] || NO.write.down });
  paint();
}

async function read() {
  const mine = rd;
  mine.mode = 'reading';
  paint();
  let b;
  try { b = await post('/api/recipe/read', { url: mine.url }); } catch (_) { b = { ok: false, why: 'unreachable' }; }
  if (rd !== mine) return;
  if (b.ok) Object.assign(mine, { mode: 'found', recipe: b.recipe, ready: b.ready, url: b.url || mine.url });
  else Object.assign(mine, { mode: 'none', why: b.why || 'unreachable', site: b.site || null });
  paint();
}

async function readPaste() {
  const mine = rd;
  mine.text = $('rdPaste').value;
  if (!mine.text.trim()) return;
  let b;
  try { b = await post('/api/recipe/paste', { text: mine.text }); } catch (_) { b = { ok: false }; }
  if (rd !== mine) return;
  if (b.ok) Object.assign(mine, { mode: 'found', recipe: b.recipe, ready: b.ready });
  else toast('Couldn’t find ingredients or steps in that');
  paint();
}

const itemOf = (id) => (S.items || []).find(x => x.id === id);

function paint() {
  const box = $('rdBody');
  const r = rd.recipe;
  const it = rd.itemId ? itemOf(rd.itemId) : null;
  const title = rd.title || (it && it.title) || (r && r.name) || '';
  const urlRow = rd.url ? `<div class="ifield ro">${icon('link', 19)}<span>${esc(shortUrl(rd.url))}</span></div>` : '';
  if (rd.mode === 'ask' || rd.mode === 'reading') {
    $('rdTitle').textContent = rd.mode === 'reading' ? 'Reading the recipe…' : 'Add the recipe';
    box.innerHTML = rd.mode === 'reading' ? `${urlRow}<p class="rd-wait">Looking for ingredients, steps and timers…</p>`
      : `<form id="rdAsk"><div class="ifield">${icon('link', 19)}<input id="rdUrl" type="url" placeholder="Paste the recipe’s link" value="${esc(rd.url)}" autocomplete="off"></div>
          <button class="primary" type="submit">Read it</button></form>
         <button type="button" class="ghost" id="rdToPaste">Or paste the recipe itself</button>
         ${waysHtml('Don’t have one?')}`;
  } else if (rd.mode === 'finding' || rd.mode === 'writing') {
    const finding = rd.mode === 'finding';
    $('rdTitle').textContent = finding ? 'Looking for recipes…' : 'Writing a recipe…';
    box.innerHTML = `<p class="rd-wait" role="status">${finding
      ? `Searching for <b>${esc(rd.q)}</b>, and reading the pages it finds…`
      : `Writing <b>${esc(rd.q)}</b>. It takes a little while.`}</p>
      <div class="rd-skel" aria-hidden="true">${finding ? '<i></i><i></i><i></i>' : '<i class="tall"></i>'}</div>`;
  } else if (rd.mode === 'choices') {
    $('rdTitle').textContent = 'Which one?';
    box.innerHTML = `<p class="rd-for">Recipes for <b>${esc(rd.q)}</b>, each read from its own page.</p>
      ${rd.said ? `<p class="rd-said" role="status">${esc(rd.said)}</p>` : ''}
      <div class="rcands">${rd.found.map((c, i) => {
        const r = c.recipe;
        const time = r.total || r.cook || r.prep;
        const have = c.ready ? c.ready.filter(Boolean).length : null;
        const facts = [r.site, time ? minutesLabel(time) : null, r.yield ? `serves ${r.yield.n}` : null].filter(Boolean).join(' · ');
        return `<button type="button" class="rcand" data-cand="${i}">
          <span class="rd-thumb">${r.image ? `<img src="${esc(imgSrc(r.image))}" alt="">` : '<span>🍳</span>'}</span>
          <span class="rc-b"><b>${esc(r.name || 'A recipe')}</b>
            ${facts ? `<small>${esc(facts)}</small>` : ''}
            ${have !== null ? `<small>Have ${have} of ${r.ingredients.length}</small>` : ''}
            ${c.caution ? `<small class="t-bad">${esc(c.caution)}</small>` : ''}</span>
        </button>`;
      }).join('')}</div>
      ${can('write') ? '<button type="button" class="ghost" id="rdWrite">None of these? Write me one</button>' : ''}`;
  } else if (rd.mode === 'none' || rd.mode === 'paste') {
    $('rdTitle').textContent = rd.mode === 'none' ? 'Couldn’t read this one' : 'Paste the recipe';
    box.innerHTML = `${urlRow}
      ${rd.mode === 'none' ? `<div class="box rd-none"><b>${esc(WHY[rd.why] || WHY.unreachable)}</b>
        <small>Paste the ingredients and the steps below, and it reads those instead.</small></div>` : ''}
      <label class="fld"><span>Paste the recipe</span><textarea id="rdPaste" rows="9" placeholder="Ingredients…&#10;Steps…">${esc(rd.text)}</textarea></label>
      <button class="primary" type="button" id="rdReadPaste">Read what I pasted</button>
      ${rd.url ? '<button class="ghost" type="button" id="rdKeep">Just keep the link</button>' : ''}
      ${rd.mode === 'none' ? waysHtml('Or get it another way') : ''}`;
  } else {
    // Written for the list, not read off anybody's page: it says so, and it
    // has no photo and no link to show for itself.
    const written = r.from === 'written';
    $('rdTitle').textContent = written ? 'Here’s a recipe' : 'Found the recipe';
    const n = r.ingredients.length;
    const withQ = r.ingredients.filter(x => x.q !== null).length;
    const timed = r.steps.filter(s => s.timers.length).length;
    const facts = [r.total ? minutesLabel(r.total) : null, r.yield ? `serves ${r.yield.n}` : null].filter(Boolean).join(' · ');
    const row = (ok, label, detail) => `<div class="crow"><span class="ring${ok ? ' on' : ''}">${ok ? icon('tick', 14, 3) : ''}</span>
      <span class="cb"><b>${label}</b></span><span class="val">${esc(ok ? detail : 'not on this page')}</span></div>`;
    const have = rd.ready ? rd.ready.filter(Boolean).length : 0;
    const short = rd.ready ? r.ingredients.filter((_, i) => !rd.ready[i]).map(x => x.name || x.text) : [];
    const pair = S.space && S.space.isPair;
    const eats = dietWords();
    box.innerHTML = `${rd.found ? `<button type="button" class="rd-back" id="rdBack">${icon('back', 18)}The others</button>` : ''}${urlRow}
      <div class="rd-found">
        <span class="rd-thumb">${r.image ? `<img src="${esc(imgSrc(r.image))}" alt="">` : `<span>${esc(leadRun(title) || '🍳')}</span>`}</span>
        <span class="rd-who">${written ? '<small>Written for you</small>' : r.site ? `<small>From ${esc(r.site)}</small>` : ''}<b>${esc(r.name || 'Your recipe')}</b>
          ${title && title !== r.name ? `<small>Saved under your title: ${esc(title)}</small>` : ''}</span>
      </div>
      ${written ? `<div class="box rd-none rd-new"><b>A new recipe, not one from a cookbook</b>
        <small>Nobody has cooked it yet. Read it through before you start${eats ? `, and check the labels: it was asked to be ${esc(eats)}` : ''}.</small></div>` : ''}
      ${rd.caution ? `<div class="box rd-none rd-caution"><b>${esc(rd.caution)}</b>
        <small>You can swap those lines on the recipe’s page.</small></div>` : ''}
      <h3 class="sec">What ${written ? 'it has' : 'came with it'}</h3>
      <div class="box rows rd-came">
        ${written ? '' : row(!!r.image, 'Photo', '1 picture')}
        ${row(n > 0, 'Ingredients', withQ === n ? `${n}, with amounts` : `${n}, ${withQ} with amounts`)}
        ${row(r.steps.length > 0, 'Steps', `${r.steps.length}${timed ? `, ${nw(timed)} with timer${timed === 1 ? '' : 's'}` : ''}`)}
        ${row(!!facts, 'Time and servings', facts)}
      </div>
      ${rd.ready && n ? `<div class="box ready"><div class="rd-top"><b>In your kitchen</b><span>${have} of ${n}</span></div>
        <i class="bar"><b style="width:${Math.round((have / n) * 100)}%"></b></i>
        ${short.length ? `<small class="short">To buy: ${esc(short.slice(0, 6).join(', '))}${short.length > 6 ? '…' : ''}</small>` : ''}</div>` : ''}
      <button class="primary big" type="button" id="rdSave">Save the recipe</button>
      <p class="rd-note">${pair ? 'Saved for the two of you' : 'Saved to this list'}${rd.url ? ', with the link back to the original.' : '.'}</p>`;
  }
  bind();
}

// The two ways to a recipe nobody has a link for, under a box saying what to
// look for: the title, to change when the title is not what a search would
// call it. Absent without a key.
function waysHtml(heading) {
  if (!can('find') && !can('write')) return '';
  return `<h3 class="sec">${esc(heading)}</h3>
    ${rd.said ? `<p class="rd-said" role="status">${esc(rd.said)}</p>` : ''}
    <div class="ifield">${icon('search', 19)}<input id="rdQ" type="text" maxlength="120" placeholder="What is it? Lemon chicken with orzo" value="${esc(rd.q)}" autocomplete="off" enterkeyhint="search" aria-label="What to look for"></div>
    <div class="rd-ways">
      ${can('find') ? `<button type="button" class="way" id="rdFind">${icon('search', 18)}Find one</button>` : ''}
      ${can('write') ? `<button type="button" class="way" id="rdWrite">${icon('pencil', 18)}Write me one</button>` : ''}
    </div>
    <p class="rd-note">Find looks on the web and reads real recipes. Write makes a new one.</p>`;
}

// What this list eats, as words ("gluten-free and dairy-free"), or ''.
function dietWords() {
  const d = S.space && S.space.diet;
  const labels = ((d && d.must) || []).map(id => ((S.wire.diets || []).find(x => x.id === id) || {}).label).filter(Boolean).map(l => l.toLowerCase());
  return labels.length < 2 ? labels.join('') : `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

function bind() {
  const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };
  on('rdAsk', 'submit', (e) => {
    e.preventDefault();
    const u = $('rdUrl').value.trim();
    if (!/^https?:\/\//i.test(u)) return toast('That needs to be a web link');
    rd.url = u;
    read();
  });
  on('rdToPaste', 'click', () => { rd.mode = 'paste'; paint(); $('rdPaste').focus(); });
  on('rdReadPaste', 'click', readPaste);
  on('rdKeep', 'click', () => save({ withRecipe: false }));
  on('rdSave', 'click', () => save({ withRecipe: true }));
  // Whatever is in the box is what to look for: on a phone the button IS the
  // next tap, so it is read here and not on change.
  const words = () => {
    const el = $('rdQ');
    if (el) rd.q = el.value.replace(/\s+/g, ' ').trim();
    if (!rd.q) { toast('Say what it is first'); if (el) el.focus(); return false; }
    return true;
  };
  on('rdFind', 'click', () => { if (words()) { haptic('tick'); find_(); } });
  on('rdWrite', 'click', () => { if (words()) { haptic('tick'); write_(); } });
  on('rdQ', 'keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (words()) (can('find') ? find_ : write_)();
  });
  on('rdBack', 'click', () => { Object.assign(rd, { mode: 'choices', recipe: null, ready: null, caution: null, url: '' }); paint(); });
  $('rdBody').querySelectorAll('[data-cand]').forEach(b => b.addEventListener('click', () => {
    const c = rd.found[Number(b.dataset.cand)];
    if (!c) return;
    Object.assign(rd, { mode: 'found', recipe: c.recipe, ready: c.ready, caution: c.caution || null, url: c.url, said: null });
    paint();
    $('readSheet').querySelector('.modal-in').scrollTop = 0;
  }));
  $('rdBody').querySelectorAll('.rcand img').forEach(img => img.addEventListener('error', () => {
    img.replaceWith(Object.assign(document.createElement('span'), { textContent: '🍳' }));
  }, { once: true }));
}

// Saving: onto the item it was read for, or as a new recipe in this list.
async function save({ withRecipe }) {
  const mine = rd;
  const r = withRecipe ? mine.recipe : null;
  try {
    if (mine.itemId) {
      const it = itemOf(mine.itemId);
      if (!it) throw new Error('gone');
      if (r) applyWire((await post(`/api/item/${it.id}/recipe`, { recipe: r })).state);
      // The link is the author's to set; offered only to them (or an admin),
      // and only where there was none. The place slice goes with it, because
      // a PATCH replaces `mod` wholesale.
      const hadLink = it.mod && it.mod.link && it.mod.link.url;
      if (mine.url && !hadLink && it.canEdit) {
        applyWire((await patch(`/api/item/${it.id}`, {
          title: it.title,
          mod: { ...(it.mod && it.mod.place ? { place: it.mod.place } : {}), link: { url: mine.url } },
        })).state);
      }
    } else {
      const title = mine.title || (r && r.name) || hostTitle(mine.url);
      applyWire((await post(`/api/space/${S.spaceId}/item`, {
        title,
        kind: cookKindId(),
        visibility: S.compose || 'shared',
        mod: { ...(mine.url ? { link: { url: mine.url } } : {}), ...(r ? { recipe: r } : {}) },
      })).state);
    }
    closeSheet('readSheet');
    rd = null;
    await refresh();
    changed();
    if (currentRecipe()) repaintRecipe();
    toast(r ? 'Recipe saved' : 'Link kept');
  } catch (_) { toast('Could not save that'); }
}
const hostTitle = (u) => { try { return `Something from ${new URL(u).hostname.replace(/^www\./, '')}`; } catch (_) { return 'A recipe'; } };

export function initRecipes() {
  $('rdClose').addEventListener('click', () => { closeSheet('readSheet'); rd = null; });
}

// For the item sheet's link field and the share sheet: whether a recipe
// page has been read for this URL already is not remembered — reading again
// costs one request, and a stale read is worse.
export { openRecipe };
