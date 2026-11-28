// TONE3000 inside the studio (tone3000.js): a short introduction the first time, TONE3000's own catalog in a popup,
// then the chosen tone as a sheet over the page, with only the models the GP-5 can load and one button to use each.
// The file then goes through the same import as a dropped file. Creator, license and "Powered by TONE3000" are shown
// wherever a tone is, as TONE3000's design requirements ask.
import * as T from './tone3000.js?v=1.9.1';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const own = (tag, cls, text) => { const e = el(tag, cls, text); e.dataset.i18nSkip = ''; return e; };   // names people wrote
const link = (href, cls, text) => { const a = el('a', cls, text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; };
const count = n => n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k' : String(n ?? 0);
const INTRO = 'terror.t3k.intro';
const ERRORS = {
  not_configured: ['TONE3000 is not set up on this copy of the site yet', 'The integration needs the site\'s TONE3000 key. Meanwhile, download a capture or IR on tone3000.com and drop the file here.'],
  popup_blocked: ['The TONE3000 window was blocked', 'Allow pop-ups for this site in the browser (icon in the address bar), then try again.'],
  state_mismatch: ['The sign-in could not be confirmed', 'Try again. If it keeps happening, close other TONE3000 windows first.'],
  access_denied: ['Access was not allowed', 'TONE3000 did not allow the studio to read your selection. Try again and allow it.'],
  rate_limited: ['TONE3000 is busy', 'Too many requests in a short time. Wait a minute and try again.'],
  not_connected: ['Your TONE3000 session ended', 'Choose Explore TONE3000 to sign in again: it only takes your email.'],
  download: ['The file could not be downloaded here', 'Open the tone on TONE3000, download the file and drop it on this page.'],
};

export class Tone3000View {
  /** hooks: take(kind, file, credit, name) puts a downloaded file into the import; toast(text, kind). */
  constructor(hooks) { this.hooks = hooks; this.kind = 'amps'; this.dlg = null; }

  /** The entry point of every TONE3000 button: kind 'amps' (NAM captures) or 'cabs' (IRs). */
  async open(kind) {
    this.kind = kind === 'cabs' ? 'cabs' : 'amps';
    if (!T.clientId()) return this.problem('not_configured');
    let seen = false; try { seen = !!localStorage.getItem(INTRO); } catch { /* private mode */ }
    if (!seen) return this.intro();
    this.explore();                                            // straight to the catalog (signed in or not)
  }

  // ---- the dialog shell: one at a time, TONE3000 branding on top, Powered by TONE3000 below ----
  shell(title) {
    this.dlg?.close(); this.dlg?.remove();
    const d = el('dialog', 't3k'); d.setAttribute('aria-label', title);
    const head = el('div', 't3khead');
    const brand = link('https://www.tone3000.com', 't3kbrand'); brand.title = 'TONE3000';
    const logo = el('img'); logo.src = 't3k.svg'; logo.alt = 'TONE3000'; brand.append(logo);
    const x = el('button', 't3kx', '✕'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.onclick = () => this.close();
    head.append(brand, el('span', 't3kgap'));
    if (T.connected()) {
      const out = el('button', 'btn ghost small', 'Disconnect'); out.type = 'button';
      out.title = 'Forget the TONE3000 sign-in on this browser';
      out.onclick = () => { T.disconnect(); this.hooks.toast?.('TONE3000 disconnected from this browser.'); this.close(); };
      head.append(el('span', 't3kme', 'Connected'), out);
    }
    head.append(x);
    const body = el('div', 't3kbody');
    const foot = el('div', 't3kfoot');
    foot.append(el('span', 't3kscope', this.kind === 'cabs' ? 'Cabinet IRs for the GP-5' : 'NAM A2 captures: the ones the GP-5 converts'), el('span', 't3kgap'));
    const pw = link('https://www.tone3000.com', 't3kpowered', 'Powered by TONE3000'); foot.append(pw);
    d.append(head, body, foot);
    d.addEventListener('close', () => { if (this.dlg === d) { this.dlg = null; d.remove(); } });
    document.body.append(d); d.showModal(); this.dlg = d;
    return body;
  }
  close() { const d = this.dlg; this.dlg = null; d?.close(); d?.remove(); }

  // ---- first time: what TONE3000 is and how the sign-in works ----
  intro() {
    const b = this.shell('TONE3000');
    b.classList.add('t3kintro');
    b.append(el('h2', '', 'Thousands of free tones, straight to your GP-5'),
      el('p', 't3klead', 'TONE3000 is the largest library of amp captures and cabinet IRs, shared by players around the world. Pick one there and it comes back here, ready to go on the pedal.'));
    const steps = el('ol', 't3ksteps');
    for (const [t, s] of [['Sign in with your email', 'TONE3000 sends a 6-digit code. No password, and no account on this site.'],
      ['Find and hear the tone', 'Browse and listen in TONE3000\'s window. It only shows what the GP-5 can load.'],
      ['Use it on the GP-5', 'The file comes back here: amp captures are converted, IRs are ready at once. Then write it to the pedal.']]) {
      const li = el('li'); li.append(el('b', '', t), el('span', '', s)); steps.append(li);
    }
    b.append(steps, el('p', 't3knote', 'Only NAM A2 captures can be converted for the GP-5; older A1 captures are left out. Each tone keeps its creator\'s name and license.'));
    const go = el('button', 'btn primary', 'Continue to TONE3000'); go.type = 'button';
    const later = el('button', 'btn ghost', 'Not now'); later.type = 'button'; later.onclick = () => this.close();
    go.onclick = () => { try { localStorage.setItem(INTRO, '1'); } catch { /* private mode */ } this.explore(); };
    const row = el('div', 't3kactions'); row.append(later, go); b.append(row); go.focus();
  }

  // ---- TONE3000's catalog in its own window (called from a click, so the window is never blocked) ----
  explore() {
    const run = T.selectTone(this.kind);
    const b = this.shell('TONE3000');
    b.classList.add('t3kwait');
    b.append(el('div', 't3kspin'), el('h2', '', 'Choose a tone in the TONE3000 window'),
      el('p', 't3klead', 'Sign in, listen and pick a tone there. This page waits here and keeps the pedal connected.'));
    const cancel = el('button', 'btn ghost', 'Cancel'); cancel.type = 'button'; cancel.onclick = () => this.close();
    b.append(cancel);
    run.then(r => {
      if (!this.dlg) return;                                   // closed meanwhile
      if (r.toneId) return this.sheet({ toneId: r.toneId });
      if (T.connected()) return this.sheet({ tab: 'favorited', note: 'You closed TONE3000 without choosing a tone. Your favorites are here too.' });
      this.close();
    }).catch(err => this.problem(err.code || 'request_failed', err));
  }

  problem(code, err) {
    const [title, text] = ERRORS[code] || ['TONE3000 did not answer', `Check the internet connection and try again${err?.status ? ` (error ${err.status})` : ''}.`];
    const b = this.shell(title);
    b.classList.add('t3kintro');
    b.append(el('h2', '', title), el('p', 't3klead', text));
    const row = el('div', 't3kactions');
    if (code === 'not_configured' || code === 'download') row.append(link('https://www.tone3000.com', 'btn ghost', 'Open tone3000.com'));
    if (code !== 'not_configured') { const again = el('button', 'btn primary', 'Try again'); again.type = 'button'; again.onclick = () => this.explore(); row.append(again); }
    const ok = el('button', 'btn ghost', 'Close'); ok.type = 'button'; ok.onclick = () => this.close(); row.append(ok);
    b.append(row);
  }

  // ---- the sheet: the chosen tone, or the user's TONE3000 lists ----
  sheet({ toneId = null, tab = toneId ? 'tone' : 'favorited', note = '' } = {}) {
    const b = this.shell('TONE3000');
    const tabs = el('div', 't3ktabs'); tabs.setAttribute('role', 'tablist');
    const pane = el('div', 't3kpane');
    const all = [['tone', 'This tone'], ['favorited', 'Favorites'], ['downloaded', 'Downloaded'], ['trending', 'Trending']].filter(([k]) => k !== 'tone' || toneId);
    const show = k => {
      for (const t of tabs.children) t.setAttribute('aria-selected', String(t.dataset.k === k));
      pane.replaceChildren();
      if (k === 'tone') this.showTone(pane, toneId); else this.showList(pane, k);
    };
    for (const [k, label] of all) { const t = el('button', '', label); t.type = 'button'; t.dataset.k = k; t.setAttribute('role', 'tab'); t.onclick = () => show(k); tabs.append(t); }
    const explore = el('button', 'btn t3kexplore', 'Explore TONE3000'); explore.type = 'button'; explore.onclick = () => this.explore();
    const top = el('div', 't3ktop'); top.append(tabs, explore);
    b.append(top);
    if (note) b.append(el('p', 't3knote', note));
    b.append(pane);
    show(tab);
  }

  async showList(pane, which) {
    pane.append(el('div', 't3kspin'));
    try {
      const tones = await T.library(which, this.kind);
      pane.replaceChildren();
      if (!tones.length) {
        pane.append(el('p', 't3kempty', which === 'favorited' ? 'No favorites the GP-5 can load yet. Favorite tones on TONE3000 and they show up here.'
          : which === 'downloaded' ? 'Nothing downloaded yet that the GP-5 can load.' : 'No trending tone the GP-5 can load right now.'));
        return;
      }
      const grid = el('div', 't3kgrid');
      for (const t of tones) grid.append(this.card(t, () => this.openTone(pane, t.id)));
      pane.append(grid);
    } catch (err) { pane.replaceChildren(this.inlineError(err)); }
  }
  openTone(pane, id) {
    const tabs = this.dlg?.querySelector('.t3ktabs');
    if (tabs && !tabs.querySelector('[data-k="tone"]')) {
      const t = el('button', '', 'This tone'); t.type = 'button'; t.dataset.k = 'tone'; t.setAttribute('role', 'tab');
      t.onclick = () => { for (const x of tabs.children) x.setAttribute('aria-selected', String(x === t)); pane.replaceChildren(); this.showTone(pane, t.dataset.id); };
      tabs.prepend(t);
    }
    const t = tabs?.querySelector('[data-k="tone"]'); if (t) { t.dataset.id = id; t.click(); }
  }

  /** A tone in a list: image, title, creator, gear and format. */
  card(t, onclick) {
    const c = el('button', 't3kcard'); c.type = 'button'; c.onclick = onclick;
    c.append(this.picture(t, 't3kthumb'));
    const info = el('span', 't3kcardinfo');
    info.append(own('b', '', t.title), this.creator(t.user, false), this.badges(t, false));
    c.append(info); return c;
  }
  picture(t, cls) {
    const img = el('img', cls); img.alt = ''; img.loading = 'lazy';
    if (t.images?.[0]) img.src = t.images[0]; else { img.src = 't3k.svg'; img.classList.add('t3knoimg'); }
    return img;
  }
  creator(u, linked = true) {
    const s = el(linked && u?.url ? 'a' : 'span', 't3kcreator');
    if (linked && u?.url) { s.href = u.url; s.target = '_blank'; s.rel = 'noopener'; }
    if (u?.avatar_url) { const a = el('img', 't3kavatar'); a.src = u.avatar_url; a.alt = ''; s.append(a); }
    else s.append(el('span', 't3kavatar t3kinitial', (u?.username || '?').slice(0, 1).toUpperCase()));
    s.append(own('span', '', T.creatorName(u)));
    if (u?.is_verified) { const v = el('span', 't3kverified', '✓'); v.title = 'Verified creator'; s.append(v); }
    return s;
  }
  badges(t, withLicense = true) {
    const row = el('span', 't3kbadges');
    row.append(el('span', 't3kbadge', T.GEAR[t.gear] || t.gear), el('span', 't3kbadge t3kfmt', T.FORMAT[t.format] || t.format));
    if (withLicense && t.license) row.append(el('span', 't3kbadge t3klic', T.LICENSE[t.license] || t.license));
    return row;
  }

  /** The chosen tone: picture, title, creator, gear, format, license, description and its usable models. */
  async showTone(pane, id) {
    pane.append(el('div', 't3kspin'));
    let tone, models;
    try { tone = await T.getTone(id); models = tone.format === 'ir' || tone.format === 'nam' ? await T.compatibleModels(tone) : []; }
    catch (err) { pane.replaceChildren(this.inlineError(err)); return; }
    pane.replaceChildren();
    const hero = el('div', 't3khero');
    hero.append(this.picture(tone, 't3kpic'));
    const info = el('div', 't3kinfo');
    info.append(own('h2', 't3ktitle', tone.title), this.creator(tone.user), this.badges(tone));
    const stats = el('div', 't3kstats');
    stats.append(el('span', '', `↓ ${count(tone.downloads_count)}`), el('span', '', `★ ${count(tone.favorites_count)}`), link(tone.url, 't3kview', 'View on TONE3000 ↗'));
    info.append(stats); hero.append(info); pane.append(hero);
    if (tone.description) {
      const d = own('p', 't3kdesc', tone.description);
      pane.append(d);
      if (tone.description.length > 220) { const more = el('button', 't3kmore', 'More'); more.type = 'button'; more.onclick = () => { d.classList.toggle('open'); more.textContent = d.classList.contains('open') ? 'Less' : 'More'; }; pane.append(more); }
    }
    const kindOf = tone.format === 'ir' ? 'cabs' : 'amps';
    if (kindOf !== this.kind) this.kind = kindOf;              // a favorite of the other kind goes to its own page
    const head = el('div', 't3kmodelshead');
    head.append(el('h3', '', kindOf === 'cabs' ? 'Impulse responses' : 'Captures the GP-5 can convert'), el('span', 't3kcount', String(models.length)));
    pane.append(head);
    if (!models.length) {
      pane.append(el('p', 't3kempty', tone.format === 'nam' ? 'This tone only has older NAM A1 captures, which the GP-5 cannot convert yet. Choose another tone.' : 'This tone has nothing the GP-5 can load.'));
      const again = el('button', 'btn primary', 'Choose another tone'); again.type = 'button'; again.onclick = () => this.explore(); pane.append(again);
      return;
    }
    const list = el('div', 't3kmodels');
    for (const m of models) {
      const row = el('div', 't3kmodel');
      const name = el('span', 't3kmname'); name.append(own('b', '', m.name));
      if (m.size) name.append(el('span', 't3kbadge', m.size));
      const use = el('button', 'btn primary small', kindOf === 'cabs' ? 'Use this IR' : 'Use this capture'); use.type = 'button';
      use.onclick = () => this.use(tone, m, models.length > 1, use);
      row.append(name, use); list.append(row);
    }
    pane.append(list);
  }

  async use(tone, model, several, button) {
    for (const b of this.dlg?.querySelectorAll('.t3kmodel button') || []) b.disabled = true;
    button.textContent = 'Downloading…';
    try {
      const file = await T.download(model, tone);
      const credit = { title: tone.title, creator: T.creatorName(tone.user), url: tone.url, license: T.LICENSE[tone.license] || tone.license || '' };
      const kind = tone.format === 'ir' ? 'cabs' : 'amps';
      this.close();
      this.hooks.take(kind, file, credit, T.pedalName(tone, model, several));
    } catch (err) {
      if (err?.code === 'not_connected' || err?.code === 'rate_limited') return this.problem(err.code, err);
      const b = this.shell('TONE3000'); b.classList.add('t3kintro');
      b.append(el('h2', '', ERRORS.download[0]), el('p', 't3klead', ERRORS.download[1]));
      const row = el('div', 't3kactions'); row.append(link(tone.url, 'btn primary', 'Open the tone on TONE3000'));
      const ok = el('button', 'btn ghost', 'Close'); ok.type = 'button'; ok.onclick = () => this.close(); row.append(ok); b.append(row);
    }
  }
  inlineError(err) {
    const [title, text] = ERRORS[err?.code] || ['TONE3000 did not answer', 'Check the internet connection and try again.'];
    const box = el('div', 't3kerror'); box.append(el('b', '', title), el('span', '', text));
    if (err?.code === 'not_connected') { const b = el('button', 'btn primary small', 'Sign in again'); b.type = 'button'; b.onclick = () => this.explore(); box.append(b); }
    return box;
  }
}
