<div align="center">

<img src="src/icons/icon.png" alt="Mochy Music Desktop" width="112" height="112" />

# Mochy Music Desktop

**A lightweight, native YouTube Music & synced-lyrics desktop player built with Rust and Tauri v2.**

*Hỗ trợ bởi Gemini*

Bringing **[Mochy Music](https://github.com/realidkroo/Mochy-Music)** & **[Mochy Desktop](https://github.com/ryukeicii/Mochy-Desktop)**'s signature 4 streamlined player styles, Audio Lab DSP, MixIt transitions, word-by-word karaoke lyrics, and expressive animations to desktop.

<p>
  <img src="https://img.shields.io/badge/Version-1.0.0-ff4d6d?style=for-the-badge" alt="Version 1.0.0" />
  <img src="https://img.shields.io/badge/Rust-2021-f74c00?style=for-the-badge&logo=rust&logoColor=white" alt="Rust 2021" />
  <img src="https://img.shields.io/badge/Tauri-v2-24c8db?style=for-the-badge&logo=tauri&logoColor=white" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20Linux%20%7C%20macOS-1f2937?style=for-the-badge" alt="Platforms" />
  <img src="https://img.shields.io/badge/License-GPL--3.0-2ea043?style=for-the-badge" alt="License GPL-3.0" />
</p>

<p>
  <a href="#features">Features</a> •
  <a href="#player-styles">Player Styles</a> •
  <a href="#audio-lab--mixit">Audio Lab</a> •
  <a href="#architecture">Architecture</a> •
  <a href="#building-from-source">Build</a> •
  <a href="#keyboard-shortcuts">Shortcuts</a> •
  <a href="#credits--upstream-projects">Credits</a>
</p>

</div>

---

## Overview

**Mochy Music Desktop** is based on **[Mochy Music 8.5.1](https://github.com/realidkroo/Mochy-Music)** by **realidkroo** and built upon **[Mochy Desktop](https://github.com/ryukeicii/Mochy-Desktop)** by **ryukeicii**.

Instead of shipping a heavy Electron runtime, Mochy pairs a native **Rust + Tauri v2** backend (`tokio`, `reqwest`, `lofty`, `rusqlite`, `ring`, `image`, `zip`) with a zero-bundler **WebGL + Web Audio** frontend for instant startup, low memory footprint, and smooth 60fps visuals.

---

## Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>4 Player Styles + Styles Studio</h3>
      <p>Switch seamlessly between 4 streamlined full-screen players — Flagship ambient shaders, Classic 3D tiltable cover with reflection, Poster editorial mode, and edge-to-edge Lyrics Focus.</p>
    </td>
    <td width="50%" valign="top">
      <h3>12-Provider Word-by-Word Lyrics</h3>
      <p>Concurrent lyric aggregation with automatic provider selection, Mochy-Desktop v1.0.1 per-letter spring physics, held-note swell &amp; trailing bloom, cascading row stagger chains, backing vocals unfold, and bouncy interlude dots.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Audio Lab DSP &amp; MixIt</h3>
      <p>Dual-deck Web Audio engine featuring a 16-node Parametric EQ, built-in + remote AutoEQ headphone correction, Convolver Reverb, 8D Spatial rotation, Stereo Width M/S matrix, Compressor/Limiter, Liveprog EEL2 scripts, LUFS/VU metering, and custom DJ transitions.</p>
    </td>
    <td width="50%" valign="top">
      <h3>Profiles, Stats &amp; Rewrap</h3>
      <p>Multi-profile isolation with optional PIN lock, physical Profile ID Cards, Discord profile sync, monthly &amp; yearly listening statistics with genre breakdown, and an interactive Rewrap story slideshow.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Offline Mode &amp; Playlist Importer</h3>
      <p>Download tracks + cover artwork for offline playback, scan local audio folders via <code>lofty</code>, and import playlists from YouTube Music, YouTube, Spotify public links, Apple Music links, CSV, M3U/M3U8, or plain-text track lists.</p>
    </td>
    <td width="50%" valign="top">
      <h3>Integrations &amp; Modules</h3>
      <p>YouTube Music account sign-in &amp; liked-songs sync, clean 2-line native Windows Discord Rich Presence IPC with Mochy app icon badge, ListenBrainz scrobbling, Wikipedia Song About sheet, Sleep Timer with fade-out, Metadata Editor, System Tray, and sandboxed Theme/Script Modules.</p>
    </td>
  </tr>
</table>

---

## Player Styles

Open **Player Styles Studio** from the sidebar or full-screen player topbar to preview, customize, and switch styles on the fly:

| Style | Highlights |
| :--- | :--- |
| **Flagship** | WebGL ambient mesh backdrop, frosted cover art with 3D tilt, synced word-by-word lyrics & queue toggle |
| **Classic** | Centered 3D tiltable album art with floor reflection, live spectrum bar & balanced transport controls |
| **Poster** | Giant circular artwork, radial Cover Ring visualizer & bold editorial lyric headlines |
| **Lyrics Focus** | Edge-to-edge karaoke stage powered by Mochy-Desktop v1.0.1 per-letter spring & bloom motion |

---

## Audio Lab & MixIt

Mochy routes two independent HTML5 audio decks through a real-time Web Audio DSP graph:

```text
Deck A / B (per-deck MixIt Filter + Pan + Gain)
  └─▶ Mix Bus ─▶ Preamp & Auto-Headroom ─▶ Parametric EQ + AutoEQ (up to 16 bands)
       └─▶ Bass / Treble Shelf ─▶ Liveprog DSP (Tube Shaper / Tone / Haas Delay)
            └─▶ Stereo Width (M/S Matrix) ─▶ Convolver Reverb & Transition Echo
                 └─▶ 8D Spatial Panner ─▶ Stereo Balance ─▶ Compressor ─▶ Limiter
                      └─▶ Loudness Normalization ─▶ Master Gain ─▶ FFT / LUFS Meter ─▶ Output
```

- **MixIt Transitions**: Crossfade, Low-Pass, High-Pass, Dampen, Lo-Fi Melt, Phaser, Reverb, Echo, Dub Echo, Orbit, Tape Stop, Backspin, and Stutter Gate.
- **Lyrics Providers (12)**: BetterLyrics (TTML), YouLyPlus / LyricsPlus, PaxSenix, SimpMusic, LRCLIB, Deezer, YouTube Subtitles, YouTube Music, NetEase (YRC/LRC), QQMusic, KuGou, and YouTube Captions.

---

## Architecture

```text
Mochy-Music-Desktop/
├── src/                      # Rust + Tauri v2 native backend & bundle config
│   ├── Cargo.toml            # Rust crate manifest & release profile
│   ├── Cargo.lock            # Locked dependency graph
│   ├── tauri.conf.json       # Tauri v2 window, build & bundler config
│   ├── build.rs              # Tauri build script
│   ├── capabilities/         # Tauri v2 ACL capability definitions
│   ├── icons/                # Cross-platform app icons (.ico, .icns, .png)
│   └── src/
│       ├── main.rs           # App bootstrap & Tauri builder setup
│       ├── state.rs          # Shared application state & IPC response models
│       ├── tray.rs           # System tray icon & menu handling
│       ├── commands/         # Modular Tauri IPC commands (app, youtube, lyrics, library, link, local, profiles, importer, modules, integrations)
│       ├── auth.rs           # YouTube Music cookie session & SAPISIDHASH signer
│       ├── downloads.rs      # Offline audio + artwork download manager
│       ├── importer/         # YouTube / Spotify / Apple Music / CSV / M3U importer
│       ├── integrations/     # Discord IPC (Windows), ListenBrainz, Wikipedia & metadata
│       ├── library/          # JSON persistence, models, sync, play history, stats & settings
│       ├── link/             # Local-network Mochy Link backend (server, pairing, sync, remote, mDNS, HMAC HTTP)
│       ├── local/            # Local audio folder scanner & metadata reader (lofty)
│       ├── lyrics/           # 12-provider concurrent lyrics engine, TTML & LRC/YRC parser
│       ├── menu.rs           # Native macOS application menu bar
│       ├── modules.rs        # Theme & script module registry with static security scan
│       ├── palette.rs        # Album artwork color extraction for ambient WebGL shaders
│       ├── profiles.rs       # Multi-profile store & PIN hashing
│       └── youtube/          # Modular InnerTube client (browse, search, stream, captions), renderers & HTTP stream proxy
├── ui/                       # Zero-bundler frontend (HTML + CSS + Vanilla JS)
│   ├── index.html            # Application shell & launch splash
│   ├── css/                  # Core styles (styles.css) & Mochy 8.5.1 themes (mochy851.css)
│   ├── fonts/                # Bundled Inter font weights
│   └── js/                   # Modular runtime (app, audiofx, player_styles, settings, features,
│                             #   ambient, animations, shelves, transport, lyrics)
└── scripts/
    └── build-linux.sh        # Multi-distro Linux dependency installer, builder & bundler
```

---

## Building from Source

### Prerequisites

- **Rust toolchain** (stable, Rust 2021 edition) — install via [rustup.rs](https://rustup.rs)
- **Tauri v2 CLI** *(optional, for creating platform installers)*:
  ```bash
  cargo install tauri-cli
  ```

### Windows (PowerShell)

> Requires the Microsoft C++ Build Tools (MSVC) and WebView2 Runtime (preinstalled on Windows 10/11).

```powershell
cd src
cargo build --release
# Output binary: src\target\release\mochy.exe
```

To build MSI / NSIS installers:

```powershell
cd src
cargo tauri build
```

### Linux

A helper script supports **Arch**, **Debian/Ubuntu**, **Fedora**, **openSUSE**, and **Void Linux** (x86_64 & ARM64/aarch64):

```bash
# Install system dependencies (WebKitGTK 4.1, GTK 3, GStreamer, etc.) and install to ~/.local
./scripts/build-linux.sh --deps --install

# Or build native packages (.deb / .rpm / .AppImage)
./scripts/build-linux.sh --bundle
```

Manual release build:

```bash
cd src
cargo build --release
# Output binary: src/target/release/mochy
```

### macOS

> Requires Xcode Command Line Tools (`xcode-select --install`).

```bash
cd src
cargo tauri build
# Or binary only:
cargo build --release
```

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Space` | Play / Pause |
| `Ctrl` / `Cmd` + `→` / `←` | Next / Previous track |
| `Ctrl` / `Cmd` + `↑` / `↓` | Volume up / down |
| `Ctrl` / `Cmd` + `F` | Search (or search inside Settings when open) |
| `Ctrl` / `Cmd` + `1` / `3` | Switch to Home / Library |
| `Ctrl` / `Cmd` + `[` | Navigate back |
| `Ctrl` / `Cmd` + `L` | Toggle Lyrics side panel |
| `Ctrl` / `Cmd` + `Shift` + `P` | Toggle Full-Screen Player |
| `Ctrl` / `Cmd` + `N` | New Playlist |
| `Ctrl` / `Cmd` + `Alt` + `B` | Toggle Sidebar |
| `Ctrl` / `Cmd` + `Alt` + `S` | Toggle Shuffle |
| `Ctrl` / `Cmd` + `R` | Cycle Repeat mode |
| `Ctrl` / `Cmd` + `,` | Open Settings |
| `Esc` | Close modal, Settings, Full-Screen Player, or go back |

---

<!-- mochy-credit:start · f208ad37 -->
## Forking Mochy

Forks are welcome, that's what open source is for! Just two asks:

- **Keep the credit.** If you rename it, please keep credits of this app, the other project that helped mochy possible.
- **Keep it free.** Mochy is not monetized and never will be. Please don't put features behind a paywall. A donation page is fine.

<!-- mochy-credit:end -->

---

## Credits & Upstream Projects

- **[Mochy Music](https://github.com/realidkroo/Mochy-Music)** by **realidkroo** — Original Android app & design language
- **[Mochy Desktop](https://github.com/ryukeicii/Mochy-Desktop)** by **ryukeicii** — Original Rust Tauri v2 base
- **[ViviMusic](https://github.com/vivizzz007/vivi-music)** & **[Metrolist](https://github.com/mostafaalagamy/Metrolist)** — Base frameworks
- **[AutoEq](https://github.com/jaakkopasanen/AutoEq)**, **JamesDSP / JDSP4Linux**, **Better Lyrics**, **YouLyPlus / LyricsPlus**, **PaxSenix**, **SimpMusic**, **LRCLIB**, **InnerTubeX**
- **Hỗ trợ bởi Gemini** — Hỗ trợ phát triển, tối ưu giao diện và biên dịch bản phát hành Desktop

## License

Licensed under the **GNU General Public License v3.0 (GPL-3.0)**.
