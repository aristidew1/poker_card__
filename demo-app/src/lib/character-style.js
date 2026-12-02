import * as THREE from 'three';
import { createWoolSuitTexture } from './hand-rig-3d.js';
import { styleCharacterFace } from './character-face.js';

let brocade;

function getBrocade() {
  if (brocade) return brocade;

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#5c202b';
  ctx.fillRect(0, 0, 256, 256);
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';

  function sprig(x, y, angle) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeStyle = '#a8704b';
    ctx.beginPath();
    ctx.moveTo(0, 47);
    ctx.bezierCurveTo(-40, 16, -29, -25, 4, -51);
    ctx.stroke();

    for (let i = 0; i < 5; i++) {
      const side = i % 2 ? 1 : -1;
      const height = 26 - i * 15;
      const stem = -18 - 8 * Math.sin(i * 0.75);
      ctx.fillStyle = i % 2 ? '#c08a5e' : '#9a6246';
      ctx.beginPath();
      ctx.moveTo(stem, height);
      ctx.quadraticCurveTo(stem + side * 4, height - 23, stem + side * 26, height - 22);
      ctx.quadraticCurveTo(stem + side * 19, height - 4, stem, height);
      ctx.fill();
    }
    ctx.restore();
  }

  for (const [x, y, angle] of [[64, 64, 0.37], [192, 192, 0.37], [192, 64, -2.77], [64, 192, -2.77]]) {
    sprig(x, y, angle);
  }
  ctx.globalAlpha = 0.13;
  for (let row = 0; row < 256; row += 4) {
    ctx.fillStyle = row % 8 ? '#180d10' : '#d09a6b';
    ctx.fillRect(0, row, 256, 1);
  }

  brocade = new THREE.CanvasTexture(canvas);
  brocade.colorSpace = THREE.SRGBColorSpace;
  brocade.wrapS = brocade.wrapT = THREE.RepeatWrapping;
  brocade.anisotropy = 4;
  return brocade;
}

function styleDealerShirt(material) {
  // The cut of the vest uses the shirt's bind pose so the seams follow the skinned mesh.
  const fabric = getBrocade();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.brocadeMap = { value: fabric };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 shirtRestPosition;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nshirtRestPosition = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 shirtRestPosition;\nuniform sampler2D brocadeMap;')
      .replace('#include <map_fragment>', /* glsl */ `
        #include <map_fragment>
        float side = abs(shirtRestPosition.x);
        float rise = shirtRestPosition.y;
        float front = smoothstep(0.005, 0.060, shirtRestPosition.z);
        float armhole = mix(0.173, 0.115, smoothstep(1.20, 1.49, rise));
        float neck = max(0.0, (rise - 1.235) * 0.34);
        float edge = min(armhole - side, 1.492 - rise);
        float vest = smoothstep(-0.002, 0.003, edge) * smoothstep(-0.002, 0.003, side - neck * front);
        float trim = max(
          1.0 - smoothstep(0.004, 0.013, edge),
          (1.0 - smoothstep(0.004, 0.030, side - neck)) * front * smoothstep(1.22, 1.33, rise)
        );
        vec3 embroidery = texture2D(brocadeMap, shirtRestPosition.xy * vec2(5.2, 5.2)).rgb;
        float fold = clamp(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)) * 1.3, 0.42, 1.0);
        vec3 cloth = mix(embroidery, vec3(0.061, 0.011, 0.016), trim) * fold;
        float stud = 0.0;
        for (int i = 0; i < 3; i++) {
          vec2 offset = vec2(shirtRestPosition.x, rise - (1.191 - float(i) * 0.055));
          stud = max(stud, 1.0 - smoothstep(0.0045, 0.007, length(offset)));
        }
        cloth = mix(cloth, vec3(0.37, 0.20, 0.074), stud * front);
        diffuseColor.rgb = mix(diffuseColor.rgb, cloth, vest);
      `);
  };
}

function makeBowTie() {
  const material = new THREE.MeshPhysicalMaterial({
    color: 0x21181a,
    roughness: 0.64,
    sheen: 0.23,
    sheenColor: new THREE.Color(0x756367),
  });
  const wing = new THREE.Shape()
    .moveTo(0, -0.003)
    .quadraticCurveTo(0.022, -0.018, 0.041, -0.015)
    .quadraticCurveTo(0.048, 0, 0.040, 0.014)
    .quadraticCurveTo(0.022, 0.017, 0, 0.004)
    .closePath();
  const geometry = new THREE.ExtrudeGeometry(wing, {
    depth: 0.008, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 3, steps: 1,
  });
  const bow = new THREE.Group();
  const left = new THREE.Mesh(geometry, material);
  left.scale.x = -1;
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.010, 16, 10), material);
  knot.scale.set(0.82, 1, 0.65);
  knot.position.z = 0.010;
  bow.add(left, new THREE.Mesh(geometry, material), knot);
  return bow;
}

function addDealerAccessories(rig) {
  const { Head: head, Neck: neck } = rig.bones;
  if (neck) {
    const bow = makeBowTie();
    bow.position.copy(neck.worldToLocal(new THREE.Vector3(0, 1.447, 0.088)));
    bow.quaternion.copy(neck.getWorldQuaternion(new THREE.Quaternion()).invert());
    neck.add(bow);
  }
  if (head) {
    const brass = new THREE.MeshStandardMaterial({ color: 0xd8ad6b, metalness: 0.7, roughness: 0.38 });
    const studGeometry = new THREE.SphereGeometry(0.005, 12, 8);
    for (const side of [-1, 1]) {
      const stud = new THREE.Mesh(studGeometry, brass);
      stud.position.copy(head.worldToLocal(new THREE.Vector3(side * 0.082, 1.582, 0.047)));
      head.add(stud);
    }
  }
}

function tuckDealerHair(hair) {
  const geometry = hair.geometry.clone();
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const height = positions.getY(i);
    const depth = positions.getZ(i);
    const tuck = (1 - THREE.MathUtils.smoothstep(height, 1.39, 1.56)) * THREE.MathUtils.smoothstep(depth, 0.02, 0.09);
    positions.setY(i, height + tuck * 0.07);
    positions.setZ(i, depth - tuck * 0.06);
  }
  positions.needsUpdate = true;
  hair.geometry = geometry;
}

const hairColor = { dealer: 0x482b22, camille: 0x482d26, marco: 0x38302a, player: 0x36271f };

export function applySpeakeasyWardrobe(rig, role) {
  const { meshesByName } = rig;
  if (meshesByName.Wolf3D_Glasses) meshesByName.Wolf3D_Glasses.visible = false;
  if (meshesByName.Wolf3D_Facewear) meshesByName.Wolf3D_Facewear.visible = false;

  for (const name of ['Wolf3D_Head', 'Wolf3D_Body']) {
    const mesh = meshesByName[name];
    if (!mesh) continue;
    const { map, normalMap, normalScale } = mesh.material;
    mesh.material = new THREE.MeshPhysicalMaterial({
      map,
      normalMap,
      normalScale: normalScale.clone().multiplyScalar(0.84),
      roughness: 0.73,
      specularIntensity: 0.39,
      envMapIntensity: 0.64,
    });
    if (name === 'Wolf3D_Head') styleCharacterFace(mesh, role);
  }

  const hair = meshesByName.Wolf3D_Hair;
  if (hair) {
    hair.material = hair.material.clone();
    // The exported hair atlases have a uniform tint. Keep their strand normal maps.
    hair.material.map = null;
    hair.material.color.setHex(hairColor[role]);
    hair.material.roughness = 0.66;
    hair.material.envMapIntensity = 0.56;
    hair.material.normalScale.multiplyScalar(0.80);
    if (role === 'dealer') tuckDealerHair(hair);
  }

  const top = meshesByName.Wolf3D_Outfit_Top;
  if (top) {
    const { map, normalMap, normalScale } = top.material;
    top.material = new THREE.MeshPhysicalMaterial({
      map,
      normalMap,
      normalScale: normalScale.clone().multiplyScalar(0.76),
      roughness: 0.87,
      specularIntensity: 0.36,
      envMapIntensity: 0.46,
    });
    if (role === 'dealer') {
      top.material.color.setHex(0xf9ebd9);
      styleDealerShirt(top.material);
    } else if (role === 'camille') {
      top.material.map = null;
      top.material.color.setHex(0x641d2f);
      top.material.sheen = 0.46;
      top.material.sheenColor.setHex(0x914051);
      top.material.sheenRoughness = 0.87;
    } else {
      top.material.map = role === 'marco'
        ? createWoolSuitTexture('#292522', 'rgba(80, 68, 61, 0.25)')
        : createWoolSuitTexture('#2e1f15', 'rgba(98, 68, 46, 0.34)');
    }
  }

  const trousers = meshesByName.Wolf3D_Outfit_Bottom;
  if (trousers) {
    trousers.material = trousers.material.clone();
    trousers.material.metalness = 0;
    trousers.material.roughness = 0.85;
    trousers.material.roughnessMap = null;
    if (role === 'dealer') trousers.material.color.setHex(0x443335);
  }
  if (role === 'dealer') addDealerAccessories(rig);
}
