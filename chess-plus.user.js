// ==UserScript==
// @name         Chess Plus
// @namespace    https://github.com/Kamyto/Userscripts
// @version      2.1.1
// @description  Large board, clocks, captured pieces and move list for live games on Chess.com, without theatre mode. Your clock turns red under 30 seconds.
// @author       Kamyto
// @license      MIT
// @homepageURL  https://github.com/Kamyto/Userscripts
// @supportURL   https://github.com/Kamyto/Userscripts/issues
// @updateURL    https://raw.githubusercontent.com/Kamyto/Userscripts/main/chess-plus.user.js
// @downloadURL  https://raw.githubusercontent.com/Kamyto/Userscripts/main/chess-plus.user.js
// @icon         https://raw.githubusercontent.com/Kamyto/Userscripts/main/icons/chess-plus.png?v=2
// @match        https://www.chess.com/*
// @run-at       document-start
// @noframes
// @grant        none
// ==/UserScript==

(() => {
  'use strict';

  const LOW_TIME = 30; // seconds
  const LIVE = /^\/(game\/(live\/)?\d|live\b|play\/online\b)/;
  const root = document.documentElement;

  // Captured pieces, redrawn because the site's own icons are too small to enlarge: [left edge, width, drawing]
  const PIECES = {
    pawn: [10, 25, '<circle cx="22.5" cy="14" r="7"/><path d="M15 36q1-11 5-16h5q4 5 5 16z"/><rect x="11" y="35" width="23" height="6" rx="2.5"/>'],
    knight: [9, 27, '<path d="M13 36c0-8 8-10 7-16l-6 4-5-4 7-9 1-6 5 4c10 2 13 12 11 27z"/><rect x="10" y="35" width="25" height="6" rx="2.5"/>'],
    bishop: [9, 27, '<circle cx="22.5" cy="6" r="3"/><path d="M22.5 9c6 4 9 9 7 14l-3 4 2 9h-12l2-9-3-4c-2-5 1-10 7-14z"/><rect x="10" y="35" width="25" height="6" rx="2.5"/>'],
    rook: [8, 29, '<path d="M11 6h6v4h3V6h5v4h3V6h6v9l-4 4v12l3 5H12l3-5V19l-4-4z"/><rect x="9" y="35" width="27" height="6" rx="2.5"/>'],
    queen: [4.5, 36, '<path d="M8 13l7 9 1-13 6.5 12L29 9l1 13 7-9-5 23H13z"/><circle cx="8" cy="12" r="2.6"/><circle cx="16" cy="8" r="2.6"/><circle cx="29" cy="8" r="2.6"/><circle cx="37" cy="12" r="2.6"/><rect x="11" y="35" width="23" height="6" rx="2.5"/>'],
  };
  const COLORS = { w: 'fill="#f4f1ea"', b: 'fill="#4a4743" stroke="#cfcac1" stroke-width="1.6"' };
  const pieceRules = Object.entries(PIECES).flatMap(([name, [x, width, shape]]) => Object.entries(COLORS).map(([side, paint]) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} 2 ${width} 40"><g ${paint}>${shape}</g></svg>`;
    return `[class*="pieces-${side}-"][class*="${name}"] { --w: ${width / 40}; background-image: url("data:image/svg+xml,${encodeURIComponent(svg)}"); }`;
  })).join('\n') + [2, 3, 4, 5, 6, 7, 8].map(n => `[class*="-${n}-"] { --n: ${n}; }`).join('\n');

  const style = document.createElement('style');
  style.textContent = `
@media (min-width: 1800px) {
  html.chess-plus body.board-layout:not(.theatre-mode, .double-board) {
    --playerHeight: 0rem;
    --gutterBoardToTopPlayer: 0rem;
    --cp-gap: 4.4rem;
    --cp-clocks: clamp(16rem, 14vw, 32rem);
    --cp-side: calc(var(--verticalNavWidth, 0rem) + 1.6rem + var(--cp-clocks) + var(--cp-gap));
    --cp-max: calc(100vw - var(--cp-side) - var(--boardControlsWidth) - var(--sidebarMinWidth) - var(--adWidth, 0rem) - 1.6rem);
    --boardMaxWidth: min(var(--cp-max), var(--modifiedBoardWidth, var(--cp-max)));
    --boardLayoutChessboardBoardMargin: 0;
    padding-inline: 0;
    grid-template-columns:
      [left-gutter] calc(max(var(--cp-side), 50vw - var(--boardWidth) / 2 - 30.2rem) - var(--evalAndGutter))
      [extra-left] 0 [board-layout] min-content [sidebar] minmax(var(--sidebarMinWidth), 58rem)
      [ad] var(--adWidth, 0) [right-gutter] 1fr [videos] 0 [extraneous-dom] 0;

    &.pseudo-3d { --boardTopGutter: 2.5rem; }
    &.outside-coords { --gutterBoardToBottomPlayer: 2.4rem; }
    &.with-visible-evaluation { --cp-gap: calc(var(--evalAndGutter) + 1.6rem); }

    .board-layout-main > .board-layout-player {
      position: absolute;
      right: calc(100% - var(--evalAndGutter) + var(--cp-gap));
      width: var(--cp-clocks);
      height: auto;
      margin: 0;
      container-type: inline-size;
      &.board-layout-top { top: 0; }
      &.board-layout-bottom { top: auto; bottom: calc(100% - var(--boardHeight)); }
    }
    .board-layout-player {
      .player-component { display: grid; grid: "avatar name score" 1fr "avatar sub score" auto "clock clock clock" auto "pieces pieces pieces" auto / auto 1fr auto; column-gap: 1.2rem; }
      .player-bottom { grid: "pieces pieces pieces" auto "clock clock clock" auto "avatar name score" 1fr "avatar sub score" auto / auto 1fr auto; }
      .player-playerContent, .player-tagline { display: contents; }
      /* Anything not listed below, such as the score of a series of rematches, goes to the right of the name */
      :is(.player-playerContent, .player-tagline) > * { grid-area: score; align-self: center; }
      .player-playerContent > .player-avatar { grid-area: avatar; }
      .player-tagline > .cc-user-block-component { grid-area: name; min-width: 0; }
      .player-tagline > .player-game-over-component { grid-area: sub; }
      @container (min-width: 260px) { .player-playerContent > :not(.player-tagline), .player-tagline > :not(.player-pieces) { zoom: 1.3; } }

      /* Captured pieces: pawns on the first row, the others below */
      .player-tagline > .player-pieces {
        grid-area: pieces; display: block; padding: 1.4rem 1.6rem; border-radius: .8rem; background: #262421;
        &:has(.captured-pieces-icons:empty + :empty) { visibility: hidden; }
        > div { display: flex; align-items: center; justify-content: space-between; }
      }
      .captured-pieces-icons:not(:empty) { flex: 1; display: flex; flex-wrap: wrap; gap: .4rem; --h: 3.2rem; }
      @container (min-width: 300px) { .captured-pieces-icons:not(:empty) { --h: 4.2rem; } }
      .captured-pieces-icons > * { flex: none; margin: 0; height: var(--h); width: calc(var(--n, 1) * var(--w) * var(--h)); background-position: 0 0; background-repeat: repeat-x; background-size: auto 100%; }
      .captured-pieces-icons > [class*="pawn"] { margin-right: 100%; }
      ${pieceRules}
      .captured-pieces-score { font-size: 3.2rem; font-weight: 700; line-height: 1; color: #a6d96f; }

      .clock-component {
        grid-area: clock; margin-block: 1.4rem; justify-content: center; width: 100%; min-width: 0; max-width: none; height: auto;
        padding: 1.4rem 1rem; border-radius: .8rem; opacity: 1; background: #1f1e1b;
        span { font-size: calc(135cqw / var(--cp-chars, 5)); line-height: 1; white-space: nowrap; opacity: 1; color: #a3a19c; text-shadow: none; }
        &.clock-player-turn { background: #81b64c; span { color: #1b1a18; } }
        &[data-low] { background: #5a2320; span { color: #ffd9d4; } }
        &[data-low].clock-player-turn { background: #d0342c; span { color: #fff; } }
      }
      .clock-icon-icon { display: none; }
    }

    .board-layout-sidebar { container-type: inline-size; }
    @container (min-width: 540px) { .sidebar-component { zoom: 1.5; } }
  }
}`;

  const update = () => {
    const live = LIVE.test(location.pathname);
    if (root.classList.contains('chess-plus') !== live) {
      root.classList.toggle('chess-plus', live);
      setTimeout(() => dispatchEvent(new Event('resize')), 50);
    }
    if (!live) return;
    if (!style.isConnected) (document.head || root).append(style);

    for (const clock of document.querySelectorAll('.board-layout-player .clock-component')) {
      const time = clock.textContent.trim();
      const seconds = time.split(':').reduce((total, part) => total * 60 + parseFloat(part), 0);
      clock.toggleAttribute('data-low', seconds < LOW_TIME && !!clock.closest('.board-layout-bottom'));
      clock.style.setProperty('--cp-chars', Math.max(5, time.length));
    }
  };

  update();
  setInterval(update, 250);
})();
