// The eye and hand plates use coordinates in the 1672 × 941 salon artwork.
// Sampling the original ink, highlights and shadows keeps them in the room's light.
const gripX = 610;
const gripY = 490;
const eyeX = 770;
const eyeY = 225;
const smooth = (n) => Math.min(1, Math.max(0, n));
// Each knot is [x, upper lash, lower lash], measured on the original portrait.
const eyes = [
  { cx: 803.3, cy: 250.2, rx: 9.5, ry: 10.9, white: [791, 814], lids: [
    [785, 249, 249], [788, 246, 254.8], [794, 243, 258.7], [800, 241.5, 260],
    [805, 241.9, 260.5], [810, 244, 260.2], [815, 249, 260], [818.5, 258.7, 258.7],
  ] },
  { cx: 863.5, cy: 249.1, rx: 9.6, ry: 11.1, white: [852, 877], lids: [
    [848.5, 257.8, 257.8], [851, 250, 258.9], [855, 245.1, 259.9], [859, 242, 260],
    [864, 240.6, 259.9], [869, 240.1, 259.1], [874, 241.5, 257], [878.5, 244, 253.5], [882, 247.3, 247.3],
  ] },
];

function opening(eye, x) {
  let i = 1;
  while (i < eye.lids.length - 1 && x > eye.lids[i][0]) i++;
  const [x0, t0, b0] = eye.lids[i - 1], [x1, t1, b1] = eye.lids[i];
  const t = smooth((x - x0) / (x1 - x0));
  return [t0 + t * (t1 - t0), b0 + t * (b1 - b0)];
}

function copyPlate(image, x, y, width, height) {
  const plate = document.createElement('canvas');
  plate.width = width;
  plate.height = height;
  const ctx = plate.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, x, y, width, height, 0, 0, width, height);
  return plate;
}

function prepareEyes(image, canvas) {
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d');
  const plate = copyPlate(image, eyeX, eyeY, width, height);
  const original = plate.getContext('2d').getImageData(0, 0, width, height);
  const out = new ImageData(new Uint8ClampedArray(original.data), width, height);
  const gaze = new Uint8ClampedArray(original.data);
  const columns = [];
  const pixels = [];

  function sample(data, x, y, c) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const i = (iy * width + ix) * 4 + c;
    const j = i + width * 4;
    return (data[i] * (1 - fx) + data[i + 4] * fx) * (1 - fy)
      + (data[j] * (1 - fx) + data[j + 4] * fx) * fy;
  }
  function iris(eye, x, y) {
    return smooth((1.04 - Math.hypot((x - eye.cx) / eye.rx, (y - eye.cy) / eye.ry)) * 11);
  }
  for (const eye of eyes) {
    const whites = eye.white.map(x => opening(eye, x));
    for (let x = Math.ceil(eye.lids[0][0]); x < eye.lids.at(-1)[0]; x++) {
      const [top, bottom] = opening(eye, x);
      if (bottom - top < .1) continue;
      columns.push({ x: x - eyeX, top: top - eyeY, bottom: bottom - eyeY });
      for (let y = Math.ceil(top); y < bottom; y++) {
        const height = (y - top) / (bottom - top);
        const across = smooth((x - eye.white[0]) / (eye.white[1] - eye.white[0]));
        const white = [0, 1, 2].map(c => {
          const samples = whites.map(([t, b], i) => sample(original.data, eye.white[i] - eyeX,
            t - eyeY + .65 + Math.max(0, b - t - 1.3) * height, c));
          return samples[0] * (1 - across) + samples[1] * across;
        });
        pixels.push({ eye, x, y, white, old: smooth((1.18 - Math.hypot((x - eye.cx) / eye.rx, (y - eye.cy) / eye.ry)) * 10),
          edge: smooth(Math.min(y - top, bottom - y)), i: ((y - eyeY) * width + x - eyeX) * 4 });
      }
    }
  }

  return (lookX, lookY, blink) => {
    gaze.set(original.data);
    const dx = lookX * 5.2, dy = lookY * 2.9;
    if (Math.abs(dx) + Math.abs(dy) > .01) {
      for (const { eye, x, y, white, old, edge, i } of pixels) {
        const u = x - dx, v = y - dy;
        const covering = iris(eye, u, v);
        if (!covering && !old) continue;
        const [upper, lower] = opening(eye, u);
        const sourceY = Math.max(upper + .4, Math.min(lower - .4, v));
        for (let c = 0; c < 3; c++) {
          const neutral = original.data[i+c];
          const under = neutral + (white[c] - neutral) * old;
          const ink = sample(original.data, u - eyeX, sourceY - eyeY, c);
          gaze[i+c] = neutral + (under + (ink - under) * covering - neutral) * edge;
        }
      }
    }
    out.data.set(gaze);
    if (blink > 0) {
      for (const { x, top, bottom } of columns) {
        const anchor = top - Math.min(7, (bottom - top) * .5);
        const lid = top + (bottom - top) * blink * .975;
        for (let y = Math.ceil(anchor); y <= bottom; y++) {
          const sy = y < lid
            ? anchor + (y - anchor) * (top - anchor) / (lid - anchor)
            : top + (y - lid) * (bottom - top) / (bottom - lid);
          const i = (y * width + x) * 4;
          for (let c = 0; c < 3; c++) out.data[i + c] = sample(gaze, x, sy, c);
        }
      }
    }
    ctx.putImageData(out, 0, 0);
  };
}

function prepareGrip(image, canvas, fingers) {
  const { width, height } = canvas;
  const base = copyPlate(image, gripX, gripY, width, height);
  const cutout = document.createElement('canvas');
  cutout.width = width;
  cutout.height = height;
  const mask = cutout.getContext('2d');
  mask.save();
  // Trace the actual silhouette, including the space between the fingertips.
  mask.translate(590 - gripX, 492 - gripY);
  mask.scale(1 / 3, 1 / 3);
  const outline = new Path2D('M 277 199 Q 278 149 337 126 Q 370 113 393 134 Q 424 175 477 194 Q 521 211 542 226 Q 563 250 584 267 Q 607 285 633 305 Q 643 312 631 326 L 644 350 Q 653 370 640 378 Q 628 386 615 377 Q 611 391 598 392 Q 578 394 567 378 Q 565 393 549 392 Q 533 393 514 374 L 498 358 Q 514 378 493 384 Q 478 390 458 373 Q 432 351 406 336 Q 368 324 350 299 Q 337 280 333 250 Q 331 239 314 233 L 278 210 Z');
  mask.clip(outline);
  mask.setTransform(1, 0, 0, 1, 0, 0);
  mask.drawImage(base, 0, 0);
  mask.restore();
  const back = canvas.getContext('2d');
  const front = fingers.getContext('2d');

  return (push) => {
    back.clearRect(0, 0, width, height);
    front.clearRect(0, 0, width, height);
    // Keep the cuff pinned and progressively extend the fingers with the card.
    let nextY = 0;
    for (let y = 0; y < height; y++) {
      const bend = smooth((y - 64) / 58);
      const dx = push * 8 * bend;
      const endY = Math.round(y + 1 + push * 4 * bend);
      if (endY > nextY) {
        back.drawImage(base, 0, y, width, 1, dx, nextY, width, endY - nextY);
        front.drawImage(cutout, 0, y, width, 1, dx, nextY, width, endY - nextY);
      }
      nextY = endY;
    }
  };
}

export function animateDealer(image, reducedMotion) {
  const eyesCanvas = document.getElementById('dealer-eyes');
  const handCanvas = document.getElementById('dealer-grip');
  const fingers = document.getElementById('dealer-fingers');
  let drawEyes, drawGrip;
  let faceVisible = false, targetX = 0, targetY = 0, x = 0, y = 0;
  let blinkStart = -10000, dealStart = -10000, restStart = -10000;
  let restTimer = 0, touchTimer = 0;
  let frame = 0, blinkTimer = 0, lastTime = 0, previousBlink = -1, previousGrip = -1;
  let pointer;

  function queue() {
    if (!frame && drawGrip && !document.hidden) frame = requestAnimationFrame(paint);
  }
  function queueRest() {
    clearTimeout(restTimer);
    if (!drawGrip || document.hidden || reducedMotion.matches) return;
    restTimer = setTimeout(() => {
      restStart = performance.now();
      queue();
      queueRest();
    }, 4200 + Math.random() * 4500);
  }
  function queueBlink() {
    clearTimeout(blinkTimer);
    if (!faceVisible || document.hidden || reducedMotion.matches || !drawEyes) return;
    blinkTimer = setTimeout(() => {
      blinkStart = performance.now();
      queue();
      queueBlink();
    }, 3500 + Math.random() * 2600);
  }
  function aim() {
    targetX = targetY = 0;
    if (faceVisible && pointer) {
      const rect = eyesCanvas.getBoundingClientRect();
      targetX = Math.tanh((pointer.x - rect.left - rect.width / 2) / Math.max(75, innerWidth * .25));
      targetY = Math.tanh((pointer.y - rect.top - rect.height / 2) / Math.max(70, innerHeight * .26));
    }
    queue();
  }
  function paint(now) {
    frame = 0;
    const reduced = reducedMotion.matches;
    const dt = Math.min(100, now - lastTime);
    lastTime = now;
    const t = now - dealStart;
    const inDeal = !reduced && t >= 0 && t < 720;
    const settling = !reduced && now - restStart < 860;
    const grip = inDeal ? Math.sin(Math.PI * smooth(t / 520)) ** 2
      : settling ? .22 * Math.sin(Math.PI * smooth((now - restStart) / 860)) ** 2 : 0;
    if (Math.abs(grip - previousGrip) > .002 || (grip === 0 && previousGrip !== 0)) {
      drawGrip(grip);
      previousGrip = grip;
    }
    let moving = false;
    if (faceVisible || reduced) {
      const a = 1 - Math.exp(-dt / 70);
      const tx = reduced ? 0 : inDeal ? -.35 : targetX;
      const ty = reduced ? 0 : inDeal ? .93 : targetY;
      const nx = Math.abs(tx - x) < .003 ? tx : x + (tx - x) * a;
      const ny = Math.abs(ty - y) < .003 ? ty : y + (ty - y) * a;
      const b = reduced ? 1 : smooth((now - blinkStart) / 185);
      const closed = b < .4 ? smooth(b / .4) : smooth((1 - b) / .6);
      if (nx !== x || ny !== y || closed !== previousBlink) drawEyes(nx, ny, closed);
      x = nx; y = ny; previousBlink = closed;
      moving = x !== tx || y !== ty || b < 1;
    }
    if (moving || inDeal || settling) queue();
  }
  function onPointer(event) {
    clearTimeout(touchTimer);
    pointer = { x: event.clientX, y: event.clientY };
    if (faceVisible && !reducedMotion.matches) aim();
  }
  document.addEventListener('pointermove', onPointer, { passive: true });
  document.addEventListener('pointerdown', onPointer, { passive: true });
  function lookAhead() { pointer = null; aim(); }
  document.documentElement.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'touch') lookAhead();
  });
  document.addEventListener('pointerup', event => {
    if (event.pointerType === 'touch') touchTimer = setTimeout(lookAhead, 1450);
  }, { passive: true });
  document.addEventListener('pointercancel', lookAhead, { passive: true });
  document.addEventListener('visibilitychange', () => { queueBlink(); queueRest(); queue(); });
  reducedMotion.addEventListener('change', () => { queueBlink(); queueRest(); aim(); });

  function setup() {
    if (!image.naturalWidth || drawGrip) return;
    try {
      drawEyes = prepareEyes(image, eyesCanvas);
      drawGrip = prepareGrip(image, handCanvas, fingers);
      drawGrip(0);
    } catch {
      // Canvas readback can be unavailable. The base portrait stays visible.
      drawEyes = drawGrip = undefined;
      return;
    }
    previousGrip = 0;
    image.closest('.table-photo').classList.add('has-grip');
    queueBlink();
    queueRest();
    queue();
  }
  if (image.complete) setup();
  else image.addEventListener('load', setup, { once: true });
  return {
    camera(visible) {
      const changed = visible !== faceVisible;
      faceVisible = visible;
      if (changed) queueBlink();
      if (visible || changed) aim();
    },
    deal() { dealStart = performance.now(); queue(); },
  };
}
