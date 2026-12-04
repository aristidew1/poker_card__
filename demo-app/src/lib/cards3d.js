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

export function getContactShadowTexture() {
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
  ctx.fillRect(0, 0, w, h);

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

export function getCardFaceTexture(code, privateCard = false) {
  const key = privateCard ? code + '_private' : code;
  if (faceTextureCache.has(key)) return faceTextureCache.get(key);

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
    const rankSize = (rankText === '10' ? 76 : 90) + (privateCard ? 14 : 0);
    ctx.font = `700 ${rankSize}px "DM Sans", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const x = privateCard ? 78 : 64;
    ctx.fillText(rankText, x, 30);

    ctx.font = `400 ${privateCard ? 70 : 58}px Georgia, serif`;
    ctx.fillText(suit.mark, x, privateCard ? 130 : 116);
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
  faceTextureCache.set(key, tex);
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
  ctx.fillRect(0, 0, w, h);

  const bg = ctx.createRadialGradient(w / 2, h / 2, 24, w / 2, h / 2, h * 0.55);
  if (isTarot) {
    bg.addColorStop(0, '#214b38');
    bg.addColorStop(1, '#10261c');
  } else {
    bg.addColorStop(0, '#6d293d');
    bg.addColorStop(1, '#361a23');
  }
  ctx.fillStyle = bg;
  roundRectPath(ctx, 22, 22, w - 44, h - 44, 18);
  ctx.fill();

  ctx.save();
  roundRectPath(ctx, 30, 30, w - 60, h - 60, 14);
  ctx.clip();
  ctx.strokeStyle = 'rgba(244, 239, 230, 0.16)';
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

  ctx.strokeStyle = '#c2a678';
  ctx.lineWidth = 4;
  roundRectPath(ctx, 32, 32, w - 64, h - 64, 14);
  ctx.stroke();

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.fillStyle = isTarot ? '#143325' : '#49212c';
  ctx.strokeStyle = '#c2a678';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -112);
  ctx.lineTo(74, 0);
  ctx.lineTo(0, 112);
  ctx.lineTo(-74, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f4efe6';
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
  { id: 'CS', corner: 'C ♠', symbol: '♞', title: 'Cavalier ♠', tintA: '#1b2220', tintB: '#0c0f0e', accent: '#1a201d' },
];

export function createCardGeometry(width, depth, height, flexible = false) {
  const radius = width * 0.058;
  const halfHeight = height / 2;
  const straight = halfHeight - radius;
  // Sample the quarter circles closely, while keeping enough straight rows for the peek bend.
  const corners = [1, 0.966, 0.866, 0.707, 0.5].map((sine) => -straight - radius * sine);
  const rows = [...corners];
  const straightSegments = flexible ? 12 : 1;
  for (let i = 0; i <= straightSegments; i++) rows.push(THREE.MathUtils.lerp(-straight, straight, i / straightSegments));
  rows.push(...corners.slice().reverse().map((z) => -z));

  const geometry = new THREE.BoxGeometry(width, depth, height, flexible ? 6 : 1, 1, rows.length - 1);
  const positions = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const normals = geometry.attributes.normal;
  const normal = new THREE.Vector3();
  for (let i = 0; i < positions.count; i++) {
    const row = Math.round((positions.getZ(i) / height + 0.5) * (rows.length - 1));
    const z = rows[row];
    const overhang = Math.max(0, Math.abs(z) - straight);
    const arc = Math.sqrt(Math.max(0, radius ** 2 - overhang ** 2));
    const x = positions.getX(i) * (1 - 2 * (radius - arc) / width);
    positions.setXYZ(i, x, positions.getY(i), z);
    const faceDirection = normals.getY(i);
    if (faceDirection) {
      uv.setXY(i, 0.5 + x / width, 0.5 - faceDirection * z / height);
    } else if (normals.getX(i)) {
      normal.set(Math.sign(x) * arc, 0, Math.sign(z) * overhang).normalize();
      normals.setXYZ(i, normal.x, 0, normal.z);
    }
  }
  return geometry;
}

export function createRigidCard(code, { width = CARD_W, height = CARD_H, isTarot = false, tarotSpec = null, flexible = false } = {}) {
  const group = new THREE.Group();
  const faceTex = isTarot ? getTarotFaceTexture(tarotSpec) : getCardFaceTexture(code, flexible);
  const backTex = getCardBackTexture(isTarot);

  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xe3d4b4, roughness: 0.65 });
  const faceMat = new THREE.MeshPhysicalMaterial({
    map: faceTex,
    roughness: 0.34,
    metalness: 0.02,
    clearcoat: 0.42,
    clearcoatRoughness: 0.24,
  });
  if (flexible) {
    faceMat.roughness = 0.62;
    faceMat.clearcoat = 0.12;
    faceMat.specularIntensity = 0.45;
    faceMat.emissive.set(0xffffff);
    faceMat.emissiveMap = faceTex;
    faceMat.emissiveIntensity = 0;
  }
  const backMat = new THREE.MeshPhysicalMaterial({
    map: backTex,
    roughness: 0.36,
    metalness: 0.05,
    clearcoat: 0.36,
    clearcoatRoughness: 0.26,
  });

  const geo = createCardGeometry(width, 0.003, height, flexible);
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
    ao,
    glowMat,
    aoMat,
    code: isTarot ? tarotSpec.id : code,
    setCode(newCode) {
      this.code = newCode;
      faceMat.map = getCardFaceTexture(newCode, flexible);
      if (flexible) faceMat.emissiveMap = faceMat.map;
      faceMat.needsUpdate = true;
    },
    setWinning(active) {
      glowMat.opacity = active ? 0.56 : 0;
    },
  };
}

export function buildCardsSystem(deck) {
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
    c.group.visible = false;
    group.add(c.group);
  });

  // Keep the dealt cards in world space so the peel shares the table's lighting and depth.
  const playerTableCards = ['AS', 'KS'].map((code) => createRigidCard(code, { flexible: true }));
  const flatCardVertices = playerTableCards.map(({ mesh }) => mesh.geometry.attributes.position.array.slice());
  let peekRequested = false;
  let peekAmount = 0;
  let peekBend = 0;
  let lastBend = 0;
  let liftHeight = 0.116;
  const contactNormal = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();

  function cornerLift(x, z, index, amount) {
    const near = THREE.MathUtils.clamp((z + CARD_H / 2) / CARD_H, 0, 1);
    const inner = THREE.MathUtils.clamp(0.5 + (index === 0 ? -x : x) / CARD_W, 0, 1);
    return amount * liftHeight * near ** 2.65 * (0.79 + 0.21 * inner);
  }

  function bendHoleCards(amount) {
    if (amount === lastBend) return;
    lastBend = amount;
    playerTableCards.forEach(({ mesh }, index) => {
      const positions = mesh.geometry.attributes.position;
      const flat = flatCardVertices[index];
      for (let i = 0; i < positions.count; i++) {
        const offset = i * 3;
        const x = flat[offset];
        const z = flat[offset + 2];
        const lift = cornerLift(x, z, index, amount);
        positions.setY(i, flat[offset + 1] - lift);
        positions.setZ(i, z - lift * 0.43);
      }
      positions.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
      mesh.geometry.computeBoundingSphere();
    });
  }

  function getPeekContact(target, index, finger = 'thumb') {
    const card = playerTableCards[index].group;
    // Sample the same curved surface as the mesh so the pads straddle its edge.
    const guard = finger === 'guard';
    const x = guard ? CARD_W / 2 - 0.003 : -0.052;
    const z = guard ? 0.062 : CARD_H / 2 - 0.012;
    const lift = cornerLift(x, z, index, peekBend);
    const dx = (cornerLift(x + 0.001, z, index, peekBend) - lift) * 1000;
    const dz = (cornerLift(x, z + 0.001, index, peekBend) - lift) * 1000;
    contactNormal.set(dx, 1 - 0.43 * dz, dz).normalize();
    const padOffset = finger === 'thumb' ? 0.008 : guard ? -0.004 : -0.008;
    target.set(x, -lift, z - lift * 0.43).addScaledVector(contactNormal, padOffset);
    card.localToWorld(target);
    target.y = Math.max(0.008, target.y);
    return target;
  }

  function hitTestHole(ndc, camera) {
    raycaster.setFromCamera(ndc, camera);
    return playerTableCards.some(({ group: cardGroup, mesh }, index) =>
      cardGroup.visible && playerCardArrived[index] && !playerFolded && !playerRevealed &&
      raycaster.intersectObject(mesh, false).length > 0);
  }
  const playerTableRest = [
    { pos: new THREE.Vector3(-0.31, 0.005, 0.60), rotY: 0.055 },
    { pos: new THREE.Vector3(-0.175, 0.008, 0.61), rotY: -0.055 },
  ];
  playerTableCards.forEach((c, i) => {
    c.group.position.copy(playerTableRest[i].pos);
    c.group.rotation.set(0, playerTableRest[i].rotY, Math.PI);
    c.group.scale.setScalar(0.88);
    c.group.visible = false;
    group.add(c.group);
  });

  // --- 4. Tarot Français Showcase Fan + 6-card Chien (Act III toggle) ---
  const tarotGroup = new THREE.Group();
  tarotGroup.visible = false;
  const tarotCards = TAROT_SHOWCASE_SPECS.map((spec, idx) => {
    const c = createRigidCard(null, { width: TAROT_W, height: TAROT_H, isTarot: true, tarotSpec: spec });
    const fanAngle = (idx - 2) * 0.22;
    c.group.position.set(Math.sin(fanAngle) * 0.48, 0.007 + idx * 0.003, -0.10 + Math.abs(idx - 2) * 0.036);
    c.group.rotation.set(0, -fanAngle * 0.85, 0);
    tarotGroup.add(c.group);
    return c;
  });
  // Authentic 6-card Chien (3–4 players French Tarot) placed cleanly face-down in front of the fan
  const chienSpec = { id: 'CHIEN_BACK', corner: '✦', symbol: '✦', title: 'Chien', tintA: '#12222e', tintB: '#0b151d', accent: '#966c22' };
  for (let i = 0; i < 6; i++) {
    const chien = createRigidCard(null, { width: TAROT_W * 0.84, height: TAROT_H * 0.84, isTarot: true, tarotSpec: chienSpec });
    const col = i % 3;
    const row = Math.floor(i / 3);
    chien.group.position.set((col - 1) * 0.142, 0.005 + i * 0.0005, 0.22 + row * 0.235);
    chien.group.rotation.set(0, (col - 1) * 0.05 + (row === 0 ? -0.02 : 0.02), Math.PI);
    tarotGroup.add(chien.group);
  }
  group.add(tarotGroup);

  // Four face-up cards form a Coinche trick with hearts as trumps.
  const coincheGroup = new THREE.Group();
  coincheGroup.visible = false;
  const coincheTrick = [
    { code: 'AC', x: -0.08, z: 0.13, yaw: -0.08 },
    { code: '9H', x: -0.23, z: -0.03, yaw: 1.38 },
    { code: 'TC', x: -0.07, z: -0.19, yaw: 3.04 },
    { code: 'JH', x: 0.09, z: -0.02, yaw: -1.42 },
  ];
  coincheTrick.forEach(({ code, x, z, yaw }, index) => {
    const card = createRigidCard(code);
    card.group.position.set(x, 0.005 + index * 0.002, z);
    card.group.rotation.y = yaw;
    coincheGroup.add(card.group);
  });
  group.add(coincheGroup);

  const slides = [];
  const cardsInMotion = new Set();
  const playerCardArrived = [false, false];
  let camilleRevealed = false;
  let playerRevealed = false;
  let playerFlipProgress = 0;
  let camilleFlipProgress = 0;
  let showcaseMode = 'holdem';
  let playerFolded = false;

  function prepareDeal(card, rest, { place = false, reveal = false, onSlide, onArrive, scale = 1 } = {}) {
    card.group.visible = false;
    card.group.scale.setScalar(1);
    cardsInMotion.add(card);
    return {
      card,
      destination: rest.pos,
      place,
      reveal,
      onRelease() {
        slides.push({
          card,
          rest,
          place,
          reveal,
          scale,
          onArrive,
          from: card.group.position.clone(),
          yaw: card.group.rotation.y,
          roll: card.group.rotation.z,
          elapsed: 0,
        });
        onSlide?.();
      },
    };
  }

  function prepareBoardDeal(index, code, audio, onArrive) {
    const { card, restPos, restRotY } = boardSlots[index];
    const pan = (index - 2) * 0.18;
    card.setCode(code);
    card.setWinning(false);
    return prepareDeal(card, { pos: restPos, rotY: restRotY }, {
      place: true,
      reveal: index === 4,
      onSlide: () => audio?.playCardSlide(pan),
      onArrive() {
        audio?.playCardFlip(pan);
        onArrive?.();
      },
    });
  }

  function dealStreet(street, board, { dealerHands, audio, onComplete }) {
    const indices = street === 0 ? [0, 1, 2] : [street + 2];
    deck.draw(); // Burn one card before each community street.
    dealerHands.play(indices.map((index) =>
      prepareBoardDeal(index, board[index], audio, index === indices.at(-1) ? onComplete : undefined)));
  }

  function dealFullOpening(state, { dealerHands, audio, onComplete }) {
    slides.length = 0;
    cardsInMotion.clear();
    deck.setRemaining(52);
    camilleRevealed = false;
    camilleFlipProgress = 0;
    playerRevealed = false;
    playerFlipProgress = 0;
    playerFolded = false;
    peekRequested = false;
    peekAmount = 0;
    peekBend = 0;
    bendHoleCards(0);
    playerCardArrived.fill(false);
    boardSlots.forEach(({ card }) => { card.group.visible = false; card.setWinning(false); });

    const sequence = [];
    for (let i = 0; i < 2; i++) {
      camilleCards[i].setCode(state.opponent[i]);
      camilleCards[i].setWinning(false);
      playerTableCards[i].setCode(state.player[i]);
      const firstRecipient = state.button === 'player' ? 'opponent' : 'player';
      const lastRecipient = firstRecipient === 'player' ? 'opponent' : 'player';
      const deals = {
        opponent: prepareDeal(camilleCards[i], camilleRest[i], {
          scale: 0.86,
          onSlide: () => audio?.playCardSlide(-0.45),
          onArrive: i === 1 && lastRecipient === 'opponent' ? onComplete : undefined,
        }),
        player: prepareDeal(playerTableCards[i], playerTableRest[i], {
          scale: 0.88,
          onSlide: () => audio?.playCardSlide(0),
          onArrive() {
            playerCardArrived[i] = true;
            if (i === 1 && lastRecipient === 'player') onComplete();
          },
        }),
      };
      sequence.push(deals[firstRecipient], deals[lastRecipient]);
    }
    dealerHands.play(sequence);
  }

  function syncHandImmediate(state, street = state.street, phase = state.phase) {
    slides.length = 0;
    cardsInMotion.clear();
    playerCardArrived.fill(true);
    playerFolded = state.folded && phase === 'fold';
    camilleCards[0].setCode(state.opponent[0]);
    camilleCards[1].setCode(state.opponent[1]);
    for (const [cards, rests, scale] of [[camilleCards, camilleRest, 0.86]]) {
      cards.forEach((card, i) => {
        card.group.visible = showcaseMode === 'holdem';
        card.group.position.copy(rests[i].pos);
        card.group.rotation.set(0, rests[i].rotY, Math.PI);
        card.group.scale.setScalar(scale);
        card.aoMat.opacity = 0.72;
      });
    }
    playerTableCards[0].setCode(state.player[0]);
    playerTableCards[1].setCode(state.player[1]);

    camilleRevealed = ['showdown', 'replay', 'all-in'].includes(phase);
    playerRevealed = phase === 'showdown' || phase === 'all-in';
    if (!playerRevealed) playerFlipProgress = 0;
    if (!camilleRevealed) camilleFlipProgress = 0;

    const visibleCount = phase === 'replay' ? state.replayStreet + 3 : street < 0 ? 0 : street + 3;
    const burns = visibleCount > 0 ? visibleCount - 2 : 0;
    deck.setRemaining(52 - 4 - visibleCount - burns);
    const winningSet = new Set();
    const result = phase === 'showdown' ? state.showdown :
      phase === 'replay' && state.replayStreet === 2 ? state.equities[2] : null;
    if (result) {
      const { playerEval, opponentEval } = result;
      if (playerEval.score >= opponentEval.score) playerEval.bestCards.forEach((card) => winningSet.add(card));
      if (opponentEval.score >= playerEval.score) opponentEval.bestCards.forEach((card) => winningSet.add(card));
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
    tarotGroup.visible = mode === 'tarot';
    coincheGroup.visible = mode === 'coinche';
    if (mode !== 'holdem') {
      boardSlots.forEach((s) => { s.card.group.visible = false; });
      camilleCards.forEach((c) => { c.group.visible = false; });
      playerTableCards.forEach((c) => { c.group.visible = false; });
    }
  }

  function update(dt, elapsed, scrollAct = 0, reducedMotion = false) {
    for (let i = slides.length - 1; i >= 0; i--) {
      const slide = slides[i];
      const { card, rest, scale, place, reveal } = slide;
      const slideDuration = place ? 0.24 : 0.34;
      const flipDuration = place && !reveal ? 0.27 : 0;
      const { group: obj } = card;
      slide.elapsed += dt;

      const t = Math.min(1, slide.elapsed / slideDuration);
      const travel = 1 - (1 - t) ** 2;
      const flip = THREE.MathUtils.smoothstep(slide.elapsed - slideDuration, 0, flipDuration || 1);
      obj.position.lerpVectors(slide.from, rest.pos, travel);
      if (place) {
        // Align with the slot before moving over the row of cards already on the table.
        const align = THREE.MathUtils.smoothstep(t, 0, 0.55);
        const forward = THREE.MathUtils.smoothstep(t, 0, 1);
        obj.position.x = THREE.MathUtils.lerp(slide.from.x, rest.pos.x, align);
        obj.position.z = THREE.MathUtils.lerp(slide.from.z, rest.pos.z, forward);
        // Lift the center by half the width as the card turns so its lower edge stays above the felt.
        obj.position.y += Math.sin(Math.PI * flip) * (CARD_W / 2 + 0.003);
      } else {
        obj.position.y += Math.sin(Math.PI * t) * 0.018;
      }
      const roll = reveal ? THREE.MathUtils.lerp(slide.roll, 0, travel) : Math.PI * (1 - flip);
      obj.rotation.set(0, THREE.MathUtils.lerp(slide.yaw, rest.rotY, travel), roll, 'YXZ');
      obj.scale.setScalar(THREE.MathUtils.lerp(1, scale, travel));
      card.aoMat.opacity = 0.72 * (1 - THREE.MathUtils.smoothstep(obj.position.y, 0.01, 0.075));

      if (slide.elapsed >= slideDuration + flipDuration) {
        slides.splice(i, 1);
        cardsInMotion.delete(card);
        slide.onArrive?.();
      }
    }

    // 2. Smooth opponent showdown flip
    const targetFlip = camilleRevealed ? 1 : 0;
    camilleFlipProgress += (targetFlip - camilleFlipProgress) * (1 - Math.exp(-dt * 8));
    camilleCards.forEach((c, idx) => {
      if (!c.group.visible || cardsInMotion.has(c)) return;
      const rest = camilleRest[idx];
      c.group.position.copy(rest.pos);
      c.group.position.y += Math.sin(camilleFlipProgress * Math.PI) * 0.085;
      c.group.rotation.set(0, rest.rotY, Math.PI * (1 - camilleFlipProgress));
    });

    const peekTarget = Number(peekRequested && !playerRevealed && !playerFolded && scrollAct < 0.25 && showcaseMode === 'holdem');
    peekAmount = reducedMotion ? peekTarget : THREE.MathUtils.damp(peekAmount, peekTarget, peekTarget ? 14 : 19, dt);
    if (Math.abs(peekAmount - peekTarget) < 0.002) peekAmount = peekTarget;
    // Let the fingertips close on the edge before the paper flexes.
    peekBend = THREE.MathUtils.smoothstep(peekAmount, 0.55, 0.99);
    bendHoleCards(peekBend);
    const playerFlip = Number(playerRevealed);
    playerFlipProgress = reducedMotion ? playerFlip :
      THREE.MathUtils.damp(playerFlipProgress, playerFlip, 9, dt);
    playerTableCards.forEach((c, idx) => {
      if (cardsInMotion.has(c)) return;
      c.group.visible = playerCardArrived[idx] && showcaseMode === 'holdem';
      if (c.group.visible) {
        const rest = playerTableRest[idx];
        c.group.position.set(rest.pos.x, rest.pos.y, playerFolded ? rest.pos.z - 0.22 : rest.pos.z);
        c.group.position.y += Math.sin(Math.PI * playerFlipProgress) * 0.066;
        c.group.rotation.set(0, rest.rotY, Math.PI * (1 - playerFlipProgress), 'YXZ');
        c.faceMat.emissiveIntensity = 0.3 * peekBend;
        const faceUp = playerFlipProgress > 0.5;
        c.ao.position.set(0, faceUp ? -0.0035 : 0.0035, -0.021 * peekBend);
        c.ao.rotation.z = faceUp ? 0 : Math.PI;
        c.ao.scale.set(1 + 0.12 * peekBend, 1 + 0.05 * peekBend, 1);
        c.aoMat.opacity = 0.68 - 0.24 * peekBend;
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
    dealStreet,
    showAllIn() {
      playerRevealed = true;
      camilleRevealed = true;
    },
    dealFullOpening,
    getPeekContact,
    hitTestHole,
    setPocketPosition(center, depth, height) {
      if (liftHeight !== height) lastBend = -1;
      liftHeight = height;
      playerTableRest[0].pos.setX(center - 0.0675).setZ(depth);
      playerTableRest[1].pos.setX(center + 0.0675).setZ(depth + 0.01);
    },
    get peekAmount() { return peekAmount; },
    setPeek(active) { peekRequested = active; },
    syncHandImmediate,
    setShowcaseMode,
    update,
  };
}
