// ==UserScript==
// @name         YouPlayer
// @namespace    https://github.com/Kamyto/Userscripts
// @version      1.8.1
// @description  Replaces custom site video players with one clean player: full-width progress bar, controls in round pills and keyboard shortcuts. Off until you enable it for a site, from the Tampermonkey menu or with Alt+N.
// @author       Kamyto
// @license      MIT
// @homepageURL  https://github.com/Kamyto/Userscripts
// @supportURL   https://github.com/Kamyto/Userscripts/issues
// @updateURL    https://raw.githubusercontent.com/Kamyto/Userscripts/main/youplayer.user.js
// @downloadURL  https://raw.githubusercontent.com/Kamyto/Userscripts/main/youplayer.user.js
// @icon         https://raw.githubusercontent.com/Kamyto/Userscripts/main/icons/youplayer.png?v=2
// @match        *://*/*
// @exclude      *://youtube.com/*
// @exclude      *://*.youtube.com/*
// @exclude      *://twitch.tv/*
// @exclude      *://*.twitch.tv/*
// @exclude      *://*.netflix.com/*
// @exclude      *://*.disneyplus.com/*
// @exclude      *://*.primevideo.com/*
// @exclude      *://*.amazon.*/gp/video/*
// @exclude      *://tv.apple.com/*
// @exclude      *://*.paramountplus.com/*
// @exclude      *://*.nowtv.it/*
// @exclude      *://*.dazn.com/*
// @exclude      *://*.crunchyroll.com/*
// @run-at       document-start
// @grant        unsafeWindow
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// ==/UserScript==

/*
 * On/off  it starts off everywhere: "Enable on this site" in the Tampermonkey menu, or Alt+N, turns it on for the whole site
 *         (remembered, subdomains and embedded players included). The same entry, Alt+N or the gear menu turn it off again.
 *         The entry is there only while the page has a video this player can take over; without one, Alt+N turns nothing on.
 *         Social posts embedded in other sites keep their own controls (see SOCIAL).
 * Mouse   click = play/pause, double click = full screen, wheel over the volume or the speed slider changes them
 *         right click: no browser menu (its "Show all controls" would bring them back); Shift+right click opens it
 * Keys    (pointer over the video, after clicking it, or the only video on the page while it's on screen)
 *         Space/K play-pause · J/L -10/+10 s · ←/→ -5/+5 s (shown on that side, quick presses add up) · ↑/↓ volume · M mute
 *         0-9 jump to 0-90% · F full screen · Z theatre · I picture-in-picture · C subtitles · < > speed · Esc close panel / menu
 * Theatre only in full screen: the black bars are cropped away and the picture fills the screen, e.g. a film on a 21:9 screen;
 *         it stays chosen for the next full screen until the page is reloaded
 * Centre  a big play button (dark circle, blue triangle) until the video has played once, and a replay button at its end;
 *         a loading ring while it waits for data
 * Gear    a list with the current values: turn off on this site, picture-in-picture, download (plain video files), info, audio language, subtitles,
 *         speed and quality; download, audio, subtitles and quality only when the video or the site's player allows them.
 *         Each opens its own page. Hovering the progress bar shows the time there.
 *         Click the time: elapsed / remaining; in a live stream: back to the live point.
 *         On plain video files the progress bar also shows a small preview of the picture.
 * Ads     while the site shows an ad over the video, this player steps aside and gives the site's controls back
 */

(() => {
  'use strict';

  const ACCENT = '#00b4ff';
  const EASE = 'cubic-bezier(.33,1,.68,1)'; // every animation: smooth ease-out (cubic), no overshoot
  const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  const MIN_W = 200, MIN_H = 110, RATIO = 0.6, BAR_H = 80, TICK = 250, SITES = 'sites', MSG = '__nvp';
  const GRID = [0.03, 0.2, 0.5, 0.8, 0.97]; // hit-test points over the video (fractions of width/height)
  const BLOCK = ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'contextmenu'];
  const ATTRS = ['controls', 'disablepictureinpicture'];
  const KEEP = 'nvp-layer,[data-nijilucid-overlay-host],[data-nijilucid-overlay-canvas-host],.vsc-controller'; // ours + extension overlays
  const FS_WAIT = 5000; // full screen waits this long (ms) for the next video when the site replaces the element
  const MO_OPTS = { childList: true, subtree: true, attributeFilter: ['class', 'src', ...ATTRS] };
  const CSS = `video.nvp{pointer-events:auto!important;cursor:auto!important}video.nvp.nvp-idle{cursor:none!important}
    video.nvp.nvp-fill{object-fit:contain!important;object-view-box:var(--nvp-vb)}
    .nvp-fs{inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;
      margin:0!important;padding:0!important;border:0!important;background:#000!important;object-fit:contain!important;
      transform:none!important;opacity:1!important}.nvp-fs::backdrop{background:#000}`;

  const SOCIAL = /(^|\.)((tiktok|instagram|facebook|threads|twitter|reddit|snapchat|pinterest|linkedin|tumblr|douyin)\.[a-z.]{2,6}|x\.com|bsky\.app|vk\.com|9gag\.com)$/;
  const page = unsafeWindow; // the page's own window: the script's one is a wrapper
  const isTop = page === page.top, social = SOCIAL.test(location.hostname);
  let on = false, fill = false, carry = 0, frameZoom = 1, pageZoom = 1, linked = isTop, timer = 0, ui = null, msgL = null, dirty = true, waiting = false, found = null;
  let hoverV = null, engaged = null, fsV = null, dragT = null, lastSeek = 0; // fsV: the video in full screen
  let away = false; // the browser window is not the active one
  let eatClick = false; // the click that closes the menu must not also play/pause
  const roots = new Set();       // WeakRefs to page shadow roots
  const videos = new Set();      // videos driven by this player
  const orig = new WeakMap();    // video -> original attributes
  const lastSub = new WeakMap(); // video -> last subtitle track used
  const hlsOf = new WeakMap();   // video -> hls.js instance playing into it (quality list)
  const fillAnim = new WeakMap(); // video -> running crop animation (theatre)
  const fpsOf = new WeakMap();   // video -> frame rate measurement
  const inAd = new Set();        // videos with an ad over them: the site's own player is in charge
  const byUs = new WeakSet();    // videos paused from this player
  const known = new WeakSet();   // shadow roots already tracked
  const hidden = new Map();      // site overlay -> original inline styles
  const lifted = new Set();      // subtitle cues moved up above the controls
  const started = new WeakSet(); // videos that have played at least once
  const langs = new Map();       // language code -> name
  const skip = { dir: 0, n: 0, at: 0 }; // arrow-key seeks adding up

  // The sites where the player is on, by main domain: www.example.com and video.example.com are both example.com.
  const here = location.hostname || location.protocol; // local files have no host name
  const covers = (site) => here === site || here.endsWith('.' + site);
  function mainDomain() { // the shortest domain the browser accepts a cookie for (removed at once): it knows .co.uk, github.io...
    const parts = here.split('.');
    for (let i = parts.length - 2; i > 0; i--) {
      const d = parts.slice(i).join('.');
      try {
        document.cookie = `nvp=1;domain=${d}`;
        if (!/(^|; )nvp=1/.test(document.cookie)) continue;
        document.cookie = `nvp=;domain=${d};max-age=0`;
        return d;
      } catch {}
    }
    return here.replace(/^www\./, '');
  }
  function remember() {
    const others = GM_getValue(SITES, []).filter((site) => !covers(site));
    GM_setValue(SITES, on ? [...others, mainDomain()] : others);
  }
  if (isTop) {
    on = GM_getValue(SITES, []).some(covers);
    try { // up to 1.7 the choice was in the site's own storage: '0' = turned on by hand
      const old = localStorage.getItem('nvp-off');
      if (old != null) localStorage.removeItem('nvp-off');
      if (old === '0' && !on) { on = true; remember(); }
    } catch {}
  }

  // hls.js loaded as a global script: remember which video each instance plays into.
  try {
    let Hls;
    Object.defineProperty(page, 'Hls', {
      configurable: true,
      get: () => Hls,
      set(H) {
        Hls = H;
        const proto = H?.prototype, attachMedia = proto?.attachMedia;
        if (attachMedia && !attachMedia.nvp) {
          proto.attachMedia = function (media) { hlsOf.set(media, this); return attachMedia.call(this, media); };
          proto.attachMedia.nvp = true;
        }
      },
    });
  } catch {}

  // ----------------------------------------------------------------- helpers
  const parentEl = (n) => n.parentElement || n.getRootNode().host;
  const area = (r) => r.width * r.height;
  const clamp = (x, lo, hi) => Math.min(Math.max(x, lo), hi);
  const overlap = (a, b) => { // share of `a` lying on `b`
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return w > 0 && h > 0 && area(a) ? (w * h) / area(a) : 0;
  };
  const inView = (r) => r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  const put = (el, text) => el.textContent !== text && (el.textContent = text); // written only when it changes
  const flags = (el, o) => { for (const c in o) el.classList.toggle(c, !!o[c]); };
  const ours = (v) => videos.has(v) && !inAd.has(v);
  const vidIn = (path) => { // the video in an event's path; our centre button counts as its video
    for (const n of path) if (ours(n)) return n;
    for (const [v, c] of centers) if (path.includes(c.host) && ours(v)) return v;
  };
  const isStream = (v) => v.srcObject instanceof MediaStream; // video calls, webcams
  const later = () => on && !timer && (timer = setTimeout(scan, 250));
  const consume = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  const pop = (el, show) => { try { el.togglePopover(show); } catch {} };
  const raise = (el) => { pop(el, false); pop(el, true); }; // move to the top of the top layer
  const float = (host) => { // into the top layer
    if (!host.isConnected) document.documentElement.append(host);
    if (!host.matches(':popover-open')) pop(host, true);
  };
  const isOpen = () => !!ui?.menu.classList.contains('open');
  // The part of the video the progress bar covers, in seconds: the whole file or, live, what can still be watched.
  function span(v) {
    try {
      const h = hlsOf.get(v), d = h?.latestLevelDetails || h?.levels?.[h.currentLevel]?.details; // hls.js may report a live stream as finite
      if (d?.live) { const a = d.fragmentStart ?? d.fragments[0].start, b = d.edge; if (b > a) return { a, b, live: true }; }
    } catch {}
    const s = v.seekable, n = s.length;
    return isFinite(v.duration) ? { a: 0, b: v.duration, live: false } : { a: n ? s.start(0) : 0, b: n ? s.end(n - 1) : 0, live: v.duration === Infinity };
  }
  const livePoint = (v, sp) => hlsOf.get(v)?.liveSyncPosition ?? Math.max(sp.a, sp.b - 5); // a little before the very end, or it stalls
  const isBehind = (v, sp, t) => sp.live && livePoint(v, sp) - t > 15;
  const subs = (v) => [...v.textTracks].filter((t) => t.kind === 'subtitles' || t.kind === 'captions');
  const rate = (r) => +r.toFixed(2) + 'x';
  // Quality names: 8K 4K 2K FHD (1080p) HD (720p) SD (480p) LD (below). Counted like YouTube: the short side, or the
  // 16:9 height of the long side if larger (a 1920×800 film is 1080p), with 5% slack (1920×1072 is still 1080p).
  const TIERS = [[4320, '8K'], [2160, '4K'], [1440, '2K'], [1080, 'FHD'], [720, 'HD'], [480, 'SD'], [0, 'LD']];
  const qTier = (h, w) => {
    const p = Math.round(Math.max(Math.min(h, w || h), Math.max(h, w || 0) * 9 / 16)), [t, n] = TIERS.find(([t]) => p >= t * 0.95);
    return { n, p: Math.max(p, t) };
  };
  const qName = (h, w) => qTier(h, w).n;
  const lines = (s) => +(/^\s*(\d{3,4})(?!\d)/.exec(s)?.[1] || 0); // "1080p" -> 1080
  const langName = (c) => {
    if (c && !langs.has(c)) {
      try { const n = new Intl.DisplayNames([navigator.language], { type: 'language' }).of(c); langs.set(c, n[0].toUpperCase() + n.slice(1)); }
      catch { langs.set(c, ''); }
    }
    return langs.get(c) || '';
  };
  const fmt = (s) => {
    s = Math.max(0, Math.floor(s || 0));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
  };
  const isTyping = (e) => {
    const t = e.composedPath()[0];
    return t?.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t?.tagName) || (t?.tagName === 'INPUT' && !/^(range|checkbox|radio|button|submit)$/.test(t.type));
  };

  // Rescan on DOM changes; while no video is managed, only changes involving a <video> count. Busy pages change all the
  // time: text alone and the addresses of images never count (they can't put anything over a video), and new elements or
  // classes wait for the next round (1 s) unless they are a video or on or around one of ours (a player showing its controls).
  const touchesVideo = (m) => m.target.nodeName === 'VIDEO' ||
    [...m.addedNodes].some((n) => n.nodeName === 'VIDEO' || n.querySelector?.('video') || n.shadowRoot?.querySelector('video'));
  let around = null; // ancestors of our videos, and their players (a video's grandparent); made again when needed
  const near = (t) => {
    if (!around) {
      around = { anc: new Set(), box: new Set() };
      for (const v of videos) { for (let n = v; n; n = parentEl(n)) around.anc.add(n); around.box.add(v.parentElement?.parentElement); }
    }
    if (around.anc.has(t)) return true;
    for (let n = t; n; n = n.parentNode) if (around.box.has(n)) return true;
    return false;
  };
  const mine = new Set(); // videos whose class we just changed ourselves (the hidden cursor): not a page change
  const mo = new MutationObserver((ms) => {
    if (!on) return void (found = null); // off: only the search for videos, once a second (see offer)
    let nodes = false, now = false, any = false;
    for (const m of ms) {
      const t = m.target;
      if (m.type === 'childList') {
        if (![...m.addedNodes, ...m.removedNodes].some((n) => n.nodeType === 1)) continue; // just text
        nodes = any = true;
        now ||= touchesVideo(m) || (t !== document.body && t !== document.documentElement && near(t));
      } else if (m.attributeName === 'class') { any = true; now ||= !mine.has(t) && near(t); }
      else if (/^(VIDEO|SOURCE)$/.test(t.nodeName)) now = any = true;
    }
    mine.clear();
    if (nodes) found = around = null; // look for videos again
    if (!any || (!videos.size && !ms.some(touchesVideo))) return;
    dirty = true;
    if (now) { later(); wake(); }
  });
  const cursor = (v, hide) => { if (v.classList.contains('nvp-idle') !== hide) { mine.add(v); v.classList.toggle('nvp-idle', hide); } };
  const changed = () => { dirty = true; later(); }; // the page changed: look again for videos and overlays

  // Track shadow roots (open and closed) to find videos inside web components.
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (init) {
    const root = attach.call(this, init);
    track(root);
    return root;
  };
  function track(root) {
    if (known.has(root)) return;
    known.add(root);
    roots.add(new WeakRef(root));
    mo.observe(root, MO_OPTS);
  }
  // Shadow roots written in the page's HTML never go through attachShadow: look for them once the page is read.
  function findRoots(from) {
    for (const el of from.querySelectorAll('*')) {
      const root = el.localName !== 'nvp-layer' && el.shadowRoot;
      if (root) { track(root); findRoots(root); }
    }
  }

  // Style sheets shared by everything that uses them; unlike <style> tags, a strict site policy (CSP) doesn't block them.
  const sheets = new Map(); // css -> CSSStyleSheet
  function sheetOf(css) {
    if (!sheets.has(css)) { const s = new CSSStyleSheet(); s.replaceSync(css); sheets.set(css, s); }
    return sheets.get(css);
  }

  function addStyle(root) {
    try {
      const sheet = sheetOf(CSS);
      if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    } catch {}
  }

  // ------------------------------------------------------------------ videos
  function collect() { // every <video>, shadow roots included; kept until nodes are added or removed
    if (found) return found;
    found = [...document.querySelectorAll('video')];
    for (const ref of roots) {
      const r = ref.deref();
      if (!r) roots.delete(ref);
      else if (r.host.isConnected) found.push(...r.querySelectorAll('video'));
    }
    return found;
  }

  const eligible = (v) => { // skip small previews, live camera streams, decorative background loops and ads
    const r = v.getBoundingClientRect();
    return r.width >= MIN_W && r.height >= MIN_H && !isStream(v) && !(v.loop && v.muted && v.autoplay && !v.controls) &&
      !(v.title === 'Advertisement' || v.parentElement?.querySelector(`:scope>${AD_FRAME}`));
  };

  function fix(v) {
    if (v.controls) v.controls = false; // our controls replace the browser's controls
    if (v.hasAttribute('disablepictureinpicture')) v.removeAttribute('disablepictureinpicture');
    if (!v.classList.contains('nvp')) v.classList.add('nvp');
    fitFill(v);
    if (v.style.getPropertyPriority('cursor')) v.style.removeProperty('cursor'); // inline !important beats our CSS
  }

  function manage(v) {
    if (!orig.has(v)) orig.set(v, ATTRS.map((a) => v.getAttribute(a)));
    videos.add(v);
    around = null;
    if (!v.paused || v.played.length) started.add(v); // already playing or played before we took over
    addStyle(v.getRootNode());
    fix(v);
    if (carry) { carry = 0; if (document.fullscreenElement) lift(v, true); } // the next episode: stay in full screen
    syncCenter(v);
  }

  function release(v, off) { // off: the player is being turned off
    const replaced = !off && !v.isConnected && (fsV === v || adBack === v);
    videos.delete(v);
    inAd.delete(v);
    if (adBack === v) adBack = null;
    around = null;
    if (fsV === v) lift(v, false);
    if (replaced) carry = Date.now() + FS_WAIT; // the site may be about to add another <video>
    else if (off) document.exitFullscreen().catch(() => {});
    if (hoverV === v) hoverV = null;
    if (engaged === v) engaged = null;
    if (ui?.v === v) { endDrag(); hideUI(true); freePreview(); ui.ro.disconnect(); ui.v = null; }
    fillAnim.get(v)?.cancel();
    v.classList.remove('nvp', 'nvp-idle', 'nvp-fill');
    v.style.removeProperty('--nvp-vb');
    orig.get(v).forEach((val, i) => (val === null ? v.removeAttribute(ATTRS[i]) : v.setAttribute(ATTRS[i], val)));
    const c = centers.get(v);
    if (c) { clearTimeout(c.t); c.host.remove(); centers.delete(v); }
  }

  // ---------------------------------------------------------------- overlays
  function hide(el) {
    if (!el.style) return;
    if (!hidden.has(el)) hidden.set(el, ['visibility', 'pointer-events'].map((p) => [p, el.style.getPropertyValue(p), el.style.getPropertyPriority(p)]));
    el.style.setProperty('visibility', 'hidden', 'important');
    el.style.setProperty('pointer-events', 'none', 'important');
  }

  function unhide(el) {
    for (const [p, val, prio] of hidden.get(el)) val ? el.style.setProperty(p, val, prio) : el.style.removeProperty(p);
    hidden.delete(el);
  }

  // Highest ancestor of `el` that lies on the video, stopping at the video's own ancestors.
  // Fixed/sticky elements are page chrome (headers, banners); our layers and extension overlays are left alone too.
  function overlayRoot(el, vr, anc) {
    let found = null;
    for (let n = el; n && !anc.has(n); n = parentEl(n)) {
      if (n.matches(KEEP) || /fixed|sticky/.test(getComputedStyle(n).position)) return null;
      if (overlap(n.getBoundingClientRect(), vr) >= RATIO) found = n;
    }
    return found;
  }

  // Ads: Google's ad frame over a video the site has paused, a player that says it is showing an ad, or a visible
  // "skip ad" button. Meanwhile the site's own controls come back (the ad must be visible, and so must its button).
  const AD_FRAME = 'iframe[src*="imasdk.googleapis.com"]', AD_STATE = '.jw-flag-ads,.vjs-ad-playing', AD_SKIP = '[class*="skip" i]';
  const SKIP_NAME = /(?:^|[^A-Za-z]|[a-z](?=[AS]))(?:[Ss]kip[-_]?[Aa]ds?|[Aa]ds?[-_]?[Ss]kip)(?![a-z])/; // skip-ad, adSkipButton...
  let adBack = null; // the video to put back in full screen after the ad
  const shown = (el) => { // visible for the site: what we hid ourselves is given back first (sweep hides it again if there's no ad)
    if (!el.checkVisibility()) return false;
    for (let n = el; n; n = parentEl(n)) if (hidden.has(n)) unhide(n);
    return el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  };
  function adOver(v) {
    if (v.closest(AD_STATE)) return true;
    const lifted = fsV === v, vr = v.getBoundingClientRect(), root = v.getRootNode();
    let box = v.parentElement; // the site's player: the ancestors about as big as the video
    if (!box) return false;
    for (let n = box, i = 0; n && i < 6 && n !== document.body; n = n.parentElement, i++) {
      if (lifted ? i > 2 : area(n.getBoundingClientRect()) > area(vr) * 1.3) break;
      box = n;
    }
    for (const el of box.querySelectorAll(AD_SKIP)) if (SKIP_NAME.test(el.getAttribute('class')) && shown(el)) return true;
    if (!v.paused || byUs.has(v)) return false;
    for (const el of root.querySelectorAll(AD_FRAME)) {
      const r = el.getBoundingClientRect();
      if (r.width < MIN_W || r.height < MIN_H || (!lifted && overlap(vr, r) < RATIO) || !shown(el)) continue;
      if (lifted) return true;
      const st = (root.elementsFromPoint ? root : document).elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2), i = st.indexOf(el);
      if (i < 0 || i < st.indexOf(v)) return true; // off screen, or above the video
    }
    return false;
  }
  function setAd(v, ad) {
    if (inAd.has(v) === ad) return;
    if (ad) {
      inAd.add(v);
      if (fsV === v) { lift(v, false); adBack = v; } // the page itself stays full screen, with the site's player in it
      if (hoverV === v) hoverV = null;
      if (ui?.v === v) hideUI();
      cursor(v, false);
      const r = v.getBoundingClientRect();
      for (const el of [...hidden.keys()]) if (overlap(el.getBoundingClientRect(), r) > 0) unhide(el);
    } else {
      inAd.delete(v);
      if (adBack === v) { adBack = null; if (document.fullscreenElement) lift(v, true); }
    }
    syncCenter(v);
  }

  function sweep(v, anc) {
    const vr = v.getBoundingClientRect();
    if (vr.width < 2 || vr.height < 2 || !inView(vr)) return;
    setAd(v, adOver(v));
    if (inAd.has(v)) return;
    const root = v.getRootNode(), finder = root.elementsFromPoint ? root : document, memo = new Map();
    for (const fx of GRID) for (const fy of GRID) {
      const x = vr.left + vr.width * fx, y = vr.top + vr.height * fy;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      const stack = finder.elementsFromPoint(x, y);
      for (let i = 0, end = stack.indexOf(v); i < end; i++) {
        const el = stack[i];
        if (!memo.has(el)) memo.set(el, overlayRoot(el, vr, anc));
        const ov = memo.get(el);
        if (ov) { hide(ov); if (ov !== el) hide(el); } // `el` too, in case it overrides visibility
      }
    }
  }

  // -------------------------------------------------------------------- scan
  function scan() {
    clearTimeout(timer);
    timer = 0;
    if (!on || document.hidden) return;
    addStyle(document);
    pageZoom = document.documentElement.currentCSSZoom || 1; // read once a second: reading it makes the browser recompute styles
    for (const v of [...videos]) if (!v.isConnected || isStream(v)) release(v);
    waiting = false; // a video still too small to take over: keep checking it
    for (const v of collect()) {
      if (videos.has(v)) fix(v);
      else if (eligible(v)) { manage(v); dirty = true; }
      else waiting ||= !isStream(v);
    }
    if (carry && Date.now() > carry) { // no next video: leave full screen
      carry = 0;
      document.exitFullscreen().catch(() => {});
    }
    placeCenters();
    if (inAd.size || document.querySelector(AD_FRAME)) dirty = true; // ads come and go without the page changing
    if (!dirty) return; // site overlays: only after the page changed (DOM, size, full screen) or the controls appeared
    dirty = false;
    const anc = new Set(); // every ancestor of every managed video
    for (const v of videos) for (let n = v; n; n = parentEl(n)) anc.add(n);
    videos.forEach((v) => sweep(v, anc));
    // Give back elements that were removed or no longer touch any video.
    const rects = [...videos].map((v) => v.getBoundingClientRect());
    for (const el of [...hidden.keys()]) {
      if (!el.isConnected) hidden.delete(el);
      else if (!rects.some((r) => overlap(el.getBoundingClientRect(), r) > 0)) unhide(el);
    }
  }

  // ------------------------------------------------------------------ layers
  // The controls and the messages live in the top layer (popover): above any site element, full screen included.
  const DARK_BG = 'background:rgba(0,0,0,.3)', FONT = 'nvp Roboto,Roboto,Arial,Helvetica,sans-serif';

  // Roboto, as on YouTube: few PCs have it, so a small copy (text and accents, 400-900) comes with the script. Loaded from
  // memory with the first layer, so a strict site policy (CSP) doesn't block it.
  let fontIn = false;
  function addFont() {
    if (fontIn) return;
    fontIn = true;
    try { document.fonts.add(new FontFace('nvp Roboto', Uint8Array.from(atob(ROBOTO), (c) => c.charCodeAt(0)), { weight: '400 900' })); } catch {}
  }

  // Puts a layer over a rectangle of the page (true if it moved). Layers keep their size when the page zooms its <html>
  // (CSS zoom) or when the parent page zooms this frame (seen as a smaller pixel ratio than the top page's).
  function place(l, x, y, w, h) {
    const zoom = 1 / (pageZoom * frameZoom), pos = [zoom, x, y, w, h].join();
    if (l.pos === pos) return false;
    l.pos = pos;
    const [tx, ty, width, height] = [x, y, w, h].map((n) => (Math.round(n * devicePixelRatio) / devicePixelRatio) * frameZoom + 'px'); // whole pixels: sharp text
    Object.assign(l.host.style, { zoom, translate: `${tx} ${ty}`, width, height });
    return true;
  }

  // Turns our own markup into elements. Not innerHTML: sites with Trusted Types refuse it, and the player would not appear.
  const TOKEN = /<(\/?)([\w-]+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*(\/?)>|[^<]+/g, SVG_NS = 'http://www.w3.org/2000/svg';
  function build(into, html) {
    into.replaceChildren();
    let at = into;
    for (const [all, close, tag, attrs, single] of html.matchAll(TOKEN)) {
      if (!tag) { if (all.trim()) at.append(all); continue; }
      if (close) { at = at.parentNode; continue; }
      const el = tag === 'svg' || at.namespaceURI === SVG_NS ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
      for (const [, k, val = ''] of attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) k === 'style' ? (el.style.cssText = val) : el.setAttribute(k, val);
      at.append(el);
      if (!single && tag !== 'input') at = el;
    }
  }

  function layer(css, html) {
    const host = document.createElement('nvp-layer');
    host.popover = 'manual';
    host.style.cssText = 'position:fixed;inset:0 auto auto 0;margin:0;border:0;padding:0;background:none;overflow:visible;color:#fff;pointer-events:none';
    addFont();
    const root = attach.call(host, { mode: 'open' }); // unpatched: our own changes don't trigger rescans
    root.adoptedStyleSheets = [sheetOf(css)];
    build(root, html);
    return { host, root };
  }

  const MSG_CSS = `.b{position:absolute;display:flex;align-items:center;gap:12px;height:40px;padding:0 16px;border-radius:20px;background:rgba(0,0,0,.6);color:#fff;
      font:500 14px/1.3 ${FONT};white-space:nowrap;
      opacity:0;scale:.94;transition:opacity .25s ${EASE},scale .25s ${EASE}}
    .c{top:10%;left:50%;translate:-50% 0}
    .s i{position:relative;width:40px;height:24px;border-radius:12px;background:rgba(255,255,255,.25);transition:background .2s ${EASE}} /* player on/off: a switch */
    .s i::after{content:'';position:absolute;left:2px;top:2px;width:20px;height:20px;border-radius:50%;background:#ddd;transition:transform .2s ${EASE},background .2s ${EASE}}
    .act i{background:${ACCENT}}.act i::after{background:#fff;transform:translateX(16px)}
    kbd{box-sizing:border-box;min-width:20px;height:20px;padding:0 5px;border:1px solid rgba(255,255,255,.3);border-radius:4px;font:500 12px/18px ${FONT};text-align:center}kbd+kbd{margin-left:-8px}.s:not(.off) kbd{display:none}
    .l,.r{top:50%;translate:0 -50%;gap:20px;padding:0;background:none;
      color:#fff;font:500 24px/1 ${FONT};text-shadow:0 0 2px #000}
    .l{left:48px}.r{right:48px;flex-direction:row-reverse} /* seeks: as on YouTube, "+ 5 >" on the side, no bubble */
    .on{opacity:1;scale:1}@starting-style{.on{opacity:0;scale:.94}}
    svg{width:22px;height:24px;fill:none;stroke:#fff;stroke-width:4;stroke-linecap:round;filter:drop-shadow(0 0 1px rgba(0,0,0,.8))}
    .l svg{scale:-1 1}.bump svg{animation:nudge .35s ease-in-out}.l.bump svg{animation-name:nudgeL} /* the arrow nudges on every press */
    @keyframes nudge{40%{translate:3px}}@keyframes nudgeL{40%{translate:-3px}}`;
  const ARROWS = '<svg viewBox="0 0 22 32"><path d="M4 4L16 16L4 28"/></svg>';

  // Short messages over the video: at the top centre, on one side ('l'/'r') for the arrow-key seeks, or the on/off switch ('s').
  function msg(anchor, text, side = 'c', ms = 900) {
    msgL ||= layer(MSG_CSS, ['c', 'l', 'r'].map((k) => `<div class="b ${k}">${k === 'c' ? '' : ARROWS}<span></span></div>`).join('') +
      '<div class="b c s"><span></span><i></i><kbd>Alt</kbd><kbd>N</kbd></div>');
    const { host, root } = msgL, r = anchor.getBoundingClientRect(), top = Math.max(r.top, 0), box = root.querySelector('.' + side), all = root.querySelectorAll('.b');
    place(msgL, r.left, top, r.width, Math.max(Math.min(r.bottom, innerHeight) - top, 0));
    all.forEach((b) => b !== box && b.classList.remove('on')); // one at a time
    put(box.querySelector('span'), text);
    box.classList.remove('bump');
    box.offsetWidth; // restart the nudge on every message
    box.classList.add('on', 'bump');
    float(host);
    clearTimeout(box.t);
    box.t = setTimeout(() => { // fade out, and leave the top layer once nothing is shown
      box.classList.remove('on');
      setTimeout(() => root.querySelector('.on') || pop(host, false), 250);
    }, Math.max(ms, text.length * 70)); // long enough to read
    return box;
  }

  // ------------------------------------------------------------------ centre
  // Over each video: a big play button until it has played once (the site's own button is hidden with its player),
  // and a loading ring while it waits for data (only for waits longer than 0.4 s, so it doesn't flicker).
  // Clicks and hovering on it count as on the video (see vidIn). The triangle sits halfway between its box centre
  // (looks shifted left) and its centroid (looks shifted right).
  const centers = new Map(); // video -> { host, root, big, ring, t, since, pos }
  const CENTER_CSS = `.w{position:absolute;inset:0;display:grid;place-items:center;container-type:size;--c:${ACCENT}}
    .w>*{grid-area:1/1;display:grid;place-items:center;width:clamp(32px,16cqmin,64px);aspect-ratio:1;filter:drop-shadow(0 2px 10px rgba(0,0,0,.5));
      opacity:0;scale:.85;transition:opacity .25s ${EASE},scale .3s ${EASE},background .2s ${EASE};pointer-events:none}
    .w>.on{opacity:1;scale:1}.big.on{pointer-events:auto;cursor:pointer}.big.on:hover{scale:1.08}.big.on:active{scale:.96}
    svg{width:100%;height:100%;fill:#fff;overflow:visible}
    .big{position:relative;box-sizing:border-box;border-radius:50%;filter:none;${DARK_BG}}
    .big svg{position:absolute;left:50%;top:50%;translate:-50% -50%;width:clamp(32px,16cqmin,64px);height:clamp(32px,16cqmin,64px)}
    .big:hover{background:rgba(0,0,0,.45)}
    .big path{fill:var(--c);stroke:var(--c);stroke-width:5;stroke-linejoin:round} /* thick round stroke = soft corners */
    .big .re{fill:none;stroke-width:4.5;stroke-linecap:round}.big .rh{stroke-width:3}.re,.rh,.replay .pl{display:none}.replay .re,.replay .rh{display:inline}
    .ring svg{width:80%;height:80%;fill:none;stroke:#fff;stroke-width:2.4;stroke-linecap:round;animation:spin .9s linear infinite}
    .ring circle:first-child{opacity:.25}.ring circle+circle{stroke-dasharray:30 100}@keyframes spin{to{rotate:360deg}}`;

  function syncCenter(v) {
    const on = ours(v), replay = on && v.ended, big = on && v.paused && (!started.has(v) || replay);
    const wait = on && (v.seeking || (!v.paused && v.readyState < 3));
    let c = centers.get(v);
    if (!c) {
      if (!(big || wait) || !inView(v.getBoundingClientRect())) return; // made when its video comes on screen (see placeCenters)
      c = layer(CENTER_CSS, '<div class="w"><div class="big" aria-label="Play"><svg viewBox="0 0 64 64"><path class="pl" d="M24.3 21.5L42.8 32L24.3 42.5Z"/>' +
        '<path class="re" d="M32 20.5A12.5 12.5 0 1 1 22.6 24.3"/><path class="rh" d="M34 15L26.5 20.5L34 26Z"/></svg></div>' +
        '<div class="ring"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="9" pathLength="100"/></svg></div></div>');
      [c.big, c.ring] = ['.big', '.ring'].map((s) => c.root.querySelector(s));
      for (const t of BLOCK) c.host.addEventListener(t, guard);
      centers.set(v, c);
    }
    clearTimeout(c.t);
    c.since = wait ? c.since || Date.now() : 0;
    const ring = wait && Date.now() - c.since >= 400;
    if (wait && !ring) c.t = setTimeout(() => syncCenter(v), 400 - (Date.now() - c.since));
    c.big.classList.toggle('replay', replay);
    c.big.setAttribute('aria-label', replay ? 'Replay' : 'Play');
    c.big.classList.toggle('on', big);
    c.ring.classList.toggle('on', ring);
    c.want = big || ring;
    if (c.want) replace();
    else if (!wait) c.t = setTimeout(() => pop(c.host, false), 250); // after the fade
  }

  // On scroll, resize, page changes and full screen: everything is read first, then written. A centre layer whose video is
  // off screen leaves the top layer until the video comes back (pages with many videos).
  let placing = 0;
  const replace = () => (placing ||= requestAnimationFrame(placeCenters)); // once per frame, however many events
  function placeCenters() {
    cancelAnimationFrame(placing);
    placing = 0;
    for (const [v, r] of [...videos].map((v) => [v, v.getBoundingClientRect()])) {
      const seen = inView(r), c = centers.get(v);
      if (!c) { if (seen) syncCenter(v); continue; }
      if (!c.want) continue;
      if (seen) { place(c, r.left, r.top, r.width, r.height); float(c.host); }
      else if (c.host.matches(':popover-open')) pop(c.host, false);
    }
  }

  // -------------------------------------------------------- the controls
  // Icons: 24 px grid, 2 px margin, lines 2.4 wide, round corners; currentColor is white, blue when on.
  // CC, PiP and quality share one 19×14 badge with dark marks; the quality badge says what is playing (4K, FHD, SD...).
  // Animated: play/pause halves morph into each other, the volume waves and the mute X draw themselves, the corners flip.
  const BADGE = '<rect fill="currentColor" x="2.5" y="5" width="19" height="14" rx="3"/>', DARK = 'fill="none" stroke="#000" stroke-opacity=".6" stroke-width="2.2" stroke-linecap="round"';
  const LINE = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.4"';
  const ICON = {
    play: '<path class="p1"/><path class="p2"/><path class="s ra" d="M12 5.8A7.2 7.2 0 1 1 6.6 8"/><path class="ra rf" d="M13.1 2.7L8.8 5.8L13.1 9Z"/>',
    mute: '<path class="spk" d="M3.4 9.6h3.2l4.1-3.7v12.2l-4.1-3.7H3.4z"/>' + ['w1" d="M14.6 9.3a3.8 3.8 0 0 1 0 5.4', 'w2" d="M17.5 6.5a7.6 7.6 0 0 1 0 11',
      'x1" d="M15.3 9.3l5.4 5.4', 'x2" d="M20.7 9.3l-5.4 5.4'].map((x) => `<path pathLength="1" class="s ${x}"/>`).join(''),
    fs: '<path class="s fsp"/>',
    fill: `<rect ${LINE} x="2.6" y="5.4" width="18.8" height="13.2" rx="2.8"/>${['a1" d="M9.6 9.7L6.9 12L9.6 14.3Z', 'a2" d="M14.4 9.7L17.1 12L14.4 14.3Z']
      .map((x) => `<path fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" class="${x}"/>`).join('')}`,
    audio: `<path ${LINE} d="M4.5 15.5v-3.5a7.5 7.5 0 0 1 15 0v3.5"/><rect fill="currentColor" x="3" y="13.5" width="4.5" height="6.5" rx="1.6"/><rect fill="currentColor" x="16.5" y="13.5" width="4.5" height="6.5" rx="1.6"/>`,
    info: `<circle fill="currentColor" cx="12" cy="12" r="9"/><path ${DARK} d="M12 11.2v4.6"/><circle fill="#000" fill-opacity=".6" cx="12" cy="8" r="1.25"/>`,
    dl: `<path ${LINE} d="M12 4.2v7.3M5 19.5h14"/><path fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M7.4 10.8h9.2L12 15.8z"/>`,
    cc: `${BADGE}<path ${DARK} d="M9.7 10.1a2.1 2.1 0 1 0 0 3.8M15.5 10.1a2.1 2.1 0 1 0 0 3.8"/>`,
    pip: `${BADGE}<rect fill="#000" fill-opacity=".6" x="11.5" y="11" width="7" height="5" rx="1.3"/>`,
    off: `<path ${LINE} d="M12 3.8v7.4M7.4 6.7a7.6 7.6 0 1 0 9.2 0"/>`,
    quality: `${BADGE}<text x="12" y="15" text-anchor="middle" font-size="8.2" font-weight="800" font-family="${FONT}" fill="#000" fill-opacity=".65">HD</text>`,
    speed: `<path ${LINE} d="M5.2 18a8 8 0 1 1 13.6 0M12 14l3.6-4.1"/><circle fill="currentColor" cx="12" cy="14" r="2"/>`,
    settings: '<path fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" fill-rule="evenodd" d="M18.3 13.1L20.5 14.8L18.6 18L16.1 16.9L14.2 18L13.9 20.7L10.1 20.7L9.8 18L7.9 16.9L5.4 18L3.5 14.8L5.7 13.1L5.7 10.9L3.5 9.2L5.4 6L7.9 7.1L9.8 6L10.1 3.3L13.9 3.3L14.2 6L16.1 7.1L18.6 6L20.5 9.2L18.3 10.9Z M15.6 12a3.6 3.6 0 1 0-7.2 0a3.6 3.6 0 1 0 7.2 0Z"/>',
  };
  const svg = (ic) => `<svg viewBox="0 0 24 24">${ICON[ic]}</svg>`;

  // Sizes: --h pill height, --b height of the row under the progress bar, --k knob; larger in full screen (.fsm).
  const UI_CSS = `*{box-sizing:border-box}
    .ui{position:absolute;inset:0;container-type:inline-size;--c:${ACCENT};--e:cubic-bezier(.05,0,0,1);--h:40px;--b:56px;--k:12px;--t:14px;
      font:400 14px/1.3 ${FONT};color:#eee;text-shadow:0 0 2px rgba(0,0,0,.5);user-select:none;-webkit-user-select:none}
    .fsm{--h:48px;--b:72px;--k:20px;--t:16px}
    .dock{position:absolute;left:12px;right:12px;bottom:0;height:calc(var(--b) + 16px)}
    .cap{position:absolute;inset:0;transition:opacity .25s cubic-bezier(0,0,.2,1)}@starting-style{.cap,.menu.open{opacity:0}}
    .hid .cap{opacity:0}.hid .cap *{pointer-events:none!important}
    @keyframes capIn{from{opacity:0}}
    .row{position:absolute;left:0;right:0;bottom:calc((var(--b) - var(--h))/2);height:var(--h);display:flex;align-items:center;text-shadow:0 0 2px #000}
    .pill{position:relative;display:flex;align-items:center;flex:none;height:var(--h);border-radius:28px;${DARK_BG};pointer-events:auto}
    .pp{width:var(--h)}.vol{margin-left:12px}.time{margin-left:8px}.fsm .time{margin-left:12px}.right{margin-left:auto;padding:0 4px}
    /* the lighter shape inside a pill, 4 px from its edge, under the pointer */
    .pill:not(.right)::after,.right button::after{content:'';position:absolute;inset:4px;border-radius:28px;pointer-events:none;transition:background .2s var(--e)}.right button::after{inset:4px 0}
    .pill:not(.right):hover::after,.right button:hover::after{background:rgba(255,255,255,.1)}.pill:not(.right):active::after,.right button:active::after{background:rgba(255,255,255,.2)}
    button{all:unset;box-sizing:border-box;flex:none;display:grid;place-items:center;cursor:pointer}
    .pill button{position:relative;width:var(--h);height:var(--h)}.pill .cc,.right button{width:48px}
    :is(button,.time,.prog,input):focus-visible{outline:none} /* Tab key: a blue line on the inner shape of the control */
    :is(.pp:has(:focus-visible),.vol:has(button:focus-visible),.time:focus-visible,.right button:focus-visible)::after{box-shadow:inset 0 0 0 2px var(--c)}
    .menu button:focus-visible{box-shadow:inset 0 0 0 2px var(--c)}input:focus-visible::-webkit-slider-thumb{box-shadow:0 0 0 3px var(--c)}.prog:focus-visible .knob{box-shadow:0 0 0 3px rgba(255,255,255,.9)}
    svg{width:24px;height:24px;fill:#fff;color:#fff;text-shadow:none;pointer-events:none}.row svg{filter:drop-shadow(0 0 1px rgba(0,0,0,.8))}
    .s{fill:none;stroke:#fff;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
    .play path:not(.ra){stroke:#fff;stroke-width:1.5;stroke-linejoin:round;transition:d .3s var(--e)}
    .rf{stroke:#fff;stroke-width:1.7;stroke-linejoin:round}.ra,.again :is(.p1,.p2){display:none}.again .ra{display:inline} /* at the end: replay */
    .p1{d:path("M5.75 4.5L9.25 4.5L9.25 19.5L5.75 19.5Z")}.p2{d:path("M14.75 4.5L18.25 4.5L18.25 19.5L14.75 19.5Z")}
    .paused .p1{d:path("M6.38 4.25L13.13 8.13L13.13 15.88L6.38 19.75Z")}.paused .p2{d:path("M13.13 8.13L19.88 12L19.88 12L13.13 15.88Z")}
    .settings svg{transition:transform .1s cubic-bezier(.4,0,1,1)}.settings.on svg{transform:rotate(30deg)}
    .cc[hidden]{display:none}.cc.act svg{color:var(--c)} /* subtitles on: blue */
    .spk{stroke:#fff;stroke-width:2.4;stroke-linejoin:round}
    .w1,.w2,.x1,.x2{stroke-dasharray:1 1;stroke-dashoffset:1;opacity:0;transition:stroke-dashoffset .25s var(--e),opacity .2s var(--e)}
    .w2,.x2{transition-delay:.07s}.lo .w1,.hi .w1,.hi .w2,.mu .x1,.mu .x2{stroke-dashoffset:0;opacity:1}.lo .w2{stroke-dashoffset:0;opacity:.38} /* low volume: the outer wave dims, the icon keeps its place */
    .fsp{d:path("M4 9L4 4L9 4M15 4L20 4L20 9M20 15L20 20L15 20M9 20L4 20L4 15");transition:d .3s var(--e)}
    .fs.out .fsp{d:path("M4 9L9 9L9 4M15 4L15 9L20 9M20 15L15 15L15 20M9 20L9 15L4 15")}
    .ui:not(.fsm) .fill{display:none}.fill svg{transition:color .2s var(--e)}.fill path{transition:transform .3s var(--e)}
    .fill.act svg{color:var(--c)}.fill.act .a1{transform:translateX(-1.2px)}.fill.act .a2{transform:translateX(1.2px)}
    /* the volume slider slides out of its pill under the pointer, with the Tab key and when the arrow keys change it */
    input{-webkit-appearance:none;appearance:none;flex:none;height:12px;border-radius:2px;cursor:pointer;outline:none;
      background:linear-gradient(90deg,#fff var(--v,100%),rgba(255,255,255,.2) var(--v,100%)) center/100% 2px no-repeat}
    input::-webkit-slider-thumb{-webkit-appearance:none;width:12px;height:12px;border-radius:50%;background:#fff;filter:drop-shadow(0 0 1px rgba(0,0,0,.8))}
    .vol input{width:0;margin:0;opacity:0;transition:width .2s cubic-bezier(0,0,.2,1),margin .2s cubic-bezier(0,0,.2,1),opacity .2s cubic-bezier(0,0,.2,1)}
    .vol:is(:hover,:active,.peek,:has(:focus-visible)) input{width:52px;margin:0 19px 0 0;opacity:1}
    /* progress bar: 4 px, 6 px under the pointer; it reacts from 16 px above the row */
    .prog{position:absolute;left:0;right:0;bottom:var(--b);height:16px;cursor:pointer;touch-action:none;pointer-events:auto}
    .rail{position:absolute;left:0;right:0;bottom:0;height:6px;border-radius:3px;overflow:hidden;background:rgba(40,40,40,.6);transform:scaleY(.667);transition:transform .2s var(--e)}
    .prog:hover .rail,.drag .rail{transform:none}
    .buf,.hov,.done{position:absolute;inset:0;transform-origin:left;transform:scaleX(0)} /* bars and knob move by transform: no layout per frame */
    .buf{background:rgba(255,255,255,.4)}.done{background:var(--c)}
    .buf,.done,.kn{will-change:transform;transition:transform ${TICK}ms linear}:is(.still,.drag) :is(.buf,.done,.kn){transition:none} /* they glide between redraws */
    .hov{background:rgba(255,255,255,.5);opacity:0;transition:opacity .25s cubic-bezier(0,0,.2,1)}.prog:hover .hov{opacity:1}
    .kn{position:absolute;left:0;right:0;bottom:3px;height:0;pointer-events:none}
    .knob{position:absolute;width:var(--k);height:var(--k);left:calc(var(--k)/-2);top:calc(var(--k)/-2);border-radius:50%;background:var(--c);transition:transform .2s var(--e)}
    .ui:not(.fsm) :is(.prog:hover,.drag) .knob{transform:scale(1.67)}
    /* over the progress bar: the picture with a thin white edge, the time in a pill below it */
    .tip{position:absolute;bottom:14px;left:0;display:flex;flex-direction:column;align-items:center;gap:9px;translate:-50% 0;visibility:hidden;opacity:0;pointer-events:none;
      transition:opacity .2s var(--e),visibility .2s}
    .prog:hover .tip,.drag .tip{visibility:visible;opacity:1}
    .tip span{padding:8px 16px;border-radius:18px;${DARK_BG};font:500 13px/15px ${FONT};text-shadow:0 0 2px #000;white-space:nowrap}
    .pv{display:none;box-sizing:content-box;border:1px solid #fff;border-radius:8px;background:#000}.pic .pv{display:block}
    .time{padding:0 16px;font-size:var(--t);color:#fff;white-space:nowrap;cursor:pointer}.time b{font-weight:500}
    .time.live:not(.behind){cursor:default}.time.live::before{content:'';width:8px;height:8px;margin-right:7px;border-radius:50%;background:var(--c)}
    .time.behind::before{background:rgba(255,255,255,.45)}
    /* names of the buttons, with their key */
    .tt{position:absolute;bottom:calc(var(--b) + 14px);left:0;display:flex;align-items:center;height:27px;padding:0 9px;border-radius:8px;${DARK_BG};font:500 13px/15px ${FONT};
      text-shadow:0 0 2px #000;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .2s var(--e)}.tt.on{opacity:1}
    .tt kbd{min-width:17px;height:17px;margin-left:4px;padding:0 2px;border:1px solid rgba(255,255,255,.3);border-radius:4px;color:#fff;font:inherit;text-align:center}.tt kbd:empty{display:none}
    /* the menu: a list; each entry opens its page in the same box, which changes size */
    .menu{position:absolute;right:0;bottom:calc(var(--b) + 6px);max-width:100%;border-radius:12px;background:rgba(0,0,0,.6);overflow:hidden;pointer-events:auto;
      transition:opacity .1s cubic-bezier(0,0,.2,1),display .1s allow-discrete}.fsm .menu{right:12px}
    .menu:not(.open){display:none;opacity:0;pointer-events:none}
    .icons,.side{width:max-content;max-width:100%;max-height:var(--mh,300px);overflow:hidden auto;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.6) transparent;overscroll-behavior:contain}
    .icons{min-width:min(330px,100cqw - 24px);padding:8px}.side,.sub .icons{display:none}.sub .side{display:flex;flex-direction:column}.side>div{display:contents}.side>div>:last-child{min-height:0;overflow:hidden auto;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.6) transparent}
    .icons button{position:relative;width:100%;height:48px;display:flex;align-items:center;border-radius:8px}
    .icons button:hover,.opt:hover{background:rgba(255,255,255,.1)}
    .icons svg{flex:none;margin:0 24px 0 8px}.icons span{padding-right:15px;white-space:nowrap}
    .icons em{margin-left:auto;padding:0 32px 0 15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-style:normal;color:rgba(255,255,255,.7)}
    .icons em::after{content:attr(data-s);font-size:12.74px;color:#ccc}.icons :not(.pg)>em{padding-right:8px}
    .icons .pg::after,.back::before{content:'';position:absolute;right:14px;top:21px;width:6px;height:6px;border:solid rgba(255,255,255,.7);border-width:1.5px 1.5px 0 0;rotate:45deg}
    .icons .tg{position:relative;width:40px;height:24px;margin-right:8px;padding:0!important;border-radius:12px;${DARK_BG};transition:background .08s}
    .tg::after{content:'';position:absolute;left:2px;top:2px;width:20px;height:20px;border-radius:50%;background:rgba(255,255,255,.7);transition:.08s cubic-bezier(.4,0,1,1)}
    .lit .tg{background:rgba(255,255,255,.3)}.lit .tg::after{background:#fff;transform:translateX(16px)} /* a switch */
    .in>*{animation:capIn .25s cubic-bezier(.4,0,.2,1)}
    .hd{flex:none;height:57px;padding:12px 16px 12px 8px;border-bottom:1px solid rgba(255,255,255,.2);white-space:nowrap}
    .back{position:relative;display:flex;align-items:center;height:32px;padding:0 8px 0 40px;border-radius:8px;font-size:12px;font-weight:500}
    .back::before{left:14px;right:auto;top:11px;width:7px;height:7px;border-color:#fff;border-width:2px 2px 0 0;rotate:-135deg}
    .list{min-width:min(246px,100cqw - 24px);padding:8px}.opt{position:relative;display:flex;align-items:center;width:100%;height:48px;padding:0 20px 0 35px;border-radius:8px;white-space:nowrap}
    .opt.sel::before{content:'';position:absolute;left:15px;top:16px;width:6px;height:11px;border:solid #fff;border-width:0 2px 2px 0;rotate:45deg} /* tick */
    .opt span{overflow:hidden;text-overflow:ellipsis}.opt i{align-self:flex-start;margin:13px 0 0 4px;font-style:normal;font-weight:500;font-size:10.2px;line-height:1.3;opacity:.7}
    .spd{width:min(330px,100cqw - 24px);padding:25px 16px 16px}.now{height:22px;font:900 18px/22px ${FONT};text-align:center}
    .bar{display:flex;align-items:center;gap:16px;margin:24px 0}.bar button,.sl button{border-radius:16px;background:rgba(255,255,255,.1);color:#fff;font-weight:500;transition:background .2s var(--e)}
    .bar button{width:32px;height:32px;font-size:24px;line-height:32px}.sl button{width:100%;height:32px;font-size:12px}:is(.bar,.sl) button:hover{background:rgba(255,255,255,.2)}
    .st{position:relative;flex:1;height:24px;cursor:pointer;touch-action:none}
    .st::before,.sf{content:'';position:absolute;left:0;top:10px;height:4px;border-radius:12px}
    .st::before{right:0;background:#666}.sf{width:var(--p,40%);background:#fff}
    .sf::after{content:'';position:absolute;right:-8px;top:-6px;width:16px;height:16px;border-radius:50%;background:#fff}
    .sl{display:flex;gap:8px}.sl div{flex:1;height:50px;font-size:10px;line-height:14px;text-align:center;color:rgba(255,255,255,.7)}.sl button{margin-bottom:4px}
    .kv{min-width:min(290px,100cqw - 24px);padding:8px 16px}.kv div{display:flex;justify-content:space-between;gap:24px;height:36px;align-items:center;white-space:nowrap}
    .kv b{font-weight:400;color:rgba(255,255,255,.7);overflow:hidden;text-overflow:ellipsis}
    /* low players: lower rows, and the speed beside its title */
    .low :is(.icons button,.opt){height:38px}.low .icons .pg::after{top:16px}.low .opt.sel::before{top:11px}.low .opt i{margin-top:8px}.low .hd{height:43px;padding-block:5px}.low .kv div{height:30px}
    .low .spd{padding:14px 16px 12px}.low .now{position:absolute;right:16px;top:10px;font-size:14px}.low .bar{margin:0 0 12px}.low .sl div{height:32px;overflow:hidden}
    /* small players: the volume slider goes first, then the time, the volume button and subtitles */
    @container (width < 500px){.vol input{display:none}}@container (width < 430px){.time{display:none}}
    @container (width < 275px){.vol{display:none}}@container (width < 230px){.cc{display:none}}`;

  const setName = (b, t) => b.dataset.t !== t && (b.dataset.t = b.ariaLabel = t);

  function buildUI() {
    const btn = (a, t) => `<button class="${a}" data-a="${a}"${t ? ` data-t="${t}" aria-label="${t}"` : ''}>${svg(a)}</button>`;
    const { host, root } = layer(UI_CSS, `<div class="ui"><div class="dock"><div class="menu"><div class="icons"></div><div class="side"></div></div><div class="cap">
      <div class="prog" tabindex="0" role="slider" aria-label="Seek"><div class="rail"><div class="buf"></div><div class="hov"></div><div class="done"></div></div><div class="kn"><div class="knob"></div></div>
        <div class="tip"><video class="pv" preload="metadata" playsinline></video><span></span></div></div>
      <div class="row"><div class="pill pp">${btn('play')}</div>
        <div class="pill vol">${btn('mute')}<input type="range" min="0" max="1" step="0.01" aria-label="Volume"></div>
        <div class="pill time" tabindex="0" role="button"><b></b><span></span></div>
        <div class="pill right">${btn('cc', 'Subtitles (C)')}${btn('settings', 'Settings')}${btn('fill', 'Theatre (Z)')}${btn('fs')}</div></div><div class="tt"><span></span><kbd></kbd></div></div></div></div>`);
    const $ = (s) => root.querySelector(s);
    ui = { host, root, wrap: $('.ui'), vol: $('input'), volBox: $('.vol'), btn: {}, v: null, on: false, remain: false, ro: new ResizeObserver(() => wake()) };
    for (const k of ['dock', 'menu', 'icons', 'side', 'prog', 'rail', 'buf', 'hov', 'done', 'kn', 'tip', 'pv', 'time', 'pp', 'tt']) ui[k] = $('.' + k);
    root.querySelectorAll('[data-a]').forEach((b) => (ui.btn[b.dataset.a] = b));

    const ACT = { play: togglePlay, mute: (v) => (v.muted = !v.muted), fs: toggleFS, fill: toggleFill, cc: toggleCC, settings: (v) => (isOpen() ? closeMenu() : openPage(v)) };
    root.addEventListener('mousedown', (e) => e.target.tagName !== 'INPUT' && e.preventDefault()); // buttons never steal focus
    root.addEventListener('click', (e) => {
      const v = ui.v, el = e.target.closest('[data-a],[data-m],.time'), d = el?.dataset;
      if (!v || !el) return;
      if (d.a) ACT[d.a](v);
      else if (d.m) pickMenu(v, d.m);
      else timeClick(v);
      wake();
    });
    root.addEventListener('focusin', (e) => e.target.matches(':focus-visible') && ui.v && showUI(ui.v)); // Tab keeps it up
    // Names of the buttons: "Full screen (F)" shows as the text and its key, above the button, never past the edges.
    const name = (e) => {
      const b = e.type === 'pointerover' && !isOpen() && e.target.closest?.('.row [data-t]'), tt = ui.tt;
      tt.classList.toggle('on', !!b);
      if (!b) return;
      const [, text, key = ''] = /^(.*?)(?: \((.)\))?$/.exec(b.dataset.t);
      put(tt.firstChild, text);
      put(tt.lastChild, key);
      const d = ui.dock.getBoundingClientRect(), r = b.getBoundingClientRect(), k = d.width / ui.dock.offsetWidth || 1, w = tt.offsetWidth;
      tt.style.left = clamp((r.left + r.width / 2 - d.left) / k - w / 2, 0, Math.max(ui.dock.offsetWidth - w, 0)) + 'px';
    };
    for (const t of ['pointerover', 'pointerout', 'click']) root.addEventListener(t, name);
    for (const t of BLOCK) host.addEventListener(t, guard); // keep page scripts out of our clicks
    // Wheel over the volume or the speed slider. Listening here, not on the window, keeps the page's scrolling smooth.
    host.addEventListener('wheel', (e) => {
      const v = ui.v, path = e.composedPath(), up = e.deltaY < 0, over = (c) => path.some((n) => n.classList?.contains(c));
      if (!v || !e.deltaY) return;
      if (over('vol')) volume(v, up ? 0.05 : -0.05);
      else if (over('spd')) setRate(v, v.playbackRate + (up ? 0.05 : -0.05));
      else return;
      consume(e);
    }, { passive: false });

    // Speed slider: press or drag anywhere on it.
    root.addEventListener('pointerdown', (e) => {
      const st = e.target.closest?.('.st');
      if (!st || !ui.v || e.button) return;
      const move = (ev) => { const r = st.getBoundingClientRect(); if (ui.v) setRate(ui.v, 0.25 + ((ev.clientX - r.left) / r.width) * 1.75); };
      st.setPointerCapture(e.pointerId);
      move(e);
      st.onpointermove = move;
      st.onpointerup = st.onpointercancel = () => { st.onpointermove = null; };
    });

    // Progress bar: hover shows the time, click/drag seeks.
    const at = (e) => { // the pointer's place on the bar (0-1) and in the video (s)
      const r = ui.rail.getBoundingClientRect(), { a, b, live } = span(ui.v), f = clamp((e.clientX - r.left) / r.width, 0, 1);
      return { f, t: a + f * (b - a), left: live && b };
    };
    const seekTo = (e, final) => {
      if (!ui.v) return endDrag();
      dragT = at(e).t;
      if (final || Date.now() - lastSeek > 150) { ui.v.currentTime = dragT; lastSeek = Date.now(); }
      final ? endDrag() : wake();
    };
    ui.prog.addEventListener('pointerdown', (e) => {
      if (e.button || !ui.v) return;
      ui.prog.setPointerCapture(e.pointerId);
      ui.prog.classList.add('drag');
      seekTo(e);
    });
    ui.prog.addEventListener('pointermove', (e) => {
      if (!ui.v) return;
      const { f, t, left } = at(e), w = ui.rail.offsetWidth;
      put(ui.tip.lastChild, left ? `−${fmt(left - t)}` : fmt(t));
      preview(ui.v, t);
      const half = ui.tip.offsetWidth / 2 || 20;
      ui.tip.style.left = clamp(f * w, half, w - half) + 'px';
      ui.hov.style.transform = `scaleX(${f})`; // where a click lands
      if (dragT !== null) seekTo(e);
    });
    ui.prog.addEventListener('pointerup', (e) => dragT !== null && seekTo(e, true));
    ui.prog.addEventListener('pointercancel', endDrag);
    ui.pv.muted = true;
    ui.pv.addEventListener('seeked', () => { ui.tip.classList.add('pic'); if (ui.pvT !== null) preview(ui.v, ui.pvT); });
    ui.pv.addEventListener('error', () => ui.tip.classList.remove('pic'));
    ui.vol.addEventListener('input', () => { if (ui.v) { ui.v.volume = +ui.vol.value; ui.v.muted = !ui.v.volume; } });
  }

  function endDrag() { dragT = null; ui?.prog.classList.remove('drag'); wake(); }

  function timeClick(v) { // elapsed <-> remaining; live: back to the live point
    const sp = span(v);
    if (!sp.live) ui.remain = !ui.remain;
    else if (isBehind(v, sp, v.currentTime)) { v.currentTime = livePoint(v, sp); v.play().catch(() => {}); }
  }

  // Picture preview over the progress bar: a second, silent copy of the file, opened at the first hover and closed with
  // the controls. Only plain files the browser can jump around in, and only where it fits.
  function preview(v, t) {
    const url = fileUrl(v), pv = ui.pv, w = v.videoWidth, h = v.videoHeight, k = ui.wrap.offsetWidth < 700 ? Math.min(160 / w, 90 / h) : Math.min(240 / w, 136 / h);
    ui.pvT = null;
    if (!url || !w || span(v).live || !v.seekable.length || !v.seekable.end(0) || ui.wrap.offsetWidth < 420 || isOpen() ||
      v.clientHeight < h * k + 130 || navigator.connection?.saveData) return ui.tip.classList.remove('pic');
    if (pv.getAttribute('src') !== url) {
      ui.tip.classList.remove('pic');
      Object.assign(pv.style, { width: Math.round(w * k) + 'px', height: Math.round(h * k) + 'px' });
      pv.src = url;
    }
    if (pv.seeking) ui.pvT = t; // one jump at a time: the latest position goes next
    else if (Math.abs(pv.currentTime - t) > 0.2) pv.currentTime = t;
  }
  function freePreview() {
    if (!ui?.pv.hasAttribute('src')) return;
    ui.pvT = null;
    ui.tip.classList.remove('pic');
    ui.pv.removeAttribute('src');
    ui.pv.load();
  }

  // Redraw while the controls are visible: every TICK ms (the bars glide in between, by CSS), and at the next frame when
  // something changes (wake) or while the video moves on the page.
  function wake(ms) {
    if (!ui?.on) return;
    clearTimeout(ui.next);
    if (ms) ui.next = setTimeout(wake, ms);
    else ui.raf ||= requestAnimationFrame(render);
  }

  function render() {
    ui.raf = 0;
    const v = ui.v, b = ui.btn;
    if (!v || !ours(v) || !v.isConnected) return hideUI(true);
    const r = v.getBoundingClientRect(), bottom = Math.min(r.bottom, innerHeight), bar = BAR_H / frameZoom, h = r.height * frameZoom, full = isFull(v);
    const moved = place(ui, r.left, bottom - bar, r.width, bar);
    if (moved || ui.h !== h) {
      ui.h = h;
      ui.host.style.visibility = r.width && bottom - Math.max(r.top, 0) > bar ? '' : 'hidden';
      ui.menu.style.setProperty('--mh', Math.max(h - (full ? 90 : 70), 100) + 'px'); // the menu fits in the video
    }

    const sp = span(v), { a, b: end, live } = sp, d = end - a, ct = dragT ?? v.currentTime, behind = isBehind(v, sp, ct), vol = v.muted ? 0 : v.volume;
    const ahead = dragT === null && !v.paused && !v.seeking && v.readyState > 2 ? (v.playbackRate * TICK) / 1000 : 0; // where it will be at the next redraw
    let buf = 0;
    for (let i = 0, bf = v.buffered; i < bf.length; i++) if (bf.start(i) <= ct + 1 && bf.end(i) >= ct) buf = bf.end(i);
    const share = (t) => (d > 0 ? clamp((t - a) / d, 0, 1).toFixed(4) : 0), p = share(live && !behind ? end : ct + ahead);
    ui.done.style.transform = `scaleX(${p})`;
    ui.kn.style.transform = `translateX(${p * 100}%)`;
    ui.buf.style.transform = `scaleX(${share(buf)})`;
    if (ui.prog.classList.contains('still')) { ui.prog.offsetWidth; ui.prog.classList.remove('still'); } // just shown: no glide

    const t = live ? end - ct : ui.remain ? d - ct : ct;
    put(ui.time.firstChild, live ? 'LIVE' : (ui.remain ? '−' : '') + fmt(t));
    put(ui.time.lastChild, live ? (behind ? `\u00a0−${fmt(t)}` : '') : `\u00a0/ ${fmt(d)}`);
    ui.prog.ariaValueText = ui.time.textContent;
    ui.vol.value = vol;
    ui.vol.style.setProperty('--v', vol * 100 + '%');

    const tr = subs(v), cc = tr.some((x) => x.mode === 'showing');
    if (cc) liftCues(v, h);
    b.cc.hidden = !tr.length; // only when the video has subtitles
    flags(b.cc, { act: cc });
    flags(ui.time, { live, behind });
    flags(b.play, { paused: v.paused, again: v.ended });
    flags(b.mute, { hi: vol > 0.5, lo: vol && vol <= 0.5, mu: !vol });
    flags(b.fs, { out: full });
    flags(b.fill, { act: fill });
    flags(b.settings, { on: isOpen() });
    flags(ui.wrap, { fsm: full, low: h < 340 });
    setName(ui.time, !live ? 'Elapsed / remaining' : behind ? 'Go to live' : 'Live');
    setName(b.play, v.ended ? 'Replay (K)' : v.paused ? 'Play (K)' : 'Pause (K)');
    setName(b.mute, vol ? 'Mute (M)' : 'Unmute (M)');
    setName(b.fs, full ? 'Exit full screen (F)' : 'Full screen (F)');
    syncMenu(v); // follow changes made by the site
    wake(moved ? 0 : TICK);
  }

  // Subtitles move up while the controls are visible (native cues sit on lines of 5% of the video height).
  function liftCues(v, h) {
    if (!h) { lifted.forEach((c) => (c.line = 'auto')); return lifted.clear(); }
    const line = -(Math.ceil(BAR_H / (0.05 * h)) + 1);
    for (const t of subs(v)) if (t.mode === 'showing') for (const c of t.activeCues || []) {
      if ('line' in c && c.line !== line && (c.line === 'auto' || lifted.has(c))) { c.line = line; lifted.add(c); }
    }
  }

  // Shows the controls over `v` (pointer moves, keys, clicks); they hide 2.5 s after the last of them (see idle).
  const noCap = (v) => v.paused && !started.has(v);
  function showUI(v) {
    if (noCap(v) || inAd.has(v)) return; // before the first play: only the big button
    if (!ui) buildUI();
    ui.seen = performance.now();
    if (ui.v === v && ui.on) return; // already up: the usual case, on every pointer move
    if (ui.v !== v) { closeMenu(); endDrag(); freePreview(); ui.v = v; ui.ro.disconnect(); ui.ro.observe(v); }
    clearTimeout(ui.closeT);
    ui.on = true;
    ui.dock.classList.remove('hid');
    ui.prog.classList.add('still');
    float(ui.host);
    cursor(v, false);
    changed();
    wake();
    clearTimeout(ui.idle);
    ui.idle = setTimeout(idle, 2500);
  }

  // Fade out, then leave the top layer (`now`: at once, e.g. when the video is gone).
  function hideUI(now) {
    if (!ui) return;
    ui.on = false;
    [ui.idle, ui.next, ui.closeT].forEach(clearTimeout);
    cancelAnimationFrame(ui.raf);
    ui.raf = 0;
    closeMenu();
    liftCues(null, 0);
    ui.dock.classList.add('hid');
    ui.closeT = setTimeout(() => { pop(ui.host, false); freePreview(); }, now ? 0 : 220);
  }

  // Auto-hide 2.5 s after the last activity, 0.3 s after the pointer left; it stays in the menu, while dragging,
  // under the pointer on the controls, and while paused under the pointer.
  const focused = () => { const el = ui?.root.activeElement; return el?.matches(':focus-visible') ? el : null; }; // reached with Tab
  const busy = () => isOpen() || dragT !== null || (focused() && performance.now() - ui.seen < 8000);
  function idle() {
    const v = ui.v, now = performance.now(), gone = !hoverV && ui.leftAt >= ui.seen; // the pointer left, nothing since
    if (!v) return hideUI();
    const wait = (gone ? ui.leftAt + 300 : ui.seen + 2500) - now;
    if (wait > 20) return (ui.idle = setTimeout(idle, wait)); // there was activity meanwhile
    if (busy() || ui.host.matches(':hover') || (v.paused && hoverV === v)) return (ui.idle = setTimeout(idle, 1000));
    hideUI();
    if (hoverV === v && !away) cursor(v, true); // hide the cursor too; not in an inactive window, where Chrome wouldn't bring it back
  }

  function leave() {
    if (!ui) return;
    if (ui.v) cursor(ui.v, false); // visible again when the pointer comes back
    ui.leftAt = performance.now();
    clearTimeout(ui.idle);
    ui.idle = setTimeout(idle, 300);
  }

  // ------------------------------------------------------------------ quality
  const vjsOf = (v) => { const el = v.closest('.video-js'); return el && page.videojs?.getPlayer?.(el); }; // Video.js player of a video
  const vhsOf = (vjs) => vjs?.tech?.({ IWillNotUseThisInPlugins: true })?.vhs; // its HLS/DASH engine
  const seq = (list) => Array.from({ length: list?.length || 0 }, (_, i) => list[i]); // array-like -> array

  // The choices of the menu's pages: { items: [{ label, hint, sel }], pick(index) }, or null when there is nothing to choose.
  // Quality: only the site's own player can switch it: hls.js (global build), Video.js, JW Player, or several <source> tags
  // with a size/label. Shown as lines with the short name beside them (1080p FHD).
  function quality(v) {
    const item = (l, sel) => {
      const h = l.height || lines(l.label), q = h && qTier(h, l.width);
      return { h, w: l.width, sel, label: q ? q.p + 'p' : l.bitrate ? Math.round(l.bitrate / 1000) + 'k' : l.label || '?', hint: q ? q.n : '' };
    };
    const rank = (a, b) => (b.l.height || b.l.bitrate || 0) - (a.l.height || a.l.bitrate || 0);
    const levels = (lv, auto, on) => [{ label: 'Auto', sel: auto }, ...lv.map((x) => item(x.l, !auto && on(x)))];
    try {
      const h = hlsOf.get(v);
      if (h?.levels?.length > 1) {
        const lv = h.levels.map((l, i) => ({ l, i })).sort(rank), cur = h.manualLevel ?? h.currentLevel;
        return { items: levels(lv, h.autoLevelEnabled, (x) => x.i === cur),
          pick: (k) => (h.currentLevel = k ? lv[k - 1].i : -1) }; // currentLevel switches at once (flushes the buffer)
      }
      const vjs = vjsOf(v), ql = seq(vjs?.qualityLevels?.());
      if (ql.length > 1) {
        const lv = ql.map((l) => ({ l })).sort(rank);
        return { items: levels(lv, ql.every((l) => l.enabled), (x) => x.l.enabled),
          pick: (k) => {
            lv.forEach(({ l }, j) => (l.enabled = !k || j === k - 1));
            const pc = vhsOf(vjs); // switch now, not after the buffered minutes
            (pc?.playlistController_ || pc?.masterPlaylistController_)?.fastQualityChange_?.();
          } };
      }
      const jwEl = v.closest('.jwplayer'), jw = jwEl?.id && page.jwplayer?.(jwEl.id), jl = jw?.getQualityLevels?.();
      if (jl?.length > 1) return { items: jl.map((l, i) => item(l, i === jw.getCurrentQuality())), pick: (k) => jw.setCurrentQuality(k) };
    } catch {}
    const src = [...v.querySelectorAll('source')]
      .map((s) => ({ src: s.src, label: s.getAttribute('size') || s.getAttribute('res') || s.getAttribute('label') || s.dataset.quality || s.title }))
      .filter((x) => x.label && x.src);
    return src.length < 2 ? null : { items: src.map((x) => item(x, x.src === (v.src || v.currentSrc))),
      pick: (k) => { // switch file, keep position, speed and play state
        const { currentTime, playbackRate, paused } = v;
        v.src = src[k].src;
        v.addEventListener('loadedmetadata', () => {
          Object.assign(v, { currentTime, playbackRate });
          if (!paused) v.play().catch(() => {});
        }, { once: true });
      } };
  }

  // Audio languages of streams that have several (dubbed/original): hls.js, Video.js, or the browser's own list.
  function audio(v) {
    const list = (arr, on, pick) => ({ items: arr.map((t, i) => ({ label: t.label || t.name || langName(t.language || t.lang) || `Track ${i + 1}`, sel: on(t, i) })), pick });
    try {
      const h = hlsOf.get(v);
      if (h?.audioTracks?.length > 1) return list(h.audioTracks, (t, i) => i === h.audioTrack, (k) => (h.audioTrack = k));
      const arr = [vjsOf(v)?.audioTracks?.(), v.audioTracks].map(seq).find((x) => x.length > 1);
      if (arr) return list(arr, (t) => t.enabled, (k) => arr.forEach((t, i) => (t.enabled = i === k)));
    } catch {}
    return null;
  }

  function captions(v) {
    const tr = subs(v), cur = tr.findIndex((t) => t.mode === 'showing');
    return tr.length ? { items: [{ label: 'Off', sel: cur < 0 }, ...tr.map((t, i) => ({ label: t.label || langName(t.language) || `Track ${i + 1}`, sel: i === cur }))],
      pick: (k) => setSub(v, k - 1) } : null;
  }

  // -------------------------------------------------------------------- menu
  // Gear menu: a list, each entry with its value; an entry opens its page in place of the list, with a back button, and the
  // box changes size. Choosing a track or a quality goes back to the list. The most used entries are next to the gear.
  const MENU = { off: 'Turn off on this site', pip: 'Picture-in-picture', dl: 'Download', info: 'Info', audio: 'Audio', sub: 'Subtitles', speed: 'Playback speed', quality: 'Quality' };
  const CHOICES = { audio, sub: captions, quality };
  const INFO = { res: 'Resolution', max: 'Max resolution', ar: 'Aspect ratio', fps: 'Frame rate', fmt: 'Format' };
  const closeMenu = () => { ui?.menu.classList.remove('open'); wake(); };
  const setRate = (v, r) => { v.playbackRate = clamp(Math.round(r * 20) / 20, 0.25, 2); syncMenu(v); };

  function openPage(v, view) { // no view: the list
    const m = ui.menu, from = [m.offsetWidth, m.offsetHeight], html = {
      info: () => `<div class="kv">${Object.keys(INFO).map((k) => `<div><span>${INFO[k]}</span><b data-i="${k}"></b></div>`).join('')}</div>`,
      speed: () => `<div class="spd"><div class="now"></div><div class="bar"><button data-m="step:-1" aria-label="Slower">−</button><div class="st"><div class="sf"></div></div><button data-m="step:1" aria-label="Faster">+</button></div>
        <div class="sl">${[0.5, 1, 1.25, 1.5, 2].map((r) => `<div><button data-m="speed:${r}">${r}</button>${r === 1 ? 'Normal' : ''}</div>`).join('')}</div></div>`,
    }[view] || (() => `<div class="list">${CHOICES[view](v).items.map((_, i) => `<button class="opt" data-m="${view}:${i}"><span></span><i></i></button>`).join('')}</div>`);
    ui.view = view;
    flags(m, { open: true, sub: view });
    if (view) build(ui.side, `<div><div class="hd"><button class="back" data-m="back" aria-label="Back">${MENU[view]}</button></div>${html()}</div>`);
    if (view === 'info') measureFps(v);
    syncMenu(v);
    if (from[0]) {
      const px = (w, h) => ({ width: w + 'px', height: h + 'px' });
      m.animate([px(...from), px(m.offsetWidth, m.offsetHeight)], { duration: 250, easing: 'cubic-bezier(.4,0,.2,1)' });
      m.classList.add('in'); // the new page fades in
      clearTimeout(ui.inT);
      ui.inT = setTimeout(() => m.classList.remove('in'), 260);
    } else ui.icons.scrollTop = ui.icons.scrollHeight; // low player: the list scrolls, the most used stay in view
    const b = view && ui.side.querySelector('.opt.sel'), l = b?.parentElement;
    if (b) l.scrollTop = b.offsetTop - l.offsetTop - (l.clientHeight - b.offsetHeight) / 2; // the choice in view
  }

  function syncMenu(v) {
    if (!isOpen()) return;
    const tr = {}, s = ui.side, r = v.playbackRate, q = v.videoHeight && qTier(v.videoHeight, v.videoWidth), saving = ui.dlV === v && ui.dl;
    for (const k in CHOICES) tr[k] = CHOICES[k](v);
    const has = { ...tr, off: true, pip: document.pictureInPictureEnabled, dl: saving || fileUrl(v), info: true, speed: true };
    const keys = Object.keys(MENU).filter((k) => has[k]); // tracks and qualities can come later; streams have no download
    if (ui.keys !== keys.join()) {
      ui.keys = keys.join();
      build(ui.icons, keys.map((k) => `<button data-m="${k}"${/off|pip|dl/.test(k) ? '' : ' class="pg"'}>${svg(k === 'sub' ? 'cc' : k)}<span>${MENU[k]}</span><em${k === 'pip' ? ' class="tg"' : ''}></em></button>`).join(''));
    }
    if (ui.view && !has[ui.view]) return openPage(v); // its tracks went away
    const value = { off: 'Alt+N', dl: saving, speed: r === 1 ? 'Normal' : rate(r) };
    for (const b of ui.icons.children) {
      const k = b.dataset.m, em = b.lastChild, now = tr[k]?.items.find((it) => it.sel)?.label;
      put(em, value[k] || now || '');
      if (k === 'pip') flags(b, { lit: document.pictureInPictureElement === v });
      if (k !== 'quality' || !q) continue;
      em.dataset.s = now === 'Auto' ? ` (${q.p}p)` : '';
      const t = b.querySelector('text'); // the badge: what is playing
      put(t, q.n);
      t.setAttribute('font-size', q.n.length > 2 ? 6.7 : 8.2);
      t.setAttribute('y', q.n.length > 2 ? 14.4 : 15);
    }
    if (ui.view === 'info') {
      const inf = info(v);
      s.querySelectorAll('[data-i]').forEach((el) => put(el, inf[el.dataset.i]));
    } else if (ui.view === 'speed') {
      put(s.querySelector('.now'), r.toFixed(2) + 'x');
      s.querySelector('.sf').style.setProperty('--p', ((clamp(r, 0.25, 2) - 0.25) / 1.75) * 100 + '%');
    } else if (ui.view) {
      const opts = s.querySelectorAll('.opt'), { items } = tr[ui.view];
      if (opts.length !== items.length) return openPage(v, ui.view); // the list changed (tracks, levels)
      opts.forEach((b, i) => { flags(b, { sel: items[i].sel }); put(b.firstChild, items[i].label); put(b.lastChild, items[i].hint || ''); });
    }
  }

  function pickMenu(v, m) { // an entry ("speed") or a choice in a page ("speed:1.5")
    const [k, n] = m.split(':');
    if (k === 'off') toggleOn();
    else if (k === 'pip') pip(v);
    else if (k === 'dl') download(v);
    else if (k === 'back') openPage(v);
    else if (k === 'step') setRate(v, v.playbackRate + n / 20);
    else if (!n) openPage(v, k);
    else if (k === 'speed') setRate(v, +n);
    else { CHOICES[k](v)?.pick(+n); openPage(v); }
  }

  // -------------------------------------------------------------------- info
  const RATIOS = [['16:9', 16 / 9], ['4:3', 4 / 3], ['21:9', 21 / 9], ['1:1', 1], ['9:16', 9 / 16], ['3:2', 1.5], ['2:1', 2],
    ['1.85:1', 1.85], ['2.39:1', 2.39], ['5:4', 1.25], ['4:5', 0.8], ['3:4', 0.75]];
  const FPS = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 90, 100, 119.88, 120];
  const CODECS = [[/^avc[13]/, 'H.264'], [/^(hvc1|hev1)/, 'H.265'], [/^vp0?9/, 'VP9'], [/^vp0?8/, 'VP8'], [/^av01/, 'AV1'], [/^dv[ha]/, 'Dolby Vision']];
  const codecName = (s) => {
    for (const c of String(s || '').toLowerCase().split(',')) for (const [re, n] of CODECS) if (re.test(c.trim())) return n;
    return '';
  };
  // A plain video file (not a stream): only these can be downloaded.
  const fileUrl = (v) => {
    const u = v.currentSrc || v.src || '';
    return /^https?:/.test(u) && !/\.(m3u8|mpd)(\?|#|$)/i.test(u) && !hlsOf.has(v) ? u : '';
  };

  // Frame rate: median time between consecutive presented frames (measured while the Info panel is open).
  function measureFps(v) {
    const st = fpsOf.get(v) || {};
    fpsOf.set(v, st);
    if (st.on || !v.requestVideoFrameCallback) return;
    Object.assign(st, { on: true, d: [], last: null });
    const cb = (_, md) => {
      const dm = st.last && md.presentedFrames - st.last.f === 1 ? md.mediaTime - st.last.t : 0;
      if (dm > 0 && dm < 0.2 && st.d.push(dm) > 60) st.d.shift();
      if (st.d.length >= 10) {
        const f = 1 / [...st.d].sort((a, b) => a - b)[st.d.length >> 1], snap = FPS.find((x) => Math.abs(f / x - 1) < 0.006);
        st.fps = snap ? String(snap) : f.toFixed(1);
      }
      st.last = { f: md.presentedFrames, t: md.mediaTime };
      if (isOpen() && ui.view === 'info' && ui.v === v) v.requestVideoFrameCallback(cb);
      else st.on = false;
    };
    v.requestVideoFrameCallback(cb);
  }

  function info(v) {
    const w = v.videoWidth, h = v.videoHeight, url = v.currentSrc || v.src || '', hls = hlsOf.get(v);
    const top = quality(v)?.items.filter((it) => it.h).sort((a, b) => b.h - a.h)[0], plain = fileUrl(v);
    const rt = h ? RATIOS.find(([, x]) => Math.abs(w / h / x - 1) < 0.012) : null, ar = rt?.[1] || (h ? w / h : 0); // standard shape, if close
    const mw = top ? top.w || Math.round(top.h * ar) : plain ? w : 0, mh = top ? top.h : plain ? h : 0, fps = fpsOf.get(v)?.fps;
    let fmt = '', codec = '';
    try {
      const vjs = vjsOf(v);
      if (hls) { fmt = 'HLS'; const l = hls.levels?.[hls.currentLevel] || hls.levels?.[0]; codec = codecName(l?.videoCodec || l?.attrs?.CODECS); }
      else if (vjs) {
        const type = vjs.currentType?.() || '';
        fmt = /mpegurl/i.test(type) ? 'HLS' : /dash/i.test(type) ? 'DASH' : '';
        codec = codecName(vhsOf(vjs)?.playlists?.media?.()?.attributes?.CODECS);
      }
    } catch {}
    const type = [...v.querySelectorAll('source')].find((s) => s.src === url)?.type || '';
    const ext = (/\.(mp4|m4v|webm|mov|mkv|ogv|ogg)(\?|#|$)/i.exec(url)?.[1] || /video\/([\w-]+)/.exec(type)?.[1] || '').toLowerCase();
    fmt ||= /\.m3u8/i.test(url) ? 'HLS' : /\.mpd/i.test(url) ? 'DASH' : url.startsWith('blob:') ? 'Stream' :
      { m4v: 'MP4', webm: 'WebM', ogv: 'Ogg', ogg: 'Ogg' }[ext] || ext.toUpperCase();
    codec ||= codecName(/codecs="?([^";]+)/.exec(type)?.[1]);
    return {
      res: w ? `${w}×${h} (${qName(h, w)})` : '—',
      max: mh ? `${mw ? `${mw}×${mh}` : mh + 'p'} (${qName(mh, mw)})` : '—',
      ar: w && h ? rt?.[0] || (w / h).toFixed(2) + ':1' : '—',
      fps: fps || (v.paused ? 'Play to measure' : 'Measuring…'),
      fmt: [fmt, codec].filter(Boolean).join(' · ') || '—',
    };
  }

  // Download: same site = the browser's own download. Another site that allows it (CORS) = written straight to
  // the file you choose (nothing kept in memory); otherwise it opens in a new tab, where Ctrl+S saves it.
  async function download(v) {
    const url = fileUrl(v);
    if (ui.dl) return msg(v, `Downloading… ${ui.dl}`);
    const u = new URL(url), part = u.pathname.split('/').pop();
    let name = part || 'video.mp4';
    try { name = decodeURIComponent(name); } catch {}
    if (u.origin === location.origin) return Object.assign(document.createElement('a'), { href: url, download: name }).click();
    const ac = new AbortController();
    let file;
    ui.dl = '0%';
    ui.dlV = v;
    try {
      const res = await fetch(url, { signal: ac.signal });
      if (!res.ok) throw 0;
      file = await (await showSaveFilePicker({ suggestedName: name })).createWritable();
      const total = +res.headers.get('content-length'), reader = res.body.getReader();
      for (let c, got = 0; !(c = await reader.read()).done;) {
        await file.write(c.value);
        got += c.value.length;
        ui.dl = total ? Math.floor((got / total) * 100) + '%' : Math.floor(got / 1048576) + ' MB';
      }
      await file.close();
      msg(v, 'Download complete');
    } catch (e) {
      ac.abort();
      file?.abort().catch(() => {});
      if (e?.name !== 'AbortError') { window.open(url, '_blank'); msg(v, 'Opened in a new tab: press Ctrl+S to save it'); }
    } finally { ui.dl = null; }
  }

  // ----------------------------------------------------------------- actions
  const togglePlay = (v) => { if (v.paused) return v.play().catch(() => {}); byUs.add(v); v.pause(); };

  function seek(v, s) { // shown on the side it goes to, adding up while pressed quickly
    const { a, b } = span(v), now = Date.now(), dir = Math.sign(s);
    v.currentTime = Math.max(a, b ? Math.min(b, v.currentTime + s) : v.currentTime + s);
    skip.n = dir === skip.dir && now - skip.at < 900 ? skip.n + Math.abs(s) : Math.abs(s);
    Object.assign(skip, { dir, at: now });
    msg(v, `${dir > 0 ? '+' : '−'} ${skip.n}`, dir > 0 ? 'r' : 'l');
  }

  // The controls show the volume bar and the speaker icon; when they can't appear (before the first play) a message does.
  const volMsg = (v) => noCap(v) && msg(v, v.muted || !v.volume ? 'Muted' : `Volume ${Math.round(v.volume * 100)}%`);
  function volume(v, step) {
    v.muted = false;
    v.volume = Math.round(Math.min(1, Math.max(0, v.volume + step)) * 100) / 100;
    volMsg(v);
  }

  function speedStep(v, dir) { // next listed speed up or down, also from a speed set by the slider or the site (e.g. 1.1×)
    const r = v.playbackRate, next = dir > 0 ? SPEEDS.find((s) => s > r + 0.001) : SPEEDS.findLast((s) => s < r - 0.001);
    if (next) v.playbackRate = next;
    msg(v, rate(v.playbackRate));
  }

  function setSub(v, i) {
    subs(v).forEach((t, j) => (t.mode = j === i ? 'showing' : 'disabled'));
    if (i >= 0) lastSub.set(v, i);
  }

  function toggleCC(v) {
    const tr = subs(v), cur = tr.findIndex((t) => t.mode === 'showing');
    if (!tr.length) return msg(v, 'No subtitles');
    setSub(v, cur >= 0 ? -1 : Math.min(lastSub.get(v) ?? 0, tr.length - 1));
    msg(v, cur >= 0 ? 'Subtitles off' : 'Subtitles on');
  }

  function pip(v) {
    const fail = () => msg(v, 'Picture-in-picture not available');
    try { (document.pictureInPictureElement ? document.exitPictureInPicture() : v.requestPictureInPicture()).catch(fail); } catch { fail(); }
  }

  // Theatre, in full screen only: the picture is cropped to the screen's shape with object-view-box, so a 16:9 frame or a
  // film with black bars fills a 21:9 screen edge to edge. The crop glides in and out and follows the player's size.
  const isFull = (v) => fsV === v && !!document.fullscreenElement;
  const NOCROP = 'inset(0% 0%)';
  function toggleFill(v) {
    if (!isFull(v)) return msg(v, 'Theatre works in full screen');
    fill = !fill;
    fitFill(v);
    wake();
  }

  function fitFill(v) {
    if (!fill && !v.classList.contains('nvp-fill')) return; // the usual case
    const rb = v.clientWidth / v.clientHeight, rv = v.videoWidth / v.videoHeight;
    const to = !fill || !isFull(v) || !rb || !rv ? NOCROP : rb > rv ? `inset(${((1 - rv / rb) * 50).toFixed(2)}% 0%)` : `inset(0% ${((1 - rb / rv) * 50).toFixed(2)}%)`;
    if (to === (v.classList.contains('nvp-fill') ? v.style.getPropertyValue('--nvp-vb') : NOCROP)) return;
    const now = getComputedStyle(v).objectViewBox, from = now === 'none' ? NOCROP : now; // where a running animation is now
    fillAnim.get(v)?.cancel();
    v.classList.add('nvp-fill');
    v.style.setProperty('--nvp-vb', to);
    const a = v.animate({ objectViewBox: [from, to] }, { duration: 450, easing: EASE });
    fillAnim.set(v, a);
    a.finished.then(() => { // no crop: give the video back untouched
      if (to !== NOCROP) return;
      v.classList.remove('nvp-fill');
      v.style.removeProperty('--nvp-vb');
    }, () => {});
  }

  // Full screen = the whole page goes full screen and the video fills it from the top layer. Making the <video>
  // itself full screen would put it above everything: the controls would show but could not be clicked.
  function toggleFS(v) {
    if (document.fullscreenElement) return document.exitFullscreen().catch(() => {});
    lift(v, true);
    document.documentElement.requestFullscreen().catch(() => { lift(v, false); msg(v, 'Full screen not allowed here'); });
  }

  function lift(v, enable) { // the video over the whole page (popover), or back in its place
    if (enable === (fsV === v)) return;
    if (fsV) { pop(fsV, false); fsV.removeAttribute('popover'); fsV.classList.remove('nvp-fs'); fsV = null; }
    if (enable) {
      v.classList.add('nvp-fs');
      v.popover = 'manual';
      pop(v, true);
      fsV = v;
      v.animate({ scale: [0.96, 1] }, { duration: 300, easing: EASE }); // soft entrance
    }
    for (const l of [ui, msgL, ...centers.values()]) if (l?.host.matches(':popover-open')) raise(l.host);
    videos.forEach(fitFill); // the player changed shape: new crop
    placeCenters();
  }

  // ---------------------------------------------------------------- on / off
  const largest = (els) => { // the biggest one on screen
    let best = null, size = 0;
    for (const el of els) { const r = el.getBoundingClientRect(); if (inView(r) && area(r) > size) [best, size] = [el, area(r)]; }
    return best;
  };
  const players = () => [...videos, ...[...document.querySelectorAll('iframe')].filter((f) => area(f.getBoundingClientRect()) > innerWidth * innerHeight * 0.2)];

  function setOn(value, feedback) {
    if (value === on) return;
    const before = largest(players());
    on = value;
    if (isTop) {
      remember();
      command();
      broadcast({ on, fb: feedback, social });
    }
    if (on) { found = around = null; dirty = true; findRoots(document); scan(); }
    else { fill = false; carry = 0; [...videos].forEach((v) => release(v, true)); [...hidden.keys()].forEach(unhide); }
    // The top page shows the notice, over the biggest video or player frame: a switch that slides to its new state.
    if (!feedback || (!isTop && linked)) return;
    const box = msg((on && largest(players())) || before || document.documentElement, 'Player', 's', 1800);
    flags(box, { act: !on, off: !on });
    setTimeout(() => flags(box, { act: on }), 220);
  }
  const toggle = () => (on || hasVideo()) && setOn(!on, true);
  const toggleOn = () => (linked && !isTop ? post(page.top, 'toggle') : toggle());

  // The entry in the Tampermonkey menu, for the whole page: there only while the page, or a frame in it, has a video.
  let has, label = '', entry; // has: a video in this very document
  const id = Math.random(), framesWith = new Map(); // top page: the frames that have one, by the id each document gives itself
  function offer() {
    if (document.hidden) return;
    const now = videos.size > 0 || collect().some(eligible);
    if (now !== has) { has = now; if (!isTop) post(page.top, { has, id, social }); }
    if (isTop) command();
  }
  function command() {
    for (const [k, w] of framesWith) if (w.closed) framesWith.delete(k); // the frame was removed
    const next = !has && !framesWith.size ? '' : on ? 'Disable on this site' : 'Enable on this site';
    if (next === label) return;
    if (label) GM_unregisterMenuCommand(entry);
    if ((label = next)) entry = GM_registerMenuCommand(label, toggleOn);
  }
  const hasVideo = () => { offer(); return has || framesWith.size > 0; };

  // ------------------------------------------------------------------ frames
  // The top page owns the on/off state and passes it to every embedded frame (cross-origin too).
  const post = (w, data) => { try { w.postMessage({ [MSG]: data }, '*'); } catch {} };
  const broadcast = (data, w = page) => {
    for (let i = 0; i < w.length; i++) if (w[i]) { post(w[i], data); broadcast(data, w[i]); }
  };

  addEventListener('message', (e) => {
    const d = e.data?.[MSG];
    if (d == null) return;
    if (d === 'hello' && isTop) return post(e.source, { on, social, dpr: devicePixelRatio });
    if (d === 'toggle' && isTop) return toggle();
    if (typeof d.has === 'boolean' && isTop) { // a social post in another site doesn't count: it is never taken over
      if (!d.has) framesWith.delete(d.id); // sent while leaving, it can come without its source
      else if (e.source && (!d.social || social)) framesWith.set(d.id, e.source);
      return command();
    }
    if (typeof d.on === 'boolean' && !isTop && e.source === page.top) { linked = true; setOn(d.on && (!social || d.social), d.fb); } // not in a social post embedded elsewhere
    if (d.dpr && !isTop && e.source === page.top) frameZoom = devicePixelRatio / d.dpr; // zoom the parent put on this frame
  });
  if (!isTop) {
    post(page.top, 'hello');
    addEventListener('pagehide', () => { if (has) post(page.top, { has: has = false, id }); }); // the frame moves to another page
    addEventListener('resize', () => post(page.top, 'hello')); // zoom or screen changed: ask again
  }

  // ------------------------------------------------------------------ events
  const KEYS = {
    ' ': togglePlay, k: togglePlay, j: (v) => seek(v, -10), l: (v) => seek(v, 10), // on the sides, like the arrows
    arrowleft: (v) => seek(v, -5), arrowright: (v) => seek(v, 5),
    arrowup: (v) => volume(v, 0.05), arrowdown: (v) => volume(v, -0.05),
    m: (v) => { v.muted = !v.muted; volMsg(v); },
    f: toggleFS, z: toggleFill, i: pip, c: toggleCC, '<': (v) => speedStep(v, -1), '>': (v) => speedStep(v, 1),
  };

  // Video the keyboard talks to: the full screen one, the one under the pointer, the last clicked, or the only
  // video on the page while it's on screen (unless a link or button has the focus: Space/Enter are theirs).
  const keyTarget = (e) => [fsV, hoverV, engaged, focused() && ui.v].find((v) => v && ours(v)) ||
    (videos.size === 1 && !inAd.size && !e.composedPath()[0].closest?.('a,button,summary,[role=button]') && [...videos].find((v) => inView(v.getBoundingClientRect())));

  addEventListener('keydown', (e) => {
    if (e.code === 'KeyN' && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) { // AltGr = Ctrl+Alt
      if (isTop && !on && !hasVideo()) return; // nothing to turn on: the key is the site's
      consume(e);
      if (!e.repeat) toggleOn();
      return;
    }
    if (!on || e.ctrlKey || e.metaKey || e.altKey || isTyping(e)) return;
    const k = e.key.toLowerCase();
    if (k === 'escape' && isOpen()) { consume(e); return ui.view ? openPage(ui.v) : closeMenu(); } // page first, then the menu
    const foc = focused(); // a control reached with Tab: Space presses it, the arrows move the volume slider
    if (foc && (k === ' ' || (foc === ui.vol && k.startsWith('arrow')))) {
      e.stopPropagation();
      if (foc === ui.time || foc === ui.prog) { e.preventDefault(); foc === ui.time ? timeClick(ui.v) : togglePlay(ui.v); }
      wake();
      return showUI(ui.v);
    }
    if (foc === ui?.time && foc && k === 'enter') { consume(e); timeClick(ui.v); return wake(); }
    const v = keyTarget(e);
    const act = v && (KEYS[k] || (/^[0-9]$/.test(k) && ((x) => { const { a, b } = span(x); x.currentTime = a + ((b - a) * k) / 10; })));
    if (!act) return;
    consume(e);
    act(v);
    showUI(v);
    if (/^arrow(up|down)$/.test(k) && ui && !noCap(v)) { // the slider comes out for a moment
      ui.volBox.classList.add('peek');
      clearTimeout(ui.peek);
      ui.peek = setTimeout(() => ui.volBox.classList.remove('peek'), 1500);
    }
    wake();
  }, true);

  // Page scripts never see clicks on the video or on our layer; no browser menu there unless Shift is held.
  function guard(e) {
    e.stopPropagation();
    if (e.type === 'contextmenu' && !e.shiftKey) e.preventDefault();
  }

  // Clicks on the video: click = play/pause, double click = full screen.
  BLOCK.forEach((t) => addEventListener(t, (e) => {
    const v = on && videos.size && vidIn(e.composedPath());
    if (!v) return;
    guard(e);
    if (e.type === 'click' && e.button === 0) {
      if (!eatClick) togglePlay(v);
      eatClick = false;
      showUI(v);
    } else if (e.type === 'dblclick') toggleFS(v);
  }, true));

  // The menu closes on any click outside it (controls included, except the gear, which toggles it)...
  addEventListener('pointerdown', (e) => {
    const path = e.composedPath(), open = isOpen();
    eatClick = false;
    if (ui && path.includes(ui.host)) {
      if (open && !path.includes(ui.menu) && !path.includes(ui.btn.settings)) closeMenu();
      return (engaged = ui.v);
    }
    engaged = vidIn(path) || null;
    if (open) { closeMenu(); eatClick = true; }
  }, true);
  // ...and when the page loses focus: another window or app, an embedded frame, another tab.
  addEventListener('blur', () => {
    closeMenu();
    away = !document.hasFocus(); // still focused: the focus only went to an embedded frame
    if (away && ui?.v) cursor(ui.v, false);
  });
  addEventListener('focus', () => { away = false; if (on && hoverV) showUI(hoverV); });
  document.addEventListener('visibilitychange', () => document.hidden && closeMenu());

  addEventListener('pointermove', (e) => {
    if (!on || !videos.size) return;
    const path = e.composedPath(), v = vidIn(path) || (ui && path.includes(ui.host) ? ui.v : null);
    if (v) { hoverV = v; showUI(v); }
    else if (hoverV) { hoverV = null; leave(); }
  }, true);

  document.addEventListener('resize', (e) => videos.has(e.target) && fitFill(e.target), true); // video size known/changed
  // Media events: the centre button/ring follow every state, and the controls redraw; play, pause and picture-in-picture
  // also keep them up.
  ['play', 'pause', 'playing', 'waiting', 'seeking', 'seeked', 'canplay', 'loadeddata', 'emptied', 'ended', 'stalled', 'timeupdate',
    'volumechange', 'ratechange', 'enterpictureinpicture', 'leavepictureinpicture'].forEach((t) => document.addEventListener(t, (e) => {
    const v = e.target;
    if (!videos.has(v)) return;
    if (t === 'playing') started.add(v);
    if (t === 'play') byUs.delete(v);
    if ((t === 'play' || t === 'pause') && document.querySelector(AD_FRAME)) changed(); // an ad may be starting or over
    if (!/picture|change/.test(t)) syncCenter(v);
    if (ui?.v !== v || t === 'timeupdate') return;
    if (/^(play|pause)$|picture/.test(t) && !v.ended && ui.on) showUI(v);
    wake();
  }, true));
  addEventListener('scroll', () => { if (videos.size) { replace(); wake(); } }, { capture: true, passive: true });

  addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) { carry = 0; if (fsV) lift(fsV, false); } // left full screen: back in the page
    else if (fsV) { raise(fsV); fitFill(fsV); } // keep the video above the page in full screen
    if (ui?.v) { raise(ui.host); showUI(ui.v); wake(); }
  });

  // -------------------------------------------------------------------- font
  // Roboto, © The Roboto Project Authors (github.com/googlefonts/roboto-3-classic), SIL Open Font License 1.1 (openfontlicense.org).
  const ROBOTO = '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';

  // -------------------------------------------------------------------- init
  function init() {
    mo.observe(document.documentElement, MO_OPTS);
    findRoots(document);
    ['resize', 'fullscreenchange', 'visibilitychange'].forEach((t) => addEventListener(t, changed));
    document.documentElement.addEventListener('mouseleave', () => { hoverV = null; leave(); });
    setInterval(() => {
      if (on && (videos.size || waiting || carry)) scan(); // pages without videos: nothing to do
      offer();
    }, 1000);
    found = null; // a frame can be turned on while it still loads: look again, now that the page is complete
    scan();
    offer();
  }

  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init, { once: true }) : init();
})();
