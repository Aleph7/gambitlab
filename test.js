import assert from 'node:assert/strict';
import http from 'node:http';
import { Chess } from 'chess.js';
import { StockfishEngine } from './engine.js';
import { analyzeTactics, classifyMove } from './tactics.js';
import { startServer, stopServer } from './server.js';
import { PUZZLES } from './public/puzzles.js';

async function runTests() {
  console.log('1. Testing StockfishEngine directly...');
  const engine = new StockfishEngine();
  await engine.init();
  assert.ok(engine.ready, 'Engine should be ready');
  console.log(`   Engine ready: ${engine.engineName}`);

  // Test starting position MultiPV
  const startRes = await engine.analyze(
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    { movetime: 250, multipv: 3 }
  );
  assert.equal(startRes.aborted, false);
  assert.equal(startRes.lines.length, 3, 'Should return 3 PV lines');
  assert.ok(startRes.bestmove, 'Should return a bestmove');

  // Test bot move presets (including low Skill Level and UCI_Elo)
  for (const level of ['beginner', 'club', 'master']) {
    const bot = await engine.getBotMove(
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      level
    );
    assert.ok(bot.bestmove, `Bot level ${level} should return a move`);
  }
  console.log('   Bot difficulty presets OK.');

  console.log('2. Testing tactical motif detection...');
  // Mate in 1
  const mateFen = '6k1/5ppp/8/8/8/8/5PPP/4Q1K1 w - - 0 1';
  const mateAnalysis = await engine.analyze(mateFen, { movetime: 200, multipv: 1 });
  const mateTactics = analyzeTactics(mateFen, mateAnalysis.lines[0]);
  assert.ok(
    mateTactics.motifs.some((m) => /Mate in 1/i.test(m)),
    `Expected Mate in 1, got ${JSON.stringify(mateTactics.motifs)}`
  );

  // Royal Knight Fork
  const forkFen = 'q3k3/5ppp/8/3N4/8/8/5PPP/4K3 w - - 0 1';
  const forkAnalysis = await engine.analyze(forkFen, { movetime: 250, multipv: 1 });
  assert.equal(forkAnalysis.lines[0].uciMoves[0], 'd5c7');
  const forkTactics = analyzeTactics(forkFen, forkAnalysis.lines[0]);
  assert.ok(
    forkTactics.motifs.some((m) => /Fork/i.test(m)),
    `Expected Fork, got ${JSON.stringify(forkTactics.motifs)}`
  );

  // Absolute Pin
  const pinFen = '6k1/5qpp/8/8/8/8/P1B2PPP/2N3K1 w - - 0 1';
  const pinAnalysis = await engine.analyze(pinFen, { movetime: 250, multipv: 1 });
  assert.equal(pinAnalysis.lines[0].uciMoves[0], 'c2b3');
  const pinTactics = analyzeTactics(pinFen, pinAnalysis.lines[0]);
  assert.ok(
    pinTactics.motifs.some((m) => /Pin/i.test(m)),
    `Expected Pin, got ${JSON.stringify(pinTactics.motifs)}`
  );

  // Skewer
  const skewerFen = '4k2q/8/8/8/8/8/8/R5K1 w - - 0 1';
  const skewerAnalysis = await engine.analyze(skewerFen, { movetime: 250, multipv: 1 });
  assert.equal(skewerAnalysis.lines[0].uciMoves[0], 'a1a8');
  const skewerTactics = analyzeTactics(skewerFen, skewerAnalysis.lines[0]);
  assert.ok(
    skewerTactics.motifs.some((m) => /Skewer/i.test(m)),
    `Expected Skewer, got ${JSON.stringify(skewerTactics.motifs)}`
  );

  // Discovered Check
  const discFen = '4k3/q7/8/4N3/8/8/4R3/4K3 w - - 0 1';
  const discAnalysis = await engine.analyze(discFen, { movetime: 250, multipv: 1 });
  assert.equal(discAnalysis.lines[0].uciMoves[0], 'e5c6');
  const discTactics = analyzeTactics(discFen, discAnalysis.lines[0]);
  assert.ok(
    discTactics.motifs.some((m) => /Discovered Check/i.test(m)),
    `Expected Discovered Check, got ${JSON.stringify(discTactics.motifs)}`
  );
  console.log('   Tactical motifs (Mate, Fork, Pin, Skewer, Discovered Check) OK.');

  console.log('3. Verifying all 12 curated puzzles in puzzles.js...');
  for (const p of PUZZLES) {
    const c = new Chess(p.fen);
    assert.equal(c.isGameOver(), false, `Puzzle ${p.id} should not already be game over`);
    // Fixed depth: a time limit makes close calls depend on machine speed
    const res = await engine.analyze(p.fen, { depth: 18, multipv: 1 });
    const top = res.lines[0]?.uciMoves?.[0];
    assert.equal(
      top,
      p.solutionUci,
      `Puzzle ${p.id} (${p.title}): expected Stockfish top move ${p.solutionUci}, got ${top}`
    );
  }
  console.log('   All 12 puzzles verified with Stockfish!');

  // Move classification sanity check
  const blunderReview = classifyMove({
    prevBestUci: 'e2e4',
    playedUci: 'f2f3',
    prevEvalWhite: { cp: 30, mate: null },
    newEvalWhite: { cp: -450, mate: null },
    moverColor: 'w'
  });
  assert.equal(blunderReview.label, 'Blunder');

  engine.shutdown();

  console.log('4. Testing HTTP endpoints...');
  const testPort = 3457;
  await startServer(testPort);
  try {
    const get = (path) =>
      new Promise((resolve, reject) => {
        http.get(`http://127.0.0.1:${testPort}${path}`, (res) => {
          let data = '';
          res.on('data', (c) => (data += c));
          res.on('end', () => resolve({ status: res.statusCode, body: data }));
        }).on('error', reject);
      });

    const post = (path, payload) =>
      new Promise((resolve, reject) => {
        const req = http.request(
          `http://127.0.0.1:${testPort}${path}`,
          { method: 'POST', headers: { 'Content-Type': 'application/json' } },
          (res) => {
            let data = '';
            res.on('data', (c) => (data += c));
            res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(data) }));
          }
        );
        req.on('error', reject);
        req.write(JSON.stringify(payload));
        req.end();
      });

    const malformed = await get('//[');
    assert.equal(malformed.status, 400, 'Malformed path should be rejected, not crash');

    const health = await get('/api/health');
    assert.equal(health.status, 200);
    assert.equal(JSON.parse(health.body).ok, true);

    const html = await get('/');
    assert.equal(html.status, 200);
    assert.ok(html.body.includes('GambitLab'));

    const vendor = await get('/vendor/chess.js');
    assert.equal(vendor.status, 200);

    const analyze = await post('/api/analyze', {
      fen: '6k1/5ppp/8/8/8/8/5PPP/4Q1K1 w - - 0 1',
      movetime: 200,
      multipv: 2
    });
    assert.equal(analyze.status, 200);
    assert.equal(analyze.body.bestMove.uci, 'e1e8');

    const bot = await post('/api/bot-move', {
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      level: 'casual'
    });
    assert.equal(bot.status, 200);
    assert.ok(bot.body.san);
    console.log('   All HTTP endpoints OK.');
  } finally {
    stopServer();
  }

  console.log('\nALL TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
