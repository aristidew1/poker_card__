// High-DPI (512x726) Speakeasy Playing Cards (Hold'em + French Tarot),
// crisp high-contrast inks calibrated for ACESFilmic lighting, contact AO shadows,
// full 6-card opening deal + 3-card Flop sweep synchronized with the Croupière's hands,
// and shared textures for the first-person POV hands rig.

import * as THREE from 'three';
import { SUIT_INFO, cardRankDisplay } from './game-engine.js';

export const CARD_W = 0.162;
export const CARD_H = 0.228;
const TAROT_W = 0.14;
const TAROT_H = 0.252;

const faceTextureCache = new Map();
let cachedBackTexture = null;
let cachedTarotBackTexture = null;
let cachedShadowTex = null;
let maxAniso = 8;

export function setCardMaxAnisotropy(val) {
  maxAniso = Math.min(16, Math.max(4, val || 8));
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function getContactShadowTexture() {
  if (cachedShadowTex) return cachedShadowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 18, 64, 64, 62);
  g.addColorStop(0, 'rgba(2, 8, 5, 0.72)');
  g.addColorStop(0.65, 'rgba(2, 8, 5, 0.36)');
  g.addColorStop(1, 'rgba(2, 8, 5, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  cachedShadowTex = new THREE.CanvasTexture(c);
  return cachedShadowTex;
}

function drawPaperBase(ctx, w, h) {
  // Warm, slightly toned ivory so it stays crisp and tactile under warm SpotLight
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#f4ead4');
  grad.addColorStop(0.55, '#ebdcc0');
  grad.addColorStop(1, '#dec9a4');
  ctx.fillStyle = grad;
  roundRectPath(ctx, 2, 2, w - 4, h - 4, 28);
  ctx.fill();

  // Subtle cotton paper grain
  ctx.fillStyle = 'rgba(92, 68, 38, 0.05)';
  for (let i = 0; i < 520; i++) {
    ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }

  // Crisp outer champagne-gold frame
  ctx.strokeStyle = 'rgba(154, 114, 56, 0.56)';
  ctx.lineWidth = 4;
  roundRectPath(ctx, 16, 16, w - 32, h - 32, 20);
  ctx.stroke();
}

function drawCourtEmblem(ctx, w, h, rank, suitMark, ink) {
  ctx.save();
  // Bold inner Art Déco royal frame
  ctx.strokeStyle = 'rgba(158, 114, 48, 0.85)';
  ctx.lineWidth = 4.5;
  roundRectPath(ctx, 74, 102, w - 148, h - 204, 14);
  ctx.stroke();

  const innerGrad = ctx.createLinearGradient(74, 102, w - 74, h - 102);
  innerGrad.addColorStop(0, 'rgba(196, 148, 72, 0.24)');
  innerGrad.addColorStop(0.5, 'rgba(196, 148, 72, 0.07)');
  innerGrad.addColorStop(1, 'rgba(196, 148, 72, 0.26)');
  ctx.fillStyle = innerGrad;
  ctx.fill();

  ctx.translate(w / 2, h / 2);

  // Geometric Art Déco diamond crest
  ctx.strokeStyle = 'rgba(164, 116, 46, 0.82)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(0, -130);
  ctx.lineTo(94, 0);
  ctx.lineTo(0, 130);
  ctx.lineTo(-94, 0);
  ctx.closePath();
  ctx.stroke();

  // Double gold crown motifs (top & mirrored bottom)
  ctx.fillStyle = '#a87228';
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-48, dir * 68);
    ctx.lineTo(-32, dir * 108);
    ctx.lineTo(0, dir * 82);
    ctx.lineTo(32, dir * 108);
    ctx.lineTo(48, dir * 68);
    ctx.closePath();
    ctx.fill();
  }

  // High-contrast court rank + suit
  ctx.fillStyle = ink;
  ctx.font = '700 138px "Instrument Serif", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(rank, 0, -10);

  ctx.font = '400 66px Georgia, serif';
  ctx.fillStyle = ink;
  ctx.fillText(suitMark, 0, 76);
  ctx.restore();
}

export function getCardFaceTexture(code) {
  if (faceTextureCache.has(code)) return faceTextureCache.get(code);

  const w = 512;
  const h = 726;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  drawPaperBase(ctx, w, h);

  const rankChar = code[0];
  const suitChar = code[1];
  const suit = SUIT_INFO[suitChar];
  const rankText = cardRankDisplay(code);
  // Deep saturated crimson & jet obsidian for razor-sharp readability at grazing angles
  const ink = suit.red ? '#9e1322' : '#0f1311';

  const drawCorner = (flipped) => {
    ctx.save();
    if (flipped) {
      ctx.translate(w, h);
      ctx.rotate(Math.PI);
    }
    ctx.fillStyle = ink;
    ctx.font = `700 ${rankText === '10' ? 76 : 90}px "DM Sans", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(rankText, 64, 30);

    ctx.font = '400 58px Georgia, serif';
    ctx.fillText(suit.mark, 64, 116);
    ctx.restore();
  };
  drawCorner(false);
  drawCorner(true);

  if (rankChar === 'A') {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.strokeStyle = 'rgba(176, 128, 56, 0.72)';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, 124, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 138, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = ink;
    ctx.font = '400 226px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(suit.mark, 0, 10);

    if (suitChar === 'S') {
      ctx.fillStyle = '#d7ad63';
      ctx.font = '400 48px Georgia, serif';
      ctx.fillText('✦', 0, 12);
    }
    ctx.restore();
  } else if (rankChar === 'K' || rankChar === 'Q' || rankChar === 'J') {
    drawCourtEmblem(ctx, w, h, rankText, suit.mark, ink);
  } else {
    ctx.save();
    ctx.strokeStyle = 'rgba(164, 120, 56, 0.35)';
    ctx.lineWidth = 3;
    roundRectPath(ctx, 94, 124, w - 188, h - 248, 12);
    ctx.stroke();

    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const count = Number(rankText);
    const layouts = {
      2: [[0, -148], [0, 148]],
      3: [[0, -152], [0, 0], [0, 152]],
      4: [[-74, -144], [74, -144], [-74, 144], [74, 144]],
      5: [[-74, -148], [74, -148], [0, 0], [-74, 148], [74, 148]],
      6: [[-74, -154], [74, -154], [-74, 0], [74, 0], [-74, 154], [74, 154]],
      7: [[-74, -154], [74, -154], [0, -76], [-74, 0], [74, 0], [-74, 154], [74, 154]],
      8: [[-74, -158], [74, -158], [0, -78], [-74, 0], [74, 0], [0, 78], [-74, 158], [74, 158]],
      9: [[-78, -166], [78, -166], [-78, -56], [78, -56], [0, 0], [-78, 56], [78, 56], [-78, 166], [78, 166]],
      10: [[-78, -168], [78, -168], [0, -112], [-78, -56], [78, -56], [-78, 56], [78, 56], [0, 112], [-78, 168], [78, 168]],
    };
    const pts = layouts[count] ?? [[0, 0]];
    ctx.font = `400 ${count >= 8 ? 88 : 108}px Georgia, serif`;
    for (const [px, py] of pts) {
      ctx.save();
      ctx.translate(w / 2 + px, h / 2 + py);
      if (py > 30) ctx.rotate(Math.PI);
      ctx.fillText(suit.mark, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  faceTextureCache.set(code, tex);
  return tex;
}

export function getCardBackTexture(isTarot = false) {
  if (!isTarot && cachedBackTexture) return cachedBackTexture;
  if (isTarot && cachedTarotBackTexture) return cachedTarotBackTexture;

  const w = 512;
  const h = isTarot ? 854 : 726;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ece0c4';
  roundRectPath(ctx, 2, 2, w - 4, h - 4, 28);
  ctx.fill();

  const bg = ctx.createRadialGradient(w / 2, h / 2, 24, w / 2, h / 2, h * 0.55);
  if (isTarot) {
    bg.addColorStop(0, '#1e3545');
    bg.addColorStop(1, '#0e1b24');
  } else {
    bg.addColorStop(0, '#7c2127');
    bg.addColorStop(1, '#3b0f13');
  }
  ctx.fillStyle = bg;
  roundRectPath(ctx, 22, 22, w - 44, h - 44, 18);
  ctx.fill();

  ctx.save();
  roundRectPath(ctx, 30, 30, w - 60, h - 60, 14);
  ctx.clip();
  ctx.strokeStyle = 'rgba(232, 194, 126, 0.25)';
  ctx.lineWidth = 2;
  for (let i = -h; i < w + h; i += 22) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + h, h);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + h, 0);
    ctx.lineTo(i, h);
    ctx.stroke();
  }
  ctx.restore();

  ctx.strokeStyle = '#dfc085';
  ctx.lineWidth = 4;
  roundRectPath(ctx, 32, 32, w - 64, h - 64, 14);
  ctx.stroke();

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.fillStyle = isTarot ? '#132531' : '#4a1418';
  ctx.strokeStyle = '#e7c688';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(0, -112);
  ctx.lineTo(74, 0);
  ctx.lineTo(0, 112);
  ctx.lineTo(-74, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#edd093';
  ctx.font = '400 72px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isTarot ? '✦' : '♠', 0, 2);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  if (isTarot) cachedTarotBackTexture = tex;
  else cachedBackTexture = tex;
  return tex;
}

function getTarotFaceTexture(spec) {
  const key = `TAROT_${spec.id}`;
  if (faceTextureCache.has(key)) return faceTextureCache.get(key);

  const w = 440;
  const h = 792;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  drawPaperBase(ctx, w, h);

  ctx.strokeStyle = '#b98d44';
  ctx.lineWidth = 5;
  roundRectPath(ctx, 26, 26, w - 52, h - 52, 16);
  ctx.stroke();

  const boxGrad = ctx.createLinearGradient(0, 126, 0, h - 126);
  boxGrad.addColorStop(0, spec.tintA);
  boxGrad.addColorStop(1, spec.tintB);
  ctx.fillStyle = boxGrad;
  roundRectPath(ctx, 50, 126, w - 100, h - 252, 14);
  ctx.fill();
  ctx.strokeStyle = '#e5be75';
  ctx.lineWidth = 3;
  ctx.stroke();

  const drawNum = (flipped) => {
    ctx.save();
    if (flipped) {
      ctx.translate(w, h);
      ctx.rotate(Math.PI);
    }
    ctx.fillStyle = spec.accent;
    ctx.font = '700 54px "Instrument Serif", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(spec.corner, w / 2, 74);
    ctx.restore();
  };
  drawNum(false);
  drawNum(true);

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.strokeStyle = 'rgba(240, 206, 138, 0.78)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 108, 0, Math.PI * 2);
  ctx.stroke();

  for (let a = 0; a < 12; a++) {
    const ang = (a / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * 62, Math.sin(ang) * 62);
    ctx.lineTo(Math.cos(ang) * 130, Math.sin(ang) * 130);
    ctx.stroke();
  }

  ctx.fillStyle = '#f6dca3';
  ctx.font = '400 104px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.symbol, 0, -16);

  ctx.font = '700 28px "DM Sans", sans-serif';
  ctx.fillStyle = '#f8e9c8';
  ctx.fillText(spec.title.toUpperCase(), 0, 152);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  faceTextureCache.set(key, tex);
  return tex;
}

const TAROT_SHOWCASE_SPECS = [
  { id: 'EXCUSE', corner: '★', symbol: '✦', title: 'L’Excuse', tintA: '#1d2d3d', tintB: '#0c151e', accent: '#966c22' },
  { id: '21', corner: '21', symbol: '☀', title: 'Le Monde', tintA: '#2c1f35', tintB: '#120d17', accent: '#966c22' },
  { id: '1', corner: '1', symbol: '☽', title: 'Le Petit', tintA: '#173629', tintB: '#091811', accent: '#966c22' },
  { id: 'KH', corner: 'R ♥', symbol: '♛', title: 'Roi de Cœur', tintA: '#4c1620', tintB: '#22090e', accent: '#8e1c28' },
  { id: 'QS', corner: 'D ♠', symbol: '♠', title: 'Dame de Pique', tintA: '#1b2220', tintB: '#0c0f0e', accent: '#1a201d' },
];

export function createRigidCard(code, { width = CARD_W, height = CARD_H, isTarot = false, tarotSpec = null } = {}) {
  const group = new THREE.Group();
  const faceTex = isTarot ? getTarotFaceTexture(tarotSpec) : getCardFaceTexture(code);
  const backTex = getCardBackTexture(isTarot);

  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xe3d4b4, roughness: 0.65 });
  const faceMat = new THREE.MeshPhysicalMaterial({
    map: faceTex,
    roughness: 0.34,
    metalness: 0.02,
    clearcoat: 0.42,
    clearcoatRoughness: 0.24,
  });
  const backMat = new THREE.MeshPhysicalMaterial({
    map: backTex,
    roughness: 0.36,
    metalness: 0.05,
    clearcoat: 0.36,
    clearcoatRoughness: 0.26,
  });

  const geo = new THREE.BoxGeometry(width, 0.003, height);
  const mesh = new THREE.Mesh(geo, [edgeMat, edgeMat, faceMat, backMat, edgeMat, edgeMat]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  // Soft contact AO shadow directly underneath card on the felt
  const aoGeo = new THREE.PlaneGeometry(width * 1.24, height * 1.2);
  aoGeo.rotateX(-Math.PI / 2);
  const aoMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const ao = new THREE.Mesh(aoGeo, aoMat);
  ao.position.y = -0.0022;
  group.add(ao);

  // Golden glow halo for winning cards at showdown
  const glowGeo = new THREE.PlaneGeometry(width + 0.028, height + 0.028);
  glowGeo.rotateX(-Math.PI / 2);
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xf4cb7c,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.position.y = -0.0014;
  group.add(glow);

  return {
    group,
    mesh,
    faceMat,
    glowMat,
    aoMat,
    code: isTarot ? tarotSpec.id : code,
    setCode(newCode) {
      this.code = newCode;
      faceMat.map = getCardFaceTexture(newCode);
      faceMat.needsUpdate = true;
    },
    setWinning(active) {
      glowMat.opacity = active ? 0.56 : 0;
    },
  };
}

export function buildCardsSystem(shoeOrigin) {
  const group = new THREE.Group();
  group.name = 'SpeakeasyCards';

  // --- 1. Community Board (5 Hold'em slots dead-center on the felt) ---
  const boardSlots = [];
  const boardSpacing = 0.186;
  const boardZ = -0.08;
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * boardSpacing;
    const card = createRigidCard('AS');
    card.group.position.set(x, 0.005, boardZ);
    card.group.visible = false;
    group.add(card.group);
    boardSlots.push({
      card,
      restPos: new THREE.Vector3(x, 0.005, boardZ),
      restRotY: (Math.random() - 0.5) * 0.028,
    });
  }

  // --- 2. Opponent Hole Cards (Camille left, Marco right) ---
  const camilleCards = [createRigidCard('QH'), createRigidCard('QD')];
  const camilleRest = [
    { pos: new THREE.Vector3(-0.96, 0.005, -0.22), rotY: 0.44 },
    { pos: new THREE.Vector3(-0.82, 0.009, -0.15), rotY: 0.26 },
  ];
  camilleCards.forEach((c, i) => {
    c.group.position.copy(camilleRest[i].pos);
    c.group.rotation.set(0, camilleRest[i].rotY, Math.PI);
    c.group.scale.setScalar(0.86);
    group.add(c.group);
  });

  const marcoCards = [createRigidCard('TD'), createRigidCard('9C')];
  const marcoRest = [
    { pos: new THREE.Vector3(0.95, 0.005, -0.22), rotY: -0.44 },
    { pos: new THREE.Vector3(0.82, 0.009, -0.15), rotY: -0.26 },
  ];
  marcoCards.forEach((c, i) => {
    c.group.position.copy(marcoRest[i].pos);
    c.group.rotation.set(0, marcoRest[i].rotY, Math.PI);
    c.group.scale.setScalar(0.84);
    group.add(c.group);
  });

  // --- 3. Player Table Cards (shown face-down on south felt during 3rd-person scroll pullback OR when folded!) ---
  const playerTableCards = [createRigidCard('AS'), createRigidCard('KS')];
  const playerTableRest = [
    { pos: new THREE.Vector3(-0.075, 0.005, 0.54), rotY: 0.14 },
    { pos: new THREE.Vector3(0.075, 0.009, 0.55), rotY: -0.12 },
  ];
  playerTableCards.forEach((c, i) => {
    c.group.position.copy(playerTableRest[i].pos);
    c.group.rotation.set(0, playerTableRest[i].rotY, Math.PI);
    c.group.scale.setScalar(0.88);
    c.group.visible = false;
    group.add(c.group);
  });

  // --- 4. Transient flight cards used when dealing to Player's POV hands ---
  const playerDealProxies = [createRigidCard('AS'), createRigidCard('KS')];
  playerDealProxies.forEach((c) => {
    c.group.visible = false;
    c.group.scale.setScalar(0.88);
    group.add(c.group);
  });

  // --- 5. Tarot Français Showcase Fan (Act III toggle) ---
  const tarotGroup = new THREE.Group();
  tarotGroup.visible = false;
  const tarotCards = TAROT_SHOWCASE_SPECS.map((spec, idx) => {
    const c = createRigidCard(null, { width: TAROT_W, height: TAROT_H, isTarot: true, tarotSpec: spec });
    const fanAngle = (idx - 2) * 0.22;
    c.group.position.set(Math.sin(fanAngle) * 0.48, 0.007 + idx * 0.003, -0.04 + Math.abs(idx - 2) * 0.036);
    c.group.rotation.set(0, -fanAngle * 0.85, 0);
    tarotGroup.add(c.group);
    return c;
  });
  for (let i = 0; i < 3; i++) {
    const chien = createRigidCard(null, { width: TAROT_W * 0.9, height: TAROT_H * 0.9, isTarot: true, tarotSpec: TAROT_SHOWCASE_SPECS[i] });
    chien.group.position.set((i - 1) * 0.15, 0.005, 0.32);
    chien.group.rotation.set(0, (i - 1) * 0.06, Math.PI);
    tarotGroup.add(chien.group);
  }
  group.add(tarotGroup);

  const flights = [];
  let camilleRevealed = false;
  let camilleFlipProgress = 0;
  let showcaseMode = 'holdem';
  let playerFolded = false;

  function animateFlight(obj, fromPos, toPos, toRotY, {
    duration = 0.48,
    delay = 0,
    flipToFace = true,
    arcHeight = 0.09,
    hideOnComplete = false,
    onStart,
    onComplete,
  } = {}) {
    obj.visible = true;
    obj.position.copy(fromPos);
    obj.rotation.set(0, 0.35, Math.PI);
    flights.push({
      obj,
      fromPos: fromPos.clone(),
      toPos: toPos.clone(),
      toRotY,
      duration,
      delay,
      elapsed: 0,
      started: false,
      flipToFace,
      arcHeight,
      hideOnComplete,
      onStart,
      onComplete,
    });
  }

  function dealBoardCard(index, code, { fromPos = shoeOrigin, delay = 0, duration = 0.46, onSlide, onFlip } = {}) {
    const slot = boardSlots[index];
    slot.card.setCode(code);
    slot.card.setWinning(false);

    animateFlight(slot.card.group, fromPos, slot.restPos, slot.restRotY, {
      duration,
      delay,
      flipToFace: true,
      arcHeight: 0.095,
      onStart: onSlide,
      onComplete: onFlip,
    });
  }

  // Full choreographed opening deal (6 hole cards + 3 Flop cards) synced with dealerHands!
  function dealFullOpening(state, { dealerHands, audio, onPlayerCardArrived, onComplete } = {}) {
    flights.length = 0;
    camilleRevealed = false;
    camilleFlipProgress = 0;
    playerFolded = false;

    // Reset all cards hidden before the Croupière deploys them
    boardSlots.forEach((s) => { s.card.group.visible = false; s.card.setWinning(false); });
    camilleCards.forEach((c, i) => { c.setCode(state.opponent[i]); c.group.visible = false; c.setWinning(false); });
    marcoCards.forEach((c) => { c.group.visible = false; });
    playerTableCards.forEach((c, i) => { c.setCode(state.player[i]); c.group.visible = false; });
    playerDealProxies.forEach((c, i) => { c.setCode(state.player[i]); c.group.visible = false; });

    const playerCatchTarget = new THREE.Vector3(0, 0.06, 0.86);

    // Build exact step sequence for the Croupière's right hand
    const sequence = [
      // Round 1 of hole cards
      { target: camilleRest[0].pos, cardObj: camilleCards[0].group, rotY: camilleRest[0].rotY, pan: -0.45, kind: 'hole' },
      { target: playerCatchTarget, cardObj: playerDealProxies[0].group, rotY: 0.08, pan: 0, kind: 'player', playerIdx: 0 },
      { target: marcoRest[0].pos, cardObj: marcoCards[0].group, rotY: marcoRest[0].rotY, pan: 0.45, kind: 'hole' },
      // Round 2 of hole cards
      { target: camilleRest[1].pos, cardObj: camilleCards[1].group, rotY: camilleRest[1].rotY, pan: -0.4, kind: 'hole' },
      { target: playerCatchTarget, cardObj: playerDealProxies[1].group, rotY: -0.08, pan: 0, kind: 'player', playerIdx: 1 },
      { target: marcoRest[1].pos, cardObj: marcoCards[1].group, rotY: marcoRest[1].rotY, pan: 0.4, kind: 'hole' },
    ];

    if (dealerHands) {
      dealerHands.playOpeningChoreography({
        holeSequence: sequence,
        flopTargets: [boardSlots[0].restPos, boardSlots[1].restPos, boardSlots[2].restPos],
        onReleaseHole(step, releasePos) {
          audio?.playCardSlide(step.pan);
          animateFlight(step.cardObj, releasePos, step.target, step.rotY, {
            duration: step.kind === 'player' ? 0.34 : 0.38,
            flipToFace: false,
            arcHeight: 0.045,
            hideOnComplete: step.kind === 'player',
            onComplete: () => {
              if (step.kind === 'player') {
                onPlayerCardArrived?.(step.playerIdx);
              }
            },
          });
        },
        onDeployFlopCard(flopIdx, handPos) {
          dealBoardCard(flopIdx, state.board[flopIdx], {
            fromPos: handPos,
            duration: 0.32,
            onSlide: () => audio?.playCardSlide((flopIdx - 1) * 0.25),
            onFlip: () => audio?.playCardFlip((flopIdx - 1) * 0.22),
          });
        },
        onDone() {
          onComplete?.();
        },
      });
    } else {
      syncHandImmediate(state);
      onPlayerCardArrived?.(0);
      onPlayerCardArrived?.(1);
      onComplete?.();
    }
  }

  function syncHandImmediate(state) {
    flights.length = 0;
    playerFolded = state.folded;
    camilleCards[0].setCode(state.opponent[0]);
    camilleCards[1].setCode(state.opponent[1]);
    camilleCards.forEach((c) => { c.group.visible = true; });
    marcoCards.forEach((c) => { c.group.visible = true; });
    playerTableCards[0].setCode(state.player[0]);
    playerTableCards[1].setCode(state.player[1]);

    camilleRevealed = state.phase === 'showdown' || state.phase === 'replay';
    if (!camilleRevealed) camilleFlipProgress = 0;

    const visibleCount = (state.phase === 'replay' ? state.replayStreet : state.street) + 3;
    const winningSet = new Set();
    if (state.phase === 'showdown' || (state.phase === 'replay' && state.replayStreet === 2)) {
      const finalEq = state.equities[2];
      const best = finalEq.wins === 1 ? finalEq.playerEval.bestCards : finalEq.opponentEval.bestCards;
      for (const c of best) winningSet.add(c);
    }

    for (let i = 0; i < 5; i++) {
      const slot = boardSlots[i];
      slot.card.setCode(state.board[i]);
      slot.card.setWinning(winningSet.has(state.board[i]));
      if (i < visibleCount && showcaseMode === 'holdem') {
        slot.card.group.visible = true;
        slot.card.group.position.copy(slot.restPos);
        slot.card.group.rotation.set(0, slot.restRotY, 0);
      } else {
        slot.card.group.visible = false;
      }
    }

    camilleCards.forEach((c) => c.setWinning(camilleRevealed && winningSet.has(c.code)));
  }

  function setShowcaseMode(mode) {
    showcaseMode = mode;
    const isTarot = mode === 'tarot';
    tarotGroup.visible = isTarot;
    boardSlots.forEach((s) => {
      if (isTarot) s.card.group.visible = false;
    });
  }

  function update(dt, elapsed, scrollAct = 0) {
    // 1. Update card dealing flights
    for (let i = flights.length - 1; i >= 0; i--) {
      const f = flights[i];
      f.elapsed += dt;
      if (f.elapsed < f.delay) continue;
      if (!f.started) {
        f.started = true;
        f.onStart?.();
      }
      const t = Math.min(1, (f.elapsed - f.delay) / f.duration);
      const easeOut = 1 - Math.pow(1 - t, 3);
      f.obj.position.lerpVectors(f.fromPos, f.toPos, easeOut);
      const flipT = Math.max(0, Math.min(1, (t - 0.35) / 0.55));
      const flipEase = flipT * flipT * (3 - 2 * flipT);
      f.obj.position.y += Math.sin(Math.PI * flipT) * f.arcHeight + Math.sin(Math.PI * t) * 0.018;
      f.obj.rotation.y = 0.35 * (1 - easeOut) + f.toRotY * easeOut;
      if (f.flipToFace) {
        f.obj.rotation.z = Math.PI * (1 - flipEase);
      }

      if (t >= 1) {
        f.obj.position.copy(f.toPos);
        f.obj.rotation.set(0, f.toRotY, f.flipToFace ? 0 : Math.PI);
        if (f.hideOnComplete) f.obj.visible = false;
        f.onComplete?.();
        flights.splice(i, 1);
      }
    }

    // 2. Smooth opponent showdown flip
    const targetFlip = camilleRevealed ? 1 : 0;
    camilleFlipProgress += (targetFlip - camilleFlipProgress) * (1 - Math.exp(-dt * 8));
    camilleCards.forEach((c, idx) => {
      if (!c.group.visible) return;
      const rest = camilleRest[idx];
      c.group.position.copy(rest.pos);
      c.group.position.y += Math.sin(camilleFlipProgress * Math.PI) * 0.085;
      c.group.rotation.set(0, rest.rotY, Math.PI * (1 - camilleFlipProgress));
    });

    // 3. Show face-down player cards on the felt when folded OR pulled back in 3rd-person scroll
    const showTableHole = playerFolded || scrollAct > 0.24;
    playerTableCards.forEach((c, idx) => {
      c.group.visible = showTableHole && showcaseMode === 'holdem';
      if (c.group.visible) {
        const rest = playerTableRest[idx];
        c.group.position.set(rest.pos.x, rest.pos.y, playerFolded ? rest.pos.z - 0.22 : rest.pos.z);
        c.group.rotation.set(0, rest.rotY, Math.PI);
      }
    });

    // 4. Subtle Tarot fan floating shimmer
    if (showcaseMode === 'tarot') {
      tarotCards.forEach((c, idx) => {
        c.group.position.y = 0.008 + idx * 0.003 + Math.sin(elapsed * 1.8 + idx * 0.65) * 0.004;
      });
    }
  }

  return {
    group,
    boardSlots,
    dealBoardCard,
    dealFullOpening,
    syncHandImmediate,
    setShowcaseMode,
    update,
  };
}
