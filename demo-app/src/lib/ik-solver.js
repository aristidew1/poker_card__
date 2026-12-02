// Analytical Two-Bone Inverse Kinematics & Skeletal Pose Controller for Wolf3D / Mixamo
// 65-bone humanoid rigs (where every limb bone extends along local +Y).
// Uses closed-form Law of Cosines + minimal-swing world-space quaternion alignment so
// continuous SkinnedMesh arms deform from Shoulder -> UpperArm -> ForeArm -> Hand with
// zero iteration jitter, zero elbow flipping, and zero candy-wrapper forearm twist.

import * as THREE from 'three';

const _sPos = new THREE.Vector3();
const _ePos = new THREE.Vector3();
const _wPos = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _uDir = new THREE.Vector3();
const _poleVec = new THREE.Vector3();
const _bendDir = new THREE.Vector3();
const _d1 = new THREE.Vector3();
const _d2 = new THREE.Vector3();
const _curY = new THREE.Vector3();
const _qWorld = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _qSwing = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _qTmp = new THREE.Quaternion();
const _mHand = new THREE.Matrix4();
const _handX = new THREE.Vector3();
const _handY = new THREE.Vector3();
const _handZ = new THREE.Vector3();
const _faZ = new THREE.Vector3();
const _faTargetZ = new THREE.Vector3();
const _qHandWorld = new THREE.Quaternion();
const UP_Y = new THREE.Vector3(0, 1, 0);
const LOCAL_Z = new THREE.Vector3(0, 0, 1);

/**
 * Aligns `bone`'s local +Y axis in world space toward `desiredWorldDir` via minimal-swing
 * rotation on top of `bone`'s current orientation (preserving natural anatomical twist).
 */
export function swingBoneYToWorldDir(bone, desiredWorldDir) {
  if (!bone || !bone.parent) return;
  bone.parent.updateWorldMatrix(true, false);
  bone.updateMatrixWorld(true);

  bone.getWorldQuaternion(_qWorld);
  _curY.copy(UP_Y).applyQuaternion(_qWorld).normalize();

  _qSwing.setFromUnitVectors(_curY, desiredWorldDir);
  _qWorld.premultiply(_qSwing);

  bone.parent.getWorldQuaternion(_qParentInv).invert();
  bone.quaternion.copy(_qParentInv).multiply(_qWorld);
  bone.updateMatrixWorld(true);
}

/**
 * Closed-form Two-Bone Analytical IK for `upperArm` (RightArm/LeftArm) -> `foreArm` -> `hand`.
 * In Wolf3D rigs, for BOTH RightHand and LeftHand:
 *   - Bone local `+Y` points from wrist along the fingers
 *   - Bone local `+Z` points out of the PALM (palmar normal)
 *   - Bone local `+X` = `+Y x +Z` (thumb side on RightHand, pinky side on LeftHand)
 */
export function solveTwoBoneArmIK(
  upperArm,
  foreArm,
  hand,
  targetWorldPos,
  poleWorldPos,
  handOpts = {},
) {
  if (!upperArm || !foreArm || !hand) return;

  upperArm.parent?.updateWorldMatrix(true, false);
  upperArm.updateMatrixWorld(true);

  upperArm.getWorldPosition(_sPos);
  foreArm.getWorldPosition(_ePos);
  hand.getWorldPosition(_wPos);

  const l1 = _sPos.distanceTo(_ePos);
  const l2 = _ePos.distanceTo(_wPos);
  if (l1 < 1e-4 || l2 < 1e-4) return;

  _toTarget.subVectors(targetWorldPos, _sPos);
  const rawDist = _toTarget.length();
  const minDist = Math.abs(l1 - l2) + 0.015;
  const maxDist = (l1 + l2) * 0.985;
  const d = THREE.MathUtils.clamp(rawDist, minDist, maxDist);

  if (rawDist < 1e-5) {
    _uDir.set(0, -1, 0);
  } else {
    _uDir.copy(_toTarget).divideScalar(rawDist);
  }

  // Law of Cosines at shoulder joint
  const cosAlpha = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  // Project pole vector perpendicular to target axis uDir
  _poleVec.subVectors(poleWorldPos, _sPos);
  _bendDir.copy(_poleVec).addScaledVector(_uDir, -_poleVec.dot(_uDir));
  if (_bendDir.lengthSq() < 1e-6) {
    _bendDir.set(0, 0, -1).addScaledVector(_uDir, -_uDir.z);
  }
  _bendDir.normalize();

  // Exact upper-arm world direction (S -> E) & forearm world direction (E -> T)
  _d1.copy(_uDir).multiplyScalar(cosAlpha).addScaledVector(_bendDir, sinAlpha).normalize();
  _ePos.copy(_sPos).addScaledVector(_d1, l1);
  _wPos.copy(_sPos).addScaledVector(_uDir, d);
  _d2.subVectors(_wPos, _ePos).normalize();

  // 1. Rotate upperArm cleanly toward _d1
  swingBoneYToWorldDir(upperArm, _d1);

  // 2. Rotate foreArm cleanly toward _d2
  swingBoneYToWorldDir(foreArm, _d2);

  // 3. Smooth anatomical forearm pronation + exact palmar-down 3D hand orientation!
  if (handOpts.fingerWorldDir) {
    _handY.copy(handOpts.fingerWorldDir).normalize();

    if (handOpts.palmWorldNormal) {
      // Distribute ~55% of pronation twist along the forearm so the shirt sleeve & wrist never candy-wrapper
      foreArm.getWorldQuaternion(_qWorld);
      _faZ.copy(LOCAL_Z).applyQuaternion(_qWorld);
      _faZ.addScaledVector(_d2, -_faZ.dot(_d2));
      _faTargetZ.copy(handOpts.palmWorldNormal);
      _faTargetZ.addScaledVector(_d2, -_faTargetZ.dot(_d2));

      if (_faZ.lengthSq() > 1e-5 && _faTargetZ.lengthSq() > 1e-5) {
        _faZ.normalize();
        _faTargetZ.normalize();
        _qSwing.setFromUnitVectors(_faZ, _faTargetZ);
        // Slerp 55% of the twist onto foreArm
        _qTmp.identity().slerp(_qSwing, 0.55);
        _qWorld.premultiply(_qTmp);
        foreArm.parent.getWorldQuaternion(_qParentInv).invert();
        foreArm.quaternion.copy(_qParentInv).multiply(_qWorld);
        foreArm.updateMatrixWorld(true);
      }

      // Build exact right-handed orthonormal world basis [X, Y, Z] for the hand:
      // Y = finger direction, Z = palm normal, X = Y x Z
      _handX.crossVectors(_handY, handOpts.palmWorldNormal);
      if (_handX.lengthSq() < 1e-5) {
        _handX.set(1, 0, 0);
      } else {
        _handX.normalize();
      }
      _handZ.crossVectors(_handX, _handY).normalize();

      _mHand.makeBasis(_handX, _handY, _handZ);
      _qHandWorld.setFromRotationMatrix(_mHand);

      hand.parent.getWorldQuaternion(_qParentInv).invert();
      hand.quaternion.copy(_qParentInv).multiply(_qHandWorld);

      if (handOpts.pronation || handOpts.pitch || handOpts.ulnar) {
        _euler.set(handOpts.pitch || 0, handOpts.pronation || 0, handOpts.ulnar || 0, 'YXZ');
        _qTmp.setFromEuler(_euler);
        hand.quaternion.multiply(_qTmp);
      }
      hand.updateMatrixWorld(true);
    } else {
      swingBoneYToWorldDir(hand, _handY);
      if (handOpts.pronation || handOpts.pitch || handOpts.ulnar) {
        _euler.set(handOpts.pitch || 0, handOpts.pronation || 0, handOpts.ulnar || 0, 'YXZ');
        _qTmp.setFromEuler(_euler);
        hand.quaternion.multiply(_qTmp);
        hand.updateMatrixWorld(true);
      }
    }
  }
}

/**
 * Collects a fast dictionary of bones & morph-target meshes from a cloned Wolf3D scene,
 * and snapshots every bone's rest position & rest quaternion.
 */
export function indexWolf3DAvatar(rootScene) {
  const bones = {};
  const restQuats = {};
  const restPositions = {};
  const morphMeshes = [];
  const meshesByName = {};

  rootScene.traverse((obj) => {
    if (obj.isBone) {
      bones[obj.name] = obj;
      restQuats[obj.name] = obj.quaternion.clone();
      restPositions[obj.name] = obj.position.clone();
    }
    if (obj.isMesh || obj.isSkinnedMesh) {
      meshesByName[obj.name] = obj;
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      if (obj.morphTargetDictionary && obj.morphTargetInfluences) {
        morphMeshes.push(obj);
      }
    }
  });

  const TORSO_HEAD_BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'];

  function resetBone(name) {
    if (bones[name] && restQuats[name]) {
      bones[name].quaternion.copy(restQuats[name]);
    }
  }

  function resetTorsoAndHead() {
    for (const name of TORSO_HEAD_BONES) {
      if (bones[name] && restQuats[name]) {
        bones[name].quaternion.copy(restQuats[name]);
      }
    }
    if (bones.Hips && restPositions.Hips) {
      bones.Hips.position.copy(restPositions.Hips);
    }
  }

  function rotateBoneFromRest(name, rx = 0, ry = 0, rz = 0, order = 'XYZ') {
    const b = bones[name];
    const rq = restQuats[name];
    if (!b || !rq) return;
    _euler.set(rx, ry, rz, order);
    _qTmp.setFromEuler(_euler);
    b.quaternion.copy(rq).multiply(_qTmp);
  }

  function addBoneOffset(name, rx = 0, ry = 0, rz = 0, order = 'XYZ') {
    const b = bones[name];
    if (!b) return;
    _euler.set(rx, ry, rz, order);
    _qTmp.setFromEuler(_euler);
    b.quaternion.multiply(_qTmp);
  }

  function setMorph(name, value) {
    for (const m of morphMeshes) {
      const idx = m.morphTargetDictionary[name];
      if (idx !== undefined) {
        m.morphTargetInfluences[idx] = value;
      }
    }
  }

  /**
   * Poses the 5 fingers of LeftHand or RightHand naturally (curl in [0..1]).
   */
  function poseHandFingers(side, { curl = 0.25, indexCurl = curl * 0.9, spread = 0.04, thumbCurl = 0.2 } = {}) {
    const prefix = side === 'right' ? 'RightHand' : 'LeftHand';
    const s = side === 'right' ? 1 : -1;
    const fingers = [
      ['Index', indexCurl, spread * s],
      ['Middle', curl * 1.0, 0],
      ['Ring', curl * 1.08, -spread * 0.7 * s],
      ['Pinky', curl * 1.16, -spread * 1.4 * s],
    ];
    for (const [fName, c, sp] of fingers) {
      rotateBoneFromRest(`${prefix}${fName}1`, c * 0.65, 0, sp);
      rotateBoneFromRest(`${prefix}${fName}2`, c * 0.75, 0, 0);
      rotateBoneFromRest(`${prefix}${fName}3`, c * 0.50, 0, 0);
    }
    rotateBoneFromRest(`${prefix}Thumb1`, thumbCurl * 0.35, -thumbCurl * 0.25 * s, thumbCurl * 0.2 * s);
    rotateBoneFromRest(`${prefix}Thumb2`, thumbCurl * 0.45, 0, 0);
    rotateBoneFromRest(`${prefix}Thumb3`, thumbCurl * 0.40, 0, 0);
  }

  /**
   * Poses lower body (`Hips`, `LeftUpLeg`, `RightUpLeg`, `LeftLeg`, `RightLeg`) into a
   * natural seated armchair posture (thighs bent ~86° forward, knees bent ~85° down).
   */
  function applySeatedLegsPose({ hipHeight = 0.63, legSpread = 0.12, leanForward = 0.08 } = {}) {
    if (bones.Hips) {
      bones.Hips.position.set(0, hipHeight, -0.02);
      rotateBoneFromRest('Hips', leanForward * 0.30, 0, 0);
    }
    if (bones.Spine) rotateBoneFromRest('Spine', leanForward * 0.45, 0, 0);
    if (bones.Spine1) addBoneOffset('Spine1', leanForward * 0.35, 0, 0);

    // Note: in Wolf3D rest pose, UpLeg points DOWN toward -Y world.
    // Rotating UpLeg around local X by -1.46 rad swings thighs FORWARD (+Z), and rotating Leg around local X
    // by +1.44 rad bends knees DOWNWARD (-Y) so feet plant cleanly on the floor!
    rotateBoneFromRest('LeftUpLeg', -1.46, 0, -legSpread);
    rotateBoneFromRest('RightUpLeg', -1.46, 0, legSpread);
    rotateBoneFromRest('LeftLeg', 1.44, 0, 0);
    rotateBoneFromRest('RightLeg', 1.44, 0, 0);
    rotateBoneFromRest('LeftFoot', 0.08, 0, 0);
    rotateBoneFromRest('RightFoot', 0.08, 0, 0);
  }

  return {
    bones,
    restQuats,
    restPositions,
    meshesByName,
    morphMeshes,
    resetBone,
    resetTorsoAndHead,
    rotateBoneFromRest,
    addBoneOffset,
    setMorph,
    poseHandFingers,
    applySeatedLegsPose,
  };
}
