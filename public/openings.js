// Lightweight offline chess opening book (matched by SAN move prefix)
const OPENINGS = [
  ['e4 e5 Nf3 Nc6 Bb5 a6', 'Ruy Lopez: Morphy Defense'],
  ['e4 e5 Nf3 Nc6 Bb5 Nf6', 'Ruy Lopez: Berlin Defense'],
  ['e4 e5 Nf3 Nc6 Bb5', 'Ruy Lopez (Spanish Opening)'],
  ['e4 e5 Nf3 Nc6 Bc4 Bc5', 'Italian Game: Giuoco Piano'],
  ['e4 e5 Nf3 Nc6 Bc4 Nf6', 'Italian Game: Two Knights Defense'],
  ['e4 e5 Nf3 Nc6 Bc4', 'Italian Game'],
  ['e4 e5 Nf3 Nc6 d4', 'Scotch Game'],
  ['e4 e5 Nf3 Nf6', "Petrov's Defense"],
  ['e4 e5 f4', "King's Gambit"],
  ['e4 e5 Bc4', "Bishop's Opening"],
  ['e4 e5 Nc3', 'Vienna Game'],
  ['e4 e5', "King's Pawn Game"],
  ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'Sicilian Defense: Najdorf'],
  ['e4 c5 Nf3 Nc6 d4 cxd4 Nxd4', 'Sicilian Defense: Open'],
  ['e4 c5 c3', 'Sicilian Defense: Alapin'],
  ['e4 c5 Nc3', 'Sicilian Defense: Closed'],
  ['e4 c5', 'Sicilian Defense'],
  ['e4 e6 d4 d5 Nc3', 'French Defense: Classical / Winawer'],
  ['e4 e6 d4 d5 e5', 'French Defense: Advance'],
  ['e4 e6 d4 d5', 'French Defense'],
  ['e4 e6', 'French Defense'],
  ['e4 c6 d4 d5 Nc3', 'Caro-Kann Defense: Classical'],
  ['e4 c6 d4 d5 e5', 'Caro-Kann Defense: Advance'],
  ['e4 c6 d4 d5', 'Caro-Kann Defense'],
  ['e4 c6', 'Caro-Kann Defense'],
  ['e4 d5', 'Scandinavian Defense'],
  ['e4 d6 d4 Nf6 Nc3', 'Pirc Defense'],
  ['e4 g6 d4 Bg7', 'Modern Defense'],
  ['e4 Nf6', "Alekhine's Defense"],
  ['e4', "King's Pawn Opening"],
  ['d4 d5 c4 e6 Nc3 Nf6', "Queen's Gambit Declined"],
  ['d4 d5 c4 c6', 'Slav Defense'],
  ['d4 d5 c4 dxc4', "Queen's Gambit Accepted"],
  ['d4 d5 c4', "Queen's Gambit"],
  ['d4 d5 Bf4', 'London System'],
  ['d4 d5', "Queen's Pawn Game"],
  ['d4 Nf6 c4 g6 Nc3 Bg7', "King's Indian Defense"],
  ['d4 Nf6 c4 g6 Nc3 d5', 'Grünfeld Defense'],
  ['d4 Nf6 c4 e6 Nc3 Bb4', 'Nimzo-Indian Defense'],
  ['d4 Nf6 c4 e6 Nf3 b6', "Queen's Indian Defense"],
  ['d4 Nf6 c4 c5', 'Benoni Defense'],
  ['d4 Nf6 Bf4', 'London System'],
  ['d4 Nf6', 'Indian Defense'],
  ['d4 f5', 'Dutch Defense'],
  ['d4', "Queen's Pawn Opening"],
  ['c4 e5', 'English Opening: Reversed Sicilian'],
  ['c4 c5', 'English Opening: Symmetrical'],
  ['c4', 'English Opening'],
  ['Nf3 d5', 'Réti Opening'],
  ['Nf3', 'Zukertort Opening'],
  ['b3', "Nimzo-Larsen Attack"],
  ['f4', "Bird's Opening"],
  ['g3', "King's Fianchetto Opening"]
];

export function detectOpening(sanHistory) {
  if (!sanHistory || sanHistory.length === 0) return 'Starting Position';
  const line = sanHistory.join(' ');
  for (const [prefix, name] of OPENINGS) {
    if (line === prefix || line.startsWith(prefix + ' ')) {
      return name;
    }
  }
  return '';
}
