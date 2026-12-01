// Core Three.js 3D Speakeasy Scene, calibrated chiaroscuro lighting rig
// (balanced so ivory cards stay crisp without ACES blowout), golden dust motes,
// and smooth 4-Act First-Person POV -> Third-Person Over-The-Shoulder camera spline.

import * as THREE from 'three';

const DUST_VERT = /* glsl */ `
  attribute float aScale;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    p.x += sin(uTime * 0.22 + aPhase) * 0.14;
    p.y += mod(uTime * 0.042 + aPhase * 0.2, 2.1) - 1.05;
    p.z += cos(uTime * 0.18 + aPhase * 1.3) * 0.12;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = aScale * uPixelRatio * (17.0 / max(1.0, -mv.z));
    gl_Position = projectionMatrix * mv;

    float distCenter = length(p.xz);
    float cone = 1.0 - smoothstep(0.65, 2.25, distCenter);
    float heightFade = smoothstep(0.08, 0.52, p.y) * (1.0 - smoothstep(1.5, 2.3, p.y));
    float twinkle = 0.55 + 0.45 * sin(uTime * 1.35 + aPhase * 3.0);
    vAlpha = cone * heightFade * twinkle * 0.48;
  }
`;

const DUST_FRAG = /* glsl */ `
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.04, d);
    gl_FragColor = vec4(1.0, 0.84, 0.52, soft * vAlpha);
  }
`;

// 4-Act Camera Keyframes:
// Act 0 = True seated First-Person POV (full dealer head + speakeasy hall + board + your POV hands!)
// Act 1 = Over-The-Shoulder pullback revealing YOUR character from behind + full table & 3D QR phones
// Act 2 = Cinematic low raking angle across felt, chips & Poker/Tarot showcase
// Act 3 = Wide establishing Speakeasy shot showing all 4 friends around the table
const CAMERA_ACTS = [
  {
    pos: new THREE.Vector3(0.0, 0.94, 1.56),
    look: new THREE.Vector3(0.0, 0.27, -0.36),
    fov: 44,
  },
  {
    pos: new THREE.Vector3(0.18, 1.84, 2.94),
    look: new THREE.Vector3(0.0, 0.24, -0.22),
    fov: 43,
  },
  {
    pos: new THREE.Vector3(-1.32, 0.86, 1.48),
    look: new THREE.Vector3(0.08, 0.14, -0.06),
    fov: 39,
  },
  {
    pos: new THREE.Vector3(0.38, 1.68, 3.24),
    look: new THREE.Vector3(0.0, 0.34, -0.34),
    fov: 45,
  },
];

function smoothstep(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export function createSpeakeasyScene(canvas) {
  const isMobile = window.innerWidth < 768;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  // Balanced exposure so ivory cardstock retains warm grain & high-contrast pips
  renderer.toneMappingExposure = 0.98;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0705);
  scene.fog = new THREE.FogExp2(0x0a0705, 0.048);

  const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.08, 32);
  camera.position.copy(CAMERA_ACTS[0].pos);
  camera.lookAt(CAMERA_ACTS[0].look);

  // --- Calibrated Speakeasy Chiaroscuro Lighting Rig ---
  const hemi = new THREE.HemisphereLight(0xffe0b0, 0x0e2016, 0.56);
  scene.add(hemi);

  // Main warm overhead table lamp (calibrated intensity avoids card paper blowout)
  const mainSpot = new THREE.SpotLight(0xffd594, 8.6, 10.5, Math.PI * 0.38, 0.72, 1.55);
  mainSpot.position.set(0, 3.05, 0.16);
  mainSpot.target.position.set(0, 0, -0.02);
  mainSpot.castShadow = true;
  mainSpot.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
  mainSpot.shadow.camera.near = 0.8;
  mainSpot.shadow.camera.far = 7.5;
  mainSpot.shadow.bias = -0.0004;
  mainSpot.shadow.radius = 3.2;
  scene.add(mainSpot, mainSpot.target);

  // Soft warm key light aimed cleanly at POV held cards & south rail for clearcoat sheen
  const cardKey = new THREE.PointLight(0xffe4bc, 2.1, 4.8, 1.7);
  cardKey.position.set(0.45, 1.32, 1.58);
  scene.add(cardKey);

  // Left & Right Art Déco brass wall sconces creating leather/mahogany rim highlights
  const leftSconce = new THREE.PointLight(0xffa04a, 3.0, 8.5, 1.6);
  leftSconce.position.set(-2.9, 1.65, -1.1);
  scene.add(leftSconce);

  const rightSconce = new THREE.PointLight(0xffa650, 3.0, 8.5, 1.6);
  rightSconce.position.set(2.9, 1.65, -1.1);
  scene.add(rightSconce);

  // Subtle emerald felt bounce light
  const feltBounce = new THREE.PointLight(0x1f6e49, 0.72, 3.8, 2.0);
  feltBounce.position.set(0, 0.36, 0.04);
  scene.add(feltBounce);

  // --- Floating Golden Dust Motes inside the overhead lamp cone ---
  const dustCount = isMobile ? 70 : 125;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustScales = new Float32Array(dustCount);
  const dustPhases = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    const r = Math.sqrt(Math.random()) * 2.1;
    const a = Math.random() * Math.PI * 2;
    dustPositions[i * 3] = Math.cos(a) * r;
    dustPositions[i * 3 + 1] = 0.25 + Math.random() * 2.0;
    dustPositions[i * 3 + 2] = Math.sin(a) * r * 0.8 - 0.15;
    dustScales[i] = 1.5 + Math.random() * 3.1;
    dustPhases[i] = Math.random() * Math.PI * 2;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  dustGeo.setAttribute('aScale', new THREE.BufferAttribute(dustScales, 1));
  dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(dustPhases, 1));

  const dustMat = new THREE.ShaderMaterial({
    vertexShader: DUST_VERT,
    fragmentShader: DUST_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: renderer.getPixelRatio() },
    },
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  scene.add(dustPoints);

  // --- Smooth Camera State ---
  const desiredPos = CAMERA_ACTS[0].pos.clone();
  const desiredLook = CAMERA_ACTS[0].look.clone();
  const currentLook = CAMERA_ACTS[0].look.clone();
  let desiredFov = CAMERA_ACTS[0].fov;

  const tmpPos = new THREE.Vector3();
  const tmpLook = new THREE.Vector3();

  function evaluateCameraTarget(scrollAct, pointerX, pointerY, reducedMotion) {
    const clamped = Math.max(0, Math.min(CAMERA_ACTS.length - 1, scrollAct));
    const i0 = Math.floor(clamped);
    const i1 = Math.min(CAMERA_ACTS.length - 1, i0 + 1);
    const t = smoothstep(clamped - i0);

    const a = CAMERA_ACTS[i0];
    const b = CAMERA_ACTS[i1];

    tmpPos.lerpVectors(a.pos, b.pos, t);
    tmpLook.lerpVectors(a.look, b.look, t);
    let fov = a.fov + (b.fov - a.fov) * t;

    // Responsive framing for portrait / narrow viewports so full dealer + board + POV hands fit cleanly
    const aspect = camera.aspect;
    if (aspect < 0.95) {
      const narrow = Math.min(1, (0.95 - aspect) / 0.5);
      tmpPos.z += narrow * (scrollAct < 0.5 ? 0.55 : 0.95);
      tmpPos.y += narrow * 0.28;
      fov += narrow * 13;
      if (scrollAct > 1.3 && scrollAct < 2.7) {
        tmpPos.x *= 1 - narrow * 0.45;
      }
    }

    // Subtle living parallax when motion is enabled
    if (!reducedMotion) {
      const parallaxScale = scrollAct < 0.5 ? 0.11 : 0.2;
      tmpPos.x += pointerX * parallaxScale;
      tmpPos.y += -pointerY * (parallaxScale * 0.45);
      tmpLook.x += pointerX * 0.04;
    }

    desiredPos.copy(tmpPos);
    desiredLook.copy(tmpLook);
    desiredFov = fov;
  }

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    dustMat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
  }

  function update(elapsed, dt, scrollAct, pointerX, pointerY, reducedMotion) {
    dustMat.uniforms.uTime.value = elapsed;

    // Subtle warm lamp flicker
    mainSpot.intensity = 8.45 + Math.sin(elapsed * 1.8) * 0.25 + Math.cos(elapsed * 3.0) * 0.14;

    evaluateCameraTarget(scrollAct, pointerX, pointerY, reducedMotion);

    const k = reducedMotion ? 1 : 1 - Math.exp(-dt * 5.8);
    camera.position.lerp(desiredPos, k);
    currentLook.lerp(desiredLook, k);
    if (Math.abs(camera.fov - desiredFov) > 0.02) {
      camera.fov += (desiredFov - camera.fov) * k;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(currentLook);
  }

  const projVec = new THREE.Vector3();
  function projectToScreen(worldPos) {
    projVec.copy(worldPos).project(camera);
    return {
      x: (projVec.x * 0.5 + 0.5) * window.innerWidth,
      y: (-projVec.y * 0.5 + 0.5) * window.innerHeight,
      visible: projVec.z < 1 && projVec.z > -1,
    };
  }

  return {
    renderer,
    scene,
    camera,
    maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
    resize,
    update,
    projectToScreen,
  };
}
