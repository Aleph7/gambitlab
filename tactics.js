import { Chess } from 'chess.js';

const PIECE_NAMES = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king'
};

const PIECE_VALUES = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000
};

const SLIDER_RAYS = {
  b: [
    [-1, -1], [-1, 1], [1, -1], [1, 1]
  ],
  r: [
    [-1, 0], [1, 0], [0, -1], [0, 1]
  ],
  q: [
    [-1, -1], [-1, 1], [1, -1], [1, 1],
    [-1, 0], [1, 0], [0, -1], [0, 1]
  ]
};

const KNIGHT_DELTAS = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2],
  [1, -2], [1, 2], [2, -1], [2, 1]
];

const KING_DELTAS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1], [0, 1],
  [1, -1], [1, 0], [1, 1]
];

function sqToCoords(sq) {
  const file = sq.charCodeAt(0) - 97;
  const rank = 8 - Number(sq[1]);
  return [rank, file]; // board[rank][file] in chess.js
}

function coordsToSq(rank, file) {
  return String.fromCharCode(97 + file) + (8 - rank);
}

function inBounds(r, f) {
  return r >= 0 && r < 8 && f >= 0 && f < 8;
}

function parseUci(uci) {
  if (!uci || uci.length < 4) return null;
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci.length > 4 ? uci[4] : undefined
  };
}

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Returns all squares attacked by the piece currently standing on (rank, file).
 * Uses chess.board() 2D array directly.
 */
function getAttackedSquares(board, rank, file) {
  const piece = board[rank][file];
  if (!piece) return [];

  const attacked = [];
  const { type, color } = piece;

  if (type === 'p') {
    const dir = color === 'w' ? -1 : 1;
    for (const df of [-1, 1]) {
      const nr = rank + dir;
      const nf = file + df;
      if (inBounds(nr, nf)) attacked.push([nr, nf]);
    }
    return attacked;
  }

  if (type === 'n') {
    for (const [dr, df] of KNIGHT_DELTAS) {
      const nr = rank + dr;
      const nf = file + df;
      if (inBounds(nr, nf)) attacked.push([nr, nf]);
    }
    return attacked;
  }

  if (type === 'k') {
    for (const [dr, df] of KING_DELTAS) {
      const nr = rank + dr;
      const nf = file + df;
      if (inBounds(nr, nf)) attacked.push([nr, nf]);
    }
    return attacked;
  }

  const rays = SLIDER_RAYS[type] || [];
  for (const [dr, df] of rays) {
    let nr = rank + dr;
    let nf = file + df;
    while (inBounds(nr, nf)) {
      attacked.push([nr, nf]);
      if (board[nr][nf]) break;
      nr += dr;
      nf += df;
    }
  }
  return attacked;
}

/**
 * Checks whether (targetR, targetF) is attacked by any piece of `attackerColor`.
 */
function isSquareAttackedBy(board, targetR, targetF, attackerColor) {
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const p = board[r][f];
      if (!p || p.color !== attackerColor) continue;
      const squares = getAttackedSquares(board, r, f);
      if (squares.some(([ar, af]) => ar === targetR && af === targetF)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Converts a UCI move list into SAN moves and formatted move string.
 */
export function uciListToSan(fen, uciMoves) {
  const chess = new Chess(fen);
  const sanMoves = [];
  const moveObjects = [];

  for (const uci of uciMoves) {
    const parsed = parseUci(uci);
    if (!parsed) break;
    try {
      const move = chess.move(parsed);
      if (!move) break;
      sanMoves.push(move.san);
      moveObjects.push(move);
    } catch {
      break;
    }
  }

  // Format with move numbers
  const startTurn = new Chess(fen).turn();
  const fullMove = Number(fen.split(' ')[5] || 1);
  const parts = [];
  let moveNum = fullMove;
  let turn = startTurn;

  for (let i = 0; i < sanMoves.length; i++) {
    if (turn === 'w') {
      parts.push(`${moveNum}. ${sanMoves[i]}`);
      turn = 'b';
    } else {
      if (i === 0) {
        parts.push(`${moveNum}... ${sanMoves[i]}`);
      } else {
        parts.push(sanMoves[i]);
      }
      turn = 'w';
      moveNum++;
    }
  }

  return {
    sanMoves,
    moveObjects,
    formattedLine: parts.join(' ')
  };
}

/**
 * Computes net material change for `moverColor` across a PV move sequence.
 */
function computePvMaterialDelta(fen, uciMoves, moverColor) {
  const chess = new Chess(fen);
  let delta = 0;
  for (const uci of uciMoves) {
    const parsed = parseUci(uci);
    if (!parsed) break;
    let move;
    try {
      move = chess.move(parsed);
    } catch {
      break;
    }
    if (!move) break;
    let gain = 0;
    if (move.captured) {
      gain += PIECE_VALUES[move.captured] || 0;
    }
    if (move.promotion) {
      gain += (PIECE_VALUES[move.promotion] || 0) - PIECE_VALUES.p;
    }
    delta += move.color === moverColor ? gain : -gain;
  }
  return delta;
}

/**
 * Analyzes tactical motifs for the best PV line from `fen`.
 */
export function analyzeTactics(fen, primaryLine, secondaryLine = null) {
  const motifs = [];
  const explanations = [];

  if (!primaryLine || !primaryLine.uciMoves || primaryLine.uciMoves.length === 0) {
    return { motifs, explanations, sanMoves: [], formattedLine: '' };
  }

  const beforeChess = new Chess(fen);
  const moverColor = beforeChess.turn();
  const enemyColor = moverColor === 'w' ? 'b' : 'w';
  const beforeBoard = beforeChess.board();

  const { sanMoves, moveObjects, formattedLine } = uciListToSan(fen, primaryLine.uciMoves);
  if (moveObjects.length === 0) {
    return { motifs, explanations, sanMoves, formattedLine };
  }

  const firstMove = moveObjects[0];
  const afterChess = new Chess(fen);
  afterChess.move({
    from: firstMove.from,
    to: firstMove.to,
    promotion: firstMove.promotion
  });
  const afterBoard = afterChess.board();

  const [fromR, fromF] = sqToCoords(firstMove.from);
  const [toR, toF] = sqToCoords(firstMove.to);
  const movedPiece = afterBoard[toR][toF]; // accounts for promotion

  // 1. Forced Checkmate detection
  if (primaryLine.scoreMate !== null && primaryLine.scoreMate > 0) {
    const mateIn = primaryLine.scoreMate;
    const lastBoard = (() => {
      const c = new Chess(fen);
      for (const m of moveObjects) {
        c.move({ from: m.from, to: m.to, promotion: m.promotion });
      }
      return c;
    })();

    let mateLabel = `Mate in ${mateIn}`;
    let mateDetail = `Forces checkmate in ${mateIn} move${mateIn === 1 ? '' : 's'} with ${formattedLine}.`;

    if (lastBoard.isCheckmate()) {
      const b = lastBoard.board();
      // Find enemy king to check for back-rank or smothered mate
      let kr = -1;
      let kf = -1;
      for (let r = 0; r < 8; r++) {
        for (let f = 0; f < 8; f++) {
          const p = b[r][f];
          if (p && p.color === enemyColor && p.type === 'k') {
            kr = r;
            kf = f;
          }
        }
      }
      const lastMove = moveObjects[moveObjects.length - 1];
      if (lastMove.piece === 'n' && kr >= 0) {
        // Smothered check: all 8 adjacent squares either out of bounds or occupied by enemy pieces
        const allBlockedByOwn = KING_DELTAS.every(([dr, df]) => {
          const nr = kr + dr;
          const nf = kf + df;
          if (!inBounds(nr, nf)) return true;
          return b[nr][nf] && b[nr][nf].color === enemyColor;
        });
        if (allBlockedByOwn) {
          mateLabel = `Smothered Mate in ${mateIn}`;
          mateDetail = `Delivers a smothered checkmate in ${mateIn} move${mateIn === 1 ? '' : 's'}—the enemy king is completely boxed in by its own pieces.`;
        }
      } else if (
        (lastMove.piece === 'r' || lastMove.piece === 'q') &&
        ((enemyColor === 'b' && kr === 0 && lastMove.to[1] === '8') ||
         (enemyColor === 'w' && kr === 7 && lastMove.to[1] === '1'))
      ) {
        const frontRow = enemyColor === 'b' ? 1 : 6;
        const trappedByPawns = [-1, 0, 1].filter((df) => {
          const nf = kf + df;
          if (!inBounds(frontRow, nf)) return true;
          const p = b[frontRow][nf];
          return p && p.color === enemyColor && p.type === 'p';
        }).length >= 2;
        if (trappedByPawns) {
          mateLabel = `Back-Rank Mate in ${mateIn}`;
          mateDetail = `Exploits back-rank weakness to force checkmate in ${mateIn} move${mateIn === 1 ? '' : 's'}.`;
        }
      }
    }

    motifs.push(mateLabel);
    explanations.push(mateDetail);
  }

  // 2. Fork detection (piece at destination attacks 2+ valuable or undefended enemy pieces)
  if (movedPiece) {
    const attackedSquares = getAttackedSquares(afterBoard, toR, toF);
    const forkTargets = [];
    for (const [ar, af] of attackedSquares) {
      const target = afterBoard[ar][af];
      if (!target || target.color !== enemyColor) continue;
      const targetSq = coordsToSq(ar, af);
      const isHigherValue = PIECE_VALUES[target.type] > PIECE_VALUES[movedPiece.type];
      const isUndefended = !isSquareAttackedBy(afterBoard, ar, af, enemyColor);
      const isKing = target.type === 'k';
      if (isKing || isHigherValue || (isUndefended && target.type !== 'p')) {
        forkTargets.push({ type: target.type, sq: targetSq });
      }
    }
    if (forkTargets.length >= 2) {
      const hasKing = forkTargets.some((t) => t.type === 'k');
      const hasQueenOrRook = forkTargets.some((t) => t.type === 'q' || t.type === 'r');
      const forkName = hasKing && hasQueenOrRook ? 'Royal Fork' : 'Fork';
      motifs.push(forkName);
      const targetDesc = forkTargets
        .slice(0, 3)
        .map((t) => `${PIECE_NAMES[t.type]} on ${t.sq}`)
        .join(' and ');
      explanations.push(
        `${capitalize(PIECE_NAMES[movedPiece.type])} on ${firstMove.to} forks the ${targetDesc}.`
      );
    }
  }

  // 3. Pin & Skewer detection (for sliding pieces at destination)
  if (movedPiece && SLIDER_RAYS[movedPiece.type]) {
    let foundPin = false;
    let foundSkewer = false;
    for (const [dr, df] of SLIDER_RAYS[movedPiece.type]) {
      let nr = toR + dr;
      let nf = toF + df;
      let firstHit = null;
      let secondHit = null;

      while (inBounds(nr, nf)) {
        const p = afterBoard[nr][nf];
        if (p) {
          if (!firstHit) {
            firstHit = { piece: p, sq: coordsToSq(nr, nf) };
          } else {
            secondHit = { piece: p, sq: coordsToSq(nr, nf) };
            break;
          }
        }
        nr += dr;
        nf += df;
      }

      if (firstHit && secondHit && firstHit.piece.color === enemyColor && secondHit.piece.color === enemyColor) {
        const v1 = PIECE_VALUES[firstHit.piece.type];
        const v2 = PIECE_VALUES[secondHit.piece.type];

        if (!foundPin && v2 > v1 && v2 >= PIECE_VALUES.r) {
          foundPin = true;
          const isAbsolute = secondHit.piece.type === 'k';
          const pinLabel = isAbsolute ? 'Absolute Pin' : 'Pin';
          motifs.push(pinLabel);
          explanations.push(
            `${capitalize(PIECE_NAMES[movedPiece.type])} on ${firstMove.to} pins the ${PIECE_NAMES[firstHit.piece.type]} on ${firstHit.sq} to the ${PIECE_NAMES[secondHit.piece.type]} on ${secondHit.sq}.`
          );
        } else if (!foundSkewer && v1 >= PIECE_VALUES.r && v1 > v2 && v2 >= PIECE_VALUES.n) {
          foundSkewer = true;
          motifs.push('Skewer');
          explanations.push(
            `${capitalize(PIECE_NAMES[movedPiece.type])} on ${firstMove.to} skewers the ${PIECE_NAMES[firstHit.piece.type]} on ${firstHit.sq} in front of the ${PIECE_NAMES[secondHit.piece.type]} on ${secondHit.sq}.`
          );
        }
      }
    }
  }

  // 4. Discovered Check / Double Check / Discovered Attack
  // Check if any OTHER friendly slider gained an attack on enemy K, Q, or R because `from` cleared
  const newlyDiscovered = [];
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      if (r === toR && f === toF) continue;
      const p = afterBoard[r][f];
      if (!p || p.color !== moverColor || !SLIDER_RAYS[p.type]) continue;
      const beforeP = beforeBoard[r][f];
      if (!beforeP || beforeP.color !== moverColor || beforeP.type !== p.type) continue;

      const beforeAtt = new Set(getAttackedSquares(beforeBoard, r, f).map(([ar, af]) => `${ar},${af}`));
      const afterAtt = getAttackedSquares(afterBoard, r, f);
      for (const [ar, af] of afterAtt) {
        if (beforeAtt.has(`${ar},${af}`)) continue;
        const target = afterBoard[ar][af];
        if (!target || target.color !== enemyColor) continue;
        if (target.type === 'k' || target.type === 'q' || target.type === 'r') {
          newlyDiscovered.push({
            attackerType: p.type,
            attackerSq: coordsToSq(r, f),
            targetType: target.type,
            targetSq: coordsToSq(ar, af)
          });
        }
      }
    }
  }
  if (newlyDiscovered.length > 0) {
    const discKing = newlyDiscovered.find((d) => d.targetType === 'k');
    if (discKing) {
      const directCheck =
        movedPiece &&
        getAttackedSquares(afterBoard, toR, toF).some(([ar, af]) => {
          const p = afterBoard[ar][af];
          return p && p.color === enemyColor && p.type === 'k';
        });
      const label = directCheck ? 'Double Check' : 'Discovered Check';
      motifs.push(label);
      explanations.push(
        `Moving off ${firstMove.from} unleashes a ${label.toLowerCase()} from the ${PIECE_NAMES[discKing.attackerType]} on ${discKing.attackerSq}.`
      );
    } else {
      const d = newlyDiscovered[0];
      motifs.push('Discovered Attack');
      explanations.push(
        `Clears ${firstMove.from} to unleash a discovered attack by the ${PIECE_NAMES[d.attackerType]} on ${d.attackerSq} against the ${PIECE_NAMES[d.targetType]} on ${d.targetSq}.`
      );
    }
  }

  // 5. Promotion / Passed pawn push
  if (firstMove.promotion) {
    motifs.push('Promotion');
    explanations.push(`Promotes the pawn on ${firstMove.to} to a ${PIECE_NAMES[firstMove.promotion]}.`);
  } else if (
    firstMove.piece === 'p' &&
    ((moverColor === 'w' && firstMove.to[1] === '7') || (moverColor === 'b' && firstMove.to[1] === '2'))
  ) {
    motifs.push('Promotion Threat');
    explanations.push(`Advances a dangerous pawn to the ${moverColor === 'w' ? '7th' : '2nd'} rank.`);
  }

  // 6. Tactical Sacrifice & Net Material Gain across PV
  const pvMatDelta = computePvMaterialDelta(fen, primaryLine.uciMoves, moverColor);
  const move1Gain = firstMove.captured ? PIECE_VALUES[firstMove.captured] : 0;
  const move1Recaptured =
    moveObjects.length >= 2 &&
    moveObjects[1].captured &&
    moveObjects[1].to === firstMove.to &&
    (PIECE_VALUES[moveObjects[1].captured] > move1Gain + 50);

  const isWinningEval =
    (primaryLine.scoreMate !== null && primaryLine.scoreMate > 0) ||
    (primaryLine.scoreCp !== null && primaryLine.scoreCp >= 150);

  if (move1Recaptured && isWinningEval) {
    motifs.push('Tactical Sacrifice');
    explanations.push(
      `${firstMove.san} sacrifices material on ${firstMove.to} for a decisive tactical continuation.`
    );
  } else if (pvMatDelta >= 100 && (!primaryLine.scoreMate || primaryLine.scoreMate <= 0)) {
    const label = pvMatDelta >= 800 ? 'Wins Queen' : pvMatDelta >= 450 ? 'Wins Exchange / Rook' : pvMatDelta >= 280 ? 'Wins Piece' : 'Wins Material';
    motifs.push(label);
    explanations.push(`This line nets approximately +${(pvMatDelta / 100).toFixed(1)} pawns in material.`);
  } else if (firstMove.captured && !isSquareAttackedBy(beforeBoard, toR, toF, enemyColor)) {
    motifs.push('Captures Undefended Piece');
    explanations.push(`Captures an undefended ${PIECE_NAMES[firstMove.captured]} on ${firstMove.to}.`);
  }

  // 7. Only Winning Move (big gap between PV1 and PV2)
  if (secondaryLine && secondaryLine.uciMoves?.length > 0) {
    const pv1Mate = primaryLine.scoreMate !== null && primaryLine.scoreMate > 0;
    const pv2Mate = secondaryLine.scoreMate !== null && secondaryLine.scoreMate > 0;
    const cpGap =
      primaryLine.scoreCp !== null && secondaryLine.scoreCp !== null
        ? primaryLine.scoreCp - secondaryLine.scoreCp
        : 0;

    if ((pv1Mate && !pv2Mate) || cpGap >= 200) {
      motifs.push('Only Winning Move');
      explanations.push(
        `${firstMove.san} is critically stronger than alternatives (${secondaryLine.sanMoves?.[0] || secondaryLine.uciMoves[0]} drops the advantage).`
      );
    }
  }

  // 8. Positional / Strategic fallback when no sharp tactical motif triggered
  if (motifs.length === 0) {
    if (firstMove.san === 'O-O' || firstMove.san === 'O-O-O') {
      motifs.push('King Safety');
      explanations.push('Castles to tuck the king into safety and connect the rooks.');
    } else if (afterChess.inCheck()) {
      motifs.push('Check');
      explanations.push(`Delivers check with ${firstMove.san} to seize the initiative.`);
    } else if (
      ['n', 'b'].includes(firstMove.piece) &&
      ((moverColor === 'w' && firstMove.from[1] === '1') || (moverColor === 'b' && firstMove.from[1] === '8'))
    ) {
      motifs.push('Development');
      explanations.push(`Develops the ${PIECE_NAMES[firstMove.piece]} to an active square (${firstMove.to}).`);
    } else if (['d4', 'd5', 'e4', 'e5', 'c4', 'c5'].includes(firstMove.to)) {
      motifs.push('Central Control');
      explanations.push(`Fights for central space and piece activity around ${firstMove.to}.`);
    } else {
      motifs.push('Best Positional Move');
      explanations.push(`${firstMove.san} improves piece coordination and maintains the strongest evaluation.`);
    }
  }

  return {
    motifs: [...new Set(motifs)],
    explanations,
    sanMoves,
    formattedLine
  };
}

/**
 * Convert centipawns (from mover's perspective) to win probability [0..100].
 */
function cpToWinPct(cp, mate) {
  if (mate !== null && mate !== undefined) {
    return mate > 0 ? 100 : 0;
  }
  const clamped = Math.max(-2000, Math.min(2000, cp ?? 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Classifies a played move compared to the pre-move Stockfish evaluation.
 */
export function classifyMove({ prevBestUci, playedUci, prevEvalWhite, newEvalWhite, moverColor }) {
  if (!prevEvalWhite || !newEvalWhite) return null;

  const sign = moverColor === 'w' ? 1 : -1;
  const beforeCp = prevEvalWhite.cp !== null ? prevEvalWhite.cp * sign : null;
  const beforeMate = prevEvalWhite.mate !== null ? prevEvalWhite.mate * sign : null;

  const afterCp = newEvalWhite.cp !== null ? newEvalWhite.cp * sign : null;
  const afterMate = newEvalWhite.mate !== null ? newEvalWhite.mate * sign : null;

  const beforeWin = cpToWinPct(beforeCp, beforeMate);
  const afterWin = cpToWinPct(afterCp, afterMate);
  const winLoss = Math.max(0, beforeWin - afterWin);

  const isTopMove = prevBestUci && playedUci && prevBestUci === playedUci;

  let label = 'Good';
  let badge = 'good';
  let summary = 'Solid move that keeps the position balanced.';

  if (isTopMove) {
    label = 'Best';
    badge = 'best';
    summary = 'Engine top choice!';
  } else if (winLoss <= 2) {
    label = 'Excellent';
    badge = 'excellent';
    summary = 'Almost identical to the engine’s top choice.';
  } else if (winLoss <= 5) {
    label = 'Good';
    badge = 'good';
    summary = 'Playable move with minimal evaluation drop.';
  } else if (winLoss <= 10) {
    label = 'Inaccuracy';
    badge = 'inaccuracy';
    summary = 'Slight slip—there was a sharper continuation available.';
  } else if (winLoss <= 20) {
    label = 'Mistake';
    badge = 'mistake';
    summary = 'Noticeable mistake that gives up a significant edge.';
  } else {
    label = 'Blunder';
    badge = 'blunder';
    summary = 'Major blunder—drops decisive advantage or misses a critical tactic.';
  }

  return {
    label,
    badge,
    winLoss: Math.round(winLoss * 10) / 10,
    summary
  };
}
