// Interactive 3D Smartphones placed around the felt for Act II ("Le Salon")
// visualizing Local Poker's local Wi-Fi QR pairing & per-device private card privacy.
// Selected phone gently lifts and tilts toward the viewer so its 3D OLED screen is legible,
// and exposes crisp preview data URLs for the paired UI inspector.

import * as THREE from 'three';

function drawPhoneScreenCanvas(kind, state) {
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
    const qrSize = 152;
    const qx = (w - qrSize) / 2;
    const qy = 82;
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

    ctx.fillStyle = '#e5d8c0';
    ctx.font = '600 14px "DM Sans", sans-serif';
    ctx.fillText('Scannez pour rejoindre', w / 2, 266);
    ctx.fillStyle = '#9aa89f';
    ctx.font = '500 12px "DM Sans", sans-serif';
    ctx.fillText('192.168.1.42:8765 · 3 joueurs', w / 2, 288);

    ctx.fillStyle = '#e7be7c';
    ctx.beginPath();
    ctx.roundRect(26, 324, w - 52, 48, 10);
    ctx.fill();
    ctx.fillStyle = '#1e140b';
    ctx.font = '700 15px "DM Sans", sans-serif';
    ctx.fillText('DISTRIBUER LE FLOP', w / 2, 353);

    ctx.fillStyle = '#9acdb2';
    ctx.font = '500 12px "DM Sans", sans-serif';
    ctx.fillText('Sans Internet · Zéro cloud', w / 2, 412);
  } else {
    ctx.fillStyle = '#cfc3ad';
    ctx.font = '600 14px "DM Sans", sans-serif';
    ctx.fillText(kind === 'camille' ? 'SIÈGE · CAMILLE' : 'SIÈGE · MARCO', w / 2, 92);

    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.roundRect(20, 114, w - 40, 62, 10);
    ctx.fill();
    ctx.fillStyle = '#efc88d';
    ctx.font = '700 15px "DM Sans", sans-serif';
    ctx.fillText('BOARD :  Q♠   8♠   4♦', w / 2, 150);

    ctx.fillStyle = '#89d4ae';
    ctx.font = '700 12px "DM Sans", sans-serif';
    ctx.fillText('VOS CARTES PRIVÉES', w / 2, 214);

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

  return canvas;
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

  const phoneW = 0.145;
  const phoneH = 0.268;
  const phoneT = 0.014;

  function makePhone(kind, pos, rotY) {
    const pGroup = new THREE.Group();
    pGroup.position.copy(pos);
    pGroup.rotation.y = rotY;

    const tiltGroup = new THREE.Group();
    pGroup.add(tiltGroup);

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(phoneW, phoneT, phoneH), bodyMat);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    chassis.userData = { phoneKind: kind };
    tiltGroup.add(chassis);

    const bezel = new THREE.Mesh(new THREE.BoxGeometry(phoneW + 0.004, phoneT * 0.5, phoneH + 0.004), rimMat);
    tiltGroup.add(bezel);

    const screenCanvas = drawPhoneScreenCanvas(kind, { revealPrivate: kind !== 'host' });
    const screenTex = new THREE.CanvasTexture(screenCanvas);
    screenTex.colorSpace = THREE.SRGBColorSpace;
    screenTex.anisotropy = 4;

    const screenMat = new THREE.MeshStandardMaterial({
      map: screenTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: screenTex,
      emissiveIntensity: 0.82,
      roughness: 0.16,
      metalness: 0.05,
    });
    const screenGeo = new THREE.PlaneGeometry(phoneW * 0.9, phoneH * 0.91);
    screenGeo.rotateX(-Math.PI / 2);
    const screen = new THREE.Mesh(screenGeo, screenMat);
    screen.position.y = phoneT * 0.5 + 0.001;
    screen.userData = { phoneKind: kind };
    tiltGroup.add(screen);

    const ringGeo = new THREE.RingGeometry(0.11, 0.145, 36);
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
    ring.position.y = 0.003;
    pGroup.add(ring);

    group.add(pGroup);
    return {
      kind,
      group: pGroup,
      tiltGroup,
      hitTargets: [screen, chassis],
      screenMat,
      ringMat,
      basePos: pos.clone(),
      baseRotY: rotY,
    };
  }

  // Positioned cleanly in the visible central/right table cluster so Act II .chapter-left NEVER hides them
  const hostPhone = makePhone('host', new THREE.Vector3(0.06, 0.012, 0.42), 0.1);
  const camillePhone = makePhone('camille', new THREE.Vector3(-0.36, 0.012, -0.02), 0.34);
  const marcoPhone = makePhone('marco', new THREE.Vector3(0.56, 0.012, -0.02), -0.34);
  const phones = [hostPhone, camillePhone, marcoPhone];

  function makeSignalArc(from, to) {
    const mid = from.clone().lerp(to, 0.5);
    mid.y += 0.24;
    const curve = new THREE.QuadraticBezierCurve3(
      from.clone().setY(0.03),
      mid,
      to.clone().setY(0.03),
    );
    const tubeGeo = new THREE.TubeGeometry(curve, 36, 0.005, 8, false);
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
          float pulse1 = exp(-pow((fract(vUv.x - uTime * 0.45) - 0.5) * 7.5, 2.0));
          float pulse2 = exp(-pow((fract(vUv.x - uTime * 0.45 + 0.5) - 0.5) * 7.5, 2.0));
          float baseLine = 0.24;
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
    // Show 3D smartphones & Wi-Fi arcs strictly during Act II ("Le salon", 0.38 < scrollAct < 1.62)
    const visibility = Math.max(0, 1 - Math.abs(scrollAct - 1.0) / 0.60);

    group.visible = visibility > 0.01;
    if (!group.visible) return;
    const k = 1 - Math.exp(-dt * 7.5);

    for (const p of phones) {
      const isFocused = p.kind === activeFocus && visibility > 0.2;
      const targetLift = isFocused ? 0.115 : 0;
      const targetTiltX = isFocused ? 0.46 : 0;
      const targetScale = isFocused ? 1.18 : 1.0;

      const targetY = p.basePos.y + targetLift + (1 - visibility) * -0.05;
      p.group.position.y += (targetY - p.group.position.y) * k;
      p.tiltGroup.rotation.x += (targetTiltX - p.tiltGroup.rotation.x) * k;
      const s = p.tiltGroup.scale.x + (targetScale - p.tiltGroup.scale.x) * k;
      p.tiltGroup.scale.setScalar(s);

      p.screenMat.emissiveIntensity = (isFocused ? 1.15 : 0.65) * visibility;
      p.ringMat.opacity = isFocused ? (0.52 + 0.25 * Math.sin(elapsed * 3.2)) * visibility : 0;
    }

    for (const mat of arcs) {
      mat.uniforms.uTime.value = elapsed;
      mat.uniforms.uOpacity.value = visibility * 0.92;
    }
  }

  return {
    group,
    hitMeshes: phones.flatMap((p) => p.hitTargets),
    anchorByKind: Object.fromEntries(phones.map(({ kind, basePos }) => [kind, basePos])),
    getPreviewUrl(kind) {
      const phone = phones.find((item) => item.kind === kind);
      phone.previewUrl ??= phone.screenMat.map.image.toDataURL('image/png');
      return phone.previewUrl;
    },
    setActivePhone,
    update,
  };
}
