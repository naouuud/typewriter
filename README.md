# 🖋️ Typewriter

Minimalist writing interface for when you want to delve into your own world without distraction. Put what's swirling inside to words -- no formatting, no font sizes, nothing. Only words on paper.

Vibe-coded with Google Antigravity. Keystroke audio is experimental (best kept on mute for now). Envisioning high-quality typewriter strokes for a polished version.

Enjoy!

---

## ✨ Features

- **Direct Local File Storage**: Every word you write is automatically saved straight to your computer's local disk in `./documents/` as `.md` or `.txt` files.
- **Subdued, Tranquil Lighting**:
  - 🕯️ **Candlelight** (Warm parchment, soft charcoal ink, ambient golden glow)
  - 🌙 **Midnight Study** (Deep twilight, warm amber text, easy on tired eyes)
  - 🌫️ **Morning Fog** (Muted linen gray, cool graphite contrast)
  - 🌲 **Forest Moss** (Earthy evergreen, sage highlights)
  - 📜 **Pure Ivory** (Clean, stark, modern paper)
- **Gentle Typefaces**:
  - _JetBrains Mono_ (Crisp studio monospace)
  - _Courier Prime_ (Classic screenplay monospace)
  - _Special Elite_ (Vintage mechanical typewriter)
  - _Cormorant Garamond_ (Serene literary serif)
  - _Lora_ (Contemporary editorial serif)
- **Tactile Keystroke Sounds** _(Optional)_: Synthesized with Web Audio API for soft wooden key thuds, spacebar clacks, and an authentic gentle carriage bell on Enter.
- **Black Letter Mode**: Write with invisible ink (<kbd>Alt</kbd> + <kbd>L</kbd>).
- **Zen Mode**: Press <kbd>F11</kbd> or click Zen to make all interface controls vanish, leaving only you and your prose.
- **Export & Portability**: Download files as Markdown (`.md`) or Plain Text (`.txt`), copy all to clipboard, or print cleanly.
- **No External Dependencies**: Zero npm dependencies. Starts instantaneously.

---

## 🚀 Quick Start

From the `/home/ndlinux/typewriter` directory:

```bash
npm start
```

Or run directly with Node:

```bash
node server.js
```

Then open your browser to:
👉 **[http://localhost:3000](http://localhost:3000)**

---

## ⌨️ Keyboard Shortcuts

| Shortcut                         | Action                       |
| :------------------------------- | :--------------------------- |
| <kbd>Tab</kbd>                   | Indent 4 spaces              |
| <kbd>Alt</kbd> + <kbd>L</kbd>    | Toggle Black Letter Mode     |
| <kbd>F11</kbd> or <kbd>Esc</kbd> | Toggle / Exit Zen Focus Mode |

---

## 📂 File Structure

```text
typewriter/
├── documents/                  # Your files saved directly here (.md, .txt)
│   └── Welcome to Typewriter.md
├── public/
│   ├── index.html              # Clean semantic markup
│   ├── style.css               # Tranquil themes & typography
│   └── app.js                  # Auto-save engine, sound synthesis, scroll mode
├──.state.json                  # Persists last accessed file, fallback for local storage
├── server.js                   # Lightweight zero-dependency HTTP server & REST API
└── package.json
```

---

## License

[Apache 2.0](https://github.com/naouuud/typewriter?tab=Apache-2.0-1-ov-file)
