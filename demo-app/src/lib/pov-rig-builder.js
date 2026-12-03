import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';
import { getContactShadowTexture } from './cards3d.js';
import { indexWolf3DAvatar, solveTwoBoneArmIK } from './ik-solver.js';
import { createPoplinTexture, createWoolSuitTexture } from './hand-rig-3d.js';
import { refineHandSurface } from './hand-surface.js';

const RINGS = 16;
const SIDES = 24;
const CUFF = [
  { depth: -0.003, width: 0.0165, height: 0.0115 },
  { depth: 0, width: 0.027, height: 0.021 },
  { depth: 0.018, width: 0.028, height: 0.022 },
];
const CUFF_END = CUFF.length - 1;

function buildSleeve() {
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array((RINGS + 1) * (SIDES + 1) * 3), 3);
  const uv = [];
  const indices = [];
  geometry.setAttribute('position', positions.setUsage(THREE.DynamicDrawUsage));
  for (let ring = 0; ring <= RINGS; ring++) {
    for (let i = 0; i <= SIDES; i++) {
      uv.push(i / SIDES, ring / RINGS);
      if (ring === RINGS || i === SIDES) continue;
      const a = ring * (SIDES + 1) + i;
      const b = a + SIDES + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  const cuffIndices = SIDES * 6 * CUFF_END;
  geometry.addGroup(0, cuffIndices, 0);
  geometry.addGroup(cuffIndices, indices.length - cuffIndices, 1);
  const cuff = new THREE.MeshStandardMaterial({
    color: 0xc7b69e,
    map: createPoplinTexture(),
    roughness: 0.85,
    side: THREE.DoubleSide,
  });
  const wool = new THREE.MeshPhysicalMaterial({
    map: createWoolSuitTexture('#382b24', 'rgba(125, 99, 80, 0.25)'),
    side: THREE.DoubleSide,
    roughness: 0.87,
    sheen: 0.19,
    sheenColor: new THREE.Color(0x97857b),
  });
  const mesh = new THREE.Mesh(geometry, [cuff, wool]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

function isolateHand(mesh, prefix) {
  const copy = mesh.clone();
  const geometry = mesh.geometry;
  const wristBone = mesh.skeleton.getBoneByName(prefix + 'Hand');
  const handJoints = mesh.skeleton.bones.map((bone) => bone.name.startsWith(prefix + 'Hand'));
  const forearmJoint = mesh.skeleton.bones.findIndex((bone) => bone.name === prefix + 'ForeArm');
  const jointIndices = geometry.getAttribute('skinIndex');
  const weights = geometry.getAttribute('skinWeight');
  const wristPoint = new THREE.Vector3();
  const inWristSpace = new THREE.Matrix4().copy(wristBone.matrixWorld).invert().multiply(mesh.matrixWorld);
  const handWeight = new Float32Array(jointIndices.count);
  const wristBand = new Uint8Array(jointIndices.count);
  for (let vertex = 0; vertex < jointIndices.count; vertex++) {
    let forearmWeight = 0;
    for (let slot = 0; slot < 4; slot++) {
      const joint = jointIndices.getComponent(vertex, slot);
      const weight = weights.getComponent(vertex, slot);
      if (handJoints[joint]) handWeight[vertex] += weight;
      if (joint === forearmJoint) forearmWeight += weight;
    }
    if (forearmWeight + handWeight[vertex] < 0.6) continue;
    wristPoint.fromBufferAttribute(geometry.attributes.position, vertex);
    mesh.applyBoneTransform(vertex, wristPoint).applyMatrix4(inWristSpace);
    // Keep skin running into the shirt rather than cutting at the hand weights.
    wristBand[vertex] = wristPoint.y >= -0.068 && wristPoint.y <= 0.027 &&
      Math.abs(wristPoint.x) < 0.047 && Math.abs(wristPoint.z) < 0.045;
  }
  const allTriangles = geometry.getIndex().array;
  const triangles = [];
  for (let i = 0; i < allTriangles.length; i += 3) {
    const a = allTriangles[i];
    const b = allTriangles[i + 1];
    const c = allTriangles[i + 2];
    const hands = handWeight[a] + handWeight[b] + handWeight[c];
    if (hands > 1.15 || (wristBand[a] && wristBand[b] && wristBand[c])) triangles.push(a, b, c);
  }
  copy.geometry = refineHandSurface(geometry, triangles);
  copy.visible = true;
  copy.frustumCulled = false;
  return copy;
}

export function buildPlayerHandsRig(avatar, cards, chips) {
  const group = new THREE.Group();
  group.name = 'PlayerFirstPersonArms';
  const character = SkeletonUtils.clone(avatar);
  group.add(character);
  const rig = indexWolf3DAvatar(character);
  const skin = rig.meshesByName.Wolf3D_Body;
  character.updateMatrixWorld(true);
  for (const mesh of Object.values(rig.meshesByName)) mesh.visible = false;
  const hands = {
    left: isolateHand(skin, 'Left'),
    right: isolateHand(skin, 'Right'),
  };
  const skinMaterial = skin.material.clone();
  skinMaterial.color.multiplyScalar(0.94);
  skinMaterial.roughness = Math.max(skinMaterial.roughness, 0.68);
  hands.left.material = hands.right.material = skinMaterial;
  skin.parent.add(hands.left, hands.right);

  const sleeves = { left: buildSleeve(), right: buildSleeve() };
  group.add(sleeves.left, sleeves.right);
  const shadowGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shadows = Object.fromEntries(['left', 'right'].map((side) => {
    const material = new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(), transparent: true, depthWrite: false,
    });
    const shadow = new THREE.Mesh(shadowGeometry, material);
    group.add(shadow);
    return [side, shadow];
  }));
  character.position.set(0, -1.29, 1.14);
  character.rotation.y = Math.PI;
  character.scale.setScalar(1.07);
  group.visible = false;

  const x = new THREE.Vector3();
  const z = new THREE.Vector3();
  const pad = new THREE.Vector3();
  const segment = new THREE.Vector3();
  const wrist = new THREE.Vector3();
  const contact = new THREE.Vector3();
  const thumbContact = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const fingerJointNames = ['RightHandIndex3', 'RightHandIndex2', 'RightHandIndex1'];
  const neutralFinger = fingerJointNames.map(() => new THREE.Quaternion());
  const currentDirection = new THREE.Vector3();
  const desiredDirection = new THREE.Vector3();
  const fingerTarget = new THREE.Vector3();
  const correction = new THREE.Quaternion();

  const actualWrist = new THREE.Vector3();
  const cuffOrigin = new THREE.Vector3();
  const wristRotation = new THREE.Quaternion();
  const wristBack = new THREE.Vector3();
  const wristWidth = new THREE.Vector3();
  const palmCenter = new THREE.Vector3();
  const sleeveWidth = new THREE.Vector3();
  const nearEnd = new THREE.Vector3();
  const ray = new THREE.Vector3();
  const elbow = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const center = new THREE.Vector3();
  const seamNormal = new THREE.Vector3();
  const edgeNormal = new THREE.Vector3();
  const screenWrist = new THREE.Vector3();
  const screenFinger = new THREE.Vector3();
  const sleeveCenters = Array.from({ length: RINGS + 1 }, () => new THREE.Vector3());
  const curve = new THREE.CubicBezierCurve3();

  const arms = {
    left: {
      prefix: 'Left',
      rest: new THREE.Vector3(-0.48, 0.145, 1.02),
      pole: new THREE.Vector3(-0.39, 0.05, 1.17),
      fingers: new THREE.Vector3(0.36, 0.20, -0.91).normalize(),
      palm: new THREE.Vector3(0.17, -0.98, 0.07).normalize(),
    },
    right: {
      prefix: 'Right',
      rest: new THREE.Vector3(0.12, 0.16, 1.02),
      pole: new THREE.Vector3(0.41, 0.04, 1.17),
      fingers: new THREE.Vector3(),
      palm: new THREE.Vector3(),
    },
  };

  function poseArm(side, amount, target, contactFinger, fingerPose, followPocket = false) {
    const { prefix, fingers, palm, rest, pole } = arms[side];
    const { bones } = rig;
    const hand = bones[prefix + 'Hand'];
    const tip = bones[prefix + 'Hand' + contactFinger + '4'];
    rig.resetBone(prefix + 'Arm');
    rig.resetBone(prefix + 'ForeArm');
    rig.resetBone(prefix + 'Hand');
    rig.poseHandFingers(side, fingerPose);
    if (side === 'left') rig.addBoneOffset('LeftHandThumb1', -0.10, 0.10, 0.19);
    tip.getWorldPosition(pad).lerp(tip.parent.getWorldPosition(segment), 0.15);
    hand.worldToLocal(pad);
    x.crossVectors(fingers, palm).normalize();
    z.crossVectors(x, fingers).normalize();
    basis.makeBasis(x, fingers, z);
    pad.multiplyScalar(character.scale.x).applyMatrix4(basis);
    wrist.copy(rest);
    if (followPocket) {
      wrist.set(target.x + (side === 'left' ? -0.15 : 0.13), Math.max(0.13, target.y), target.z + 0.21);
    }
    wrist.lerp(segment.copy(target).sub(pad), amount);
    solveTwoBoneArmIK(bones[prefix + 'Arm'], bones[prefix + 'ForeArm'], hand, wrist, pole, {
      fingerWorldDir: fingers,
      palmWorldNormal: palm,
    });
  }

  function closeIndexOnCard(grip) {
    const { bones } = rig;
    const tip = bones.RightHandIndex4;
    cards.getPeekContact(fingerTarget, 1, 'index');
    fingerJointNames.forEach((name, i) => neutralFinger[i].copy(bones[name].quaternion));
    tip.getWorldPosition(pad).lerp(tip.parent.getWorldPosition(segment), 0.15);
    fingerTarget.lerp(pad, 1 - grip);
    for (let pass = 0; pass < 5; pass++) {
      if (pad.distanceToSquared(fingerTarget) < 0.000016) break;
      fingerJointNames.forEach((name, i) => {
        const joint = bones[name];
        currentDirection.copy(joint.parent.worldToLocal(pad)).sub(joint.position).normalize();
        desiredDirection.copy(joint.parent.worldToLocal(segment.copy(fingerTarget))).sub(joint.position).normalize();
        correction.setFromUnitVectors(currentDirection, desiredDirection);
        joint.quaternion.premultiply(correction);
        const turn = neutralFinger[i].angleTo(joint.quaternion);
        const limit = 0.55 * grip;
        if (turn > limit) joint.quaternion.slerp(neutralFinger[i], 1 - limit / turn);
        tip.getWorldPosition(pad).lerp(tip.parent.getWorldPosition(segment), 0.15);
      });
    }
  }

  function shapeSleeve(side, camera) {
    const { prefix } = arms[side];
    const { bones } = rig;
    const sign = side === 'left' ? -1 : 1;
    const hand = bones[prefix + 'Hand'];
    hand.getWorldPosition(actualWrist);
    hand.getWorldQuaternion(wristRotation);
    wristBack.set(0, -1, 0).applyQuaternion(wristRotation);
    wristWidth.set(1, 0, 0).applyQuaternion(wristRotation);
    hand.localToWorld(cuffOrigin.set(side === 'left' ? 0.0035 : -0.0035, 0, 0.001));
    bones[prefix + 'ForeArm'].getWorldPosition(elbow);

    // Keep the near end below the frame as the camera and viewport change.
    screenWrist.copy(actualWrist).project(camera);
    let screenX = THREE.MathUtils.clamp(screenWrist.x + sign * 0.22, -1.12, 1.12);
    let screenY = -1.31;
    if (side === 'left') {
      // Extend the sleeve back along the projected hand, letting it exit through
      // the side on narrow views instead of bending sharply toward the bottom.
      bones.LeftHandIndex4.getWorldPosition(screenFinger).project(camera);
      const backX = Math.min(-0.02, screenWrist.x - screenFinger.x);
      const backY = Math.min(-0.02, screenWrist.y - screenFinger.y);
      const toEdge = Math.max(0, Math.min(
        (-1.24 - screenWrist.x) / backX,
        (screenY - screenWrist.y) / backY,
      ));
      screenX = THREE.MathUtils.lerp(screenX, screenWrist.x + backX * toEdge, 0.94);
      screenY = THREE.MathUtils.lerp(screenY, screenWrist.y + backY * toEdge, 0.94);
    }
    ray.set(screenX, screenY, 0.5).unproject(camera).sub(camera.position).normalize();
    const depth = Math.min(Math.max(1.27, actualWrist.z + 0.43), camera.position.z - 0.24);
    nearEnd.copy(camera.position).addScaledVector(ray, (depth - camera.position.z) / ray.z);
    curve.v0.copy(cuffOrigin).addScaledVector(wristBack, CUFF[CUFF_END].depth);
    curve.v1.copy(curve.v0).addScaledVector(wristBack, 0.16).lerp(elbow, 0.15);
    curve.v2.copy(curve.v0).lerp(nearEnd, 0.72);
    curve.v2.y = Math.max(curve.v2.y, 0.194);
    curve.v3.copy(nearEnd);

    const geometry = sleeves[side].geometry;
    const vertices = geometry.attributes.position;
    for (let ring = 0; ring <= RINGS; ring++) {
      const profile = CUFF[ring];
      if (profile) {
        sleeveCenters[ring].copy(cuffOrigin).addScaledVector(wristBack, profile.depth);
        continue;
      }
      const t = (ring - CUFF_END) / (RINGS - CUFF_END);
      const point = curve.getPoint(t, sleeveCenters[ring]);
      const railRise = THREE.MathUtils.smoothstep(point.z, 0.76, 0.98);
      const nearEdge = 1 - THREE.MathUtils.smoothstep(point.z, 1.08, 1.24);
      const surfaceClearance = (0.058 + 0.102 * railRise) * nearEdge;
      const blend = THREE.MathUtils.smoothstep(t, 0, 0.20);
      const gap = surfaceClearance - point.y;
      const roundedLift = (gap + Math.sqrt(gap * gap + 0.0025)) * 0.5;
      point.y += roundedLift * blend * nearEdge;
    }

    for (let ring = 0; ring <= RINGS; ring++) {
      const profile = CUFF[ring];
      const t = Math.max(0, (ring - CUFF_END) / (RINGS - CUFF_END));
      center.copy(sleeveCenters[ring]);
      axis.subVectors(sleeveCenters[Math.min(ring + 1, RINGS)], sleeveCenters[Math.max(ring - 1, 0)]).normalize();
      x.set(axis.z, 0, -axis.x);
      if (x.lengthSq() < 0.00001) x.set(1, 0, 0);
      x.normalize();
      sleeveWidth.copy(wristWidth).addScaledVector(axis, -wristWidth.dot(axis)).normalize();
      if (sleeveWidth.dot(x) < 0) x.negate();
      x.lerp(sleeveWidth, 1 - THREE.MathUtils.smoothstep(t, 0, 0.25)).normalize();
      if (profile) {
        axis.copy(wristBack);
        x.copy(wristWidth);
      }
      z.crossVectors(axis, x).normalize();
      const width = profile?.width ?? 0.029 + t * 0.010;
      const height = profile?.height ?? 0.023 + t * 0.009;
      for (let i = 0; i <= SIDES; i++) {
        const angle = i * Math.PI * 2 / SIDES;
        const fold = Math.sin(angle * 3 + t * 19) * 0.0016 * Math.sin(Math.PI * t);
        const horizontal = Math.cos(angle) * (width + fold);
        const vertical = Math.sin(angle) * (height + fold);
        vertices.setXYZ(ring * (SIDES + 1) + i,
          center.x + x.x * horizontal + z.x * vertical,
          center.y + x.y * horizontal + z.y * vertical,
          center.z + x.z * horizontal + z.z * vertical);
      }
    }
    vertices.needsUpdate = true;
    geometry.computeVertexNormals();
    const normals = geometry.attributes.normal;
    for (let ring = 0; ring <= RINGS; ring++) {
      const first = ring * (SIDES + 1);
      const last = first + SIDES;
      seamNormal.fromBufferAttribute(normals, first).add(edgeNormal.fromBufferAttribute(normals, last)).normalize();
      normals.setXYZ(first, seamNormal.x, seamNormal.y, seamNormal.z);
      normals.setXYZ(last, seamNormal.x, seamNormal.y, seamNormal.z);
    }
  }

  function placeHandShadow(side, amount) {
    const hand = rig.bones[arms[side].prefix + 'Hand'];
    hand.getWorldPosition(actualWrist);
    hand.localToWorld(palmCenter.set(0, 0.063, 0));
    const handHeight = Math.max(0, palmCenter.y);
    const shadow = shadows[side];
    shadow.visible = amount > 0;
    shadow.position.set(palmCenter.x, 0.002, palmCenter.z);
    shadow.rotation.y = Math.atan2(palmCenter.x - actualWrist.x, palmCenter.z - actualWrist.z);
    shadow.scale.set(0.098 + handHeight * 0.24, 1, 0.183 + handHeight * 0.20);
    shadow.material.opacity = amount * THREE.MathUtils.lerp(0.54, 0.13, THREE.MathUtils.smoothstep(handHeight, 0.035, 0.22));
  }

  return {
    group,
    update(scrollAct, camera) {
      const peek = cards.peekAmount;
      const bet = chips.motionFor('player');
      group.visible = scrollAct < 0.23 && (peek > 0.002 || Boolean(bet));
      if (!group.visible) return;
      if (peek > 0.002) cards.getPeekContact(thumbContact, 1);
      character.position.x = bet ? 0 : thumbContact.x + 0.075;
      character.position.z = bet ? 1.17 - 0.26 * bet.reach : thumbContact.z + 0.44;
      group.updateMatrixWorld(true);
      hands.left.visible = sleeves.left.visible = peek > 0.002;
      hands.right.visible = sleeves.right.visible = Boolean(bet) || peek > 0.002;
      const grip = THREE.MathUtils.smoothstep(peek, 0, 0.55);
      if (hands.left.visible) {
        poseArm('left', grip, cards.getPeekContact(contact, 0, 'guard'), 'Index', {
          curl: 0.14 + 0.06 * grip, indexCurl: 0.11, spread: 0.02, thumbCurl: 0.48,
        }, true);
        shapeSleeve('left', camera);
      }
      if (bet) {
        arms.right.fingers.set(-0.11, -0.38, -0.92).normalize();
        arms.right.palm.set(0, -1, 0);
        poseArm('right', bet.reach, bet.contact, 'Middle', { curl: 0.39, thumbCurl: 0.34 });
      } else {
        arms.right.fingers.set(-0.49, -0.14, -0.86).normalize();
        arms.right.palm.set(-0.43, -0.90, 0.04).normalize();
        poseArm('right', grip, thumbContact, 'Thumb', {
          curl: 0.19 + 0.19 * grip, indexCurl: 0.38, spread: 0.018, thumbCurl: 0.43,
        }, true);
        if (grip > 0) closeIndexOnCard(grip);
      }
      shapeSleeve('right', camera);
      placeHandShadow('left', grip);
      placeHandShadow('right', bet ? 0 : grip);
    },
  };
}
