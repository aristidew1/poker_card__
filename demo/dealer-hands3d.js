// Articulated 3D/2.5D Croupière Hands Rig with dynamic felt drop-shadows.
// Left hand steadies the right side of the north felt; Right hand smoothly draws
// cards from the 3D shoe, flicks the 6 opening hole cards to every seat, sweeps
// across the board to deploy the 3 Flop cards, and deals the Turn & River.

import * as THREE from 'three';

function createSoftShadowTex() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 12, 64, 64, 58);
  g.addColorStop(0, 'rgba(2, 10, 6, 0.56)');
  g.addColorStop(0.65, 'rgba(2, 10, 6, 0.24)');
  g.addColorStop(1, 'rgba(2, 10, 6, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function buildHandMesh(loader, url, width, height, pivotOffsetX, pivotOffsetZ) {
  const holder = new THREE.Group();

  const tex = loader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  // Gently arched horizontal plane so hands feel volumetric under the overhead lamp
  const geo = new THREE.PlaneGeometry(width, height, 8, 8);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / (width * 0.5);
    const z = pos.getZ(i) / (height * 0.5);
    // Slight gentle arch across back of hand + subtle wrist elevation toward north rail
    const arch = (1 - x * x) * 0.012 + Math.max(0, -z) * 0.024;
    pos.setY(i, arch);
  }
  geo.translate(pivotOffsetX, 0, pivotOffsetZ);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.02,
    roughness: 0.52,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 4;
  holder.add(mesh);

  // Dynamic soft shadow plane on the green felt right underneath the fingertips
  const shadowGeo = new THREE.PlaneGeometry(width * 0.72, height * 0.65);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: createSoftShadowTex(),
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.set(pivotOffsetX * 0.6, 0.003, pivotOffsetZ * 0.6);

  return { holder, mesh, shadow, shadowMat };
}

function easeInOut(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export function buildDealerHands(shoeOrigin) {
  const group = new THREE.Group();
  group.name = 'DealerHandsRig';
  const loader = new THREE.TextureLoader();

  // Right Hand (viewer's left side — draws from shoe at (-0.22, -0.49) and deploys across board!)
  // Fingertips sit near bottom-right of dealer-hand-right.webp, so pivotOffset puts local (0,0,0) right at fingertips!
  const right = buildHandMesh(loader, '/demo/assets/dealer-hand-right.webp', 0.44, 0.44, -0.11, -0.12);
  group.add(right.holder, right.shadow);

  // Left Hand (viewer's right side — rests gracefully on the inner felt edge)
  const left = buildHandMesh(loader, '/demo/assets/dealer-hand-left.webp', 0.42, 0.42, 0.10, -0.12);
  group.add(left.holder, left.shadow);

  const rightRestPos = new THREE.Vector3(-0.18, 0.048, -0.58);
  const leftRestPos = new THREE.Vector3(0.24, 0.044, -0.66);
  const shoeTopPos = new THREE.Vector3(shoeOrigin.x + 0.02, 0.068, shoeOrigin.z + 0.02);

  right.holder.position.copy(rightRestPos);
  left.holder.position.copy(leftRestPos);

  // Segment-based kinematic motion queue for silky smooth hand choreography
  const queue = [];
  let activeSeg = null;
  let onQueueDone = null;
  const segStartPos = new THREE.Vector3();
  let segStartRotY = 0;

  function enqueueMove(toPos, { duration = 0.22, lift = 0.03, rotY = 0, onReach } = {}) {
    queue.push({ toPos: toPos.clone(), duration, lift, rotY, onReach });
  }

  function clearQueue() {
    queue.length = 0;
    activeSeg = null;
    onQueueDone = null;
  }

  // Full Opening Choreography:
  // 1) 6 quick croupier flicks (Camille, Player, Marco x2)
  // 2) Reach back to shoe, glide to board left, sweep left->right deploying all 3 Flop cards!
  // 3) Return gracefully to rest beside the shoe!
  function playOpeningChoreography({ holeSequence, flopTargets, onReleaseHole, onDeployFlopCard, onDone }) {
    clearQueue();
    onQueueDone = onDone;

    for (const step of holeSequence) {
      // Touch top of shoe
      enqueueMove(shoeTopPos, { duration: 0.085, lift: 0.015, rotY: 0.04 });
      // Flick slightly toward the target seat & release card at fingertips!
      const dir = step.target.clone().sub(shoeTopPos).normalize();
      const flickPos = shoeTopPos.clone().addScaledVector(dir, 0.16);
      flickPos.y = 0.062;
      const yaw = Math.atan2(dir.x, dir.z) * 0.24;
      enqueueMove(flickPos, {
        duration: 0.115,
        lift: 0.018,
        rotY: yaw,
        onReach: () => onReleaseHole?.(step, flickPos.clone()),
      });
    }

    // Gather 3 Flop cards from shoe
    enqueueMove(shoeTopPos, { duration: 0.15, lift: 0.025, rotY: 0.0 });

    // Sweep smoothly across center board deploying Flop 1 -> Flop 2 -> Flop 3 under fingertips!
    flopTargets.forEach((slotPos, idx) => {
      const hoverPos = new THREE.Vector3(slotPos.x, 0.072, slotPos.z - 0.04);
      enqueueMove(hoverPos, {
        duration: idx === 0 ? 0.26 : 0.19,
        lift: idx === 0 ? 0.045 : 0.014,
        rotY: (idx - 1) * -0.14,
        onReach: () => onDeployFlopCard?.(idx, hoverPos.clone()),
      });
    });

    // Return gracefully to rest pose on the north felt
    enqueueMove(rightRestPos, { duration: 0.34, lift: 0.05, rotY: 0.0 });
  }

  // Single street deal (Turn or River)
  function playSingleBoardDeal(slotPos, onRelease, onDone) {
    clearQueue();
    onQueueDone = onDone;

    enqueueMove(shoeTopPos, { duration: 0.14, lift: 0.025, rotY: 0.04 });
    const deployPos = new THREE.Vector3(slotPos.x - 0.04, 0.078, slotPos.z - 0.05);
    enqueueMove(deployPos, {
      duration: 0.26,
      lift: 0.045,
      rotY: -0.16,
      onReach: () => onRelease?.(deployPos.clone()),
    });
    enqueueMove(rightRestPos, { duration: 0.32, lift: 0.045, rotY: 0.0 });
  }

  function update(dt, elapsed) {
    // 1. Advance kinematic queue for Right Dealing Hand
    if (!activeSeg && queue.length > 0) {
      activeSeg = queue.shift();
      activeSeg.elapsed = 0;
      segStartPos.copy(right.holder.position);
      segStartRotY = right.holder.rotation.y;
    }

    if (activeSeg) {
      activeSeg.elapsed += dt;
      const t = Math.min(1, activeSeg.elapsed / activeSeg.duration);
      const e = easeInOut(t);
      right.holder.position.lerpVectors(segStartPos, activeSeg.toPos, e);
      right.holder.position.y += Math.sin(Math.PI * t) * activeSeg.lift;
      right.holder.rotation.y = segStartRotY + (activeSeg.rotY - segStartRotY) * e;
      // Subtle wrist pitch up when lifted
      right.holder.rotation.x = Math.sin(Math.PI * t) * activeSeg.lift * 1.8;

      if (t >= 1) {
        right.holder.position.copy(activeSeg.toPos);
        right.holder.rotation.y = activeSeg.rotY;
        right.holder.rotation.x = 0;
        const cb = activeSeg.onReach;
        activeSeg = null;
        cb?.();
        if (!activeSeg && queue.length === 0 && onQueueDone) {
          const done = onQueueDone;
          onQueueDone = null;
          done();
        }
      }
    } else {
      // Gentle living breathing idle while resting beside the shoe
      right.holder.position.x = rightRestPos.x + Math.sin(elapsed * 1.1) * 0.004;
      right.holder.position.y = rightRestPos.y + Math.sin(elapsed * 1.32) * 0.003;
      right.holder.position.z = rightRestPos.z;
    }

    // 2. Gentle living idle on Left Resting Hand
    left.holder.position.x = leftRestPos.x + Math.cos(elapsed * 0.95) * 0.004;
    left.holder.position.y = leftRestPos.y + Math.sin(elapsed * 1.32 + 0.6) * 0.003;
    left.holder.position.z = leftRestPos.z;

    // 3. Keep felt drop-shadows projected accurately below each hand (softening as hand lifts!)
    right.shadow.position.set(right.holder.position.x - 0.06, 0.003, right.holder.position.z - 0.06);
    const rHeight = Math.max(0, right.holder.position.y - 0.035);
    right.shadow.scale.setScalar(1 + rHeight * 2.2);
    right.shadowMat.opacity = Math.max(0.18, 0.56 - rHeight * 2.4);

    left.shadow.position.set(left.holder.position.x + 0.06, 0.003, left.holder.position.z - 0.06);
  }

  return {
    group,
    playOpeningChoreography,
    playSingleBoardDeal,
    update,
  };
}
