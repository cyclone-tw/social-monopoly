import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshBasicMaterial, Vector3 } from 'three';
import { createDie, setDieResult } from '../src/screens/Online/die.ts';

test('骰子停下時，朝上的 3D 骰面顯示實際點數', () => {
  const material = new MeshBasicMaterial();
  const die = createDie(material, material);
  const direction = new Vector3();
  try {
    for (let result = 1; result <= 6; result++) {
      setDieResult(die, result);
      die.updateMatrixWorld();
      const top = die.children.filter((face) => face.getWorldDirection(direction).y > 0.999);
      assert.deepEqual(top.map((face) => face.children.length), [result]);
    }
  } finally {
    die.geometry.dispose();
    die.children[0].children[0].geometry.dispose();
    material.dispose();
  }
});
