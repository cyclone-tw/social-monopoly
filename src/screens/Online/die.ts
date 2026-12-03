import * as THREE from 'three';

const front = new THREE.Vector3(0, 0, 1);
const up = new THREE.Vector3(0, 1, 0);

// Each face's outward vector also determines how to turn that face upward.
const faces = [
  { normal: [0, 0, 1], pips: [[0, 0]] },
  { normal: [1, 0, 0], pips: [[-1, -1], [1, 1]] },
  { normal: [0, 1, 0], pips: [[-1, -1], [0, 0], [1, 1]] },
  { normal: [0, -1, 0], pips: [[-1, -1], [-1, 1], [1, -1], [1, 1]] },
  { normal: [-1, 0, 0], pips: [[-1, -1], [-1, 1], [0, 0], [1, -1], [1, 1]] },
  { normal: [0, 0, -1], pips: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] },
].map(({ normal, pips }) => ({ normal: new THREE.Vector3(...normal), pips }));

const resultRotations = faces.map(({ normal }) => new THREE.Quaternion().setFromUnitVectors(normal, up));

export function createDie(bodyMaterial: THREE.Material, pipMaterial: THREE.Material) {
  const die = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1.4), bodyMaterial);
  const pipGeometry = new THREE.SphereGeometry(0.09, 12, 8);

  for (const { normal, pips } of faces) {
    const face = new THREE.Group();
    face.quaternion.setFromUnitVectors(front, normal);
    for (const [x, y] of pips) {
      const pip = new THREE.Mesh(pipGeometry, pipMaterial);
      pip.position.set(x * 0.36, y * 0.36, 0.71);
      face.add(pip);
    }
    die.add(face);
  }

  return die;
}

export function setDieResult(die: THREE.Object3D, result: number) {
  die.quaternion.copy(resultRotations[result - 1]);
}

export function dieResultQuaternion(result: number) {
  return resultRotations[result - 1].clone();
}
