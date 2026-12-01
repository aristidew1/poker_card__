// Complete 52-card Texas Hold'em engine with exact 7-card evaluator,
// curated opening hands + infinite shuffled deals, reactive opponent AI,
// and exact Flop/Turn/River equity calculation for Replay mode.

export const SUITS = ['S', 'H', 'D', 'C'];
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];

export const SUIT_INFO = {
  S: { mark: '♠', name: 'pique', red: false },
  H: { mark: '♥', name: 'cœur', red: true },
  D: { mark: '♦', name: 'carreau', red: true },
  C: { mark: '♣', name: 'trèfle', red: false },
};

const RANK_VAL = Object.fromEntries(RANKS.map((r, i) => [r, i + 2]));
const RANK_DISPLAY = {
  A: 'A', K: 'K', Q: 'Q', J: 'J', T: '10',
  '9': '9', '8': '8', '7': '7', '6': '6', '5': '5', '4': '4', '3': '3', '2': '2',
};
const RANK_NAME_FR = {
  A: 'As', K: 'Roi', Q: 'Dame', J: 'Valet', T: 'Dix',
  '9': 'Neuf', '8': 'Huit', '7': 'Sept', '6': 'Six', '5': 'Cinq', '4': 'Quatre', '3': 'Trois', '2': 'Deux',
};

export function cardLabelFr(code) {
  const rank = code[0];
  const suit = SUIT_INFO[code[1]];
  return `${RANK_NAME_FR[rank] ?? rank} de ${suit.name}`;
}

export function cardRankDisplay(code) {
  return RANK_DISPLAY[code[0]] ?? code[0];
}

export function buildDeck() {
  const deck = [];
  for (const s of SUITS) {
    for (const r of RANKS) deck.push(r + s);
  }
  return deck;
}

export function shuffleDeck(deck) {
  const arr = [...deck];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Fast exact 5-card evaluator returning numeric score + category + French label.
function evalFive(codes) {
  const vals = [0, 0, 0, 0, 0];
  let sameSuit = true;
  const s0 = codes[0][1];
  for (let i = 0; i < 5; i++) {
    vals[i] = RANK_VAL[codes[i][0]];
    if (codes[i][1] !== s0) sameSuit = false;
  }
  vals.sort((a, b) => b - a);

  // Straight check (including A-2-3-4-5 wheel)
  let straightHigh = 0;
  if (vals[0] !== vals[1] && vals[1] !== vals[2] && vals[2] !== vals[3] && vals[3] !== vals[4]) {
    if (vals[0] - vals[4] === 4) {
      straightHigh = vals[0];
    } else if (vals[0] === 14 && vals[1] === 5 && vals[2] === 4 && vals[3] === 3 && vals[4] === 2) {
      straightHigh = 5;
    }
  }

  // Group counts
  const counts = [];
  let i = 0;
  while (i < 5) {
    let j = i + 1;
    while (j < 5 && vals[j] === vals[i]) j++;
    counts.push([j - i, vals[i]]);
    i = j;
  }
  counts.sort((a, b) => b[0] - a[0] || b[1] - a[1]);

  let category = 0;
  let tiebreakers = vals;

  if (sameSuit && straightHigh) {
    category = 8;
    tiebreakers = [straightHigh, 0, 0, 0, 0];
  } else if (counts[0][0] === 4) {
    category = 7;
    tiebreakers = [counts[0][1], counts[1][1], 0, 0, 0];
  } else if (counts[0][0] === 3 && counts[1][0] === 2) {
    category = 6;
    tiebreakers = [counts[0][1], counts[1][1], 0, 0, 0];
  } else if (sameSuit) {
    category = 5;
  } else if (straightHigh) {
    category = 4;
    tiebreakers = [straightHigh, 0, 0, 0, 0];
  } else if (counts[0][0] === 3) {
    category = 3;
    tiebreakers = [counts[0][1], counts[1][1], counts[2][1], 0, 0];
  } else if (counts[0][0] === 2 && counts[1][0] === 2) {
    category = 2;
    tiebreakers = [counts[0][1], counts[1][1], counts[2][1], 0, 0];
  } else if (counts[0][0] === 2) {
    category = 1;
    tiebreakers = [counts[0][1], counts[1][1], counts[2][1], counts[3][1], 0];
  }

  const score =
    category * 759375 +
    tiebreakers[0] * 50625 +
    tiebreakers[1] * 3375 +
    tiebreakers[2] * 225 +
    tiebreakers[3] * 15 +
    tiebreakers[4];

  return { score, category, straightHigh };
}

const CATEGORY_LABELS = [
  'Carte haute',
  'Paire',
  'Double paire',
  'Brelan',
  'Quinte',
  'Couleur',
  'Full',
  'Carré',
  'Quinte flush',
];

export function evaluateHand(cards) {
  const n = cards.length;
  let bestScore = -1;
  let bestCategory = 0;
  let bestStraightHigh = 0;
  let bestFive = cards.slice(0, 5);
  const combo = [null, null, null, null, null];

  for (let a = 0; a < n - 4; a++) {
    combo[0] = cards[a];
    for (let b = a + 1; b < n - 3; b++) {
      combo[1] = cards[b];
      for (let c = b + 1; c < n - 2; c++) {
        combo[2] = cards[c];
        for (let d = c + 1; d < n - 1; d++) {
          combo[3] = cards[d];
          for (let e = d + 1; e < n; e++) {
            combo[4] = cards[e];
            const res = evalFive(combo);
            if (res.score > bestScore) {
              bestScore = res.score;
              bestCategory = res.category;
              bestStraightHigh = res.straightHigh;
              bestFive = [combo[0], combo[1], combo[2], combo[3], combo[4]];
            }
          }
        }
      }
    }
  }

  const label =
    bestCategory === 8 && bestStraightHigh === 14
      ? 'Quinte flush royale'
      : CATEGORY_LABELS[bestCategory];

  return { score: bestScore, category: bestCategory, label, bestCards: bestFive };
}

// Compute exact heads-up equity on Flop (990 combos), Turn (44 cards), River (1)
export function computeHandEquities(playerHole, opponentHole, fullBoard) {
  const used = new Set([...playerHole, ...opponentHole, ...fullBoard.slice(0, 3)]);
  const remainingFlop = buildDeck().filter((c) => !used.has(c));

  // Flop exact (45 choose 2 = 990)
  let flopWins = 0;
  let flopTies = 0;
  const flopBoard = fullBoard.slice(0, 3);
  const p7 = [playerHole[0], playerHole[1], flopBoard[0], flopBoard[1], flopBoard[2], '', ''];
  const o7 = [opponentHole[0], opponentHole[1], flopBoard[0], flopBoard[1], flopBoard[2], '', ''];

  for (let i = 0; i < remainingFlop.length - 1; i++) {
    p7[5] = o7[5] = remainingFlop[i];
    for (let j = i + 1; j < remainingFlop.length; j++) {
      p7[6] = o7[6] = remainingFlop[j];
      const ps = evaluateHand(p7).score;
      const os = evaluateHand(o7).score;
      if (ps > os) flopWins++;
      else if (ps === os) flopTies++;
    }
  }
  const flopTotal = (remainingFlop.length * (remainingFlop.length - 1)) / 2;

  // Turn exact (44 cards)
  const turnCard = fullBoard[3];
  const remainingTurn = remainingFlop.filter((c) => c !== turnCard);
  let turnWins = 0;
  let turnTies = 0;
  p7[5] = o7[5] = turnCard;
  for (let i = 0; i < remainingTurn.length; i++) {
    p7[6] = o7[6] = remainingTurn[i];
    const ps = evaluateHand(p7).score;
    const os = evaluateHand(o7).score;
    if (ps > os) turnWins++;
    else if (ps === os) turnTies++;
  }
  const turnTotal = remainingTurn.length;

  // River exact (1)
  const riverEvalP = evaluateHand([...playerHole, ...fullBoard]);
  const riverEvalO = evaluateHand([...opponentHole, ...fullBoard]);
  const riverWins = riverEvalP.score > riverEvalO.score ? 1 : 0;
  const riverTies = riverEvalP.score === riverEvalO.score ? 1 : 0;

  return [
    {
      wins: flopWins,
      ties: flopTies,
      total: flopTotal,
      playerEval: evaluateHand([...playerHole, ...fullBoard.slice(0, 3)]),
      opponentEval: evaluateHand([...opponentHole, ...fullBoard.slice(0, 3)]),
    },
    {
      wins: turnWins,
      ties: turnTies,
      total: turnTotal,
      playerEval: evaluateHand([...playerHole, ...fullBoard.slice(0, 4)]),
      opponentEval: evaluateHand([...opponentHole, ...fullBoard.slice(0, 4)]),
    },
    {
      wins: riverWins,
      ties: riverTies,
      total: 1,
      playerEval: riverEvalP,
      opponentEval: riverEvalO,
    },
  ];
}

// Curated opening hands so the first plays feel cinematic, tactical, and rewarding.
const CURATED_HANDS = [
  {
    title: 'Tirage couleur max',
    player: ['AS', 'KS'],
    opponent: ['QH', 'QD'],
    marco: ['TD', '9C'],
    board: ['QS', '8S', '4D', 'JS', '5C'],
    initialPot: 48,
    flopBet: 24,
    notes: [
      'Vous détenez un tirage couleur max à l’As face au brelan de Dames de Camille. Chaque pique vous propulse en tête.',
      'Le Valet de pique complète votre couleur à l’As ! Seule une doublette du tableau peut encore sauver Camille.',
      'Le Cinq de trèfle ne double pas le tableau : votre couleur max triomphe du brelan de Dames.',
    ],
  },
  {
    title: 'Quinte cachée',
    player: ['9H', '8H'],
    opponent: ['AC', 'KS'],
    marco: ['JC', '4S'],
    board: ['TH', '7C', '2D', '6S', 'AD'],
    initialPot: 40,
    flopBet: 20,
    notes: [
      'Tirage quinte bilatéral sur un flop sec : Camille mise avec As-Roi en bluff de continuation.',
      'Le Six de pique complète votre quinte au Dix ! L’occasion idéale de faire grossir le pot.',
      'L’As de carreau donne la top paire à Camille qui paie votre valeur face à votre quinte cachée.',
    ],
  },
  {
    title: 'Piège au brelan',
    player: ['JH', 'JC'],
    opponent: ['AD', 'KD'],
    marco: ['7S', '7H'],
    board: ['JD', '8D', '3C', '2S', '9D'],
    initialPot: 60,
    flopBet: 30,
    notes: [
      'Votre brelan de Valets domine le flop, mais le tirage couleur à l’As de Camille reste très dangereux.',
      'Le Deux de pique est une brique : vous restez large favori avant la dernière carte.',
      'Le Neuf de carreau offre la couleur max à Camille sur le fil — un classique du Hold’em.',
    ],
  },
];

export class PokerGameEngine {
  constructor() {
    this.handIndex = 0;
    this.playerStack = 600;
    this.camilleStack = 600;
    this.marcoStack = 480;
    this.state = null;
    this.dealNewHand();
  }

  dealNewHand() {
    let spec;
    if (this.handIndex < CURATED_HANDS.length) {
      spec = CURATED_HANDS[this.handIndex];
    } else {
      const deck = shuffleDeck(buildDeck());
      spec = {
        title: `Main #${this.handIndex + 1}`,
        player: [deck[0], deck[1]],
        opponent: [deck[2], deck[3]],
        marco: [deck[4], deck[5]],
        board: [deck[6], deck[7], deck[8], deck[9], deck[10]],
        initialPot: 40 + (this.handIndex % 3) * 10,
        flopBet: 20 + (this.handIndex % 2) * 10,
        notes: null,
      };
    }

    this.handIndex++;
    if (this.playerStack < 120) this.playerStack = 600;
    if (this.camilleStack < 120) this.camilleStack = 600;

    const equities = computeHandEquities(spec.player, spec.opponent, spec.board);
    const dynamicNotes = spec.notes ?? this._buildNotes(equities);

    // Deduct initial pot share cleanly
    const ante = Math.floor(spec.initialPot / 2);
    this.playerStack -= ante;
    this.camilleStack -= ante + spec.flopBet;

    this.state = {
      handNumber: this.handIndex,
      title: spec.title,
      player: spec.player,
      opponent: spec.opponent,
      marco: spec.marco,
      board: spec.board,
      street: 0, // 0 = Flop (3 cards), 1 = Turn (4), 2 = River (5)
      phase: 'decision', // 'decision' | 'showdown' | 'fold' | 'opponent-fold' | 'replay'
      pot: spec.initialPot + spec.flopBet,
      toCall: spec.flopBet,
      raiseAmount: spec.flopBet * 2,
      marcoStatus: 'Couché',
      camilleStatus: `Mise ${spec.flopBet}`,
      playerStatus: 'À vous',
      winner: null, // 'player' | 'opponent' | 'tie'
      folded: false,
      equities,
      notes: dynamicNotes,
      replayStreet: 0,
      potHistory: [spec.initialPot + spec.flopBet, spec.initialPot + spec.flopBet * 2, spec.initialPot + spec.flopBet * 2],
    };

    return this.state;
  }

  _buildNotes(eq) {
    const fPct = Math.round((eq[0].wins / eq[0].total) * 100);
    const tPct = Math.round((eq[1].wins / eq[1].total) * 100);
    const winnerText =
      eq[2].wins === 1
        ? `Votre ${eq[2].playerEval.label.toLowerCase()} l’emporte face à ${eq[2].opponentEval.label.toLowerCase()} de Camille.`
        : eq[2].ties === 1
          ? `Égalité parfaite à l’abattage : le pot est partagé.`
          : `Camille l’emporte avec ${eq[2].opponentEval.label.toLowerCase()} face à votre ${eq[2].playerEval.label.toLowerCase()}.`;

    return [
      `Au flop : ${eq[0].playerEval.label} contre ${eq[0].opponentEval.label} (${fPct} % de chances de gagner).`,
      `À la turn : ${eq[1].playerEval.label} contre ${eq[1].opponentEval.label} (${tPct} % d’équité avant la river).`,
      winnerText,
    ];
  }

  getVisibleBoard() {
    const s = this.state.phase === 'replay' ? this.state.replayStreet : this.state.street;
    return this.state.board.slice(0, s + 3);
  }

  getWinningCardSet() {
    const st = this.state;
    if (st.phase !== 'showdown' && !(st.phase === 'replay' && st.replayStreet === 2)) {
      return new Set();
    }
    const finalEq = st.equities[2];
    if (finalEq.wins === 1) return new Set(finalEq.playerEval.bestCards);
    if (finalEq.ties === 1) return new Set([...finalEq.playerEval.bestCards, ...finalEq.opponentEval.bestCards]);
    return new Set(finalEq.opponentEval.bestCards);
  }

  // Player actions: 'call' (or check if toCall===0), 'raise', 'fold'
  act(action) {
    const st = this.state;
    if (st.phase !== 'decision') return { event: 'none', state: st };

    if (action === 'fold') {
      st.phase = 'fold';
      st.folded = true;
      st.winner = 'opponent';
      this.camilleStack += st.pot;
      st.playerStatus = 'Couché';
      st.camilleStatus = `Remporte ${st.pot}`;
      return { event: 'fold', chipsFrom: null, winner: 'opponent', state: st };
    }

    let playerChipMove = 0;
    let opponentChipMove = 0;

    if (action === 'call') {
      playerChipMove = Math.min(st.toCall, this.playerStack);
      this.playerStack -= playerChipMove;
      st.pot += playerChipMove;
      st.playerStatus = playerChipMove > 0 ? `Suit ${playerChipMove}` : 'Parole';
      st.toCall = 0;
    } else if (action === 'raise') {
      const totalRaise = Math.min(st.raiseAmount, this.playerStack);
      const extra = Math.max(0, totalRaise - st.toCall);
      playerChipMove = totalRaise;
      this.playerStack -= totalRaise;
      st.pot += totalRaise;
      st.playerStatus = `Relance ${totalRaise}`;

      // Opponent decision on raise based on real hand strength + equity
      const streetEq = st.equities[st.street];
      const oppEquity = 1 - streetEq.wins / streetEq.total;
      const oppCategory = streetEq.opponentEval.category;
      const shouldFold = oppCategory === 0 && oppEquity < 0.34 && st.street >= 1;

      if (shouldFold) {
        st.phase = 'opponent-fold';
        st.winner = 'player';
        this.playerStack += st.pot;
        st.camilleStatus = 'Se couche';
        st.playerStatus = `Remporte ${st.pot}`;
        return { event: 'opponent-fold', playerChipMove, winner: 'player', state: st };
      }

      opponentChipMove = Math.min(extra, this.camilleStack);
      this.camilleStack -= opponentChipMove;
      st.pot += opponentChipMove;
      st.camilleStatus = opponentChipMove > 0 ? `Suit ${opponentChipMove}` : 'Parole';
      st.toCall = 0;
    }

    st.potHistory[st.street] = st.pot;

    // Advance street or reach showdown
    if (st.street < 2) {
      st.street++;
      const nextEq = st.equities[st.street];
      const oppStrength = nextEq.opponentEval.category;
      const oppLead = 1 - nextEq.wins / nextEq.total;

      // Camille bets on Turn/River if strong or semi-bluffing
      const camilleBets = oppStrength >= 2 || (st.street === 1 && oppLead > 0.45);
      if (camilleBets && this.camilleStack >= 20) {
        const bet = Math.min(st.street === 1 ? 30 : 40, this.camilleStack);
        this.camilleStack -= bet;
        st.pot += bet;
        st.toCall = bet;
        st.raiseAmount = bet * 2;
        st.camilleStatus = `Mise ${bet}`;
        opponentChipMove += bet;
      } else {
        st.toCall = 0;
        st.raiseAmount = 30;
        st.camilleStatus = 'Parole';
      }
      st.potHistory[st.street] = st.pot;
      st.playerStatus = nextEq.playerEval.label;

      return {
        event: 'next-street',
        newStreet: st.street,
        playerChipMove,
        opponentChipMove,
        state: st,
      };
    }

    // River complete -> Showdown!
    st.phase = 'showdown';
    const finalEq = st.equities[2];
    if (finalEq.wins === 1) {
      st.winner = 'player';
      this.playerStack += st.pot;
      st.playerStatus = `${finalEq.playerEval.label} · Gagné`;
      st.camilleStatus = finalEq.opponentEval.label;
    } else if (finalEq.ties === 1) {
      st.winner = 'tie';
      this.playerStack += Math.floor(st.pot / 2);
      this.camilleStack += Math.ceil(st.pot / 2);
      st.playerStatus = `${finalEq.playerEval.label} · Partagé`;
      st.camilleStatus = finalEq.opponentEval.label;
    } else {
      st.winner = 'opponent';
      this.camilleStack += st.pot;
      st.playerStatus = finalEq.playerEval.label;
      st.camilleStatus = `${finalEq.opponentEval.label} · Gagné`;
    }

    return {
      event: 'showdown',
      playerChipMove,
      opponentChipMove,
      winner: st.winner,
      state: st,
    };
  }

  enterReplay() {
    this.state.phase = 'replay';
    this.state.replayStreet = 0;
    return this.state;
  }

  setReplayStreet(index) {
    if (this.state.phase !== 'replay') return this.state;
    this.state.replayStreet = Math.max(0, Math.min(2, index));
    return this.state;
  }
}
