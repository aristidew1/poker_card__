import * as THREE from 'three';

const profiles = {
  dealer: {
    cheekLift: 0.0017, bridgeLift: 0.0010, noseTip: -0.0010, jawWidth: -0.0013,
    warmth: 0.62, contour: 0.78, violetBrow: 0, beard: 0,
    browColor: [0.087, 0.047, 0.031],
  },
  camille: {
    cheekLift: 0.0022, bridgeLift: 0.0007, noseTip: -0.0007, jawWidth: 0.0010,
    warmth: 0.96, contour: 0.68, violetBrow: 1, beard: 0,
    browColor: [0.098, 0.053, 0.034],
  },
  marco: {
    cheekLift: 0.0019, bridgeLift: 0.0011, noseTip: 0.0005, jawWidth: 0.0016,
    warmth: 0.35, contour: 1, violetBrow: 0, beard: 1,
    browColor: [0.088, 0.063, 0.052],
  },
  player: {
    cheekLift: 0.0015, bridgeLift: 0.0008, noseTip: -0.0006, jawWidth: -0.0006,
    warmth: 0.49, contour: 0.82, violetBrow: 0, beard: 0.70,
    browColor: [0.085, 0.045, 0.030],
  },
};

let faceGrain;
let beardGrain;

function getFaceGrain() {
  if (faceGrain) return faceGrain;

  const size = 128;
  const pixels = new Uint8Array(size * size);
  let seed = 20839;
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    pixels[i] = 50 + (seed >>> 25);
  }
  faceGrain = new THREE.DataTexture(pixels, size, size, THREE.RedFormat);
  faceGrain.wrapS = faceGrain.wrapT = THREE.RepeatWrapping;
  faceGrain.repeat.set(4.5, 4.5);
  faceGrain.magFilter = THREE.LinearFilter;
  faceGrain.minFilter = THREE.LinearMipmapLinearFilter;
  faceGrain.generateMipmaps = true;
  faceGrain.needsUpdate = true;
  return faceGrain;
}

function getBeardGrain() {
  if (beardGrain) return beardGrain;

  const canvas = document.createElement('canvas');
  const size = 128;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  ctx.lineCap = 'round';
  let seed = 1207;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < 360; i++) {
    const x = random() * size;
    const y = random() * size;
    const length = 1.8 + random() * 4.4;
    const tilt = 0.5 + random() * 1.9;
    const shade = random() > 0.82 ? 191 + Math.floor(random() * 61) : 18 + Math.floor(random() * 93);
    ctx.strokeStyle = `rgb(${shade},${shade},${shade})`;
    ctx.lineWidth = 0.8 + random() * 1.15;
    for (const [offsetX, offsetY] of [[0, 0], [-size, 0], [0, -size], [-size, -size]]) {
      ctx.beginPath();
      ctx.moveTo(x + offsetX, y + offsetY);
      ctx.quadraticCurveTo(x + offsetX + tilt * 0.32, y + offsetY + length * 0.50, x + offsetX + tilt, y + offsetY + length);
      ctx.stroke();
    }
  }
  beardGrain = new THREE.CanvasTexture(canvas);
  beardGrain.flipY = false;
  beardGrain.wrapS = beardGrain.wrapT = THREE.RepeatWrapping;
  return beardGrain;
}

function lobe(x, y, centerX, centerY, width, height) {
  const radius = ((x - centerX) / width) ** 2 + ((y - centerY) / height) ** 2;
  return 1 - THREE.MathUtils.smoothstep(radius, 0, 1);
}

function defineFacePlanes(mesh, profile) {
  // The models share facial UV landmarks and have relative expression morphs.
  const geometry = mesh.geometry.clone();
  const { position, uv, normal } = geometry.attributes;
  const authoredNormals = mesh.geometry.attributes.normal;
  geometry.computeVertexNormals();
  const baseNormals = new THREE.Float32BufferAttribute(normal.count * 3, 3);

  for (let i = 0; i < position.count; i++) {
    baseNormals.setXYZ(i, normal.getX(i), normal.getY(i), normal.getZ(i));
    const side = Math.abs(uv.getX(i) - 0.5);
    const height = uv.getY(i);
    const cheek = lobe(side, height, 0.133, 0.371, 0.102, 0.058);
    const bridge = lobe(side, height, 0, 0.358, 0.042, 0.071);
    const tip = lobe(side, height, 0, 0.405, 0.044, 0.040);
    const jaw = lobe(side, height, 0.198, 0.488, 0.095, 0.078);
    position.setX(i, position.getX(i) + Math.sign(position.getX(i)) * jaw * profile.jawWidth);
    position.setZ(i, position.getZ(i) + cheek * profile.cheekLift + bridge * profile.bridgeLift + tip * profile.noseTip);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();

  // Retain the GLB's smoothing across UV seams and only add the normal change from the sculpt.
  const adjusted = new THREE.Vector3();
  const authored = new THREE.Vector3();
  const base = new THREE.Vector3();
  for (let i = 0; i < normal.count; i++) {
    adjusted.fromBufferAttribute(normal, i).sub(base.fromBufferAttribute(baseNormals, i));
    adjusted.add(authored.fromBufferAttribute(authoredNormals, i)).normalize();
    normal.setXYZ(i, adjusted.x, adjusted.y, adjusted.z);
  }
  normal.needsUpdate = true;
  mesh.geometry = geometry;
}

export function styleCharacterFace(mesh, role) {
  const profile = profiles[role];
  defineFacePlanes(mesh, profile);

  const material = mesh.material;
  material.bumpMap = getFaceGrain();
  material.bumpScale = 0.00015;
  material.roughness = 0.76;
  material.specularIntensity = 0.48;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.beardGrainMap = { value: getBeardGrain() };
    shader.uniforms.faceProfile = {
      value: new THREE.Vector4(profile.warmth, profile.contour, profile.violetBrow, profile.beard),
    };
    shader.uniforms.faceBrowColor = { value: new THREE.Vector3(...profile.browColor) };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `
        #include <common>
        uniform vec4 faceProfile;
        uniform vec3 faceBrowColor;
        uniform sampler2D beardGrainMap;
        float facePatch(vec2 uv, vec2 center, vec2 size) {
          return 1.0 - smoothstep(0.0, 1.0, length((uv - center) / size));
        }
      `)
      .replace('#include <map_fragment>', /* glsl */ `
        #include <map_fragment>
        vec2 face = vec2(abs(vMapUv.x - 0.5), vMapUv.y);
        vec3 skin = diffuseColor.rgb;
        float luma = dot(skin, vec3(0.2126, 0.7152, 0.0722));
        float cheek = facePatch(face, vec2(0.155, 0.374), vec2(0.104, 0.074));
        float cheekShade = facePatch(face, vec2(0.186, 0.438), vec2(0.117, 0.089));
        float templeShade = facePatch(face, vec2(0.202, 0.222), vec2(0.125, 0.150));
        float bridgeSide = facePatch(face, vec2(0.060, 0.360), vec2(0.055, 0.075));
        skin *= 1.0 - faceProfile.y * (0.18 * cheekShade + 0.135 * templeShade + 0.15 * bridgeSide);
        skin += faceProfile.x * vec3(0.035, -0.012, -0.011) * cheek;

        float lid = facePatch(face, vec2(0.102, 0.308), vec2(0.075, 0.035));
        float darkPigment = 1.0 - smoothstep(0.023, 0.19, luma);
        skin += lid * darkPigment * vec3(0.055, 0.031, 0.019);
        float browArea = facePatch(face, vec2(0.103, 0.269), vec2(0.112, 0.048));
        float browThread = texture2D(bumpMap, vec2(vMapUv.x * 9.2 + vMapUv.y * 4.0, vMapUv.y * 2.0)).r - 0.47;
        vec3 browColor = faceBrowColor * (1.0 + browThread * 0.98);
        if (faceProfile.z > 0.5) {
          float violetInk = smoothstep(-0.103, -0.003, diffuseColor.b - diffuseColor.g);
          vec3 cleanBrowSkin = texture2D(map, vec2(vMapUv.x, 0.230)).rgb;
          skin = mix(skin, cleanBrowSkin * 0.94, violetInk * smoothstep(0.0, 0.27, browArea));
          float acrossBrow = clamp((face.x - 0.040) / 0.115, 0.0, 1.0);
          float browCurve = 0.282 - 0.030 * sin(acrossBrow * 2.03) + 0.004 * acrossBrow;
          float browHalfWidth = mix(0.0085, 0.0025, acrossBrow * acrossBrow);
          float arc = 1.0 - smoothstep(browHalfWidth * 0.62, browHalfWidth + 0.004, abs(face.y - browCurve));
          arc *= smoothstep(0.034, 0.052, face.x) * (1.0 - smoothstep(0.151, 0.172, face.x));
          skin = mix(skin, browColor, arc * 0.90);
        } else {
          skin = mix(skin, browColor, darkPigment * smoothstep(0.0, 0.25, browArea) * 0.42);
        }

        float nose = facePatch(face, vec2(0.014, 0.407), vec2(0.042, 0.023));
        skin += darkPigment * nose * vec3(0.035, 0.020, 0.012);
        float lip = facePatch(face, vec2(0.0, 0.480), vec2(0.105, 0.043));
        float lipInk = lip * smoothstep(0.050, 0.23, diffuseColor.r - diffuseColor.g);
        skin += lipInk * vec3(-0.047, 0.027, 0.019) * mix(1.0, 0.35, faceProfile.w);
        float lowerLip = facePatch(face, vec2(0.0, 0.490), vec2(0.061, 0.016));
        skin += vec3(0.021, 0.010, 0.009) * lowerLip * mix(1.0, 0.55, faceProfile.w);

        float beardArea = faceProfile.w * smoothstep(0.0, 0.40, facePatch(face, vec2(0.108, 0.514), vec2(0.245, 0.170)));
        beardArea *= 1.0 - facePatch(face, vec2(0.0, 0.470), vec2(0.112, 0.038));
        vec3 beardEdge = (texture2D(map, vMapUv - vec2(0.0038, 0.0018)).rgb
          + texture2D(map, vMapUv + vec2(0.0038, 0.0018)).rgb) * 0.5;
        skin += (beardEdge - diffuseColor.rgb) * beardArea * 0.60;
        float facialHair = beardArea * (1.0 - smoothstep(0.115, 0.280, luma));
        vec2 shaftUv = vec2(face.x * 5.4 + (vMapUv.y - 0.47) * 1.5 + step(0.5, vMapUv.x) * 0.37, vMapUv.y * 3.75);
        float shaft = texture2D(beardGrainMap, shaftUv).r;
        float greyHair = smoothstep(0.53, 0.78, shaft);
        skin += facialHair * (vec3(0.082, 0.073, 0.066) * (shaft - 0.50) + vec3(0.027, 0.029, 0.032) * greyHair);
        diffuseColor.rgb = max(skin, vec3(0.0));
      `)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `
        #include <roughnessmap_fragment>
        float noseGleam = facePatch(face, vec2(0.0, 0.365), vec2(0.064, 0.109));
        float skinGrain = texture2D(bumpMap, vBumpMapUv).r - 0.47;
        roughnessFactor = clamp(roughnessFactor + facialHair * 0.14 - lipInk * 0.17
          - noseGleam * 0.09 - cheek * 0.05 + skinGrain * 0.09, 0.53, 0.94);
      `);
  };
}
