// Procedural 3D PBR Speakeasy Poker Table (oval felt, mahogany racetrack,
// saddle-leather padded rail, brushed brass cupholders, whiskey tumblers,
// turned mahogany twin pedestals + brass footrest + dark walnut parquet floor,
// dealing shoe & deck, and procedural 3D PBR Speakeasy club armchairs).

import * as THREE from 'three';
import { CARD_H, CARD_W, createCardGeometry, getCardBackTexture } from './cards3d.js';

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

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const ctx = colorCanvas.getContext('2d');

  const baseGrad = ctx.createRadialGradient(w * 0.5, h * 0.48, 25, w * 0.5, h * 0.5, w * 0.52);
  baseGrad.addColorStop(0, '#1d533a');
  baseGrad.addColorStop(0.55, '#143d2b');
  baseGrad.addColorStop(1, '#0a281c');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const px = (i >> 2) % w;
    const py = ((i >> 2) / w) | 0;
    const weave = (px + py) & 1 ? 3 : -3;
    const grain = (Math.random() - 0.5) * 14 + weave;
    d[i] = Math.max(0, Math.min(255, d[i] + grain * 0.7));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + grain));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + grain * 0.8));
  }
  ctx.putImageData(img, 0, 0);

  ctx.save();
  ctx.strokeStyle = 'rgba(177, 154, 111, 0.32)';
  ctx.lineWidth = 2.4;
  drawRoundedTrack(ctx, w * 0.5, h * 0.5, w * 0.37, h * 0.33);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(164, 213, 185, 0.16)';
  ctx.lineWidth = 1.2;
  drawRoundedTrack(ctx, w * 0.5, h * 0.5, w * 0.355, h * 0.305);
  ctx.stroke();

  ctx.translate(w * 0.5, h * 0.52);
  ctx.strokeStyle = 'rgba(164, 213, 185, 0.15)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.lineTo(54, 0);
  ctx.lineTo(0, 34);
  ctx.lineTo(-54, 0);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = 'rgba(164, 213, 185, 0.14)';
  ctx.font = '600 13px "DM Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LOCAL  ♠  POKER', 0, 0);
  ctx.restore();

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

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

function createLeatherTexture(repeatX = 10, repeatY = 2) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#534347';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 1 + Math.random() * 2.4;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(109, 77, 84, 0.22)' : 'rgba(24, 13, 17, 0.28)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

function createWoodTexture(repeatX = 4, repeatY = 2) {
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
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

function createParquetFloorTexture() {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#120a05';
  ctx.fillRect(0, 0, size, size);

  // Classic dark varnished Speakeasy walnut planks across the salon floor
  const plankH = 16;
  const plankW = 128;
  const rows = size / plankH;
  for (let row = 0; row < rows; row++) {
    const y = row * plankH;
    const offset = ((row * 3) % 4) * 32;
    for (let col = -1; col < size / plankW + 1; col++) {
      const x = col * plankW + offset;
      const shade = 18 + ((row * 7 + col * 13) & 7) * 2.1;
      ctx.fillStyle = `rgb(${Math.round(shade * 1.45)}, ${Math.round(shade * 0.82)}, ${Math.round(shade * 0.45)})`;
      ctx.fillRect(x + 1, y + 1, plankW - 1.5, plankH - 1.5);
      ctx.fillStyle = 'rgba(82, 40, 18, 0.10)';
      ctx.fillRect(x + 2, y + 4, plankW - 3, 2);
      ctx.fillStyle = 'rgba(6, 3, 1, 0.15)';
      ctx.fillRect(x + 2, y + 10, plankW - 3, 2);
    }
  }

  // Smooth radial vignette + alpha feathering into obsidian (#0a0705) so NO circular horizon edge ever appears!
  const half = size * 0.5;
  const darkGrad = ctx.createRadialGradient(half, half, size * 0.18, half, half, size * 0.48);
  darkGrad.addColorStop(0.0, 'rgba(10, 7, 5, 0.0)');
  darkGrad.addColorStop(0.62, 'rgba(10, 7, 5, 0.55)');
  darkGrad.addColorStop(1.0, 'rgba(10, 7, 5, 1.0)');
  ctx.fillStyle = darkGrad;
  ctx.fillRect(0, 0, size, size);

  ctx.globalCompositeOperation = 'destination-in';
  const alphaGrad = ctx.createRadialGradient(half, half, size * 0.22, half, half, size * 0.485);
  alphaGrad.addColorStop(0.0, 'rgba(0, 0, 0, 1.0)');
  alphaGrad.addColorStop(0.68, 'rgba(0, 0, 0, 0.85)');
  alphaGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = alphaGrad;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createFloorShadowTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 22, 128, 128, 122);
  g.addColorStop(0, 'rgba(2, 1, 1, 0.88)');
  g.addColorStop(0.55, 'rgba(2, 1, 1, 0.56)');
  g.addColorStop(1, 'rgba(2, 1, 1, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

// Procedural 3D PBR Speakeasy Leather Club Armchair
// Floor sits at y = 0 in chair local space (placed at world y = -0.76).
// Seat cushion top at y = 0.44 (~32cm below table felt), backrest crest at y = 0.98 (+22cm above table felt).
export function buildSpeakeasyClubChair({
  leatherMat,
  woodMat,
  brassMat,
  shadowMat,
  openBackTop = false,
} = {}) {
  const chair = new THREE.Group();
  chair.name = 'SpeakeasyClubChair3D';

  const chairLeather =
    leatherMat ??
    new THREE.MeshPhysicalMaterial({
      map: createLeatherTexture(3, 2),
      color: 0x69323e,
      roughness: 0.38,
      metalness: 0.04,
      clearcoat: 0.34,
      clearcoatRoughness: 0.28,
    });
  const chairWood =
    woodMat ??
    new THREE.MeshPhysicalMaterial({
      map: createWoodTexture(2, 2),
      color: 0x522a14,
      roughness: 0.32,
      clearcoat: 0.5,
    });
  const chairBrass =
    brassMat ??
    new THREE.MeshStandardMaterial({
      color: 0xb49665,
      metalness: 0.78,
      roughness: 0.42,
    });

  // 1. Soft floor contact shadow
  if (shadowMat) {
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.92), shadowMat);
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.004;
    chair.add(sh);
  }

  // 2. Four tapered mahogany legs with brushed-brass ferrules
  const legGeo = new THREE.CylinderGeometry(0.024, 0.015, 0.34, 12);
  const ferruleGeo = new THREE.CylinderGeometry(0.0175, 0.015, 0.05, 12);
  const legPositions = [
    [-0.24, 0.17, 0.22, -0.06, 0.06],
    [0.24, 0.17, 0.22, -0.06, -0.06],
    [-0.24, 0.17, -0.22, 0.08, 0.05],
    [0.24, 0.17, -0.22, 0.08, -0.05],
  ];
  for (const [lx, ly, lz, rx, rz] of legPositions) {
    const leg = new THREE.Mesh(legGeo, chairWood);
    leg.position.set(lx, ly, lz);
    leg.rotation.set(rx, 0, rz);
    leg.castShadow = true;
    chair.add(leg);

    const ferrule = new THREE.Mesh(ferruleGeo, chairBrass);
    ferrule.position.set(lx * 1.03, 0.025, lz * 1.04);
    chair.add(ferrule);
  }

  // 3. Mahogany lower seat apron frame
  const seatFrame = new THREE.Mesh(new THREE.CylinderGeometry(0.325, 0.31, 0.085, 24), chairWood);
  seatFrame.scale.set(1.06, 1.0, 0.96);
  seatFrame.position.set(0, 0.35, 0.02);
  seatFrame.castShadow = true;
  seatFrame.receiveShadow = true;
  chair.add(seatFrame);

  // 4. Deep tufted leather seat cushion
  const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.315, 0.325, 0.11, 24), chairLeather);
  cushion.scale.set(1.04, 1.0, 0.94);
  cushion.position.set(0, 0.435, 0.03);
  cushion.castShadow = true;
  cushion.receiveShadow = true;
  chair.add(cushion);

  // 5. Enveloping curved barrel-back shell (wraps from -108° to +108° around the back -Z!)
  // For south player-back (which already paints its own upper tufted headrest), keep a lower sculpted
  // tub shell so there is ZERO z-fighting with player-back.webp while giving solid 3D chair volume!
  const backHeight = openBackTop ? 0.38 : 0.69;
  const backArc = Math.PI * 1.18;
  const backStart = Math.PI - backArc * 0.5; // centered around -Z (angle = PI in CylinderGeometry)

  // Build thick curved backrest wall (outer mahogany/leather shell + inner padded leather + top crest bolster)
  // Modulate top-edge vertex Y along the arc so the shell follows the exact sloped crown of `crestMesh` (zero corner spikes!)
  const crownDrop = openBackTop ? 0.06 : 0.16;
  function sculptBackrestShell(radiusTop, radiusBottom) {
    const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, backHeight, 28, 4, true, backStart, backArc);
    const pAttr = geo.attributes.position;
    const uAttr = geo.attributes.uv;
    for (let i = 0; i < pAttr.count; i++) {
      const u = uAttr.getX(i); // 0..1 across backArc
      const v = uAttr.getY(i); // 0 at bottom -> 1 at top
      const centerCrown = Math.sin(u * Math.PI);
      const drop = (1 - centerCrown) * crownDrop * Math.pow(v, 1.35);
      pAttr.setY(i, pAttr.getY(i) - drop - 0.008 * v);
    }
    geo.scale(1.08, 1.0, 0.95);
    geo.computeVertexNormals();
    return geo;
  }

  const backOuterGeo = sculptBackrestShell(0.355, 0.335);
  const backOuterMat = chairLeather.clone();
  backOuterMat.side = THREE.DoubleSide;
  const backOuter = new THREE.Mesh(backOuterGeo, backOuterMat);
  backOuter.position.set(0, 0.38 + backHeight * 0.5, 0.01);
  backOuter.castShadow = true;
  backOuter.receiveShadow = true;
  chair.add(backOuter);

  // Inner padded shell (3cm inside outer shell) so rim has solid sculptural thickness
  const backInnerGeo = sculptBackrestShell(0.322, 0.305);
  const backInner = new THREE.Mesh(backInnerGeo, backOuterMat);
  backInner.position.set(0, 0.38 + backHeight * 0.5, 0.01);
  chair.add(backInner);

  // 6. Rolled leather crest rail + brushed brass upholstery studs along the arched top rim!
  const crestPoints = [];
  const samples = 24;
  for (let i = 0; i <= samples; i++) {
    const f = i / samples;
    const ang = backStart + f * backArc;
    // Slight crown arch higher in the middle of the backrest, sloping smoothly into armrests at ends!
    const centerCrown = Math.sin(f * Math.PI);
    const rx = Math.sin(ang) * 0.342 * 1.08;
    const rz = Math.cos(ang) * 0.342 * 0.95 + 0.01;
    const ry = 0.38 + backHeight - (1 - centerCrown) * (openBackTop ? 0.06 : 0.16);
    crestPoints.push(new THREE.Vector3(rx, ry, rz));
  }
  const crestCurve = new THREE.CatmullRomCurve3(crestPoints, false);
  const crestGeo = new THREE.TubeGeometry(crestCurve, 32, 0.036, 12, false);
  const crestMesh = new THREE.Mesh(crestGeo, chairLeather);
  crestMesh.castShadow = true;
  crestMesh.receiveShadow = true;
  chair.add(crestMesh);

  // Brushed-brass upholstery nailhead studs along the crest curve
  const studGeo = new THREE.SphereGeometry(0.0062, 8, 8);
  const studCount = 15;
  const studs = new THREE.InstancedMesh(studGeo, chairBrass, studCount - 1);
  const studTransform = new THREE.Matrix4();
  for (let i = 1; i < studCount; i++) {
    const t = i / studCount;
    const p = crestCurve.getPoint(t);
    // Offset slightly outward & upward along the crest rim so they catch warm sconce glints
    const radialLen = Math.hypot(p.x, p.z) || 1;
    studTransform.makeTranslation(p.x + (p.x / radialLen) * 0.022, p.y + 0.018, p.z + (p.z / radialLen) * 0.022);
    studs.setMatrixAt(i - 1, studTransform);
  }
  chair.add(studs);

  // 7. Curved leather/mahogany side armrest bolsters sweeping down to the front posts
  for (const side of [-1, 1]) {
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.35, 0.38 + backHeight - (openBackTop ? 0.06 : 0.16), -0.05),
      new THREE.Vector3(side * 0.36, 0.67, 0.10),
      new THREE.Vector3(side * 0.34, 0.63, 0.25),
      new THREE.Vector3(side * 0.31, 0.42, 0.26),
    ]);
    const armMesh = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 18, 0.032, 10, false), chairLeather);
    armMesh.castShadow = true;
    armMesh.receiveShadow = true;
    chair.add(armMesh);
  }

  return chair;
}

// Subtle Speakeasy whiskey tumbler resting inside a brass cupholder
function buildWhiskeyTumbler() {
  const g = new THREE.Group();
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.08,
    metalness: 0.02,
    // Alpha blending keeps the small glasses translucent in the main render pass.
    transparent: true,
    opacity: 0.30,
    depthWrite: false,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.029, 0.078, 20, 1, true), glassMat);
  glass.position.y = 0.044;
  g.add(glass);

  // Heavy crystal base
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.0295, 0.0285, 0.014, 20), glassMat);
  base.position.y = 0.008;
  g.add(base);

  // Warm glowing amber bourbon inside
  const amberMat = new THREE.MeshPhysicalMaterial({
    color: 0xb5530e,
    emissive: 0x3b1602,
    emissiveIntensity: 0.55,
    roughness: 0.14,
    metalness: 0.0,
    transparent: true,
    opacity: 0.86,
    clearcoat: 0.9,
  });
  const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.0305, 0.028, 0.036, 18), amberMat);
  liquid.position.y = 0.032;
  g.add(liquid);

  // Small ice cube catching spotlight highlight
  const ice = new THREE.Mesh(
    new THREE.BoxGeometry(0.019, 0.018, 0.019),
    new THREE.MeshPhysicalMaterial({
      color: 0xfff5e4,
      roughness: 0.12,
      transparent: true,
      opacity: 0.55,
      clearcoat: 0.9,
    }),
  );
  ice.position.set(0.004, 0.041, -0.003);
  ice.rotation.set(0.25, 0.6, 0.18);
  g.add(ice);

  return g;
}

export function buildPokerTable() {
  const group = new THREE.Group();
  group.name = 'SpeakeasyTable';

  const halfStraight = 0.85;
  const feltRadius = 0.86;
  const FLOOR_Y = -0.76;

  // 1. Felt surface (Extrude top flat at y = 0)
  const feltShape = createStadiumShape(halfStraight, feltRadius);
  const feltGeo = new THREE.ShapeGeometry(feltShape, 48);
  feltGeo.rotateX(-Math.PI / 2);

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
    bumpScale: 0.0105,
    roughness: 0.92,
    metalness: 0.02,
  });
  const feltMesh = new THREE.Mesh(feltGeo, feltMat);
  feltMesh.receiveShadow = true;
  group.add(feltMesh);

  // 2. Mahogany wood racetrack rim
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
    map: createWoodTexture(4, 2),
    color: 0x65443e,
    roughness: 0.28,
    metalness: 0.06,
    clearcoat: 0.55,
    clearcoatRoughness: 0.18,
  });
  const woodMesh = new THREE.Mesh(woodGeo, woodMat);
  woodMesh.receiveShadow = true;
  woodMesh.castShadow = true;
  group.add(woodMesh);

  // 3. Padded saddle-leather outer rail
  const railRadius = feltRadius + 0.165;
  const railPoints = [];
  const railShape = createStadiumShape(halfStraight, railRadius);
  const spaced = railShape.getSpacedPoints(96);
  for (const pt of spaced) {
    railPoints.push(new THREE.Vector3(pt.x, 0.052, pt.y));
  }
  const railCurve = new THREE.CatmullRomCurve3(railPoints, true);
  const railGeo = new THREE.TubeGeometry(railCurve, 128, 0.088, 18, true);
  railGeo.scale(1, 0.78, 1);

  const leatherTex = createLeatherTexture(10, 2);
  const leatherMat = new THREE.MeshPhysicalMaterial({
    map: leatherTex,
    bumpMap: leatherTex,
    bumpScale: 0.004,
    color: 0x743340,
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
    color: 0xb49665,
    metalness: 0.78,
    roughness: 0.42,
  });
  const brassBead = new THREE.Mesh(brassGeo, brassMat);
  group.add(brassBead);

  // 5. Under-table mahogany apron / skirt
  const apronShape = createStadiumShape(halfStraight, feltRadius + 0.16);
  const apronGeo = new THREE.ExtrudeGeometry(apronShape, {
    depth: 0.18,
    bevelEnabled: false,
    curveSegments: 36,
  });
  apronGeo.rotateX(Math.PI / 2);
  apronGeo.translate(0, -0.02, 0);
  const apronMesh = new THREE.Mesh(
    apronGeo,
    new THREE.MeshStandardMaterial({ color: 0x1b0e08, roughness: 0.55, metalness: 0.12 }),
  );
  apronMesh.castShadow = true;
  group.add(apronMesh);

  // 5B. Grounded Speakeasy Architecture: Dark Varnished Parquet Floor + Twin Turned Mahogany Pedestals + Brass Footrest Ring!
  const parquetTex = createParquetFloorTexture();
  const floorMat = new THREE.MeshStandardMaterial({
    map: parquetTex,
    color: 0x4a362c,
    roughness: 0.85,
    metalness: 0.0,
    envMapIntensity: 0.04,
  });
  const floorDisk = new THREE.Mesh(new THREE.CircleGeometry(6.8, 64), floorMat);
  floorDisk.rotation.x = -Math.PI / 2;
  floorDisk.position.y = FLOOR_Y;
  floorDisk.receiveShadow = true;
  group.add(floorDisk);

  // Soft baked ambient occlusion shadow beneath the table on the parquet floor
  const floorShadowMat = new THREE.MeshBasicMaterial({
    map: createFloorShadowTex(),
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
  });
  const tableFloorShadow = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.55), floorShadowMat);
  tableFloorShadow.rotation.x = -Math.PI / 2;
  tableFloorShadow.position.y = FLOOR_Y + 0.003;
  group.add(tableFloorShadow);

  // Twin turned mahogany baluster pedestals (LatheGeometry) at x = ±0.66
  const pedestalProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.24, 0.0),
    new THREE.Vector2(0.22, 0.055),
    new THREE.Vector2(0.14, 0.095),
    new THREE.Vector2(0.11, 0.16),
    new THREE.Vector2(0.155, 0.25),
    new THREE.Vector2(0.125, 0.34),
    new THREE.Vector2(0.095, 0.43),
    new THREE.Vector2(0.145, 0.52),
    new THREE.Vector2(0.19, 0.58),
    new THREE.Vector2(0.0, 0.58),
  ];
  const pedestalGeo = new THREE.LatheGeometry(pedestalProfile, 24);
  const pedestalMat = new THREE.MeshPhysicalMaterial({
    map: createWoodTexture(2, 2),
    color: 0x4b2412,
    roughness: 0.3,
    metalness: 0.06,
    clearcoat: 0.52,
    clearcoatRoughness: 0.2,
  });

  for (const px of [-0.66, 0.66]) {
    const col = new THREE.Mesh(pedestalGeo, pedestalMat);
    col.position.set(px, FLOOR_Y, 0);
    col.castShadow = true;
    col.receiveShadow = true;
    group.add(col);

    // 4 splayed claw feet anchoring each pedestal solidly onto the parquet floor
    for (let f = 0; f < 4; f++) {
      const ang = (f / 4) * Math.PI * 2 + Math.PI * 0.25;
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.065, 0.36), pedestalMat);
      foot.position.set(px + Math.sin(ang) * 0.19, FLOOR_Y + 0.032, Math.cos(ang) * 0.19);
      foot.rotation.y = ang;
      foot.castShadow = true;
      group.add(foot);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.032, 0.055), brassMat);
      cap.position.set(px + Math.sin(ang) * 0.35, FLOOR_Y + 0.018, Math.cos(ang) * 0.35);
      cap.rotation.y = ang;
      group.add(cap);
    }
  }

  // Horizontal mahogany stretcher beam linking the two pedestals
  const stretcher = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.09, 0.11), pedestalMat);
  stretcher.position.set(0, FLOOR_Y + 0.15, 0);
  stretcher.castShadow = true;
  group.add(stretcher);

  // Brushed-brass oval footrest ring encircling the table base!
  const footRingPts = createStadiumShape(halfStraight * 0.82, feltRadius * 0.72)
    .getSpacedPoints(72)
    .map((pt) => new THREE.Vector3(pt.x, FLOOR_Y + 0.145, pt.y));
  const footRing = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(footRingPts, true), 72, 0.016, 10, true),
    brassMat,
  );
  footRing.castShadow = true;
  group.add(footRing);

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
  const cupRings = new THREE.InstancedMesh(cupRingGeo, brassMat, cupPositions.length);
  const cupWells = new THREE.InstancedMesh(cupWellGeo, cupWellMat, cupPositions.length);
  const cupTransform = new THREE.Matrix4();
  cupPositions.forEach(([cx, cz], index) => {
    cupRings.setMatrixAt(index, cupTransform.makeTranslation(cx, 0.022, cz));
    cupWells.setMatrixAt(index, cupTransform.makeTranslation(cx, 0.014, cz));
  });
  group.add(cupRings, cupWells);

  // 6B. Subtle Speakeasy table props: amber whiskey tumblers in Camille's & Marco's cupholders + brass card protector
  const tumblerCamille = buildWhiskeyTumbler();
  tumblerCamille.position.set(-1.12, 0.016, -0.72);
  group.add(tumblerCamille);

  const tumblerMarco = buildWhiskeyTumbler();
  tumblerMarco.position.set(1.12, 0.016, -0.72);
  tumblerMarco.rotation.y = 1.4;
  group.add(tumblerMarco);

  // Small ornate brass card-protector coin on the felt near Camille's cards
  const cardGuard = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.025, 0.007, 20), brassMat);
  cardGuard.position.set(-0.62, 0.004, -0.46);
  cardGuard.castShadow = true;
  group.add(cardGuard);

  // 6C. Real 3D PBR Speakeasy Club Armchairs behind Camille, Marco & supporting the South seat!
  const chairLeatherMat = new THREE.MeshPhysicalMaterial({
    map: createLeatherTexture(3, 2),
    bumpMap: leatherTex,
    bumpScale: 0.005,
    color: 0x75333f,
    roughness: 0.34,
    metalness: 0.05,
    clearcoat: 0.38,
    clearcoatRoughness: 0.24,
  });
  const chairShadowMat = new THREE.MeshBasicMaterial({
    map: createFloorShadowTex(),
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });

  // Camille's club armchair (seated west-north behind the curved leather bolster, facing table center)
  const camilleChair = buildSpeakeasyClubChair({
    leatherMat: chairLeatherMat,
    woodMat: pedestalMat,
    brassMat,
    shadowMat: chairShadowMat,
  });
  camilleChair.position.set(-1.34, FLOOR_Y, -1.05);
  camilleChair.rotation.y = 0.58;
  group.add(camilleChair);

  // Marco's club armchair (seated east-north behind the curved leather bolster, facing table center)
  const marcoChair = buildSpeakeasyClubChair({
    leatherMat: chairLeatherMat,
    woodMat: pedestalMat,
    brassMat,
    shadowMat: chairShadowMat,
  });
  marcoChair.position.set(1.34, FLOOR_Y, -1.05);
  marcoChair.rotation.y = -0.58;
  group.add(marcoChair);

  // South player's full 3D tufted leather club armchair (houses the real 3D player.glb avatar!)
  const southChair = buildSpeakeasyClubChair({
    leatherMat: chairLeatherMat,
    woodMat: pedestalMat,
    brassMat,
    shadowMat: chairShadowMat,
    openBackTop: false,
  });
  southChair.position.set(0.0, FLOOR_Y, 1.28);
  southChair.rotation.y = Math.PI;
  group.add(southChair);

  // 7. Dealer shoe & 3D deck resting on the north felt right in front of La Croupière's right hand
  const shoeGroup = new THREE.Group();
  shoeGroup.position.set(-0.27, 0.001, -0.732);
  shoeGroup.rotation.y = 0.18;

  const shoeBase = new THREE.Mesh(new THREE.BoxGeometry(0.176, 0.012, 0.242), woodMat);
  shoeBase.position.y = 0.006;
  shoeBase.castShadow = true;
  shoeBase.receiveShadow = true;
  shoeGroup.add(shoeBase);

  const brassTrim = new THREE.Mesh(new THREE.BoxGeometry(0.178, 0.004, 0.008), brassMat);
  brassTrim.position.set(0, 0.012, 0.119);
  shoeGroup.add(brassTrim);

  const deckGeo = createCardGeometry(CARD_W, 1, CARD_H);
  const deckEdgeMat = new THREE.MeshStandardMaterial({ color: 0xe6dac0, roughness: 0.72 });
  const deckTopMat = new THREE.MeshStandardMaterial({ map: getCardBackTexture(), roughness: 0.42 });
  const deckMesh = new THREE.Mesh(deckGeo, [
    deckEdgeMat, deckEdgeMat, deckTopMat, deckEdgeMat, deckEdgeMat, deckEdgeMat,
  ]);
  deckMesh.castShadow = true;
  shoeGroup.add(deckMesh);
  group.add(shoeGroup);

  const topCardPosition = new THREE.Vector3();
  let remainingCards = 52;
  const deck = {
    yaw: shoeGroup.rotation.y,
    topCardPosition,
    setRemaining(count) {
      remainingCards = count;
      const thickness = count * 0.0008;
      deckMesh.scale.y = thickness;
      deckMesh.position.y = 0.012 + thickness / 2;
      deckMesh.visible = count > 0;
      topCardPosition.copy(shoeGroup.position);
      topCardPosition.y += 0.012 + thickness - 0.0015;
    },
    draw() {
      deck.setRemaining(Math.max(0, remainingCards - 1));
    },
  };
  deck.setRemaining(52);

  // Dealer button ('D') ivory-brass puck
  const dealerBtn = new THREE.Group();
  const btnBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.046, 0.014, 28),
    new THREE.MeshPhysicalMaterial({ color: 0xf4ead4, roughness: 0.25, clearcoat: 0.5 }),
  );
  btnBody.castShadow = true;
  dealerBtn.add(btnBody);
  const btnRing = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.003, 8, 28), brassMat);
  btnRing.rotation.x = Math.PI / 2;
  btnRing.position.y = 0.007;
  dealerBtn.add(btnRing);
  dealerBtn.position.set(0.42, 0.008, 0.34);
  group.add(dealerBtn);

  return {
    group,
    deck,
    shoeGroup,
    dealerButton: dealerBtn,
    southChair,
  };
}
