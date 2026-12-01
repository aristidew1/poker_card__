// Interactive 3D Smartphones placed around the felt for Act II ("Le Salon")
// visualizing Local Poker's local Wi-Fi QR pairing & per-device private card privacy.

import * as THREE from 'three';

function drawPhoneScreen(kind, state) {
  const w = 256;
  const h = 480;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Deep Local Poker emerald-obsidian UI
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0f231b');
  bg.addColorStop(1, '#08120e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Header bar
  ctx.fillStyle = '#efc88d';
  ctx.font = '700 16px "DM Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('LOCAL POKER · TABLE A7F4', w / 2, 34);

  ctx.fillStyle = '#75dfac';
  ctx.font = '600 13px "DM Sans", sans-serif';
  ctx.fillText(kind === 'host' ? '● HOST WI-FI LOCAL' : '● CONNECTÉ AU HOST', w / 2, 56);

  if (kind === 'host') {
    // Draw crisp geometric QR code block
    const qrSize = 148;
    const qx = (w - qrSize) / 2;
    const qy = 84;
    ctx.fillStyle = '#faf3e3';
    ctx.beginPath();
    ctx.roundRect(qx - 10, qy - 10, qrSize + 20, qrSize + 20, 12);
    ctx.fill();

    const cells = 11;
    const cell = qrSize / cells;
    const pattern = [
      '11110101111',
      '10010011001',
      '10110101011',
      '11110111111',
      '00001010000',
      '10111001101',
      '01001110010',
      '11110101011',
      '10011010100',
      '10110111011',
      '11110010101',
    ];
    ctx.fillStyle = '#111915';
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        if (pattern[r][c] === '1') {
          ctx.fillRect(qx + c * cell, qy + r * cell, cell - 0.6, cell - 0.6);
        }
      }
    }

    ctx.fillStyle = '#d6cab4';
    ctx.font = '600 14px "DM Sans", sans-serif';
    ctx.fillText('Scannez pour rejoindre', w / 2, 266);
    ctx.fillStyle = '#9aa89f';
    ctx.font = '500 12px "DM Sans", sans-serif';
    ctx.fillText('192.168.1.42 · 3 joueurs', w / 2, 288);

    // Host dealer CTA pill
    ctx.fillStyle = '#e7be7c';
    ctx.beginPath();
    ctx.roundRect(28, 326, w - 56, 48, 10);
    ctx.fill();
    ctx.fillStyle = '#1e140b';
    ctx.font = '700 15px "DM Sans", sans-serif';
    ctx.fillText('DISTRIBUER LE FLOP', w / 2, 355);

    ctx.fillStyle = '#9acdb2';
    ctx.font = '500 12px "DM Sans", sans-serif';
    ctx.fillText('Sans Internet · Zéro cloud', w / 2, 412);
  } else {
    // Player private device screen (shows ONLY this player's 2 secret hole cards)
    ctx.fillStyle = '#cfc3ad';
    ctx.font = '600 14px "DM Sans", sans-serif';
    ctx.fillText(kind === 'camille' ? 'SIÈGE · CAMILLE' : 'SIÈGE · MARCO', w / 2, 92);

    // Mini board strip
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.roundRect(20, 114, w - 40, 62, 10);
    ctx.fill();
    ctx.fillStyle = '#efc88d';
    ctx.font = '700 15px "DM Sans", sans-serif';
    ctx.fillText('BOARD :  Q♠   8♠   4♦', w / 2, 150);

    // Private cards panel
    ctx.fillStyle = '#89d4ae';
    ctx.font = '700 12px "DM Sans", sans-serif';
    ctx.fillText('VOS CARTES PRIVÉES (CHIFFRÉES)', w / 2, 214);

    const cards = kind === 'camille' ? ['Q♥', 'Q♦'] : ['10♦', '9♣'];
    cards.forEach((label, idx) => {
      const cx = idx === 0 ? 44 : 134;
      const cy = 236;
      ctx.fillStyle = state?.revealPrivate ? '#faf2e1' : '#53191d';
      ctx.beginPath();
      ctx.roundRect(cx, cy, 78, 112, 10);
      ctx.fill();
      ctx.strokeStyle = '#e4be7d';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = state?.revealPrivate
        ? label.includes('♥') || label.includes('♦')
          ? '#961e2a'
          : '#161b19'
        : '#efc88d';
      ctx.font = '700 28px "Instrument Serif", Georgia, serif';
      ctx.fillText(state?.revealPrivate ? label : '✦', cx + 39, cy + 62);
    });

    ctx.fillStyle = '#9aa89f';
    ctx.font = '500 12px "DM Sans", sans-serif';
    ctx.fillText(
      state?.revealPrivate ? 'Seul cet écran voit cette main' : 'Appuyez pour révéler',
      w / 2,
      392,
    );
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function buildPhonesSystem() {
  const group = new THREE.Group();
  group.name = 'SpeakeasyPhones';

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0x17191a,
    metalness: 0.78,
    roughness: 0.25,
    clearcoat: 0.6,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xc8a466,
    metalness: 0.88,
    roughness: 0.26,
  });

  const phoneW = 0.115;
  const phoneH = 0.215;
  const phoneT = 0.012;

  function makePhone(kind, pos, rotY) {
    const pGroup = new THREE.Group();
    pGroup.position.copy(pos);
    pGroup.rotation.y = rotY;

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(phoneW, phoneT, phoneH), bodyMat);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    pGroup.add(chassis);

    // Subtle brass bezel trim
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(phoneW + 0.003, phoneT * 0.5, phoneH + 0.003), rimMat);
    pGroup.add(bezel);

    const screenTex = drawPhoneScreen(kind, { revealPrivate: kind !== 'host' });
    const screenMat = new THREE.MeshStandardMaterial({
      map: screenTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: screenTex,
      emissiveIntensity: 0.75,
      roughness: 0.16,
      metalness: 0.05,
    });
    const screenGeo = new THREE.PlaneGeometry(phoneW * 0.9, phoneH * 0.91);
    screenGeo.rotateX(-Math.PI / 2);
    const screen = new THREE.Mesh(screenGeo, screenMat);
    screen.position.y = phoneT * 0.5 + 0.0008;
    screen.userData = { phoneKind: kind };
    pGroup.add(screen);

    // Subtle glowing selection halo underneath
    const ringGeo = new THREE.RingGeometry(0.08, 0.105, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf0c984,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = -phoneT * 0.4;
    pGroup.add(ring);

    group.add(pGroup);
    return { kind, group: pGroup, screen, screenMat, ringMat, basePos: pos.clone() };
  }

  // Three phones resting naturally on the felt/rail edge (visible clearly when camera pulls back in Act II & IV)
  const hostPhone = makePhone('host', new THREE.Vector3(-0.46, 0.01, 0.58), 0.22);
  const camillePhone = makePhone('camille', new THREE.Vector3(-1.08, 0.01, 0.12), 0.72);
  const marcoPhone = makePhone('marco', new THREE.Vector3(1.06, 0.01, 0.12), -0.72);
  const phones = [hostPhone, camillePhone, marcoPhone];

  // Golden local Wi-Fi signal arcs linking Host phone -> Camille & Marco phones
  function makeSignalArc(from, to) {
    const mid = from.clone().lerp(to, 0.5);
    mid.y += 0.22;
    const curve = new THREE.QuadraticBezierCurve3(
      from.clone().setY(0.03),
      mid,
      to.clone().setY(0.03),
    );
    const tubeGeo = new THREE.TubeGeometry(curve, 36, 0.0045, 8, false);
    const tubeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          // Traveling golden data pulses from Host (0) -> Player (1)
          float pulse1 = exp(-pow((fract(vUv.x - uTime * 0.45) - 0.5) * 7.5, 2.0));
          float pulse2 = exp(-pow((fract(vUv.x - uTime * 0.45 + 0.5) - 0.5) * 7.5, 2.0));
          float baseLine = 0.22;
          float ends = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
          float alpha = (baseLine + (pulse1 + pulse2) * 0.9) * ends * uOpacity;
          vec3 col = mix(vec3(0.94, 0.78, 0.50), vec3(0.55, 0.92, 0.72), pulse1 * 0.55);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const mesh = new THREE.Mesh(tubeGeo, tubeMat);
    group.add(mesh);
    return tubeMat;
  }

  const arcs = [
    makeSignalArc(hostPhone.basePos, camillePhone.basePos),
    makeSignalArc(hostPhone.basePos, marcoPhone.basePos),
  ];

  let activeFocus = 'host';

  function setActivePhone(kind) {
    activeFocus = kind;
  }

  function update(elapsed, dt, scrollAct) {
    // Phones emerge subtly as camera pulls back in Act II (t ~ 0.6..1.6) and Act IV (t ~ 2.5..3.0)
    const salonVis = Math.max(0, 1 - Math.abs(scrollAct - 1.0) / 0.65);
    const friendsVis = Math.max(0, (scrollAct - 2.35) / 0.55);
    const visibility = Math.min(1, Math.max(salonVis, friendsVis * 0.85));

    group.visible = visibility > 0.01;
    const k = 1 - Math.exp(-dt * 7);

    for (const p of phones) {
      const isFocused = p.kind === activeFocus && salonVis > 0.2;
      const targetY = p.basePos.y + (isFocused ? 0.045 : 0) + (1 - visibility) * -0.05;
      p.group.position.y += (targetY - p.group.position.y) * k;
      p.screenMat.emissiveIntensity = (isFocused ? 1.08 : 0.62) * visibility;
      p.ringMat.opacity = isFocused ? (0.45 + 0.25 * Math.sin(elapsed * 3.2)) * visibility : 0;
    }

    for (const mat of arcs) {
      mat.uniforms.uTime.value = elapsed;
      mat.uniforms.uOpacity.value = visibility * 0.92;
    }
  }

  return {
    group,
    hitMeshes: phones.map((p) => p.screen),
    setActivePhone,
    update,
  };
}
