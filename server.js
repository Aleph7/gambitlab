import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';
import { StockfishEngine } from './engine.js';
import { analyzeTactics, classifyMove, uciListToSan } from './tactics.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const CHESS_JS_ESM = path.join(__dirname, 'node_modules/chess.js/dist/esm/chess.js');
const PORT = Number(process.env.PORT || 3456);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

const engine = new StockfishEngine();

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 1024 * 64) throw new Error('Request body too large');
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

async function serveFile(res, filePath, contentType) {
  try {
    const content = await fs.readFile(filePath);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache'
    });
    res.end(content);
  } catch {
    sendJson(res, 404, { error: 'Not found' });
  }
}

function validateFen(fen) {
  if (typeof fen !== 'string' || !fen.trim()) {
    throw new Error('Missing FEN');
  }
  const chess = new Chess(fen);
  return chess;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = url.pathname;

  try {
    if (req.method === 'GET' && pathname === '/api/health') {
      await engine.init();
      return sendJson(res, 200, {
        ok: true,
        engine: engine.engineName,
        ready: engine.ready
      });
    }

    if (req.method === 'POST' && pathname === '/api/analyze') {
      const body = await readJsonBody(req);
      const chess = validateFen(body.fen);

      if (chess.isGameOver()) {
        const turn = chess.turn();
        const isMate = chess.isCheckmate();
        return sendJson(res, 200, {
          aborted: false,
          gameOver: true,
          isCheckmate: isMate,
          isDraw: chess.isDraw(),
          evalWhite: isMate ? { cp: null, mate: turn === 'w' ? -0 : 0, winner: turn === 'w' ? 'b' : 'w' } : { cp: 0, mate: null },
          lines: [],
          bestMove: null,
          tactics: {
            motifs: [isMate ? 'Checkmate' : 'Draw'],
            explanations: [
              isMate
                ? `Checkmate! ${turn === 'w' ? 'Black' : 'White'} wins.`
                : 'Game drawn.'
            ],
            sanMoves: [],
            formattedLine: ''
          }
        });
      }

      const movetime = body.movetime ? Number(body.movetime) : 600;
      const depth = body.depth ? Number(body.depth) : null;
      const multipv = body.multipv ? Number(body.multipv) : 3;

      const result = await engine.analyze(body.fen, { movetime, depth, multipv });
      if (result.aborted) {
        return sendJson(res, 200, { aborted: true });
      }

      // Enrich each PV line with SAN moves
      const enrichedLines = result.lines.map((line) => {
        const { sanMoves, formattedLine } = uciListToSan(body.fen, line.uciMoves);
        return {
          ...line,
          sanMoves,
          formattedLine
        };
      });

      const primary = enrichedLines[0] || null;
      const secondary = enrichedLines[1] || null;
      const tactics = analyzeTactics(body.fen, primary, secondary);

      let bestMove = null;
      if (primary && primary.uciMoves[0]) {
        const uci = primary.uciMoves[0];
        bestMove = {
          uci,
          san: primary.sanMoves[0] || uci,
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? uci[4] : undefined
        };
      }

      const evalWhite = primary
        ? { cp: primary.evalWhiteCp, mate: primary.evalWhiteMate }
        : { cp: 0, mate: null };

      let moveReview = null;
      if (body.lastMove && body.lastMove.prevEvalWhite) {
        moveReview = classifyMove({
          prevBestUci: body.lastMove.prevBestUci,
          playedUci: body.lastMove.playedUci,
          prevEvalWhite: body.lastMove.prevEvalWhite,
          newEvalWhite: evalWhite,
          moverColor: body.lastMove.moverColor
        });
      }

      return sendJson(res, 200, {
        aborted: false,
        gameOver: false,
        turn: chess.turn(),
        evalWhite,
        wdlWhite: primary?.wdlWhite || null,
        depth: primary?.depth || 0,
        bestMove,
        lines: enrichedLines,
        tactics,
        moveReview
      });
    }

    if (req.method === 'POST' && pathname === '/api/bot-move') {
      const body = await readJsonBody(req);
      const chess = validateFen(body.fen);
      if (chess.isGameOver()) {
        return sendJson(res, 400, { error: 'Game is already over' });
      }

      const level = body.level || 'club';
      const botRes = await engine.getBotMove(body.fen, level);
      if (!botRes.bestmove) {
        return sendJson(res, 500, { error: 'Engine returned no move' });
      }

      const uci = botRes.bestmove;
      const parsed = {
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined
      };
      const move = chess.move(parsed);
      return sendJson(res, 200, {
        uci,
        san: move.san,
        from: move.from,
        to: move.to,
        promotion: move.promotion || null
      });
    }

    // Serve vendored chess.js ESM bundle locally
    if (req.method === 'GET' && pathname === '/vendor/chess.js') {
      return await serveFile(res, CHESS_JS_ESM, 'application/javascript; charset=utf-8');
    }

    // Static files from public/
    if (req.method === 'GET') {
      const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const resolved = path.resolve(PUBLIC_DIR, rel);
      if (!resolved.startsWith(PUBLIC_DIR)) {
        return sendJson(res, 403, { error: 'Forbidden' });
      }
      const ext = path.extname(resolved);
      const mime = MIME_TYPES[ext] || 'application/octet-stream';
      return await serveFile(res, resolved, mime);
    }

    return sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    return sendJson(res, 400, { error: err.message || 'Bad request' });
  }
});

function getLanAddresses() {
  const addrs = [];
  for (const infos of Object.values(os.networkInterfaces())) {
    for (const info of infos || []) {
      if (info.family === 'IPv4' && !info.internal) {
        addrs.push(info.address);
      }
    }
  }
  return addrs;
}

export function startServer(port = PORT, host = process.env.HOST || '0.0.0.0') {
  return new Promise(async (resolve, reject) => {
    try {
      await engine.init();
      server.listen(port, host, () => {
        console.log(`GambitLab running at http://localhost:${port}`);
        if (host === '0.0.0.0') {
          for (const ip of getLanAddresses()) {
            console.log(`LAN / iPad URL: http://${ip}:${port}`);
          }
        }
        console.log(`Engine: ${engine.engineName}`);
        resolve(server);
      });
      server.on('error', reject);
    } catch (err) {
      reject(err);
    }
  });
}

export function stopServer() {
  engine.shutdown();
  server.close();
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });

  const shutdown = () => {
    stopServer();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
