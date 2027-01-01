# Third-party notices

Lexa Agent Win bundles the following in its installer. Each keeps its own license; check before redistributing.

| Component | Use | License |
|-----------|-----|---------|
| Electron (Chromium, Node.js) | Runtime | MIT (Chromium: BSD-3 and others; ship `LICENSES.chromium.html`) |
| uiohook-napi | N-API bindings for global keys / key tap | MIT |
| libuiohook (via uiohook-napi) | Low-level keyboard/mouse hook | **LGPL-3.0-or-later** (verified in upstream headers: https://github.com/kwhat/libuiohook). The `.node` binary is dynamically linked / replaceable; ship LGPL text and offer object/replacement notes. Not GPL-only — koffi/FFI respaldo not required for license. |
| electron-builder / NSIS | Installer (build only) | MIT / zlib |
| Vite, TypeScript | Build only | MIT / Apache-2.0 |
| Figtree | UI font (bundled: `src/renderer/estilos/fonts/Figtree-VF.ttf`) | SIL OFL 1.1 |
| Phosphor Icons (Bold) | UI icons (`src/renderer/panel/iconos.ts`) | MIT |

Services (network, with the user's own keys): Anthropic API, Groq API, Open-Meteo (CC BY 4.0, free for non-commercial use), Google Calendar API (optional, later).
