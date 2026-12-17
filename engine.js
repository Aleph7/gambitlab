import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveStockfishPath() {
  if (process.env.STOCKFISH_PATH) {
    return process.env.STOCKFISH_PATH;
  }
  const candidates = [
    path.resolve(__dirname, '../Stockfish/src/stockfish'),
    '/opt/homebrew/bin/stockfish',
    '/usr/local/bin/stockfish',
    '/usr/games/stockfish',
    '/usr/bin/stockfish'
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return 'stockfish';
}

const DEFAULT_STOCKFISH_PATH = resolveStockfishPath();

const BOT_LEVELS = {
  beginner: { limitStrength: false, skillLevel: 0, depth: 3, movetime: 120 },
  casual:   { limitStrength: false, skillLevel: 3, depth: 6, movetime: 200 },
  club:     { limitStrength: true,  elo: 1450,     movetime: 350 },
  strong:   { limitStrength: true,  elo: 1850,     movetime: 500 },
  master:   { limitStrength: true,  elo: 2250,     movetime: 650 },
  max:      { limitStrength: false, skillLevel: 20, movetime: 800 }
};

export class StockfishEngine {
  constructor(binaryPath = DEFAULT_STOCKFISH_PATH) {
    this.binaryPath = binaryPath;
    this.proc = null;
    this.buffer = '';
    this.engineName = 'Stockfish';
    this.uciOptions = {};
    this.ready = false;
    this.initPromise = null;

    this.waiters = []; // { match: fn, resolve, reject }
    this.activeSearch = null;
    this.queueTail = Promise.resolve();
    this.latestAnalyzeToken = 0;
  }

  async init() {
    if (this.ready && this.proc && !this.proc.killed) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      this._spawnProcess();
      const uciLines = await this._sendAndWait('uci', (line) => line === 'uciok', 10000);
      for (const line of uciLines) {
        if (line.startsWith('id name ')) {
          this.engineName = line.slice('id name '.length).trim();
        } else if (line.startsWith('option name ')) {
          this._parseOptionLine(line);
        }
      }

      this._send('setoption name Threads value 2');
      this._send('setoption name Hash value 128');
      if ('UCI_ShowWDL' in this.uciOptions) {
        this._send('setoption name UCI_ShowWDL value true');
      }
      await this._sendAndWait('isready', (line) => line === 'readyok', 10000);
      this.ready = true;
    })().finally(() => {
      this.initPromise = null;
    });

    return this.initPromise;
  }

  _parseOptionLine(line) {
    const nameMatch = line.match(/^option name (.+?) type (\S+)(.*)$/);
    if (!nameMatch) return;
    const [, name, type, rest] = nameMatch;
    const minMatch = rest.match(/\bmin (-?\d+)/);
    const maxMatch = rest.match(/\bmax (-?\d+)/);
    this.uciOptions[name] = {
      type,
      min: minMatch ? Number(minMatch[1]) : null,
      max: maxMatch ? Number(maxMatch[1]) : null
    };
  }

  _spawnProcess() {
    if (this.proc && !this.proc.killed) {
      try {
        this.proc.kill();
      } catch {
        // ignore
      }
    }
    this.buffer = '';
    this.ready = false;
    this.proc = spawn(this.binaryPath, [], {
      stdio: ['pipe', 'pipe', 'pipe']
    });

    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => this._onData(chunk));
    this.proc.stderr.on('data', () => {
      // Stockfish rarely writes to stderr; ignore cleanly
    });

    this.proc.on('error', (spawnErr) => {
      this.ready = false;
      const msg =
        `Failed to start Stockfish at "${this.binaryPath}" (${spawnErr.message}). ` +
        'Install Stockfish (e.g. "brew install stockfish") or set the STOCKFISH_PATH environment variable.';
      const err = new Error(msg);
      const pending = this.waiters.splice(0);
      for (const w of pending) {
        clearTimeout(w.timer);
        w.reject(err);
      }
      if (this.activeSearch) {
        const s = this.activeSearch;
        this.activeSearch = null;
        s.reject(err);
      }
    });

    this.proc.on('exit', (code) => {
      this.ready = false;
      const err = new Error(`Stockfish exited unexpectedly (code ${code})`);
      const pending = this.waiters.splice(0);
      for (const w of pending) w.reject(err);
      if (this.activeSearch) {
        const s = this.activeSearch;
        this.activeSearch = null;
        s.reject(err);
      }
    });
  }

  _onData(chunk) {
    this.buffer += chunk;
    let idx;
    while ((idx = this.buffer.indexOf('\n')) !== -1) {
      const line = this.buffer.slice(0, idx).replace(/\r$/, '').trim();
      this.buffer = this.buffer.slice(idx + 1);
      if (line) this._handleLine(line);
    }
  }

  _handleLine(line) {
    // Feed active search if any
    if (this.activeSearch) {
      if (line.startsWith('info ')) {
        this._parseInfoLine(line, this.activeSearch);
      } else if (line.startsWith('bestmove ')) {
        const parts = line.split(/\s+/);
        const bestmove = parts[1] && parts[1] !== '(none)' ? parts[1] : null;
        const ponder = parts[3] || null;
        const s = this.activeSearch;
        this.activeSearch = null;
        s.resolve({ bestmove, ponder, lines: s.lines, aborted: s.aborted });
      }
    }

    // Feed waiters
    for (let i = 0; i < this.waiters.length; i++) {
      const w = this.waiters[i];
      w.lines.push(line);
      if (w.match(line)) {
        this.waiters.splice(i, 1);
        clearTimeout(w.timer);
        w.resolve(w.lines);
        return;
      }
    }
  }

  _parseInfoLine(line, search) {
    if (!line.includes(' pv ')) return;
    const isBound = line.includes(' upperbound') || line.includes(' lowerbound');

    const depthMatch = line.match(/\bdepth (\d+)/);
    const multipvMatch = line.match(/\bmultipv (\d+)/);
    const cpMatch = line.match(/\bscore cp (-?\d+)/);
    const mateMatch = line.match(/\bscore mate (-?\d+)/);
    const wdlMatch = line.match(/\bwdl (\d+) (\d+) (\d+)/);
    const nodesMatch = line.match(/\bnodes (\d+)/);
    const npsMatch = line.match(/\bnps (\d+)/);
    const pvIdx = line.indexOf(' pv ');
    if (pvIdx === -1) return;

    const uciMoves = line.slice(pvIdx + 4).trim().split(/\s+/).filter(Boolean);
    if (uciMoves.length === 0) return;

    const multipv = multipvMatch ? Number(multipvMatch[1]) : 1;
    const depth = depthMatch ? Number(depthMatch[1]) : 0;

    const existing = search.lines.get(multipv);
    // Prefer exact scores over bound-only updates at the same depth
    if (existing && existing.depth > depth) return;
    if (existing && existing.depth === depth && !existing.isBound && isBound) return;

    search.lines.set(multipv, {
      multipv,
      depth,
      isBound,
      scoreCp: cpMatch ? Number(cpMatch[1]) : null,
      scoreMate: mateMatch ? Number(mateMatch[1]) : null,
      wdl: wdlMatch
        ? {
            w: Number(wdlMatch[1]),
            d: Number(wdlMatch[2]),
            l: Number(wdlMatch[3])
          }
        : null,
      nodes: nodesMatch ? Number(nodesMatch[1]) : null,
      nps: npsMatch ? Number(npsMatch[1]) : null,
      uciMoves
    });
  }

  _send(cmd) {
    if (!this.proc || !this.proc.stdin.writable) {
      throw new Error('Stockfish process is not running');
    }
    this.proc.stdin.write(cmd + '\n');
  }

  _sendAndWait(cmd, matchFn, timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      const waiter = {
        match: matchFn,
        lines: [],
        resolve,
        reject,
        timer: setTimeout(() => {
          const idx = this.waiters.indexOf(waiter);
          if (idx !== -1) this.waiters.splice(idx, 1);
          reject(new Error(`Timed out waiting for response to: ${cmd}`));
        }, timeoutMs)
      };
      this.waiters.push(waiter);
      try {
        this._send(cmd);
      } catch (err) {
        clearTimeout(waiter.timer);
        const idx = this.waiters.indexOf(waiter);
        if (idx !== -1) this.waiters.splice(idx, 1);
        reject(err);
      }
    });
  }

  _stopActiveSearch() {
    if (this.activeSearch && !this.activeSearch.stoppedSent) {
      this.activeSearch.aborted = true;
      this.activeSearch.stoppedSent = true;
      try {
        this._send('stop');
      } catch {
        // ignore
      }
    }
  }

  _runQueued(fn) {
    const next = this.queueTail.then(fn, fn);
    this.queueTail = next.catch(() => {});
    return next;
  }

  /**
   * Analyzes `fen` with MultiPV using full Stockfish strength.
   * Supersedes any older pending `analyze` call so rapid moves never queue up stale work.
   */
  async analyze(fen, { movetime = 600, depth = null, multipv = 3 } = {}) {
    const token = ++this.latestAnalyzeToken;
    this._stopActiveSearch();

    return this._runQueued(async () => {
      if (token !== this.latestAnalyzeToken) {
        return { aborted: true, lines: [] };
      }

      await this.init();
      this._send('setoption name UCI_LimitStrength value false');
      this._send('setoption name Skill Level value 20');
      this._send(`setoption name MultiPV value ${Math.max(1, Math.min(5, multipv))}`);
      await this._sendAndWait('isready', (l) => l === 'readyok', 10000);

      if (token !== this.latestAnalyzeToken) {
        return { aborted: true, lines: [] };
      }

      const goCmd = depth
        ? `go depth ${Math.max(1, Math.min(24, Number(depth)))}`
        : `go movetime ${Math.max(50, Math.min(5000, Number(movetime)))}`;

      const raw = await this._runSearch(`position fen ${fen}`, goCmd);
      if (raw.aborted || token !== this.latestAnalyzeToken) {
        return { aborted: true, lines: [] };
      }

      const turn = fen.split(' ')[1] || 'w';
      const sign = turn === 'b' ? -1 : 1;

      const sortedLines = Array.from(raw.lines.values())
        .sort((a, b) => a.multipv - b.multipv)
        .map((entry) => {
          const evalWhiteCp = entry.scoreCp !== null ? entry.scoreCp * sign : null;
          const evalWhiteMate = entry.scoreMate !== null ? entry.scoreMate * sign : null;
          const wdlWhite = entry.wdl
            ? turn === 'b'
              ? { w: entry.wdl.l, d: entry.wdl.d, l: entry.wdl.w }
              : entry.wdl
            : null;
          return {
            multipv: entry.multipv,
            depth: entry.depth,
            scoreCp: entry.scoreCp,
            scoreMate: entry.scoreMate,
            evalWhiteCp,
            evalWhiteMate,
            wdl: entry.wdl,
            wdlWhite,
            nodes: entry.nodes,
            nps: entry.nps,
            uciMoves: entry.uciMoves
          };
        });

      return {
        aborted: false,
        bestmove: raw.bestmove,
        ponder: raw.ponder,
        lines: sortedLines
      };
    });
  }

  /**
   * Picks a single move at the requested preset difficulty level.
   */
  async getBotMove(fen, level = 'club') {
    const preset = BOT_LEVELS[level] || BOT_LEVELS.club;
    this._stopActiveSearch();

    return this._runQueued(async () => {
      await this.init();
      this._send('setoption name MultiPV value 1');

      if (preset.limitStrength) {
        const eloOpt = this.uciOptions.UCI_Elo;
        const clampedElo = eloOpt && eloOpt.min !== null
          ? Math.max(eloOpt.min, Math.min(eloOpt.max ?? 3190, preset.elo))
          : preset.elo;
        this._send('setoption name UCI_LimitStrength value true');
        this._send(`setoption name UCI_Elo value ${clampedElo}`);
      } else {
        this._send('setoption name UCI_LimitStrength value false');
        this._send(`setoption name Skill Level value ${preset.skillLevel}`);
      }

      await this._sendAndWait('isready', (l) => l === 'readyok', 10000);

      let goCmd = `go movetime ${preset.movetime}`;
      if (preset.depth) {
        goCmd = `go depth ${preset.depth} movetime ${preset.movetime}`;
      }

      const raw = await this._runSearch(`position fen ${fen}`, goCmd);
      return {
        bestmove: raw.bestmove,
        ponder: raw.ponder
      };
    });
  }

  _runSearch(posCmd, goCmd) {
    return new Promise((resolve, reject) => {
      if (this.activeSearch) {
        reject(new Error('Search already in progress'));
        return;
      }
      this.activeSearch = {
        lines: new Map(),
        aborted: false,
        stoppedSent: false,
        resolve,
        reject
      };
      try {
        this._send(posCmd);
        this._send(goCmd);
      } catch (err) {
        this.activeSearch = null;
        reject(err);
      }
    });
  }

  shutdown() {
    if (this.proc && !this.proc.killed) {
      try {
        this._send('quit');
      } catch {
        // ignore
      }
      setTimeout(() => {
        if (this.proc && !this.proc.killed) {
          this.proc.kill('SIGTERM');
        }
      }, 300);
    }
  }
}
