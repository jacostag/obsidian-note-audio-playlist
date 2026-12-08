# Note Audio Playlist

An [Obsidian](https://obsidian.md) plugin that automatically collects all audio files linked in a note into a playable playlist—available both as a collapsible inline bar at the top of the note and as a dedicated right-sidebar player.

## Features

- **Automatic playlist discovery**: Collects audio files from frontmatter links, embeds (`![[track.mp3]]`), wikilinks (`[[track.mp3|Custom Title]]`), and Markdown links (`[Label](Audio/track.mp3)`), ordered by appearance.
- **Supported formats**: `.mp3`, `.wav`, `.ogg`, `.flac`, `.m4a`, `.webm`, `.aac`, `.opus`.
- **Per-track continuous loop**: Toggle loop (`repeat-1`) on any individual track so it repeats continuously until you manually click **Next** or choose another track. Loop selections persist across restarts.
- **Playlist Repeat All**: Wrap back to track 1 after the last non-looped track finishes.
- **Right-sidebar player & note switcher**: Sticky **Now Playing** controls at the top with a vault-wide audio note dropdown, **Auto-follow active note** toggle, and **Open note** button below. Starting playback on a new note immediately stops the previously playing note.
- **Status-bar mini-player**: Compact Play/Pause, active track title, loop badge, and Next controls when playing in the background.

## Development

```bash
npm install
npm run dev     # Watch mode (compiles src/main.ts -> main.js)
npm run build   # Type-check and build production bundle
npm test        # Run unit tests
```

## Installation

Copy `main.js`, `manifest.json`, and `styles.css` into `<your-vault>/.obsidian/plugins/note-audio-playlist/` and enable **Note Audio Playlist** in **Settings -> Community plugins**.

## Credits

This plugin was developed using **Google Antigravity Gemini 4 Neon**.

## License

MIT
