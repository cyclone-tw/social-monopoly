import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { petFor, petModel } from '../../domain/pets';
import { GRID, TILE_COUNT } from '../../domain/board.geometry';
import { SLOTS } from '../../domain/themes.config';
import type { ThemeId } from '../../domain/types';
import { createDie, dieResultQuaternion, setDieResult } from './die';
import { PAWN_COLORS } from './pawnColors';

const TILE_COLORS: Record<ThemeId, string> = { S1: '#f8a65d', S2: '#5fc7a6', S3: '#6fa8f0', S4: '#e58ac4', S5: '#f2cf3f' };
const coordinates = GRID.map(([r, c]) => ({ x: c - 4.5, z: r - 4.5 }));
// 骰子放大到 1.2 倍：邊長 1.4 × 1.2 ≈ 1.68，中心要抬高到半邊長以上
const DIE_SCALE = 1.2;
const DIE_HOME = new THREE.Vector3(0, 0.95 + 0.7 * (DIE_SCALE - 0.85), 0);
const DIE_FROM = new THREE.Vector3(-3.2, 3.6, 3.4);

/** 一次性的 3D 特效：答對撒花、得印章衝擊波、答錯搖頭冒煙。 */
export type BoardFx = { key: string; kind: 'correct' | 'stamp' | 'wrong' | 'practice' | 'revealed'; playerIndex: number; color: string };

type Frame = {
  positions: number[];
  active: number;
  die: number;
  spin: number | null;
  fx: BoardFx | null;
  reduced: boolean;
};
/** 目前玩家所在格在畫面上的位置，供題目卡從格子放大出來。 */
export type TileOrigin = { current: { x: number; y: number } | null };
type Props = Frame & {
  layout: (ThemeId | null)[];
  originRef?: TileOrigin;
  /** 滑鼠滾輪縮放：只在棋盤鋪滿畫面時開，其他版面讓滾輪照常捲動頁面。 */
  zoomable?: boolean;
  /** 首頁展示：鏡頭自動慢慢環繞，不顯示操作按鈕、不接受拖曳與縮放。 */
  showcase?: boolean;
  /** 點棋盤中間的骰子就擲骰（輪到你時才給）；拖曳轉視角不算點擊。 */
  onDieClick?: () => void;
  /** 每位玩家的 3D 動物（public/pets）；沒給或載不到就用原本的彩色棋子。 */
  animals?: (string | null | undefined)[];
};
type PetRig = { mixer: THREE.AnimationMixer; actions: Map<string, THREE.AnimationAction>; current: THREE.AnimationAction | null };

function labelTexture(lines: string[], { bg = 'rgba(0,0,0,0)', fg = '#1d3b33', size = 64 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lineHeight = size * 1.05;
  lines.forEach((line, i) => {
    ctx.font = `900 ${size}px "Noto Sans TC", "PingFang TC", sans-serif`;
    ctx.fillText(line, 128, 128 + (i - (lines.length - 1) / 2) * lineHeight);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 1.6;
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

export default function Board3D({ layout, positions, active, die, spin, fx, reduced, originRef, zoomable = false, showcase = false, animals, onDieClick }: Props) {
  const origin = useRef(originRef);
  origin.current = originRef;
  const container = useRef<HTMLDivElement>(null);
  const frame = useRef<Frame>({ positions, active, die, spin, fx, reduced });
  const draw = useRef<(() => void) | null>(null);
  const [fallback, setFallback] = useState(false);
  const [angle, setAngle] = useState(0.58);
  const angleRef = useRef(angle);
  // 使用者自己拉近（<1）或拉遠（>1）；滾輪、雙指捏合與按鈕都改這個值。
  const [userZoom, setUserZoom] = useState(1);
  const userZoomRef = useRef(userZoom);
  const options = useRef({ zoomable, showcase, onDieClick });
  options.current = { zoomable, showcase, onDieClick };
  // 擲完骰或換人後不能再點骰子：滑鼠停在骰子上不動時，手指游標也要收回
  const canClickDie = Boolean(onDieClick);
  useEffect(() => {
    if (!canClickDie && container.current) container.current.style.cursor = '';
  }, [canClickDie]);
  const layoutKey = layout.map((theme) => theme || '-').join(',');
  const animalsRef = useRef(animals);
  animalsRef.current = animals;
  const animalsKey = (animals ?? []).map((id) => petFor(id) ?? '-').join(',');

  useEffect(() => {
    frame.current = { positions, active, die, spin, fx, reduced };
    angleRef.current = angle;
    userZoomRef.current = userZoom;
    draw.current?.();
  }, [positions, active, die, spin, fx, reduced, angle, userZoom]);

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
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.setAttribute('aria-hidden', 'true');
    host.append(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xcfeaf5, 20, 40);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x6f9a74, 1.6));
    const sun = new THREE.DirectionalLight(0xfff3dc, 2.6);
    sun.position.set(5, 11, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
    sun.shadow.bias = -0.0015;
    scene.add(sun);
    const textures: THREE.Texture[] = [];
    const mat = (color: THREE.ColorRepresentation, extra: THREE.MeshStandardMaterialParameters = {}) =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.65, ...extra });
    const shadowy = <T extends THREE.Object3D>(object: T, cast = true, receive = true) => {
      object.traverse((child) => { if (child instanceof THREE.Mesh) { child.castShadow = cast; child.receiveShadow = receive; } });
      return object;
    };

    // 小島、草地與裝飾
    const island = shadowy(new THREE.Mesh(new THREE.CylinderGeometry(9.6, 8.6, 1.2, 40), mat(0x8fd18a)), false);
    island.position.y = -0.95;
    scene.add(island);
    const dirt = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 6.5, 1.6, 40), mat(0xb98a5e));
    dirt.position.y = -2.3;
    scene.add(dirt);
    const base = shadowy(new THREE.Mesh(new THREE.BoxGeometry(8.7, 0.4, 8.7), mat(0x5fb08f)), false);
    base.position.y = -0.23;
    scene.add(base);
    const centerTexture = (() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 512;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fdf8ea';
      ctx.fillRect(0, 0, 512, 512);
      ctx.strokeStyle = '#e9dfc4';
      ctx.lineWidth = 10;
      ctx.setLineDash([22, 16]);
      ctx.beginPath();
      ctx.arc(256, 256, 120, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#1f6b58';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 64px "Noto Sans TC", "PingFang TC", sans-serif';
      ctx.fillText('社交心任務', 256, 66);
      SLOTS.forEach((slot, i) => {
        ctx.fillStyle = TILE_COLORS[slot.id];
        ctx.beginPath();
        ctx.arc(256 + (i - 2) * 78, 448, 26, 0, Math.PI * 2);
        ctx.fill();
      });
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      return texture;
    })();
    textures.push(centerTexture);
    const center = shadowy(new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.12, 5.9), [
      mat(0xfdf8ea), mat(0xfdf8ea), mat(0xffffff, { map: centerTexture }), mat(0xfdf8ea), mat(0xfdf8ea), mat(0xfdf8ea),
    ]), false);
    scene.add(center);
    const trees: THREE.Group[] = [];
    const trunkGeo = new THREE.CylinderGeometry(0.08, 0.12, 0.5, 6);
    const leafGeo = new THREE.ConeGeometry(0.45, 1, 7);
    const trunkMat = mat(0x8a5a3c);
    const leafMats = [mat(0x3f9e5a), mat(0x55b46c), mat(0x2f8a4e)];
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + Math.sin(i * 7.3) * 0.12;
      const r = 6.2 + ((i * 37) % 10) / 10 * 2.6;
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 0.25;
      const leaf = new THREE.Mesh(leafGeo, leafMats[i % 3]);
      leaf.position.y = 0.9;
      tree.add(trunk, leaf);
      const s = 0.7 + ((i * 13) % 7) / 10;
      tree.scale.setScalar(s);
      tree.position.set(Math.cos(a) * r, -0.35, Math.sin(a) * r);
      tree.userData.phase = i;
      trees.push(shadowy(tree, true, false));
      scene.add(tree);
    }
    const clouds: THREE.Group[] = [];
    const puffGeo = new THREE.SphereGeometry(0.6, 12, 10);
    const cloudMat = mat(0xffffff, { roughness: 1, transparent: true, opacity: 0.92 });
    for (let i = 0; i < 5; i++) {
      const cloud = new THREE.Group();
      [[0, 0, 0, 1], [0.7, 0.1, 0.1, 0.8], [-0.7, 0, -0.1, 0.75], [0.25, 0.35, 0, 0.7]].forEach(([x, y, z, s]) => {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        puff.position.set(x, y, z);
        puff.scale.setScalar(s);
        cloud.add(puff);
      });
      cloud.userData.angle = (i / 5) * Math.PI * 2;
      cloud.userData.radius = 13 + (i % 2) * 2;
      cloud.position.y = 3.2 + (i % 3) * 0.8;
      clouds.push(cloud);
      scene.add(cloud);
    }

    // 棋盤格與標籤
    const themeKeys = layoutKey.split(',');
    const tileGeometry = new THREE.BoxGeometry(0.94, 0.24, 0.94);
    const labelGeometry = new THREE.PlaneGeometry(0.86, 0.86);
    const labelCache = new Map<string, THREE.MeshBasicMaterial>();
    const labelFor = (lines: string[]) => {
      const key = lines.join('|');
      if (!labelCache.has(key)) {
        const texture = labelTexture(lines, { size: lines.length > 1 ? 84 : 92 });
        textures.push(texture);
        labelCache.set(key, new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
      }
      return labelCache.get(key)!;
    };
    const tiles = coordinates.map(({ x, z }, i) => {
      const theme = themeKeys[i] as ThemeId;
      const color = i === 0 ? 0xffc35d : TILE_COLORS[theme] ?? 0xfff6e0;
      const mesh = shadowy(new THREE.Mesh(tileGeometry, mat(color)));
      mesh.position.set(x, 0, z);
      const short = SLOTS.find((slot) => slot.id === theme)?.short;
      const label = new THREE.Mesh(labelGeometry, labelFor(i === 0 ? ['起點'] : short ? [short.slice(0, 2), short.slice(2)] : ['挑戰', '★']));
      label.rotation.x = -Math.PI / 2;
      label.position.y = 0.125;
      mesh.add(label);
      scene.add(mesh);
      return mesh;
    });

    // 棋子：身體、頭、底座，加上目前玩家的光圈與箭頭
    const pieceBody = new THREE.CylinderGeometry(0.11, 0.2, 0.34, 16);
    const pieceHead = new THREE.SphereGeometry(0.14, 16, 12);
    const pieceBase = new THREE.CylinderGeometry(0.22, 0.24, 0.06, 16);
    const eyeGeo = new THREE.SphereGeometry(0.025, 8, 6);
    const eyeMat = mat(0x1b1b1b);
    const pawns = frame.current.positions.map((_, index) => {
      const pawn = new THREE.Group();
      const inner = new THREE.Group();
      const tint = mat(PAWN_COLORS[index % PAWN_COLORS.length], { roughness: 0.35, metalness: 0.1 });
      const baseMesh = new THREE.Mesh(pieceBase, tint);
      baseMesh.position.y = 0.03;
      const body = new THREE.Mesh(pieceBody, tint);
      body.position.y = 0.2;
      const head = new THREE.Mesh(pieceHead, tint);
      head.position.y = 0.46;
      const eyes = [-0.05, 0.05].map((x) => { const eye = new THREE.Mesh(eyeGeo, eyeMat); eye.position.set(x, 0.48, 0.125); return eye; });
      inner.add(baseMesh, body, head, ...eyes);
      pawn.add(inner);
      pawn.userData = { inner, figure: [body, head, ...eyes], lastStep: Math.floor(frame.current.positions[index]), heading: 0, rig: null as PetRig | null };
      scene.add(shadowy(pawn, true, false));
      return pawn;
    });
    // 3D 動物：載好就把彩色棋子的身體換成動物，底座留著當玩家顏色。
    let disposed = false;
    const loader = new GLTFLoader();
    (animalsRef.current ?? []).forEach((id, index) => {
      const pet = petFor(id);
      const pawn = pawns[index];
      if (!pet || !pawn) return;
      loader.load(petModel(pet), (gltf) => {
        if (disposed) return;
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const scale = 0.7 / Math.max(size.x, size.y, size.z);
        model.scale.setScalar(scale);
        model.position.y = 0.06 - box.min.y * scale;
        model.traverse((object) => { if (object instanceof THREE.Mesh) object.castShadow = true; });
        (pawn.userData.figure as THREE.Object3D[]).forEach((part) => { part.visible = false; });
        (pawn.userData.inner as THREE.Group).add(model);
        const mixer = new THREE.AnimationMixer(model);
        pawn.userData.rig = { mixer, actions: new Map(gltf.animations.map((clip) => [clip.name, mixer.clipAction(clip)])), current: null } satisfies PetRig;
        draw.current?.();
        render();
      }, undefined, () => { /* 載不到就留著彩色棋子 */ });
    });
    // 一次性的動作（跳舞、點頭、搖頭）播到什麼時候
    const petMoves = new Map<number, { name: string; until: number }>();
    const playPet = (rig: PetRig, name: string, once: boolean) => {
      const next = rig.actions.get(name) ?? rig.actions.get('idle');
      if (!next || next === rig.current) return;
      next.reset();
      next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      next.clampWhenFinished = once;
      next.play();
      if (rig.current) next.crossFadeFrom(rig.current, 0.2, false);
      rig.current = next;
    };

    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 40), ringMat);
    ring.rotation.x = -Math.PI / 2;
    scene.add(ring);
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 4), mat(0xffd23f, { emissive: 0xffa400, emissiveIntensity: 0.6 }));
    arrow.rotation.x = Math.PI;
    scene.add(arrow);

    const dice = shadowy(createDie(mat(0xffffff, { roughness: 0.3 }), mat(0x176052)), true, false);
    dice.scale.setScalar(DIE_SCALE);
    scene.add(dice);
    const dieShadow = new THREE.Mesh(new THREE.CircleGeometry(0.7 * DIE_SCALE / 0.85, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18, depthWrite: false }));
    dieShadow.rotation.x = -Math.PI / 2;
    dieShadow.position.y = 0.07;
    scene.add(dieShadow);

    // 粒子：撒花、灰塵、衝擊波
    type Particle = { mesh: THREE.Mesh; v: THREE.Vector3; spin: THREE.Vector3; life: number; max: number; kind: 'confetti' | 'dust' | 'wave' | 'star' };
    const particles: Particle[] = [];
    const confettiGeo = new THREE.PlaneGeometry(0.1, 0.06);
    const dustGeo = new THREE.SphereGeometry(0.08, 8, 6);
    const waveGeo = new THREE.RingGeometry(0.4, 0.55, 48);
    const starGeo = new THREE.OctahedronGeometry(0.09);
    const confettiMats = ['#ff5d73', '#ffb627', '#3ec1d3', '#7bd389', '#a77dff', '#ff8c42', '#ffe156']
      .map((color) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true }));
    const spawn = (kind: Particle['kind'], at: THREE.Vector3, count: number, color?: string) => {
      for (let i = 0; i < count; i++) {
        let mesh: THREE.Mesh;
        const v = new THREE.Vector3();
        if (kind === 'confetti') {
          mesh = new THREE.Mesh(confettiGeo, color && i % 3 === 0
            ? new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true })
            : confettiMats[i % confettiMats.length]);
          const a = Math.random() * Math.PI * 2;
          const s = 0.03 + Math.random() * 0.05;
          v.set(Math.cos(a) * s, 0.12 + Math.random() * 0.1, Math.sin(a) * s);
        } else if (kind === 'star') {
          mesh = new THREE.Mesh(starGeo, new THREE.MeshBasicMaterial({ color: color || '#ffe156', transparent: true }));
          const a = (i / count) * Math.PI * 2;
          v.set(Math.cos(a) * 0.06, 0.05 + Math.random() * 0.04, Math.sin(a) * 0.06);
        } else if (kind === 'dust') {
          mesh = new THREE.Mesh(dustGeo, new THREE.MeshBasicMaterial({ color: color || '#f3efe4', transparent: true, opacity: 0.8 }));
          const a = (i / count) * Math.PI * 2;
          v.set(Math.cos(a) * 0.025, 0.012, Math.sin(a) * 0.025);
        } else {
          mesh = new THREE.Mesh(waveGeo, new THREE.MeshBasicMaterial({ color: color || '#ffffff', transparent: true, side: THREE.DoubleSide, depthWrite: false }));
          mesh.rotation.x = -Math.PI / 2;
        }
        mesh.position.copy(at);
        scene.add(mesh);
        particles.push({ mesh, v, spin: new THREE.Vector3(Math.random() * 0.3, Math.random() * 0.3, Math.random() * 0.3), life: 0, max: kind === 'confetti' ? 150 : kind === 'wave' ? 55 : kind === 'star' ? 70 : 32, kind });
      }
    };
    const updateParticles = () => {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life++;
        const t = p.life / p.max;
        const material = p.mesh.material as THREE.MeshBasicMaterial;
        if (p.kind === 'confetti') {
          p.v.y -= 0.0055;
          p.v.multiplyScalar(0.985);
          p.mesh.rotation.x += p.spin.x; p.mesh.rotation.y += p.spin.y; p.mesh.rotation.z += p.spin.z;
          if (p.mesh.position.y < 0.15) { p.v.set(0, 0, 0); p.mesh.position.y = 0.15; }
        } else if (p.kind === 'star') {
          p.v.y -= 0.002;
          p.mesh.rotation.y += 0.2;
        } else if (p.kind === 'dust') {
          p.mesh.scale.setScalar(1 + t * 2.4);
        } else {
          p.mesh.scale.setScalar(1 + t * 4);
        }
        p.mesh.position.add(p.v);
        material.opacity = p.kind === 'dust' ? 0.8 * (1 - t) : Math.min(1, (1 - t) * 3);
        if (p.life >= p.max) {
          scene.remove(p.mesh);
          if (!confettiMats.includes(material)) material.dispose();
          particles.splice(i, 1);
        }
      }
    };

    let aspect = 1;
    let looping = false;
    let rafId = 0;
    let lastFx = frame.current.fx?.key;
    let lastSpin: number | null = frame.current.spin;
    let shake = 0;
    const wrongShake = new Map<number, number>();
    const look = new THREE.Vector3();
    const lookTarget = new THREE.Vector3();
    const clock = new THREE.Clock();
    const chaos = new THREE.Quaternion();
    const yaw = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);
    const euler = new THREE.Euler();
    const tmp = new THREE.Vector3();
    let zoom = 1;
    let lastT = 0;

    function render() {
      const { positions, active, die, spin, fx, reduced } = frame.current;
      const t = clock.getElapsedTime();
      const dt = Math.min(0.1, Math.max(0, t - lastT));
      lastT = t;
      const motion = !reduced;

      // 一次性特效
      if (fx && fx.key !== lastFx) {
        lastFx = fx.key;
        const move = fx.kind === 'stamp' ? { name: 'dance', until: t + 3 } : fx.kind === 'wrong' ? { name: 'gesture-negative', until: t + 1.6 }
          : fx.kind === 'correct' || fx.kind === 'practice' ? { name: 'gesture-positive', until: t + 1.6 } : null;
        if (move) petMoves.set(fx.playerIndex, move);
        const pawn = pawns[fx.playerIndex];
        if (pawn && motion) {
          const at = tmp.copy(pawn.position).setY(0.6);
          if (fx.kind === 'correct' || fx.kind === 'stamp') {
            spawn('confetti', at, fx.kind === 'stamp' ? 140 : 90, fx.color);
            spawn('wave', at.clone().setY(0.16), 1, fx.color);
            if (fx.kind === 'stamp') {
              spawn('wave', at.clone().setY(0.18), 1, '#ffe156');
              spawn('star', at, 14, '#ffe156');
            }
          } else if (fx.kind === 'practice') {
            spawn('star', at, 10, fx.color);
            spawn('wave', at.clone().setY(0.16), 1, fx.color);
          } else if (fx.kind === 'wrong' || fx.kind === 'revealed') {
            wrongShake.set(fx.playerIndex, t);
            spawn('dust', at.clone().setY(0.75), 8, '#9aa3a8');
          }
        }
      }

      // 棋子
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
        const ringRadius = stack.length > 1 ? 0.27 : 0;
        const slotAngle = slot * Math.PI * 2 / stack.length;
        const size = stack.length >= 7 ? 0.62 : stack.length > 4 ? 0.8 : stack.length > 1 ? 1.05 : 1.3;
        const moving = progress > 0;
        const hop = Math.sin(progress * Math.PI) * (motion ? 0.62 : 0.26);
        const inner = pawn.userData.inner as THREE.Group;
        if (motion && step !== pawn.userData.lastStep) {
          spawn('dust', new THREE.Vector3(from.x, 0.16, from.z), 6);
          pawn.userData.lastStep = step;
        }
        pawn.position.set(
          THREE.MathUtils.lerp(from.x, to.x, progress) + Math.cos(slotAngle) * ringRadius,
          0.12 + hop,
          THREE.MathUtils.lerp(from.z, to.z, progress) + Math.sin(slotAngle) * ringRadius,
        );
        if (moving) pawn.userData.heading = Math.atan2(to.x - from.x, to.z - from.z);
        pawn.rotation.y = THREE.MathUtils.lerp(pawn.rotation.y, pawn.userData.heading, 0.2);
        // 跳躍時壓扁拉長，待機時呼吸
        const squash = moving && motion ? 1 + Math.sin(progress * Math.PI) * 0.22 - (progress < 0.12 || progress > 0.88 ? 0.25 : 0) : 1;
        const breathe = motion && i === active && !moving ? 1 + Math.sin(t * 4) * 0.04 : 1;
        const base = (i === active ? size * 1.18 : size);
        inner.scale.set(base / Math.sqrt(squash), base * squash * breathe, base / Math.sqrt(squash));
        const rig = pawn.userData.rig as PetRig | null;
        if (rig) {
          const special = petMoves.get(i);
          if (special && t > special.until) petMoves.delete(i);
          if (!motion) playPet(rig, 'static', false);
          else if (moving) playPet(rig, 'walk', false);
          else if (special && t <= special.until) playPet(rig, special.name, special.name !== 'dance');
          else playPet(rig, 'idle', false);
          rig.mixer.update(motion ? dt : 0);
        }
        const shakeStart = wrongShake.get(i);
        if (shakeStart !== undefined && t - shakeStart < 0.8) inner.rotation.z = Math.sin((t - shakeStart) * 30) * 0.28 * (1 - (t - shakeStart) / 0.8);
        else { inner.rotation.z = 0; wrongShake.delete(i); }
      });
      const activePawn = pawns[active];
      const current = Math.floor(positions[active]) % TILE_COUNT;
      const settled = Number.isInteger(positions[active]);
      tiles.forEach((tile, i) => {
        const glow = i === current && settled;
        const material = tile.material as THREE.MeshStandardMaterial;
        material.emissive.setHex(glow ? 0xffffff : 0);
        material.emissiveIntensity = glow ? (motion ? 0.18 + Math.sin(t * 5) * 0.1 : 0.2) : 0;
        tile.position.y = THREE.MathUtils.lerp(tile.position.y, glow ? 0.1 : 0, 0.15);
      });
      if (activePawn) {
        ring.position.set(activePawn.position.x, 0.16 + (settled ? 0.1 : 0), activePawn.position.z);
        ring.scale.setScalar(motion ? 1 + Math.sin(t * 3.2) * 0.15 : 1);
        ringMat.color.set(PAWN_COLORS[active % PAWN_COLORS.length]);
        ringMat.opacity = motion ? 0.55 + Math.sin(t * 3.2) * 0.3 : 0.8;
        arrow.position.set(activePawn.position.x, activePawn.position.y + 1.35 + (motion ? Math.sin(t * 3) * 0.1 : 0), activePawn.position.z);
        arrow.rotation.y = motion ? t * 2 : 0;
      }

      // 骰子：拋出、彈跳、翻滾後停在正確點數，待機時緩慢自轉
      if (spin !== null && motion) {
        const p = spin;
        const travel = 1 - Math.pow(1 - Math.min(1, p / 0.6), 2);
        dice.position.lerpVectors(DIE_FROM, DIE_HOME, travel);
        const bounce = Math.abs(Math.sin(p * Math.PI * 3.2)) * 1.6 * Math.pow(1 - p, 1.4);
        dice.position.y = DIE_HOME.y + (p < 0.3 ? (DIE_FROM.y - DIE_HOME.y) * (1 - p / 0.3) : 0) + bounce;
        chaos.setFromEuler(euler.set(p * 19, p * 25, p * 13));
        const settle = THREE.MathUtils.smoothstep(p, 0.72, 1);
        dice.quaternion.copy(chaos).slerp(dieResultQuaternion(die), settle);
        dieShadow.position.set(dice.position.x, 0.07, dice.position.z);
        dieShadow.scale.setScalar(1 - Math.min(0.6, (dice.position.y - DIE_HOME.y) * 0.2));
        if (p > 0.25 && Math.abs(Math.sin(p * Math.PI * 3.2)) < 0.08) shake = Math.max(shake, 0.06 * (1 - p));
      } else {
        dice.position.set(DIE_HOME.x, DIE_HOME.y + (motion ? Math.sin(t * 1.6) * 0.08 : 0), DIE_HOME.z);
        if (motion) {
          yaw.setFromAxisAngle(yAxis, Math.sin(t * 0.5) * 0.5);
          dice.quaternion.copy(yaw).multiply(dieResultQuaternion(die));
        } else setDieResult(dice, die);
        dieShadow.position.set(0, 0.07, 0);
        dieShadow.scale.setScalar(1);
      }
      if (lastSpin !== null && spin === null && motion) {
        shake = 0.12;
        spawn('dust', new THREE.Vector3(0, 0.2, 0), 10);
      }
      lastSpin = spin;

      // 裝飾動態
      if (motion) {
        trees.forEach((tree) => { tree.rotation.z = Math.sin(t * 1.3 + tree.userData.phase) * 0.04; });
        clouds.forEach((cloud) => {
          cloud.userData.angle += 0.0008;
        });
      }
      clouds.forEach((cloud) => cloud.position.set(Math.cos(cloud.userData.angle) * cloud.userData.radius, cloud.position.y, Math.sin(cloud.userData.angle) * cloud.userData.radius));
      updateParticles();

      // 鏡頭：待機輕微擺動，棋子移動時拉近跟隨
      const followMoving = activePawn && !settled && motion;
      lookTarget.set(0, 0, 0);
      if (followMoving) lookTarget.set(activePawn.position.x * 0.45, 0, activePawn.position.z * 0.45);
      look.lerp(lookTarget, 0.06);
      zoom = THREE.MathUtils.lerp(zoom, followMoving ? 0.84 : 1, 0.05);
      const sway = motion ? Math.sin(t * 0.18) * 0.1 + (options.current.showcase ? t * 0.06 : 0) : 0;
      const distance = Math.max(12.5, 12.5 / aspect) * zoom * userZoomRef.current * (options.current.showcase ? 1.12 : 1);
      const a = angleRef.current + sway;
      camera.position.set(look.x + Math.sin(a) * distance, distance * 0.85, look.z + Math.cos(a) * distance);
      if (shake > 0.001) {
        camera.position.x += (Math.random() - 0.5) * shake;
        camera.position.y += (Math.random() - 0.5) * shake;
        shake *= 0.86;
      }
      camera.lookAt(look);
      renderer.render(scene, camera);
      const target = origin.current;
      if (target && tiles[current]) {
        const v = tmp.copy(tiles[current].position).project(camera);
        const rect = renderer.domElement.getBoundingClientRect();
        target.current = { x: rect.left + (v.x + 1) / 2 * rect.width, y: rect.top + (1 - v.y) / 2 * rect.height };
      }
    }

    const loop = () => {
      render();
      if (looping) rafId = window.requestAnimationFrame(loop);
    };
    draw.current = () => {
      const wantLoop = !frame.current.reduced;
      if (wantLoop && !looping) { looping = true; rafId = window.requestAnimationFrame(loop); }
      else if (!wantLoop) { looping = false; window.cancelAnimationFrame(rafId); render(); }
    };
    const observer = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = host;
      if (!width || !height) return;
      aspect = width / height;
      renderer.setSize(width, height);
      camera.aspect = aspect;
      // 首頁寬螢幕：左邊有文字卡片，把棋盤畫在畫面右側。
      if (options.current.showcase && aspect > 1.2) camera.setViewOffset(width, height, -width * 0.2, 0, width, height);
      else camera.clearViewOffset();
      camera.updateProjectionMatrix();
      render();
    });
    observer.observe(host);

    // 滾輪與雙指捏合縮放；單指（或滑鼠）左右拖曳轉動視角。
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    const spread = () => {
      const [a, b] = [...pointers.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const onWheel = (event: WheelEvent) => {
      if (!options.current.zoomable) return;
      event.preventDefault();
      setUserZoom((z) => clampZoom(z * Math.exp(event.deltaY * 0.0015)));
    };
    // 按下到放開移動不到 8px 才算點擊，用來點骰子
    let press: { x: number; y: number; moved: number } | null = null;
    const raycaster = new THREE.Raycaster();
    const hitsDie = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const point = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
      raycaster.setFromCamera(point, camera);
      return raycaster.intersectObject(dice, true).length > 0;
    };
    const onHover = (event: PointerEvent) => {
      if (pointers.size || event.pointerType !== 'mouse') return;
      host.style.cursor = options.current.onDieClick && hitsDie(event) ? 'pointer' : '';
    };
    const onDown = (event: PointerEvent) => {
      if (options.current.showcase) return;
      // 只有主要按鍵（滑鼠左鍵、手指、筆）算點擊；右鍵、中鍵不擲骰
      press = pointers.size || event.button !== 0 ? null : { x: event.clientX, y: event.clientY, moved: 0 };
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      host.setPointerCapture?.(event.pointerId);
      pinch = spread();
    };
    const onMove = (event: PointerEvent) => {
      const last = pointers.get(event.pointerId);
      if (!last) return;
      const dx = event.clientX - last.x;
      if (press) press.moved = Math.max(press.moved, Math.hypot(event.clientX - press.x, event.clientY - press.y));
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size >= 2) {
        const now = spread();
        if (pinch && now) setUserZoom((z) => clampZoom(z * pinch / now));
        pinch = now;
      } else if (dx) setAngle((current) => current - dx * 0.008);
    };
    const onUp = (event: PointerEvent) => {
      const click = event.type === 'pointerup' && press && press.moved < 8 && pointers.size === 1;
      pointers.delete(event.pointerId);
      pinch = spread();
      press = null;
      if (click && options.current.onDieClick && hitsDie(event)) options.current.onDieClick();
    };
    host.addEventListener('wheel', onWheel, { passive: false });
    host.addEventListener('pointerdown', onDown);
    host.addEventListener('pointermove', onMove);
    host.addEventListener('pointermove', onHover);
    host.addEventListener('pointerup', onUp);
    host.addEventListener('pointercancel', onUp);
    draw.current();
    return () => {
      looping = false;
      disposed = true;
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
      host.removeEventListener('wheel', onWheel);
      host.removeEventListener('pointerdown', onDown);
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointermove', onHover);
      host.removeEventListener('pointerup', onUp);
      host.removeEventListener('pointercancel', onUp);
      draw.current = null;
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        geometries.add(object.geometry);
        (Array.isArray(object.material) ? object.material : [object.material]).forEach((m) => {
          materials.add(m);
          if ("map" in m && m.map instanceof THREE.Texture && !textures.includes(m.map)) textures.push(m.map);
        });
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      textures.forEach((texture) => texture.dispose());
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      renderer.domElement.removeEventListener('webglcontextrestored', restored);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [layoutKey, animalsKey]);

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
      {!fallback && !showcase && <div className="online-view-controls">
        {/* 窄螢幕只顯示符號（CSS 切換），按鈕名稱一律是中文 */}
        <button type="button" aria-label="向左轉" onClick={() => setAngle((current) => current - 0.45)}><span className="vc-icon" aria-hidden="true">↺</span><span className="vc-text">向左轉</span></button>
        <button type="button" aria-label="拉近" disabled={userZoom <= MIN_ZOOM} onClick={() => setUserZoom((z) => clampZoom(z / 1.2))}><span className="vc-icon" aria-hidden="true">＋</span><span className="vc-text">拉近</span></button>
        <button type="button" aria-label="拉遠" disabled={userZoom >= MAX_ZOOM} onClick={() => setUserZoom((z) => clampZoom(z * 1.2))}><span className="vc-icon" aria-hidden="true">－</span><span className="vc-text">拉遠</span></button>
        <button type="button" aria-label="向右轉" onClick={() => setAngle((current) => current + 0.45)}><span className="vc-icon" aria-hidden="true">↻</span><span className="vc-text">向右轉</span></button>
      </div>}
    </div>
  );
}
