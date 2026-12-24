import { Chess } from '/vendor/chess.js';
import { PIECE_SVGS } from '/pieces.js';
import { PUZZLES } from '/puzzles.js';
import { detectOpening } from '/openings.js';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9 };

// State
const state = {
  mode: 'self', // 'self' | 'vs-white' | 'vs-black'
  botLevel: 'club',
  orientation: 'w',
  showHints: true,
  showCandidateArrows: true,
  soundEnabled: true,
  movetime: 650,

  // Game timeline: entry 0 is starting position
  timeline: [{ fen: START_FEN, san: null, from: null, to: null, uci: null, color: null }],
  viewIndex: 0,

  // Selection / drag
  selectedSq: null,
  legalTargets: [],
  pendingPromotion: null,

  // Engine analysis cache by FEN
  analysisCache: new Map(),
  currentAnalysis: null,
  analysisFen: null, // position that currentAnalysis belongs to
  lastMoveReview: null,
  analysisSeq: 0,
  botThinking: false,
  botSeq: 0, // bumped to discard a pending bot reply

  // PV Stepper preview
  pvPreviewMoves: [], // array of { fen, from, to, san }
  pvPreviewIndex: 0,  // 0 = not previewing
  hoverArrow: null,   // { from, to }

  // Active puzzle drill
  activeDrill: null
};

// DOM refs
const el = {
  engineStatus: document.getElementById('engineStatus'),
  modeSelect: document.getElementById('modeSelect'),
  botLevelGroup: document.getElementById('botLevelGroup'),
  botLevelSelect: document.getElementById('botLevelSelect'),
  toggleHintsBtn: document.getElementById('toggleHintsBtn'),
  hintsToggleIcon: document.getElementById('hintsToggleIcon'),
  hintsToggleText: document.getElementById('hintsToggleText'),
  flipBoardBtn: document.getElementById('flipBoardBtn'),
  undoBtn: document.getElementById('undoBtn'),
  newGameBtn: document.getElementById('newGameBtn'),

  evalScoreTop: document.getElementById('evalScoreTop'),
  evalScoreBot: document.getElementById('evalScoreBot'),
  evalFillWhite: document.getElementById('evalFillWhite'),
  chessboard: document.getElementById('chessboard'),
  arrowOverlay: document.getElementById('arrowOverlay'),

  topColorDot: document.getElementById('topColorDot'),
  topPlayerName: document.getElementById('topPlayerName'),
  topCaptured: document.getElementById('topCaptured'),
  topMaterialDiff: document.getElementById('topMaterialDiff'),
  bottomColorDot: document.getElementById('bottomColorDot'),
  bottomPlayerName: document.getElementById('bottomPlayerName'),
  bottomCaptured: document.getElementById('bottomCaptured'),
  bottomMaterialDiff: document.getElementById('bottomMaterialDiff'),

  turnStatus: document.getElementById('turnStatus'),
  openingName: document.getElementById('openingName'),

  drillBanner: document.getElementById('drillBanner'),
  drillThemeTag: document.getElementById('drillThemeTag'),
  drillTitle: document.getElementById('drillTitle'),
  drillGoal: document.getElementById('drillGoal'),
  drillHintBtn: document.getElementById('drillHintBtn'),
  drillCheckBtn: document.getElementById('drillCheckBtn'),
  drillFeedback: document.getElementById('drillFeedback'),
  exitDrillBtn: document.getElementById('exitDrillBtn'),

  moveReviewCard: document.getElementById('moveReviewCard'),
  reviewBadge: document.getElementById('reviewBadge'),
  reviewMoveText: document.getElementById('reviewMoveText'),
  reviewSummary: document.getElementById('reviewSummary'),
  fixMistakeBtn: document.getElementById('fixMistakeBtn'),

  depthMeta: document.getElementById('depthMeta'),
  playBestBtn: document.getElementById('playBestBtn'),
  hintsHiddenNotice: document.getElementById('hintsHiddenNotice'),
  revealHintsInlineBtn: document.getElementById('revealHintsInlineBtn'),
  tacticsContent: document.getElementById('tacticsContent'),
  bestMoveSan: document.getElementById('bestMoveSan'),
  bestEvalPill: document.getElementById('bestEvalPill'),
  wdlW: document.getElementById('wdlW'),
  wdlD: document.getElementById('wdlD'),
  wdlL: document.getElementById('wdlL'),
  motifTags: document.getElementById('motifTags'),
  tacticExplanations: document.getElementById('tacticExplanations'),

  pvStepper: document.getElementById('pvStepper'),
  stepStartBtn: document.getElementById('stepStartBtn'),
  stepPrevBtn: document.getElementById('stepPrevBtn'),
  stepNextBtn: document.getElementById('stepNextBtn'),
  stepperPos: document.getElementById('stepperPos'),
  candidateList: document.getElementById('candidateList'),

  moveList: document.getElementById('moveList'),
  histFirstBtn: document.getElementById('histFirstBtn'),
  histPrevBtn: document.getElementById('histPrevBtn'),
  histNextBtn: document.getElementById('histNextBtn'),
  histLastBtn: document.getElementById('histLastBtn'),
  fenInput: document.getElementById('fenInput'),
  copyFenBtn: document.getElementById('copyFenBtn'),
  loadInput: document.getElementById('loadInput'),
  loadBtn: document.getElementById('loadBtn'),
  copyPgnBtn: document.getElementById('copyPgnBtn'),
  loadError: document.getElementById('loadError'),

  drillList: document.getElementById('drillList'),
  speedSelect: document.getElementById('speedSelect'),
  themeSelect: document.getElementById('themeSelect'),
  showCandidateArrowsCheck: document.getElementById('showCandidateArrowsCheck'),
  soundToggleCheck: document.getElementById('soundToggleCheck'),

  promotionModal: document.getElementById('promotionModal'),
  promoChoices: document.getElementById('promoChoices')
};

// Web Audio API sound effects (100% offline)
let audioCtx = null;
function unlockAudio() {
  if (!state.soundEnabled) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch {
    // ignore audio issues
  }
}
window.addEventListener('touchstart', unlockAudio, { once: true, passive: true });
window.addEventListener('pointerdown', unlockAudio, { once: true, passive: true });

function copyText(text, fallbackInput = null) {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text, fallbackInput));
  }
  return fallbackCopy(text, fallbackInput);
}

function fallbackCopy(text, fallbackInput = null) {
  try {
    if (fallbackInput) {
      fallbackInput.focus();
      fallbackInput.select();
      fallbackInput.setSelectionRange(0, text.length);
      document.execCommand('copy');
      fallbackInput.blur();
      return Promise.resolve();
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  } catch {
    // ignore clipboard failures
  }
  return Promise.resolve();
}

function playTone(type) {
  if (!state.soundEnabled) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    const now = audioCtx.currentTime;
    if (type === 'capture') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.08);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.start(now);
      osc.stop(now + 0.09);
    } else if (type === 'check') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.12);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.start(now);
      osc.stop(now + 0.14);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(180, now + 0.06);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.start(now);
      osc.stop(now + 0.07);
    }
  } catch {
    // ignore audio issues
  }
}

function getCurrentEntry() {
  if (state.pvPreviewIndex > 0 && state.pvPreviewMoves[state.pvPreviewIndex]) {
    return state.pvPreviewMoves[state.pvPreviewIndex];
  }
  return state.timeline[state.viewIndex];
}

function freshAnalysis() {
  return state.analysisFen === state.timeline[state.viewIndex].fen ? state.currentAnalysis : null;
}

function humanColor() {
  if (state.mode === 'vs-white') return 'w';
  if (state.mode === 'vs-black') return 'b';
  return null; // self mode: both sides
}

function isBotTurn() {
  if (state.mode === 'self' || state.viewIndex !== state.timeline.length - 1) return false;
  const chess = new Chess(state.timeline[state.viewIndex].fen);
  return !chess.isGameOver() && chess.turn() !== humanColor();
}

// Latest earlier position where the human is to move, or null if there is none
function undoTarget() {
  for (let i = state.viewIndex - 1; i >= 0; i--) {
    const turn = state.timeline[i].fen.split(' ')[1];
    if (state.mode === 'self' || turn === humanColor()) return i;
  }
  return null;
}

function isHumanTurn() {
  if (state.pvPreviewIndex > 0) return false;
  if (state.botThinking) return false;
  const chess = new Chess(state.timeline[state.viewIndex].fen);
  if (chess.isGameOver()) return false;
  if (state.mode === 'self') return true;
  if (state.mode === 'vs-white') return chess.turn() === 'w';
  if (state.mode === 'vs-black') return chess.turn() === 'b';
  return true;
}

function formatEvalText(evalWhite) {
  if (!evalWhite) return '0.0';
  if (evalWhite.mate !== null && evalWhite.mate !== undefined) {
    if (evalWhite.mate === 0) return 'Mate';
    return (evalWhite.mate > 0 ? '+M' : '-M') + Math.abs(evalWhite.mate);
  }
  const pawns = (evalWhite.cp ?? 0) / 100;
  const sign = pawns > 0 ? '+' : '';
  return `${sign}${pawns.toFixed(1)}`;
}

function evalToWhiteHeightPct(evalWhite) {
  if (!evalWhite) return 50;
  if (evalWhite.mate !== null && evalWhite.mate !== undefined) {
    if (evalWhite.mate === 0) {
      return evalWhite.winner === 'b' ? 0 : 100;
    }
    return evalWhite.mate > 0 ? 100 : 0;
  }
  const cp = Math.max(-1500, Math.min(1500, evalWhite.cp ?? 0));
  const pct = 50 + 50 * (2 / (1 + Math.exp(-0.0038 * cp)) - 1);
  return Math.max(4, Math.min(96, pct));
}

function sqToSvgCenter(sq) {
  const file = sq.charCodeAt(0) - 97; // 0..7
  const rank = Number(sq[1]) - 1;     // 0..7
  const col = state.orientation === 'w' ? file : 7 - file;
  const row = state.orientation === 'w' ? 7 - rank : rank;
  return { x: col * 100 + 50, y: row * 100 + 50 };
}

function drawArrows() {
  const defs = el.arrowOverlay.querySelector('defs').outerHTML;
  const arrows = [];

  if (state.pvPreviewIndex > 0) {
    const entry = state.pvPreviewMoves[state.pvPreviewIndex];
    if (entry?.from && entry?.to) {
      arrows.push({ from: entry.from, to: entry.to, color: '#a855f7', marker: 'arrow-preview', opacity: 0.9, width: 15 });
    }
  } else if (state.showHints && freshAnalysis() && !freshAnalysis().gameOver) {
    const lines = freshAnalysis().lines || [];
    if (state.showCandidateArrows) {
      if (lines[2]?.uciMoves?.[0]) {
        const u = lines[2].uciMoves[0];
        arrows.push({ from: u.slice(0, 2), to: u.slice(2, 4), color: '#f59e0b', marker: 'arrow-alt2', opacity: 0.6, width: 11 });
      }
      if (lines[1]?.uciMoves?.[0]) {
        const u = lines[1].uciMoves[0];
        arrows.push({ from: u.slice(0, 2), to: u.slice(2, 4), color: '#3b82f6', marker: 'arrow-alt1', opacity: 0.7, width: 12 });
      }
    }
    if (lines[0]?.uciMoves?.[0]) {
      const u = lines[0].uciMoves[0];
      arrows.push({ from: u.slice(0, 2), to: u.slice(2, 4), color: '#10b981', marker: 'arrow-best', opacity: 0.92, width: 16 });
    }
  }

  if (state.hoverArrow) {
    arrows.push({
      from: state.hoverArrow.from,
      to: state.hoverArrow.to,
      color: '#a855f7',
      marker: 'arrow-preview',
      opacity: 0.92,
      width: 15
    });
  }

  const linesSvg = arrows
    .map(({ from, to, color, marker, opacity, width }) => {
      const p1 = sqToSvgCenter(from);
      const p2 = sqToSvgCenter(to);
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy) || 1;
      const startX = p1.x + (dx / len) * 14;
      const startY = p1.y + (dy / len) * 14;
      const endX = p2.x - (dx / len) * 20;
      const endY = p2.y - (dy / len) * 20;
      return `<line x1="${startX}" y1="${startY}" x2="${endX}" y2="${endY}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-opacity="${opacity}" marker-end="url(#${marker})" />`;
    })
    .join('');

  el.arrowOverlay.innerHTML = defs + linesSvg;
}

function computeCapturedAndMaterial(chess) {
  const startCounts = {
    w: { p: 8, n: 2, b: 2, r: 2, q: 1 },
    b: { p: 8, n: 2, b: 2, r: 2, q: 1 }
  };
  const current = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0 }
  };

  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq || sq.type === 'k') continue;
      current[sq.color][sq.type]++;
    }
  }

  const capturedByWhite = [];
  const capturedByBlack = [];
  let whiteMat = 0;
  let blackMat = 0;

  for (const t of ['q', 'r', 'b', 'n', 'p']) {
    whiteMat += current.w[t] * PIECE_VALUES[t];
    blackMat += current.b[t] * PIECE_VALUES[t];
    const lostBlack = Math.max(0, startCounts.b[t] - current.b[t]);
    const lostWhite = Math.max(0, startCounts.w[t] - current.w[t]);
    for (let i = 0; i < lostBlack; i++) capturedByWhite.push('b' + t.toUpperCase());
    for (let i = 0; i < lostWhite; i++) capturedByBlack.push('w' + t.toUpperCase());
  }

  return {
    capturedByWhite,
    capturedByBlack,
    diff: whiteMat - blackMat
  };
}

function renderPlayerStrips(chess) {
  const topColor = state.orientation === 'w' ? 'b' : 'w';
  const botColor = state.orientation === 'w' ? 'w' : 'b';

  const nameFor = (color) => {
    if (state.mode === 'self') return color === 'w' ? 'White (You)' : 'Black (You)';
    const humanColor = state.mode === 'vs-white' ? 'w' : 'b';
    if (color === humanColor) return `${color === 'w' ? 'White' : 'Black'} (You)`;
    const label = el.botLevelSelect.options[el.botLevelSelect.selectedIndex]?.text || 'Stockfish';
    return `${color === 'w' ? 'White' : 'Black'} (Stockfish ${label})`;
  };

  el.topColorDot.className = `color-dot ${topColor === 'w' ? 'white-dot' : 'black-dot'}`;
  el.bottomColorDot.className = `color-dot ${botColor === 'w' ? 'white-dot' : 'black-dot'}`;
  el.topPlayerName.textContent = nameFor(topColor);
  el.bottomPlayerName.textContent = nameFor(botColor);

  const { capturedByWhite, capturedByBlack, diff } = computeCapturedAndMaterial(chess);
  const renderCaps = (list) =>
    list.map((k) => `<span class="captured-mini">${PIECE_SVGS[k]}</span>`).join('');

  el.topCaptured.innerHTML = renderCaps(topColor === 'w' ? capturedByWhite : capturedByBlack);
  el.bottomCaptured.innerHTML = renderCaps(botColor === 'w' ? capturedByWhite : capturedByBlack);

  const topDiff = topColor === 'w' ? diff : -diff;
  const botDiff = botColor === 'w' ? diff : -diff;
  el.topMaterialDiff.textContent = topDiff > 0 ? `+${topDiff}` : '';
  el.bottomMaterialDiff.textContent = botDiff > 0 ? `+${botDiff}` : '';
}

function renderBoard() {
  const entry = getCurrentEntry();
  const chess = new Chess(entry.fen);
  const board = chess.board();
  const inCheck = chess.inCheck();
  const turn = chess.turn();

  el.chessboard.innerHTML = '';

  const rows = state.orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const cols = state.orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];

  for (let rIdx = 0; rIdx < 8; rIdx++) {
    for (let cIdx = 0; cIdx < 8; cIdx++) {
      const r = rows[rIdx];
      const f = cols[cIdx];
      const sqName = String.fromCharCode(97 + f) + (8 - r);
      const isLight = (r + f) % 2 === 0;
      const piece = board[r][f];

      const sqEl = document.createElement('div');
      sqEl.className = `square ${isLight ? 'light' : 'dark'}`;
      sqEl.dataset.square = sqName;

      if (state.selectedSq === sqName) sqEl.classList.add('selected');
      if (entry.from === sqName || entry.to === sqName) sqEl.classList.add('last-move');
      if (inCheck && piece && piece.type === 'k' && piece.color === turn) {
        sqEl.classList.add('in-check');
      }

      if (cIdx === 0) {
        const rankLabel = document.createElement('span');
        rankLabel.className = 'coord-rank';
        rankLabel.textContent = String(8 - r);
        sqEl.appendChild(rankLabel);
      }
      if (rIdx === 7) {
        const fileLabel = document.createElement('span');
        fileLabel.className = 'coord-file';
        fileLabel.textContent = String.fromCharCode(97 + f);
        sqEl.appendChild(fileLabel);
      }

      if (piece) {
        const key = piece.color + piece.type.toUpperCase();
        const pieceEl = document.createElement('div');
        pieceEl.className = 'piece';
        pieceEl.innerHTML = PIECE_SVGS[key];
        pieceEl.dataset.square = sqName;
        sqEl.appendChild(pieceEl);
      }

      const targetMove = state.legalTargets.find((m) => m.to === sqName);
      if (targetMove) {
        const marker = document.createElement('span');
        marker.className = piece || targetMove.flags.includes('e') ? 'legal-capture-ring' : 'legal-dot';
        sqEl.appendChild(marker);
      }

      el.chessboard.appendChild(sqEl);
    }
  }

  renderPlayerStrips(chess);
  renderStatus(chess);
  drawArrows();
}

function renderStatus(chess) {
  if (state.pvPreviewIndex > 0) {
    el.turnStatus.textContent = `Previewing Tactic (${state.pvPreviewIndex}/${state.pvPreviewMoves.length - 1})`;
  } else if (chess.isCheckmate()) {
    const winner = chess.turn() === 'w' ? 'Black' : 'White';
    el.turnStatus.textContent = `Checkmate — ${winner} wins!`;
  } else if (chess.isStalemate()) {
    el.turnStatus.textContent = 'Stalemate — Draw';
  } else if (chess.isDraw()) {
    el.turnStatus.textContent = 'Draw';
  } else if (state.botThinking) {
    el.turnStatus.textContent = 'Stockfish is thinking…';
  } else {
    const side = chess.turn() === 'w' ? 'White' : 'Black';
    el.turnStatus.textContent = chess.inCheck() ? `${side} to move (Check!)` : `${side} to move`;
  }

  const sanHistory = state.timeline.slice(1, state.viewIndex + 1).map((e) => e.san);
  el.openingName.textContent = state.activeDrill
    ? `Drill: ${state.activeDrill.title}`
    : detectOpening(sanHistory) || 'Custom / Middlegame';

  el.fenInput.value = state.timeline[state.viewIndex].fen;
  el.undoBtn.disabled = undoTarget() === null || state.botThinking;
}

function renderMoveList() {
  el.moveList.innerHTML = '';
  const moves = state.timeline.slice(1);
  if (moves.length === 0) {
    el.moveList.innerHTML = '<div style="grid-column: 1 / -1; color: var(--muted);">No moves yet.</div>';
    return;
  }

  // Handle positions loaded from Black-to-move FEN cleanly
  let i = 0;
  let moveNum = 1;
  while (i < moves.length) {
    const first = moves[i];
    const numEl = document.createElement('div');
    numEl.className = 'move-num';
    numEl.textContent = `${moveNum}.`;
    el.moveList.appendChild(numEl);

    if (first.color === 'b') {
      const emptyEl = document.createElement('div');
      emptyEl.textContent = '…';
      emptyEl.className = 'move-num';
      el.moveList.appendChild(emptyEl);

      el.moveList.appendChild(makeMoveBtn(first, i + 1));
      i += 1;
    } else {
      el.moveList.appendChild(makeMoveBtn(first, i + 1));
      if (i + 1 < moves.length) {
        el.moveList.appendChild(makeMoveBtn(moves[i + 1], i + 2));
        i += 2;
      } else {
        const emptyEl = document.createElement('div');
        el.moveList.appendChild(emptyEl);
        i += 1;
      }
    }
    moveNum++;
  }

  el.moveList.scrollTop = el.moveList.scrollHeight;
}

function makeMoveBtn(entry, timelineIdx) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `move-cell${state.viewIndex === timelineIdx ? ' active' : ''}`;
  btn.textContent = entry.san;
  btn.addEventListener('click', () => jumpToHistory(timelineIdx));
  return btn;
}

function renderEvalAndTactics(data) {
  if (!data || data.aborted) return;

  const evalWhite = data.evalWhite;
  const evalText = formatEvalText(evalWhite);
  const whitePct = evalToWhiteHeightPct(evalWhite);

  el.evalFillWhite.style.setProperty('--eval-white-pct', `${whitePct}%`);
  el.evalScoreTop.textContent = state.orientation === 'w' ? evalText : '';
  el.evalScoreBot.textContent = state.orientation === 'w' ? '' : evalText;
  if (state.orientation === 'w') {
    el.evalScoreTop.textContent = whitePct < 50 ? evalText : '';
    el.evalScoreBot.textContent = whitePct >= 50 ? evalText : '';
  } else {
    el.evalScoreTop.textContent = whitePct >= 50 ? evalText : '';
    el.evalScoreBot.textContent = whitePct < 50 ? evalText : '';
  }

  el.depthMeta.textContent = data.gameOver
    ? 'Game Over'
    : `Stockfish Depth ${data.depth || '—'}`;

  el.tacticsContent.hidden = !state.showHints;
  el.hintsHiddenNotice.hidden = state.showHints;
  el.playBestBtn.disabled = !state.showHints || !data.bestMove || state.pvPreviewIndex > 0 || state.botThinking;

  if (!state.showHints) {
    drawArrows();
    return;
  }

  el.bestMoveSan.textContent = data.bestMove ? data.bestMove.san : (data.gameOver ? 'End' : '—');
  el.bestEvalPill.textContent = evalText;

  // WDL bar (from White perspective)
  const wdl = data.wdlWhite;
  if (wdl) {
    const sum = Math.max(1, wdl.w + wdl.d + wdl.l);
    el.wdlW.style.width = `${(wdl.w / sum) * 100}%`;
    el.wdlD.style.width = `${(wdl.d / sum) * 100}%`;
    el.wdlL.style.width = `${(wdl.l / sum) * 100}%`;
  } else {
    el.wdlW.style.width = `${whitePct}%`;
    el.wdlD.style.width = '0%';
    el.wdlL.style.width = `${100 - whitePct}%`;
  }

  // Motifs & explanations
  const motifs = data.tactics?.motifs || [];
  el.motifTags.innerHTML = motifs
    .map((m) => {
      let cls = 'tag';
      if (/mate|sacrifice|double/i.test(m)) cls += ' tag-purple';
      else if (/only|fork|pin|skewer|discovered/i.test(m)) cls += ' tag-amber';
      return `<span class="${cls}">${escapeHtml(m)}</span>`;
    })
    .join('');

  const explanations = data.tactics?.explanations || [];
  el.tacticExplanations.innerHTML = explanations.length
    ? explanations.map((t) => `<li>${escapeHtml(t)}</li>`).join('')
    : '<li>Position analyzed.</li>';

  // Build PV Stepper if primary line has moves
  const primary = data.lines?.[0];
  if (primary && primary.uciMoves?.length > 0 && !data.gameOver) {
    buildPvPreview(state.timeline[state.viewIndex].fen, primary.uciMoves);
    el.pvStepper.hidden = state.pvPreviewMoves.length <= 1;
    updateStepperUi();
  } else {
    state.pvPreviewMoves = [];
    state.pvPreviewIndex = 0;
    el.pvStepper.hidden = true;
  }

  // Top 3 Candidate lines
  const lines = data.lines || [];
  el.candidateList.innerHTML = '';
  lines.forEach((line, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'candidate-row';
    const lineEval = formatEvalText({ cp: line.evalWhiteCp, mate: line.evalWhiteMate });
    btn.innerHTML = `
      <span class="candidate-rank rank-${idx + 1}">${idx + 1}</span>
      <span class="candidate-eval">${escapeHtml(lineEval)}</span>
      <span class="candidate-line">${escapeHtml(line.formattedLine || line.sanMoves.join(' '))}</span>
    `;
    btn.addEventListener('mouseenter', () => {
      if (line.uciMoves?.[0]) {
        state.hoverArrow = { from: line.uciMoves[0].slice(0, 2), to: line.uciMoves[0].slice(2, 4) };
        drawArrows();
      }
    });
    btn.addEventListener('mouseleave', () => {
      state.hoverArrow = null;
      drawArrows();
    });
    btn.addEventListener('click', () => {
      buildPvPreview(state.timeline[state.viewIndex].fen, line.uciMoves);
      if (state.pvPreviewMoves.length > 1) {
        state.pvPreviewIndex = 1;
        updateStepperUi();
        renderBoard();
      }
    });
    el.candidateList.appendChild(btn);
  });

  drawArrows();
}

function renderMoveReview(review, playedMoveEntry) {
  if (!review || !playedMoveEntry) {
    el.moveReviewCard.hidden = true;
    return;
  }
  el.moveReviewCard.hidden = false;
  el.reviewBadge.className = `review-badge badge-${review.badge}`;
  el.reviewBadge.textContent = review.label;
  el.reviewMoveText.textContent = `${playedMoveEntry.san}`;
  el.reviewSummary.textContent = review.summary;

  const isWeak = ['inaccuracy', 'mistake', 'blunder'].includes(review.badge);
  el.fixMistakeBtn.hidden = !isWeak || state.mode !== 'self';
}

function buildPvPreview(startFen, uciMoves) {
  const chess = new Chess(startFen);
  const steps = [{ fen: startFen, from: null, to: null, san: null }];
  for (const uci of uciMoves.slice(0, 8)) {
    try {
      const m = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined
      });
      if (!m) break;
      steps.push({ fen: chess.fen(), from: m.from, to: m.to, san: m.san });
    } catch {
      break;
    }
  }
  state.pvPreviewMoves = steps;
  state.pvPreviewIndex = 0;
}

function updateStepperUi() {
  const total = Math.max(0, state.pvPreviewMoves.length - 1);
  el.stepperPos.textContent = `${state.pvPreviewIndex} / ${total}`;
  el.stepStartBtn.disabled = state.pvPreviewIndex === 0;
  el.stepPrevBtn.disabled = state.pvPreviewIndex === 0;
  el.stepNextBtn.disabled = state.pvPreviewIndex >= total;
}

async function analyzeCurrentPosition(lastMoveCtx = null) {
  const fen = state.timeline[state.viewIndex].fen;
  const seq = ++state.analysisSeq;

  if (!lastMoveCtx && state.analysisCache.has(fen)) {
    const cached = state.analysisCache.get(fen);
    state.currentAnalysis = cached;
    state.analysisFen = fen;
    renderEvalAndTactics(cached);
    return;
  }

  // Drop controls that still refer to the previous position
  state.analysisFen = null;
  state.pvPreviewMoves = [];
  state.hoverArrow = null;
  el.playBestBtn.disabled = true;
  el.pvStepper.hidden = true;
  el.candidateList.innerHTML = '';
  drawArrows();

  el.depthMeta.textContent = 'Analyzing with Stockfish…';

  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fen,
        movetime: state.movetime,
        multipv: 3,
        lastMove: lastMoveCtx
      })
    });
    const data = await res.json();
    if (seq !== state.analysisSeq || data.aborted) return;

    state.analysisCache.set(fen, data);
    state.currentAnalysis = data;
    state.analysisFen = fen;
    renderEvalAndTactics(data);

    if (data.moveReview && lastMoveCtx?.entry) {
      state.lastMoveReview = { review: data.moveReview, entry: lastMoveCtx.entry, prevBestUci: lastMoveCtx.prevBestUci };
      renderMoveReview(data.moveReview, lastMoveCtx.entry);
    }
  } catch (err) {
    if (seq === state.analysisSeq) {
      el.depthMeta.textContent = `Analysis error: ${err.message}`;
    }
  }
}

function playMove(from, to, promotion = undefined) {
  const baseEntry = state.timeline[state.viewIndex];
  const chess = new Chess(baseEntry.fen);
  const before = freshAnalysis();
  const preBest = before?.bestMove?.uci || null;
  const preEval = before?.evalWhite || null;

  let move;
  try {
    move = chess.move({ from, to, promotion });
  } catch {
    return false;
  }
  if (!move) return false;

  const byHuman = humanColor() === null || move.color === humanColor();
  if (byHuman) el.moveReviewCard.hidden = true;

  const uci = move.from + move.to + (move.promotion || '');
  const newEntry = {
    fen: chess.fen(),
    san: move.san,
    from: move.from,
    to: move.to,
    uci,
    color: move.color
  };

  // Truncate future moves if branching from earlier history
  state.timeline = state.timeline.slice(0, state.viewIndex + 1);
  state.timeline.push(newEntry);
  state.viewIndex = state.timeline.length - 1;
  state.selectedSq = null;
  state.legalTargets = [];
  state.pvPreviewIndex = 0;
  state.botSeq++;
  state.botThinking = false;

  if (chess.inCheck()) playTone('check');
  else if (move.captured) playTone('capture');
  else playTone('move');

  renderBoard();
  renderMoveList();

  // Check active drill feedback
  if (state.activeDrill) {
    evaluateDrillMove(uci, chess);
  }

  const lastMoveCtx = byHuman && preEval
    ? {
        prevBestUci: preBest,
        playedUci: uci,
        prevEvalWhite: preEval,
        moverColor: move.color,
        entry: newEntry
      }
    : null;

  // The bot waits for this analysis, otherwise its search would cancel the move grade
  requestBotMove(analyzeCurrentPosition(lastMoveCtx));

  return true;
}

async function requestBotMove(after) {
  if (!isBotTurn()) return;
  const seq = ++state.botSeq;
  const fen = state.timeline[state.viewIndex].fen;
  state.botThinking = true;
  renderBoard();

  try {
    await after;
    if (seq !== state.botSeq) return;
    const res = await fetch('/api/bot-move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fen, level: state.botLevel })
    });
    const data = await res.json();
    if (seq !== state.botSeq) return;
    state.botThinking = false;
    if (data.uci && playMove(data.from, data.to, data.promotion || undefined)) return;
  } catch {
    if (seq !== state.botSeq) return;
    state.botThinking = false;
  }
  renderBoard();
}

// Call after any jump to another position: discards a pending reply and asks again if due
function syncPosition() {
  state.botSeq++;
  state.botThinking = false;
  state.selectedSq = null;
  state.legalTargets = [];
  state.pvPreviewIndex = 0;
  el.moveReviewCard.hidden = true;
  renderBoard();
  renderMoveList();
  requestBotMove(analyzeCurrentPosition());
}

function evaluateDrillMove(playedUci, afterChess) {
  const drill = state.activeDrill;
  if (!drill) return;

  if (playedUci === drill.solutionUci || afterChess.isCheckmate()) {
    el.drillFeedback.textContent = '✓ Brilliant! You found the tactical move!';
    el.drillFeedback.style.color = '#6ee7b7';
  } else {
    el.drillFeedback.textContent = 'Not the sharpest tactical move—try Undo or check the Best Move card.';
    el.drillFeedback.style.color = '#fcd34d';
  }
}

function attemptSquareMove(from, to) {
  const chess = new Chess(state.timeline[state.viewIndex].fen);
  const moves = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
  if (moves.length === 0) return false;

  if (moves.some((m) => m.promotion)) {
    openPromotionModal(chess.turn(), from, to);
    return true;
  }
  return playMove(from, to);
}

function openPromotionModal(color, from, to) {
  state.pendingPromotion = { from, to };
  el.promoChoices.innerHTML = '';
  for (const p of ['q', 'r', 'b', 'n']) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'promo-btn';
    btn.innerHTML = PIECE_SVGS[color + p.toUpperCase()];
    btn.addEventListener('click', () => {
      el.promotionModal.hidden = true;
      const pending = state.pendingPromotion;
      state.pendingPromotion = null;
      if (pending) playMove(pending.from, pending.to, p);
    });
    el.promoChoices.appendChild(btn);
  }
  el.promotionModal.hidden = false;
}

function selectSquare(sq) {
  const chess = new Chess(state.timeline[state.viewIndex].fen);
  const piece = chess.get(sq);
  if (!piece || piece.color !== chess.turn()) {
    state.selectedSq = null;
    state.legalTargets = [];
    renderBoard();
    return;
  }
  state.selectedSq = sq;
  state.legalTargets = chess.moves({ square: sq, verbose: true });
  renderBoard();
}

// Prevent iOS Safari double-tap zoom on rapid board taps (board uses pointer events, not click)
el.chessboard.addEventListener('touchend', (e) => {
  if (e.touches.length === 0) e.preventDefault();
}, { passive: false });
el.chessboard.addEventListener('dblclick', (e) => e.preventDefault());

// Pointer drag & click handling (mouse + touch / iOS Safari friendly)
let dragState = null;

el.chessboard.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || e.button !== 0) return;
  const sqEl = e.target.closest('.square');
  if (!sqEl) return;
  e.preventDefault();
  if (!isHumanTurn()) return;
  const sq = sqEl.dataset.square;

  const chess = new Chess(state.timeline[state.viewIndex].fen);
  const piece = chess.get(sq);

  // If clicking a legal destination of an already selected piece, complete move immediately
  if (state.selectedSq && state.legalTargets.some((m) => m.to === sq)) {
    attemptSquareMove(state.selectedSq, sq);
    return;
  }

  if (!piece || piece.color !== chess.turn()) {
    state.selectedSq = null;
    state.legalTargets = [];
    renderBoard();
    return;
  }

  dragState = {
    pointerId: e.pointerId,
    pointerType: e.pointerType,
    from: sq,
    startX: e.clientX,
    startY: e.clientY,
    dragging: false,
    ghost: null,
    pieceKey: piece.color + piece.type.toUpperCase()
  };

  selectSquare(sq);
});

window.addEventListener('pointermove', (e) => {
  if (!dragState || e.pointerId !== dragState.pointerId) return;
  const dist = Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY);
  if (!dragState.dragging && dist > 6) {
    dragState.dragging = true;
    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    ghost.innerHTML = PIECE_SVGS[dragState.pieceKey];
    document.body.appendChild(ghost);
    dragState.ghost = ghost;
  }
  if (dragState.dragging && dragState.ghost) {
    const touchOffset = dragState.pointerType === 'touch' ? 28 : 0;
    dragState.ghost.style.left = `${e.clientX}px`;
    dragState.ghost.style.top = `${e.clientY - touchOffset}px`;
  }
});

function clearDrag() {
  if (!dragState) return null;
  const ds = dragState;
  dragState = null;
  if (ds.ghost) ds.ghost.remove();
  return ds;
}

window.addEventListener('pointerup', (e) => {
  if (!dragState || e.pointerId !== dragState.pointerId) return;
  const ds = clearDrag();
  if (ds && ds.dragging) {
    const targetEl = document.elementFromPoint(e.clientX, e.clientY);
    const sqEl = targetEl?.closest?.('.square');
    const toSq = sqEl?.dataset?.square;
    if (toSq && toSq !== ds.from && state.legalTargets.some((m) => m.to === toSq)) {
      attemptSquareMove(ds.from, toSq);
    }
  }
});

window.addEventListener('pointercancel', (e) => {
  if (!dragState || e.pointerId !== dragState.pointerId) return;
  clearDrag();
});

function jumpToHistory(index) {
  if (index < 0 || index >= state.timeline.length) return;
  state.viewIndex = index;
  syncPosition();
}

function resetGame(fen = START_FEN, clearDrill = true) {
  if (clearDrill) {
    state.activeDrill = null;
    el.drillBanner.hidden = true;
  }
  state.timeline = [{ fen, san: null, from: null, to: null, uci: null, color: null }];
  state.viewIndex = 0;
  state.pvPreviewMoves = [];
  state.lastMoveReview = null;

  if (state.mode === 'vs-black') {
    state.orientation = 'b';
  } else if (state.mode === 'vs-white') {
    state.orientation = 'w';
  }

  syncPosition();
}

function undoMove() {
  const target = undoTarget();
  if (target === null || state.botThinking) return;
  state.timeline = state.timeline.slice(0, target + 1);
  state.viewIndex = target;
  syncPosition();
}

function loadPuzzle(puzzle) {
  state.mode = 'self';
  el.modeSelect.value = 'self';
  el.botLevelGroup.hidden = true;
  state.activeDrill = puzzle;
  state.orientation = puzzle.fen.split(' ')[1] === 'b' ? 'b' : 'w';

  el.drillBanner.hidden = false;
  el.drillThemeTag.textContent = puzzle.theme;
  el.drillTitle.textContent = puzzle.title;
  el.drillGoal.textContent = puzzle.goal;
  el.drillFeedback.textContent = '';

  // Hide hints initially on drills so the user tries solving first
  setHintsVisible(false);
  resetGame(puzzle.fen, false);
}

function setHintsVisible(visible) {
  state.showHints = visible;
  el.hintsToggleIcon.textContent = visible ? '👁' : '🙈';
  el.hintsToggleText.textContent = visible ? 'Hide Hints' : 'Show Hints';
  if (freshAnalysis()) renderEvalAndTactics(freshAnalysis());
  else drawArrows();
}

function renderDrillList() {
  el.drillList.innerHTML = '';
  for (const puzzle of PUZZLES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'drill-item';
    btn.innerHTML = `
      <div class="drill-item-title">${escapeHtml(puzzle.title)}</div>
      <div class="drill-item-meta">${escapeHtml(puzzle.theme)} • ${escapeHtml(puzzle.difficulty)}</div>
    `;
    btn.addEventListener('click', () => loadPuzzle(puzzle));
    el.drillList.appendChild(btn);
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Event listeners
el.modeSelect.addEventListener('change', () => {
  state.mode = el.modeSelect.value;
  el.botLevelGroup.hidden = state.mode === 'self';
  resetGame(START_FEN, true);
});

el.botLevelSelect.addEventListener('change', () => {
  state.botLevel = el.botLevelSelect.value;
  renderBoard();
});

el.toggleHintsBtn.addEventListener('click', () => setHintsVisible(!state.showHints));
el.revealHintsInlineBtn.addEventListener('click', () => setHintsVisible(true));

el.flipBoardBtn.addEventListener('click', () => {
  state.orientation = state.orientation === 'w' ? 'b' : 'w';
  renderBoard();
  if (freshAnalysis()) renderEvalAndTactics(freshAnalysis());
});

el.undoBtn.addEventListener('click', undoMove);
el.newGameBtn.addEventListener('click', () => resetGame(START_FEN, true));

el.playBestBtn.addEventListener('click', () => {
  const best = freshAnalysis()?.bestMove;
  if (best && isHumanTurn()) {
    playMove(best.from, best.to, best.promotion);
  }
});

el.fixMistakeBtn.addEventListener('click', () => {
  const bestUci = state.lastMoveReview?.prevBestUci;
  if (!bestUci || state.viewIndex === 0) return;
  undoMove();
  playMove(bestUci.slice(0, 2), bestUci.slice(2, 4), bestUci.length > 4 ? bestUci[4] : undefined);
});

// PV Stepper
el.stepStartBtn.addEventListener('click', () => {
  state.pvPreviewIndex = 0;
  updateStepperUi();
  renderBoard();
});
el.stepPrevBtn.addEventListener('click', () => {
  if (state.pvPreviewIndex > 0) {
    state.pvPreviewIndex--;
    updateStepperUi();
    renderBoard();
  }
});
el.stepNextBtn.addEventListener('click', () => {
  if (state.pvPreviewIndex < state.pvPreviewMoves.length - 1) {
    state.pvPreviewIndex++;
    updateStepperUi();
    renderBoard();
  }
});

// History nav
el.histFirstBtn.addEventListener('click', () => jumpToHistory(0));
el.histPrevBtn.addEventListener('click', () => jumpToHistory(state.viewIndex - 1));
el.histNextBtn.addEventListener('click', () => jumpToHistory(state.viewIndex + 1));
el.histLastBtn.addEventListener('click', () => jumpToHistory(state.timeline.length - 1));

// Drill controls
el.drillHintBtn.addEventListener('click', () => {
  if (state.activeDrill) {
    el.drillFeedback.textContent = state.activeDrill.hint;
    el.drillFeedback.style.color = '#e9d5ff';
  }
});
el.drillCheckBtn.addEventListener('click', () => {
  setHintsVisible(true);
});
el.exitDrillBtn.addEventListener('click', () => {
  setHintsVisible(true);
  resetGame(START_FEN, true);
});

// Tabs
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.remove('active');
      b.setAttribute('aria-selected', 'false');
    });
    document.querySelectorAll('.tab-pane').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    btn.setAttribute('aria-selected', 'true');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
  });
});

// Copy / Load FEN & PGN
el.copyFenBtn.addEventListener('click', async () => {
  await copyText(el.fenInput.value, el.fenInput);
  el.copyFenBtn.textContent = 'Copied!';
  setTimeout(() => { el.copyFenBtn.textContent = 'Copy FEN'; }, 1200);
});

el.copyPgnBtn.addEventListener('click', async () => {
  const c = new Chess(state.timeline[0].fen);
  for (const m of state.timeline.slice(1, state.viewIndex + 1)) {
    c.move({ from: m.from, to: m.to, promotion: m.uci[4] });
  }
  await copyText(c.pgn());
  el.copyPgnBtn.textContent = 'Copied PGN!';
  setTimeout(() => { el.copyPgnBtn.textContent = 'Copy PGN'; }, 1200);
});

el.loadBtn.addEventListener('click', () => {
  const raw = el.loadInput.value.trim();
  el.loadError.hidden = true;
  if (!raw) return;

  // Try FEN first
  try {
    const testFen = new Chess(raw);
    resetGame(testFen.fen(), true);
    el.loadInput.value = '';
    return;
  } catch {
    // Try PGN
  }

  try {
    const pgnChess = new Chess();
    pgnChess.loadPgn(raw);
    const history = pgnChess.history({ verbose: true });
    if (history.length === 0) throw new Error('Empty PGN');

    const replay = new Chess();
    const newTimeline = [{ fen: replay.fen(), san: null, from: null, to: null, uci: null, color: null }];
    for (const m of history) {
      replay.move(m);
      newTimeline.push({
        fen: replay.fen(),
        san: m.san,
        from: m.from,
        to: m.to,
        uci: m.from + m.to + (m.promotion || ''),
        color: m.color
      });
    }
    state.activeDrill = null;
    el.drillBanner.hidden = true;
    state.timeline = newTimeline;
    state.viewIndex = newTimeline.length - 1;
    el.loadInput.value = '';
    syncPosition();
  } catch {
    el.loadError.textContent = 'Could not parse input as a valid FEN or PGN.';
    el.loadError.hidden = false;
  }
});

// Settings
el.speedSelect.addEventListener('change', () => {
  state.movetime = Number(el.speedSelect.value);
  state.analysisCache.clear();
  analyzeCurrentPosition();
});

el.themeSelect.addEventListener('change', () => {
  document.body.className = `theme-${el.themeSelect.value}`;
});

el.showCandidateArrowsCheck.addEventListener('change', () => {
  state.showCandidateArrows = el.showCandidateArrowsCheck.checked;
  drawArrows();
});

el.soundToggleCheck.addEventListener('change', () => {
  state.soundEnabled = el.soundToggleCheck.checked;
});

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
    return;
  }
  if (e.key === 'ArrowLeft') jumpToHistory(state.viewIndex - 1);
  else if (e.key === 'ArrowRight') jumpToHistory(state.viewIndex + 1);
  else if (e.key.toLowerCase() === 'f') {
    state.orientation = state.orientation === 'w' ? 'b' : 'w';
    renderBoard();
    if (freshAnalysis()) renderEvalAndTactics(freshAnalysis());
  }
});

// Boot
async function boot() {
  renderDrillList();
  renderBoard();
  renderMoveList();

  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    el.engineStatus.textContent = data.ok ? `${data.engine} • Offline` : 'Engine unavailable';
  } catch {
    el.engineStatus.textContent = 'Engine offline / disconnected';
  }

  analyzeCurrentPosition();
}

boot();
