<div align="center">

# ♞ GambitLab

**A 100% offline chess trainer, tactical coach, and local analysis board powered by Stockfish.**

[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5%2018-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Stockfish](https://img.shields.io/badge/Engine-Stockfish%20UCI-10b981)](https://stockfishchess.org/)
[![Offline First](https://img.shields.io/badge/Mode-100%25%20Offline-3b82f6)](#quick-start)
[![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b.svg)](LICENSE)

</div>

---

## Overview

**GambitLab** connects a clean, dark-mode browser chessboard directly to a local **Stockfish** UCI engine process—with zero cloud APIs, zero external CDN calls, and full local Wi-Fi support so you can play and study from your Mac, PC, or iPad.

Whether you want to analyze both sides yourself, challenge Stockfish at a calibrated rating, or drill classic tactical motifs, GambitLab explains *why* a move is strong in plain English and lets you step through the engine's tactical continuations right on the board.

## Key Features

- **Two Play Modes**
  - **Play Yourself (Both Sides):** Explore openings, middlegames, and endgames freely with real-time Stockfish evaluation.
  - **Play vs. Stockfish (White or Black):** 6 calibrated difficulty presets from **Beginner (~800)** and **Club (1450)** up to **Master (2250)** and **Full Stockfish**.
- **Live Best-Move Arrows & Multi-PV Analysis**
  - Displays the top 3 candidate lines (`MultiPV 3`) with color-coded SVG board arrows (emerald = best move, blue = 2nd, amber = 3rd), a White-oriented evaluation bar, and Win/Draw/Loss (`UCI_ShowWDL`) bars.
  - Includes a **Show / Hide Hints** toggle so you can calculate variations on your own before revealing the engine lines.
- **Automatic Tactical Motif Detection**
  - Inspects Stockfish principal variations on the board to detect and explain **Forced Mates** (including **Back-Rank Mate** and **Smothered Mate**), **Royal Forks / Forks**, **Absolute & Relative Pins**, **Skewers**, **Discovered / Double Checks**, **Tactical Sacrifices**, **Promotions**, and **Only Winning Moves**.
- **Move Quality Coaching**
  - Grades every move you play (`Best`, `Excellent`, `Good`, `Inaccuracy`, `Mistake`, `Blunder`) using win-probability loss, with a one-click **Undo & Play Best** button to correct slips immediately.
- **Interactive Tactic Preview & 12 Curated Drills**
  - Step forward and backward through the engine's tactical PV directly on the board without mutating your game history.
  - Practice 12 Stockfish-verified tactical and checkmate drills (e.g., *Smothered Mate*, *Anastasia's Mate*, *Morphy's Opera Mate*, *Greek Gift Sacrifice*, *Royal Knight Fork*, *Overloaded Queen Deflection*).
- **Complete Offline Toolkit**
  - Drag-and-drop & click-to-move, promotion picker, opening name detection, interactive move history (`←` / `→` / `F` shortcuts), **FEN & PGN** import/export, 3 board themes (*Classic Emerald*, *Walnut Wood*, *Midnight Slate*), and synthesized Web Audio sound effects.

---

## Architecture

```mermaid
flowchart LR
  UI["Browser UI (Mac / iPad)<br/>SVG Board + Arrows + chess.js"] <-->|HTTP / JSON| Server["Node.js Server (server.js)<br/>Static Assets + REST API"]
  Server <--> Tactics["Tactics Engine (tactics.js)<br/>Motif Detection & Move Grading"]
  Server <--> Engine["UCI Process Manager (engine.js)<br/>Search Serialization + Multi-PV"]
  Engine <-->|stdin / stdout UCI| SF["Local Stockfish Binary"]
```

### Project Structure

```text
gambitlab/
├── engine.js          # Stockfish UCI child-process manager & Multi-PV / bot presets
├── tactics.js         # Board ray-analysis, tactical motif detector, and move grader
├── server.js          # Zero-dependency Node HTTP server & local /vendor/chess.js route
├── test.js            # Automated test suite (Stockfish, motifs, 12 drills, HTTP API)
├── package.json       # Project manifest & scripts
├── LICENSE            # MIT License
└── public/
    ├── index.html     # Application layout
    ├── styles.css     # Dark-mode theme & responsive board styles
    ├── app.js         # Board controller, SVG arrows, PV stepper, drills, Web Audio
    ├── pieces.js      # Inline Retina-sharp Staunton SVG pieces
    ├── puzzles.js     # 12 curated offline tactical & checkmate drills
    └── openings.js    # Offline ECO-style opening prefix detector
```

---

## Quick Start

### 1. Prerequisites

- **Node.js** `>= 18.0.0`
- **Stockfish** binary installed locally:
  - **macOS (Homebrew):**
    ```bash
    brew install stockfish
    ```
  - **Or build Stockfish from source** (auto-detected if placed at `../Stockfish/src/stockfish`), or point `STOCKFISH_PATH` to any Stockfish binary.

### 2. Install & Run

```bash
git clone https://github.com/Aleph7/gambitlab.git
cd gambitlab
npm install
npm start
```

Open **http://localhost:3456** in your browser.

### Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3456` | HTTP port the server listens on |
| `HOST` | `0.0.0.0` | Network interface to bind (`127.0.0.1` for local-machine only) |
| `STOCKFISH_PATH` | Auto-detected | Explicit path to the `stockfish` executable |

---

## Playing on iPad or Mobile (Same Wi-Fi)

By default, `server.js` binds to `0.0.0.0` and prints your machine's local network address on startup:

```text
GambitLab running at http://localhost:3456
LAN / iPad URL: http://192.168.1.40:3456
```

Open the printed **LAN / iPad URL** in Safari on your iPad while connected to the same Wi-Fi network. *(If macOS prompts to allow `node` to accept incoming network connections, choose **Allow**.)*

---

## API Reference

| Endpoint | Method | Body / Response |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Returns `{ ok, engine, ready }` |
| `/api/analyze` | `POST` | `{ fen, movetime?, depth?, multipv?, lastMove? }` → Multi-PV lines, White-normalized eval, WDL, tactical motifs, and move grade |
| `/api/bot-move` | `POST` | `{ fen, level }` (`beginner` \| `casual` \| `club` \| `strong` \| `master` \| `max`) → `{ uci, san, from, to, promotion }` |

## Keyboard Shortcuts

- `←` / `→` — Step backward / forward through move history
- `F` — Flip board orientation

## Running Tests

The test suite verifies Stockfish initialization, bot difficulty presets, tactical motif detection, all 12 curated drills against Stockfish, and every HTTP endpoint:

```bash
npm test
```

---

## Credits & License

- **GambitLab** is licensed under the [MIT License](LICENSE).
- Powered by [Stockfish](https://github.com/official-stockfish/Stockfish) (GPLv3) invoked as an external UCI engine process.
- Move validation and PGN/FEN handling powered by [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause).
