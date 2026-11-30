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

const ease = t => t * t * (3 - 2 * t);

function outlineHand(ctx) {
  // The trace follows the cuff, knuckles and the four visible fingertips.
  ctx.translate(590 - gripX, 492 - gripY);
  ctx.scale(1 / 3, 1 / 3);
  const outline = new Path2D('M 277 199 Q 278 149 337 126 Q 370 113 393 134 Q 424 175 477 194 Q 521 211 542 226 Q 563 250 584 267 Q 607 285 633 305 Q 643 312 631 326 L 644 350 Q 653 370 640 378 Q 628 386 615 377 Q 611 391 598 392 Q 578 394 567 378 Q 565 393 549 392 Q 533 393 514 374 L 498 358 Q 514 378 493 384 Q 478 390 458 373 Q 432 351 406 336 Q 368 324 350 299 Q 337 280 333 250 Q 331 239 314 233 L 278 210 Z');
  ctx.fill(outline);
  ctx.resetTransform();
}

function prepareGrip(image, canvas, fingers) {
  const { width, height } = canvas;
  const plate = copyPlate(image, gripX, gripY, width, height);
  const source = plate.getContext('2d').getImageData(0, 0, width, height).data;
  const stencil = document.createElement('canvas');
  stencil.width = width;
  stencil.height = height;
  const mask = stencil.getContext('2d', { willReadFrequently: true });
  outlineHand(mask);
  const silhouette = mask.getImageData(0, 0, width, height).data;
  mask.clearRect(0, 0, width, height);
  mask.filter = 'blur(10px)';
  outlineHand(mask);
  const surround = mask.getImageData(0, 0, width, height).data;

  const back = canvas.getContext('2d');
  const front = fingers.getContext('2d');
  const backdrop = back.createImageData(width, height);
  const cutout = front.createImageData(width, height);
  const pixels = [];
  for (let y = 16; y < height; y++) {
    for (let x = 20; x < width - 2; x++) {
      const i = (y * width + x) * 4;
      if (!surround[i + 3] && !silhouette[i + 3]) continue;

      // Pin the wrist where it meets the cuff. The palm turns as a unit.
      const along = (x - 96) * .79 + (y - 69) * .61;
      const wrist = ease(smooth(along / 37));
      const tips = ease(smooth((along - 49) / 39));
      const support = smooth(surround[i + 3] / 65) * ease(smooth((height - y) / 12));
      const indexFinger = tips * ease(smooth(((x - 185) - (y - 112) * .55) / 18));
      const rail = ease(smooth((111 - y) / 18));
      pixels.push({ i, x, y, wrist, tips, indexFinger, support, rail });
    }
  }

  return (press, lift, direction) => {
    const angle = (press * -.043 + lift * .056) * (direction.x < -.14 ? -.48 : 1);
    const tx = direction.x * press * 9.5;
    const ty = direction.y * press * 9.5 - lift * 5.3;
    for (const { i, x, y, wrist, tips, indexFinger, support, rail } of pixels) {
      // The wrist turns first, then the fingertips lift and draw back at release.
      const strength = wrist * support;
      const curl = lift * (tips * 4 + indexFinger * 2.1);
      const dx = strength * (tx - (y - 69) * angle - curl * .62);
      const dy = strength * (ty + (x - 96) * angle - curl);
      const u = Math.max(0, Math.min(width - 1.001, x - dx));
      const v = Math.max(0, Math.min(height - 1.001, y - dy));
      const ix = Math.floor(u), iy = Math.floor(v);
      const fx = u - ix, fy = v - iy;
      const top = (iy * width + ix) * 4;
      const bottom = top + width * 4;
      const upperMask = silhouette[top + 3] + (silhouette[top + 7] - silhouette[top + 3]) * fx;
      const lowerMask = silhouette[bottom + 3] + (silhouette[bottom + 7] - silhouette[bottom + 3]) * fx;
      const alpha = upperMask + (lowerMask - upperMask) * fy;
      const handCoverage = Math.max(alpha, silhouette[i + 3]);
      // Preserve the straight seams in the leather just outside the hand.
      const coverage = 1 - rail * (1 - smooth(handCoverage / 140));
      for (let channel = 0; channel < 3; channel++) {
        const a = top + channel, b = bottom + channel;
        const upper = source[a] + (source[a + 4] - source[a]) * fx;
        const lower = source[b] + (source[b + 4] - source[b]) * fx;
        const color = upper + (lower - upper) * fy;
        backdrop.data[i + channel] = cutout.data[i + channel] = color;
      }
      backdrop.data[i + 3] = strength > 0 && (press || lift) ? 255 * coverage : 0;
      cutout.data[i + 3] = alpha;
    }
    back.putImageData(backdrop, 0, 0);
    front.putImageData(cutout, 0, 0);
  };
}

const restingDirection = { x: 0, y: 1 };

export function animateDealer(image, reducedMotion) {
  const eyesCanvas = document.getElementById('dealer-eyes');
  const handCanvas = document.getElementById('dealer-grip');
  const fingers = document.getElementById('dealer-fingers');
  let drawEyes, drawGrip;
  let faceVisible = false, targetX = 0, targetY = 0, x = 0, y = 0;
  let blinkStart = -10000, touchTimer = 0;
  let frame = 0, blinkTimer = 0, lastTime = 0, previousBlink = -1;
  let gesture;
  let handMoving = false;
  let pointer;

  function queue() {
    if (!frame && drawGrip && !document.hidden) frame = requestAnimationFrame(paint);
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
    const progress = gesture && Number(gesture.animation.currentTime) / gesture.duration;
    const inDeal = !reduced && progress >= 0 && progress < 1;
    const movingHand = inDeal && progress < .72;
    if (movingHand) {
      const press = ease(smooth((progress - .07) / .16)) * ease(smooth((.52 - progress) / .25));
      const lift = ease(smooth((progress - .24) / .16)) * ease(smooth((.7 - progress) / .28));
      drawGrip(press, lift, gesture.direction);
    } else if (handMoving) {
      drawGrip(0, 0, restingDirection);
    }
    handMoving = movingHand;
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
    if (moving || inDeal) queue();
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
  document.addEventListener('visibilitychange', () => { queueBlink(); queue(); });
  reducedMotion.addEventListener('change', () => { queueBlink(); aim(); });

  function setup() {
    if (!image.naturalWidth || drawGrip) return;
    try {
      drawEyes = prepareEyes(image, eyesCanvas);
      drawGrip = prepareGrip(image, handCanvas, fingers);
      drawGrip(0, 0, restingDirection);
    } catch {
      // Canvas readback can be unavailable. The base portrait stays visible.
      drawEyes = drawGrip = undefined;
      return;
    }
    image.closest('.table-photo').classList.add('has-grip');
    queueBlink();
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
    deal(animation, duration, direction) {
      gesture = { animation, duration, direction };
      queue();
    },
    finishDeal(animation) {
      if (gesture?.animation === animation) gesture = undefined;
      queue();
    },
  };
}
