import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GRID, TILE_COUNT } from '../../domain/board.geometry';
import type { ThemeId } from '../../domain/types';
import { createDie, setDieResult } from './die';

import { PAWN_COLORS } from './pawnColors';
const TILE_COLORS: Record<ThemeId, string> = { S1: '#f8c896', S2: '#aedacb', S3: '#b9d3f4', S4: '#e9c2dc', S5: '#f5e49a' };
const coordinates = GRID.map(([r, c]) => ({ x: c - 4.5, z: r - 4.5 }));

type Frame = {
  positions: number[];
  active: number;
  die: number;
  spin: number | null;
};
type Props = Frame & { layout: (ThemeId | null)[] };

export default function Board3D({ layout, positions, active, die, spin }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const frame = useRef<Frame>({ positions, active, die, spin });
  const draw = useRef<(() => void) | null>(null);
  const [fallback, setFallback] = useState(false);
  const [angle, setAngle] = useState(0.58);
  const angleRef = useRef(angle);
  const layoutKey = layout.map((theme) => theme || '-').join(',');

  useEffect(() => {
    frame.current = { positions, active, die, spin };
    angleRef.current = angle;
    draw.current?.();
  }, [positions, active, die, spin, angle]);

  useEffect(() => {
    const host = container.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      const frameId = window.requestAnimationFrame(() => setFallback(true));
      return () => window.cancelAnimationFrame(frameId);
    }
    const lost = (event: Event) => { event.preventDefault(); setFallback(true); };
    const restored = () => { setFallback(false); window.requestAnimationFrame(() => draw.current?.()); };
    renderer.domElement.addEventListener('webglcontextlost', lost);
    renderer.domElement.addEventListener('webglcontextrestored', restored);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.domElement.setAttribute('aria-hidden', 'true');
    host.append(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x879f83, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(4, 9, 6);
    scene.add(sun);
    const mat = (color: THREE.ColorRepresentation) => new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(8.7, 0.4, 8.7), mat(0x90cdb1));
    base.position.y = -0.23;
    scene.add(base);
    const center = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.12, 5.9), mat(0xf8f4e7));
    scene.add(center);
    const themeKeys = layoutKey.split(',');
    const tileGeometry = new THREE.BoxGeometry(0.94, 0.24, 0.94);
    const tiles = coordinates.map(({ x, z }, i) => {
      const theme = themeKeys[i] as ThemeId;
      const mesh = new THREE.Mesh(tileGeometry, mat(i === 0 ? 0xffc35d : TILE_COLORS[theme] ?? 0xf5fff9));
      mesh.position.set(x, 0, z);
      scene.add(mesh);
      return mesh;
    });
    const pieceBody = new THREE.CylinderGeometry(0.105, 0.19, 0.32, 12);
    const pieceHead = new THREE.SphereGeometry(0.13, 12, 10);
    const pawns = frame.current.positions.map((_, index) => {
      const pawn = new THREE.Group();
      const tint = mat(PAWN_COLORS[index % PAWN_COLORS.length]);
      const body = new THREE.Mesh(pieceBody, tint);
      body.position.y = 0.16;
      const head = new THREE.Mesh(pieceHead, tint);
      head.position.y = 0.41;
      pawn.add(body, head);
      scene.add(pawn);
      return pawn;
    });
    const dice = createDie(mat(0xffffff), mat(0x176052));
    scene.add(dice);
    let aspect = 1;

    function render() {
      const { positions, active, die, spin } = frame.current;
      const stacks = new Map<number, number[]>();
      positions.forEach((position, i) => {
        if (Number.isInteger(position)) stacks.set(position, [...(stacks.get(position) || []), i]);
      });
      pawns.forEach((pawn, i) => {
        const position = positions[i];
        const step = Math.floor(position) % TILE_COUNT;
        const progress = position - Math.floor(position);
        const from = coordinates[step];
        const to = coordinates[(step + 1) % TILE_COUNT];
        const stack = stacks.get(position) || [i];
        const slot = stack.indexOf(i);
        const ring = stack.length > 1 ? 0.32 : 0;
        const angle = slot * Math.PI * 2 / stack.length;
        const size = stack.length >= 7 ? 0.49 : stack.length > 4 ? 0.62 : 0.88;
        const hop = Math.sin(progress * Math.PI) * 0.26;
        pawn.position.set(
          THREE.MathUtils.lerp(from.x, to.x, progress) + Math.cos(angle) * ring,
          0.13 + hop,
          THREE.MathUtils.lerp(from.z, to.z, progress) + Math.sin(angle) * ring,
        );
        pawn.scale.setScalar(i === active ? size * 1.14 : size);
      });
      const current = Math.floor(positions[active]) % TILE_COUNT;
      tiles.forEach((tile, i) => tile.material.emissive.setHex(i === current ? 0x164436 : 0));
      dice.position.set(0, spin === null ? 0.8 : 0.8 + Math.sin(spin * Math.PI) * 1.1, 0);
      if (spin === null) setDieResult(dice, die);
      else dice.rotation.set(spin * 15, spin * 21, spin * 9);
      const distance = Math.max(12.5, 12.5 / aspect);
      camera.position.set(Math.sin(angleRef.current) * distance, distance * 0.85, Math.cos(angleRef.current) * distance);
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
    }

    draw.current = render;
    const observer = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = host;
      if (!width || !height) return;
      aspect = width / height;
      renderer.setSize(width, height);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      render();
    });
    observer.observe(host);
    return () => {
      observer.disconnect();
      draw.current = null;
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        geometries.add(object.geometry);
        materials.add(object.material);
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      renderer.domElement.removeEventListener('webglcontextrestored', restored);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [layoutKey]);

  return (
    <div className="online-map">
      <div ref={container} className="online-canvas" hidden={fallback} aria-hidden="true" />
      {fallback && <div className="online-flat-board" aria-hidden="true">
        {layout.map((theme, i) => (
          <span key={i} style={{ gridRow: GRID[i][0], gridColumn: GRID[i][1], background: theme ? TILE_COLORS[theme] : '#ffcf7d' }}>
            {i === 0 ? '起點' : i % 7 === 0 ? '挑戰' : i}
            {Math.floor(positions[active]) % TILE_COUNT === i && ' ●'}
          </span>
        ))}
      </div>}
      {!fallback && <div className="online-view-controls">
        <button type="button" onClick={() => setAngle((current) => current - 0.45)}>向左轉</button>
        <button type="button" onClick={() => setAngle((current) => current + 0.45)}>向右轉</button>
      </div>}
    </div>
  );
}
