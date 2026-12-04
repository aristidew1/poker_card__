// Core React Three Fiber (`@react-three/fiber`) 3D Speakeasy Stage.
// Orchestrates RoomEnvironment PBR IBL reflections, calibrated Speakeasy chiaroscuro lighting,
// subtle dust motes, the 4-Act smooth camera spline, our 4 real full-body rigged
// 3D characters (`DealerCharacter3D` + 3 `SeatedGuest3D`s with Two-Bone Arm IK), the PBR
// mahogany/leather table + chairs, rigid 3D Hold'em/Tarot cards, clay chips, focusable 3D
// handheld smartphones, 3D-to-screen HUD projection, and world-space player hands.

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildPokerTable } from '../lib/table3d.js';
import { buildCardsSystem, setCardMaxAnisotropy } from '../lib/cards3d.js';
import { buildChipsSystem } from '../lib/chips3d.js';
import { buildPhonesSystem } from '../lib/phones3d.js';
import { buildPlayerHandsRig } from '../lib/pov-rig-builder.js';
import { createRenderQuality, MAX_FRAME_DELTA } from '../lib/render-quality.js';
import { useGLTF } from '@react-three/drei';
import { SpeakeasyBackdrop, DealerCharacter3D, SeatedGuest3D } from './SpeakeasyCharactersR3F.jsx';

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
    vAlpha = cone * heightFade * twinkle * 0.26;
  }
`;

const DUST_FRAG = /* glsl */ `
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.04, d);
    gl_FragColor = vec4(0.90, 0.83, 0.72, soft * vAlpha);
  }
`;

const CAMERA_ACTS = [
  { pos: new THREE.Vector3(0.0, 0.96, 1.68), look: new THREE.Vector3(0.0, 0.26, -0.34), fov: 45 },
  { pos: new THREE.Vector3(-0.38, 1.58, 2.68), look: new THREE.Vector3(-0.44, 0.28, 0.02), fov: 43 },
  { pos: new THREE.Vector3(-0.92, 1.34, 2.24), look: new THREE.Vector3(0.30, 0.28, -0.06), fov: 42 },
  { pos: new THREE.Vector3(0.0, 1.84, 3.46), look: new THREE.Vector3(0.0, 0.36, -0.28), fov: 45 },
];

const PHONE_SHOTS = {
  camille: { pos: new THREE.Vector3(-1.22, 0.79, 0.92), look: new THREE.Vector3(-1.10, 0.47, -0.88) },
  marco: { pos: new THREE.Vector3(1.22, 0.81, 0.92), look: new THREE.Vector3(1.10, 0.49, -0.88) },
};

function smooth01(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function DustMotes() {
  const { gl, size } = useThree();
  const isMobile = size.width < 768;
  const matRef = useRef();

  const geo = useMemo(() => {
    const count = isMobile ? 70 : 120;
    const positions = new Float32Array(count * 3);
    const scales = new Float32Array(count);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const r = Math.sqrt(Math.random()) * 2.1;
      const a = Math.random() * Math.PI * 2;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = 0.25 + Math.random() * 2.0;
      positions[i * 3 + 2] = Math.sin(a) * r * 0.8 - 0.15;
      scales[i] = 1.5 + Math.random() * 3.1;
      phases[i] = Math.random() * Math.PI * 2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    return g;
  }, [isMobile]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: gl.getPixelRatio() },
    }),
    [gl],
  );

  useFrame(({ clock }) => {
    if (matRef.current) {
      matRef.current.uniforms.uTime.value = clock.getElapsedTime();
      matRef.current.uniforms.uPixelRatio.value = gl.getPixelRatio();
    }
  });

  return (
    <points geometry={geo}>
      <shaderMaterial
        ref={matRef}
        vertexShader={DUST_VERT}
        fragmentShader={DUST_FRAG}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        uniforms={uniforms}
      />
    </points>
  );
}

export function SpeakeasySceneR3F({
  sceneApiRef,
  scrollActRef,
  pointerRef,
  activePhoneRef,
  gameMoodRef,
  riverRef,
  hudDomRefs,
  reducedMotion,
  onReady,
  onQualityChange,
}) {
  const { gl, scene, camera, size } = useThree();
  const isPhonePortrait = size.width <= 720 && size.height >= size.width;
  const quality = useMemo(createRenderQuality, []);
  const shadowFrames = useRef(0);
  const baseDpr = Math.min(
    window.devicePixelRatio || 1,
    isPhonePortrait ? 1.5 : 2,
    Math.sqrt(2_500_000 / Math.max(1, size.width * size.height)),
  );
  useEffect(() => {
    onQualityChange(baseDpr * quality.profile.resolution, Boolean(quality.profile.lightweight));
  }, [baseDpr, onQualityChange, quality]);
  useEffect(() => {
    const resetSamples = () => quality.resume();
    document.addEventListener('visibilitychange', resetSamples);
    return () => document.removeEventListener('visibilitychange', resetSamples);
  }, [quality]);
  const longSleeveAvatar = useGLTF('/demo/models/dealer.glb').scene;
  const mainSpotRef = useRef();
  const spotTarget = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(0, 0, -0.02);
    return o;
  }, []);
  const [dealerHands, setDealerHands] = useState(null);
  const [loadPlayer, setLoadPlayer] = useState(false);

  // Configure Studio Speakeasy PBR Environment & Fog once
  useEffect(() => {
    setCardMaxAnisotropy(gl.capabilities.getMaxAnisotropy());
    scene.background = new THREE.Color(0x0a1410);
    scene.fog = new THREE.FogExp2(0x0a1410, 0.030);

    const pmrem = new THREE.PMREMGenerator(gl);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.34;
    pmrem.dispose();

    return () => {
      envTex.dispose();
    };
  }, [gl, scene]);

  // Build deterministic 3D table, cards, chips, phones & world-space player hands
  const systems = useMemo(() => {
    const table = buildPokerTable();
    const cards = buildCardsSystem(table.deck);
    const chips = buildChipsSystem();
    const phones = buildPhonesSystem();
    const playerRig = buildPlayerHandsRig(longSleeveAvatar, cards, chips);
    return { table, cards, chips, phones, playerRig };
  }, [gl, longSleeveAvatar]);

  // Expose imperative scene API to React UI (`App.jsx`)
  useEffect(() => {
    if (!dealerHands) return;
    const raycaster = new THREE.Raycaster();
    const api = {
      ...systems,
      dealerHands,
      hitTestHole(ndc) { return systems.cards.hitTestHole(ndc, camera); },
      hitTestPhone(ndc) {
        raycaster.setFromCamera(ndc, camera);
        const hits = raycaster.intersectObjects(systems.phones.hitMeshes, false);
        return hits.find(({ object }) => object.parent.visible)?.object.userData.phoneKind ?? null;
      },
    };
    sceneApiRef.current = api;
    onReady?.(api);
    return () => {
      sceneApiRef.current = null;
    };
  }, [systems, dealerHands, camera, sceneApiRef, onReady]);

  // Smooth Camera state vectors
  const desiredPos = useMemo(() => CAMERA_ACTS[0].pos.clone(), []);
  const desiredLook = useMemo(() => CAMERA_ACTS[0].look.clone(), []);
  const currentLook = useMemo(() => CAMERA_ACTS[0].look.clone(), []);
  const tmpPos = useMemo(() => new THREE.Vector3(), []);
  const tmpLook = useMemo(() => new THREE.Vector3(), []);
  const phoneLook = useMemo(() => new THREE.Vector3(), []);
  const projVec = useMemo(() => new THREE.Vector3(), []);

  // Update the shared scene before rendering.
  useFrame((state, rawDt) => {
    if (quality.sample(rawDt)) {
      onQualityChange(baseDpr * quality.profile.resolution, Boolean(quality.profile.lightweight));
    }
    const dt = Math.min(MAX_FRAME_DELTA, rawDt);
    const elapsed = state.clock.getElapsedTime();
    const scrollAct = scrollActRef.current;
    // The full avatar is hidden in the opening first-person view.
    if (!loadPlayer && scrollAct > 0.1) setLoadPlayer(true);
    const { x: pointerX, y: pointerY } = pointerRef.current;

    const spot = mainSpotRef.current;
    if (spot) {
      spot.intensity = 7.5 + Math.sin(elapsed * 1.8) * 0.17 + Math.cos(elapsed * 3.0) * 0.09;
      shadowFrames.current++;
      if (spot.shadow.map === null || shadowFrames.current >= quality.profile.shadowEvery) {
        spot.shadow.needsUpdate = true;
        shadowFrames.current = 0;
      }
    }

    // 1. Evaluate 4-Act Camera Spline + Act II Phone Focus + Portrait Framing
    const clamped = Math.max(0, Math.min(CAMERA_ACTS.length - 1, scrollAct));
    const i0 = Math.floor(clamped);
    const i1 = Math.min(CAMERA_ACTS.length - 1, i0 + 1);
    const t = smooth01(clamped - i0);

    tmpPos.lerpVectors(CAMERA_ACTS[i0].pos, CAMERA_ACTS[i1].pos, t);
    tmpLook.lerpVectors(CAMERA_ACTS[i0].look, CAMERA_ACTS[i1].look, t);
    let fov = CAMERA_ACTS[i0].fov + (CAMERA_ACTS[i1].fov - CAMERA_ACTS[i0].fov) * t;

    const aspect = size.width / Math.max(1, size.height);
    const isPortrait = aspect < 0.85;

    if (isPortrait) {
      const narrow = Math.min(1, (0.95 - aspect) / 0.5);
      tmpPos.z += narrow * THREE.MathUtils.lerp(0.45, 0.72, smooth01((scrollAct - 0.28) / 0.44));
      tmpPos.y += narrow * 0.24;
      fov += narrow * 11;
      tmpLook.x *= 1 - narrow * 0.92;
      tmpPos.x *= 1 - narrow * 0.85;
      tmpLook.y -= narrow * 0.24 * smooth01((scrollAct - 0.42) / 0.26) * (1 - smooth01((scrollAct - 2.4) / 0.4));
    }

    const nearTable = 1 - smooth01(scrollAct / 0.55);
    const shortPortrait = isPortrait ? 1 - smooth01((size.height - 555) / 280) : 0;
    if (isPhonePortrait) {
      const showcaseWeight = smooth01((scrollAct - 0.55) / 0.45) * (1 - smooth01((scrollAct - 2) / 0.65));
      tmpLook.y -= showcaseWeight * (0.13 + shortPortrait * 0.34) + nearTable * 0.14;
      const gamesWeight = 1 - smooth01(Math.abs(scrollAct - 2) / 0.55);
      tmpLook.y -= gamesWeight * (0.5 + shortPortrait * 0.14);
    }
    if (isPortrait) tmpLook.y -= nearTable * (0.105 + 0.35 * shortPortrait);
    const midWidth = smooth01((1.65 - aspect) / 0.60) * (1 - smooth01((0.93 - aspect) / 0.24));
    tmpPos.z += nearTable * midWidth * 0.64;
    fov += nearTable * midWidth * 9.0;
    const phoneShotWeight = smooth01((scrollAct - 0.48) / 0.46) * (1 - smooth01((scrollAct - 1.08) / 0.49));
    if (phoneShotWeight > 0) {
      const shot = PHONE_SHOTS[activePhoneRef.current];
      phoneLook.copy(shot.look);
      // The copy sits at the left on wide screens and below the phone in portrait.
      phoneLook.x -= 0.40 * smooth01((aspect - 0.76) / 0.55);
      if (isPortrait) phoneLook.y -= 0.18 + shortPortrait * 0.17;
      tmpPos.lerp(shot.pos, phoneShotWeight);
      tmpLook.lerp(phoneLook, phoneShotWeight);
      fov = THREE.MathUtils.lerp(fov, isPortrait ? 37 : 32, phoneShotWeight);
    }
    const river = riverRef.current;
    river.focus = reducedMotion ? 0 : THREE.MathUtils.damp(river.focus, Number(river.active), 8, dt);
    if (!river.active && river.focus < 0.003) river.focus = 0;

    const riverWeight = river.focus * nearTable;
    tmpPos.z -= riverWeight * 0.19;
    tmpPos.x += riverWeight * 0.06;
    tmpLook.x += riverWeight * (isPortrait ? 0.13 : 0.15);
    tmpLook.y -= riverWeight * 0.11;
    fov -= riverWeight * 1.8;

    if (!reducedMotion) {
      const peek = systems.cards.peekAmount * nearTable;
      tmpPos.y -= peek * 0.07;
      tmpLook.y -= peek * (isPortrait ? 0.096 : 0.064);
      tmpLook.x -= peek * 0.04;
      const parallaxScale = scrollAct < 0.5 ? 0.085 : 0.15;
      tmpPos.x += pointerX * parallaxScale;
      tmpPos.y += -pointerY * (parallaxScale * 0.42);
      tmpLook.x += pointerX * 0.035;
    }

    desiredPos.copy(tmpPos);
    desiredLook.copy(tmpLook);

    const kCam = reducedMotion ? 1 : 1 - Math.exp(-dt * 5.8);
    camera.position.lerp(desiredPos, kCam);
    currentLook.lerp(desiredLook, kCam);
    if (Math.abs(camera.fov - fov) > 0.02) {
      camera.fov += (fov - camera.fov) * kCam;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(currentLook);
    camera.updateMatrixWorld();

    // 2. Update 3D cards, chips, south chair visibility & POV 3D skeletal hands
    if (systems.table.southChair) {
      systems.table.southChair.visible = scrollAct > 0.22;
    }
    const wide = smooth01((aspect - 1.10) / 0.44);
    const pocketDepth = THREE.MathUtils.lerp(0.43, 0.67, smooth01((aspect - 0.50) / 0.42)) -
      wide * 0.145 - 0.055 - shortPortrait * 0.20;
    const pocketCenter = THREE.MathUtils.lerp(-0.15, -0.2475, smooth01((aspect - 0.47) / 0.42));
    const pocketLift = THREE.MathUtils.lerp(0.151, 0.13, smooth01((aspect - 0.47) / 0.36));
    systems.cards.setPocketPosition(pocketCenter, pocketDepth, pocketLift);
    systems.cards.update(dt, elapsed, scrollAct, reducedMotion);
    systems.chips.update(dt);
    systems.playerRig.update(scrollAct, camera);

    // 3. Project 3D HUD badges cleanly to screen coordinates with zero React state re-render churn
    const hudEl = hudDomRefs.worldHud?.current;
    if (hudEl && !isPhonePortrait) {
      const hudFade = Math.max(0, 1 - scrollAct / 0.45);
      hudEl.style.opacity = String(hudFade);
      hudEl.style.visibility = hudFade > 0.02 ? 'visible' : 'hidden';
      if (hudFade > 0.02) {
        const project = (worldPos) => {
          projVec.copy(worldPos).project(camera);
          return {
            x: (projVec.x * 0.5 + 0.5) * size.width,
            y: (-projVec.y * 0.5 + 0.5) * size.height,
          };
        };
        const camillePill = hudDomRefs.pillCamille.current;
        if (camillePill) {
          const position = project(systems.chips.opponentAnchor);
          const x = THREE.MathUtils.clamp(position.x, 54, size.width - 54);
          camillePill.style.transform = `translate3d(${x}px, ${position.y}px, 0) translate(-50%, -50%)`;
        }
        const potPill = hudDomRefs.pillPot.current;
        if (potPill) {
          const pP = project(systems.chips.potAnchor);
          pP.x = THREE.MathUtils.clamp(pP.x, 70, Math.max(70, size.width - 70));
          potPill.style.transform = `translate3d(${pP.x}px, ${pP.y}px, 0) translate(-50%, -50%)`;
        }
      }
    }

    state.gl.render(state.scene, state.camera);
  }, 1);

  return (
    <>
      {/* Calibrated Speakeasy Chiaroscuro Lighting Rig */}
      <hemisphereLight args={[0xf0f0e5, 0x243b2e, 0.53]} />
      <primitive object={spotTarget} />
      <spotLight
        ref={mainSpotRef}
        color={0xfff0db}
        intensity={7.5}
        distance={10.5}
        angle={Math.PI * 0.38}
        penumbra={0.72}
        decay={1.55}
        position={[0, 3.05, 0.16]}
        target={spotTarget}
        castShadow
        shadow-autoUpdate={false}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={0.8}
        shadow-camera-far={7.5}
        shadow-bias={-0.0004}
        shadow-radius={3.2}
      />
      <pointLight color={0xffe8dd} intensity={2.25} distance={3.4} decay={1.65} position={[-1.28, 0.75, 0.62]} />
      <pointLight color={0xcde9dc} intensity={1.3} distance={5.2} decay={1.65} position={[1.42, 1.2, 1.02]} />
      <pointLight color={0xe17b8a} intensity={2.2} distance={8.5} decay={1.55} position={[-2.9, 1.65, -1.1]} />
      <pointLight color={0x85c7a6} intensity={2.0} distance={8.5} decay={1.55} position={[2.9, 1.65, -1.1]} />
      <pointLight color={0x1f6e49} intensity={0.68} distance={3.8} decay={2.0} position={[0, 0.36, 0.04]} />
      <pointLight color={0xe9a4a8} intensity={1.6} distance={3.6} decay={1.6} position={[-0.48, 1.39, -1.94]} />

      <DustMotes />

      {/* Deterministic PBR Table, Club Chairs, Cards, Chips & 3D Smartphones */}
      <primitive object={systems.table.group} />
      <primitive object={systems.cards.group} />
      <primitive object={systems.playerRig.group} />
      <primitive object={systems.chips.group} />
      <primitive object={systems.phones.group} />

      {/* Curved Art Déco Speakeasy Panorama + 4 Full-Body Rigged 3D Characters with Two-Bone IK */}
      <Suspense fallback={null}>
        <DealerCharacter3D deck={systems.table.deck} chips={systems.chips} onReady={setDealerHands} />
      </Suspense>
      <Suspense fallback={null}>
        <SpeakeasyBackdrop />
      </Suspense>
      <Suspense fallback={null}>
        <SeatedGuest3D
          role="camille"
          modelUrl="/demo/models/camille.glb"
          animUrl="/demo/models/anim-f-idle.glb"
          position={[-1.34, -0.76, -1.05]}
          rotationY={0.58}
          scale={0.96}
          gameMoodRef={gameMoodRef}
          chips={systems.chips}
          riverRef={riverRef}
          scrollActRef={scrollActRef}
          activePhoneRef={activePhoneRef}
          handset={systems.phones.handsets.camille}
          reducedMotion={reducedMotion}
        />
      </Suspense>
      {dealerHands && (
        <Suspense fallback={null}>
          <SeatedGuest3D
            role="marco"
            modelUrl="/demo/models/marco.glb"
            animUrl="/demo/models/anim-m-idle.glb"
            position={[1.34, -0.76, -1.05]}
            rotationY={-0.58}
            scale={0.96}
            gameMoodRef={gameMoodRef}
            chips={systems.chips}
            riverRef={riverRef}
            scrollActRef={scrollActRef}
            activePhoneRef={activePhoneRef}
            handset={systems.phones.handsets.marco}
            reducedMotion={reducedMotion}
          />
        </Suspense>
      )}
      {loadPlayer && (
        <Suspense fallback={null}>
          <SeatedGuest3D
            role="player"
            modelUrl="/demo/models/player.glb"
            animUrl="/demo/models/anim-m-idle.glb"
            position={[0.0, -0.76, 1.28]}
            rotationY={Math.PI}
            scale={0.96}
            gameMoodRef={gameMoodRef}
            chips={systems.chips}
            riverRef={riverRef}
            scrollActRef={scrollActRef}
          />
        </Suspense>
      )}
    </>
  );
}
