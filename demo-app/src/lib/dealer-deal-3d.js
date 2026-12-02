import * as THREE from 'three';
import { solveTwoBoneArmIK } from './ik-solver.js';

// Positions on opposite sides of the rear edge of a face-down card.
const INDEX_PAD = new THREE.Vector3(0, -0.006, -0.098);
const THUMB_PAD = new THREE.Vector3(0, 0.007, -0.117);
const thumbJoints = ['RightHandThumb3', 'RightHandThumb2', 'RightHandThumb1'];

export function createDealerDeal(deck) {
  const pose = { center: new THREE.Vector3(), arm: 0, yaw: 0, pitch: 0.22, grip: 0, lean: 0.06, tilt: 0, reveal: 0 };
  const start = { ...pose, center: pose.center.clone() };
  const edge = new THREE.Vector3();
  const tip = new THREE.Vector3();
  const handRotation = new THREE.Quaternion();
  const handEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const cardEuler = new THREE.Euler(0, 0, Math.PI, 'YXZ');
  const cardRotation = new THREE.Quaternion();
  const thumbTarget = new THREE.Vector3();
  const jointPosition = new THREE.Vector3();
  const currentDirection = new THREE.Vector3();
  const desiredDirection = new THREE.Vector3();
  const localTurn = new THREE.Quaternion();
  const neutralThumb = thumbJoints.map(() => new THREE.Quaternion());
  const fingerDirection = new THREE.Vector3();
  const palmNormal = new THREE.Vector3();
  let deals = [];
  let phases = [];
  let activePhase = null;
  let elapsed = 0;
  let carryTime = 0;
  let heldCard = null;

  function prepareCard({ card, destination, place, reveal, onRelease }) {
    const top = deck.topCardPosition.clone();
    const above = top.clone().add(new THREE.Vector3(0, 0.052, 0));
    const lifted = top.clone().add(new THREE.Vector3(0, 0.064, 0.018));
    const direction = Math.atan2(destination.x - top.x, destination.z - top.z);
    const release = place
      ? new THREE.Vector3(THREE.MathUtils.clamp(destination.x * 0.75 - 0.04, -0.30, 0.13), 0.008, -0.482)
      : new THREE.Vector3(top.x + Math.sin(direction) * 0.16 + 0.035, 0.060, -0.52);
    const releaseYaw = direction * (place ? 0.38 : 0.62);
    const approach = release.clone().add(new THREE.Vector3(0, 0.055, -0.012));

    phases = [
      { duration: 0.17, center: above, arm: 1, yaw: deck.yaw, pitch: 0.26, grip: 0, lean: 0.16 },
      { duration: 0.15, center: top, arm: 1, yaw: deck.yaw, pitch: 0.29, grip: 1, lean: 0.18, pickUp() {
        deck.draw();
        heldCard = card;
        card.aoMat.opacity = 0;
        card.group.visible = true;
      } },
      { duration: 0.13, center: lifted, arm: 1, yaw: deck.yaw, pitch: 0.18, grip: 1, lean: 0.20, tilt: -0.18 },
      ...(place ? [
        { duration: 0.20, center: approach, arm: 1, yaw: releaseYaw, pitch: 0.34, grip: 1, lean: 0.40, tilt: -0.13 },
      ] : []),
      ...(reveal ? [{
        duration: 0.38, center: approach.clone().setY(0.135), arm: 1, yaw: releaseYaw,
        pitch: 0.29, grip: 1, lean: 0.49, tilt: 0.04, reveal: 1,
      }] : []),
      { duration: reveal ? 0.25 : place ? 0.13 : 0.14, center: release, arm: 1, yaw: releaseYaw, pitch: place ? 0.48 : 0.30, grip: 1,
        lean: place ? 0.57 : 0.35, reveal: reveal ? 1 : 0, release() {
          heldCard = null;
          onRelease();
        } },
    ];
  }

  function advance(dt) {
    if (!activePhase && !phases.length && deals.length) prepareCard(deals.shift());
    if (!activePhase && !phases.length && pose.arm > 0) {
      const raised = pose.center.clone().add(new THREE.Vector3(0, 0.040, -0.035));
      phases.push({ duration: 0.26, center: raised, arm: 0, yaw: 0, pitch: 0.22, grip: 0, lean: 0.06 });
    }
    if (!activePhase && phases.length) {
      activePhase = phases.shift();
      Object.assign(start, { arm: pose.arm, yaw: pose.yaw, pitch: pose.pitch, grip: pose.grip, lean: pose.lean, tilt: pose.tilt, reveal: pose.reveal });
      start.center.copy(pose.arm === 0 ? activePhase.center : pose.center);
      elapsed = carryTime;
    }
    if (!activePhase) return;

    elapsed += dt;
    const t = THREE.MathUtils.smoothstep(elapsed / activePhase.duration, 0, 1);
    pose.center.lerpVectors(start.center, activePhase.center, t);
    pose.arm = THREE.MathUtils.lerp(start.arm, activePhase.arm, t);
    pose.yaw = THREE.MathUtils.lerp(start.yaw, activePhase.yaw, t);
    pose.pitch = THREE.MathUtils.lerp(start.pitch, activePhase.pitch, t);
    pose.grip = THREE.MathUtils.lerp(start.grip, activePhase.grip, t);
    pose.lean = THREE.MathUtils.lerp(start.lean, activePhase.lean, t);
    pose.tilt = THREE.MathUtils.lerp(start.tilt, activePhase.tilt ?? 0, t);
    pose.reveal = THREE.MathUtils.lerp(start.reveal, activePhase.reveal ?? 0, t);
  }

  function getPad(base, tipBone, target) {
    return tipBone.getWorldPosition(target).lerp(base.getWorldPosition(jointPosition), 0.13);
  }

  function updateWrist({ RightArm, RightForeArm, RightHand, RightHandIndex3, RightHandIndex4 }, wrist, pole) {
    // Offset the IK target so the posed fingertip, not the wrist, reaches the back edge of the card.
    handEuler.set(Math.PI / 2 + pose.pitch, pose.yaw, Math.PI * pose.reveal);
    handRotation.setFromEuler(handEuler);
    cardRotation.setFromEuler(cardEuler.set(pose.tilt, pose.yaw, Math.PI * (1 - pose.reveal)));
    palmNormal.set(Math.sin(Math.PI * pose.reveal), -Math.cos(Math.PI * pose.reveal), 0);
    fingerDirection.set(0, 1, 0).applyQuaternion(handRotation);
    if (pose.arm > 0) {
      RightHand.worldToLocal(getPad(RightHandIndex3, RightHandIndex4, tip));
      tip.multiplyScalar(RightHand.getWorldScale(edge).x).applyQuaternion(handRotation);
      edge.copy(INDEX_PAD).applyQuaternion(cardRotation).add(pose.center);
      wrist.lerp(edge.sub(tip), pose.arm);
    }
    solveTwoBoneArmIK(RightArm, RightForeArm, RightHand, wrist, pole, {
      fingerWorldDir: fingerDirection,
      palmWorldNormal: palmNormal,
    });
  }

  function closeThumb(bones, target) {
    thumbJoints.forEach((name, i) => neutralThumb[i].copy(bones[name].quaternion));
    target.lerp(getPad(bones.RightHandThumb3, bones.RightHandThumb4, tip), 1 - pose.grip);
    for (let pass = 0; pass < 16; pass++) {
      if (getPad(bones.RightHandThumb3, bones.RightHandThumb4, tip).distanceToSquared(target) < 0.000004) break;
      thumbJoints.forEach((name, i) => {
        const joint = bones[name];
        const actualPad = getPad(bones.RightHandThumb3, bones.RightHandThumb4, tip);
        currentDirection.copy(joint.parent.worldToLocal(actualPad)).sub(joint.position).normalize();
        desiredDirection.copy(joint.parent.worldToLocal(edge.copy(target))).sub(joint.position).normalize();
        localTurn.setFromUnitVectors(currentDirection, desiredDirection);
        joint.quaternion.premultiply(localTurn);
        const limited = neutralThumb[i].angleTo(joint.quaternion);
        const maxTurn = (i === 2 ? 0.95 : 0.72) * pose.grip;
        if (limited > maxTurn) joint.quaternion.slerp(neutralThumb[i], 1 - maxTurn / limited);
      });
    }
  }

  function finishFrame(bones) {
    const finished = activePhase && elapsed >= activePhase.duration;
    if (finished) activePhase.pickUp?.();
    if (pose.grip > 0) {
      getPad(bones.RightHandIndex3, bones.RightHandIndex4, thumbTarget);
      thumbTarget.sub(edge.copy(INDEX_PAD).applyQuaternion(cardRotation));
      if (heldCard) {
        heldCard.group.position.copy(thumbTarget);
        heldCard.group.rotation.copy(cardEuler);
      }
      thumbTarget.add(edge.copy(THUMB_PAD).applyQuaternion(cardRotation));
      closeThumb(bones, thumbTarget);
    }
    if (!finished) return;

    // Run release after sampling the final skeletal pose. The slide begins at this transform.
    activePhase.release?.();
    carryTime = elapsed - activePhase.duration;
    activePhase = null;
  }

  return {
    pose,
    advance,
    updateWrist,
    finishFrame,
    play(sequence) {
      deals = sequence.slice();
      carryTime = 0;
    },
  };
}
