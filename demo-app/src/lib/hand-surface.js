import * as THREE from 'three';

// Round the low-poly silhouette once in bind pose. Keep each midpoint attached
// to the same skeleton so the extra detail bends with the fingers and wrist.
export function refineHandSurface(source, triangles) {
  const geometry = new THREE.BufferGeometry();
  const attributes = source.attributes;
  const data = Object.fromEntries(Object.entries(attributes).map(([name, attribute]) => {
    const { count, itemSize } = attribute;
    const values = Array.from({ length: count * itemSize }, (_, i) =>
      attribute.getComponent(Math.floor(i / itemSize), i % itemSize));
    return [name, values];
  }));
  const edgeVertices = new Map();
  const indices = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const normalA = new THREE.Vector3();
  const normalB = new THREE.Vector3();
  const center = new THREE.Vector3();
  const displacement = new THREE.Vector3();
  const correction = new THREE.Vector3();

  function midpoint(left, right) {
    const edge = Math.min(left, right) * attributes.position.count + Math.max(left, right);
    if (edgeVertices.has(edge)) return edgeVertices.get(edge);
    const index = data.position.length / 3;
    edgeVertices.set(edge, index);

    a.fromBufferAttribute(attributes.position, left);
    b.fromBufferAttribute(attributes.position, right);
    normalA.fromBufferAttribute(attributes.normal, left);
    normalB.fromBufferAttribute(attributes.normal, right);
    center.copy(a).lerp(b, 0.5);
    correction.copy(normalA).multiplyScalar(-displacement.subVectors(center, a).dot(normalA))
      .addScaledVector(normalB, -displacement.subVectors(center, b).dot(normalB))
      .multiplyScalar(0.35).clampLength(0, 0.0025);
    center.add(correction);
    data.position.push(center.x, center.y, center.z);
    center.addVectors(normalA, normalB).normalize();
    data.normal.push(center.x, center.y, center.z);

    if (attributes.tangent) {
      a.fromBufferAttribute(attributes.tangent, left).add(b.fromBufferAttribute(attributes.tangent, right));
      a.addScaledVector(center, -a.dot(center)).normalize();
      data.tangent.push(a.x, a.y, a.z, attributes.tangent.getW(left));
    }
    data.uv.push(
      (attributes.uv.getX(left) + attributes.uv.getX(right)) * 0.5,
      (attributes.uv.getY(left) + attributes.uv.getY(right)) * 0.5,
    );

    const influences = new Map();
    for (const vertex of [left, right]) {
      for (let slot = 0; slot < 4; slot++) {
        const joint = attributes.skinIndex.getComponent(vertex, slot);
        const weight = attributes.skinWeight.getComponent(vertex, slot);
        if (weight > 0) influences.set(joint, (influences.get(joint) ?? 0) + weight);
      }
    }
    const strongest = [...influences].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = strongest.reduce((sum, [, weight]) => sum + weight, 0);
    for (let slot = 0; slot < 4; slot++) {
      const [joint, weight] = strongest[slot] ?? [0, 0];
      data.skinIndex.push(joint);
      data.skinWeight.push(weight / total);
    }
    return index;
  }

  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = [triangles[i], triangles[i + 1], triangles[i + 2]];
    const ab = midpoint(a, b);
    const bc = midpoint(b, c);
    const ca = midpoint(c, a);
    indices.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  for (const [name, values] of Object.entries(data)) {
    const array = name === 'skinIndex' ? new Uint16Array(values) : new Float32Array(values);
    geometry.setAttribute(name, new THREE.BufferAttribute(array, attributes[name].itemSize));
  }
  geometry.setIndex(indices);
  return geometry;
}
