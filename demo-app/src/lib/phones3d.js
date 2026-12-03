import * as THREE from 'three';

export const PHONE_WIDTH = 0.138;

const FLOP = ['Q♠', '8♠', '4♦'];
const HANDS = {
  camille: ['Q♥', 'Q♦'],
  marco: ['10♠', '9♠'],
};

function drawPhoneScreen(kind) {
  const canvas = document.createElement('canvas');
  canvas.width = 288;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const center = width / 2;

  function panel(x, y, w, h, color, radius = 10) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
  }

  function text(label, x, y, size, color, weight = 700) {
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px "DM Sans", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y);
  }

  function card(label, x, y, w, h) {
    panel(x, y, w, h, '#faf2e1', 8);
    text(label, x + w / 2, y + h * 0.63, w * 0.41,
      /[♥♦]/.test(label) ? '#a31e30' : '#17201b');
  }

  const background = ctx.createLinearGradient(0, 0, 0, height);
  background.addColorStop(0, '#142920');
  background.addColorStop(1, '#080f0c');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  text('LOCAL POKER', center, 39, 20, '#f4efe6');
  text('TABLE A7F4  ·  FLOP', center, 64, 15, '#a4d5b9');
  panel(16, 86, width - 32, 169, '#17392a');
  text('POT · 110', center, 122, 28, '#f8ead2');
  FLOP.forEach((label, index) => card(label, 41 + 71 * index, 145, 64, 86));

  text(`MAIN DE ${kind.toUpperCase()}`, center, 286, 15, '#b7d6c5');
  HANDS[kind].forEach((label, index) => card(label, 62 + 86 * index, 302, 78, 99));
  if (kind === 'camille') {
    text('À VOUS DE JOUER', center, 430, 14, '#a4d5b9');
    panel(18, 445, 122, 42, '#245c47');
    panel(148, 445, 122, 42, '#592936');
    text('SUIVRE · 20', 79, 472, 15, '#f4efe6');
    text('RELANCER', 209, 472, 15, '#f8ead2');
  } else {
    panel(18, 443, 252, 45, '#20362c');
    text('AU TOUR DE CAMILLE', center, 471, 16, '#eeafb8');
  }

  return canvas;
}

export function buildPhonesSystem() {
  const group = new THREE.Group();
  group.name = 'SpeakeasyPhones';
  const width = PHONE_WIDTH;
  const height = 0.252;
  const thickness = 0.014;
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x151819, metalness: 0.62, roughness: 0.28 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x75664e, metalness: 0.72, roughness: 0.26 });
  const bodyGeometry = new THREE.BoxGeometry(width, height, thickness);
  const frameGeometry = new THREE.BoxGeometry(width + 0.005, height + 0.005, thickness * 0.62);
  const screenGeometry = new THREE.PlaneGeometry(width * 0.91, height * 0.93);

  function makePhone(kind) {
    const handset = new THREE.Group();
    handset.name = `${kind}Phone`;
    handset.visible = false;

    const body = new THREE.Mesh(bodyGeometry, bodyMat);
    body.castShadow = true;
    body.userData.phoneKind = kind;
    const frame = new THREE.Mesh(frameGeometry, frameMat);
    const screenCanvas = drawPhoneScreen(kind);
    const texture = new THREE.CanvasTexture(screenCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(screenGeometry, new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
    screen.position.z = thickness * 0.5 + 0.001;
    screen.userData.phoneKind = kind;
    handset.add(body, frame, screen);
    group.add(handset);

    return { handset, screenCanvas, hitMeshes: [screen, body] };
  }

  const phones = { camille: makePhone('camille'), marco: makePhone('marco') };
  return {
    group,
    handsets: { camille: phones.camille.handset, marco: phones.marco.handset },
    hitMeshes: Object.values(phones).flatMap((phone) => phone.hitMeshes),
    getPreviewUrl(kind) {
      const phone = phones[kind];
      phone.previewUrl ??= phone.screenCanvas.toDataURL();
      return phone.previewUrl;
    },
  };
}
