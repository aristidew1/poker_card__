// First-Person POV 3D Player Hands Rig parented to the Three.js camera.
// Composes 3 true 3D depth layers:
//   1) Back layer: pov-hands-back.webp (tailored dark cuffs, palms & curled back fingers)
//   2) Middle layer: YOUR 2 real PBR Three.js 3D playing cards (A♠, K♠, ...) catching real speakeasy light
//   3) Front layer: pov-hands-thumbs.webp (stylized 3D thumbs gripping the front lower corners + contact shadow)
// Animates smoothly on card arrival, individual card hover lift, hide/privacy tuck, bet impulse, fold,
// and gracefully lowers out of frame as the camera pulls back behind YOUR character on scroll!

import * as THREE from 'three';
import { getCardFaceTexture, getCardBackTexture } from './cards3d.js';

function createThumbShadowTex() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 58);
  g.addColorStop(0, 'rgba(18, 9, 4, 0.45)');
  g.addColorStop(0.6, 'rgba(18, 9, 4, 0.16)');
  g.addColorStop(1, 'rgba(18, 9, 4, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function makeHeldCard(initialCode) {
  const group = new THREE.Group();
  const w = 0.136;
  const h = 0.192;

  const faceMat = new THREE.MeshPhysicalMaterial({
    map: getCardFaceTexture(initialCode),
    roughness: 0.28,
    metalness: 0.02,
    clearcoat: 0.55,
    clearcoatRoughness: 0.18,
  });
  const backMat = new THREE.MeshPhysicalMaterial({
    map: getCardBackTexture(false),
    roughness: 0.34,
    metalness: 0.05,
    clearcoat: 0.38,
    clearcoatRoughness: 0.24,
  });
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xe7d9ba, roughness: 0.65 });

  // Upright BoxGeometry: +z = face (toward player camera), -z = back (away from player)
  const geo = new THREE.BoxGeometry(w, h, 0.0028);
  const mesh = new THREE.Mesh(geo, [edgeMat, edgeMat, edgeMat, edgeMat, faceMat, backMat]);
  mesh.renderOrder = 10;
  group.add(mesh);

  // Subtle winning golden border halo behind card when player wins at showdown
  const glowGeo = new THREE.PlaneGeometry(w + 0.022, h + 0.022);
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xf6cf82,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.position.z = -0.0022;
  glow.renderOrder = 9;
  group.add(glow);

  return {
    group,
    mesh,
    faceMat,
    backMat,
    glowMat,
    code: initialCode,
    setCode(code) {
      this.code = code;
      faceMat.map = getCardFaceTexture(code);
      faceMat.needsUpdate = true;
    },
    setWinning(active) {
      glowMat.opacity = active ? 0.52 : 0;
    },
    setDimmed(dim) {
      const hex = dim ? 0x999184 : 0xffffff;
      faceMat.color.setHex(hex);
      backMat.color.setHex(hex);
    },
  };
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function buildPlayerHandsRig() {
  const root = new THREE.Group();
  root.name = 'PlayerPOVRig';
  // Positioned in camera-local space in front of the player's eyes
  root.position.set(0, -0.24, -0.82);

  const rig = new THREE.Group();
  root.add(rig);

  const loader = new THREE.TextureLoader();
  const backTex = loader.load('/demo/assets/pov-hands-back.webp');
  backTex.colorSpace = THREE.SRGBColorSpace;
  backTex.anisotropy = 4;

  const thumbsTex = loader.load('/demo/assets/pov-hands-thumbs.webp');
  thumbsTex.colorSpace = THREE.SRGBColorSpace;
  thumbsTex.anisotropy = 4;

  // Dimensions of the 3:2 POV hands plane in camera-local meters
  const handW = 0.64;
  const handH = 0.428;

  // Layer 1 (Back): Tailored sleeves, palms & curled back fingers cradling the cards
  const backMat = new THREE.MeshBasicMaterial({
    map: backTex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    opacity: 1.0,
  });
  const backPlane = new THREE.Mesh(new THREE.PlaneGeometry(handW, handH), backMat);
  backPlane.position.set(0, -0.02, -0.012);
  backPlane.renderOrder = 8;
  rig.add(backPlane);

  // Layer 2 (Middle): YOUR 2 real 3D PBR Three.js playing cards fanned cleanly between the hands
  const cardsGroup = new THREE.Group();
  cardsGroup.position.set(0, 0.045, 0.004);
  rig.add(cardsGroup);

  const cardLeft = makeHeldCard('AS');
  const cardRight = makeHeldCard('KS');
  cardLeft.mesh.userData.povCardIndex = 0;
  cardRight.mesh.userData.povCardIndex = 1;
  cardsGroup.add(cardLeft.group, cardRight.group);

  // Soft contact shadows where the left & right thumbs press onto the front lower corners of the cards
  const thumbShadowTex = createThumbShadowTex();
  const shadowMatL = new THREE.MeshBasicMaterial({
    map: thumbShadowTex,
    transparent: true,
    opacity: 0.55,
    depthTest: false,
    depthWrite: false,
  });
  const shadowMatR = shadowMatL.clone();
  const thumbShadowL = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.11), shadowMatL);
  thumbShadowL.position.set(-0.082, 0.012, 0.016);
  thumbShadowL.renderOrder = 11;
  const thumbShadowR = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.11), shadowMatR);
  thumbShadowR.position.set(0.082, 0.012, 0.016);
  thumbShadowR.renderOrder = 11;
  rig.add(thumbShadowL, thumbShadowR);

  // Layer 3 (Front): Stylized 3D thumbs gripping cleanly over the lower front edges of the 3D cards!
  const thumbsMat = new THREE.MeshBasicMaterial({
    map: thumbsTex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    opacity: 1.0,
  });
  const thumbsPlane = new THREE.Mesh(new THREE.PlaneGeometry(handW, handH), thumbsMat);
  thumbsPlane.position.set(0, -0.02, 0.022);
  thumbsPlane.renderOrder = 12;
  rig.add(thumbsPlane);

  // Ensure the 3D cards render cleanly between backPlane (8) and thumbsPlane (12) without table clipping
  for (const c of [cardLeft, cardRight]) {
    c.mesh.material.forEach((m) => {
      m.depthTest = false;
      m.depthWrite = false;
    });
    c.glowMat.depthTest = false;
  }

  // --- Interactive & Choreography Animation States ---
  const state = {
    cardsHeldCount: 0, // 0 -> 1 -> 2 as Croupière deals them into your hands!
    spreadCurrent: 0,
    spreadTarget: 0,
    visiblePrivacy: true,
    folded: false,
    hoveredCard: -1, // -1 | 0 | 1
    hoverLift0: 0,
    hoverLift1: 0,
    tuckCurrent: 0, // 0 = proudly held open, 1 = tucked down for privacy
    betPulse: 0,
    foldDrop: 0,
  };

  function setCards(codes) {
    cardLeft.setCode(codes[0]);
    cardRight.setCode(codes[1]);
  }

  function resetForDeal() {
    state.cardsHeldCount = 0;
    state.spreadTarget = 0;
    state.folded = false;
    state.visiblePrivacy = true;
    cardLeft.group.visible = false;
    cardRight.group.visible = false;
    cardLeft.setWinning(false);
    cardRight.setWinning(false);
    cardLeft.setDimmed(false);
    cardRight.setDimmed(false);
  }

  function catchDealtCard(idx) {
    state.cardsHeldCount = Math.max(state.cardsHeldCount, idx + 1);
    if (idx === 0) {
      cardLeft.group.visible = true;
      state.spreadTarget = 0.45;
    } else if (idx === 1) {
      cardRight.group.visible = true;
      state.spreadTarget = 1.0;
    }
  }

  function showImmediate(codes, { folded = false, winningSet = new Set() } = {}) {
    setCards(codes);
    state.cardsHeldCount = 2;
    state.spreadTarget = folded ? 0.15 : 1.0;
    state.folded = folded;
    cardLeft.group.visible = !folded;
    cardRight.group.visible = !folded;
    cardLeft.setWinning(winningSet.has(codes[0]));
    cardRight.setWinning(winningSet.has(codes[1]));
    cardLeft.setDimmed(folded);
    cardRight.setDimmed(folded);
  }

  function setPrivacyVisible(visible) {
    state.visiblePrivacy = visible;
  }

  function setHoveredCard(index) {
    state.hoveredCard = index;
  }

  function triggerBetImpulse() {
    state.betPulse = 1.0;
  }

  function update(dt, elapsed, pointerX, pointerY, scrollAct, aspect) {
    const k = 1 - Math.exp(-dt * 8.5);

    // Smoothly lower and fade out POV hands as camera pulls back behind YOUR character!
    const povExit = smoothstep(0.05, 0.28, scrollAct);
    const opacity = 1 - povExit;
    root.visible = opacity > 0.01;
    if (!root.visible) return;

    // Responsive scale & vertical clearance for mobile portrait vs desktop
    const isPortrait = aspect < 0.85;
    const narrowScale = isPortrait ? Math.max(0.64, aspect * 0.96) : 1.0;
    // Slight shift left on wide desktop so hands balance majestically opposite the bottom-right dock
    const baseOffsetX = aspect > 1.15 ? -0.055 : 0.0;
    const baseOffsetY = isPortrait ? -0.15 : -0.235;
    root.position.set(baseOffsetX, baseOffsetY, -0.82);
    root.scale.setScalar(narrowScale);

    // Smooth animation scalars
    state.spreadCurrent += (state.spreadTarget - state.spreadCurrent) * k;
    const targetTuck = state.visiblePrivacy ? 0 : 1;
    state.tuckCurrent += (targetTuck - state.tuckCurrent) * k;
    const targetFold = state.folded ? 1 : 0;
    state.foldDrop += (targetFold - state.foldDrop) * k;
    state.betPulse *= Math.exp(-dt * 7.5);

    state.hoverLift0 += ((state.hoveredCard === 0 ? 1 : 0) - state.hoverLift0) * k;
    state.hoverLift1 += ((state.hoveredCard === 1 ? 1 : 0) - state.hoverLift1) * k;

    // Whole hands rig motion: rises as cards arrive, dips gently on privacy/fold/scroll-out, breathes organically
    const arrivalLift = (1 - Math.min(1, state.cardsHeldCount / 2)) * -0.11;
    const breathY = Math.sin(elapsed * 1.65) * 0.0045;
    const breathRoll = Math.cos(elapsed * 1.15) * 0.009;

    rig.position.y =
      arrivalLift +
      breathY -
      state.tuckCurrent * 0.085 -
      state.foldDrop * 0.14 -
      povExit * 0.36 +
      state.betPulse * 0.018;
    rig.position.z = -state.tuckCurrent * 0.04 - state.betPulse * 0.02;

    // Subtle tactile mouse parallax tilting the cards into the warm overhead lamp sheen!
    rig.rotation.x = -0.10 - state.tuckCurrent * 0.72 - pointerY * 0.055 - state.betPulse * 0.09;
    rig.rotation.y = pointerX * 0.085;
    rig.rotation.z = breathRoll - pointerX * 0.028;

    // Left & Right card fanning inside your grip
    const spread = state.spreadCurrent;
    const fanX = 0.052 * spread;
    const fanAngle = 0.145 * spread;

    cardLeft.group.position.set(-fanX, 0.006 + state.hoverLift0 * 0.026, 0.0);
    cardLeft.group.rotation.set(-0.04, 0.06 * spread, fanAngle + state.hoverLift0 * 0.035);

    cardRight.group.position.set(fanX, 0.004 + state.hoverLift1 * 0.026, 0.005);
    cardRight.group.rotation.set(-0.04, -0.06 * spread, -fanAngle - state.hoverLift1 * 0.035);

    // Sync opacity across layers during scroll pullback
    backMat.opacity = opacity;
    thumbsMat.opacity = opacity;
    shadowMatL.opacity = opacity * (cardLeft.group.visible ? 0.55 : 0);
    shadowMatR.opacity = opacity * (cardRight.group.visible ? 0.55 : 0);
    for (const c of [cardLeft, cardRight]) {
      c.faceMat.transparent = opacity < 0.99;
      c.faceMat.opacity = opacity;
      c.backMat.transparent = opacity < 0.99;
      c.backMat.opacity = opacity;
    }
  }

  return {
    root,
    hitMeshes: [cardLeft.mesh, cardRight.mesh],
    setCards,
    resetForDeal,
    catchDealtCard,
    showImmediate,
    setPrivacyVisible,
    setHoveredCard,
    triggerBetImpulse,
    update,
  };
}
