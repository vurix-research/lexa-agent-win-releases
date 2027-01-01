# Lexa Agent for Windows

Voice assistant for Windows: dictation, voice commands and meeting notes.

**[Download for Windows 10 and 11](https://github.com/vurix-research/lexa-windows/releases/latest/download/LexaWin-Setup.exe)** (64-bit) · [Website](https://lexa.vurix.site) · [Linux version](https://github.com/vurix-research/lexa-linux)

The installer is not digitally signed yet. If Windows shows "Windows protected your PC", click **More info** and then **Run anyway**.

| | |
|---|---|
| **Dictation** | Hold <kbd>Right Ctrl</kbd>, speak, release. The text appears where your cursor is, in any app. |
| **Voice commands** | Press <kbd>F12</kbd>, in English or Spanish: open common apps and sites, add tasks and reminders, check your agenda or the weather, set a timer. These need no AI. |
| **Conversations** | Record a call and get the transcript, a summary and the tasks. |
| **Agenda** | Tasks and calendar in one place, offline or synced with an iCal link or Google Calendar. |

There is no account, no server of ours and no telemetry. You add your own API keys in **Settings**, and Windows stores them encrypted. What can leave your computer is listed in [docs/privacy.md](docs/privacy.md).

## Development

Electron, TypeScript and Vite. Use Node 24 (see `.nvmrc`).

```bash
git clone https://github.com/vurix-research/lexa-windows.git
cd lexa-windows/app
npm ci
npm run dev         # run the app
npm run lint && npm run typecheck && npm test
npm run e2e         # end-to-end tests
npm run build && npm run pack:win    # Windows installer, in app/release/
```

| Folder | Contents |
|---|---|
| `app/src/core` | Logic, without Electron |
| `app/src/main`, `app/src/preload` | Main process and bridge |
| `app/src/renderer` | Interface |
| `app/tests` | Unit, parity with the Linux version, and end-to-end |

## License

[MIT](LICENSE). Recording people may require their consent by law; see [docs/legal.md](docs/legal.md). Third-party software: [THIRD_PARTY_NOTICES.md](app/THIRD_PARTY_NOTICES.md).
