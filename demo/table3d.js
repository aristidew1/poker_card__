// Procedural 3D PBR Speakeasy Poker Table (oval felt, mahogany racetrack,
// saddle-leather padded rail, brushed brass cupholders, dealing shoe & deck).

import * as THREE from 'three';

function createStadiumShape(halfStraight, radius) {
  const shape = new THREE.Shape();
  shape.absarc(-halfStraight, 0, radius, Math.PI * 0.5, Math.PI * 1.5, false);
  shape.absarc(halfStraight, 0, radius, -Math.PI * 0.5, Math.PI * 0.5, false);
  shape.closePath();
  return shape;
}

function createFeltTextures() {
  const w = 1024;
  const h = 512;

  // Color diffuse map: deep forest speakeasy felt + woven noise + gold betting oval
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const ctx = colorCanvas.getContext('2d');

  // Warm overhead spotlight falloff baked subtly with real lighting on top
  const baseGrad = ctx.createRadialGradient(w * 0.5, h * 0.48, 25, w * 0.5, h * 0.5, w * 0.52);
  baseGrad.addColorStop(0, '#164631');
  baseGrad.addColorStop(0.55, '#0f3424');
  baseGrad.addColorStop(1, '#081d14');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Fine woven wool micro-texture
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const px = (i >> 2) % w;
    const py = (i >> 2) / w | 0;
    const weave = ((px + py) & 1) ? 3 : -3;
    const grain = (Math.random() - 0.5) * 14 + weave;
    d[i] = Math.max(0, Math.min(255, d[i] + grain * 0.7));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + grain));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + grain * 0.8));
  }
  ctx.putImageData(img, 0, 0);

  // Subtle gold double-pinline Art Déco betting track
  ctx.save();
  ctx.strokeStyle = 'rgba(229, 191, 122, 0.34)';
  ctx.lineWidth = 2.4;
  drawRoundedTrack(ctx, w * 0.5, h * 0.5, w * 0.37, h * 0.33);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(229, 191, 122, 0.14)';
  ctx.lineWidth = 1.2;
  drawRoundedTrack(ctx, w * 0.5, h * 0.5, w * 0.355, h * 0.305);
  ctx.stroke();

  // Delicate center emblem watermark (Local Poker spade diamond)
  ctx.translate(w * 0.5, h * 0.52);
  ctx.strokeStyle = 'rgba(232, 196, 130, 0.13)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.lineTo(54, 0);
  ctx.lineTo(0, 34);
  ctx.lineTo(-54, 0);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = 'rgba(232, 196, 130, 0.12)';
  ctx.font = '600 13px "DM Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LOCAL  ♠  POKER', 0, 0);
  ctx.restore();

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  // Roughness / bump texture for wool fibers
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bctx = bumpCanvas.getContext('2d');
  const bimg = bctx.createImageData(512, 512);
  for (let i = 0; i < bimg.data.length; i += 4) {
    const v = 165 + (Math.random() - 0.5) * 75;
    bimg.data[i] = bimg.data[i + 1] = bimg.data[i + 2] = v;
    bimg.data[i + 3] = 255;
  }
  bctx.putImageData(bimg, 0, 0);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(6, 3);

  return { map, bumpMap };
}

function drawRoundedTrack(ctx, cx, cy, rx, ry) {
  const straight = Math.max(0, rx - ry);
  ctx.beginPath();
  ctx.arc(cx - straight, cy, ry, Math.PI * 0.5, Math.PI * 1.5);
  ctx.arc(cx + straight, cy, ry, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.closePath();
}

function createLeatherTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#311a10';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle dark leather pebble grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 1 + Math.random() * 2.4;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(84, 46, 26, 0.22)' : 'rgba(14, 6, 3, 0.28)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 2);
  return tex;
}

function createWoodTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#24120a';
  ctx.fillRect(0, 0, 512, 256);
  for (let y = 0; y < 256; y += 2) {
    const alpha = 0.08 + Math.sin(y * 0.14) * 0.06 + Math.random() * 0.05;
    ctx.fillStyle = y % 4 === 0 ? `rgba(110, 54, 24, ${alpha})` : `rgba(10, 4, 2, ${alpha})`;
    ctx.fillRect(0, y, 512, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  return tex;
}

export function buildPokerTable() {
  const group = new THREE.Group();
  group.name = 'SpeakeasyTable';

  // Table dimensions in world meters: ~3.7m wide x 2.05m deep, felt at y = 0
  const halfStraight = 0.85;
  const feltRadius = 0.86;

  // 1. Felt surface (Extrude top flat at y = 0)
  const feltShape = createStadiumShape(halfStraight, feltRadius);
  const feltGeo = new THREE.ShapeGeometry(feltShape, 48);
  feltGeo.rotateX(-Math.PI / 2);

  // Normalize UVs cleanly to [0..1] across bounding box
  feltGeo.computeBoundingBox();
  const bb = feltGeo.boundingBox;
  const pos = feltGeo.attributes.position;
  const uv = feltGeo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) - bb.min.x) / (bb.max.x - bb.min.x);
    const v = 1 - (pos.getZ(i) - bb.min.z) / (bb.max.z - bb.min.z);
    uv.setXY(i, u, v);
  }

  const { map: feltMap, bumpMap: feltBump } = createFeltTextures();
  const feltMat = new THREE.MeshStandardMaterial({
    map: feltMap,
    bumpMap: feltBump,
    bumpScale: 0.008,
    roughness: 0.92,
    metalness: 0.02,
  });
  const feltMesh = new THREE.Mesh(feltGeo, feltMat);
  feltMesh.receiveShadow = true;
  group.add(feltMesh);

  // 2. Mahogany wood racetrack rim (slightly raised by 1.2cm around the felt)
  const woodOuter = createStadiumShape(halfStraight, feltRadius + 0.13);
  const woodHole = createStadiumShape(halfStraight, feltRadius - 0.02);
  woodOuter.holes.push(woodHole);
  const woodGeo = new THREE.ExtrudeGeometry(woodOuter, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 3,
    curveSegments: 48,
  });
  woodGeo.rotateX(Math.PI / 2);
  woodGeo.translate(0, 0.012, 0);

  const woodMat = new THREE.MeshPhysicalMaterial({
    map: createWoodTexture(),
    color: 0x6b3a1e,
    roughness: 0.28,
    metalness: 0.06,
    clearcoat: 0.55,
    clearcoatRoughness: 0.18,
  });
  const woodMesh = new THREE.Mesh(woodGeo, woodMat);
  woodMesh.receiveShadow = true;
  woodMesh.castShadow = true;
  group.add(woodMesh);

  // 3. Padded saddle-leather outer rail (Tubular oval cushion)
  const railRadius = feltRadius + 0.165;
  const railPoints = [];
  const railSamples = 96;
  const railShape = createStadiumShape(halfStraight, railRadius);
  const spaced = railShape.getSpacedPoints(railSamples);
  for (const pt of spaced) {
    railPoints.push(new THREE.Vector3(pt.x, 0.052, pt.y));
  }
  const railCurve = new THREE.CatmullRomCurve3(railPoints, true);
  const railGeo = new THREE.TubeGeometry(railCurve, 128, 0.088, 18, true);
  // Slightly flatten the leather bolster vertically
  railGeo.scale(1, 0.78, 1);

  const leatherTex = createLeatherTexture();
  const leatherMat = new THREE.MeshPhysicalMaterial({
    map: leatherTex,
    bumpMap: leatherTex,
    bumpScale: 0.004,
    color: 0x5c301c,
    roughness: 0.36,
    metalness: 0.04,
    clearcoat: 0.32,
    clearcoatRoughness: 0.28,
  });
  const railMesh = new THREE.Mesh(railGeo, leatherMat);
  railMesh.castShadow = true;
  railMesh.receiveShadow = true;
  group.add(railMesh);

  // 4. Thin brushed-brass inlay bead between felt and leather
  const brassPoints = createStadiumShape(halfStraight, feltRadius + 0.015)
    .getSpacedPoints(96)
    .map((pt) => new THREE.Vector3(pt.x, 0.014, pt.y));
  const brassGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(brassPoints, true), 96, 0.006, 8, true);
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xdcb46c,
    metalness: 0.88,
    roughness: 0.24,
  });
  const brassBead = new THREE.Mesh(brassGeo, brassMat);
  group.add(brassBead);

  // 5. Under-table mahogany apron / skirt so low-angle cameras never see underside gaps
  const apronShape = createStadiumShape(halfStraight, feltRadius + 0.17);
  const apronGeo = new THREE.ExtrudeGeometry(apronShape, {
    depth: 0.34,
    bevelEnabled: false,
    curveSegments: 36,
  });
  apronGeo.rotateX(Math.PI / 2);
  apronGeo.translate(0, -0.02, 0);
  const apronMesh = new THREE.Mesh(
    apronGeo,
    new THREE.MeshStandardMaterial({ color: 0x160c07, roughness: 0.65, metalness: 0.1 }),
  );
  group.add(apronMesh);

  // 6. Brushed brass cupholders recessed along the mahogany racetrack
  const cupPositions = [
    [-1.12, 0.72],
    [1.12, 0.72],
    [-1.12, -0.72],
    [1.12, -0.72],
    [0.52, 0.91],
    [-0.52, 0.91],
  ];
  const cupRingGeo = new THREE.TorusGeometry(0.046, 0.007, 10, 24);
  cupRingGeo.rotateX(Math.PI / 2);
  const cupWellGeo = new THREE.CylinderGeometry(0.041, 0.038, 0.018, 20);
  const cupWellMat = new THREE.MeshStandardMaterial({ color: 0x090605, roughness: 0.4, metalness: 0.6 });
  for (const [cx, cz] of cupPositions) {
    const ring = new THREE.Mesh(cupRingGeo, brassMat);
    ring.position.set(cx, 0.022, cz);
    group.add(ring);
    const well = new THREE.Mesh(cupWellGeo, cupWellMat);
    well.position.set(cx, 0.014, cz);
    group.add(well);
  }

  // 7. Dealer shoe & 3D deck resting on the felt in front of the croupière (north side)
  const shoeGroup = new THREE.Group();
  shoeGroup.position.set(-0.24, 0.001, -0.56);
  shoeGroup.rotation.y = 0.24;

  // Mahogany & brass shoe cradle
  const shoeBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.145, 0.018, 0.21),
    woodMat,
  );
  shoeBase.position.y = 0.009;
  shoeBase.castShadow = true;
  shoeBase.receiveShadow = true;
  shoeGroup.add(shoeBase);

  const brassTrim = new THREE.Mesh(
    new THREE.BoxGeometry(0.15, 0.006, 0.018),
    brassMat,
  );
  brassTrim.position.set(0, 0.019, 0.095);
  shoeGroup.add(brassTrim);

  // Stacked 52-card ivory block inside the shoe with crimson ornate back on top
  const deckGeo = new THREE.BoxGeometry(0.118, 0.036, 0.165);
  const deckEdgeMat = new THREE.MeshStandardMaterial({ color: 0xe6dac0, roughness: 0.72 });
  const deckTopMat = new THREE.MeshStandardMaterial({ color: 0x6b1e23, roughness: 0.42 });
  const deckMesh = new THREE.Mesh(deckGeo, [
    deckEdgeMat, deckEdgeMat, deckTopMat, deckEdgeMat, deckEdgeMat, deckEdgeMat,
  ]);
  deckMesh.position.set(0, 0.036, -0.005);
  deckMesh.castShadow = true;
  shoeGroup.add(deckMesh);
  group.add(shoeGroup);

  // Dealer button ('D') ivory-brass puck near Camille / Player
  const dealerBtn = new THREE.Group();
  const btnBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.046, 0.014, 28),
    new THREE.MeshPhysicalMaterial({ color: 0xf4ead4, roughness: 0.25, clearcoat: 0.5 }),
  );
  btnBody.castShadow = true;
  dealerBtn.add(btnBody);
  const btnRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.038, 0.003, 8, 28),
    brassMat,
  );
  btnRing.rotation.x = Math.PI / 2;
  btnRing.position.y = 0.007;
  dealerBtn.add(btnRing);
  dealerBtn.position.set(0.42, 0.008, 0.34);
  group.add(dealerBtn);

  return {
    group,
    shoeOrigin: new THREE.Vector3(-0.22, 0.055, -0.49),
    dealerButton: dealerBtn,
  };
}
