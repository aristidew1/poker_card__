// Unified stylized 3D/IA Speakeasy characters (Croupière, Camille, Marco, AND
// YOUR character seen from behind in a leather club chair during scroll pullback)
// plus the fixed curved Art Déco Speakeasy panorama backdrop.

import * as THREE from 'three';

const CHARACTER_VERT = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uBreathAmp;
  uniform float uBreathPhase;
  uniform float uLean;
  uniform float uCurveDepth;

  void main() {
    vUv = uv;
    vec3 pos = position;

    // Gentle volumetric horizontal curvature so characters hold depth from angled cameras
    float xNorm = (uv.x - 0.5) * 2.0;
    pos.z -= xNorm * xNorm * uCurveDepth;

    // Subtle natural chest breathing
    float chest = smoothstep(0.10, 0.48, uv.y) * (1.0 - smoothstep(0.65, 0.90, uv.y));
    float breath = sin(uTime * 1.32 + uBreathPhase) * uBreathAmp * chest;
    pos.y += breath * 0.010;
    pos.z += breath * 0.012;

    // Subtle forward lean during action (dealing / betting)
    pos.z += smoothstep(0.0, 0.85, uv.y) * uLean * 0.055;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const CHARACTER_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uBrightness;
  uniform float uHighlight;
  uniform float uOpacity;
  uniform vec3 uWarmTint;
  uniform float uEdgeFade;
  varying vec2 vUv;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    if (tex.a < 0.015) discard;

    vec3 col = tex.rgb;
    col *= mix(vec3(1.0), uWarmTint, 0.22);
    col *= uBrightness;

    // Warm golden rim-light boost on active / winning character
    float rimZone = smoothstep(0.25, 0.88, vUv.y);
    col += vec3(0.24, 0.16, 0.06) * uHighlight * rimZone;

    // Soft natural bottom occlusion behind the leather rail / floor shadow
    float bottomOcc = smoothstep(0.0, uEdgeFade, vUv.y);
    col *= mix(0.42, 1.0, bottomOcc);

    gl_FragColor = vec4(col, tex.a * uOpacity);
  }
`;

const BACKDROP_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BACKDROP_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    // Flip U cleanly because we view the inside of the cylinder (BackSide)
    vec2 uv = vec2(1.0 - vUv.x, vUv.y);
    vec3 col = texture2D(uMap, uv).rgb;

    // Warm Art Déco Speakeasy lift so chandelier, marble columns & sconces glow softly
    col *= vec3(1.22, 1.12, 0.98);

    // Subtle living flicker on chandelier & amber wall sconces
    float glow = 0.95 + 0.05 * sin(uTime * 1.15) * cos(uTime * 0.67 + uv.x * 7.0);
    float warmMask = smoothstep(0.18, 0.72, col.r - col.b * 0.35);
    col *= mix(1.0, glow, warmMask * 0.72);

    // Gentle side & floor shadow fade into deep speakeasy darkness
    float sideFade = smoothstep(0.0, 0.14, uv.x) * smoothstep(1.0, 0.86, uv.x);
    float bottomFade = smoothstep(0.04, 0.26, uv.y);
    col *= mix(0.22, 1.0, sideFade * bottomFade);

    gl_FragColor = vec4(col, 1.0);
  }
`;

function loadTex(loader, url) {
  const tex = loader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createCharacterPlane(loader, url, width, height, opts = {}) {
  const tex = loadTex(loader, url);
  const geo = new THREE.PlaneGeometry(width, height, 14, 16);
  const mat = new THREE.ShaderMaterial({
    vertexShader: CHARACTER_VERT,
    fragmentShader: CHARACTER_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: tex },
      uTime: { value: 0 },
      uBreathAmp: { value: opts.breathAmp ?? 1.0 },
      uBreathPhase: { value: opts.breathPhase ?? 0.0 },
      uLean: { value: 0 },
      uCurveDepth: { value: opts.curveDepth ?? 0.04 },
      uBrightness: { value: opts.brightness ?? 0.92 },
      uHighlight: { value: 0 },
      uOpacity: { value: opts.opacity ?? 1.0 },
      uWarmTint: { value: new THREE.Color(0xffe1ae) },
      uEdgeFade: { value: opts.edgeFade ?? 0.16 },
    },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = opts.renderOrder ?? 1;
  return { mesh, mat };
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function buildCharactersAndRoom() {
  const group = new THREE.Group();
  group.name = 'SpeakeasyCharactersAndRoom';
  const loader = new THREE.TextureLoader();

  // 1. Curved Art Déco Speakeasy panorama backdrop (BackSide fixes the v1 culling bug!)
  const bgTex = loadTex(loader, '/demo/assets/speakeasy-bg.webp');
  const bgGeo = new THREE.CylinderGeometry(
    6.8,
    6.8,
    4.9,
    56,
    1,
    true,
    Math.PI * 0.45,
    Math.PI * 1.1,
  );
  const bgMat = new THREE.ShaderMaterial({
    vertexShader: BACKDROP_VERT,
    fragmentShader: BACKDROP_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uMap: { value: bgTex },
      uTime: { value: 0 },
    },
  });
  const backdrop = new THREE.Mesh(bgGeo, bgMat);
  backdrop.position.set(0, 1.38, 0.35);
  backdrop.renderOrder = -2;
  group.add(backdrop);

  // 2. La Croupière — realistic human scale behind north rail (full head & hair cleanly in frame!)
  const dealer = createCharacterPlane(loader, '/demo/assets/dealer.webp', 0.66, 1.04, {
    breathAmp: 0.85,
    breathPhase: 0.0,
    brightness: 0.94,
    curveDepth: 0.035,
    edgeFade: 0.14,
    renderOrder: 1,
  });
  dealer.mesh.position.set(0, 0.48, -1.07);
  group.add(dealer.mesh);

  // 3. Camille — seated left in natural human scale (full head & shoulders cleanly visible!)
  const camille = createCharacterPlane(loader, '/demo/assets/guest-camille.webp', 0.56, 0.76, {
    breathAmp: 0.72,
    breathPhase: 1.9,
    brightness: 0.88,
    curveDepth: 0.045,
    edgeFade: 0.16,
    renderOrder: 1,
  });
  camille.mesh.position.set(-1.38, 0.40, -0.46);
  camille.mesh.rotation.y = 0.56;
  group.add(camille.mesh);

  // 4. Marco — seated right in natural human scale
  const marco = createCharacterPlane(loader, '/demo/assets/guest-marco.webp', 0.56, 0.76, {
    breathAmp: 0.68,
    breathPhase: 3.7,
    brightness: 0.74,
    curveDepth: 0.045,
    edgeFade: 0.16,
    renderOrder: 1,
  });
  marco.mesh.position.set(1.38, 0.40, -0.44);
  marco.mesh.rotation.y = -0.56;
  group.add(marco.mesh);

  // 5. YOUR Character seen from behind in a tufted dark leather club chair!
  // Invisible in Act I POV (scroll = 0), emerges smoothly as camera pulls back behind you!
  const playerBack = createCharacterPlane(loader, '/demo/assets/player-back.webp', 0.74, 0.98, {
    breathAmp: 0.65,
    breathPhase: 0.8,
    brightness: 0.92,
    curveDepth: 0.095, // Extra horizontal curvature so shoulders look volumetric from Act III side angle
    edgeFade: 0.1,
    opacity: 0.0,
    renderOrder: 3,
  });
  playerBack.mesh.position.set(0.0, 0.36, 1.32);
  playerBack.mesh.visible = false;
  group.add(playerBack.mesh);

  const animState = {
    dealerLeanTarget: 0,
    dealerYawTarget: 0,
    camilleLeanTarget: 0,
    camilleBrightTarget: 0.88,
    camilleHighlightTarget: 0,
    marcoBrightTarget: 0.74,
  };

  function pulseDealerDeal(direction = 0) {
    animState.dealerLeanTarget = 0.85;
    animState.dealerYawTarget = Math.max(-0.12, Math.min(0.12, direction * 0.1));
    setTimeout(() => {
      animState.dealerLeanTarget = 0;
      animState.dealerYawTarget = 0;
    }, 460);
  }

  function setGameMood({ phase, winner, scrollProgress }) {
    const wideReveal = smoothstep(0.25, 0.95, scrollProgress);
    if (phase === 'opponent-fold') {
      animState.camilleBrightTarget = 0.58 + wideReveal * 0.28;
      animState.camilleHighlightTarget = 0;
      animState.camilleLeanTarget = -0.35;
    } else if (winner === 'opponent') {
      animState.camilleBrightTarget = 1.0;
      animState.camilleHighlightTarget = 0.62;
      animState.camilleLeanTarget = 0.4;
    } else {
      animState.camilleBrightTarget = 0.88 + wideReveal * 0.08;
      animState.camilleHighlightTarget = phase === 'decision' ? 0.14 : 0;
      animState.camilleLeanTarget = phase === 'decision' ? 0.1 : 0;
    }
    animState.marcoBrightTarget = 0.72 + wideReveal * 0.22;
  }

  function update(elapsed, dt, pointerX = 0, scrollProgress = 0) {
    const k = 1 - Math.exp(-dt * 5.2);
    bgMat.uniforms.uTime.value = elapsed;

    dealer.mat.uniforms.uTime.value = elapsed;
    dealer.mat.uniforms.uLean.value += (animState.dealerLeanTarget - dealer.mat.uniforms.uLean.value) * k;
    const dealerYaw = animState.dealerYawTarget + pointerX * 0.045;
    dealer.mesh.rotation.y += (dealerYaw - dealer.mesh.rotation.y) * k;

    camille.mat.uniforms.uTime.value = elapsed;
    camille.mat.uniforms.uLean.value += (animState.camilleLeanTarget - camille.mat.uniforms.uLean.value) * k;
    camille.mat.uniforms.uBrightness.value += (animState.camilleBrightTarget - camille.mat.uniforms.uBrightness.value) * k;
    camille.mat.uniforms.uHighlight.value += (animState.camilleHighlightTarget - camille.mat.uniforms.uHighlight.value) * k;
    camille.mesh.rotation.y = 0.56 + pointerX * 0.025 + Math.sin(elapsed * 0.45) * 0.014;

    marco.mat.uniforms.uTime.value = elapsed;
    marco.mat.uniforms.uBrightness.value += (animState.marcoBrightTarget - marco.mat.uniforms.uBrightness.value) * k;
    marco.mesh.rotation.y = -0.56 + pointerX * 0.025 + Math.cos(elapsed * 0.4) * 0.014;

    // Seamless POV -> 3rd-person emergence of YOUR character seen from behind!
    // Emerges cleanly as camera pulls back behind your chair (scroll 0.14 -> 0.42),
    // softens gracefully during tight Act III raking close-up so it never blocks the side view,
    // and stands tall again in Act IV wide shot!
    const pullbackOpacity = smoothstep(0.14, 0.42, scrollProgress);
    const act3SideDip = 1.0 - smoothstep(1.45, 1.95, scrollProgress) * (1.0 - smoothstep(2.15, 2.65, scrollProgress)) * 0.65;
    const finalPlayerOpacity = pullbackOpacity * act3SideDip;

    playerBack.mesh.visible = finalPlayerOpacity > 0.01;
    playerBack.mat.uniforms.uOpacity.value = finalPlayerOpacity;
    playerBack.mat.uniforms.uTime.value = elapsed;
    // Slight responsive yaw toward the camera on angled shots so shoulders look naturally 3D
    const cameraYawAdjust = scrollProgress > 1.3 && scrollProgress < 2.5 ? -0.22 : scrollProgress > 2.4 ? 0.12 : 0.04;
    playerBack.mesh.rotation.y += (cameraYawAdjust + pointerX * 0.03 - playerBack.mesh.rotation.y) * k;
  }

  return {
    group,
    dealer: dealer.mesh,
    camille: camille.mesh,
    marco: marco.mesh,
    playerBack: playerBack.mesh,
    pulseDealerDeal,
    setGameMood,
    update,
  };
}
