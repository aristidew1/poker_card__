// Authentic 3D stacked clay casino chips with striped edges, beveled inlays,
// dynamic bet throws toward the pot, and pot award sweep to the winner.

import * as THREE from 'three';

const CHIP_RADIUS = 0.036;
const CHIP_HEIGHT = 0.0068;

const CHIP_STYLES = {
  gold: { base: '#b98842', light: '#e5bc73', edge: '#f5e7c4', stripe: '#382210', label: '100' },
  crimson: { base: '#872028', light: '#b83741', edge: '#f3e5c4', stripe: '#f3e5c4', label: '25' },
  obsidian: { base: '#1e2120', light: '#353a38', edge: '#dfc07c', stripe: '#dfc07c', label: '50' },
  emerald: { base: '#1c5a42', light: '#2f7f5f', edge: '#f2e3c2', stripe: '#f2e3c2', label: '10' },
};

function createChipMaterials(styleKey) {
  const s = CHIP_STYLES[styleKey];

  // Top face canvas texture
  const topCanvas = document.createElement('canvas');
  topCanvas.width = 256;
  topCanvas.height = 256;
  const ctx = topCanvas.getContext('2d');

  ctx.fillStyle = s.base;
  ctx.fillRect(0, 0, 256, 256);

  // 6 classic clay edge-spot inserts around the rim
  ctx.save();
  ctx.translate(128, 128);
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.fillStyle = s.stripe;
    ctx.fillRect(-16, -128, 32, 34);
  }

  // Inner embossed gold dashed ring
  ctx.strokeStyle = s.edge;
  ctx.lineWidth = 4;
  ctx.setLineDash([12, 8]);
  ctx.beginPath();
  ctx.arc(0, 0, 84, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Center recessed clay medallion
  ctx.fillStyle = '#efe3c9';
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = s.base;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 54, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#201812';
  ctx.font = '700 34px "DM Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(s.label, 0, 2);
  ctx.restore();

  const topTex = new THREE.CanvasTexture(topCanvas);
  topTex.colorSpace = THREE.SRGBColorSpace;
  topTex.anisotropy = 4;

  // Striped cylindrical side edge texture
  const sideCanvas = document.createElement('canvas');
  sideCanvas.width = 256;
  sideCanvas.height = 32;
  const sctx = sideCanvas.getContext('2d');
  sctx.fillStyle = s.base;
  sctx.fillRect(0, 0, 256, 32);
  sctx.fillStyle = s.stripe;
  for (let i = 0; i < 6; i++) {
    sctx.fillRect((i / 6) * 256, 0, 18, 32);
  }
  const sideTex = new THREE.CanvasTexture(sideCanvas);
  sideTex.colorSpace = THREE.SRGBColorSpace;

  const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.56, metalness: 0.08 });
  const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.44, metalness: 0.08 });
  return [sideMat, topMat, topMat];
}

export function buildChipsSystem() {
  const group = new THREE.Group();
  group.name = 'SpeakeasyChips';

  const chipGeo = new THREE.CylinderGeometry(CHIP_RADIUS, CHIP_RADIUS, CHIP_HEIGHT, 28);
  const materials = {
    gold: createChipMaterials('gold'),
    crimson: createChipMaterials('crimson'),
    obsidian: createChipMaterials('obsidian'),
    emerald: createChipMaterials('emerald'),
  };

  function makeStack(colorKey, count, x, z, jitter = 0.0022) {
    const stack = new THREE.Group();
    stack.position.set(x, 0, z);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(chipGeo, materials[colorKey]);
      m.position.set(
        (Math.random() - 0.5) * jitter,
        CHIP_HEIGHT * 0.5 + i * (CHIP_HEIGHT + 0.0005),
        (Math.random() - 0.5) * jitter,
      );
      m.rotation.y = Math.random() * Math.PI * 2;
      m.castShadow = true;
      m.receiveShadow = true;
      stack.add(m);
    }
    group.add(stack);
    return stack;
  }

  // Player stacks (south-right of player hole cards)
  makeStack('gold', 7, 0.34, 0.56);
  makeStack('crimson', 6, 0.43, 0.52);
  makeStack('obsidian', 5, 0.39, 0.62);

  // Camille stacks (left seat)
  makeStack('crimson', 8, -0.82, -0.34);
  makeStack('gold', 5, -0.73, -0.37);

  // Marco stacks (right seat)
  makeStack('obsidian', 6, 0.82, -0.34);
  makeStack('emerald', 5, 0.73, -0.38);

  // Dynamic Center Pot Group (just behind/north of the community board)
  const potGroup = new THREE.Group();
  const potRestPos = new THREE.Vector3(0.0, 0, -0.27);
  potGroup.position.copy(potRestPos);
  group.add(potGroup);

  const potStacks = [
    { color: 'crimson', x: -0.055, z: 0.01 },
    { color: 'gold', x: 0.02, z: -0.015 },
    { color: 'obsidian', x: 0.08, z: 0.015 },
  ];

  function rebuildPot(potAmount) {
    while (potGroup.children.length) potGroup.remove(potGroup.children[0]);
    const totalChips = Math.max(3, Math.min(20, Math.round(potAmount / 12)));
    for (let i = 0; i < totalChips; i++) {
      const col = potStacks[i % potStacks.length];
      const tier = Math.floor(i / potStacks.length);
      const chip = new THREE.Mesh(chipGeo, materials[col.color]);
      chip.position.set(
        col.x + (Math.random() - 0.5) * 0.004,
        CHIP_HEIGHT * 0.5 + tier * (CHIP_HEIGHT + 0.0005),
        col.z + (Math.random() - 0.5) * 0.004,
      );
      chip.rotation.y = Math.random() * Math.PI * 2;
      chip.castShadow = true;
      chip.receiveShadow = true;
      potGroup.add(chip);
    }
  }

  // Flying bet chips & pot award slide state
  const flyingChips = [];
  let potTargetPos = potRestPos.clone();

  function throwBetChips(fromSide = 'player', count = 3, onImpact) {
    const start =
      fromSide === 'player'
        ? new THREE.Vector3(0.36, 0.03, 0.52)
        : new THREE.Vector3(-0.78, 0.03, -0.32);
    const style = fromSide === 'player' ? 'gold' : 'crimson';

    for (let i = 0; i < count; i++) {
      const chip = new THREE.Mesh(chipGeo, materials[style]);
      chip.castShadow = true;
      chip.position.copy(start);
      group.add(chip);

      const end = potRestPos.clone().add(
        new THREE.Vector3((Math.random() - 0.5) * 0.14, 0.02 + i * 0.007, (Math.random() - 0.5) * 0.07),
      );
      flyingChips.push({
        mesh: chip,
        from: start.clone(),
        to: end,
        delay: i * 0.06,
        duration: 0.36,
        elapsed: 0,
        spin: (Math.random() - 0.5) * 8,
        onImpact: i === 0 ? onImpact : null,
      });
    }
  }

  function awardPotTo(winner) {
    if (winner === 'player') {
      potTargetPos.set(0.28, 0, 0.44);
    } else if (winner === 'opponent') {
      potTargetPos.set(-0.72, 0, -0.26);
    } else {
      potTargetPos.copy(potRestPos);
    }
  }

  function resetPot(amount) {
    potTargetPos.copy(potRestPos);
    potGroup.position.copy(potRestPos);
    rebuildPot(amount);
  }

  function update(dt) {
    // Smooth pot sweep to winner
    potGroup.position.lerp(potTargetPos, 1 - Math.exp(-dt * 4.8));

    // Update flying bet chips
    for (let i = flyingChips.length - 1; i >= 0; i--) {
      const f = flyingChips[i];
      f.elapsed += dt;
      if (f.elapsed < f.delay) continue;
      const t = Math.min(1, (f.elapsed - f.delay) / f.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      f.mesh.position.lerpVectors(f.from, f.to, ease);
      f.mesh.position.y += Math.sin(Math.PI * t) * 0.11;
      f.mesh.rotation.y += f.spin * dt;
      if (t >= 1) {
        f.onImpact?.();
        group.remove(f.mesh);
        flyingChips.splice(i, 1);
      }
    }
  }

  rebuildPot(72);

  return {
    group,
    potAnchor: new THREE.Vector3(0, 0.08, -0.27),
    rebuildPot,
    throwBetChips,
    awardPotTo,
    resetPot,
    update,
  };
}
