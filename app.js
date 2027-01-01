const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (cls, label) => { const b = el('button', cls); b.type = 'button'; if (label) b.setAttribute('aria-label', label); return b; };
const icon = name => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#i-' + name); s.append(u); return s; };

// Dates in the data files are plain YYYY-MM-DD and are read in the viewer's own time zone.
const day = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmt = (d, o = { month: 'short', day: 'numeric' }) => d.toLocaleDateString('en-US', o);
const LONG = { month: 'long', day: 'numeric' }, FULL = { ...LONG, year: 'numeric' };
const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
const monthAgo = new Date(today); monthAgo.setMonth(monthAgo.getMonth() - 1);
const lastFriday = new Date(today); lastFriday.setDate(today.getDate() - (today.getDay() + 2) % 7);

const who = r => r.a.join(', ');
const isLong = r => r.k !== 'Single';
const kindOf = r => r.k === 'EP' ? 'ep' : r.k === 'Single' ? 'single' : 'album';
const songs = r => r.n + (r.n === 1 ? ' song' : ' songs');
const fold = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const json = async (f, optional) => { try { const r = await fetch(f, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${f}: ${r.status}`); return await r.json(); } catch (e) { if (optional) return null; throw e; } };

/* ---------- Album art ----------
   art.json holds a cover address and a color for each release. Anything newer
   than art.json is looked up from Spotify's public oEmbed service. */
let art = { releases: {}, artists: {} };
const SIZES = { s: '00004851', m: '00001e02', l: '0000b273' };
const sized = (src, size) => src.replace(/(\/image\/ab67616d)[0-9a-f]{8}/, '$1' + SIZES[size]);
const SLEEVES = ['#8c3b63', '#3d5a94', '#97502c', '#38705e', '#6b4699', '#8a6420'];
const hash = s => { let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; };
const sleeveColor = s => SLEEVES[hash(s) % SLEEVES.length];
const tintOf = r => art.releases[r.id]?.color || sleeveColor(r.t);
const lookups = new Map();
const lookUp = id => {
  if (!lookups.has(id)) lookups.set(id, fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent('https://open.spotify.com/album/' + id))
    .then(r => r.ok ? r.json() : null).then(o => o?.thumbnail_url || null).catch(() => null));
  return lookups.get(id);
};
function picture(src, title, size) {
  const box = el('span', 'cover');
  const sleeve = () => { const s = el('span', 'sleeve', title); s.style.setProperty('--c', sleeveColor(title)); box.replaceChildren(s); };
  const put = u => { const i = new Image(); i.alt = ''; i.loading = 'lazy'; i.decoding = 'async'; i.onerror = sleeve; i.src = sized(u, size); box.replaceChildren(i); };
  src ? put(src) : sleeve();
  return { box, put };
}
function cover(r, size = 'm') {
  const known = art.releases[r.id]?.img, p = picture(known, r.t, size);
  if (!known) lookUp(r.id).then(u => u && p.put(u));
  return p.box;
}

/* ---------- Player: Spotify's own embed, driven by our buttons ---------- */
let all = [], upcoming = [], shows = [], controller = null, current = null, viewing = null, playing = false, seeking = false, length = 0;
const byId = id => all.find(r => r.id === id);
const api = new Promise((ok, no) => {
  window.onSpotifyIframeApiReady = ok;
  const s = document.createElement('script'); s.src = 'https://open.spotify.com/embed/iframe-api/v1'; s.async = true; s.onerror = no;
  document.head.append(s); setTimeout(no, 10000);
});
api.catch(() => {});
let loading = 0;
async function load(r, start) {
  const turn = ++loading;
  current = r; playing = false; length = 0; time(0, 0); paint();
  const uri = 'spotify:album:' + r.id;
  if (controller) { controller.loadUri(uri); if (start) controller.play(); return; }
  try {
    const API = await api; if (turn !== loading) return;
    const spot = el('div'); $('embed').replaceChildren(spot);
    API.createController(spot, { uri, width: '100%', height: 352 }, c => {
      controller = c; let wants = start;
      c.addListener('ready', () => { if (wants) { wants = false; c.play(); } });
      c.addListener('playback_update', ({ data }) => { playing = !data.isPaused; length = data.duration; time(data.position, data.duration); paint(); });
      // Another release may have been chosen while this one was starting up.
      if (current !== r) { c.loadUri('spotify:album:' + current.id); }
    });
  } catch {
    if (turn !== loading) return;
    const f = el('iframe'); f.title = 'Spotify player'; f.height = 352; f.allow = 'autoplay; encrypted-media; fullscreen';
    f.src = 'https://open.spotify.com/embed/album/' + encodeURIComponent(r.id); $('embed').replaceChildren(f);
  }
}
function toggle(r) {
  if (current === r && controller) controller.togglePlay();
  else load(r, true);
  if (!controller && matchMedia('(min-width:1181px)').matches) open(r);
}
const clock = ms => { const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function time(at, len) {
  $('p-at').textContent = clock(at); $('p-len').textContent = clock(len);
  if (!seeking) $('p-seek').value = len ? at / len * 1000 : 0;
  $('p-seek').style.setProperty('--at', (len ? at / len * 100 : 0) + '%');
}
function setPlay(b, r) {
  const on = playing && current === r, state = r.id + on;
  if (b.dataset.state === state) return;
  b.dataset.state = state; b.classList.toggle('on', on);
  b.replaceChildren(icon(on ? 'pause' : 'play')); b.setAttribute('aria-label', `${on ? 'Pause' : 'Play'} ${r.t} by ${who(r)}`);
}
let shown = null;
function paint() {
  document.querySelectorAll('[data-play]').forEach(b => setPlay(b, byId(b.dataset.play)));
  document.querySelectorAll('.row').forEach(b => { b.classList.toggle('live', current?.id === b.dataset.id); b.classList.toggle('open', viewing?.id === b.dataset.id); });
  $('player').hidden = !current;
  if (current) {
    setPlay($('p-play'), current);
    if (shown !== current) { shown = current; $('p-cover').replaceChildren(cover(current, 's')); $('p-title').textContent = current.t; $('p-by').textContent = who(current); $('p-info').setAttribute('aria-label', `Show ${current.t} by ${who(current)}`); }
  }
  // The embed belongs to whatever is loaded, so it steps aside while another release is open.
  const aside = !!viewing && viewing !== current;
  $('embed').classList.toggle('aside', aside); $('hint').hidden = !aside;
  if (viewing) setPlay($('now-play'), viewing);
}
function step(n) { const i = all.indexOf(current); load(all[(i + n + all.length) % all.length], true); if (viewing) open(current); }

/* ---------- Building blocks ---------- */
const playButton = r => { const b = btn('play'); b.dataset.play = r.id; b.onclick = () => toggle(r); setPlay(b, r); return b; };
function card(r) {
  const c = el('div', 'card'), b = btn(''); b.onclick = () => open(r);
  b.append(cover(r), el('b', '', r.t), el('span', '', who(r)), el('span', '', `${fmt(day(r.d))}, ${isLong(r) ? `${r.k}, ${songs(r)}` : 'Single'}`));
  c.append(b, playButton(r)); return c;
}
function row(r) {
  const b = btn('row'), t = el('span'), d = el('time', '', fmt(day(r.d))); b.dataset.id = r.id; d.dateTime = r.d;
  t.append(el('b', '', who(r)), el('span', '', `${r.k}, ${r.t}`)); b.append(cover(r, 's'), t, d); b.onclick = () => open(r); return b;
}
function tile(r) {
  const t = el('div', 'tile'), b = btn(''), w = el('span'); b.onclick = () => open(r);
  w.append(el('b', '', r.t), el('span', 'by', who(r))); b.append(cover(r), w); t.append(b, playButton(r));
  t.onmouseenter = () => tint(r); return t;
}
const tint = r => $('main').style.setProperty('--tint', tintOf(r));
function soonCard(u) {
  const c = el('div', 'card'), a = el('a'), n = Math.round((day(u.d) - today) / 864e5); a.href = u.url; a.target = '_blank'; a.rel = 'noopener';
  a.append(picture(art.artists[u.a], u.t, 'm').box, el('b', '', u.t), el('span', '', u.a), el('span', 'out', `${fmt(day(u.d))}, ${n === 1 ? 'tomorrow' : `in ${n} days`}`), el('span', '', `${u.k}, from ${u.src}`));
  c.append(a); return c;
}
const AREAS = ['Little Rock', 'Memphis'], areaOf = s => s.area || 'Little Rock'; // shows.json names the area only when it isn't Little Rock
function gig(s) {
  const li = el('li', 'gig'), t = el('time'), w = el('div'), d = day(s.d); t.dateTime = s.d;
  t.append(fmt(d, { month: 'short' }), el('b', '', d.getDate()));
  w.append(el('strong', '', who(s)));
  if (s.t) w.append(el('p', '', s.t));
  w.append(el('p', '', `${s.v}, ${s.c}`));
  const when = fmt(d, { weekday: 'long', ...FULL }) + (s.end ? `, through ${fmt(day(s.end), LONG)}` : '') + (s.time ? `, ${new Date('2000-01-01T' + s.time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : '');
  w.append(el('p', '', when));
  if (s.with?.length) w.append(el('p', '', 'With ' + s.with.join(', ')));
  const status = { soldout: 'Sold out', cancelled: 'Cancelled', postponed: 'Postponed' }[s.status]; if (status) w.append(el('p', 'out', status));
  li.append(t, w);
  if (s.url) { const a = el('a', 'pill', 'See show'); a.href = s.url; a.target = '_blank'; a.rel = 'noopener'; a.setAttribute('aria-label', `See show: ${who(s)}`); li.append(a); }
  return li;
}
function shelf(title, cards, note, id) {
  const s = el('section', 'shelf'), h = el('div', 'shelf-head'), ctl = el('div', 'shelf-ctl'), t = el('div', 'track'); if (id) s.id = id;
  h.append(el('h2', '', title), ctl); t.append(...cards); s.append(h); if (note) s.append(el('p', 'note', note)); s.append(t);
  const more = btn(''), L = btn('arr', `Scroll ${title} back`), R = btn('arr flip', `Scroll ${title} forward`);
  more.textContent = 'Show all'; L.append(icon('prev')); R.append(icon('prev')); ctl.append(more, L, R);
  L.onclick = () => t.scrollBy({ left: -t.clientWidth * .8, behavior: 'smooth' }); R.onclick = () => t.scrollBy({ left: t.clientWidth * .8, behavior: 'smooth' });
  const check = () => { const open = t.classList.contains('all'), fits = t.scrollWidth <= t.clientWidth + 2; ctl.hidden = !open && fits; L.hidden = R.hidden = open; L.disabled = t.scrollLeft < 4; R.disabled = t.scrollLeft + t.clientWidth > t.scrollWidth - 4; };
  more.onclick = () => { more.textContent = t.classList.toggle('all') ? 'Show less' : 'Show all'; check(); };
  t.addEventListener('scroll', check, { passive: true }); new ResizeObserver(check).observe(t);
  return s;
}

/* ---------- Views ---------- */
function home(D, S) {
  const recent = all.filter(r => day(r.d) >= lastFriday), top = (recent.length ? recent : all).slice(0, 12);
  const intro = el('h1', '', recent.length ? `${plural(recent.length, 'new release')} since Friday` : `${plural(all.length, 'new release')} this past month`);
  const lead = el('p', 'lead', `${all.length} in the past month from the ${D.following} artists you follow.`);
  const tiles = el('div', 'tiles'); tiles.append(...top.map(tile));
  const out = [intro, lead, tiles];
  const longs = all.filter(isLong), singles = all.filter(r => !isLong(r));
  if (longs.length) out.push(shelf('Albums and EPs', longs.map(card)));
  if (singles.length) out.push(shelf('Singles', singles.map(card)));
  out.push(upcoming.length ? shelf('Coming soon', upcoming.map(soonCard), 'Singles are often announced only days ahead, so expect more than this.', 'soon')
    : Object.assign(shelf('Coming soon', [], 'Nothing is announced yet.'), { id: 'soon' }));
  if (S) {
    const s = el('section', 'shelf'), far = shows.filter(x => x.far); s.id = 'shows';
    const ul = x => { const u = el('ul', 'gigs'); u.append(...x.map(gig)); return u; };
    for (const place of AREAS) {
      const near = shows.filter(x => !x.far && areaOf(x) === place);
      s.append(el('h2', '', `Shows near ${place}`), near.length ? ul(near) : el('p', 'note', 'None of the artists you follow have a show announced here yet.'));
    }
    if (far.length) s.append(el('h2', '', 'A longer drive in Arkansas'), ul(far));
    out.push(s);
  }
  $('home').replaceChildren(...out); // The page takes its color from the most colorful of the newest covers.
  const strength = r => { const c = [1, 3, 5].map(i => parseInt(tintOf(r).slice(i, i + 2), 16)); return Math.max(...c) - Math.min(...c); };
  if (top[0]) tint(top.reduce((x, y) => strength(y) > strength(x) ? y : x));
  $('foot').replaceChildren(el('p', '', `Releases checked ${fmt(day(D.checked), FULL)}.${S?.checked ? ` Shows checked ${fmt(day(S.checked), FULL)}.` : ''}`
    + (D.leavesOut ? ` Leaves out ${D.leavesOut}.` : '') + (D.missed?.length ? ` Not checked, because they couldn’t be found by name: ${D.missed.join(', ')}.` : '') + ' Covers and playback come from Spotify. Fridays isn’t made by Spotify.'));
}
let kind = store.get('kind') || '', sort = store.get('sort') || 'new';
function list() {
  const rs = all.filter(r => !kind || kindOf(r) === kind); if (sort === 'az') rs.sort((x, y) => who(x).localeCompare(who(y)));
  $('rows').replaceChildren(...rs.map(r => { const li = el('li'); li.append(row(r)); return li; }));
  if (!rs.length) $('rows').append(el('li', 'msg', 'None of these this month.'));
  $('sort').textContent = sort === 'az' ? 'By artist' : 'Newest first'; $('sort').setAttribute('aria-label', `Sorted ${sort === 'az' ? 'by artist' : 'newest first'}. Change order`);
  document.querySelectorAll('#kinds button').forEach(b => b.setAttribute('aria-pressed', b.value === kind)); paint();
}
$('kinds').append(...[['', 'All'], ['album', 'Albums'], ['ep', 'EPs'], ['single', 'Singles']].map(([v, t]) => { const b = btn(''); b.textContent = t; b.value = v; b.onclick = () => { kind = v; store.set('kind', v); list(); }; return b; }));
$('sort').onclick = () => { sort = sort === 'az' ? 'new' : 'az'; store.set('sort', sort); list(); };

function search() {
  const q = fold($('q').value.trim()), box = $('results'); $('home').hidden = !!q; box.hidden = !q; if (!q) return;
  view('home'); $('main').scrollTop = 0;
  const has = (...s) => s.some(x => fold(x).includes(q)), rs = all.filter(r => has(r.t, ...r.a)), us = upcoming.filter(u => has(u.t, u.a)), gs = shows.filter(s => has(...s.a, s.v, s.c));
  const grid = c => { const g = el('div', 'grid'); g.append(...c); return g; }, out = [];
  const part = (title, node) => { const s = el('section', 'shelf'); s.append(el('h2', '', title), node); out.push(s); };
  if (rs.length) part('Out now', grid(rs.map(card))); if (us.length) part('Coming soon', grid(us.map(soonCard)));
  if (gs.length) { const u = el('ul', 'gigs'); u.append(...gs.map(gig)); part('Shows', u); }
  if (!out.length) { const s = el('section', 'shelf'); s.append(el('h2', '', `Nothing new for “${$('q').value.trim()}”`), el('p', 'note', 'Search covers the past month of releases, upcoming albums and local shows.')); out.push(s); }
  box.replaceChildren(...out);
}
$('q').oninput = search;

let back = null;
function open(r) { if (location.hash === '#' + r.id) show(r); else location.hash = r.id; }
function show(r) {
  if ($('now').hidden) back = document.activeElement;
  viewing = r; $('now').hidden = false; $('now').scrollTop = 0; $('now').style.setProperty('--tint', tintOf(r));
  $('now-by').textContent = who(r); $('now-title').textContent = r.t; $('now-cover').replaceChildren(cover(r, 'l'));
  $('now-meta').textContent = `${isLong(r) ? `${r.k}, ${songs(r)}` : r.n > 1 ? `Single, ${songs(r)}` : 'Single'}, out ${fmt(day(r.d), LONG)}`;
  $('now-link').href = 'https://open.spotify.com/album/' + encodeURIComponent(r.id);
  const more = all.filter(x => x !== r && x.a.some(a => r.a.includes(a))), g = shows.filter(s => s.a.some(a => r.a.includes(a))), m = $('more'); m.replaceChildren();
  if (more.length) m.append(el('h3', '', 'Also new this month'), ...more.map(row));
  for (const place of AREAS) {
    const here = g.filter(s => areaOf(s) === place); if (!here.length) continue;
    const u = el('ul', 'gigs'); u.append(...here.map(gig)); m.append(el('h3', '', `Near ${place}`), u);
  }
  if (!playing && current !== r) load(r, false); else paint();
  if (matchMedia('(max-width:820px)').matches) $('shut').focus({ preventScroll: true });
}
function shut() { viewing = null; $('now').hidden = true; paint(); if (back?.isConnected) back.focus({ preventScroll: true }); back = null; }
function route() { const r = byId(location.hash.slice(1)); r ? show(r) : viewing && shut(); }
const leave = () => { history.pushState(null, '', location.pathname + location.search); shut(); };
$('shut').onclick = leave;
addEventListener('hashchange', route); addEventListener('popstate', route);
addEventListener('keydown', e => { if (e.key === 'Escape' && viewing) leave(); });

function view(v) { document.body.dataset.view = v; document.querySelectorAll('.tabs button').forEach(b => b.dataset.go === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')); }
const clear = () => { if ($('q').value) { $('q').value = ''; search(); } };
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  const go = b.dataset.go; view(go === 'list' ? 'list' : 'home'); if (go === 'list') return; clear();
  go === 'home' ? $('main').scrollTo({ top: 0 }) : $(go)?.scrollIntoView();
  if (go !== 'home') { document.querySelectorAll('.tabs button').forEach(x => x.removeAttribute('aria-current')); b.setAttribute('aria-current', 'page'); }
});
document.querySelector('.brand').onclick = e => { e.preventDefault(); clear(); view('home'); $('main').scrollTo({ top: 0 }); if (viewing) leave(); };

$('p-play').onclick = () => current && toggle(current); $('p-next').onclick = () => step(1); $('p-prev').onclick = () => step(-1); $('p-info').onclick = () => current && open(current);
$('now-play').onclick = () => viewing && toggle(viewing);
$('p-seek').oninput = () => { seeking = true; }; $('p-seek').onchange = () => { seeking = false; if (controller && length) controller.seek($('p-seek').value / 1000 * length / 1000); };

try {
  const [D, S, A] = await Promise.all([json('releases.json'), json('shows.json', true), json('art.json', true)]);
  if (A) art = { releases: A.releases || {}, artists: A.artists || {} };
  const rank = { album: 0, ep: 1, single: 2 };
  all = D.releases.filter(r => day(r.d) >= monthAgo && day(r.d) <= today).sort((x, y) => y.d.localeCompare(x.d) || rank[kindOf(x)] - rank[kindOf(y)] || who(x).localeCompare(who(y)));
  upcoming = (D.upcoming || []).filter(u => day(u.d) > today).sort((x, y) => x.d.localeCompare(y.d));
  shows = (S?.shows || []).filter(s => day(s.end || s.d) >= today).sort((x, y) => x.d.localeCompare(y.d));
  home(D, S); list(); view('home'); route();
} catch (e) { console.error(e); $('home').replaceChildren(el('h1', '', 'Your new music didn’t load'), el('p', 'lead', 'Check your connection, then reload the page.')); }
