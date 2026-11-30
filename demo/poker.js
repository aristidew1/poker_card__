import { hand } from './hand-data.js';

const byId = (id) => document.getElementById(id);
const cardTemplate = byId('card-template');
const table = byId('table-scene');
const experience = byId('experience');
const cameraFrame = byId('casino-frame');
const gameUI = byId('game-ui');
const dealerMouth = byId('dealer-mouth');
const dealerHand = byId('dealer-hand');
const dealerCard = byId('dealer-card');
const speech = byId('salon-details');
const speechLines = [...speech.querySelectorAll('.speech-line')];
const speechNext = byId('speech-next');
const speechApp = byId('speech-app');
const speechStops = [.43, .64, .83];
const potValue = byId('pot-value');
const primaryAction = byId('primary-action');
const secondaryAction = byId('secondary-action');
const resetAction = byId('reset-hand');
const streetButtons = [...document.querySelectorAll('.street-step')];
const streetNames = ['Flop', 'Turn', 'River'];
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const soundToggle = byId('sound-toggle');
const fullscreenToggle = byId('fullscreen-toggle');
const salon = byId('salon');
const about = byId('application');
const AudioContext = window.AudioContext || window.webkitAudioContext;

let audio;
let noiseBuffer;
let soundEnabled = false;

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
let cameraUpdate = 0;
let dealerFlight;
let speechIndex;

const clamp = (value) => Math.min(1, Math.max(0, value));
const ease = (value) => value * value * (3 - 2 * value);

function scrollContainer() {
  return document.fullscreenElement === salon ? salon : window;
}

function sceneOverflow() {
  const viewportHeight = document.fullscreenElement === salon ? salon.clientHeight : window.innerHeight;
  return Math.max(0, table.clientHeight - viewportHeight);
}

function showSpeech(index) {
  if (speechIndex === index) return;
  const continueFocused = document.activeElement === speechNext;
  speechIndex = index;
  speech.hidden = index === -1;
  for (const [position, line] of speechLines.entries()) {
    line.hidden = index !== null && position !== index;
  }
  const last = index === speechLines.length - 1;
  speechNext.hidden = index === null || last;
  speechApp.hidden = index !== null && !last;
  if (last && continueFocused) speechApp.focus({ preventScroll: true });

  if (index === null || index < 0) return;
  const bubble = speech.firstElementChild;
  bubble.getAnimations().forEach((animation) => animation.cancel());
  bubble.animate([
    { opacity: .25, transform: 'translateY(8px)' },
    { opacity: 1, transform: 'translateY(0)' },
  ], { duration: 330, easing: 'ease-out' });
  dealerMouth.getAnimations().forEach((animation) => animation.cancel());
  dealerMouth.animate([
    { opacity: 0, transform: 'scaleY(1)' },
    { opacity: 1, transform: 'scaleY(1.17)', offset: .36 },
    { opacity: 0, transform: 'scaleY(1)' },
  ], { duration: 290, iterations: 3, easing: 'ease-in-out' });
}

function goToSpeech(index, behavior = 'smooth') {
  const distance = experience.offsetHeight - table.offsetHeight;
  scrollContainer().scrollBy({
    top: experience.getBoundingClientRect().top + sceneOverflow() + distance * (speechStops[index] + .02),
    behavior,
  });
}

function updateCamera() {
  cameraUpdate = 0;
  const sceneWidth = table.clientWidth;
  const sceneHeight = table.clientHeight;
  const worldWidth = Math.max(sceneWidth, sceneHeight * 1672 / 941);
  const worldHeight = worldWidth * 941 / 1672;
  const portrait = sceneWidth < sceneHeight;
  const closeZoom = Math.max(1, sceneHeight / worldHeight / (portrait ? .62 : .48));
  const distance = Math.max(1, experience.offsetHeight - sceneHeight);
  const overflow = sceneOverflow();
  const scrolled = -experience.getBoundingClientRect().top - overflow;
  const progress = reducedMotion.matches ? 0 : clamp(scrolled / distance);
  const pullback = ease(clamp(progress / .42));
  const fade = ease(clamp((progress - .012) / .19));

  table.style.setProperty('--camera-width', `${worldWidth}px`);
  experience.style.setProperty('--pin-top', `${-overflow}px`);
  table.style.setProperty('--camera-zoom', String(closeZoom + (1 - closeZoom) * pullback));
  table.style.setProperty('--game-opacity', String(1 - fade));
  table.style.setProperty('--game-scale', String(1 - .16 * fade));
  gameUI.inert = fade > .8;
  showSpeech(reducedMotion.matches ? null : speechStops.filter((stop) => progress >= stop).length - 1);
}

function scheduleCamera() {
  if (!cameraUpdate) cameraUpdate = requestAnimationFrame(updateCamera);
}

function setMotion() {
  experience.classList.toggle('is-cinematic', !reducedMotion.matches);
  scheduleCamera();
}

window.addEventListener('scroll', scheduleCamera, { passive: true });
window.addEventListener('resize', scheduleCamera, { passive: true });
salon.addEventListener('scroll', scheduleCamera, { passive: true });
reducedMotion.addEventListener('change', setMotion);
new ResizeObserver(scheduleCamera).observe(table);
setMotion();
if (location.hash === '#salon-details' && !reducedMotion.matches) {
  requestAnimationFrame(() => goToSpeech(0, 'instant'));
}

byId('salon-link').addEventListener('click', (event) => {
  if (reducedMotion.matches || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  goToSpeech(0);
});

speechNext.addEventListener('click', () => goToSpeech(speechIndex + 1));

function dealFromDealer(boardIndex) {
  if (reducedMotion.matches) return;

  dealerHand.getAnimations().forEach((animation) => animation.cancel());
  dealerHand.animate([
    { opacity: 0, transform: 'translateY(0)' },
    { opacity: 1, transform: 'translate(1%, 2.4%) rotate(-1deg)', offset: .3 },
    { opacity: 0, transform: 'translateY(0)' },
  ], { duration: 510, easing: 'ease-in-out' });

  dealerFlight?.cancel();
  dealerCard.hidden = false;
  const from = dealerCard.getBoundingClientRect();
  const target = byId('board-cards').children[boardIndex].getBoundingClientRect();
  const zoom = cameraFrame.getBoundingClientRect().width / cameraFrame.offsetWidth;
  const x = (target.left + target.width / 2 - from.left - from.width / 2) / zoom;
  const y = (target.top + target.height / 2 - from.top - from.height / 2) / zoom;
  const flight = dealerCard.animate([
    { opacity: 0, transform: 'rotate(-20deg) scale(.8)' },
    { opacity: 1, offset: .17 },
    { opacity: 0, transform: `translate(${x}px, ${y}px) rotate(12deg) scale(.85)` },
  ], { duration: 420, easing: 'cubic-bezier(.15, .55, .4, 1)', fill: 'both' });
  dealerFlight = flight;
  flight.finished.then(() => {
    if (dealerFlight === flight) dealerCard.hidden = true;
  }, () => {});
}

byId('about-toggle').addEventListener('click', () => about.showModal());
if (location.hash === '#application') about.showModal();

function playSound(kind) {
  if (!soundEnabled || audio?.state !== 'running') return;

  const start = audio.currentTime;
  const chip = kind === 'chips';
  const taps = chip ? [0, .035, .074] : [0];
  for (const [index, time] of taps.entries()) {
    const source = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    const envelope = audio.createGain();
    const at = start + time;
    source.buffer = noiseBuffer;
    filter.type = 'bandpass';
    filter.frequency.value = chip ? 2050 - index * 190 : 890;
    filter.Q.value = chip ? 3.5 : .85;
    envelope.gain.setValueAtTime(.001, at);
    envelope.gain.exponentialRampToValueAtTime(chip ? .085 : .11, at + .012);
    envelope.gain.exponentialRampToValueAtTime(.001, at + (chip ? .082 : .14));
    source.connect(filter).connect(envelope).connect(audio.destination);
    source.start(at);
  }
}

if (AudioContext) {
  soundToggle.hidden = false;
  soundToggle.addEventListener('click', async () => {
    if (soundEnabled) {
      soundEnabled = false;
      soundToggle.setAttribute('aria-pressed', 'false');
      return;
    }

    try {
      if (!audio) {
        audio = new AudioContext();
        noiseBuffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * .16), audio.sampleRate);
        const samples = noiseBuffer.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      }
      await audio.resume();
      soundEnabled = audio.state === 'running';
      soundToggle.setAttribute('aria-pressed', String(soundEnabled));
      playSound('cards');
    } catch {
      soundToggle.setAttribute('aria-pressed', 'false');
    }
  });
}

if (document.fullscreenEnabled && salon.requestFullscreen) {
  fullscreenToggle.hidden = false;
  fullscreenToggle.addEventListener('click', () => {
    const request = document.fullscreenElement ? document.exitFullscreen() : salon.requestFullscreen();
    request.catch(() => {});
  });
  document.addEventListener('fullscreenchange', () => {
    const label = document.fullscreenElement ? 'Quitter le plein écran' : 'Plein écran';
    fullscreenToggle.setAttribute('aria-label', label);
    fullscreenToggle.title = label;
  });
}

if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
  table.addEventListener('pointermove', (event) => {
    if (reducedMotion.matches) return;
    const rect = table.getBoundingClientRect();
    table.style.setProperty('--light-x', `${(event.clientX - rect.left) / rect.width * 100}%`);
    table.style.setProperty('--light-y', `${(event.clientY - rect.top) / rect.height * 100}%`);
  });
  table.addEventListener('pointerleave', () => {
    table.style.removeProperty('--light-x');
    table.style.removeProperty('--light-y');
  });
}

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
  byId('player-badge').textContent =
    { decision: 'À vous', fold: 'Couché' }[phase] ?? hand.streets[street].playerMadeHand;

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
        primary: `Suivre · ${hand.bet}`,
        secondary: 'Se coucher',
      };
    case 'turn':
      return { primary: 'Voir la river' };
    case 'river':
      return { primary: 'Révéler les cartes' };
    case 'showdown':
    case 'fold':
      return {
        description: `Camille remporte ${phase === 'fold' ? potOnDecision : potAfterCall} jetons.`,
        primary: 'Analyser la main',
        secondary: 'Rejouer',
      };
    case 'replay':
      return {
        label: folded ? 'Si vous aviez suivi' : '',
        description: replayNotes[street],
        primary: ['Voir la turn', 'Voir la river', 'Rejouer la main'][street],
      };
  }
}

function renderPanel() {
  const { label = '', description = '', primary, secondary } = panelContent();
  const labelNode = byId('panel-label');
  const descriptionNode = byId('panel-description');
  labelNode.textContent = label;
  labelNode.hidden = !label;
  descriptionNode.textContent = description;
  descriptionNode.hidden = !description;
  byId('primary-label').textContent = primary;
  primaryAction.title = phase === 'decision' ? `Pot après avoir suivi : ${potAfterCall}` : '';
  primaryAction.disabled = false;
  secondaryAction.disabled = !secondary;
  secondaryAction.hidden = !secondary;
  secondaryAction.textContent = secondary ?? '';
  resetAction.hidden = phase === 'decision' || Boolean(secondary);
  byId('timeline').hidden = phase !== 'replay';
  byId('equity').hidden = phase !== 'replay';
  if (phase === 'replay') renderEquity();
  if (description && !reducedMotion.matches) {
    const body = descriptionNode.parentElement;
    body.getAnimations().forEach((animation) => animation.cancel());
    body.animate(
      [{ opacity: .48, transform: 'translateY(5px)' }, { opacity: 1, transform: 'translateY(0)' }],
      { duration: 300, easing: 'ease-out' },
    );
  }
}

function render() {
  experience.dataset.mode = phase;
  renderTable();
  renderTimeline();
  renderPanel();
}

function restart() {
  phase = 'decision';
  street = 0;
  folded = false;
  playSound('cards');
  render();
  scrollContainer().scrollBy({ top: experience.getBoundingClientRect().top, behavior: 'instant' });
  scheduleCamera();
  primaryAction.focus({ preventScroll: true });
}

primaryAction.addEventListener('click', () => {
  switch (phase) {
    case 'decision':
      playSound('chips');
      sendChipsToPot();
      dealFromDealer(3);
      phase = 'turn';
      street = 1;
      break;
    case 'turn':
      playSound('cards');
      dealFromDealer(4);
      phase = 'river';
      street = 2;
      break;
    case 'river':
      playSound('cards');
      phase = 'showdown';
      break;
    case 'showdown':
    case 'fold':
      playSound('cards');
      phase = 'replay';
      street = 0;
      break;
    case 'replay':
      if (street === 2) {
        restart();
        return;
      }
      playSound('cards');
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
  playSound('cards');
  render();
  primaryAction.focus({ preventScroll: true });
});

resetAction.addEventListener('click', restart);
for (const button of streetButtons) {
  button.addEventListener('click', () => {
    street = Number(button.dataset.street);
    playSound('cards');
    render();
  });
}

render();
