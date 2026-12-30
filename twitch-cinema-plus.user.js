// ==UserScript==
// @name         Twitch Cinema+
// @name:en      Twitch Cinema Plus
// @name:it      Twitch Cinema Plus
// @namespace    local.twitch-fullwindow-favorites
// @version      6.2.5
// @description  The video fills the window above the Twitch header, with the chat floating over it on a transparent, blurred background. Favorite channels are pinned in the top bar and at the top of the sidebar. The top bar is tidied up without moving Twitch's own buttons. Settings panel included.
// @author       Kamyto
// @license      MIT
// @homepageURL  https://github.com/Kamyto/Userscripts
// @supportURL   https://github.com/Kamyto/Userscripts/issues
// @updateURL    https://raw.githubusercontent.com/Kamyto/Userscripts/main/twitch-cinema-plus.user.js
// @downloadURL  https://raw.githubusercontent.com/Kamyto/Userscripts/main/twitch-cinema-plus.user.js
// @match        https://www.twitch.tv/*
// @noframes
// @icon         https://raw.githubusercontent.com/Kamyto/Userscripts/main/icons/twitch-cinema-plus.png?v=2
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// ==/UserScript==

/* Player: on a live channel or a VOD the video fills the window above the header, the chat floats over it (scroll
   down for the rest of the site). Theatre mode is turned off once when a channel opens; turned on by you (Alt+T),
   the layout steps aside. If Twitch changes its page and the video ends up wrong, this part switches itself off.
   Favorites: the star in the top bar pins/unpins the open channel; Tampermonkey menu to edit the list.
   Top bar: compact search in the middle, Bits and ad-free buttons hidden; Twitch's buttons are restyled, never moved.
   Settings: the sliders button next to the star, or the Tampermonkey menu. Changes apply at once, in every open tab. */

(() => {
  'use strict';
  const STYLE_ID = 'tfp-style';
  if (document.getElementById(STYLE_ID)) return;   // already running in this page

  // ===== Settings (changed from the panel, no need to edit them here) =====
  const SETTINGS = {   // default, min, max, step, unit
    chatOpacity: [50, 0, 100, 5, '%'],     // chat background (0 = transparent, 100 = Twitch dark)
    chatBlur: [12, 0, 30, 1, 'px'],        // blur of the video behind the chat
    searchWidth: [300, 200, 480, 10, 'px'],
    refresh: [60, 30, 300, 15, 's'],       // favorites' live status refresh (visible tab only)
  };
  const CLIENT_ID = 'kimne78kx3ncx6brgo4mv6wki5h1ko';   // public client id of twitch.tv itself

  // ===== Helpers =====
  const RESERVED = new Set(('directory videos clips settings subscriptions inventory drops wallet search downloads friends messages p u ' +
    'turbo prime store jobs moderator popout embed broadcast following login signup logout payments bits help legal team event events ' +
    'activate redeem privacy').split(' '));   // Twitch pages, not channels
  const LOGIN_RE = /^[a-z0-9_]{2,25}$/;
  function pageChannel() {   // login of the open channel (/name, /name/videos...), or null
    const seg = (location.pathname.split('/')[1] || '').toLowerCase();
    return LOGIN_RE.test(seg) && !RESERVED.has(seg) ? seg : null;
  }
  // DOM writes only when something really changes
  function setAttr(el, name, value) {
    if (value === null || value === false) { if (el.hasAttribute(name)) el.removeAttribute(name); }
    else if (el.getAttribute(name) !== String(value)) el.setAttribute(name, value);
  }
  const setText = (el, value) => { if (el.textContent !== value) el.textContent = value; };
  const setClass = (el, name, on) => el.classList.toggle(name, !!on);
  function setVar(name, value) {
    const st = document.documentElement.style;
    if (value === null) st.removeProperty(name); else if (st.getPropertyValue(name) !== value) st.setProperty(name, value);
  }

  // ===== Saved settings =====
  const SETTINGS_KEY = 'settings';
  const settings = {};
  function loadSettings(v) {   // missing or invalid values fall back to the defaults
    v = v && typeof v === 'object' ? v : {};
    for (const [key, [def, min, max]] of Object.entries(SETTINGS))
      settings[key] = Number.isFinite(v[key]) ? Math.min(max, Math.max(min, v[key])) : def;
    settings.motion = typeof v.motion === 'boolean' ? v.motion : !matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  loadSettings(GM_getValue(SETTINGS_KEY, null));

  // The style reads the settings from variables on <html> (re-asserted on every pass, in case the page removes them)
  function applySettings() {
    const alpha = settings.chatOpacity / 100;
    setVar('--tfp-alpha', String(alpha));
    setVar('--tfp-tint', Math.min(1, Math.max(alpha, 0.2) + 0.15).toFixed(2));
    setVar('--tfp-blur', settings.chatBlur ? `blur(${settings.chatBlur}px)` : 'none');
    setVar('--tfp-search-w', settings.searchWidth + 'px');
    setClass(document.documentElement, MOTION, settings.motion);
  }

  // ===== Style =====
  const ON = 'tfp-on', CHAT_OPEN = 'tfp-chat-open', MOTION = 'tfp-motion';   // on <html>: layout active, chat open, animations on
  const PLAYER = '.persistent-player', CHAT = '.channel-root__right-column', P = `html.${ON}`, C = `${P} ${CHAT}`;
  const MENU = '.top-nav__menu', LEFT = `${MENU} > :has([data-a-target="home-link"])`, SEARCH = `${MENU} > :has([data-a-target="nav-search-box"])`;
  const RIGHT = `${MENU} > :has([data-a-target="user-menu-toggle"], [data-a-target="login-button"])`;

  const css = `
/* ===== Player ===== */
/* one single page scroll, no scrollbar; the site starts one window lower, Twitch's containers grow with their content */
${P} { overflow-x: hidden !important; overflow-y: auto !important; scrollbar-width: none !important; }
${P} body { overflow: visible !important; height: auto !important; }
${P} #root { height: auto !important; min-height: 0 !important; padding-top: 100vh !important; }
${P} div:has(> div > .top-nav) { position: static !important; overflow: visible !important; height: auto !important; }
${P} div:has(> .top-nav) { height: auto !important; }
${P} div:has(> .twilight-main), ${P} .twilight-main, ${P} .twilight-main > .scrollable-area {
  position: static !important; overflow: visible !important; height: auto !important; }
${P} .root-scrollable__wrapper { position: static !important; }
${P} .twilight-main, ${P} .twilight-main > .scrollable-area, ${P} .root-scrollable__wrapper, ${P} .channel-root { min-width: 0 !important; }
/* sticky header and channel list. z-index as Twitch's: player 5 < chat 900 < header 1000 < popups 2000 */
${P} .top-nav { position: sticky !important; top: 0 !important; z-index: 1000 !important; }
${P} div:has(> .side-nav) { position: sticky !important; top: var(--tfp-nav-h, 5rem) !important;
  height: calc(100vh - var(--tfp-nav-h, 5rem)) !important; align-self: flex-start !important; }
${P} ${PLAYER} { position: absolute !important; top: 0 !important; left: 0 !important; right: auto !important; bottom: auto !important;
  width: 100% !important; height: 100vh !important; max-height: none !important; transform: none !important; z-index: 5 !important; }
${P} ${PLAYER} .tw-aspect { height: 100% !important; max-height: none !important; }
${P} ${PLAYER} .video-player, ${P} ${PLAYER} .video-player__container { max-height: none !important; }
${P} div:has(> .channel-info-content) { margin-top: 0 !important; min-height: 0 !important; }
/* the box behind the player stays (Subscribe / Gift panels open in it): empty, transparent, click-through */
${P} .channel-root { position: relative !important; }
${P} .channel-root__player { pointer-events: none !important; left: 0 !important; right: auto !important; width: 100% !important; overflow-x: clip !important; }
${P} .channel-root__player > div > div[style*="background-color"], ${P} .channel-root__player-background { background: transparent !important; }
${P} .channel-root__player [class*="support-panel"], ${P} .channel-root__player [role="dialog"], ${P} .channel-root__player .tw-balloon {
  pointer-events: auto !important; }
${P} .channel-root__player .support-panel-container { position: absolute !important; top: var(--tfp-panel-top, 90px) !important;
  right: 20px !important; left: auto !important; bottom: auto !important; max-height: none !important;
  height: min(60rem, calc(100vh - var(--tfp-nav-h, 5rem) - var(--tfp-panel-top, 90px) - 10px)) !important; z-index: 800 !important; }
/* chat on the right over the video, with its collapse arrow */
${P} .right-column, ${P} .right-column > div { position: static !important; }
${C} { position: absolute !important; top: 0 !important; bottom: auto !important; height: 100vh !important; right: -34rem !important;
  left: auto !important; z-index: 900 !important; background: transparent !important; }
${P} .right-column__toggle-visibility { position: absolute !important; top: 10px !important; left: auto !important;
  right: calc(34rem - 42px) !important; transform: none !important; z-index: 901 !important; }
${P} .right-column--collapsed .right-column__toggle-visibility { top: 15px !important; right: 10px !important; }
${P} .channel-root__info--with-chat .channel-info-content { width: auto !important; }
/* blur on a pseudo-element: on the chat itself it would become the box of its "position: fixed" popups */
${C}::before { content: ""; position: absolute; inset: 0; z-index: -1; pointer-events: none;
  background: rgba(24, 24, 27, var(--tfp-alpha)); backdrop-filter: var(--tfp-blur); }
html.tw-root--theme-light.${ON} ${CHAT} { color-scheme: dark; --color-text-base: #efeff1; --color-text-alt: #efeff1; --color-text-alt-2: #d3d3d9;
  --color-background-base: #18181b; --color-background-alt: #26262c; --color-background-alt-2: #26262c; --color-background-body: #0e0e10; color: #efeff1; }
/* backgrounds made see-through by fixBg (attribute repeated to win over the rules below) */
${P} [data-tfp-bg][data-tfp-bg][data-tfp-bg][data-tfp-bg][data-tfp-bg] { background-color: var(--tfp-bg) !important; }
${C} > div, ${C} .stream-chat-header, ${C} .chat-room, ${C} .chat-room__content, ${C} .stream-chat, ${C} .chat-shell, ${C} .chat-input,
${C} .font-scale--default { background: transparent !important; }
${C} .chat-wysiwyg-input-box { background: rgba(0, 0, 0, 0.25) !important; }
${C} .scrollable-area { scrollbar-width: none !important; }
/* banners on top of the chat (drops, pinned messages...): see-through, pushing the messages down */
${C} .community-highlight { background: rgba(24, 24, 27, var(--tfp-alpha)) !important; backdrop-filter: var(--tfp-blur) !important; }
${C} .chat-room__content > div:first-child:not(:has(.chat-input, [data-a-target="chat-scroller"])) div { background-color: transparent !important; }
${C} .chat-room__content div:has(> div > [class*="community-highlight-stack__scroll-area"]),
${C} .chat-room__content div:has(> div > div > [class*="community-highlight-stack__scroll-area"]) { position: relative !important; top: auto !important; }
${P}.${CHAT_OPEN} ${PLAYER} .player-controls { padding-right: 34rem !important; }

/* ===== Top bar: Bits, ad-free and "More" buttons hidden (Luna / Prime offers stays), compact search, centered on wide windows ===== */
${RIGHT} > :has([data-a-target="top-nav-get-bits-button"]),
${RIGHT} > :has([data-a-target="tw-core-button-label-text"]):not(:has([data-a-target="login-button"], [data-a-target="signup-button"], [data-a-target="user-menu-toggle"])),
${LEFT} > :has([data-a-target="ellipsis-button"]) { display: none !important; }
${SEARCH} [data-a-target="nav-search-box"] { width: var(--tfp-search-w) !important; max-width: 100% !important; }
${SEARCH} [data-a-target="tray-search-input"] input { height: 36px !important; border-radius: 18px 0 0 18px !important; padding-left: 16px !important; }
${SEARCH} [data-a-target="tray-search-input"]:has(button) button { height: 36px !important; border-radius: 0 18px 18px 0 !important; }
@media (min-width: 1200px) {
  ${MENU} { position: relative !important; }
  ${LEFT} { display: contents !important; }
  ${LEFT} > * { order: 1; }
  #tfp-favs { order: 2; max-width: calc(50% - var(--tfp-search-w) / 2 - 90px); }
  ${LEFT} > :has([data-a-target="browse-link"]) { order: 3; }
  ${RIGHT} { order: 4; flex: 0 0 auto !important; width: auto !important; min-width: 0 !important; }
  ${SEARCH} { position: absolute !important; top: 0 !important; bottom: 0 !important; left: 50% !important; width: var(--tfp-search-w) !important;
    max-width: none !important; margin: 0 !important; padding: 0 !important; flex: none !important; transform: translateX(-50%) !important;
    display: flex !important; align-items: center !important; justify-content: center !important; }
}

/* ===== Favorites: top bar ===== */
#tfp-favs { display: flex; align-items: center; align-self: center; flex: 0 1 auto; min-width: 0; max-width: 30vw; height: 36px;
  margin: 0 auto 0 6px; padding: 0 3px; box-sizing: border-box; border-radius: 18px; background: rgba(83, 83, 95, 0.38); }
#tfp-favs .tfp-strip { display: flex; align-items: center; gap: 10px; min-width: 0; height: 100%; padding: 0 3px;
  overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
#tfp-favs .tfp-sep { flex: 0 0 1px; height: 20px; margin: 0 3px 0 6px; background: rgba(83, 83, 95, 0.48); }
#tfp-favs .tfp-strip:empty, #tfp-favs .tfp-strip:empty + .tfp-sep,
#tfp-favs .tfp-star[hidden] { display: none; }
.tfp-chip { position: relative; display: block; flex: 0 0 30px; width: 30px; height: 30px; border-radius: 50%; }
.tfp-chip:hover { transform: scale(1.08); }
.tfp-pic { display: block; width: 30px; height: 30px; border-radius: 50%; object-fit: cover; background: #3a3a3d; }
.tfp-chip.is-offline .tfp-pic, .tfp-item.is-offline .tfp-pic { opacity: 0.8; filter: grayscale(1) contrast(0.85); }
/* ring around the avatar: red = live, purple = open channel; the picture shrinks a little to leave a gap */
.tfp-chip.is-live, .tfp-item.is-live .tfp-av { box-shadow: 0 0 0 2px var(--color-fill-live, #eb0400); }
.tfp-chip.is-current, .side-nav--collapsed .tfp-item.is-current .tfp-av { box-shadow: 0 0 0 2px var(--color-text-link, #bf94ff); }
:is(.tfp-chip, .tfp-item).is-live .tfp-pic, .tfp-chip.is-current .tfp-pic, .side-nav--collapsed .tfp-item.is-current .tfp-pic { clip-path: circle(13.5px); }
.tfp-btn { display: flex; align-items: center; justify-content: center; flex: 0 0 30px; width: 30px; height: 30px; padding: 0; margin: 0;
  border: 0; border-radius: 50%; background: none; color: var(--color-text-alt-2, #d3d3d9); cursor: pointer; }
.tfp-btn:hover, .tfp-btn[aria-expanded="true"] { background: rgba(83, 83, 95, 0.48); color: var(--color-text-base, #efeff1); }
.tfp-star[aria-pressed="true"] { color: var(--color-text-link, #bf94ff); }
.tfp-btn svg, #tfp-side .tfp-mark svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; }
.tfp-star[aria-pressed="true"] svg { fill: currentColor; }
.tfp-gear svg { stroke-linecap: round; }
:is(.tfp-chip, .tfp-item, .tfp-btn, .tfp-remove):focus-visible { outline: 2px solid var(--color-text-link, #bf94ff); outline-offset: -2px; }

/* ===== Favorites: sidebar (collapsed: a star, then the avatars) ===== */
#tfp-side { padding: 4px 0 6px; }
#tfp-side .tfp-head { display: flex; align-items: center; height: 32px; padding: 0 10px 0 8px; }
#tfp-side .tfp-title { margin: 0; font-size: 14px; font-weight: 600; line-height: 20px; color: var(--color-text-base, #efeff1); }
#tfp-side .tfp-mark { display: none; color: var(--color-text-alt-2, #d3d3d9); }
#tfp-side .tfp-empty { display: none; margin: 0; padding: 0 10px 6px 8px; font-size: 13px; line-height: 18px; color: var(--color-text-alt-2, #d3d3d9); }
#tfp-side.is-empty .tfp-empty { display: block; }
.tfp-item { position: relative; display: flex; align-items: center; gap: 8px; height: 45px; padding: 5px 10px 5px 8px; box-sizing: border-box;
  color: inherit !important; text-decoration: none !important; }
.tfp-item:hover { background: var(--color-background-interactable-hover, rgba(83, 83, 95, 0.48)); }
.tfp-item.is-current .tfp-name { color: var(--color-text-link, #bf94ff); }
.tfp-av { position: relative; flex: 0 0 30px; width: 30px; height: 30px; border-radius: 50%; }
.tfp-txt { display: block; flex: 1 1 auto; min-width: 0; }
.tfp-name, .tfp-game { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tfp-name { font-size: 14px; font-weight: 600; line-height: 18px; color: var(--color-text-base, #efeff1); }
.tfp-game { font-size: 13px; line-height: 17px; color: var(--color-text-alt-2, #d3d3d9); }
.tfp-game:empty { display: none; }
.tfp-meta { flex: 0 0 auto; font-size: 13px; line-height: 17px; color: var(--color-text-alt-2, #d3d3d9); }
.tfp-remove { position: absolute; top: 50%; right: 8px; transform: translateY(-50%); display: none; align-items: center; justify-content: center;
  width: 26px; height: 26px; padding: 0; margin: 0; border: 0; border-radius: 50%; background: var(--color-background-alt, #26262c);
  color: var(--color-text-alt-2, #d3d3d9); cursor: pointer; }
.tfp-remove:hover { background: var(--color-background-alt-2, #35353b); color: var(--color-text-base, #efeff1); }
.tfp-remove svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
:is(.tfp-item:hover, .tfp-item:focus-visible, .tfp-item:has(:focus-visible)) .tfp-remove { display: flex; }
:is(.tfp-item:hover, .tfp-item:focus-visible, .tfp-item:has(:focus-visible)) .tfp-meta { visibility: hidden; }
.side-nav--collapsed #tfp-side .tfp-title, .side-nav--collapsed #tfp-side .tfp-txt, .side-nav--collapsed #tfp-side .tfp-meta,
.side-nav--collapsed #tfp-side .tfp-remove, .side-nav--collapsed #tfp-side .tfp-empty { display: none !important; }
.side-nav--collapsed #tfp-side .tfp-head { justify-content: center; padding: 0; }
.side-nav--collapsed #tfp-side .tfp-mark { display: block; }
.side-nav--collapsed #tfp-side .tfp-item { justify-content: center; padding: 5px 0; }

/* ===== Tooltip (Twitch style) ===== */
#tfp-tip { position: fixed; left: 0; top: 0; z-index: 5000; max-width: 320px; padding: 5px 8px; border-radius: 4px; box-sizing: border-box;
  background: var(--color-background-tooltip, #fff); color: var(--color-text-tooltip, #0e0e10);
  font: 600 13px/1.35 var(--font-base, Inter, Roobert, "Helvetica Neue", Arial, sans-serif);
  box-shadow: var(--shadow-elevation-2, 0 4px 8px rgba(0, 0, 0, 0.6)); pointer-events: none; opacity: 0; visibility: hidden; }
#tfp-tip.is-on { opacity: 1; visibility: visible; }
#tfp-tip .tfp-tip-sub { display: block; font-weight: 400; }
#tfp-tip .tfp-tip-title { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-weight: 400; }
#tfp-tip .tfp-tip-live { color: var(--color-fill-live, #eb0400); }

/* ===== Settings panel ===== */
#tfp-panel { position: fixed; top: 66px; left: 16px; z-index: 4000; width: 300px; max-height: calc(100vh - 82px); overflow-y: auto; box-sizing: border-box;
  padding: 14px 16px 16px; border-radius: 8px; background: var(--color-background-base, #18181b); color: var(--color-text-base, #efeff1);
  border: 1px solid rgba(83, 83, 95, 0.48); box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
  font: 400 13px/1.4 var(--font-base, Inter, Roobert, "Helvetica Neue", Arial, sans-serif); opacity: 0; visibility: hidden; }
#tfp-panel.is-on { opacity: 1; visibility: visible; }
#tfp-panel .tfp-phead { display: flex; align-items: center; justify-content: space-between; margin: 0 -6px 8px 0; }
#tfp-panel h2 { margin: 0; font-size: 15px; font-weight: 600; line-height: 20px; color: inherit; }
#tfp-panel label { display: block; padding: 8px 0; cursor: pointer; }
#tfp-panel .tfp-row { display: flex; justify-content: space-between; gap: 12px; }
#tfp-panel output { color: var(--color-text-alt-2, #d3d3d9); font-variant-numeric: tabular-nums; }
#tfp-panel input { accent-color: #9147ff; cursor: pointer; }
#tfp-panel input[type="range"] { display: block; width: 100%; height: 18px; margin: 4px 0 0; }
#tfp-panel input[type="checkbox"] { width: 16px; height: 16px; margin: 1px 0 0; }
#tfp-panel .tfp-reset { margin-top: 8px; padding: 6px 12px; border: 0; border-radius: 16px; background: rgba(83, 83, 95, 0.38); color: inherit;
  font: inherit; font-weight: 600; cursor: pointer; }
#tfp-panel .tfp-reset:hover { background: rgba(83, 83, 95, 0.55); }
#tfp-panel :focus-visible { outline: 2px solid var(--color-text-link, #bf94ff); outline-offset: 2px; }

/* ===== Animations (can be turned off in the panel) ===== */
html.${MOTION} .tfp-chip { transition: transform 0.15s ease-out, box-shadow 0.25s; }
html.${MOTION} .tfp-av { transition: box-shadow 0.25s; }
html.${MOTION} .tfp-pic { transition: opacity 0.25s, filter 0.25s, clip-path 0.25s; }
html.${MOTION} :is(.tfp-btn, .tfp-item, .tfp-remove, .tfp-reset) { transition: background-color 0.15s, color 0.15s; }
html.${MOTION} #tfp-tip { translate: 0 3px; transition: opacity 0.14s ease-out, translate 0.14s ease-out, visibility 0.14s; }
html.${MOTION} #tfp-panel { translate: 0 -6px; transition: opacity 0.18s ease-out, translate 0.18s ease-out, visibility 0.18s; }
html.${MOTION} :is(#tfp-tip, #tfp-panel).is-on { translate: 0 0; transition-duration: 0.14s, 0.14s, 0s; }
/* chat sliding in and out: Twitch hides its container at once when it closes, so the container waits for the slide to end */
html.${MOTION}.${ON} ${CHAT} { transition: transform 0.28s cubic-bezier(0.2, 0.7, 0.2, 1) !important; }
html.${MOTION}.${ON} ${CHAT}--expanded { animation: tfp-slide 0.28s cubic-bezier(0.2, 0.7, 0.2, 1); }
html.${MOTION}.${ON} .right-column > div:has(${CHAT}) { transition: display 0.28s allow-discrete !important; }
@keyframes tfp-slide { from { translate: 34rem 0; } }
html.${MOTION}.${ON} .right-column__toggle-visibility { transition: right 0.28s cubic-bezier(0.2, 0.7, 0.2, 1), top 0.28s !important; }
`;
  const injectStyle = () => document.getElementById(STYLE_ID) || (document.head || document.documentElement)
    .appendChild(Object.assign(document.createElement('style'), { id: STYLE_ID, textContent: css }));

  // ===== Player =====
  const THEATRE_ANY = '.persistent-player--theatre, .right-column--theatre, .channel-root__scroll-area--theatre-mode';
  const PANEL_BUTTONS = ['follow-button', 'gift-button', 'subscribe-button', 'share-button', 'report-button-more-button']
    .map(t => `.channel-info-content [data-a-target="${t}"]`).join(', ');
  // suspended: switched off on this page (layout mismatch); sawNormal: theatre mode was off at least once on this page
  let active = false, suspended = false, sawNormal = false, exitTries = 0, lastExit = 0, layoutPath = null, activeSince = 0, badSince = 0;

  function isWatchPage() {   // live channel or VOD (not the channel's offline home page)
    const path = location.pathname.replace(/\/+$/, ''), m = path.match(/^\/([A-Za-z0-9_]{2,25})(?:\/home)?$/);
    const ok = /^\/videos\/\d+$/.test(path) || (!!m && !RESERVED.has(m[1].toLowerCase()) && !document.querySelector('.channel-root--home'));
    return ok && !!document.querySelector(PLAYER) && !!document.getElementById('root') && !!document.querySelector('.top-nav');
  }

  // Leaves theatre mode (one attempt every 2.5 s max) with the player's button, recognised by its "alt+t" shortcut
  // (the same in every language), or else with the shortcut itself
  function exitTheatre() {
    const now = Date.now();
    if (now - lastExit < 2500) return false;
    lastExit = now;
    const btn = document.querySelector('button[data-a-target="player-theatre-mode-button"]') ||
      [...document.querySelectorAll(`${PLAYER} button[aria-label]`)].find(b => /alt\s*\+\s*t\b/i.test(b.getAttribute('aria-label')));
    if (btn && !btn.disabled) btn.click();
    else for (const type of ['keydown', 'keyup'])
      document.body.dispatchEvent(new KeyboardEvent(type, { key: 't', code: 'KeyT', keyCode: 84, which: 84, altKey: true, bubbles: true, cancelable: true }));
    return true;
  }

  // Header height (for the sticky channel list); the Subscribe / Gift panel hangs below the lowest channel button
  function updateVars() {
    const nav = document.querySelector('.top-nav'), box = document.querySelector('.channel-root__player');
    if (nav) setVar('--tfp-nav-h', (Math.round(nav.getBoundingClientRect().height) || 50) + 'px');
    if (!box) return;
    const base = box.getBoundingClientRect().top;
    let bottom = 0;
    for (const b of document.querySelectorAll(PANEL_BUTTONS)) {
      const r = b.getBoundingClientRect();
      if (r.width && r.left > window.innerWidth / 3 && r.bottom > bottom) bottom = r.bottom;
    }
    setVar('--tfp-panel-top', (bottom ? Math.min(500, Math.max(60, Math.round(bottom - base + 12))) : 90) + 'px');
  }

  // Solid chat backgrounds (events, subs...) become see-through: dark greys vanish, colours stay as a tint.
  // Popups, menus and cards (Twitch, FFZ, BTTV, 7TV) keep theirs.
  const BG_SKIP = '.tw-balloon, [role="dialog"], [role="menu"], [role="tooltip"], [role="listbox"], .viewer-card-layer, .chat-room__viewer-card, ' +
    '.emote-picker, [data-a-target="chat-settings-balloon"], .chat-input__textarea, [class*="balloon"], [class*="tooltip"], [class*="popover"], ' +
    '[class*="popup"], [class*="menu"], [class*="modal"], [class*="picker"]';
  const BG_TAGS = new Set('DIV SECTION ARTICLE LI P SPAN ASIDE HEADER FOOTER'.split(' '));
  const MESSAGES = '[data-a-target="chat-scroller"]';
  let bgObserver = null, bgRoot = null, bgQueue = [], bgFrame = 0, bgLastPass = 0, bgLastFull = 0;

  function bgFor(el) {   // see-through replacement of the element's background, or null to leave it alone
    if (!BG_TAGS.has(el.tagName) || el.hasAttribute('data-tfp-bg')) return null;
    const m = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(getComputedStyle(el).backgroundColor);   // solid colours only (checked first: cheap)
    if (!m) return null;
    const skip = el.closest(BG_SKIP);
    if (skip && (!bgRoot || bgRoot.contains(skip))) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 100 || r.height < 12) return null;   // badges, avatars, thin bars
    const c = m.slice(1).map(Number), grey = Math.max(...c) - Math.min(...c) < 30 && Math.max(...c) < 90;
    return grey ? 'transparent' : `rgba(${c.join(', ')}, var(--tfp-tint))`;
  }
  // All reads first, then all writes: the browser computes the styles once instead of once per element
  function fixBgTrees(roots, skipMessages) {
    const seen = new Set(), found = [];
    const visit = el => {
      if (seen.has(el)) return;
      seen.add(el);
      const bg = bgFor(el);
      if (bg) found.push([el, bg]);
      if (skipMessages && el.matches(MESSAGES)) return;
      for (const child of el.children) visit(child);
    };
    for (const root of roots) if (root.isConnected) visit(root);
    for (const [el, bg] of found) { el.style.setProperty('--tfp-bg', bg); el.setAttribute('data-tfp-bg', ''); }
  }
  function runBgQueue() { const queue = bgQueue; bgQueue = []; bgFrame = 0; fixBgTrees(queue); }

  // New chat elements are fixed on the next frame. For those changed in place: every 5 s a pass around the messages,
  // every 30 s one that includes them. Nothing runs in a hidden tab: a full pass follows when it is shown again
  function watchBackgrounds() {
    const col = document.querySelector(CHAT);
    if (!col || document.hidden) return;
    if (col !== bgRoot) {
      bgObserver?.disconnect();
      bgRoot = col;
      bgObserver = new MutationObserver(list => {
        if (document.hidden) { bgLastFull = bgLastPass = 0; return; }
        for (const rec of list) for (const n of rec.addedNodes) if (n.nodeType === 1) bgQueue.push(n);
        if (!bgFrame && bgQueue.length) bgFrame = requestAnimationFrame(runBgQueue);
      });
      bgObserver.observe(col, { childList: true, subtree: true });
      bgLastFull = bgLastPass = 0;
    }
    const now = Date.now();
    if (now - bgLastPass < 5000) return;
    const full = now - bgLastFull >= 30000;
    bgLastPass = now;
    if (full) bgLastFull = now;
    fixBgTrees([col], !full);
  }
  function unwatchBackgrounds() {
    bgObserver?.disconnect();
    cancelAnimationFrame(bgFrame);
    bgObserver = bgRoot = null; bgQueue = []; bgFrame = 0;
    for (const el of document.querySelectorAll('[data-tfp-bg]')) { el.style.removeProperty('--tfp-bg'); el.removeAttribute('data-tfp-bg'); }
  }

  function setActive(on) {
    setClass(document.documentElement, ON, on);   // re-asserted on every pass, in case the page removes it
    if (active === on) return;
    active = on;
    activeSince = badSince = 0;
    window.scrollTo(0, 0);   // start at the video (back to the top when switching off)
    if (!on) {
      unwatchBackgrounds();
      document.documentElement.classList.remove(CHAT_OPEN);
      setVar('--tfp-nav-h', null);
      setVar('--tfp-panel-top', null);
    }
  }

  // Safety check: video at the top filling the window, site right below; wrong for 1.5 s: switched off on this page
  function checkLayout() {
    const now = Date.now();
    if (!activeSince) activeSince = now;
    if (now - activeSince < 1500 || window.innerHeight < 200 || document.hidden) return;
    const p = document.querySelector(PLAYER), nav = document.querySelector('.top-nav');
    if (!p || !nav) return;
    const sy = window.scrollY, h = window.innerHeight, pr = p.getBoundingClientRect();
    if (Math.abs(pr.top + sy) <= 3 && Math.abs(pr.height - h) <= 3 && pr.width >= document.documentElement.clientWidth * 0.9 &&
      (sy > 5 || Math.abs(nav.getBoundingClientRect().top - h) <= 3)) badSince = 0;
    else if (!badSince) badSince = now;
    else if (now - badSince >= 1500) { suspended = true; setActive(false); }
  }

  function syncPlayer() {
    if (location.pathname !== layoutPath) {   // Twitch changes page without reloading: start from scratch
      layoutPath = location.pathname;
      sawNormal = suspended = false;
      exitTries = activeSince = badSince = 0;
      if (active) window.scrollTo(0, 0);
    }
    if (!isWatchPage()) return setActive(false);
    const fullscreen = !!document.fullscreenElement, theatre = !!document.querySelector(THEATRE_ANY);
    if (!theatre) sawNormal = true;
    if (theatre && !sawNormal && !fullscreen && exitTries < 2 && exitTheatre()) exitTries++;
    const want = !suspended && !theatre && !fullscreen;
    setActive(want);
    if (!want) return;
    setClass(document.documentElement, CHAT_OPEN, document.querySelector(CHAT + '--expanded'));
    updateVars();
    watchBackgrounds();
    checkLayout();
  }

  // ===== Favorites: list and live status =====
  const KEY = 'channels', CACHE_KEY = 'channelCache';   // logins; names, avatars, last live state (instant first paint)
  const cleanLogin = s => String(s).trim().toLowerCase().replace(/^.*twitch\.tv\//, '').replace(/^@/, '').split(/[/?#\s]/)[0];
  function normalize(v) {
    if (typeof v === 'string') v = v.split(/[\s,;]+/);
    if (!Array.isArray(v)) return [];
    return [...new Set(v.map(x => cleanLogin(x && typeof x === 'object' ? x.login || '' : x)).filter(c => LOGIN_RE.test(c)))];
  }

  let favorites = normalize(GM_getValue(KEY, [])), cacheJson = '';
  const info = new Map();   // login -> { name, pic, live, viewers (null = not known yet), game, title }
  try {
    const cache = GM_getValue(CACHE_KEY, {}) || {};
    for (const [login, c] of Object.entries(cache)) info.set(login, { name: c.n || login, pic: c.p || '', live: !!c.l, viewers: null, game: '', title: '' });
    cacheJson = JSON.stringify(cache);
  } catch {}

  function saveCache() {
    const obj = {};
    for (const login of favorites) { const i = info.get(login); if (i) obj[login] = { n: i.name, p: i.pic, l: i.live ? 1 : 0 }; }
    const json = JSON.stringify(obj);
    if (json !== cacheJson) { cacheJson = json; GM_setValue(CACHE_KEY, obj); }
  }

  function setFavorites(list, save) {   // (not saved when it comes from another tab)
    favorites = normalize(list);
    if (save) GM_setValue(KEY, favorites);
    nextFetch = 0;
    renderFavorites(true);
    refreshInfo();
  }
  const toggleFavorite = login => setFavorites(favorites.includes(login) ? favorites.filter(c => c !== login) : [...favorites, login], true);

  const GQL = 'query($logins:[String!]){users(logins:$logins){login displayName profileImageURL(width:70) stream{viewersCount title game{displayName}}}}';
  let nextFetch = 0, failures = 0, fetching = false, infoVersion = 0;   // infoVersion: bumped on every update

  async function fetchUsers(logins) {
    const res = await fetch('https://gql.twitch.tv/gql', { method: 'POST', headers: { 'Client-Id': CLIENT_ID }, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ query: GQL, variables: { logins } }) });
    const users = res.ok && (await res.json())?.data?.users;
    if (!Array.isArray(users)) throw new Error('Twitch API: HTTP ' + res.status);
    return users;
  }

  async function refreshInfo() {
    if (fetching || document.hidden || !favorites.length || Date.now() < nextFetch) return;
    fetching = true;
    const planned = nextFetch = Date.now() + settings.refresh * 1000;
    try {
      const groups = [];   // 100 channels per request at most
      for (let i = 0; i < favorites.length; i += 100) groups.push(fetchUsers(favorites.slice(i, i + 100)));
      for (const u of (await Promise.all(groups)).flat()) {
        if (!u) continue;   // channel that no longer exists
        const s = u.stream;
        info.set(u.login.toLowerCase(), { name: u.displayName || u.login, pic: u.profileImageURL || '', live: !!s,
          viewers: s?.viewersCount || 0, game: s?.game?.displayName || '', title: s?.title || '' });
      }
      failures = 0;
      infoVersion++;
      saveCache();
      renderFavorites();
    } catch {   // retry after 5 s, 10 s, 20 s... up to the normal pace (at once if the list has changed meanwhile)
      if (nextFetch === planned) nextFetch = Math.min(planned, Date.now() + 5000 * 2 ** Math.min(failures++, 6));
    } finally { fetching = false; }
  }

  // ===== Favorites: top bar and sidebar =====
  const ordered = () => [...favorites.filter(l => info.get(l)?.live), ...favorites.filter(l => !info.get(l)?.live)];   // live first
  const viewersFmt = new Intl.NumberFormat(document.documentElement.lang || undefined);   // 8467, 27.958 as Twitch's sidebar
  const SVG_STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.6l2.55 5.17 5.7.83-4.13 4.02.98 5.68L12 16.6l-5.1 2.7.98-5.68L3.75 9.6l5.7-.83z"/></svg>';
  const SVG_GEAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.6"/><circle cx="8" cy="16" r="2.6"/></svg>';
  const SVG_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';
  const ITEM_HTML = '<span class="tfp-av"><img class="tfp-pic" alt=""></span>' +
    '<span class="tfp-txt"><span class="tfp-name"></span><span class="tfp-game"></span></span>' +
    '<span class="tfp-meta"></span>' +
    `<button type="button" class="tfp-remove" data-tfp-tip="right" aria-label="Remove from favorites">${SVG_X}</button>`;
  const statusText = i => !i.live ? 'Offline' : i.viewers === null ? 'Live' : viewersFmt.format(i.viewers);
  // our boxes are kept: if Twitch redraws the place they sit in, the same boxes go back in
  let bar = null, strip = null, star = null, gear = null, side = null, sideList = null, renderedKey = '';

  // Keeps the children of `box` in the order of `logins`, reusing the nodes already there; the ones that move glide to
  // their new place, the new ones fade in (not on the first fill)
  function syncNodes(box, logins, make, update) {
    const old = new Map([...box.children].map(n => [n.dataset.tfpLogin, n]));
    const changed = [...old.keys()].join() !== logins.join();
    const before = changed && old.size && settings.motion ? new Map([...old].map(([login, n]) => [login, n.getBoundingClientRect()])) : null;
    let ref = box.firstElementChild;
    for (const login of logins) {
      const node = old.get(login) || make(login);
      old.delete(login);
      update(node, login);
      if (node === ref) ref = ref.nextElementSibling;
      else box.insertBefore(node, ref);
    }
    for (const node of old.values()) node.remove();
    if (!before) return;
    const moves = [...box.children].map(n => [n, before.get(n.dataset.tfpLogin), n.getBoundingClientRect()]);
    for (const [node, from, to] of moves) {
      if (!to.width) continue;
      if (!from) node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, easing: 'ease-out' });
      else if (from.width && (Math.abs(from.left - to.left) > 1 || Math.abs(from.top - to.top) > 1))
        node.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: 'none' }],
          { duration: 280, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
    }
  }

  function makeLink(cls, login, tip, html) {
    const a = Object.assign(document.createElement('a'), { className: cls, href: '/' + login });
    Object.assign(a.dataset, { tfpLogin: login, tfpTip: tip });
    a.innerHTML = html;
    return a;
  }

  function updateCommon(a, login, cur) {
    const i = info.get(login), img = a.querySelector('img');
    setAttr(a, 'aria-label', (i?.name || login) + (i?.live ? ' (live)' : ''));
    setClass(a, 'is-live', i?.live);
    setClass(a, 'is-offline', !i?.live);
    setClass(a, 'is-current', login === cur);
    if (i?.pic && img.getAttribute('src') !== i.pic) img.src = i.pic;
    return i;
  }

  function mountBar() {   // right after the Twitch logo
    const home = document.querySelector(`${MENU} [data-a-target="home-link"]`);
    if (!home) return null;
    if (!bar) {
      bar = Object.assign(document.createElement('div'), { id: 'tfp-favs', innerHTML: '<div class="tfp-strip"></div><span class="tfp-sep"></span>' +
        `<button type="button" class="tfp-btn tfp-star" data-tfp-tip="bottom">${SVG_STAR}</button>` +
        `<button type="button" class="tfp-btn tfp-gear" data-tfp-tip="bottom" aria-label="Twitch Cinema Plus settings" aria-expanded="false">${SVG_GEAR}</button>` });
      [strip, , star, gear] = bar.children;
      strip.addEventListener('wheel', e => {   // vertical wheel scrolls the favorites sideways when they do not all fit
        if (strip.scrollWidth <= strip.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        strip.scrollLeft += e.deltaY;
        e.preventDefault();
      }, { passive: false });
      star.addEventListener('click', e => {
        e.preventDefault();
        const cur = pageChannel();
        if (cur) toggleFavorite(cur);
      });
      gear.addEventListener('click', () => { hideTip(); togglePanel(); });
    }
    if (bar.previousElementSibling !== home) home.after(bar);
    return bar;
  }

  function renderBar(list, cur) {
    syncNodes(strip, list, login => makeLink('tfp-chip', login, 'bottom', '<img class="tfp-pic" alt="">'), (a, login) => updateCommon(a, login, cur));
    const pinned = !!cur && favorites.includes(cur);
    setAttr(star, 'hidden', !cur);
    setAttr(star, 'aria-pressed', String(pinned));
    setAttr(star, 'aria-label', pinned ? 'Remove from favorites' : 'Add to favorites');
  }

  function mountSide() {   // above Twitch's first section (Followed Channels)
    const first = document.querySelector('#side-nav .side-nav-section');
    if (!first) return null;
    if (!side) {
      side = Object.assign(document.createElement('div'), { id: 'tfp-side' });
      side.setAttribute('role', 'group');
      side.setAttribute('aria-label', 'Favorites');
      side.innerHTML = `<div class="tfp-head"><span class="tfp-mark">${SVG_STAR}</span><h3 class="tfp-title">Favorites</h3></div>` +
        '<div class="tfp-list"></div><p class="tfp-empty">Open a channel and click the star in the top bar to pin it here.</p>';
      sideList = side.children[1];
    }
    if (side.nextElementSibling !== first) first.parentElement.insertBefore(side, first);
    return side;
  }

  function renderSide(list, cur) {
    syncNodes(sideList, list, login => makeLink('tfp-item', login, 'right', ITEM_HTML), (a, login) => {
      const i = updateCommon(a, login, cur), [, txt, meta] = a.children;
      setText(txt.firstElementChild, i?.name || login);
      setText(txt.lastElementChild, i?.live ? i.game : '');
      setText(meta, i ? statusText(i) : '');
    });
    setClass(side, 'is-empty', !list.length);
  }

  function renderFavorites(force) {
    const inBar = !!mountBar(), inSide = !!mountSide(), cur = pageChannel();
    const key = [favorites.join(), cur, infoVersion, inBar, inSide].join('|');
    if (!force && key === renderedKey) return;
    renderedKey = key;
    const list = ordered();
    if (inBar) renderBar(list, cur);
    if (inSide) renderSide(list, cur);
  }

  // A click on a favorite switches channel without reloading, as Twitch's own links do: a new history entry,
  // then its router follows it (Ctrl / Shift / middle click: browser default, e.g. new tab)
  function openChannel(login) {
    if (location.pathname.toLowerCase() === '/' + login) return window.scrollTo(0, 0);
    history.pushState(null, '', '/' + login);
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
  }

  document.addEventListener('click', e => {
    const target = e.target instanceof Element ? e.target : null, remove = target?.closest('.tfp-remove');
    if (remove) {
      e.preventDefault();
      e.stopPropagation();
      const login = remove.closest('[data-tfp-login]')?.dataset.tfpLogin;
      if (login) toggleFavorite(login);
      return hideTip();
    }
    const link = target?.closest('a[data-tfp-login]');
    if (!link || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    hideTip();
    openChannel(link.dataset.tfpLogin);
  });

  // ===== Settings panel =====
  const PANEL_ROWS = [['chatOpacity', 'Chat background opacity', 'chat'], ['chatBlur', 'Chat background blur', 'chat'],
    ['searchWidth', 'Search bar width', 'header'], ['refresh', 'Refresh favorites every', '']];
  let panel = null, lastReveal = 0;

  function buildPanel() {
    panel = Object.assign(document.createElement('div'), { id: 'tfp-panel' });
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Twitch Cinema Plus settings');
    panel.innerHTML = `<div class="tfp-phead"><h2>Twitch Cinema Plus</h2><button type="button" class="tfp-btn tfp-close" aria-label="Close">${SVG_X}</button></div>` +
      PANEL_ROWS.map(([key, label, shows]) => {
        const [, min, max, step] = SETTINGS[key];
        return `<label><span class="tfp-row"><span>${label}</span><output></output></span>` +
          `<input type="range" name="${key}" data-shows="${shows}" min="${min}" max="${max}" step="${step}"></label>`;
      }).join('') +
      '<label class="tfp-row"><span>Animations</span><input type="checkbox" name="motion"></label>' +
      '<button type="button" class="tfp-reset">Reset to defaults</button>';
    panel.addEventListener('input', e => {
      const el = e.target;
      settings[el.name] = el.type === 'checkbox' ? el.checked : Number(el.value);
      settingsChanged();
      reveal(el.dataset.shows);
    });
    panel.addEventListener('change', () => GM_setValue(SETTINGS_KEY, { ...settings }));   // saved when the slider is released
    panel.addEventListener('click', e => {
      if (e.target.closest('.tfp-close')) togglePanel(false);
      if (e.target.closest('.tfp-reset')) { loadSettings(null); GM_setValue(SETTINGS_KEY, { ...settings }); settingsChanged(); }
    });
    for (const type of ['keydown', 'keyup', 'keypress']) panel.addEventListener(type, e => {   // arrows and space are not for the player
      e.stopPropagation();
      if (type === 'keydown' && e.key === 'Escape') togglePanel(false);
    });
  }

  function settingsChanged() {
    applySettings();
    nextFetch = Math.min(nextFetch, Date.now() + settings.refresh * 1000);
    if (!panel) return;
    for (const el of panel.querySelectorAll('input')) {
      if (el.type === 'checkbox') { el.checked = settings.motion; continue; }
      el.value = settings[el.name];
      setText(el.previousElementSibling.lastElementChild, `${settings[el.name]} ${SETTINGS[el.name][4]}`);
    }
  }

  // With the video layout on, chat and header are one window apart: scrolls to the one being adjusted
  function reveal(what) {
    if (!active || !what || Date.now() - lastReveal < 700) return;
    const top = what === 'chat' ? 0 : window.innerHeight, away = what === 'chat' ? window.scrollY > 5 : window.scrollY < top - 5;
    if (!away) return;
    lastReveal = Date.now();
    window.scrollTo({ top, behavior: settings.motion ? 'smooth' : 'auto' });
  }

  const panelOpen = () => !!panel?.isConnected && panel.classList.contains('is-on');
  function togglePanel(open = !panelOpen()) {
    if (!open && !panelOpen()) return;
    if (!panel) buildPanel();
    if (!panel.isConnected) document.body.appendChild(panel);
    if (open) {
      settingsChanged();
      const r = gear?.isConnected ? gear.getBoundingClientRect() : null;
      panel.style.left = Math.round(Math.max(16, Math.min(r?.width ? r.left - 20 : 16, window.innerWidth - 316))) + 'px';
      panel.getBoundingClientRect();   // first opening: the starting state is needed for the animation
    }
    const hadFocus = panel.contains(document.activeElement);
    setClass(panel, 'is-on', open);
    if (gear) setAttr(gear, 'aria-expanded', String(open));
    if (open) panel.querySelector('input').focus({ preventScroll: true, focusVisible: false });
    else if (hadFocus) { if (gear?.isConnected) gear.focus({ preventScroll: true, focusVisible: false }); else document.activeElement.blur(); }
  }
  document.addEventListener('mousedown', e => {   // a click elsewhere closes it
    if (panelOpen() && e.target instanceof Node && !panel.contains(e.target) && !gear?.contains(e.target)) togglePanel(false);
  }, true);

  // ===== Tooltip =====
  let tip = null, tipTarget = null, tipTimer = 0;
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

  function tipHtml(el) {
    const login = el.dataset.tfpLogin;
    if (!login) return esc(el.getAttribute('aria-label') || '');   // star, settings and remove buttons
    const i = info.get(login), name = esc(i?.name || login);
    if (!i) return name;
    // offline: nothing for the rows of the expanded sidebar, which already say it all
    if (!i.live) return el.classList.contains('tfp-item') && !el.closest('.side-nav--collapsed') ? '' : `${name}<span class="tfp-tip-sub">Offline</span>`;
    return `${name}${i.game ? ' · ' + esc(i.game) : ''}` + (i.title ? `<span class="tfp-tip-title">${esc(i.title)}</span>` : '') +
      `<span class="tfp-tip-sub"><span class="tfp-tip-live">●</span> ${esc(statusText(i))}</span>`;
  }

  function hideTip() { clearTimeout(tipTimer); tipTarget = null; tip?.classList.remove('is-on'); }

  function showTip(el) {
    if (!el.isConnected) return;
    const html = tipHtml(el);
    if (!html) return hideTip();
    if (!tip?.isConnected) {
      tip = Object.assign(document.createElement('div'), { id: 'tfp-tip' });
      tip.setAttribute('role', 'tooltip');
      document.body.appendChild(tip);
    }
    tip.innerHTML = html;
    tip.classList.add('is-on');
    const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect(), right = el.dataset.tfpTip === 'right';
    const x = Math.max(6, Math.min(right ? r.right + 8 : r.left + r.width / 2 - t.width / 2, window.innerWidth - t.width - 6));
    const y = Math.max(6, Math.min(right ? r.top + r.height / 2 - t.height / 2 : r.bottom + 8, window.innerHeight - t.height - 6));
    tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  document.addEventListener('mouseover', e => {
    const el = e.target instanceof Element ? e.target.closest('[data-tfp-tip]') : null;
    if (el === tipTarget) return;
    clearTimeout(tipTimer);
    tipTarget = el;
    if (!el) return tip?.classList.remove('is-on');
    tipTimer = setTimeout(() => showTip(el), tip?.classList.contains('is-on') ? 0 : 250);   // between favorites: no delay
  });
  document.addEventListener('focusin', e => {   // keyboard navigation
    const el = e.target instanceof Element && e.target.matches(':focus-visible') ? e.target.closest('[data-tfp-tip]') : null;
    if (!el) return;
    clearTimeout(tipTimer);
    tipTarget = el;
    showTip(el);
  });
  document.addEventListener('focusout', e => { if (tipTarget && tipTarget === e.target) hideTip(); });
  // the page or the sidebar scrolls under the tooltip: hidden (not when the chat scrolls by itself)
  window.addEventListener('scroll', e => {
    if (tipTarget && (e.target === document || (e.target instanceof Node && e.target.contains(tipTarget)))) hideTip();
  }, { capture: true, passive: true });
  document.addEventListener('mousedown', hideTip, true);

  // ===== Tampermonkey menu, other tabs, main loop =====
  GM_registerMenuCommand('Pin / unpin the open channel', () => { const cur = pageChannel(); if (cur) toggleFavorite(cur); else alert('Open a channel page first.'); });
  GM_registerMenuCommand('Edit favorite channels…', () => {
    const input = prompt('Favorite channels, in your order (separated by commas):', favorites.join(', '));
    if (input !== null) setFavorites(input, true);
  });
  GM_registerMenuCommand('Settings…', () => togglePanel(true));
  if (typeof GM_addValueChangeListener === 'function') {
    GM_addValueChangeListener(SETTINGS_KEY, (name, oldValue, newValue, remote) => { if (remote) { loadSettings(newValue); settingsChanged(); } });
    GM_addValueChangeListener(KEY, (name, oldValue, newValue, remote) => remote && setFavorites(newValue));
  }

  function tick() { applySettings(); injectStyle(); syncPlayer(); renderFavorites(); refreshInfo(); }
  document.addEventListener('fullscreenchange', tick);
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('resize', tick);
  window.addEventListener('popstate', () => setTimeout(tick, 50));
  let soon = 0, later = 0;   // after a click, update right away (a burst of clicks counts as one)
  document.addEventListener('click', () => {
    clearTimeout(soon); clearTimeout(later);
    soon = setTimeout(tick, 50); later = setTimeout(tick, 600);
  }, true);
  setInterval(tick, 1000);   // Twitch does not reload the page when you change channel
  tick();
})();
