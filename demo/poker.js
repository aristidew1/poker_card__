// Master orchestrator for the Local Poker 3D Speakeasy Experience (Phase 2).
// Connects the calibrated Three.js scene, PBR table, unified Speakeasy characters
// (including YOUR character seen from behind on scroll pullback), articulated Croupière
// hands deploying cards, YOUR POV hands holding your 2 real 3D cards, clay chips,
// 3D QR smartphones, Hold'em engine, physical audio, and 4-Act scroll timeline.

import * as THREE from 'three';
import { createSpeakeasyScene } from './scene3d.js';
import { buildPokerTable } from './table3d.js';
import { buildCharactersAndRoom } from './characters3d.js';
import { buildDealerHands } from './dealer-hands3d.js';
import { buildCardsSystem, setCardMaxAnisotropy } from './cards3d.js';
import { buildPlayerHandsRig } from './player-rig3d.js';
import { buildChipsSystem } from './chips3d.js';
import { buildPhonesSystem } from './phones3d.js';
import { PokerGameEngine } from './game-engine.js';
import { SpeakeasyAudio } from './audio-engine.js';

const byId = (id) => document.getElementById(id);

const canvas = byId('stage-canvas');
const worldHud = byId('world-hud');
const pillCamille = byId('pill-camille');
const pillMarco = byId('pill-marco');
const pillPot = byId('pill-pot');
const camilleStatusEl = byId('camille-status');
const marcoStatusEl = byId('marco-status');
const streetTagEl = byId('street-tag');
const potValueEl = byId('pot-value');

const heroWhisper = byId('hero-whisper');
const playerHandBadge = byId('player-hand-badge');
const playerStackEl = byId('player-stack');
const peekToggle = byId('peek-toggle');
const peekLabel = byId('peek-label');
const outcomeBanner = byId('outcome-banner');
const dockActions = byId('dock-actions');
const dockEndActions = byId('dock-end-actions');
const btnCall = byId('btn-call');
const btnRaise = byId('btn-raise');
const btnFold = byId('btn-fold');
const btnNewHand = byId('btn-new-hand');
const btnReplay = byId('btn-replay');

const replayBar = byId('replay-bar');
const replaySteps = [...document.querySelectorAll('.replay-step')];
const eqYouEl = byId('eq-you');
const eqOppEl = byId('eq-opp');
const eqHandLabelEl = byId('eq-hand-label');
const eqFillEl = byId('eq-fill');
const replayNoteEl = byId('replay-note');

const soundToggle = byId('sound-toggle');
const aboutToggle = byId('about-toggle');
const aboutDialog = byId('application');
const returnPill = byId('return-pill');
const progressBar = byId('chapter-progress-bar');
const navLinks = [...document.querySelectorAll('.chapter-nav a')];
const phoneButtons = [...document.querySelectorAll('[data-phone]')];
const phoneCaption = byId('phone-caption');
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const announcer = byId('live-announcer');

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const pctFormat = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1 });
const STREET_NAMES = ['Flop', 'Turn', 'River'];

const PHONE_CAPTIONS = {
  host: 'Le Host mélange le paquet et pilote Flop, Turn et River — aucune carte adverse ne transite sur le réseau des autres joueurs.',
  camille: 'Camille reçoit uniquement sa propre main chiffrée sur le Wi-Fi local. Son écran reste privé autour de la table.',
  marco: 'Marco rejoint en un scan QR, voit le board en temps réel et contrôle sa main sans aucune connexion Internet.',
};

// --- Initialize 3D Speakeasy World ---
const stage = createSpeakeasyScene(canvas);
setCardMaxAnisotropy(stage.maxAnisotropy);

const table = buildPokerTable();
const room = buildCharactersAndRoom();
const dealerHands = buildDealerHands(table.shoeOrigin);
const cards = buildCardsSystem(table.shoeOrigin);
const playerRig = buildPlayerHandsRig();
const chips = buildChipsSystem();
const phones = buildPhonesSystem();

// Attach camera to scene so camera-parented POV hands rig renders with full scene lighting!
stage.scene.add(stage.camera);
stage.camera.add(playerRig.root);

stage.scene.add(room.group);
stage.scene.add(table.group);
stage.scene.add(dealerHands.group);
stage.scene.add(cards.group);
stage.scene.add(chips.group);
stage.scene.add(phones.group);

const engine = new PokerGameEngine();
const audio = new SpeakeasyAudio();
if (audio.supported) soundToggle.hidden = false;

// 3D anchor points for zero-drift projected HUD badges
const ANCHOR_CAMILLE = new THREE.Vector3(-0.98, 0.22, -0.24);
const ANCHOR_MARCO = new THREE.Vector3(0.98, 0.22, -0.24);
const ANCHOR_POT = new THREE.Vector3(0.0, 0.14, -0.34);

// --- Interactive State ---
let scrollAct = 0;
let activeActIndex = 0;
let pointerX = 0;
let pointerY = 0;
let cardsVisiblePrivacy = true;
let busyAnimating = false;
let selectedGameMode = 'holdem';
let lastHoveredPovCard = -1;

const raycaster = new THREE.Raycaster();
const ndcPointer = new THREE.Vector2();

function computeScrollAct() {
  const vh = Math.max(1, window.innerHeight);
  return Math.max(0, Math.min(3, window.scrollY / vh));
}

function updateNavForAct(actFloat) {
  const idx = Math.max(0, Math.min(3, Math.round(actFloat)));
  progressBar.style.transform = `scaleX(${actFloat / 3})`;
  returnPill.hidden = actFloat < 0.72;

  if (idx !== activeActIndex) {
    activeActIndex = idx;
    navLinks.forEach((a, i) => {
      if (i === idx) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
  }

  if (actFloat < 1.35 && selectedGameMode === 'tarot') {
    setShowcaseMode('holdem');
  }
}

function setShowcaseMode(mode) {
  selectedGameMode = mode;
  cards.setShowcaseMode(mode);
  if (mode === 'holdem') {
    cards.syncHandImmediate(engine.state);
  }
  modeButtons.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.mode === mode);
  });
}

function setActivePhone(kind) {
  phones.setActivePhone(kind);
  phoneCaption.textContent = PHONE_CAPTIONS[kind] ?? '';
  phoneButtons.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.phone === kind);
  });
}

function syncPrivacyUI() {
  playerRig.setPrivacyVisible(cardsVisiblePrivacy);
  peekToggle.setAttribute('aria-pressed', String(cardsVisiblePrivacy));
  peekLabel.textContent = cardsVisiblePrivacy ? 'Cartes visibles' : 'Cartes masquées';
}

function renderUI() {
  const st = engine.state;
  const activeStreet = st.phase === 'replay' ? st.replayStreet : st.street;

  streetTagEl.textContent = st.phase === 'showdown' ? 'Abattage' : STREET_NAMES[activeStreet];
  potValueEl.textContent = String(st.phase === 'replay' ? st.potHistory[activeStreet] : st.pot);
  camilleStatusEl.textContent = st.camilleStatus;
  marcoStatusEl.textContent = st.marcoStatus;
  playerStackEl.textContent = String(engine.playerStack);

  pillCamille.classList.toggle('is-winner', st.winner === 'opponent' && (st.phase === 'showdown' || st.phase === 'fold'));

  const currentEval = st.equities[activeStreet].playerEval;
  playerHandBadge.textContent = st.phase === 'decision'
    ? (st.street === 0 ? `${currentEval.label} · À vous` : currentEval.label)
    : st.playerStatus;
  playerHandBadge.classList.toggle('is-loss', st.winner === 'opponent');

  const isFinished = st.phase === 'showdown' || st.phase === 'fold' || st.phase === 'opponent-fold';
  const isReplay = st.phase === 'replay';

  dockActions.hidden = isFinished || isReplay;
  dockEndActions.hidden = !(isFinished || isReplay);
  replayBar.hidden = !isReplay;

  if (!isFinished && !isReplay) {
    btnCall.textContent = st.toCall > 0 ? `Suivre · ${st.toCall}` : 'Parole';
    btnRaise.textContent = `Relancer · ${st.raiseAmount}`;
    btnRaise.disabled = busyAnimating || engine.playerStack < 10;
    btnCall.disabled = busyAnimating;
    btnFold.disabled = busyAnimating;
    outcomeBanner.hidden = true;
  } else if (isFinished) {
    outcomeBanner.hidden = false;
    outcomeBanner.classList.toggle('is-win', st.winner === 'player');
    if (st.phase === 'opponent-fold') {
      outcomeBanner.textContent = `Camille se couche face à votre pression — vous remportez ${st.pot} jetons !`;
    } else if (st.phase === 'fold') {
      outcomeBanner.textContent = `Vous passez. Camille empoche le pot de ${st.pot} jetons.`;
    } else if (st.winner === 'player') {
      outcomeBanner.textContent = `Victoire ! Votre ${st.equities[2].playerEval.label.toLowerCase()} remporte le pot de ${st.pot} jetons.`;
    } else if (st.winner === 'tie') {
      outcomeBanner.textContent = `Égalité à l’abattage — le pot de ${st.pot} jetons est partagé.`;
    } else {
      outcomeBanner.textContent = `Camille remporte ${st.pot} jetons avec ${st.equities[2].opponentEval.label.toLowerCase()}.`;
    }
    btnReplay.textContent = 'Analyser la main';
    btnReplay.hidden = false;
  } else if (isReplay) {
    outcomeBanner.hidden = true;
    btnReplay.hidden = true;
    const eq = st.equities[st.replayStreet];
    const youPct = eq.wins / eq.total;
    const oppPct = (eq.total - eq.wins - eq.ties) / eq.total;
    eqYouEl.textContent = pctFormat.format(youPct);
    eqOppEl.textContent = pctFormat.format(oppPct);
    eqHandLabelEl.textContent = `${eq.playerEval.label} vs ${eq.opponentEval.label}`;
    eqFillEl.style.width = `${youPct * 100}%`;
    replayNoteEl.textContent = st.notes[st.replayStreet];
    replaySteps.forEach((btn, i) => {
      if (i === st.replayStreet) btn.setAttribute('aria-current', 'step');
      else btn.removeAttribute('aria-current');
    });
  }

  room.setGameMood({ phase: st.phase, winner: st.winner, scrollProgress: scrollAct });
  syncPrivacyUI();
}

function handleAction(kind) {
  if (busyAnimating || engine.state.phase !== 'decision') return;
  heroWhisper.classList.add('is-faded');

  const res = engine.act(kind);
  if (res.event === 'none') return;

  busyAnimating = true;
  renderUI();

  if (res.playerChipMove > 0) {
    playerRig.triggerBetImpulse();
    chips.throwBetChips('player', Math.min(5, Math.max(2, Math.round(res.playerChipMove / 12))), () => {
      audio.playChipsCascade(3, 0.15);
      chips.rebuildPot(engine.state.pot);
    });
  }

  if (res.event === 'next-street') {
    const newCardIdx = res.newStreet + 2; // 3 for Turn, 4 for River
    const slotPos = cards.boardSlots[newCardIdx].restPos;
    setTimeout(() => {
      room.pulseDealerDeal(newCardIdx === 3 ? 0.35 : 0.75);
      dealerHands.playSingleBoardDeal(
        slotPos,
        (releasePos) => {
          cards.dealBoardCard(newCardIdx, engine.state.board[newCardIdx], {
            fromPos: releasePos,
            duration: 0.34,
            onSlide: () => audio.playCardSlide(0.18),
            onFlip: () => {
              audio.playCardFlip(0.22);
              if (res.opponentChipMove > 0) {
                chips.throwBetChips('opponent', 3, () => {
                  audio.playChipsCascade(2, -0.35);
                  chips.rebuildPot(engine.state.pot);
                });
              }
            },
          });
        },
        () => {
          busyAnimating = false;
          renderUI();
          announcer.textContent = `${STREET_NAMES[res.newStreet]} distribuée. ${engine.state.camilleStatus}.`;
        },
      );
    }, res.playerChipMove > 0 ? 320 : 60);
  } else {
    // Showdown or Fold
    setTimeout(() => {
      cards.syncHandImmediate(engine.state);
      playerRig.showImmediate(engine.state.player, {
        folded: engine.state.folded,
        winningSet: engine.getWinningCardSet(),
      });
      audio.playCardFlip(-0.18);
      setTimeout(() => {
        chips.awardPotTo(engine.state.winner);
        audio.playChipsCascade(5, engine.state.winner === 'player' ? 0.25 : -0.4);
        busyAnimating = false;
        renderUI();
        announcer.textContent = outcomeBanner.textContent;
      }, 340);
    }, res.playerChipMove > 0 ? 320 : 80);
  }
}

function runOpeningDeal(isFirstLoad = false) {
  busyAnimating = true;
  setShowcaseMode('holdem');
  chips.resetPot(engine.state.pot);
  cardsVisiblePrivacy = true;
  playerRig.setCards(engine.state.player);

  if (reducedMotion.matches) {
    cards.syncHandImmediate(engine.state);
    playerRig.showImmediate(engine.state.player);
    busyAnimating = false;
    renderUI();
    return;
  }

  playerRig.resetForDeal();
  renderUI();

  const startDelay = isFirstLoad ? 180 : 40;
  setTimeout(() => {
    room.pulseDealerDeal(0);
    cards.dealFullOpening(engine.state, {
      dealerHands,
      audio,
      onPlayerCardArrived(idx) {
        playerRig.catchDealtCard(idx);
        audio.playPeek();
      },
      onComplete() {
        busyAnimating = false;
        renderUI();
      },
    });
  }, startDelay);
}

function startFreshHand() {
  if (busyAnimating) return;
  engine.dealNewHand();
  runOpeningDeal(false);
}

// --- Event Bindings ---
btnCall.addEventListener('click', () => handleAction('call'));
btnRaise.addEventListener('click', () => handleAction('raise'));
btnFold.addEventListener('click', () => handleAction('fold'));
btnNewHand.addEventListener('click', startFreshHand);

btnReplay.addEventListener('click', () => {
  engine.enterReplay();
  cards.syncHandImmediate(engine.state);
  playerRig.showImmediate(engine.state.player, {
    folded: false,
    winningSet: engine.getWinningCardSet(),
  });
  audio.playCardFlip(0);
  renderUI();
});

replaySteps.forEach((btn) => {
  btn.addEventListener('click', () => {
    engine.setReplayStreet(Number(btn.dataset.street));
    cards.syncHandImmediate(engine.state);
    playerRig.showImmediate(engine.state.player, {
      folded: false,
      winningSet: engine.getWinningCardSet(),
    });
    audio.playCardFlip(0);
    renderUI();
  });
});

peekToggle.addEventListener('click', () => {
  cardsVisiblePrivacy = !cardsVisiblePrivacy;
  audio.playPeek();
  syncPrivacyUI();
});

soundToggle.addEventListener('click', async () => {
  const on = await audio.toggle();
  soundToggle.setAttribute('aria-pressed', String(on));
  soundToggle.title = on ? 'Couper le son' : 'Activer le son';
  soundToggle.setAttribute('aria-label', soundToggle.title);
});

aboutToggle.addEventListener('click', () => aboutDialog.showModal());
if (location.hash === '#application') aboutDialog.showModal();

phoneButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    setActivePhone(btn.dataset.phone);
    audio.playChipTap(btn.dataset.phone === 'camille' ? -0.4 : btn.dataset.phone === 'marco' ? 0.4 : 0);
  });
});

modeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    setShowcaseMode(btn.dataset.mode);
    audio.playCardSlide(0);
  });
});

// Pointer parallax + interactive 3D Raycasting for POV held cards & 3D Phones
window.addEventListener('pointermove', (e) => {
  pointerX = (e.clientX / window.innerWidth) * 2 - 1;
  pointerY = (e.clientY / window.innerHeight) * 2 - 1;

  ndcPointer.x = pointerX;
  ndcPointer.y = -pointerY;
  raycaster.setFromCamera(ndcPointer, stage.camera);

  if (scrollAct < 0.25) {
    const hits = raycaster.intersectObjects(playerRig.hitMeshes, false);
    const hoveredIdx = hits.length > 0 ? hits[0].object.userData.povCardIndex : -1;
    if (hoveredIdx !== lastHoveredPovCard) {
      lastHoveredPovCard = hoveredIdx;
      playerRig.setHoveredCard(hoveredIdx);
      canvas.classList.toggle('is-hovering', hoveredIdx !== -1);
      if (hoveredIdx !== -1) audio.playPeek();
    }
  } else if (scrollAct > 0.55 && scrollAct < 1.65) {
    if (lastHoveredPovCard !== -1) {
      lastHoveredPovCard = -1;
      playerRig.setHoveredCard(-1);
    }
    const phoneHits = raycaster.intersectObjects(phones.hitMeshes, false);
    canvas.classList.toggle('is-hovering', phoneHits.length > 0);
  } else {
    canvas.classList.remove('is-hovering');
    if (lastHoveredPovCard !== -1) {
      lastHoveredPovCard = -1;
      playerRig.setHoveredCard(-1);
    }
  }
}, { passive: true });

canvas.addEventListener('pointerdown', (e) => {
  ndcPointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  ndcPointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(ndcPointer, stage.camera);

  if (scrollAct < 0.25) {
    const hits = raycaster.intersectObjects(playerRig.hitMeshes, false);
    if (hits.length > 0) {
      cardsVisiblePrivacy = !cardsVisiblePrivacy;
      audio.playPeek();
      syncPrivacyUI();
    }
  } else if (scrollAct > 0.55 && scrollAct < 1.65) {
    const hits = raycaster.intersectObjects(phones.hitMeshes, false);
    if (hits.length > 0 && hits[0].object.userData.phoneKind) {
      setActivePhone(hits[0].object.userData.phoneKind);
      audio.playChipTap(0);
    }
  }
});

window.addEventListener('scroll', () => {
  scrollAct = computeScrollAct();
  updateNavForAct(scrollAct);
  audio.setScrollAmbience(Math.min(1, scrollAct / 2));
  room.setGameMood({ phase: engine.state.phase, winner: engine.state.winner, scrollProgress: scrollAct });
}, { passive: true });

window.addEventListener('resize', () => {
  stage.resize();
  scrollAct = computeScrollAct();
  updateNavForAct(scrollAct);
}, { passive: true });

// --- Project 3D Table Anchors into Screen-Space HUD Pills ---
function updateWorldHud() {
  const hudFade = Math.max(0, 1 - scrollAct / 0.45);
  worldHud.style.opacity = String(hudFade);
  worldHud.style.visibility = hudFade > 0.02 ? 'visible' : 'hidden';
  if (hudFade <= 0.02) return;

  const pC = stage.projectToScreen(ANCHOR_CAMILLE);
  const pM = stage.projectToScreen(ANCHOR_MARCO);
  const pP = stage.projectToScreen(ANCHOR_POT);

  pillCamille.style.transform = `translate3d(${pC.x}px, ${pC.y}px, 0) translate(-50%, -50%)`;
  pillMarco.style.transform = `translate3d(${pM.x}px, ${pM.y}px, 0) translate(-50%, -50%)`;
  pillPot.style.transform = `translate3d(${pP.x}px, ${pP.y}px, 0) translate(-50%, -50%)`;

  pillMarco.hidden = window.innerWidth < 520;
}

// --- Opening Choreography & Main Render Loop ---
scrollAct = computeScrollAct();
updateNavForAct(scrollAct);
runOpeningDeal(true);

let lastTime = performance.now();
let rafId = 0;

function tick(now) {
  if (document.hidden) {
    rafId = 0;
    return;
  }
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const elapsed = now / 1000;

  stage.update(elapsed, dt, scrollAct, pointerX, pointerY, reducedMotion.matches);
  room.update(elapsed, dt, pointerX, scrollAct);
  dealerHands.update(dt, elapsed);
  cards.update(dt, elapsed, scrollAct);
  playerRig.update(dt, elapsed, pointerX, pointerY, scrollAct, stage.camera.aspect);
  chips.update(dt);
  phones.update(elapsed, dt, scrollAct);
  updateWorldHud();

  stage.renderer.render(stage.scene, stage.camera);
  rafId = requestAnimationFrame(tick);
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !rafId) {
    lastTime = performance.now();
    rafId = requestAnimationFrame(tick);
  }
});

rafId = requestAnimationFrame(tick);
