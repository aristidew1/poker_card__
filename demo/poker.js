import { hand } from './hand-data.js';

const byId = (id) => document.getElementById(id);
const cardTemplate = byId('card-template');
const table = byId('table-scene');
const potValue = byId('pot-value');
const primaryAction = byId('primary-action');
const secondaryAction = byId('secondary-action');
const resetAction = byId('reset-hand');
const streetButtons = [...document.querySelectorAll('.street-step')];
const streetNames = ['Flop', 'Turn', 'River'];
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const suits = {
  S: { mark: '♠', name: 'pique', red: false },
  H: { mark: '♥', name: 'cœur', red: true },
  D: { mark: '♦', name: 'carreau', red: true },
  C: { mark: '♣', name: 'trèfle', red: false },
};
const rankNames = { A: 'As', K: 'Roi', Q: 'Dame', J: 'Valet' };
const winningCards = new Set(['QS', 'QH', 'QC', '2D', '2C']);
const percentage = new Intl.NumberFormat('fr-FR', {
  style: 'percent',
  maximumFractionDigits: 1,
});

const potOnDecision = hand.potBeforeBet + hand.bet;
const potAfterCall = potOnDecision + hand.bet;
const replayNotes = [
  'Votre tirage couleur affronte un brelan de dames. Plusieurs cartes peuvent vous faire passer devant, mais Camille peut encore améliorer sa main.',
  'Le valet de pique vous donne la meilleure couleur possible. Camille peut encore gagner avec un full ou un carré.',
  'Le deux de trèfle double le tableau. Les dames de Camille forment un full, dames par les deux, et battent votre couleur.',
];

let phase = 'decision';
let street = 0;
let folded = false;

function makeCard(code) {
  const card = cardTemplate.content.firstElementChild.cloneNode(true);
  if (code === 'back') {
    card.classList.add('card-back');
    card.setAttribute('aria-label', 'Carte masquée');
    card.querySelector('.card-pip').textContent = '✦';
  } else {
    const suit = suits[code.at(-1)];
    const rank = code.slice(0, -1);
    card.dataset.red = String(suit.red);
    card.setAttribute('aria-label', `${rankNames[rank] ?? rank} de ${suit.name}`);
    card.querySelector('.card-pip').textContent = suit.mark;
    for (const corner of card.querySelectorAll('.card-corner')) {
      corner.querySelector('b').textContent = rank;
      corner.querySelector('small').textContent = suit.mark;
    }
  }
  card.classList.add('is-new');
  return card;
}

function renderCards(container, codes, highlight) {
  for (const [index, code] of codes.entries()) {
    let card = container.children[index];
    if (card?.dataset.code !== code) {
      if (code === 'empty') {
        const slot = document.createElement('span');
        slot.className = 'card-slot';
        slot.setAttribute('aria-hidden', 'true');
        slot.textContent = '·';
        card = slot;
      } else {
        card = makeCard(code);
      }
      card.dataset.code = code;
      if (container.children[index]) {
        container.children[index].replaceWith(card);
      } else {
        container.append(card);
      }
    }
    card.dataset.winning = String(highlight && winningCards.has(code));
  }
}

function renderTable() {
  const revealed = phase === 'showdown' || phase === 'replay';
  const showdown = street === 2 && revealed;
  const wonByOpponent = phase === 'fold' || showdown;
  table.dataset.winner = wonByOpponent ? 'opponent' : '';
  table.dataset.folded = String(phase === 'fold');
  renderCards(byId('board-cards'), hand.board.map((card, index) => (
    index < street + 3 ? card : 'empty'
  )), showdown);
  renderCards(byId('opponent-cards'), revealed ? hand.opponent : ['back', 'back'], showdown);
  renderCards(byId('player-cards'), hand.player, false);

  byId('table-street').textContent = phase === 'showdown' ? 'Abattage' : streetNames[street];
  byId('opponent-badge').textContent = revealed
    ? hand.streets[street].opponentMadeHand
    : { decision: `Mise ${hand.bet}`, fold: 'Gagne le pot' }[phase] ?? 'Check';
  byId('player-badge').textContent = revealed
    ? hand.streets[street].playerMadeHand
    : { decision: 'À vous', fold: 'Couché' }[phase] ?? 'Check';

  const pot = phase === 'decision' || phase === 'fold' || (phase === 'replay' && street === 0)
    ? potOnDecision
    : potAfterCall;
  if (potValue.textContent !== String(pot)) {
    potValue.textContent = pot;
    const potBadge = potValue.parentElement;
    if (!reducedMotion.matches) {
      potBadge.getAnimations().forEach((animation) => animation.cancel());
      potBadge.animate(
        [{ transform: 'translateY(-4px) scale(1.09)', offset: 0.36 }],
        { duration: 460, easing: 'ease' },
      );
    }
  }
}

function sendChipsToPot() {
  if (reducedMotion.matches) return;
  const scene = table.getBoundingClientRect();
  const from = byId('player-cards').getBoundingClientRect();
  const to = potValue.parentElement.getBoundingClientRect();
  for (const shift of [-12, 0, 12]) {
    const chip = document.createElement('span');
    chip.className = 'flying-chip';
    chip.setAttribute('aria-hidden', 'true');
    chip.style.left = `${from.left + from.width / 2 - scene.left + shift}px`;
    chip.style.top = `${from.top - scene.top + 10}px`;
    table.append(chip);
    const travelX = to.left + to.width / 2 - from.left - from.width / 2 - shift;
    const travelY = to.top + to.height / 2 - from.top - 10;
    const flight = chip.animate([
      { opacity: 0, transform: 'scale(.65)' },
      { opacity: 1, transform: `translate(${shift * 1.7}px, ${travelY * .48}px) rotate(-35deg)`, offset: .52 },
      { opacity: 0, transform: `translate(${travelX}px, ${travelY}px) rotate(-80deg) scale(.8)` },
    ], { duration: 550, delay: (shift + 12) * 4, easing: 'ease-out', fill: 'both' });
    flight.finished.then(() => chip.remove(), () => chip.remove());
  }
}

function renderTimeline() {
  for (const [index, button] of streetButtons.entries()) {
    button.disabled = phase !== 'replay';
    if (index === street) {
      button.setAttribute('aria-current', 'step');
    } else {
      button.removeAttribute('aria-current');
    }
  }
}

function renderEquity() {
  const { wins, ties, total } = hand.streets[street];
  byId('equity-count').textContent = total === 1 ? 'Résultat' : `${total} issues possibles`;
  byId('player-equity').textContent = percentage.format(wins / total);
  byId('opponent-equity').textContent = percentage.format((total - wins - ties) / total);
  byId('equity-fill').style.width = `${(wins / total) * 100}%`;
}

function panelContent() {
  switch (phase) {
    case 'decision':
      return {
        label: 'Votre décision',
        title: 'Vous suivez ?',
        description: `Vous avez deux piques en main et deux au flop. Camille mise ${hand.bet} jetons.`,
        primary: `Suivre · ${hand.bet}`,
        secondary: 'Se coucher',
      };
    case 'turn':
      return {
        label: 'Quatrième carte',
        title: 'Vous touchez votre couleur.',
        description: 'Le valet de pique complète votre couleur à l’as. Camille checke, vous aussi.',
        primary: 'Voir la river',
      };
    case 'river':
      return {
        label: 'Cinquième carte',
        title: 'Le tableau double.',
        description: 'Le deux de trèfle rejoint le deux de carreau. Vous checkez tous les deux. Il est temps de montrer les cartes.',
        primary: 'Révéler la main de Camille',
      };
    case 'showdown':
      return {
        label: 'Résultat',
        title: 'Camille a un full.',
        description: `Dames par les deux. Votre couleur est battue et Camille remporte les ${potAfterCall} jetons.`,
        primary: 'Analyser la main',
        secondary: 'Rejouer',
      };
    case 'fold':
      return {
        label: 'Résultat',
        title: 'Vous vous couchez.',
        description: `Camille remporte les ${potOnDecision} jetons. Vous pouvez rejouer le tirage pour voir ce qui se serait passé en suivant.`,
        primary: 'Analyser la main',
        secondary: 'Rejouer',
      };
    case 'replay':
      return {
        label: folded ? 'Si vous aviez suivi' : 'Replay de la main',
        title: streetNames[street],
        description: replayNotes[street],
        primary: ['Voir la turn', 'Voir la river', 'Rejouer la main'][street],
      };
  }
}

function renderPanel() {
  const { label, title, description, primary, secondary } = panelContent();
  byId('panel-label').textContent = label;
  byId('panel-title').textContent = title;
  byId('panel-description').textContent = description;
  byId('primary-label').textContent = primary;
  primaryAction.disabled = false;
  secondaryAction.disabled = !secondary;
  secondaryAction.hidden = !secondary;
  secondaryAction.textContent = secondary ?? '';
  resetAction.hidden = phase === 'decision';
  byId('panel-suit').hidden = !resetAction.hidden;
  byId('equity').hidden = phase !== 'replay';
  byId('panel-metric').hidden = phase !== 'decision';
  if (phase === 'replay') renderEquity();
}

function render() {
  byId('experience').dataset.mode = phase;
  renderTable();
  renderTimeline();
  renderPanel();
}

function restart() {
  phase = 'decision';
  street = 0;
  folded = false;
  render();
  primaryAction.focus({ preventScroll: true });
}

primaryAction.addEventListener('click', () => {
  switch (phase) {
    case 'decision':
      sendChipsToPot();
      phase = 'turn';
      street = 1;
      break;
    case 'turn':
      phase = 'river';
      street = 2;
      break;
    case 'river':
      phase = 'showdown';
      break;
    case 'showdown':
    case 'fold':
      phase = 'replay';
      street = 0;
      break;
    case 'replay':
      if (street === 2) {
        restart();
        return;
      }
      street++;
      break;
  }
  render();
});

secondaryAction.addEventListener('click', () => {
  if (phase !== 'decision') {
    restart();
    return;
  }
  phase = 'fold';
  folded = true;
  render();
  primaryAction.focus({ preventScroll: true });
});

resetAction.addEventListener('click', restart);
for (const button of streetButtons) {
  button.addEventListener('click', () => {
    street = Number(button.dataset.street);
    render();
  });
}

render();
