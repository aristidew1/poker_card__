// Full-Body Rigged 3D Speakeasy Characters in React Three Fiber (`@react-three/fiber` + `@react-three/drei`).
// Replaces ALL 2D character cutouts and ALL DIY forearm cylinders with 4 genuine 77-node
// Wolf3D full-body SkinnedMesh GLB avatars (`dealer.glb`, `camille.glb`, `marco.glb`, `player.glb`)
// driven by motion-capture idle animations (`anim-f-idle.glb` / `anim-m-idle.glb`) + closed-form
// Two-Bone Analytical Inverse Kinematics (`Shoulder -> ForeArm -> Hand`) + live morph-target blinking.

import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { MAX_FRAME_DELTA } from '../lib/render-quality.js';
import { useGLTF, useTexture } from '@react-three/drei';
import { SkeletonUtils } from 'three-stdlib';
import { indexWolf3DAvatar, solveTwoBoneArmIK } from '../lib/ik-solver.js';
import { createDealerDeal } from '../lib/dealer-deal-3d.js';
import { PHONE_WIDTH } from '../lib/phones3d.js';
import { applySpeakeasyWardrobe } from '../lib/character-style.js';
import { createCharacterEyes } from '../lib/character-eyes.js';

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
    vec2 uv = vec2(1.0 - vUv.x, 0.47 + vUv.y * 0.50);
    vec3 col = texture2D(uMap, uv).rgb;
    float luminance = dot(col, vec3(0.2126, 0.7152, 0.0722));
    vec3 wine = luminance * vec3(1.0, 0.57, 0.63);
    vec3 forest = luminance * vec3(0.56, 0.83, 0.72);
    col = mix(col, mix(wine, forest, smoothstep(0.22, 0.8, uv.x)), 0.66) * 0.62;

    float glow = 0.95 + 0.05 * sin(uTime * 1.15) * cos(uTime * 0.67 + uv.x * 7.0);
    float warmMask = smoothstep(0.18, 0.72, col.r - col.b * 0.35);
    col *= mix(1.0, glow, warmMask * 0.72);

    float sideFade = smoothstep(0.0, 0.14, uv.x) * (1.0 - smoothstep(0.86, 1.0, uv.x));
    float bottomFade = smoothstep(0.08, 0.38, vUv.y);
    col *= sideFade * bottomFade;

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

const BOARD_GAZE = new THREE.Vector3(0, 0.03, -0.07);
const RIVER_GAZE = new THREE.Vector3(0.37, 0.025, -0.08);
const DEALER_GAZE = new THREE.Vector3(0, 0.69, -1.23);
const PHONE_NORMAL = new THREE.Vector3(0, 0, 1);
const DEALER_FLOOR_Y = -0.79;
const DEALER_STAND_Z = -1.31;

export function SpeakeasyBackdrop() {
  const bgTex = useTexture('/demo/assets/speakeasy-bg.webp');
  bgTex.colorSpace = THREE.SRGBColorSpace;

  const matRef = useRef();
  const uniforms = useMemo(
    () => ({
      uMap: { value: bgTex },
      uTime: { value: 0 },
    }),
    [bgTex],
  );

  useFrame(({ clock }) => {
    if (matRef.current) {
      matRef.current.uniforms.uTime.value = clock.getElapsedTime();
    }
  });

  return (
    <mesh position={[0, 1.38, 0.35]} renderOrder={-2}>
      <cylinderGeometry args={[6.8, 6.8, 4.9, 56, 1, true, Math.PI * 0.45, Math.PI * 1.1]} />
      <shaderMaterial
        ref={matRef}
        vertexShader={BACKDROP_VERT}
        fragmentShader={BACKDROP_FRAG}
        side={THREE.BackSide}
        depthWrite={false}
        uniforms={uniforms}
      />
    </mesh>
  );
}

export function DealerCharacter3D({ deck, chips, onReady }) {
  const dealerGltf = useGLTF('/demo/models/dealer.glb');
  const idleAnimGltf = useGLTF('/demo/models/anim-f-idle.glb');

  const { scene, rig, mixer, updateEyes } = useMemo(() => {
    const cloned = SkeletonUtils.clone(dealerGltf.scene);
    const indexed = indexWolf3DAvatar(cloned);
    applySpeakeasyWardrobe(indexed, 'dealer');

    const mx = new THREE.AnimationMixer(cloned);
    if (idleAnimGltf.animations?.[0]) {
      // Strip arm tracks from the standing idle clip so Two-Bone IK owns her arms 100% cleanly
      // while keeping natural mocap spine, chest, neck, and hip breathing!
      const rawClip = idleAnimGltf.animations[0];
      const filteredTracks = rawClip.tracks.filter(
        (tr) => !/(Arm|ForeArm|Hand|Shoulder|Hips\.position)/.test(tr.name),
      );
      const upperIdle = new THREE.AnimationClip('DealerUpperIdle', rawClip.duration, filteredTracks);
      const action = mx.clipAction(upperIdle);
      action.timeScale = 0.65;
      action.play();
    }
    return { scene: cloned, rig: indexed, mixer: mx, updateEyes: createCharacterEyes(indexed, 'dealer') };
  }, [dealerGltf, idleAnimGltf]);

  const deal = useMemo(() => createDealerDeal(deck), [deck]);
  const showcaseMode = useRef('holdem');

  useEffect(() => {
    onReady({
      play: deal.play,
      setShowcaseMode(mode) {
        showcaseMode.current = mode;
      },
    });
  }, [deal, onReady]);

  const rightPole = useMemo(() => new THREE.Vector3(-0.50, 0.30, -1.36), []);
  const leftPole = useMemo(() => new THREE.Vector3(0.47, 0.30, -1.36), []);
  const leftFingerDir = useMemo(() => new THREE.Vector3(-0.09, -0.26, 0.96).normalize(), []);
  const leftPalmNormal = useMemo(() => new THREE.Vector3(0, -1, 0), []);
  const rightWrist = useMemo(() => new THREE.Vector3(), []);
  const leftWrist = useMemo(() => new THREE.Vector3(), []);
  const gazeTarget = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock, camera }, rawDt) => {
    const dt = Math.min(MAX_FRAME_DELTA, rawDt);
    const elapsed = clock.getElapsedTime();
    deal.advance(dt);
    const { arm, grip, yaw } = deal.pose;
    const sweep = chips.motionFor('pot');
    const lean = Math.max(deal.pose.lean, (sweep?.reach ?? 0) * 0.69);
    const isHoldem = showcaseMode.current === 'holdem';
    const breath = (1 - arm) * Math.sin(elapsed * 1.35) * 0.002;

    rig.resetTorsoAndHead();
    mixer.update(dt);
    const reach = Math.max(0, lean - 0.20);
    const turn = yaw * 0.16 * arm;
    // The pelvis stays behind the padded rail. Reach comes from the back and arms.
    scene.position.set(0, DEALER_FLOOR_Y, DEALER_STAND_Z + reach * 0.045);
    rig.addBoneOffset('Spine', lean * 0.47, turn * 0.30);
    rig.addBoneOffset('Spine1', lean * 0.50, turn * 0.40);
    rig.addBoneOffset('Spine2', lean * 0.40, turn * 0.40);
    rig.addBoneOffset('Head', -0.055 + arm * 0.12 - reach * 0.29, -turn * 0.35 + Math.sin(elapsed * 0.5) * 0.03);
    const idleGlance = (elapsed + 1.2) % 8.6;
    const glance = smoothstep(5.1, 5.45, idleGlance) * (1 - smoothstep(6.2, 6.52, idleGlance));
    gazeTarget.copy(camera.position);
    gazeTarget.y -= gazeTarget.distanceTo(DEALER_GAZE) * 0.055;
    gazeTarget.lerp(BOARD_GAZE, glance * 0.7);
    gazeTarget.lerp(deal.pose.center, smoothstep(0.02, 0.85, arm));
    if (sweep) gazeTarget.lerp(sweep.contact, sweep.reach);
    updateEyes(gazeTarget, elapsed, dt);

    rig.rotateBoneFromRest('RightShoulder', 0.08, 0.06, -0.08);
    rig.rotateBoneFromRest('LeftShoulder', 0.08, -0.06, 0.08);
    for (const name of ['RightArm', 'RightForeArm', 'RightHand', 'LeftArm', 'LeftForeArm', 'LeftHand']) {
      rig.resetBone(name);
    }

    rig.poseHandFingers('right', {
      curl: 0.15 + grip * 0.24,
      indexCurl: 0.13 + grip * 0.85,
      spread: 0.05 - grip * 0.04,
      thumbCurl: 0.20 + grip * 0.52,
    });
    rig.poseHandFingers('left', { curl: sweep ? 0.25 : 0.18, spread: 0.05, thumbCurl: 0.18 });
    scene.updateMatrixWorld(true);

    rightWrist.set(isHoldem ? -0.18 : -0.21, 0.159 + breath, -1.015);
    leftWrist.set(isHoldem ? 0.20 : 0.22, 0.158 + breath, -1.014 + arm * 0.018);
    if (sweep) {
      leftWrist.x = THREE.MathUtils.lerp(leftWrist.x, sweep.contact.x + 0.02, sweep.reach);
      leftWrist.y = THREE.MathUtils.lerp(leftWrist.y, sweep.contact.y + 0.053, sweep.reach);
      leftWrist.z = THREE.MathUtils.lerp(leftWrist.z, sweep.contact.z - 0.13, sweep.reach);
    }
    deal.updateWrist(rig.bones, rightWrist, rightPole);
    solveTwoBoneArmIK(rig.bones.LeftArm, rig.bones.LeftForeArm, rig.bones.LeftHand, leftWrist, leftPole, {
      fingerWorldDir: leftFingerDir,
      palmWorldNormal: leftPalmNormal,
    });
    deal.finishFrame(rig.bones);

    rig.setMorph('mouthSmile', 0.36 - grip * 0.21);
  });

  return <primitive object={scene} position={[0, DEALER_FLOOR_Y, DEALER_STAND_Z]} scale={0.96} />;
}

/**
 * Seated 3D Guest / Player Avatar (`camille.glb`, `marco.glb`, `player.glb`)
 * Seated naturally in their 3D leather club armchairs with Two-Bone Arm IK resting on the
 * padded table bolster / chair armrests, mocap breathing, eye blinks, and live poker mood!
 */
export function SeatedGuest3D({
  role,
  modelUrl,
  animUrl,
  position,
  rotationY,
  scale = 0.96,
  gameMoodRef,
  chips,
  riverRef,
  scrollActRef,
  activePhoneRef,
  handset,
  reducedMotion,
}) {
  const gltf = useGLTF(modelUrl);
  const animGltf = useGLTF(animUrl);
  const groupRef = useRef();

  const { scene, rig, mixer, updateEyes } = useMemo(() => {
    const cloned = SkeletonUtils.clone(gltf.scene);
    const indexed = indexWolf3DAvatar(cloned);
    applySpeakeasyWardrobe(indexed, role);

    const mx = new THREE.AnimationMixer(cloned);
    if (animGltf.animations?.[0]) {
      const rawClip = animGltf.animations[0];
      // Keep only gentle upper-torso/neck breathing tracks so seated legs & arm IK stay rock-solid
      const tracks = rawClip.tracks.filter((tr) => /(Spine1|Spine2|Neck|Head)\.quaternion/.test(tr.name));
      const clip = new THREE.AnimationClip(`${role}SeatedBreath`, rawClip.duration, tracks);
      const act = mx.clipAction(clip);
      act.timeScale = 0.55;
      act.time = role === 'camille' ? 1.3 : role === 'marco' ? 2.7 : 0.4;
      act.play();
    }
    return { scene: cloned, rig: indexed, mixer: mx, updateEyes: createCharacterEyes(indexed, role) };
  }, [gltf, animGltf, role]);

  // Precompute local-to-world IK targets for comfortable bolster / armchair resting arms
  const rightWristLocal = useMemo(() => new THREE.Vector3(), []);
  const leftWristLocal = useMemo(() => new THREE.Vector3(), []);
  const rightWristWorld = useMemo(() => new THREE.Vector3(), []);
  const leftWristWorld = useMemo(() => new THREE.Vector3(), []);
  const rightPoleWorld = useMemo(() => new THREE.Vector3(), []);
  const leftPoleWorld = useMemo(() => new THREE.Vector3(), []);
  const rFingerDir = useMemo(() => new THREE.Vector3(), []);
  const lFingerDir = useMemo(() => new THREE.Vector3(), []);
  const palmDownWorld = useMemo(() => new THREE.Vector3(0, -1, 0), []);
  const gazeTarget = useMemo(() => new THREE.Vector3(), []);
  const leanRef = useRef(0.08);
  const phonePose = useMemo(() => handset && ({
    focus: 0,
    wrist: new THREE.Vector3(),
    facing: new THREE.Vector3(),
    palm: new THREE.Vector3(),
    up: new THREE.Vector3(),
    thumb: new THREE.Vector3(),
    offset: new THREE.Vector3(),
    roll: new THREE.Quaternion(),
  }), [handset]);
  // They present with the hand nearest the middle of the table.
  const phoneInLeftHand = role === 'camille';

  useFrame((rootState, rawDt) => {
    const dt = Math.min(MAX_FRAME_DELTA, rawDt);
    const elapsed = rootState.clock.getElapsedTime();
    const scrollAct = scrollActRef?.current ?? 0;
    const presenting = handset
      ? smoothstep(0.46, 0.87, scrollAct) * (1 - smoothstep(1.13, 1.57, scrollAct))
      : 0;
    if (handset) {
      handset.visible = presenting > 0.015;
      const focused = Number(activePhoneRef.current === role);
      phonePose.focus = reducedMotion ? focused : THREE.MathUtils.damp(phonePose.focus, focused, 7, dt);
    }

    // For Player (`role === 'player'`): hidden in Act I first-person POV (`scrollAct < 0.22`)
    if (role === 'player' && groupRef.current) {
      const showPlayer = scrollAct > 0.22;
      groupRef.current.visible = showPlayer;
      if (!showPlayer) return;
    }

    // 1. Reset torso & head BEFORE mixer.update(dt) so no bone ever accumulates rotation across frames!
    rig.resetTorsoAndHead();
    mixer.update(dt);

    // Live poker mood reactions
    const mood = gameMoodRef?.current;
    const betting = role === 'camille' && presenting === 0 ? chips.motionFor('opponent') : null;
    const riverFocus = role === 'camille' ? riverRef.current.focus : 0;
    let targetLean = 0.10;
    let smile = 0.16;
    if (role === 'camille' && mood) {
      if (mood.phase === 'opponent-fold') {
        targetLean = 0.02;
        smile = 0.04;
      } else if (mood.winner === 'opponent') {
        targetLean = 0.16;
        smile = 0.48;
      } else if (mood.phase === 'decision') {
        targetLean = 0.12;
        smile = 0.22;
      }
    } else if (role === 'marco') {
      targetLean = 0.06; // Relaxed folded posture in club chair
      smile = 0.12;
    } else if (role === 'player') {
      targetLean = 0.12;
    }
    if (betting) targetLean += 0.22 * betting.reach;
    leanRef.current += (targetLean - leanRef.current) * (1 - Math.exp(-dt * 4.5));

    // 2. Seated lower-body & torso posture inside the 3D leather club chair (pelvis seated cleanly on cushion!)
    rig.applySeatedLegsPose({
      hipHeight: 0.63,
      legSpread: role === 'marco' ? 0.15 : 0.11,
      leanForward: leanRef.current,
    });

    // Subtle natural head turn toward table center / dealer
    const idleYaw =
      role === 'camille'
        ? -0.14 + Math.sin(elapsed * 0.42) * 0.04
        : role === 'marco'
          ? 0.14 + Math.cos(elapsed * 0.38) * 0.04
          : Math.sin(elapsed * 0.35) * 0.03;
    const headYaw = THREE.MathUtils.lerp(idleYaw, phoneInLeftHand ? -0.45 : 0.45, presenting);
    rig.addBoneOffset('Head', 0.05 - leanRef.current * 0.25, headYaw, 0);

    rig.rotateBoneFromRest('RightShoulder', 0.05, 0.04, -0.06);
    rig.rotateBoneFromRest('LeftShoulder', 0.05, -0.04, 0.06);
    rig.resetBone('RightArm');
    rig.resetBone('RightForeArm');
    rig.resetBone('RightHand');
    rig.resetBone('LeftArm');
    rig.resetBone('LeftForeArm');
    rig.resetBone('LeftHand');

    if (!groupRef.current) return;
    groupRef.current.updateMatrixWorld(true);

    // Keep the elbows and forearms clear of the padded rail.
    rightPoleWorld.set(-0.44, 0.78, -0.14);
    leftPoleWorld.set(0.44, 0.78, -0.14);
    if (role === 'camille') {
      // Bring the resting arm forward so the jacket clears the chair bolster.
      rightWristLocal.set(-0.16, 0.98, 0.38 + leanRef.current * 0.20);
      leftWristLocal.set(0.20, 0.98, 0.26);
      rightPoleWorld.set(-0.50, 0.98, -0.33);
      leftPoleWorld.set(
        THREE.MathUtils.lerp(0.46, 0.44, presenting),
        THREE.MathUtils.lerp(0.99, 0.78, presenting),
        THREE.MathUtils.lerp(-0.23, -0.14, presenting),
      );
    } else if (role === 'marco') {
      rightWristLocal.set(-0.31, 0.74, 0.08);
      leftWristLocal.set(0.20, 0.99, 0.25);
      leftPoleWorld.set(0.52, 1.03, -0.35);
    } else {
      // South player: both forearms resting comfortably on the south padded leather bolster
      rightWristLocal.set(-0.21, 0.935, 0.26);
      leftWristLocal.set(0.21, 0.935, 0.26);
    }

    if (handset?.visible) {
      const { focus, wrist } = phonePose;
      wrist.set(phoneInLeftHand ? 0.20 : -0.20, 1.03 + focus * 0.13, 0.33 + focus * 0.09);
      const presentingWrist = phoneInLeftHand ? leftWristLocal : rightWristLocal;
      // Marco lifts his forearm over the rail before extending it forward.
      const lift = role === 'marco' ? smoothstep(0, 0.55, presenting) : presenting;
      const reach = role === 'marco' ? smoothstep(0.38, 1, presenting) : presenting;
      const height = THREE.MathUtils.lerp(presentingWrist.y, wrist.y, lift);
      presentingWrist.lerp(wrist, reach).y = height;
    }

    rightWristWorld.copy(rightWristLocal).applyMatrix4(groupRef.current.matrixWorld);
    leftWristWorld.copy(leftWristLocal).applyMatrix4(groupRef.current.matrixWorld);

    rightPoleWorld.applyMatrix4(groupRef.current.matrixWorld);
    leftPoleWorld.applyMatrix4(groupRef.current.matrixWorld);

    if (betting) {
      leftWristWorld.x = THREE.MathUtils.lerp(leftWristWorld.x, betting.contact.x - 0.08, betting.reach);
      leftWristWorld.y = THREE.MathUtils.lerp(leftWristWorld.y, betting.contact.y + 0.043, betting.reach);
      leftWristWorld.z = THREE.MathUtils.lerp(leftWristWorld.z, betting.contact.z - 0.11, betting.reach);
    }
    const rotQuat = groupRef.current.quaternion;
    rFingerDir.set(0.14, -0.18, 0.97).normalize().applyQuaternion(rotQuat);
    lFingerDir.set(-0.14, -0.18, 0.97).normalize().applyQuaternion(rotQuat);

    let leftPalm = palmDownWorld;
    let rightPalm = palmDownWorld;
    if (handset?.visible) {
      const { facing, palm, up } = phonePose;
      const wrist = phoneInLeftHand ? leftWristWorld : rightWristWorld;
      facing.subVectors(rootState.camera.position, wrist).normalize();
      up.set(phoneInLeftHand ? -0.32 : 0.32, 1, 0);
      up.addScaledVector(facing, -up.dot(facing)).normalize();
      const fingers = phoneInLeftHand ? lFingerDir : rFingerDir;
      fingers.lerp(up, presenting).normalize();
      palm.copy(palmDownWorld).lerp(facing, presenting).normalize();
      if (phoneInLeftHand) leftPalm = palm;
      else rightPalm = palm;
    }

    solveTwoBoneArmIK(rig.bones.RightArm, rig.bones.RightForeArm, rig.bones.RightHand, rightWristWorld, rightPoleWorld, {
      fingerWorldDir: rFingerDir,
      palmWorldNormal: rightPalm,
    });
    solveTwoBoneArmIK(rig.bones.LeftArm, rig.bones.LeftForeArm, rig.bones.LeftHand, leftWristWorld, leftPoleWorld, {
      fingerWorldDir: lFingerDir,
      palmWorldNormal: leftPalm,
    });

    rig.poseHandFingers('right', { curl: 0.26, spread: 0.04, thumbCurl: 0.22 });
    rig.poseHandFingers('left', { curl: 0.28, spread: 0.04, thumbCurl: 0.22 });
    if (handset?.visible) {
      const handName = phoneInLeftHand ? 'LeftHand' : 'RightHand';
      const hand = rig.bones[handName];
      rig.poseHandFingers(phoneInLeftHand ? 'left' : 'right', {
        curl: 0.68, indexCurl: 0.55, spread: 0.015, thumbCurl: 0.50,
      });
      // Align the near bezel with the thumb so the grip leaves the cards in view.
      const { thumb, offset, roll } = phonePose;
      hand.worldToLocal(rig.bones[`${handName}Thumb4`].getWorldPosition(thumb));
      const direction = phoneInLeftHand ? -1 : 1;
      roll.setFromAxisAngle(PHONE_NORMAL, direction * 0.16);
      const depth = Math.max(0.061, thumb.z - 0.009);
      offset.set(direction * (PHONE_WIDTH / 2 - 0.024), 0.076, depth - thumb.z);
      offset.applyQuaternion(roll).add(thumb);
      handset.position.copy(hand.localToWorld(offset));
      hand.getWorldQuaternion(handset.quaternion).multiply(roll);
      handset.updateMatrixWorld(true);
    }

    const idleGlance = (elapsed + (role === 'camille' ? 0.1 : 3.1)) % 9.1;
    const glance = smoothstep(4.7, 5.1, idleGlance) * (1 - smoothstep(5.9, 6.25, idleGlance));
    gazeTarget.copy(role === 'camille' ? rootState.camera.position : DEALER_GAZE);
    if (role === 'camille') gazeTarget.y -= gazeTarget.distanceTo(groupRef.current.position) * 0.045;
    gazeTarget.lerp(BOARD_GAZE, glance * 0.8);
    if (betting) gazeTarget.lerp(betting.contact, betting.reach);
    if (riverFocus) gazeTarget.lerp(RIVER_GAZE, riverFocus);
    if (presenting > 0) gazeTarget.lerp(rootState.camera.position, presenting * 0.85);
    updateEyes(gazeTarget, elapsed, dt);
    if (role === 'camille') {
      rig.setMorph('mouthSmileLeft', smile);
      rig.setMorph('mouthSmileRight', smile);
    }
  });

  return (
    <group ref={groupRef} position={position} rotation={[0, rotationY, 0]} scale={scale}>
      <primitive object={scene} />
    </group>
  );
}

// Start the dealer and opponent loads together, before the scene suspends.
useGLTF.preload('/demo/models/dealer.glb');
useGLTF.preload('/demo/models/camille.glb');
useGLTF.preload('/demo/models/anim-f-idle.glb');
