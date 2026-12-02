import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';
import { indexWolf3DAvatar, solveTwoBoneArmIK } from './ik-solver.js';
import { createWoolSuitTexture } from './hand-rig-3d.js';

const RINGS = 12;
const SIDES = 18;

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
  geometry.addGroup(0, SIDES * 6, 0);
  geometry.addGroup(SIDES * 6, indices.length - SIDES * 6, 1);
  const cuff = new THREE.MeshStandardMaterial({ color: 0xc6b7a0, roughness: 0.78, side: THREE.DoubleSide });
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
  const geometry = mesh.geometry.clone();
  const handJoints = mesh.skeleton.bones.map((bone) => bone.name.startsWith(prefix + 'Hand'));
  const jointIndices = geometry.getAttribute('skinIndex');
  const weights = geometry.getAttribute('skinWeight');
  const handWeight = Array.from({ length: jointIndices.count }, (_, vertex) => {
    let total = 0;
    for (let slot = 0; slot < 4; slot++) {
      if (handJoints[jointIndices.getComponent(vertex, slot)]) total += weights.getComponent(vertex, slot);
    }
    return total;
  });
  const allTriangles = geometry.getIndex().array;
  const triangles = [];
  for (let i = 0; i < allTriangles.length; i += 3) {
    const a = allTriangles[i];
    const b = allTriangles[i + 1];
    const c = allTriangles[i + 2];
    if (handWeight[a] + handWeight[b] + handWeight[c] > 1.15) triangles.push(a, b, c);
  }
  geometry.setIndex(triangles);
  copy.geometry = geometry;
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
  for (const mesh of Object.values(rig.meshesByName)) mesh.visible = false;
  const hands = {
    left: isolateHand(skin, 'Left'),
    right: isolateHand(skin, 'Right'),
  };
  skin.parent.add(hands.left, hands.right);

  const sleeves = { left: buildSleeve(), right: buildSleeve() };
  group.add(sleeves.left, sleeves.right);
  character.position.set(0, -1.29, 1.14);
  character.rotation.y = Math.PI;
  character.scale.setScalar(1.07);
  group.visible = false;

  const palm = new THREE.Vector3(0, -1, 0);
  const x = new THREE.Vector3();
  const z = new THREE.Vector3();
  const pad = new THREE.Vector3();
  const segment = new THREE.Vector3();
  const wrist = new THREE.Vector3();
  const contact = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const fingerJointNames = ['RightHandIndex3', 'RightHandIndex2', 'RightHandIndex1'];
  const neutralFinger = fingerJointNames.map(() => new THREE.Quaternion());
  const currentDirection = new THREE.Vector3();
  const desiredDirection = new THREE.Vector3();
  const fingerTarget = new THREE.Vector3();
  const correction = new THREE.Quaternion();

  const actualWrist = new THREE.Vector3();
  const nearEnd = new THREE.Vector3();
  const ray = new THREE.Vector3();
  const elbow = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const center = new THREE.Vector3();
  const screenWrist = new THREE.Vector3();
  const sleeveCenters = Array.from({ length: RINGS + 1 }, () => new THREE.Vector3());
  const curve = new THREE.CubicBezierCurve3();

  const arms = {
    left: {
      prefix: 'Left',
      rest: new THREE.Vector3(-0.48, 0.145, 1.02),
      pole: new THREE.Vector3(-0.39, 0.05, 1.17),
      fingers: new THREE.Vector3(0.48, -0.15, -0.87).normalize(),
    },
    right: {
      prefix: 'Right',
      rest: new THREE.Vector3(0.12, 0.16, 1.02),
      pole: new THREE.Vector3(0.41, 0.04, 1.17),
      fingers: new THREE.Vector3(),
    },
  };

  function poseArm(side, amount, target, contactFinger, fingerPose) {
    const { prefix, fingers, rest, pole } = arms[side];
    const { bones } = rig;
    const hand = bones[prefix + 'Hand'];
    const tip = bones[prefix + 'Hand' + contactFinger + '4'];
    rig.resetBone(prefix + 'Arm');
    rig.resetBone(prefix + 'ForeArm');
    rig.resetBone(prefix + 'Hand');
    rig.poseHandFingers(side, fingerPose);
    tip.getWorldPosition(pad).lerp(tip.parent.getWorldPosition(segment), 0.15);
    hand.worldToLocal(pad);
    x.crossVectors(fingers, palm).normalize();
    z.crossVectors(x, fingers).normalize();
    basis.makeBasis(x, fingers, z);
    pad.multiplyScalar(character.scale.x).applyMatrix4(basis);
    wrist.copy(rest).lerp(segment.copy(target).sub(pad), amount);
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
    bones[prefix + 'Hand'].getWorldPosition(actualWrist);
    bones[prefix + 'ForeArm'].getWorldPosition(elbow);

    // Keep the near end below the frame as the camera and viewport change.
    screenWrist.copy(actualWrist).project(camera);
    const screenX = THREE.MathUtils.clamp(screenWrist.x + sign * 0.16, -1.12, 1.12);
    ray.set(screenX, -1.31, 0.5).unproject(camera).sub(camera.position).normalize();
    const depth = Math.min(Math.max(1.27, actualWrist.z + 0.43), camera.position.z - 0.24);
    nearEnd.copy(camera.position).addScaledVector(ray, (depth - camera.position.z) / ray.z);
    curve.v0.copy(actualWrist).lerp(elbow, 0.035);
    curve.v1.copy(curve.v0).lerp(nearEnd, 0.30).lerp(elbow, 0.12);
    curve.v1.y = Math.max(curve.v1.y, curve.v0.y, 0.158);
    curve.v2.copy(curve.v0).lerp(nearEnd, 0.72);
    curve.v2.y = Math.max(curve.v2.y, 0.194);
    curve.v3.copy(nearEnd);

    const geometry = sleeves[side].geometry;
    const vertices = geometry.attributes.position;
    for (let ring = 0; ring <= RINGS; ring++) {
      const t = ring === 0 ? 0 : 0.046 + (ring - 1) / (RINGS - 1) * 0.954;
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
      const t = ring / RINGS;
      center.copy(sleeveCenters[ring]);
      axis.subVectors(sleeveCenters[Math.min(ring + 1, RINGS)], sleeveCenters[Math.max(ring - 1, 0)]).normalize();
      x.set(axis.z, 0, -axis.x);
      if (x.lengthSq() < 0.00001) x.set(1, 0, 0);
      x.normalize();
      z.crossVectors(axis, x).normalize();
      const base = 0.028 + t * 0.014 + (ring === 1 ? 0.002 : 0);
      for (let i = 0; i <= SIDES; i++) {
        const angle = i * Math.PI * 2 / SIDES;
        const radius = base + Math.sin(angle * 3 + t * 19) * 0.0014 * Math.sin(Math.PI * t);
        const horizontal = Math.cos(angle) * radius;
        const vertical = Math.sin(angle) * radius * 0.83;
        vertices.setXYZ(ring * (SIDES + 1) + i,
          center.x + x.x * horizontal + z.x * vertical,
          center.y + x.y * horizontal + z.y * vertical,
          center.z + x.z * horizontal + z.z * vertical);
      }
    }
    vertices.needsUpdate = true;
    geometry.computeVertexNormals();
  }

  return {
    group,
    update(scrollAct, camera) {
      const peek = cards.peekAmount;
      const bet = chips.motionFor('player');
      group.visible = scrollAct < 0.23 && (peek > 0.002 || Boolean(bet));
      if (!group.visible) return;
      character.position.x = -0.085 * peek;
      character.position.z = 1.17 - 0.26 * (bet?.reach ?? 0);
      group.updateMatrixWorld(true);
      hands.left.visible = sleeves.left.visible = peek > 0.002;
      hands.right.visible = sleeves.right.visible = Boolean(bet) || peek > 0.002;
      const guard = THREE.MathUtils.smoothstep(peek, 0, 0.50);
      if (hands.left.visible) {
        poseArm('left', guard, cards.getPeekContact(contact, 0, 'guard'), 'Index', {
          curl: 0.16 + 0.14 * guard, spread: 0.085, thumbCurl: 0.28,
        });
        shapeSleeve('left', camera);
      }
      if (bet) {
        arms.right.fingers.set(-0.11, -0.38, -0.92).normalize();
        poseArm('right', bet.reach, bet.contact, 'Middle', { curl: 0.39, thumbCurl: 0.34 });
      } else {
        arms.right.fingers.set(-0.66, -0.02 - peek * 0.085, -0.74).normalize();
        const grip = THREE.MathUtils.smoothstep(peek, 0, 0.42);
        poseArm('right', grip, cards.getPeekContact(contact, 1), 'Thumb', {
          curl: 0.24 + 0.19 * grip, indexCurl: 0.33, spread: 0.028, thumbCurl: 0.38,
        });
        if (grip > 0) closeIndexOnCard(grip);
      }
      shapeSleeve('right', camera);
    },
  };
}
