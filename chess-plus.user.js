// ==UserScript==
// @name         Chess Plus
// @namespace    https://github.com/Kamyto/Userscripts
// @version      2.0.1
// @description  Large board and large clocks for live games on Chess.com, without theatre mode. Each clock sits next to its player's name, and yours turns red under 30 seconds.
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
      [extra-left] 0 [board-layout] min-content [sidebar] minmax(var(--sidebarMinWidth), 42rem)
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
      .player-component { flex-direction: column; align-items: stretch; gap: 1.4rem; }
      .player-bottom { flex-direction: column-reverse; }
      .player-playerContent { flex: none; width: 100%; }
      @container (min-width: 260px) { .player-playerContent { zoom: 1.3; } }

      .clock-component {
        flex: none; justify-content: center; width: 100%; min-width: 0; max-width: none; height: auto;
        padding: 1.4rem 1rem; border-radius: .8rem; opacity: 1; background: #1f1e1b;
        span { font-size: calc(135cqw / var(--cp-chars, 5)); line-height: 1; white-space: nowrap; opacity: 1; color: #a3a19c; text-shadow: none; }
        &.clock-player-turn { background: #81b64c; span { color: #1b1a18; } }
        &[data-low] { background: #5a2320; span { color: #ffd9d4; } }
        &[data-low].clock-player-turn { background: #d0342c; span { color: #fff; } }
      }
      .clock-icon-icon { display: none; }
    }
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
