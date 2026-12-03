import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PokerGameEngine, SUIT_INFO, cardLabelFr, cardRankDisplay, describeHandWithDraws } from './lib/game-engine.js';
import { SpeakeasyAudio } from './lib/audio-engine.js';

const pctFormat = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1 });
const STREET_NAMES = ['Flop', 'Turn', 'River'];
const streetName = (street) => STREET_NAMES[street] ?? 'Préflop';
const SpeakeasyStage = lazy(() => import('./components/SpeakeasyStage.jsx'));

class StageBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError(true);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const PHONE_CAPTIONS = {
  host: 'Le Host mélange le paquet et pilote Flop, Turn et River — aucune carte adverse ne transite sur le réseau des autres joueurs.',
  camille: 'Camille reçoit uniquement sa propre main sur le Wi-Fi local. Son écran reste strictement privé autour de la table.',
  marco: 'Marco rejoint en un scan QR, suit le tableau en temps réel et contrôle sa main sans aucune connexion Internet.',
};

export default function App() {
  const engine = useMemo(() => new PokerGameEngine(), []);
  const audio = useMemo(() => new SpeakeasyAudio(), []);
  const reducedMotion = useMemo(
    () => (typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false),
    [],
  );

  // Refs shared directly with the 60fps R3F render loop (zero React re-render overhead per frame!)
  const sceneApiRef = useRef(null);
  const scrollActRef = useRef(0);
  const pointerRef = useRef({ x: 0, y: 0 });
  const activePhoneRef = useRef('host');
  const selectedModeRef = useRef('holdem');
  const gameMoodRef = useRef({ phase: 'decision', winner: null });
  const peekInputRef = useRef(null);
  const peekTimerRef = useRef(null);
  const riverRef = useRef({ active: false, focus: 0 });
  const animationLock = useRef(true);

  const worldHudRef = useRef(null);
  const pillCamilleRef = useRef(null);
  const pillPotRef = useRef(null);
  const stageRef = useRef(null);
  const scrollTrackRef = useRef(null);
  const decisionRef = useRef(null);
  const progressBarRef = useRef(null);
  const aboutDialogRef = useRef(null);

  const hudDomRefs = useMemo(
    () => ({
      worldHud: worldHudRef,
      pillCamille: pillCamilleRef,
      pillPot: pillPotRef,
    }),
    [],
  );

  // UI state
  const [, forceTick] = useState(0);
  const refreshUI = useCallback(() => forceTick((n) => n + 1), []);

  const [activeActIndex, setActiveActIndex] = useState(0);
  const [showReturnPill, setShowReturnPill] = useState(false);
  const [cardsPeeking, setCardsPeeking] = useState(false);
  const [chipTotals, setChipTotals] = useState(() => engine.getChipTotals());
  const [busyAnimating, setBusyAnimating] = useState(true);
  const [dealingStreet, setDealingStreet] = useState(-1);
  const [presentedStreet, setPresentedStreet] = useState(-1);
  const [raiseInput, setRaiseInput] = useState(null);
  const [selectedPhone, setSelectedPhone] = useState('host');
  const [phonePreviewUrl, setPhonePreviewUrl] = useState('');
  const [selectedMode, setSelectedMode] = useState('holdem');
  const [soundOn, setSoundOn] = useState(false);
  const [isHovering3D, setIsHovering3D] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [sceneReady, setSceneReady] = useState(false);
  const [sceneUnavailable, setSceneUnavailable] = useState(false);

  const st = engine.state;
  gameMoodRef.current = busyAnimating ? { phase: 'decision', winner: null } : { phase: st.phase, winner: st.winner };

  const setPeek = useCallback((active) => {
    sceneApiRef.current?.cards.setPeek(active);
    setCardsPeeking(active);
    audio.playPeek();
  }, [audio]);

  const finishPeek = useCallback((input) => {
    if (peekInputRef.current === null || (input !== undefined && peekInputRef.current !== input)) return;
    peekInputRef.current = null;
    clearTimeout(peekTimerRef.current);
    setPeek(false);
  }, [setPeek]);

  const startPeek = useCallback((input) => {
    if (busyAnimating || scrollActRef.current >= 0.25 || engine.state.phase === 'showdown' ||
      (engine.state.folded && engine.state.phase !== 'replay') || !sceneApiRef.current) return false;
    if (peekInputRef.current === input) return false;
    if (peekInputRef.current !== null) finishPeek();
    peekInputRef.current = input;
    setPeek(true);
    return true;
  }, [busyAnimating, engine, finishPeek, setPeek]);

  const setShowcaseMode = useCallback(
    (mode) => {
      selectedModeRef.current = mode;
      setSelectedMode(mode);
      const api = sceneApiRef.current;
      if (!api) return;
      const isTarot = mode === 'tarot';
      api.cards.setShowcaseMode(mode);
      api.dealerHands.setShowcaseMode(mode);
      api.chips.group.visible = !isTarot;
      api.table.dealerButton.visible = !isTarot;
      api.table.shoeGroup.visible = !isTarot;
      if (!isTarot) {
        api.cards.syncHandImmediate(engine.state);
      }
    },
    [engine],
  );

  const selectPhone = useCallback((kind) => {
    activePhoneRef.current = kind;
    setSelectedPhone(kind);
    const api = sceneApiRef.current;
    if (api) {
      api.phones.setActivePhone(kind);
      setPhonePreviewUrl(api.phones.getPreviewUrl(kind));
    }
  }, []);

  const playSteps = useCallback(async (api, steps) => {
    try {
      for (const step of steps) {
        if (step.type === 'chips') {
          await api.chips.bet(step.seat, step.amount, !reducedMotion, setChipTotals, audio);
        } else if (step.type === 'refund') {
          await api.chips.refund(step.seat, step.amount, !reducedMotion, setChipTotals, audio);
        } else if (step.type === 'street') {
          setDealingStreet(step.street);
          const river = step.street === 2;
          if (!reducedMotion && river) {
            riverRef.current.active = true;
            audio.duckAmbience(true);
          }
          try {
            if (step.allIn) api.cards.showAllIn();
            if (reducedMotion) {
              api.cards.syncHandImmediate(engine.state, step.street, step.allIn ? 'all-in' : 'decision');
              audio.playCardFlip(0.18);
            } else {
              await new Promise((onComplete) => api.cards.dealStreet(step.street, engine.state.board, {
                dealerHands: api.dealerHands,
                audio,
                onComplete,
              }));
              if (river) await new Promise((resolve) => setTimeout(resolve, 270));
            }
          } finally {
            if (river) {
              riverRef.current.active = false;
              audio.duckAmbience(false);
            }
          }
          setPresentedStreet(step.street);
        } else if (step.type === 'payout') {
          api.cards.syncHandImmediate(engine.state);
          if (engine.state.phase === 'showdown') {
            audio.playCardFlip(-0.18);
            if (!reducedMotion) await new Promise((resolve) => setTimeout(resolve, 470));
          }
          await api.chips.award(step.winner, !reducedMotion, setChipTotals, audio, step.oddChipTo);
        }
      }
      setAnnouncement(streetName(engine.state.street) + ' · ' + engine.state.camilleStatus);
    } finally {
      setRaiseInput(null);
      setDealingStreet(null);
      animationLock.current = false;
      setBusyAnimating(false);
      refreshUI();
    }
  }, [engine, audio, reducedMotion, refreshUI]);

  const runOpeningDeal = useCallback(
    (api) => {
      if (!api) return;
      animationLock.current = true;
      setBusyAnimating(true);
      setDealingStreet(-1);
      setPresentedStreet(-1);
      setRaiseInput(null);
      api.cards.setShowcaseMode('holdem');
      api.dealerHands.setShowcaseMode('holdem');
      api.chips.group.visible = true;
      api.table.dealerButton.visible = true;
      const button = engine.state.button;
      api.table.dealerButton.position.set(button === 'player' ? -0.46 : -0.59, 0.012, button === 'player' ? 0.39 : -0.27);
      api.table.shoeGroup.visible = true;
      selectedModeRef.current = 'holdem';
      setSelectedMode('holdem');

      const totals = engine.getChipTotals();
      api.chips.resetHand(totals);
      setChipTotals(totals);
      finishPeek();

      function afterDeal() {
        void playSteps(api, engine.playOpening());
      }
      if (reducedMotion) {
        api.cards.syncHandImmediate(engine.state);
        afterDeal();
      } else {
        api.cards.dealFullOpening(engine.state, { dealerHands: api.dealerHands, audio, onComplete: afterDeal });
      }
      refreshUI();
    },
    [engine, audio, reducedMotion, refreshUI, finishPeek, playSteps],
  );

  const handleSceneReady = useCallback(
    (api) => {
      const phone = activePhoneRef.current;
      api.phones.setActivePhone(phone);
      setPhonePreviewUrl(api.phones.getPreviewUrl(phone));
      setSceneReady(true);
      runOpeningDeal(api);
    },
    [runOpeningDeal],
  );

  // Scroll & Pointer Listeners
  useEffect(() => {
    const stage = stageRef.current;
    const scrollTrack = scrollTrackRef.current;
    const acts = Array.from(scrollTrack.children);
    let stageBounds;
    let actTops;
    const measureLayout = () => {
      stageBounds = stage.getBoundingClientRect();
      actTops = acts.map((act) => act.offsetTop);
      computeScroll();
    };

    const computeScroll = () => {
      const last = actTops.length - 1;
      const scrollY = window.scrollY;
      const next = actTops.findIndex((top) => top > scrollY);
      const actFloat = next < 0 ? last : next === 0 ? 0 :
        next - 1 + (scrollY - actTops[next - 1]) / (actTops[next] - actTops[next - 1]);
      scrollActRef.current = actFloat;
      if (actFloat >= 0.25) finishPeek();
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${actFloat / last})`;
      }
      setShowReturnPill(actFloat >= 0.72 && actFloat <= 2.55);
      setActiveActIndex(Math.max(0, Math.min(3, Math.round(actFloat))));
      audio.setScrollAmbience(Math.min(1, actFloat / 2));

      if (actFloat < 1.35 && selectedModeRef.current === 'tarot') {
        setShowcaseMode('holdem');
      }
    };

    const ndc = { x: 0, y: 0 };
    let pointerFrame = 0;
    let hovering = false;
    const updatePointerHover = () => {
      pointerFrame = 0;
      const api = sceneApiRef.current;
      if (!api) return;
      ndc.x = pointerRef.current.x;
      ndc.y = -pointerRef.current.y;
      const act = scrollActRef.current;
      const hit = act < 0.25 ? api.hitTestHole(ndc) :
        act > 0.55 && act < 1.65 && Boolean(api.hitTestPhone(ndc));
      if (hit !== hovering) {
        hovering = hit;
        setIsHovering3D(hit);
      }
    };
    const onPointerMove = (e) => {
      if (e.pointerType === 'touch') return;
      pointerRef.current.x = ((e.clientX - stageBounds.left) / stageBounds.width) * 2 - 1;
      pointerRef.current.y = ((e.clientY - stageBounds.top) / stageBounds.height) * 2 - 1;
      if (!pointerFrame) pointerFrame = requestAnimationFrame(updatePointerHover);
    };

    const releasePointer = (event) => finishPeek(event.pointerId);
    const releaseAll = () => finishPeek();
    const handleVisibility = () => { if (document.hidden) finishPeek(); };
    measureLayout();
    const layoutObserver = new ResizeObserver(measureLayout);
    layoutObserver.observe(stage);
    acts.forEach((act) => layoutObserver.observe(act));
    window.addEventListener('pointerup', releasePointer);
    window.addEventListener('pointercancel', releasePointer);
    window.addEventListener('blur', releaseAll);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('scroll', computeScroll, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    if (window.location.hash === '#application' && aboutDialogRef.current) {
      aboutDialogRef.current.showModal();
    }
    return () => {
      window.removeEventListener('scroll', computeScroll);
      layoutObserver.disconnect();
      cancelAnimationFrame(pointerFrame);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', releasePointer);
      window.removeEventListener('pointercancel', releasePointer);
      window.removeEventListener('blur', releaseAll);
      document.removeEventListener('visibilitychange', handleVisibility);
      clearTimeout(peekTimerRef.current);
    };
  }, [audio, finishPeek, setShowcaseMode]);

  const holdPeekPointer = useCallback((event) => {
    if (event.button !== 0 || !event.isPrimary || !startPeek(event.pointerId)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
  }, [startPeek]);

  function holdPeekKey(event) {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) startPeek(event.key);
  }

  function releasePeekKey(event) {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    finishPeek(event.key);
  }

  function activatePeek(event) {
    // Assistive technologies can issue a click without a key or pointer sequence.
    if (event.detail === 0 && startPeek('activation')) {
      peekTimerRef.current = setTimeout(() => finishPeek('activation'), 1750);
    }
  }

  const handleCanvasPointerDown = useCallback(
    (e) => {
      const api = sceneApiRef.current;
      if (!api) return;
      const stage = e.currentTarget.getBoundingClientRect();
      const ndc = {
        x: ((e.clientX - stage.left) / stage.width) * 2 - 1,
        y: 1 - ((e.clientY - stage.top) / stage.height) * 2,
      };
      const act = scrollActRef.current;
      if (act < 0.25) {
        if (api.hitTestHole(ndc)) holdPeekPointer(e);
      } else if (act > 0.55 && act < 1.65) {
        const hitPhone = api.hitTestPhone(ndc);
        if (hitPhone) {
          selectPhone(hitPhone);
          audio.playChipTap(0);
        }
      }
    },
    [holdPeekPointer, selectPhone, audio],
  );

  const handleAction = useCallback((kind, amount) => {
    const api = sceneApiRef.current;
    if (!api || animationLock.current) return;
    const steps = engine.act(kind, amount);
    if (!steps) return;
    animationLock.current = true;
    setBusyAnimating(true);
    finishPeek();
    refreshUI();
    void playSteps(api, steps);
  }, [engine, finishPeek, playSteps, refreshUI]);

  const startFreshHand = useCallback(() => {
    if (animationLock.current || !sceneApiRef.current) return;
    if (engine.state.matchWinner) engine.startMatch();
    else engine.dealNewHand();
    runOpeningDeal(sceneApiRef.current);
  }, [engine, runOpeningDeal]);

  const enterReplay = useCallback(() => {
    const api = sceneApiRef.current;
    engine.enterReplay();
    finishPeek();
    if (api) {
      const totals = engine.getReplayChipTotals();
      api.chips.resetHand(totals);
      setChipTotals(totals);
      api.cards.syncHandImmediate(engine.state);
    }
    audio.playCardFlip(0);
    refreshUI();
  }, [engine, audio, refreshUI, finishPeek]);

  const exitReplay = useCallback(() => {
    const api = sceneApiRef.current;
    finishPeek();
    engine.exitReplay();
    if (api) {
      const totals = engine.getChipTotals(0);
      api.chips.resetHand(totals);
      setChipTotals(totals);
      api.cards.syncHandImmediate(engine.state);
    }
    audio.playCardFlip(0);
    refreshUI();
  }, [engine, audio, refreshUI, finishPeek]);

  const selectReplayStreet = useCallback(
    (streetIdx) => {
      const api = sceneApiRef.current;
      finishPeek();
      engine.setReplayStreet(streetIdx);
      if (api) {
        const totals = engine.getReplayChipTotals();
        api.chips.resetHand(totals);
        setChipTotals(totals);
        api.cards.syncHandImmediate(engine.state);
      }
      audio.playCardFlip(0);
      refreshUI();
    },
    [engine, audio, refreshUI, finishPeek],
  );

  const toggleSound = useCallback(async () => {
    const on = await audio.toggle();
    setSoundOn(on);
  }, [audio]);

  // Derived UI Readouts
  const activeStreet = st.phase === 'replay' ? st.replayStreet : presentedStreet;
  const visibleBoard = activeStreet < 0 ? [] : st.board.slice(0, activeStreet + 3);
  const readout = activeStreet < 0 ? { label: 'Préflop', tone: 'neutral' } : describeHandWithDraws(st.player, visibleBoard);
  const minRaiseTo = st.playerPaid + st.minRaise;
  const maxRaiseTo = st.playerPaid + st.maxRaise;
  const raiseTo = raiseInput === null ? minRaiseTo : Number(raiseInput);
  const validRaise = st.minRaise > 0 && Number.isInteger(raiseTo) && raiseTo >= minRaiseTo && raiseTo <= maxRaiseTo;

  const oppWon = st.winner === 'opponent' && (st.phase === 'showdown' || st.phase === 'fold');
  const isFinished = !busyAnimating && ['showdown', 'fold', 'opponent-fold'].includes(st.phase);
  const isReplay = st.phase === 'replay';
  const streetLabel = isFinished && st.phase === 'showdown' ? 'Abattage' : streetName(activeStreet);
  const hideBadgeInPortrait = st.phase === 'decision' && (busyAnimating || activeStreet < 0);

  let badgeText = busyAnimating ? 'Main en cours' : readout.label;
  let badgeClass = 'hand-badge';
  if (st.phase === 'decision') {
    badgeText = dealingStreet === null ? readout.label : 'Distribution…';
    if (dealingStreet !== null) badgeClass += ' is-neutral';
    else if (readout.tone === 'draw') badgeClass += ' is-draw';
    else if (readout.tone === 'neutral') badgeClass += ' is-neutral';
  } else if (st.phase === 'replay') {
    if (readout.tone === 'draw') badgeClass += ' is-draw';
    else if (readout.tone === 'neutral') badgeClass += ' is-neutral';
  } else if (st.winner === 'opponent') {
    badgeClass += ' is-loss';
  }

  let outcomeText = '';
  if (isFinished) {
    if (st.phase === 'opponent-fold') {
      outcomeText = `Camille se couche. Vous remportez ${st.pot} jetons !`;
    } else if (st.phase === 'fold') {
      outcomeText = `Vous passez. Camille empoche le pot de ${st.pot} jetons.`;
    } else if (st.winner === 'player') {
      outcomeText = `Victoire ! Votre ${st.showdown.playerEval.label.toLowerCase()} remporte le pot de ${st.pot} jetons.`;
    } else if (st.winner === 'tie') {
      outcomeText = `Égalité à l’abattage — le pot de ${st.pot} jetons est partagé.`;
    } else {
      outcomeText = `Camille remporte ${st.pot} jetons avec ${st.showdown.opponentEval.label.toLowerCase()}.`;
    }
  }

  if (isFinished && st.matchWinner) {
    outcomeText += st.matchWinner === 'player' ? ' Camille est éliminée. Vous remportez le duel.' :
      ' Vous n’avez plus de jetons. Camille remporte le duel.';
  }

  const eq = st.equities?.[st.replayStreet];
  const youPct = eq ? (eq.wins + eq.ties / 2) / eq.total : 0.5;
  const oppPct = 1 - youPct;

  function focusGameControls() {
    window.scrollTo({ top: 0 });
    decisionRef.current?.focus({ preventScroll: true });
  }

  return (
    <>
      <button type="button" className="skip-link" onClick={focusGameControls}>Aller aux actions de jeu</button>

      {/* Fixed Fullscreen React Three Fiber 3D Speakeasy Stage */}
      <div className={`stage-shell${sceneReady && !sceneUnavailable ? '' : ' is-loading'}`} id="salon" ref={stageRef} aria-hidden="true" onPointerDown={handleCanvasPointerDown}
        onLostPointerCapture={(event) => finishPeek(event.pointerId)}>
        <StageBoundary onError={setSceneUnavailable}>
          <Suspense fallback={null}>
            <SpeakeasyStage
              ready={sceneReady}
              isHovering={isHovering3D}
              sceneApiRef={sceneApiRef}
              scrollActRef={scrollActRef}
              pointerRef={pointerRef}
              activePhoneRef={activePhoneRef}
              gameMoodRef={gameMoodRef}
              riverRef={riverRef}
              hudDomRefs={hudDomRefs}
              reducedMotion={reducedMotion}
              onReady={handleSceneReady}
            />
          </Suspense>
        </StageBoundary>
        <div className="stage-vignette" />
      </div>

      {/* Fixed Editorial Top Navigation */}
      <header className={`site-header${activeActIndex === 0 && sceneReady && !sceneUnavailable ? ' at-table' : ''}`}>
        <h1 className="brand">
          <a href="#experience">
            <span className="brand-mark" aria-hidden="true">♠</span>
            <span>Local Poker</span>
          </a>
        </h1>
        <nav className="chapter-nav" aria-label="Les chapitres du salon">
          {['#experience', '#salon-details', '#les-jeux', '#entre-amis'].map((href, idx) => (
            <a
              key={href}
              href={href}
              data-act={idx}
              aria-current={activeActIndex === idx ? 'location' : undefined}
            >
              {['La table', 'Le salon', 'Les jeux', 'Entre amis'][idx]}
            </a>
          ))}
          <span className="chapter-progress" aria-hidden="true">
            <i id="chapter-progress-bar" ref={progressBarRef} />
          </span>
        </nav>
        <div className="header-actions">
          {audio.supported && (
            <button
              type="button"
              id="sound-toggle"
              className="icon-btn sound-btn"
              aria-pressed={String(soundOn)}
              aria-label={soundOn ? 'Couper le son' : 'Activer le son'}
              title={soundOn ? 'Couper le son' : 'Activer le son'}
              onClick={toggleSound}
            >
              <span className="sound-bars" aria-hidden="true"><i /><i /><i /><i /></span>
            </button>
          )}
          <button
            type="button"
            id="about-toggle"
            className="icon-btn"
            aria-haspopup="dialog"
            aria-controls="application"
            aria-label="À propos de Local Poker"
            title="À propos de Local Poker"
            onClick={() => aboutDialogRef.current?.showModal()}
          >
            <span className="serif-i" aria-hidden="true">i</span>
          </button>
          <a className="btn-outline" href="/app/" id="open-app-top">
            <span>Jouer en ligne</span>
            <span aria-hidden="true">↗</span>
          </a>
        </div>
      </header>

      {/* Stack and pot positions follow the 3D table. */}
      <div className="world-hud" id="world-hud" ref={worldHudRef}>
        <div className={`seat-pill${oppWon ? ' is-winner' : ''}`} id="pill-camille" ref={pillCamilleRef}>
          <span className="seat-name">Camille</span>
          <strong className="seat-stack" id="camille-stack">{chipTotals.opponent}</strong>
          <span className="sr-only">jetons</span>
        </div>
        <div className="pot-pill" id="pill-pot" ref={pillPotRef}>
          <span className="street-tag" id="street-tag">
            {streetLabel}
          </span>
          <span className="pot-sep" aria-hidden="true" />
          <span className="pot-meta">
            Pot <strong id="pot-value">{chipTotals.pot}</strong>
          </span>
        </div>
      </div>

      {/* 4-Act Scrollable Narrative */}
      <main className="scroll-track" id="main" ref={scrollTrackRef}>
        {/* ACT I */}
        <section className="act act-table" id="experience" aria-label="Votre place à la table">
          <div className="table-dock-wrap">
            <div className="decision-dock" id="decision" ref={decisionRef} tabIndex={-1} role="region" aria-label="Contrôles de votre main">
              <div className="portrait-table-status">
                <span className="street-tag">{streetLabel}</span>
                <span>Pot <strong>{chipTotals.pot}</strong></span>
                <span>Camille <strong>{chipTotals.opponent}</strong></span>
              </div>
              {visibleBoard.length > 0 && (
                <ul className="portrait-board" aria-label="Cartes communes">
                  {visibleBoard.map((code) => (
                    <li key={code} className={SUIT_INFO[code[1]].red ? 'is-red' : undefined}>
                      <span aria-hidden="true">{cardRankDisplay(code)}{SUIT_INFO[code[1]].mark}</span>
                      <span className="sr-only">{cardLabelFr(code)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="dock-status-row">
                <div className="player-hand-readout">
                  <span className={`${badgeClass}${hideBadgeInPortrait ? ' portrait-redundant' : ''}`} id="player-hand-badge">
                    <span>
                      {isReplay && <span className="portrait-redundant">{streetLabel} · </span>}
                      {badgeText}
                    </span>
                  </span>
                  <span className="stack-label">Vous <strong id="player-stack">{chipTotals.player}</strong></span>
                </div>
                <button
                  type="button"
                  className="peek-btn"
                  id="peek-toggle"
                  aria-pressed={cardsPeeking}
                  aria-label="Maintenir pour voir vos cartes"
                  title="Maintenir le clic ou la touche Espace pour voir vos cartes"
                  disabled={busyAnimating || st.phase === 'showdown' || (st.folded && !isReplay)}
                  onPointerDown={holdPeekPointer}
                  onLostPointerCapture={(event) => finishPeek(event.pointerId)}
                  onKeyDown={holdPeekKey}
                  onKeyUp={releasePeekKey}
                  onBlur={() => finishPeek()}
                  onClick={activatePeek}
                >
                  <span className="peek-dot" aria-hidden="true" />
                  <span className="peek-copy">
                    <span id="peek-label">Voir mes cartes</span>
                    {cardsPeeking && (
                      <span className="peek-ranks" aria-hidden="true">
                        {st.player.map((code) => (
                          <span key={code} className={SUIT_INFO[code[1]].red ? 'is-red' : undefined}>
                            {cardRankDisplay(code)}{SUIT_INFO[code[1]].mark}
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                </button>
                <output className="sr-only" aria-live="polite">
                  {cardsPeeking && st.player.map(cardLabelFr).join(', ')}
                </output>
              </div>

              {!isFinished && !isReplay && (
                <p className="street-context" id="street-context" role={!sceneReady || sceneUnavailable ? 'status' : undefined}>
                  {sceneUnavailable ? 'La table 3D est indisponible.' : !sceneReady ? 'Chargement de la table…' :
                    dealingStreet !== null ? `${streetName(dealingStreet)} en cours` : busyAnimating ? 'Jetons en mouvement…' : (
                    <>
                      <span className="portrait-redundant">{streetName(activeStreet)} · </span>
                      {st.button === 'player' ? 'Votre bouton' : 'Bouton Camille'} · Blindes 5/10 · {st.camilleStatus}
                    </>
                  )}
                </p>
              )}

              {isFinished && (
                <p className={`outcome-banner${st.winner === 'player' ? ' is-win' : ''}`} id="outcome-banner">
                  {outcomeText}
                </p>
              )}

              {isReplay && (
                <div className="replay-panel" id="replay-panel" aria-label="Analyse rue par rue">
                  <div className="replay-head">
                    {st.endedEarly && (
                      <span className="replay-sim-tag" id="replay-sim-tag">Simulation du tableau complet</span>
                    )}
                    <div className="replay-steps" role="group" aria-label="Choisir une rue">
                      {STREET_NAMES.map((sName, idx) => (
                        <button
                          key={sName}
                          type="button"
                          className="replay-step"
                          data-street={idx}
                          aria-current={st.replayStreet === idx ? 'step' : undefined}
                          onClick={() => selectReplayStreet(idx)}
                        >
                          {sName}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="equity-row">
                      <span>Vous <strong id="eq-you">{pctFormat.format(youPct)}</strong></span>
                      <span id="eq-hand-label" className="eq-hand-name">
                        {eq ? `${eq.playerEval.label} vs ${eq.opponentEval.label}` : ''}
                      </span>
                      <span>Camille <strong id="eq-opp">{pctFormat.format(oppPct)}</strong></span>
                    </div>
                    <div className="equity-meter">
                      <i id="eq-fill" style={{ width: `${youPct * 100}%` }} />
                    </div>
                  </div>
                  <p className="replay-note" id="replay-note">Équité calculée avec les deux mains connues. {eq && eq.ties > 0 ? `Égalité possible dans ${pctFormat.format(eq.ties / eq.total)} des cas.` : ''}</p>
                </div>
              )}

              {!isFinished && !isReplay && st.minRaise > 0 && (
                <div className="raise-controls">
                  <label htmlFor="raise-size">Montant total</label>
                  <input id="raise-size" type="number" inputMode="numeric" min={minRaiseTo} max={maxRaiseTo}
                    value={raiseInput ?? minRaiseTo} disabled={busyAnimating}
                    onChange={(event) => setRaiseInput(event.target.value)} />
                  <button type="button" className="btn btn-glass" disabled={busyAnimating}
                    onClick={() => setRaiseInput(String(maxRaiseTo))}>
                    Max · {maxRaiseTo}
                  </button>
                </div>
              )}

              {!isFinished && !isReplay && (
                <div className="dock-actions" id="dock-actions">
                  <button
                    type="button"
                    className="btn btn-gold"
                    id="btn-call"
                    disabled={busyAnimating}
                    onClick={() => handleAction('call')}
                  >
                    {st.toCall > 0 ? `Suivre · ${st.toCall}` : 'Parole'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-glass"
                    id="btn-raise"
                    disabled={busyAnimating || !validRaise}
                    onClick={() => handleAction('raise', raiseTo - st.playerPaid)}
                  >
                    {st.toCall || st.playerPaid ? 'Relancer' : 'Miser'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    id="btn-fold"
                    disabled={busyAnimating}
                    onClick={() => handleAction('fold')}
                  >
                    Se coucher
                  </button>
                </div>
              )}

              {(isFinished || isReplay) && (
                <div className="dock-actions" id="dock-end-actions">
                  <button type="button" className="btn btn-gold" id="btn-new-hand" disabled={busyAnimating} onClick={startFreshHand}>
                    {st.matchWinner ? 'Rejouer le duel' : 'Nouvelle main'}
                  </button>
                  {!isReplay ? (
                    <button type="button" className="btn btn-glass" id="btn-replay" disabled={busyAnimating} onClick={enterReplay}>
                      {st.endedEarly ? 'Simuler la suite' : 'Analyser la main'}
                    </button>
                  ) : (
                    <button type="button" className="btn btn-glass" id="btn-exit-replay" onClick={exitReplay}>
                      ← Résultat
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
          <a className="scroll-cue" href="#salon-details">
            <span>Découvrir le salon</span>
            <span className="cue-circle" aria-hidden="true">↓</span>
          </a>
        </section>

        {/* ACT II */}
        <section className="act act-salon" id="salon-details" aria-labelledby="title-salon">
          <div className="chapter-card">
            <span className="eyebrow">Mode Wi-Fi · Poker et Tarot</span>
            <h2 id="title-salon">Bienvenue à <em>notre table.</em></h2>
            <p className="chapter-lead">
              Un téléphone crée la table et affiche son QR code. Vos amis scannent sur le même Wi-Fi :
              chacun reçoit uniquement ses deux cartes privées pendant que vos vrais jetons restent sur le tapis.
            </p>
            <div className="phone-switcher" role="group" aria-label="Inspecter les téléphones sur la table">
              {[
                ['host', 'Téléphone Host (QR)'],
                ['camille', 'Écran de Camille'],
                ['marco', 'Écran de Marco'],
              ].map(([kind, label]) => (
                <button
                  key={kind}
                  type="button"
                  className={`switch-pill${selectedPhone === kind ? ' is-active' : ''}`}
                  data-phone={kind}
                  aria-pressed={selectedPhone === kind}
                  onClick={() => {
                    selectPhone(kind);
                    audio.playChipTap(kind === 'camille' ? -0.4 : kind === 'marco' ? 0.4 : 0);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="phone-inspector">
              {phonePreviewUrl && (
                <img
                  id="phone-preview-img"
                  className="phone-preview-img"
                  src={phonePreviewUrl}
                  alt="Aperçu haute définition de l’écran sélectionné"
                  width="68"
                  height="124"
                />
              )}
              <p className="phone-caption" id="phone-caption">{PHONE_CAPTIONS[selectedPhone]}</p>
            </div>
            <div className="chapter-cta">
              <a className="btn btn-gold" href="#les-jeux">Découvrir les jeux ↓</a>
            </div>
          </div>
        </section>

        {/* ACT III */}
        <section className="act act-games" id="les-jeux" aria-labelledby="title-jeux">
          <div className="chapter-card">
            <span className="eyebrow">Deux classiques · Une seule table</span>
            <h2 id="title-jeux">Poker ou <em>Tarot français ?</em></h2>
            <p className="chapter-lead">
              Pas de paquet sous la main ou pas de jetons ? Basculez le tapis ci-dessous pour voir la table
              s’adapter à votre soirée.
            </p>
            <div className="game-switcher" role="group" aria-label="Choisir le jeu affiché sur le tapis">
              <button
                type="button"
                className={`mode-card${selectedMode === 'holdem' ? ' is-active' : ''}`}
                data-mode="holdem"
                aria-pressed={selectedMode === 'holdem'}
                disabled={busyAnimating}
                onClick={() => {
                  setShowcaseMode('holdem');
                  audio.playCardSlide(0);
                }}
              >
                <strong>Texas Hold’em</strong>
                <span>2 à 10 joueurs · Cartes, jetons ou les deux</span>
              </button>
              <button
                type="button"
                className={`mode-card${selectedMode === 'tarot' ? ' is-active' : ''}`}
                data-mode="tarot"
                aria-pressed={selectedMode === 'tarot'}
                disabled={busyAnimating}
                onClick={() => {
                  setShowcaseMode('tarot');
                  audio.playCardSlide(0);
                }}
              >
                <strong>Tarot français</strong>
                <span>3 à 5 joueurs · 78 cartes, Atouts, Excuse &amp; Chien</span>
              </button>
            </div>
            <div className="chapter-cta">
              <a className="btn btn-gold" href="#entre-amis">Jouer entre amis ↓</a>
            </div>
          </div>
        </section>

        {/* ACT IV */}
        <section className="act act-friends" id="entre-amis" aria-labelledby="title-amis">
          <div className="chapter-card chapter-center">
            <span className="eyebrow">Texas Hold’em en ligne · 2 à 10 joueurs</span>
            <h2 id="title-amis">Votre table, <em>vos amis.</em></h2>
            <p className="chapter-lead">
              Créez une table privée dans l’app et envoyez le lien ou le code à vos amis.
              Ils peuvent vous rejoindre depuis l’app ou leur navigateur, où qu’ils soient.
            </p>
            <div className="pillars">
              <div>
                <strong>Invitation privée</strong>
                <span>Un code ou un lien à partager</span>
              </div>
              <div>
                <strong>Cartes et jetons</strong>
                <span>Distribution, mises et gains automatiques</span>
              </div>
              <div>
                <strong>Mobile et navigateur</strong>
                <span>Rejoignez la même table en temps réel</span>
              </div>
            </div>
            <div className="chapter-cta chapter-cta-center">
              <a className="btn btn-gold" href="/app/">Jouer en ligne ↗</a>
              <a className="btn btn-glass" href="#experience">Revenir jouer une main ↑</a>
            </div>
          </div>
        </section>
      </main>

      {showReturnPill && (
        <a className="return-pill" id="return-pill" href="#experience">
          ↑ Retour à la main
        </a>
      )}

      <dialog className="app-dialog" id="application" ref={aboutDialogRef} aria-labelledby="modal-title">
        <button
          type="button"
          className="icon-btn dialog-close"
          aria-label="Fermer"
          onClick={() => aboutDialogRef.current?.close()}
        >
          ×
        </button>
        <div className="dialog-body">
          <span className="eyebrow">Architecture &amp; confidentialité</span>
          <h2 id="modal-title">Comment fonctionne Local Poker</h2>
          <p>
            <strong>Local Poker</strong> vous permet de jouer au Texas Hold’em en ligne sur invitation.
            Choisissez un pseudo, créez une table et partagez son code ou son lien.
          </p>
          <dl className="dialog-specs">
            <div>
              <dt>Cartes privées</dt>
              <dd>Le serveur conserve le paquet et transmet sa main à chaque joueur. Il valide les mises et calcule les gains.</dd>
            </div>
            <div>
              <dt>Mode Wi-Fi</dt>
              <dd>Sur Android ou iOS, hébergez aussi une table de Poker ou de Tarot sur le même réseau et invitez vos amis par QR code.</dd>
            </div>
          </dl>
          <div className="dialog-actions">
            <a className="btn btn-gold" href="/app/">Jouer en ligne ↗</a>
          </div>
        </div>
      </dialog>

      <p className="sr-only" id="live-announcer" aria-live="polite">{announcement}</p>
    </>
  );
}
