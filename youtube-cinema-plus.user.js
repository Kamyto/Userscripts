// ==UserScript==
// @name         YouTube Cinema+
// @name:en      YouTube Cinema Plus
// @name:it      YouTube Cinema Plus
// @namespace    youtubecinemaplus
// @version      2026.15
// @description  Fills the window with the YouTube player and moves the masthead below the video. T switches between the full window player and the classic YouTube view. Keeps YouTube's native Ambient mode.
// @author       Kamyto
// @license      MIT
// @homepageURL  https://github.com/Kamyto/Userscripts
// @supportURL   https://github.com/Kamyto/Userscripts/issues
// @updateURL    https://raw.githubusercontent.com/Kamyto/Userscripts/main/youtube-cinema-plus.user.js
// @downloadURL  https://raw.githubusercontent.com/Kamyto/Userscripts/main/youtube-cinema-plus.user.js
// @icon         https://raw.githubusercontent.com/Kamyto/Userscripts/main/icons/youtube-cinema-plus.png?v=2
// @match        https://www.youtube.com/*
// @run-at       document-start
// @noframes
// @grant        none
// ==/UserScript==

// Based on "Resize YT To Window Size" by Zren (MIT license): https://github.com/Zren/ResizeYoutubePlayerToWindowSize

(() => {
    'use strict';

    // The full window player is tied to YouTube's theater mode: T (or the theater button)
    // switches between it and the classic view, and YouTube remembers the choice.
    // :not(#_) only raises the specificity, so these rules win over YouTube's stylesheets.
    const css = `
html.ytcp:not(#_) {
    scrollbar-width: none;
    & body { margin-top: 100vh; }
    & ytd-app { position: static !important; }
    & #page-manager.ytd-app { padding-top: var(--ytd-masthead-height, var(--ytd-toolbar-height)); }

    /* Player: fills the window at the top of the page */
    & ytd-watch-flexy[full-bleed-player] :is(#full-bleed-container, #player-full-bleed-container) {
        position: static;
        height: 0;
        min-height: 0;
    }
    & :is(#movie_player, .html5-video-container, .html5-main-video) {
        width: 100% !important;
        min-width: 100% !important;
        max-width: 100% !important;
        height: 100vh !important;
        min-height: 100vh !important;
        max-height: 100vh !important;
    }
    & .html5-main-video { inset: 0 !important; }
    & .ytp-fit-cover-video .html5-main-video { object-fit: contain !important; }
    & .ytp-cued-thumbnail-overlay { z-index: 10; }
    & .ytp-cued-thumbnail-overlay-image { background-size: contain !important; }
    & .ytp-cards-button { top: 0; }
    & #error-screen { z-index: 11; }
    /* Black bars, except with Ambient mode on (.ytp-transparent): its glow is drawn behind the player */
    & #movie_player:not(.ytp-transparent) { background-color: #000; }

    /* Masthead: right below the video, back at the top once the video is scrolled out of view */
    &.ytcp-video #masthead-container.ytd-app {
        position: absolute;
        top: 100vh;
        z-index: 0;
    }
    & #skip-navigation.ytd-masthead { top: -150vh; }
}`;

    const root = document.documentElement;
    const style = document.createElement('style');
    style.textContent = css;
    root.append(style);

    // YouTube stores the theater choice in the "wide" cookie only until the browser closes:
    // copy it into a cookie that lasts a year, so the choice survives restarts.
    const keepTheaterChoice = () => {
        const wide = document.cookie.match(/(?:^|;\s*)wide=([01])/);
        if (wide) document.cookie = `wide=${wide[1]}; domain=.youtube.com; path=/; max-age=31536000; secure`;
    };

    const watchPages = document.getElementsByTagName('ytd-watch-flexy');
    let lastFullWindow = null;
    const update = () => {
        const fullWindow = [...watchPages].some(page => page.matches('[theater]:not([hidden]):not([player-unavailable])'));
        if (fullWindow !== lastFullWindow) {
            lastFullWindow = fullWindow;
            setTimeout(keepTheaterChoice, 1000); // after YouTube has written its cookie
        }
        root.classList.toggle('ytcp', fullWindow);
        root.classList.toggle('ytcp-video', scrollY <= innerHeight);
    };

    // Follow theater mode, page changes (hidden watch page) and unavailable videos.
    new MutationObserver(update).observe(root, { subtree: true, attributeFilter: ['theater', 'hidden', 'player-unavailable'] });
    document.addEventListener('yt-navigate-finish', update);
    addEventListener('scroll', update, { passive: true });
    addEventListener('resize', update);
    addEventListener('pagehide', keepTheaterChoice);
    keepTheaterChoice();
    update();
})();
