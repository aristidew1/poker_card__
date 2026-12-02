// Shared 3D Skinned Skeletal First-Person Hand Rig (official MIT W3C WebXR generic-hand GLBs)
// adapted for Vite + React Three Fiber (`three-stdlib`).

import * as THREE from 'three';
import { GLTFLoader, SkeletonUtils } from 'three-stdlib';

const gltfLoader = new GLTFLoader();
const glbCache = new Map();

function loadHandGLB(side) {
  const url = side === 'left' ? '/demo/models/hand-left.glb' : '/demo/models/hand-right.glb';
  if (!glbCache.has(url)) {
    glbCache.set(
      url,
      new Promise((resolve, reject) => {
        gltfLoader.load(url, resolve, undefined, reject);
      }),
    );
  }
  return glbCache.get(url);
}

function createSkinTexture(baseHex = '#efb894', shadowHex = '#d48d68') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, baseHex);
  g.addColorStop(0.58, baseHex);
  g.addColorStop(1, shadowHex);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  const img = ctx.getImageData(0, 0, 256, 256);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 5;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n * 0.85));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n * 0.75));
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createWoolSuitTexture(base = '#2b1d14', highlight = 'rgba(98, 68, 46, 0.34)') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 3) {
    for (let x = 0; x < 256; x += 3) {
      const diag = ((x + y) & 6) === 0;
      ctx.fillStyle = diag ? highlight : 'rgba(12, 8, 5, 0.35)';
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

export function createPoplinTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#efe5d8';
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x++) {
    const fold = Math.sin((x / 256) * Math.PI * 8) * 6 + Math.cos((x / 256) * Math.PI * 16) * 2;
    ctx.fillStyle = fold > 0 ? `rgba(255, 250, 242, ${fold * 0.01})` : `rgba(52, 34, 22, ${-fold * 0.011})`;
    ctx.fillRect(x, 0, 1, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

const FINGER_CHAINS = {
  thumb: ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'],
  index: ['index-finger-metacarpal', 'index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate', 'index-finger-phalanx-distal', 'index-finger-tip'],
  middle: ['middle-finger-metacarpal', 'middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal', 'middle-finger-tip'],
  ring: ['ring-finger-metacarpal', 'ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal', 'ring-finger-tip'],
  pinky: ['pinky-finger-metacarpal', 'pinky-finger-phalanx-proximal', 'pinky-finger-phalanx-intermediate', 'pinky-finger-phalanx-distal', 'pinky-finger-tip'],
};

const _qDelta = new THREE.Quaternion();
const _euler = new THREE.Euler();

export function createRiggedHand3D(side, {
  skinColor = 0xf0b894,
  sheenColor = 0xffd6bc,
  roughness = 0.46,
  castShadow = true,
  receiveShadow = true,
} = {}) {
  const isRight = side === 'right';
  const root = new THREE.Group();
  root.name = isRight ? 'RiggedHand3D_Right' : 'RiggedHand3D_Left';

  const orientGroup = new THREE.Group();
  root.add(orientGroup);

  const bones = {};
  const restQuats = {};
  let skinnedMesh = null;
  let loaded = false;

  const skinTex = createSkinTexture('#f3e0d8', '#c4a69d');
  const skinMat = new THREE.MeshPhysicalMaterial({
    map: skinTex,
    color: new THREE.Color(skinColor),
    roughness,
    metalness: 0.0,
    sheen: 0.19,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color(sheenColor),
    clearcoat: 0.08,
    clearcoatRoughness: 0.38,
  });

  const ready = loadHandGLB(side).then((gltf) => {
    const cloned = SkeletonUtils.clone(gltf.scene);
    cloned.updateMatrixWorld(true);

    cloned.traverse((obj) => {
      if (obj.isBone) bones[obj.name] = obj;
      if (obj.isSkinnedMesh) {
        skinnedMesh = obj;
        obj.material = skinMat;
        obj.castShadow = castShadow;
        obj.receiveShadow = receiveShadow;
        obj.frustumCulled = false;
      }
    });

    const wrist = bones['wrist'];
    if (wrist) {
      for (const chain of Object.values(FINGER_CHAINS)) {
        let parent = wrist;
        for (const name of chain) {
          const b = bones[name];
          if (b && parent && b !== parent) {
            parent.attach(b);
            parent = b;
          }
        }
      }
      cloned.updateMatrixWorld(true);
    }

    for (const [name, b] of Object.entries(bones)) {
      restQuats[name] = b.quaternion.clone();
    }

    const m = new THREE.Matrix4();
    if (isRight) {
      m.set(
        0, 0, -1, 0,
        1, 0, 0, 0,
        0, -1, 0, 0,
        0, 0, 0, 1,
      );
    } else {
      m.set(
        0, 0, 1, 0,
        -1, 0, 0, 0,
        0, -1, 0, 0,
        0, 0, 0, 1,
      );
    }
    const qAlign = new THREE.Quaternion().setFromRotationMatrix(m);
    orientGroup.quaternion.copy(qAlign);

    if (wrist) {
      const wPos = wrist.position.clone().applyQuaternion(qAlign);
      orientGroup.position.copy(wPos).negate();
    }

    orientGroup.add(cloned);
    loaded = true;
    return api;
  });

  function poseBone(name, rx = 0, ry = 0, rz = 0) {
    const b = bones[name];
    const rq = restQuats[name];
    if (!b || !rq) return;
    _euler.set(rx, ry, rz, 'XYZ');
    _qDelta.setFromEuler(_euler);
    b.quaternion.copy(rq).multiply(_qDelta);
  }

  function setPose({
    index = { curl: 0.25, splay: 0 },
    middle = { curl: 0.28, splay: 0 },
    ring = { curl: 0.32, splay: 0 },
    pinky = { curl: 0.38, splay: 0 },
    thumb = { curl: 0.18, oppose: 0.2, abduct: 0.0 },
  } = {}) {
    if (!loaded) return;
    const s = isRight ? 1 : -1;

    const apply4 = (prefix, cfg) => {
      const c = cfg.curl ?? 0.25;
      const sp = cfg.splay ?? 0;
      poseBone(`${prefix}-finger-phalanx-proximal`, -c * 0.78, sp * s, 0);
      poseBone(`${prefix}-finger-phalanx-intermediate`, -c * 0.92, 0, 0);
      poseBone(`${prefix}-finger-phalanx-distal`, -c * 0.58, 0, 0);
    };

    apply4('index', index);
    apply4('middle', middle);
    apply4('ring', ring);
    apply4('pinky', pinky);

    const tc = thumb.curl ?? 0.18;
    const top = thumb.oppose ?? 0.2;
    const tab = thumb.abduct ?? 0.0;
    poseBone('thumb-metacarpal', -top * 0.45, tab * s * 0.4, top * s * 0.32);
    poseBone('thumb-phalanx-proximal', -tc * 0.58, tab * s * 0.2, 0);
    poseBone('thumb-phalanx-distal', -tc * 0.62, 0, 0);
  }

  const api = {
    root,
    orientGroup,
    skinMat,
    bones,
    ready,
    get isLoaded() {
      return loaded;
    },
    get mesh() {
      return skinnedMesh;
    },
    poseBone,
    setPose,
  };

  return api;
}

export function buildTailoredSleeve3D({
  sleeveLength = 0.36,
  isRight = true,
  castShadow = true,
  receiveShadow = true,
} = {}) {
  const g = new THREE.Group();
  const poplinTex = createPoplinTexture();

  const cuffMat = new THREE.MeshPhysicalMaterial({
    map: poplinTex,
    color: 0xf0e6d8,
    roughness: 0.64,
    metalness: 0.0,
    sheen: 0.28,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color(0xfff5e6),
  });

  const btnMat = new THREE.MeshStandardMaterial({
    color: 0xd4ad68,
    roughness: 0.26,
    metalness: 0.85,
  });

  const cuffProfile = [
    new THREE.Vector2(0.025, 0.0),
    new THREE.Vector2(0.0315, 0.004),
    new THREE.Vector2(0.034, 0.028),
    new THREE.Vector2(0.036, 0.064),
    new THREE.Vector2(0.033, 0.070),
  ];
  const cuffGeo = new THREE.LatheGeometry(cuffProfile, 24);
  cuffGeo.rotateX(-Math.PI / 2);
  cuffGeo.scale(1.18, 0.78, 1.0);
  const cuffMesh = new THREE.Mesh(cuffGeo, cuffMat);
  // Extend crisp French poplin cuff right up to the wrist crease (+0.044) so it frames the bottom of the palm cleanly
  cuffMesh.position.set(0, -0.003, 0.044);
  cuffMesh.castShadow = castShadow;
  cuffMesh.receiveShadow = receiveShadow;
  g.add(cuffMesh);

  const outerSign = isRight ? -1 : 1;
  const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.0048, 0.0048, 0.0035, 14), btnMat);
  btn.position.set(outerSign * 0.039, 0.004, 0.028);
  btn.rotation.z = outerSign * Math.PI * 0.46;
  g.add(btn);

  const woolTex = createWoolSuitTexture();
  const woolMat = new THREE.MeshPhysicalMaterial({
    map: woolTex,
    color: 0x3e2a1d,
    roughness: 0.82,
    metalness: 0.0,
    sheen: 0.36,
    sheenRoughness: 0.75,
    sheenColor: new THREE.Color(0x9a7556),
  });

  const suitProfile = [
    new THREE.Vector2(0.037, 0.0),
    new THREE.Vector2(0.043, 0.008),
    new THREE.Vector2(0.048, sleeveLength * 0.42),
    new THREE.Vector2(0.056, sleeveLength),
  ];
  const suitGeo = new THREE.LatheGeometry(suitProfile, 24);
  suitGeo.rotateX(-Math.PI / 2);
  suitGeo.scale(1.16, 0.82, 1.0);
  const suitMesh = new THREE.Mesh(suitGeo, woolMat);
  // Leave ~2.0cm of crisp white French shirt cuff exposed above the tailored brown wool blazer cuff
  suitMesh.position.set(0, -0.004, 0.024);
  suitMesh.castShadow = castShadow;
  suitMesh.receiveShadow = receiveShadow;
  g.add(suitMesh);

  return g;
}
