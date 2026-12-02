// Complete 52-card Texas Hold'em engine with exact 7-card evaluator,
// shuffled heads-up play, a street-based opponent,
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

export function shuffleDeck(deck, random = Math.random) {
  const arr = [...deck];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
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

// Detect notable draws (flush draw / open-ended straight draw) for accurate player hand readout
export function describeHandWithDraws(holeCards, visibleBoard) {
  const all = [...holeCards, ...visibleBoard];
  const ev = evaluateHand(all);
  const canDraw = visibleBoard.length < 5;

  if (ev.category >= 3) {
    return { label: ev.label, tone: 'strong' };
  }

  let drawText = null;
  if (canDraw) {
    // Flush draw check (4 cards of same suit, at least 1 in player's hole cards)
    const suitCounts = { S: 0, H: 0, D: 0, C: 0 };
    for (const c of all) suitCounts[c[1]]++;
    for (const s of SUITS) {
      if (suitCounts[s] === 4 && holeCards.some((c) => c[1] === s)) {
        const hasAce = holeCards.some((c) => c === `A${s}`);
        drawText = hasAce ? `Tirage couleur max ${SUIT_INFO[s].mark}` : `Tirage couleur ${SUIT_INFO[s].mark}`;
        break;
      }
    }

    // Open-ended straight draw check (4 consecutive distinct ranks)
    if (!drawText) {
      const uniq = [...new Set(all.map((c) => RANK_VAL[c[0]]))].sort((a, b) => a - b);
      if (uniq.includes(14)) uniq.unshift(1);
      for (let i = 0; i <= uniq.length - 4; i++) {
        if (uniq[i + 3] - uniq[i] === 3 && uniq[i] >= 2 && uniq[i + 3] <= 13) {
          drawText = 'Tirage quinte';
          break;
        }
      }
    }
  }

  if (ev.category === 0) {
    if (drawText) return { label: drawText, tone: 'draw' };
    return { label: ev.label, tone: 'neutral' };
  }

  if (drawText) {
    return { label: `${ev.label} · ${drawText}`, tone: 'made' };
  }
  return { label: ev.label, tone: 'made' };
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

export const SMALL_BLIND = 5;
export const BIG_BLIND = 10;
const STARTING_STACK = 600;
const otherSeat = (seat) => seat === 'player' ? 'opponent' : 'player';

export class PokerGameEngine {
  constructor(random = Math.random) {
    this.random = random;
    this.startMatch();
  }

  startMatch() {
    this.stacks = { player: STARTING_STACK, opponent: STARTING_STACK };
    this.handIndex = 0;
    this.state = null;
    return this.dealNewHand();
  }

  dealNewHand() {
    if (this.state?.phase === 'decision' || !this.stacks.player || !this.stacks.opponent) return this.state;
    const button = this.handIndex % 2 === 0 ? 'player' : 'opponent';
    const bigBlind = otherSeat(button);
    const deck = shuffleDeck(buildDeck(), this.random);
    const holes = { player: [], opponent: [] };
    for (let i = 0; i < 2; i++) {
      holes[bigBlind].push(deck.pop());
      holes[button].push(deck.pop());
    }
    deck.pop();
    const board = [deck.pop(), deck.pop(), deck.pop()];
    deck.pop();
    board.push(deck.pop());
    deck.pop();
    board.push(deck.pop());

    const limit = Math.min(this.stacks.player, this.stacks.opponent);
    this.streetPaid = { player: 0, opponent: 0 };
    this.pending = new Set(['player', 'opponent']);
    this.minimumRaise = BIG_BLIND;
    this.actor = button;
    this.state = {
      handNumber: ++this.handIndex,
      button,
      player: holes.player,
      opponent: holes.opponent,
      board,
      street: -1,
      phase: 'decision',
      previousPhase: null,
      endedEarly: false,
      pot: 0,
      toCall: 0,
      minRaise: 0,
      maxRaise: 0,
      camilleStatus: bigBlind === 'opponent' ? 'Grosse blinde' : 'Petite blinde',
      winner: null,
      matchWinner: null,
      folded: false,
      equities: null,
      showdown: null,
      replayStreet: 0,
      chipHistory: [],
    };
    this.commit(button, Math.min(SMALL_BLIND, limit));
    this.commit(bigBlind, Math.min(BIG_BLIND, limit));
    this.updatePlayerOptions();
    return this.state;
  }

  commit(seat, amount, steps) {
    if (amount === 0) return;
    this.stacks[seat] -= amount;
    this.streetPaid[seat] += amount;
    this.state.pot += amount;
    steps?.push({ type: 'chips', seat, amount });
  }

  optionsFor(seat) {
    const opponent = otherSeat(seat);
    const toCall = Math.max(0, this.streetPaid[opponent] - this.streetPaid[seat]);
    const max = Math.min(this.stacks[seat], toCall + this.stacks[opponent]);
    const minRaise = max > toCall ? Math.min(max, toCall + this.minimumRaise) : 0;
    return { toCall, minRaise, maxRaise: minRaise ? max : 0 };
  }

  updatePlayerOptions() {
    Object.assign(this.state, this.optionsFor('player'), { playerPaid: this.streetPaid.player });
  }

  playOpening() {
    const steps = [];
    if (this.state.phase === 'decision') this.continueHand(steps);
    return steps;
  }

  act(action, amount) {
    const st = this.state;
    if (st.phase !== 'decision' || this.actor !== 'player') return null;
    const options = this.optionsFor('player');
    if (!['fold', 'call', 'raise'].includes(action)) return null;
    if (action === 'raise' && (!options.minRaise || !Number.isInteger(amount) ||
        amount < options.minRaise || amount > options.maxRaise)) return null;

    const steps = [];
    this.applyAction('player', action, amount, steps);
    this.continueHand(steps);
    return steps;
  }

  applyAction(seat, action, amount, steps) {
    const st = this.state;
    const opponent = otherSeat(seat);
    const { toCall } = this.optionsFor(seat);
    if (action === 'fold') {
      st.phase = seat === 'player' ? 'fold' : 'opponent-fold';
      st.endedEarly = true;
      st.folded = seat === 'player';
      const uncalled = this.streetPaid[opponent] - this.streetPaid[seat];
      if (uncalled > 0) {
        this.stacks[opponent] += uncalled;
        this.streetPaid[opponent] -= uncalled;
        st.pot -= uncalled;
        steps.push({ type: 'refund', seat: opponent, amount: uncalled });
      }
      st.camilleStatus = seat === 'opponent' ? 'Se couche' : 'Remporte ' + st.pot;
      this.finishHand(opponent, steps);
      return;
    }

    if (action === 'raise') {
      this.minimumRaise = Math.max(this.minimumRaise, amount - toCall);
      this.pending = new Set([opponent]);
    } else {
      this.pending.delete(seat);
    }
    const paid = action === 'raise' ? amount : toCall;
    this.commit(seat, paid, steps);
    if (seat === 'opponent') {
      st.camilleStatus = action === 'raise'
        ? (toCall ? 'Relance ' : 'Mise ') + this.streetPaid[seat]
        : paid ? 'Suit ' + paid : 'Parole';
      if (paid && !this.stacks[seat]) st.camilleStatus = 'Tapis';
    }
    this.actor = opponent;
  }

  continueHand(steps) {
    const st = this.state;
    while (st.phase === 'decision') {
      const matched = this.streetPaid.player === this.streetPaid.opponent;
      const allIn = !this.stacks.player || !this.stacks.opponent;
      if (!this.pending.size || (matched && allIn)) {
        this.recordChipTotals();
        if (st.street === 2) {
          this.showdown(steps);
          break;
        }
        st.street++;
        steps.push({ type: 'street', street: st.street, allIn });
        this.streetPaid = { player: 0, opponent: 0 };
        this.minimumRaise = BIG_BLIND;
        this.actor = otherSeat(st.button);
        this.pending = new Set(['player', 'opponent']);
        continue;
      }

      if (this.actor === 'player') {
        this.recordChipTotals();
        this.updatePlayerOptions();
        break;
      }
      const { action, amount } = this.chooseOpponentAction();
      this.applyAction('opponent', action, amount, steps);
    }
  }

  chooseOpponentAction() {
    const st = this.state;
    const { toCall, minRaise, maxRaise } = this.optionsFor('opponent');
    const cards = st.opponent;
    const board = st.board.slice(0, st.street + 3);
    const rank = cards.map((card) => RANK_VAL[card[0]]).sort((a, b) => b - a);
    const suited = cards[0][1] === cards[1][1];
    let strength = rank[0] === rank[1] ? 0.58 + rank[0] * 0.022 :
      (rank[0] + rank[1] - 4) / 37 + (suited ? 0.11 : 0) + (rank[0] - rank[1] <= 2 ? 0.05 : 0);
    if (st.street >= 0) {
      const hand = evaluateHand([...cards, ...board]);
      const usesHole = hand.bestCards.some((card) => cards.includes(card));
      const draw = describeHandWithDraws(cards, board).label.includes('Tirage');
      strength = Math.min(1, hand.category * (usesHole ? 0.20 : 0.10) +
        (rank[0] - 2) * 0.014 + (draw ? 0.24 : 0) + 0.09);
    }

    const price = toCall / (st.pot + toCall);
    const roll = this.random();
    if (toCall && strength + roll * 0.14 < 0.12 + price * 0.94) return { action: 'fold' };
    const pressure = toCall ? 0.73 : st.street < 0 ? 0.61 : 0.43;
    if (minRaise && (strength + roll * 0.23 > pressure || (roll > 0.94 && price < 0.21))) {
      const size = st.street < 0 ? Math.max(BIG_BLIND, this.streetPaid.player * 2) :
        Math.round((st.pot + toCall) * (strength > 0.72 ? 0.73 : 0.48));
      return { action: 'raise', amount: Math.max(minRaise, Math.min(maxRaise, toCall + size)) };
    }
    return { action: 'call' };
  }

  showdown(steps) {
    const st = this.state;
    const playerEval = evaluateHand([...st.player, ...st.board]);
    const opponentEval = evaluateHand([...st.opponent, ...st.board]);
    st.showdown = { playerEval, opponentEval };
    st.phase = 'showdown';
    const winner = playerEval.score > opponentEval.score ? 'player' :
      playerEval.score < opponentEval.score ? 'opponent' : 'tie';
    st.camilleStatus = opponentEval.label;
    this.finishHand(winner, steps);
  }

  finishHand(winner, steps) {
    const st = this.state;
    this.recordChipTotals();
    st.winner = winner;
    if (winner === 'tie') {
      const half = Math.floor(st.pot / 2);
      this.stacks[st.button] += half;
      this.stacks[otherSeat(st.button)] += st.pot - half;
    } else {
      this.stacks[winner] += st.pot;
    }
    if (!this.stacks.player || !this.stacks.opponent) {
      st.matchWinner = this.stacks.player ? 'player' : 'opponent';
    }
    steps.push({ type: 'payout', winner, oddChipTo: otherSeat(st.button) });
  }

  getChipTotals(pot = this.state.phase === 'decision' ? this.state.pot : 0) {
    return { ...this.stacks, marco: 0, pot };
  }

  recordChipTotals() {
    this.state.chipHistory[this.state.street + 1] = this.getChipTotals(this.state.pot);
  }

  enterReplay() {
    const st = this.state;
    if (!['showdown', 'fold', 'opponent-fold'].includes(st.phase)) return;
    st.previousPhase = st.phase;
    st.equities ??= computeHandEquities(st.player, st.opponent, st.board);
    st.phase = 'replay';
    st.replayStreet = 0;
  }

  exitReplay() {
    const st = this.state;
    if (st.phase === 'replay') st.phase = st.previousPhase;
  }

  setReplayStreet(index) {
    if (this.state.phase === 'replay') this.state.replayStreet = Math.max(0, Math.min(2, index));
  }

  getReplayChipTotals() {
    const st = this.state;
    return st.chipHistory[st.replayStreet + 1] ?? st.chipHistory.at(-1);
  }
}
