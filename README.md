<h1 align="center">Userscripts</h1>

<p align="center">Scripts for videos and chess in the browser.</p>

| | Script | What it does | |
|:---:|---|---|:---:|
| <img src="icons/youplayer.png" width="64" height="64" alt="YouPlayer icon"> | **[YouPlayer](#youplayer)** | One clean player on the sites you choose | [**Install**](https://raw.githubusercontent.com/Kamyto/Userscripts/main/youplayer.user.js) |
| <img src="icons/youtube-cinema-plus.png" width="64" height="64" alt="YouTube Cinema Plus icon"> | **[YouTube Cinema Plus](#youtube-cinema-plus)** | The YouTube video fills the window | [**Install**](https://raw.githubusercontent.com/Kamyto/Userscripts/main/youtube-cinema-plus.user.js) |
| <img src="icons/twitch-cinema-plus.png" width="64" height="64" alt="Twitch Cinema Plus icon"> | **[Twitch Cinema Plus](#twitch-cinema-plus)** | Full window streams with the chat over the video, and pinned favorites | [**Install**](https://raw.githubusercontent.com/Kamyto/Userscripts/main/twitch-cinema-plus.user.js) |
| <img src="icons/chess-plus.png" width="64" height="64" alt="Chess Plus icon"> | **[Chess Plus](#chess-plus)** | Large board, clocks and captured pieces for live games on Chess.com | [**Install**](https://raw.githubusercontent.com/Kamyto/Userscripts/main/chess-plus.user.js) |

## How to install

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. In Chrome and Edge, open the details page of the Tampermonkey extension and allow user scripts (or turn on developer mode in older versions).
3. Click **Install** in the table above and confirm in the page that opens.

Tampermonkey then checks this repository and installs new versions by itself.

## YouPlayer

Replaces the video players of websites with a single one: full-width progress bar, controls in round pills and keyboard shortcuts.

<p align="center">
  <img src="docs/youplayer-controls.png" width="720" alt="YouPlayer over a video, with the progress bar and the controls in round pills">
</p>

| Settings menu | Preview on the progress bar |
| --- | --- |
| <img src="docs/youplayer-menu.png" width="400" alt="The menu of the gear, with picture-in-picture, download, info and playback speed"> | <img src="docs/youplayer-preview.png" width="400" alt="A small preview of the video above the progress bar"> |

- Speed, quality, subtitles, audio language, picture-in-picture and download, when the video allows them
- Preview over the progress bar on plain video files
- Theatre mode in full screen: crops the black bars, for example with a film on a 21:9 screen
- Steps aside while the site shows an ad
- Off until you want it: open a page with a video, click the Tampermonkey icon and choose **Enable on this site**. It stays on for the whole site, until you choose **Disable on this site**. On pages without a video the entry is not there
- It does not run on YouTube, Twitch and the main subscription services (Netflix, Disney+, Prime Video...)

| Key | Action |
|---|---|
| <kbd>Alt</kbd> + <kbd>N</kbd> | Turn the player on or off on this site |
| <kbd>Space</kbd> or <kbd>K</kbd> | Play or pause |
| <kbd>←</kbd> <kbd>→</kbd> | Back or forward 5 seconds |
| <kbd>J</kbd> <kbd>L</kbd> | Back or forward 10 seconds |
| <kbd>↑</kbd> <kbd>↓</kbd> | Volume |
| <kbd>M</kbd> | Mute |
| <kbd>0</kbd> - <kbd>9</kbd> | Jump to 0-90% of the video |
| <kbd>F</kbd> | Full screen |
| <kbd>Z</kbd> | Theatre mode, in full screen |
| <kbd>I</kbd> | Picture-in-picture |
| <kbd>C</kbd> | Subtitles |
| <kbd>&lt;</kbd> <kbd>&gt;</kbd> | Speed |

## YouTube Cinema Plus

The player fills the whole window, and the rest of YouTube is right below it: scroll down for the search bar, the description and the comments.

<p align="center">
  <img src="docs/youtube-window.png" width="720" alt="A YouTube video filling the whole window">
</p>

<p align="center">
  <img src="docs/youtube-below.png" width="720" alt="The same page scrolled down: search bar, title and description right below the video">
  <br>
  <sub>Scrolling down: the rest of YouTube is right below the video</sub>
</p>

- <kbd>T</kbd> switches between the full window and the classic view
- Your choice is remembered after the browser restarts
- YouTube's Ambient mode keeps working

## Twitch Cinema Plus

The stream fills the window, and the chat floats over it on a transparent, blurred background. The rest of Twitch is right below: scroll down to reach it.

<p align="center">
  <img src="docs/twitch-chat.png" width="720" alt="The stream filling the window, with the chat over it on a blurred background">
</p>

<p align="center">
  <img src="docs/twitch-favorites.png" width="720" alt="The page scrolled down, with the favorite channels in the top bar and in the sidebar">
  <br>
  <sub>Scrolling down: favorite channels in the top bar and in the sidebar, with a red ring around the live ones</sub>
</p>

- Favorite channels pinned in the top bar and in the sidebar, with their live status. The star in the top bar adds or removes the open channel
- Tidier top bar, with the search in the middle and without the Bits and ad-free buttons. The Luna button, to claim the Prime games, stays
- Settings for the opacity and blur of the chat, the search bar, the refresh of the favorites and the animations
- <kbd>Alt</kbd> + <kbd>T</kbd> goes back to Twitch's own theatre mode

## Chess Plus

A large board for live games on Chess.com with the clocks in plain sight, without theatre mode.

<p align="center">
  <img src="docs/chess-board.png" width="720" alt="The Chess Plus layout: clocks and captured pieces on the left, board in the middle, moves on the right">
</p>

<p align="center">
  <img src="docs/chess-low-time.png" width="480" alt="Your clock in red at 23 seconds, with the captured pieces above it">
  <br>
  <sub>Under 30 seconds your clock turns red</sub>
</p>

- Your opponent's clock is right below their name, yours is right above your name
- The clock of the player to move is green. Yours turns red under 30 seconds
- Captured pieces are redrawn larger next to each clock, with the point advantage: pawns on the first row, the others below
- The moves stay on the right of the board, in a wider panel with larger text when there is room
- Made for wide screens: under 1800 pixels, in theatre mode and on the other pages, Chess.com keeps its own layout

## Credits

- YouTube Cinema Plus is based on [Resize YT To Window Size](https://github.com/Zren/ResizeYoutubePlayerToWindowSize) by Zren (MIT).
- YouPlayer includes a small copy of the [Roboto](https://github.com/googlefonts/roboto-3-classic) font (SIL Open Font License 1.1).

The full notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

The screenshots use sample names, chat messages and pictures. The YouTube ones show [Big Buck Bunny](https://peach.blender.org/), © Blender Foundation, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).

## Disclaimer

- These are unofficial, personal projects. They are not affiliated with, endorsed by or sponsored by YouTube, Google, Twitch, Amazon, Chess.com or any other site.
- YouTube, Twitch, Chess.com and all other names and trademarks belong to their respective owners. They are used here only to say which site each script works on.
- The scripts change how a site looks in your own browser. The terms of a site may not allow this: read them first, and use the scripts at your own risk, including any effect on your account.
- Chess Plus only moves and resizes parts of the page. It does not read the position, suggest moves or play for you. Chess.com may still restrict third-party software: if in doubt, turn it off while you play.
- Download only videos you have the right to download.
- The software is provided "as is", without warranty of any kind. See the [license](LICENSE).

## License

[MIT](LICENSE)
