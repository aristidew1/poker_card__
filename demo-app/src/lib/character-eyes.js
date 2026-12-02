import * as THREE from 'three';

const irisColors = {
  dealer: [85, 59, 43],
  camille: [87, 72, 50],
  marco: [88, 104, 111],
  player: [86, 62, 47],
};
const eyeMaps = new Map();
const { lerp, smoothstep, clamp } = THREE.MathUtils;

function getEyeMap(role) {
  if (eyeMaps.has(role)) return eyeMaps.get(role);

  // The head models share a centered iris UV. Store diffuse color only so reflections follow the room lights.
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  const iris = irisColors[role];
  const sclera = [205, 195, 188];
  const cornerTint = [57, 66, 67];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.5;
      const v = (y + 0.5) / size - 0.5;
      const radius = Math.hypot(u, v) / 0.194;
      const angle = Math.atan2(v, u);
      const upperLid = 1 - smoothstep(v, -0.28, 0.008);
      const corner = smoothstep(Math.hypot(u, v), 0.21, 0.63);
      const irisMask = 1 - smoothstep(radius, 0.978, 1.020);
      const pupil = 1 - smoothstep(radius, 0.355, 0.401);
      const limbus = smoothstep(radius, 0.79, 1.03);
      const fibers = Math.sin(angle * 37 + 0.9 * Math.sin(radius * 15 + angle * 9))
        + 0.55 * Math.cos(angle * 63 - radius * 9) + 0.45 * Math.sin(angle * 109 + radius * 6);
      const collar = 1 - smoothstep(Math.abs(radius - 0.51 - Math.sin(angle * 17) * 0.026), 0.02, 0.15);
      const irisShade = (1 - 0.52 * limbus) * (1 - upperLid * 0.27);
      const offset = (y * size + x) * 4;
      for (let channel = 0; channel < 3; channel++) {
        const colored = (iris[channel] + fibers * 8 + collar * (channel === 0 ? 14 : 8)) * irisShade;
        const irisColor = lerp(colored, 9, pupil);
        const eyeWhite = (sclera[channel] - cornerTint[channel] * corner) * (1 - upperLid * 0.26);
        pixels[offset + channel] = clamp(lerp(eyeWhite, irisColor, irisMask), 0, 255);
      }
      pixels[offset + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(pixels, size, size);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  eyeMaps.set(role, map);
  return map;
}

function getIrisDirection(mesh, bone) {
  const { uv, position } = mesh.geometry.attributes;
  let closest = Infinity;
  let center = 0;
  for (let i = 0; i < uv.count; i++) {
    const distance = (uv.getX(i) - 0.5) ** 2 + (uv.getY(i) - 0.5) ** 2;
    if (distance < closest) {
      closest = distance;
      center = i;
    }
  }
  const vertex = new THREE.Vector3().fromBufferAttribute(position, center);
  return bone.worldToLocal(mesh.localToWorld(vertex)).normalize().applyQuaternion(bone.quaternion);
}

const blinkIntervals = [4.1, 5.3, 3.65, 4.7];
const initialBlink = { dealer: 2.85, camille: 1.7, marco: 3.8, player: 4.4 };

export function createCharacterEyes(rig, role) {
  const { bones, meshesByName } = rig;
  const material = new THREE.MeshPhysicalMaterial({
    map: getEyeMap(role),
    roughness: 0.43,
    clearcoat: 0.24,
    clearcoatRoughness: 0.23,
    specularIntensity: 0.25,
    envMapIntensity: 0.24,
  });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
      vec3 eyeKey = normalize(mat3(viewMatrix) * vec3(-0.32, 0.37, 0.86));
      vec3 corneaHalf = normalize(eyeKey + geometryViewDir);
      float catchlight = pow(max(dot(normal, corneaHalf), 0.0), 250.0);
      outgoingLight += vec3(0.31, 0.24, 0.18) * catchlight;
      #include <opaque_fragment>
    `);
  };
  const eyes = ['Left', 'Right'].map((side) => {
    const mesh = meshesByName[`Eye${side}`];
    const bone = bones[`${side}Eye`];
    mesh.material = material;
    // Eyelids occlude the eyes. Shadow maps often have insufficient precision this close to the skin.
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    return { bone, rest: bone.quaternion.clone(), axis: getIrisDirection(mesh, bone) };
  });

  const pivot = eyes[0].bone.parent;
  const midpoint = eyes[0].bone.position.clone().lerp(eyes[1].bone.position, 0.5);
  const neutral = eyes[0].axis.clone().add(eyes[1].axis).normalize();
  const neutralYaw = Math.atan2(neutral.x, neutral.z);
  const neutralPitch = Math.asin(neutral.y);
  const fixation = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  let yaw = neutralYaw;
  let pitch = neutralPitch;
  let depth = 1.7;
  let nextBlink = initialBlink[role];
  let blinkStart = -Infinity;
  let blinkIndex = 0;

  return function update(target, elapsed, dt) {
    const look = pivot.worldToLocal(fixation.copy(target)).sub(midpoint);
    const distance = Math.max(look.length(), 0.62);
    look.normalize();
    const wantedYaw = clamp(Math.atan2(look.x, look.z), neutralYaw - 0.24, neutralYaw + 0.24);
    const wantedPitch = clamp(Math.asin(clamp(look.y, -1, 1)), neutralPitch - 0.24, neutralPitch + 0.26);
    const blend = 1 - Math.exp(-dt * 12);
    yaw = lerp(yaw, wantedYaw, blend);
    pitch = lerp(pitch, wantedPitch, blend);
    depth = lerp(depth, distance, blend);

    fixation.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    fixation.multiplyScalar(depth).add(midpoint);
    for (const { bone, axis, rest } of eyes) {
      direction.subVectors(fixation, bone.position).normalize();
      bone.quaternion.copy(rotation.setFromUnitVectors(axis, direction)).multiply(rest);
    }

    if (elapsed >= nextBlink) {
      blinkStart = elapsed;
      nextBlink = elapsed + blinkIntervals[blinkIndex++ % blinkIntervals.length];
    }
    const blinkAge = elapsed - blinkStart;
    const blink = smoothstep(blinkAge, 0, 0.058) * (1 - smoothstep(blinkAge, 0.077, 0.181));
    const lowerLids = 0.075 + 0.13 * smoothstep(neutralPitch - pitch, 0.03, 0.24);
    const closure = lerp(lowerLids, 1, blink);
    if (role === 'camille') {
      rig.setMorph('eyeBlinkLeft', closure);
      rig.setMorph('eyeBlinkRight', closure);
    } else {
      rig.setMorph('eyesClosed', closure);
    }
  };
}
