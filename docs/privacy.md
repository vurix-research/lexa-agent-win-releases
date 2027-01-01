# Privacy — Lexa Win

Lexa Win keeps your data on your computer. This page lists what leaves it.

## What is sent, and to whom

| Feature | Who receives it | What is sent | When |
|---------|-----------------|--------------|------|
| Update check | GitHub | A request for the latest version (GitHub sees your IP address) | Shortly after start and every 6 hours, in the installed app |
| Weather | Open-Meteo | The city you name, or London if you don't name one. Windows location is not used | When you ask for the weather |
| Dictation and voice commands (speech to text) | Groq, OpenAI or ElevenLabs, whichever you choose | Microphone audio | While you dictate or talk to Lexa |
| Meeting recordings (transcription) | Groq | The recorded audio (microphone and computer sound) | When the recording is transcribed |
| Voice commands the local rules don't understand, and chat | Your chosen AI provider | The text of what you said or wrote | Only if you set up an AI |
| Dictation cleanup, voice editing, note titles | Your chosen AI provider | The text | Only if you turn it on or ask for it |
| Meeting summary | Your chosen AI provider | The transcript and your notes, as text | When you ask, or automatically if you turn that on |
| "Look at the screen" | Your chosen AI provider | One screenshot, kept in memory only | Only when you ask. Never while Proton Mail or a password manager is open |
| Answers out loud with a premium voice | xAI or ElevenLabs | The text of the answer | Only if you choose that voice |
| Calendar link (iCal) | The server of the link you added | A download of that calendar | While the link is saved |
| Google Calendar | Google | Your events, to read and change them | Only if you connect it |

The AI provider can be Google Gemini, Anthropic (Claude), OpenAI, OpenRouter, a compatible server, or Ollama, which runs on your computer.

Opening an app or website by voice opens it in your browser, which is outside Lexa.

## What stays on your computer

- Preferences, tasks, agenda, notes, recordings, dictation history (the final text and, when different, what was heard), the voice commands you said and spend log
- API keys, encrypted with Windows DPAPI (`%APPDATA%\LexaWin\claves.bin`)
- Application log (`%APPDATA%\LexaWin\log.txt`), without API keys or dictated text

## Stop or delete

- **Stop cloud use:** remove your keys and links in Settings. Without Groq, OpenAI or ElevenLabs there is no cloud dictation. The update check still runs.
- **Delete local data:** Settings, "Delete my data"; or uninstall and accept deleting your data (off by default); or remove `%APPDATA%\LexaWin`.

Each service applies its own terms and privacy policy to what you send it.

## No telemetry

The authors run no server and receive nothing: no analytics, crash reports or accounts.

## Recording other people

Dictation and recordings can include other people's voices. Tell them and get consent where the law requires it. See [legal.md](legal.md).
