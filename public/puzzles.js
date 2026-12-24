// 12 curated offline tactical & checkmate drills
export const PUZZLES = [
  {
    id: 'mate-in-1-queen',
    title: 'Back-Rank Mate in 1',
    theme: 'Mate in 1',
    difficulty: 'Beginner',
    fen: '6k1/5ppp/8/8/8/8/5PPP/4Q1K1 w - - 0 1',
    solutionUci: 'e1e8',
    goal: 'Deliver an immediate checkmate in 1 move.',
    hint: 'Black’s king is boxed in by the f7, g7, and h7 pawns on the back rank.'
  },
  {
    id: 'back-rank-mate-2',
    title: 'Back-Rank Battery',
    theme: 'Back-Rank Mate',
    difficulty: 'Beginner',
    fen: '3r2k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1',
    solutionUci: 'e2e8',
    goal: 'Force checkmate on the back rank in 2 moves.',
    hint: 'Double rooks on the e-file—sacrifice the front rook on e8.'
  },
  {
    id: 'smothered-mate',
    title: 'Smothered Mate',
    theme: 'Smothered Mate',
    difficulty: 'Intermediate',
    fen: '5r1k/6pp/7N/8/8/1Q6/6PP/7K w - - 0 1',
    solutionUci: 'b3g8',
    goal: 'Deliver a classic smothered checkmate in 2 moves.',
    hint: 'Sacrifice the queen on g8 (protected by the knight on h6), forcing the rook to block the king.'
  },
  {
    id: 'anastasia-mate',
    title: "Anastasia's Mate",
    theme: 'Checkmate Pattern',
    difficulty: 'Intermediate',
    fen: '5r1k/4Nppp/8/8/4R3/8/7Q/6K1 w - - 0 1',
    solutionUci: 'h2h7',
    goal: 'Use the knight and rook coordination to checkmate in 2 moves.',
    hint: 'Sacrifice the queen on h7 to lure the king onto the h-file for the rook.'
  },
  {
    id: 'royal-knight-fork',
    title: 'Royal Knight Fork',
    theme: 'Knight Fork',
    difficulty: 'Beginner',
    fen: 'q3k3/5ppp/8/3N4/8/8/5PPP/4K3 w - - 0 1',
    solutionUci: 'd5c7',
    goal: 'Attack the king and queen simultaneously with one move.',
    hint: 'Jump the knight to c7 with check.'
  },
  {
    id: 'absolute-pin',
    title: 'Winning Absolute Pin',
    theme: 'Pin',
    difficulty: 'Beginner',
    fen: '6k1/5qpp/8/8/8/8/P1B2PPP/2N3K1 w - - 0 1',
    solutionUci: 'c2b3',
    goal: 'Pin Black’s queen to the king so it cannot escape.',
    hint: 'Move your bishop to b3—supported by the a2 pawn.'
  },
  {
    id: 'skewer-tactic',
    title: 'Back-Rank Skewer',
    theme: 'Skewer',
    difficulty: 'Beginner',
    fen: '4k2q/8/8/8/8/8/8/R5K1 w - - 0 1',
    solutionUci: 'a1a8',
    goal: 'Force the Black king aside to win the queen behind it.',
    hint: 'Check the king along the 8th rank.'
  },
  {
    id: 'discovered-check',
    title: 'Discovered Check & Fork',
    theme: 'Discovered Check',
    difficulty: 'Intermediate',
    fen: '4k3/q7/8/4N3/8/8/4R3/4K3 w - - 0 1',
    solutionUci: 'e5c6',
    goal: 'Unleash a discovered check while attacking Black’s queen.',
    hint: 'Move the knight off the e-file to a square that both attacks a7 and guards e7.'
  },
  {
    id: 'greek-gift',
    title: 'Greek Gift Sacrifice',
    theme: 'Sacrifice',
    difficulty: 'Intermediate',
    fen: 'rnbq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 5 7',
    solutionUci: 'd3h7',
    goal: 'Shatter Black’s castled king with a classic bishop sacrifice.',
    hint: 'Take on h7 with the bishop, planning Ng5+ next.'
  },
  {
    id: 'opera-mate',
    title: "Morphy's Opera Mate",
    theme: 'Queen Sacrifice',
    difficulty: 'Intermediate',
    fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16',
    solutionUci: 'b3b8',
    goal: 'Sacrifice the queen to finish the game in 2 moves.',
    hint: 'Play Qb8+ to deflect the d7 knight, clearing the d-file for Rd8#.'
  },
  {
    id: 'pawn-promotion',
    title: 'Capture & Promote',
    theme: 'Promotion',
    difficulty: 'Beginner',
    fen: '3r4/2P3k1/8/8/8/8/8/4K3 w - - 0 1',
    solutionUci: 'c7d8q',
    goal: 'Win the game with a decisive promotion.',
    hint: 'Capture the rook on d8 and promote to a queen!'
  },
  {
    id: 'deflection-tactic',
    title: 'Overloaded Queen Deflection',
    theme: 'Deflection',
    difficulty: 'Beginner',
    fen: '3r2k1/4qppp/8/8/8/3Q4/5PPP/3R2K1 w - - 0 1',
    solutionUci: 'd3d8',
    goal: 'Exploit the overloaded queen defending the back rank.',
    hint: 'Capture the d8 rook with your queen—if Black recaptures, Rxd8# is checkmate.'
  }
];
