# Floe

<div align="center">

**A Fluid, Glassmorphic Dynamic Notch & Desktop Productivity HUD for Windows**

Built with **Tauri v2**, **Rust**, **React 19**, **Tailwind CSS v4**, and **Framer Motion**.

[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011-0078D6?style=flat-square&logo=windows&logoColor=white)](https://microsoft.com/windows)
[![Tauri](https://img.shields.io/badge/Tauri-v2.0-FFC131?style=flat-square&logo=tauri&logoColor=black)](https://tauri.app/)
[![Rust](https://img.shields.io/badge/Rust-2024%20Edition-DEA584?style=flat-square&logo=rust&logoColor=black)](https://www.rust-lang.org/)
[![React](https://img.shields.io/badge/React-19.1-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4.0-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![SQLite](https://img.shields.io/badge/SQLite-Bundled%20v0.32-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://sqlite.org/)

</div>

---

## Overview

**Floe** is a desktop utility that brings an organic, morphing "Dynamic Notch" HUD to Windows 10 and 11. Designed to seamlessly blend into modern multi-monitor setups, Floe floats unobtrusively at the top bezel of your display, remaining click-through and non-intrusive until you interact with it.

Floe integrates directly with the native Windows Win32 subsystem, the Windows Media Control Manager (SMTC), and local SQLite storage to unify media playback, calendar agendas, 3D stacked sticky notes, drag-and-drop file staging, a precision roller timer, system telemetry, and an AI-driven camera pod into a cohesive, fluid workspace.

---

## Key Features

```mermaid
graph TD
    A[Floe Dynamic HUD] --> B[Dormant Top Bezel]
    B -->|Hover / Trigger| C[Expanded Dynamic Nook]
    
    C --> D[SMTC Music Hub]
    C --> E[Calendar & Agenda]
    C --> F[3D Stacked Notes]
    C --> G[Roller Timer]
    C --> H[File Shelf / Staging]
    C --> I[Camera Pod & AI Mirror]
    C --> J[Settings & Telemetry]

    E -.->|Drag Agenda Item| F
    F -.->|Detach Paper| K[Floating Sticky Note on Desktop]
```

### 1. Dynamic Morphing Notch HUD
* **Dormant Top Bezel**: Rests quietly as a glassmorphic pill at the top-center of your monitor displaying the Floe crest or an active ticking countdown pill.
* **Morphological Expansion**: Expands fluidly with organic spring physics powered by Framer Motion.
* **Intelligent Win32 Hit-Testing**: Evaluates mouse coordinates on a 25ms asynchronous background thread. Only active interactive UI elements capture clicks; transparent areas allow mouse events to pass straight through to underlying desktop windows (`WS_EX_TRANSPARENT`).
* **Fullscreen Detection**: Queries Windows `SHQueryUserNotificationState` (`QUNS_RUNNING_D3D_FULL_SCREEN`) to automatically hide during gaming or fullscreen media playback.

### 2. Windows SMTC Music Hub
* **Deep OS Media Integration**: Listens to the Windows `GlobalSystemMediaTransportControlsSessionManager` in real time.
* **Universal App Support**: Compatible with Spotify, Apple Music, YouTube (Chrome/Edge), SoundCloud, TikTok, and local media players.
* **Smart Cover Art Streaming**: Extracts album cover streams via Win32 `DataReader`, decoded into memory-efficient Base64 data URLs.
* **Live Scrubbing & Waveform**: Interactive timeline scrubber with dynamic timestamp pill, animated audio visualizer bars, and play/pause/prev/next controls.

### 3. Calendar & Agenda Reel
* **7-Day Horizontal Reel**: Smooth horizontal wheel scrolling with past/future date switching and quick month navigation.
* **Tri-State Checklist**: Tasks support three states: *Unchecked* (Todo), *In-Progress* (Dotted/Amber), and *Completed* (Checked/Dimmed).
* **Drag-and-Drop to Notes**: Drag any day's agenda into the Notes dropzone to automatically spawn a fresh checklist paper pre-populated with tasks.

### 4. 3D Stacked Notes & Detachable Sticky Notes
* **3D Stacked Paper Deck**: Skeuomorphic multi-layer paper cards with peeking offsets, depth drop shadows, and 3D page flip transitions.
* **Infinite Cycling**: Cycle forward and backward (`<` / `>`) across your notes stack seamlessly.
* **Multi-Format Export**: Copy checklists to clipboard formatted as plain text, markdown task lists (`- [ ]`), or structured bullet points.
* **Desktop Detachment**: Drag any paper out of the stack and release it anywhere on the desktop to transform it into an independent, persistent floating sticky note.
* **Sticky Customization**: Floating notes support custom positioning, resizing, minimizing, and automatic SQLite persistence.

### 5. Precision Roller Timer
* **Rotary Roller Capsules**: Tactile wheel scrolling for hours, minutes, and seconds.
* **Quick Presets**: Instant one-click timer triggers (`+1m`, `+5m`, `+10m`).
* **Background Sync**: When Floe collapses, the active countdown syncs directly to the dormant HUD pill with a live ticking readout.

### 6. File Shelf (Staging Tray)
* **Temporary Dropzone**: Drag files, code snippets, or browser images into the tray for quick staging.
* **CORS-Free URL Downloader**: Downloads remote web images directly to local storage using native `curl.exe` integration.
* **Two-Row Staging Grid**: Clean thumbnail previews, drag-out-to-remove interactions, and single-click access to the local storage directory (`Documents/Floe/Tray`).

### 7. Camera Pod & AI Mirror
* **High-FPS Web-Cam Mirror**: Low-latency video preview right inside the notch.
* **MediaPipe AI Hand Gestures**: On-device hand gesture detection (`@mediapipe/tasks-vision`) to trigger hands-free photo countdowns.
* **1:1 Gallery Modal**: Fullscreen modal to review captured snapshots, copy images to clipboard, or reveal them in Windows Explorer (`explorer.exe /select`).
* **File Watcher**: Asynchronous directory watcher syncing the gallery folder in real time.

### 8. Settings & System Telemetry
* **Multi-Monitor Display Selector**: Query available monitors and effortlessly migrate Floe across displays (`get_available_monitors`, `set_active_monitor`).
* **Auto-Start on Boot**: One-click toggle managing Windows Registry startup keys (`Software\Microsoft\Windows\CurrentVersion\Run`).
* **System Telemetry**: Real-time CPU, RAM, battery percentage, and charging status indicators.
* **Remote Auto-Updater**: Built-in download progress stream monitoring update installers and executing setup packages automatically.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend Framework** | [React 19](https://react.dev/) + [TypeScript 6](https://www.typescriptlang.org/) |
| **Bundler & Tooling** | [Vite 8](https://vitejs.dev/) + [`@vitejs/plugin-react`](https://github.com/vitejs/vite-plugin-react) |
| **Styling & Design System** | [Tailwind CSS v4](https://tailwindcss.com/) (`@tailwindcss/vite`) + Lucide Icons |
| **Animations & Gestures** | [Framer Motion 14](https://www.framer.com/motion/) |
| **AI & Computer Vision** | [@mediapipe/tasks-vision](https://developers.google.com/mediapipe/solutions/vision) + ONNX Runtime Web |
| **Desktop Core** | [Tauri v2](https://tauri.app/) |
| **Backend Language** | [Rust (2024 Edition)](https://www.rust-lang.org/) |
| **OS API Integration** | [`windows` Crate (v0.62)](https://crates.io/crates/windows) (Win32 UI, Shell, SMTC, GDI) |
| **Local Storage Engine** | [SQLite](https://sqlite.org/) via [`rusqlite` (v0.32, bundled)](https://crates.io/crates/rusqlite) |
| **Concurrency & Async** | [Tokio v1](https://tokio.rs/) |

---

## Architecture & Native Win32 Integration

Floe utilizes a hybrid architecture combining a high-performance Rust core with a responsive web-based frontend:

```
┌─────────────────────────────────────────────────────────────────┐
│                          Windows OS                             │
│  ┌───────────────────────┐           ┌───────────────────────┐  │
│  │   Win32 Window Mgr    │           │  System Media (SMTC)  │  │
│  │ (HWND, HitTest, ExStyle)          │ (Spotify, Edge, etc.) │  │
│  └───────────┬───────────┘           └───────────┬───────────┘  │
└──────────────┼───────────────────────────────────┼──────────────┘
               ▼                                   ▼
┌─────────────────────────────────────────────────────────────────┐
│                     Rust Core (Tauri v2)                        │
│                                                                 │
│   • window_manager.rs  ── Dynamic click-through & Hit-testing   │
│   • media_manager.rs   ── SMTC event polling & stream reader    │
│   • db.rs              ── SQLite ACID persistence               │
│   • lib.rs             ── IPC dispatcher & gallery watcher      │
└──────────────────────────────┬──────────────────────────────────┘
                               ▼ IPC (Invoke / Event Emitter)
┌─────────────────────────────────────────────────────────────────┐
│                     React 19 Frontend                           │
│                                                                 │
│   • App.tsx            ── Dynamic Morphing Notch State Machine  │
│   • FloeMusicPlayer    ── Waveform visualizer & scrub timeline  │
│   • FloeTodoList       ── 3D stacked deck & detach engine       │
│   • FloeCalendarAgenda ── 7-day reel & drag-to-notes bridge     │
│   • FloeCameraPod      ── MediaPipe hand gesture vision worker  │
│   • FileShelf          ── Staging tray & download manager       │
└─────────────────────────────────────────────────────────────────┘
```

### 1. Dynamic Click-Through Loop (`window_manager.rs`)
Floe spans the entire display as a borderless, transparent, topmost layered window (`WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_TOPMOST`). To allow users to click on apps behind the transparent regions without manual toggling:
1. React registers the exact bounding boxes of all rendered interactive widgets with the Rust backend via `update_interactive_rects`.
2. A high-efficiency background thread polls the cursor position (`GetCursorPos`) every 25ms.
3. If the cursor is inside any registered widget rectangle, `WS_EX_TRANSPARENT` is cleared, making the widget interactive.
4. If the cursor moves over empty space, `WS_EX_TRANSPARENT` is re-enabled, passing all clicks directly to whatever window lies beneath.

### 2. Native SMTC Session Monitor (`media_manager.rs`)
Floe listens directly to the Windows OS System Media Transport Controls:
* Spawns an event loop monitoring track title, artist, playback status (playing/paused), and playback timeline.
* Reads high-resolution thumbnail streams using `windows::Storage::Streams::DataReader` and encodes the binary buffers into Base64 data URLs without writing temporary files to disk.

### 3. Local SQLite Database (`db.rs`)
All notes, checklists, sticky positions, and agenda items are persisted locally in `Documents/Floe/floe.db`:
* **`agenda_items`**: Indexed by `date_key` with creation timestamps and tri-state status codes.
* **`note_sheets`**: Stores sheet titles, detached flags, desktop `pos_x` / `pos_y`, and custom `width` / `height`.
* **`todo_items`**: Foreign-keyed to `sheet_id` with ordering index and completion status.

---

## Project Structure

```text
floe/
├── src/                            # Frontend (React 19 + TypeScript)
│   ├── assets/                     # Sound effects, static assets
│   ├── components/                 # UI Components
│   │   ├── CompactHUD.tsx          # Collapsed HUD pill
│   │   ├── CopyTodoMenu.tsx        # Multi-format markdown copy menu
│   │   ├── DormantPill.tsx         # Idle top-bezel pill
│   │   ├── FileShelf.tsx           # Drag-and-drop staging tray
│   │   ├── FloeCalendarAgenda.tsx  # 7-day reel & daily agenda
│   │   ├── FloeCameraPod.tsx       # Web-cam mirror & photo capture
│   │   ├── FloeLogo.tsx            # Floe vector mark
│   │   ├── FloeMirror.tsx          # Quick mirror video overlay
│   │   ├── FloeMusicPlayer.tsx     # SMTC music player & scrubber
│   │   ├── FloeNotes.tsx           # Notes entry view
│   │   ├── FloeSettingsView.tsx    # Multi-monitor & updater settings
│   │   ├── FloeStickyNote.tsx      # Desktop floating sticky note widget
│   │   ├── FloeTimer.tsx           # Rotary roller countdown timer
│   │   ├── FloeTodoList.tsx        # 3D stacked cards deck
│   │   ├── MediaController.tsx     # Media control actions
│   │   ├── QuickHub.tsx            # Quick launch widgets
│   │   ├── TelemetryHUD.tsx        # CPU, RAM, & battery monitor
│   │   └── TriStateCheckbox.tsx    # 3-state task checkbox
│   ├── types.ts                    # TypeScript interface definitions
│   ├── App.tsx                     # Main Notch HUD container & coordinator
│   ├── index.css                   # Tailwind CSS v4 design system
│   └── main.tsx                    # React application entrypoint
├── src-tauri/                      # Backend (Rust + Tauri v2)
│   ├── src/
│   │   ├── db.rs                   # SQLite database models & queries
│   │   ├── lib.rs                  # Tauri commands, file system & updater
│   │   ├── main.rs                 # Windows executable entrypoint
│   │   ├── media_manager.rs        # Windows SMTC audio integration
│   │   └── window_manager.rs       # Win32 click-through & hit-testing
│   ├── Cargo.toml                  # Rust dependencies & release profile
│   └── tauri.conf.json             # Tauri window & bundle configuration
├── package.json                    # Node dependencies & build scripts
└── vite.config.ts                  # Vite 8 & Tailwind v4 plugin config
```

---

## Getting Started

### Prerequisites

Ensure you have the following installed on your Windows machine:
1. **Node.js**: `v20.x` or `v22.x` (LTS recommended)
2. **Rust**: Latest stable toolchain (`rustup default stable`)
3. **C++ Build Tools**: Visual Studio Build Tools with the *Desktop development with C++* workload
4. **WebView2**: Built into Windows 10/11 (or install the Evergreen runtime)

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/your-username/floe.git
   cd floe
   ```

2. **Install frontend dependencies:**
   ```bash
   npm install
   ```

3. **Verify the Rust toolchain:**
   ```bash
   cargo --version
   ```

### Running in Development

Start both the Vite dev server and the Tauri v2 desktop window:

```bash
npm run dev
# In a separate terminal or via Tauri CLI:
npm run tauri dev
```

Floe will launch docked to the top bezel of your primary monitor.

### Building for Production

Compile an optimized, standalone Windows installer (`.msi` / `.exe`):

```bash
npm run build
npm run tauri build
```

The compiled binaries will be output to:
```text
src-tauri/target/release/floe.exe
src-tauri/target/release/bundle/msi/
```

---

## Gestures & Interactions

| Gesture / Action | Target | Description |
| :--- | :--- | :--- |
| **Hover Top Bezel** | Dormant Notch | Expands Floe into the dynamic productivity nook. |
| **Mouse Leave** | Expanded Notch | Automatically collapses back to the dormant HUD after a short debounce. |
| **Mouse Wheel** | Calendar Reel | Scrolls horizontally across past and upcoming dates. |
| **Mouse Wheel** | Timer Capsules | Rapidly increments or decrements hours, minutes, and seconds. |
| **Drag Agenda Item** | Calendar List | Drag any scheduled task over to the Notes card to create a clean checklist item. |
| **Drag Paper Deck** | Notes Stack | Drag any paper card out onto the desktop to detach it as a floating sticky note. |
| **Resize Bottom-Right** | Sticky Note | Resizes the detached note card to any custom width and height. |
| **Peace Sign / Palm** | Camera Pod | Hands-free gesture trigger for automated photo captures via MediaPipe vision. |

---

## Privacy & Permissions

* **100% Local Storage**: All notes, agendas, and sticky coordinates remain strictly on your machine in `Documents/Floe/floe.db`. No cloud synchronization or tracking.
* **On-Device Vision**: Camera feeds and MediaPipe gesture recognizers run entirely on-device via WebAssembly and WebGL. No video frames are transmitted over the network.
* **System Telemetry**: Uses local Win32 system performance counters without transmitting metrics externally.

---

## License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.
