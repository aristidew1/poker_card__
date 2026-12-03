// Authentic 3D stacked clay casino chips with striped edges, beveled inlays,
// grounded chip transfers toward the pot, and pot award sweep to the winner.

import * as THREE from 'three';

const CHIP_RADIUS = 0.036;
const CHIP_HEIGHT = 0.0068;

const CHIP_STYLES = {
  gold: { base: '#b98842', light: '#e5bc73', edge: '#f5e7c4', stripe: '#382210', label: '100' },
  crimson: { base: '#872028', light: '#b83741', edge: '#f3e5c4', stripe: '#f3e5c4', label: '25' },
  obsidian: { base: '#1e2120', light: '#353a38', edge: '#dfc07c', stripe: '#dfc07c', label: '50' },
  emerald: { base: '#1c5a42', light: '#2f7f5f', edge: '#f2e3c2', stripe: '#f2e3c2', label: '10' },
  blue: { base: '#244668', edge: '#e5e0c8', stripe: '#e5e0c8', label: '5' },
  ivory: { base: '#b7ac95', edge: '#4d3025', stripe: '#633f32', label: '1' },
};

const denominations = Object.entries(CHIP_STYLES)
  .map(([style, { label }]) => ({ style, value: Number(label) }))
  .sort((a, b) => b.value - a.value);

export function chipBreakdown(amount) {
  return denominations.flatMap((chip) => {
    const count = Math.floor(amount / chip.value);
    amount %= chip.value;
    return Array(count).fill(chip);
  });
}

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
  ctx.font = '700 44px "DM Sans", sans-serif';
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
  const materials = Object.fromEntries(denominations.map(({ style }) => [style, createChipMaterials(style)]));
  const anchors = {
    player: new THREE.Vector3(0.23, 0, 0.34),
    opponent: new THREE.Vector3(-0.74, 0, -0.37),
    marco: new THREE.Vector3(0.75, 0, -0.37),
    pot: new THREE.Vector3(0.46, 0, -0.48),
  };
  const piles = Object.fromEntries(Object.entries(anchors).map(([name, anchor]) => {
    const pile = new THREE.Group();
    pile.name = name;
    pile.position.copy(anchor);
    group.add(pile);
    return [name, pile];
  }));
  const transfers = [];
  const stacks = {};
  const transferDuration = 0.58;
  const reachDuration = 0.31;
  const returnDuration = 0.23;
  let totals = { player: 0, opponent: 0, marco: 0, pot: 0 };

  function createChip({ style, value }) {
    const mesh = new THREE.Mesh(chipGeo, materials[style]);
    mesh.userData.value = value;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  function chipSlot(name, spec, index) {
    const column = denominations.indexOf(spec);
    const inward = name === 'opponent' ? 1 : -1;
    return new THREE.Vector3(
      (column % 3 - 1) * 0.077 * inward + Math.sin(index * 3.1) * 0.0009,
      CHIP_HEIGHT * (index % 16 + 0.5),
      Math.floor(column / 3) * 0.078 + Math.floor(index / 16) * 0.13,
    );
  }

  function renderPile(name) {
    const pile = piles[name];
    pile.clear();
    const counts = new Map();
    for (const spec of stacks[name]) {
      const index = counts.get(spec) ?? 0;
      const chip = createChip(spec);
      chip.position.copy(chipSlot(name, spec, index));
      chip.rotation.y = index * 0.61 + denominations.indexOf(spec);
      counts.set(spec, index + 1);
      pile.add(chip);
    }
  }

  function resetHand(values) {
    for (const transfer of transfers) {
      for (const { mesh } of transfer.chips) group.remove(mesh);
      transfer.resolve();
    }
    transfers.length = 0;
    totals = { ...values };
    for (const name of Object.keys(piles)) {
      stacks[name] = chipBreakdown(totals[name]);
      renderPile(name);
    }
  }

  function selectChips(from, amount) {
    const source = stacks[from];
    let remaining = amount;
    const selection = [];
    for (const spec of denominations) {
      const available = source.filter((chip) => chip === spec).length;
      const count = Math.min(available, Math.floor(remaining / spec.value));
      for (let i = 0; i < count; i++) selection.push(spec);
      remaining -= count * spec.value;
    }
    if (!remaining) return selection;

    // Make exact change in the source pile before the hand reaches it.
    const chips = chipBreakdown(amount);
    stacks[from] = [...chipBreakdown(totals[from] - amount), ...chips];
    renderPile(from);
    return chips;
  }

  function transfer(from, to, amount, animate, onChange, audio) {
    if (!amount) return Promise.resolve();
    const selection = selectChips(from, amount);
    const source = stacks[from].slice();
    const destination = stacks[to].slice();
    for (const pending of transfers) {
      if (pending.to === to) {
        destination.push(...pending.chips.filter((chip) => !chip.arrived).map(({ spec }) => spec));
      }
    }

    const chips = selection.map((spec, i) => {
      const srcIndex = source.filter((chip) => chip === spec).length - 1;
      source.splice(source.lastIndexOf(spec), 1);
      const dstIndex = destination.filter((chip) => chip === spec).length;
      destination.push(spec);
      return {
        spec,
        mesh: createChip(spec),
        start: chipSlot(from, spec, srcIndex).add(anchors[from]),
        end: chipSlot(to, spec, dstIndex).add(anchors[to]),
        spin: dstIndex * 0.61 + denominations.indexOf(spec),
        delay: Math.min(i * 0.028, 0.17),
        arrived: false,
      };
    });

    function depart() {
      totals[from] -= amount;
      stacks[from] = source;
      renderPile(from);
      onChange?.({ ...totals });
    }

    const pan = THREE.MathUtils.clamp(anchors[to].x * 0.8, -0.65, 0.65);
    const weight = Math.min(1, 0.40 + selection.length * 0.07);
    if (!animate) {
      depart();
      stacks[to].push(...selection);
      totals[to] += amount;
      renderPile(to);
      onChange?.({ ...totals });
      audio?.playChipsCascade(Math.min(5, selection.length), pan);
      return Promise.resolve();
    }

    const first = chips[0];
    const trailingEdge = first.start.clone().sub(first.end).setY(0).setLength(CHIP_RADIUS * 0.83);
    return new Promise((resolve) => {
      transfers.push({
        from, to, chips, depart, resolve, onChange, audio, pan, weight,
        elapsed: 0,
        started: false,
        hand: {
          reach: 0,
          contact: first.start.clone().add(trailingEdge),
          start: first.start.clone().add(trailingEdge),
          end: first.end,
        },
      });
    });
  }

  function update(dt) {
    for (const transfer of transfers) {
      const { chips, hand, from, to, audio, pan, weight } = transfer;
      transfer.elapsed += dt;
      const time = transfer.elapsed - reachDuration;
      hand.reach = THREE.MathUtils.smoothstep(transfer.elapsed, 0, reachDuration) *
        (1 - THREE.MathUtils.smoothstep(time, 0.19, 0.19 + returnDuration));
      hand.contact.copy(hand.start).lerp(hand.end, THREE.MathUtils.smoothstep(time, 0, 0.46) * 0.21);
      if (time < 0) continue;
      if (!transfer.started) {
        transfer.started = true;
        transfer.depart();
        for (const { mesh, start } of chips) {
          mesh.position.copy(start);
          group.add(mesh);
        }
        audio?.playChipTap(anchors[from].x * 0.7, 0, weight * 0.55);
      }

      let changed = false;
      for (const [index, chip] of chips.entries()) {
        if (chip.arrived) continue;
        const t = THREE.MathUtils.clamp((time - chip.delay) / transferDuration, 0, 1);
        const travel = 1 - (1 - t) ** 2.2;
        chip.mesh.position.lerpVectors(chip.start, chip.end, travel);
        const lowSkid = CHIP_HEIGHT / 2 + 0.0003;
        chip.mesh.position.y = THREE.MathUtils.lerp(chip.start.y, lowSkid, Math.min(1, t * 9));
        chip.mesh.position.y = THREE.MathUtils.lerp(
          chip.mesh.position.y, chip.end.y, THREE.MathUtils.smoothstep(t, 0.83, 1),
        );
        chip.mesh.rotation.set(0, chip.spin - 0.55 * (1 - t), Math.sin(t * Math.PI) * 0.025);
        if (t < 1) continue;

        chip.arrived = true;
        group.remove(chip.mesh);
        stacks[to].push(chip.spec);
        totals[to] += chip.spec.value;
        changed = true;
        if (index < 5) audio?.playChipTap(pan, 0, weight * (1 - index * 0.11));
      }
      if (changed) {
        renderPile(to);
        transfer.onChange?.({ ...totals });
      }
    }

    for (let i = transfers.length - 1; i >= 0; i--) {
      const transfer = transfers[i];
      if (!transfer.chips.every((chip) => chip.arrived)) continue;
      transfers.splice(i, 1);
      transfer.resolve();
    }
  }

  return {
    group,
    opponentAnchor: anchors.opponent.clone().setY(0.19),
    potAnchor: anchors.pot.clone().setY(0.13),
    resetHand,
    motionFor(side) {
      return transfers.find(({ from }) => from === side)?.hand;
    },
    bet: (side, amount, animate, onChange, audio) => transfer(side, 'pot', amount, animate, onChange, audio),
    refund: (side, amount, animate, onChange, audio) => transfer('pot', side, amount, animate, onChange, audio),
    async award(winner, animate, onChange, audio, oddChipTo = 'opponent') {
      const amount = totals.pot;
      if (!amount || !winner) return;
      if (winner === 'tie') {
        const share = oddChipTo === 'player' ? Math.ceil(amount / 2) : Math.floor(amount / 2);
        await transfer('pot', 'player', share, animate, onChange, audio);
        await transfer('pot', 'opponent', amount - share, animate, onChange, audio);
      } else {
        await transfer('pot', winner, amount, animate, onChange, audio);
      }
    },
    update,
  };
}
