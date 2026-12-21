// ============================================================================
// loader.js · GLB 加载器 + 精致占位模型生成器
//   · loadEntry(entry)      统一入口：有 modelUrl 就加载 .glb，失败/留空自动
//                           降级为占位模型，永不崩溃
//   · 自动归心 / 贴地 / 等比缩放：返回的外层 Group 原点永远在物体脚底中心
//   · 阴影与暖光登记：glow / window / lamp 关键词材质自动进入 glowRegistry
//     供冬季场景统一提亮 emissiveIntensity
// ============================================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { loadImageTexture, makeSignBoard } from './textures.js';

export const glowRegistry = [];          // 暖光材质列表（冬季统一提亮）
const GLOW_RE = /glow|window|lamp/i;
const gltfLoader = new GLTFLoader();

// ---- 材质小助手 --------------------------------------------------------------
function std(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.02, ...opts });
}
function glowMat(color, intensity = 1.2, name = 'glow') {
  const m = new THREE.MeshStandardMaterial({
    color, emissive: new THREE.Color(color), emissiveIntensity: intensity, roughness: 0.5,
  });
  m.name = name;
  return m;
}

const PALETTE = {
  cream: '#F3EAD8', paper: '#FBF6EC', wood: '#C89B6D', woodDark: '#8A6742',
  woodLight: '#E3C9A3', brick: '#B0573F', brickDark: '#8F4432',
  sakura: '#F2B8C6', sakuraDeep: '#E8A2B4', grass: '#A9C98F', grassDark: '#8FB573',
  water: '#A8D8E8', sand: '#EADCB9', roof: '#5B4A3A', red: '#C05B41',
  teal: '#5E8B7E', gold: '#E8B04B', stone: '#CFC4B0',
};

function mesh(geo, material, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, name = '' } = {}) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  if (name) m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
const RB = (w, h, d, r = 0.04) => new RoundedBoxGeometry(w, h, d, 3, r);

// ============================================================================
// 占位模型构建
// ============================================================================
export function buildPlaceholder(entry) {
  const type = entry.placeholderType;
  const builder = PLACEHOLDERS[type];
  const g = new THREE.Group();
  if (!builder) {
    console.info(`[loader] 未知占位类型 "${type}"，使用默认方块`);
    g.add(mesh(RB(1, 1, 1, 0.1), std(PALETTE.stone)));
    return g;
  }
  builder(g, entry);
  return g;
}

const PLACEHOLDERS = {

  // ---- 岛屿底座：圆润岛体 + 浅草坡 + 一角浅蓝水面 ---------------------------
  island(g, entry) {
    const R = entry.radius || 15;
    const pond = entry.pond || { offset: [3.4, 6.2], radius: 3.1 };
    // 岛体（奶油砂岩）
    g.add(mesh(new THREE.CylinderGeometry(R, R * 0.82, 0.9, 64), std(PALETTE.sand), { y: 0.45, name: 'island_base' }));
    // 草坡（略收分，柔和圆角边）
    const grass = mesh(new THREE.CylinderGeometry(R * 0.985, R * 0.995, 0.25, 64), std(PALETTE.grass), { y: 1.02, name: 'island_grass' });
    g.add(grass);
    // 草面边缘圆润倒角圈
    g.add(mesh(new THREE.TorusGeometry(R * 0.985, 0.13, 10, 80), std(PALETTE.grassDark), { y: 1.02, rx: Math.PI / 2 }));
    // 清澈浅蓝水面
    const water = mesh(
      new THREE.CircleGeometry(pond.radius, 48),
      std(PALETTE.water, { roughness: 0.25, metalness: 0.05, name: '' }),
      { x: pond.offset[0], y: 1.16, z: pond.offset[1], rx: -Math.PI / 2, name: 'pond' },
    );
    water.material.name = 'pond_water';
    water.castShadow = false;
    g.add(water);
    // 水边沙滩圈
    g.add(mesh(new THREE.RingGeometry(pond.radius, pond.radius + 0.5, 48), std(PALETTE.sand), { x: pond.offset[0], y: 1.155, z: pond.offset[1], rx: -Math.PI / 2 }));
    // 点缀圆石
    const stoneGeo = new THREE.SphereGeometry(0.22, 12, 10);
    [[-5.5, 8.6, 0.26], [8.8, -3.4, 0.2], [-8.2, -5.6, 0.3], [1.8, -6.8, 0.18]].forEach(([sx, sz, s], i) => {
      g.add(mesh(stoneGeo, std(PALETTE.stone), { x: sx, y: 1.1, z: sz, ry: i, name: 'stone' })).children;
      g.children[g.children.length - 1].scale.setScalar(s / 0.22);
    });
  },

  // ---- 火车头（+Z 为车头朝向） ------------------------------------------------
  loco(g) {
    const body = std(PALETTE.red, { roughness: 0.6 });
    const dark = std(PALETTE.roof, { roughness: 0.7 });
    g.add(mesh(RB(0.5, 0.34, 1.0, 0.06), body, { y: 0.34, name: 'loco_body' }));
    g.add(mesh(RB(0.46, 0.4, 0.34, 0.05), body, { y: 0.68, z: -0.3, name: 'loco_cab' }));
    g.add(mesh(RB(0.52, 0.06, 0.42, 0.03), dark, { y: 0.9, z: -0.3, name: 'loco_roof' }));
    // 烟囱
    g.add(mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.22, 14), dark, { y: 0.6, z: 0.33, name: 'loco_chimney' }));
    g.add(mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.05, 14), dark, { y: 0.72, z: 0.33 }));
    // 暖光车头灯
    g.add(mesh(new THREE.SphereGeometry(0.055, 14, 12), glowMat('#FFD98A', 1.4, 'lamp_head'), { y: 0.42, z: 0.52, name: 'lamp_head' }));
    // 排障器
    g.add(mesh(RB(0.44, 0.1, 0.12, 0.02), dark, { y: 0.16, z: 0.52, rx: 0.35 }));
    // 车轮
    const wheel = new THREE.CylinderGeometry(0.11, 0.11, 0.06, 16);
    [[0.26, 0.3], [-0.26, 0.3], [0.26, -0.3], [-0.26, -0.3]].forEach(([wx, wz]) => {
      g.add(mesh(wheel, dark, { x: wx, y: 0.11, z: wz, rz: Math.PI / 2, name: 'wheel' }));
    });
    // 驾驶室小窗
    g.add(mesh(RB(0.2, 0.14, 0.02, 0.01), glowMat('#FFE9B8', 0.9, 'window_cab'), { y: 0.7, z: -0.12, name: 'window_cab' }));
  },

  // ---- 车厢（暖色发光小窗） ----------------------------------------------------
  car(g) {
    g.add(mesh(RB(0.5, 0.38, 0.9, 0.06), std(PALETTE.teal, { roughness: 0.6 }), { y: 0.36, name: 'car_body' }));
    g.add(mesh(RB(0.54, 0.07, 0.94, 0.03), std(PALETTE.cream), { y: 0.58, name: 'car_roof' }));
    const winGeo = RB(0.02, 0.13, 0.16, 0.01);
    [-0.25, 0, 0.25].forEach((wz) => {
      g.add(mesh(winGeo, glowMat('#FFD98A', 1.1, 'window_car'), { x: 0.25, y: 0.38, z: wz, name: 'window_car' }));
      g.add(mesh(winGeo, glowMat('#FFD98A', 1.1, 'window_car'), { x: -0.25, y: 0.38, z: wz, name: 'window_car' }));
    });
    const wheel = new THREE.CylinderGeometry(0.1, 0.1, 0.06, 16);
    const dark = std(PALETTE.roof);
    [[0.26, 0.28], [-0.26, 0.28], [0.26, -0.28], [-0.26, -0.28]].forEach(([wx, wz]) => {
      g.add(mesh(wheel, dark, { x: wx, y: 0.1, z: wz, rz: Math.PI / 2, name: 'wheel' }));
    });
  },

  // ---- 01 春 · 木质樱花站台 + 展示画架 / 海报立牌 ------------------------------
  station_poster(g) {
    // 站台木地板
    g.add(mesh(RB(2.6, 0.18, 1.9, 0.06), std(PALETTE.woodLight), { y: 0.09, name: 'deck' }));
    // 双柱 + 樱粉小顶棚
    const post = new THREE.CylinderGeometry(0.05, 0.06, 1.5, 10);
    g.add(mesh(post, std(PALETTE.woodDark), { x: -0.95, y: 0.85, z: -0.6 }));
    g.add(mesh(post, std(PALETTE.woodDark), { x: 0.95, y: 0.85, z: -0.6 }));
    g.add(mesh(RB(2.4, 0.08, 1.1, 0.03), std(PALETTE.sakura), { y: 1.64, z: -0.55, rx: 0.08, name: 'canopy' }));
    g.add(mesh(RB(2.44, 0.05, 0.2, 0.02), std(PALETTE.sakuraDeep), { y: 1.56, z: -0.06, name: 'canopy_lip' }));
    // 海报立牌（带占位贴图）
    const boardTex = loadImageTexture('', { badge: '01', title: '海报设计', subtitle: 'Posters & Graphic', accent: '#E8A2B4', footer: 'POSTER A · 待替换' });
    const board = makeSignBoard({ width: 0.85, height: 1.1, texture: boardTex, frameColor: PALETTE.woodDark });
    board.position.set(-0.62, 0.86, 0.25); board.rotation.y = 0.22;
    g.add(board);
    // 展示画架（三腿 + 画板）
    const leg = new THREE.CylinderGeometry(0.022, 0.028, 1.15, 8);
    g.add(mesh(leg, std(PALETTE.wood), { x: 0.62, y: 0.56, z: 0.42, rz: 0.16 }));
    g.add(mesh(leg, std(PALETTE.wood), { x: 0.98, y: 0.56, z: 0.42, rz: -0.16 }));
    g.add(mesh(leg, std(PALETTE.wood), { x: 0.8, y: 0.56, z: 0.18, rx: -0.3 }));
    const easelTex = loadImageTexture('', { badge: '01', title: '画架海报', subtitle: 'Easel Board', accent: '#D98E9B', footer: 'EASEL · 待替换' });
    const easel = makeSignBoard({ width: 0.62, height: 0.82, depth: 0.04, texture: easelTex, frameColor: PALETTE.wood });
    easel.position.set(0.8, 0.78, 0.36); easel.rotation.x = -0.12; easel.rotation.y = -0.28;
    g.add(easel);
    // 小横幅
    g.add(mesh(RB(1.5, 0.22, 0.04, 0.02), std(PALETTE.paper), { y: 1.34, z: -0.52, name: 'banner' }));
  },

  // ---- 02 夏 · 海边木栈桥 + 复古街机亭 + 沙滩躺椅 ------------------------------
  station_game(g) {
    // 木栈桥平台 + 支柱
    g.add(mesh(RB(2.8, 0.14, 2.0, 0.04), std(PALETTE.wood), { y: 0.3, name: 'pier' }));
    const pile = new THREE.CylinderGeometry(0.055, 0.065, 0.5, 8);
    [[-1.2, -0.8], [1.2, -0.8], [-1.2, 0.8], [1.2, 0.8]].forEach(([px, pz]) => {
      g.add(mesh(pile, std(PALETTE.woodDark), { x: px, y: 0.05, z: pz }));
    });
    // 复古街机亭
    g.add(mesh(RB(0.85, 1.35, 0.7, 0.05), std(PALETTE.teal), { x: -0.7, y: 1.05, z: -0.45, name: 'arcade' }));
    g.add(mesh(RB(0.95, 0.16, 0.8, 0.04), std(PALETTE.red), { x: -0.7, y: 1.8, z: -0.45, name: 'arcade_top' }));
    const screenTex = loadImageTexture('', { width: 512, height: 384, badge: '02', title: '游戏作品', subtitle: 'Game Design', accent: '#5E8B7E', footer: 'ARCADE · 待替换' });
    const screen = makeSignBoard({ width: 0.6, height: 0.45, depth: 0.03, texture: screenTex, frameColor: '#3E5F56', emissive: 0.9 });
    screen.position.set(-0.7, 1.28, -0.09); screen.rotation.x = -0.1;
    g.add(screen);
    g.add(mesh(RB(0.6, 0.1, 0.3, 0.03), std(PALETTE.red), { x: -0.7, y: 0.85, z: -0.02, rx: 0.25, name: 'controls_deck' }));
    // 沙滩躺椅 ×2
    const chair = (x, z, ry) => {
      const c = new THREE.Group();
      c.add(mesh(RB(0.45, 0.05, 0.9, 0.02), std(PALETTE.cream), { y: 0.28, rx: -0.12 }));
      c.add(mesh(RB(0.45, 0.05, 0.5, 0.02), std(PALETTE.cream), { y: 0.5, z: -0.5, rx: -0.9 }));
      c.add(mesh(RB(0.42, 0.24, 0.05, 0.01), std(PALETTE.woodDark), { y: 0.13, z: 0.32 }));
      c.add(mesh(RB(0.42, 0.24, 0.05, 0.01), std(PALETTE.woodDark), { y: 0.13, z: -0.32 }));
      c.position.set(x, 0.1, z); c.rotation.y = ry;
      g.add(c);
    };
    chair(0.75, 0.45, -0.5);
    chair(1.35, 0.1, -1.1);
    // 小遮阳伞
    g.add(mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.3, 8), std(PALETTE.woodDark), { x: 1.1, y: 0.85, z: 0.85 }));
    g.add(mesh(new THREE.ConeGeometry(0.62, 0.3, 12), std(PALETTE.sakura), { x: 1.1, y: 1.55, z: 0.85, name: 'umbrella' }));
  },

  // ---- 03 秋 · 极简木框玻璃工作室 + 长椅 ---------------------------------------
  station_uiux(g) {
    g.add(mesh(RB(2.7, 0.16, 1.9, 0.05), std(PALETTE.stone), { y: 0.08, name: 'slab' }));
    // 木框
    const frame = std(PALETTE.woodDark);
    const post = RB(0.07, 1.5, 0.07, 0.02);
    [[-0.85, -0.55], [0.85, -0.55], [-0.85, 0.55], [0.85, 0.55]].forEach(([px, pz]) => {
      g.add(mesh(post, frame, { x: px, y: 0.9, z: pz }));
    });
    g.add(mesh(RB(1.9, 0.07, 0.07, 0.02), frame, { y: 1.66, z: -0.55 }));
    g.add(mesh(RB(1.9, 0.07, 0.07, 0.02), frame, { y: 1.66, z: 0.55 }));
    g.add(mesh(RB(0.07, 0.07, 1.17, 0.02), frame, { x: -0.85, y: 1.66 }));
    g.add(mesh(RB(0.07, 0.07, 1.17, 0.02), frame, { x: 0.85, y: 1.66 }));
    // 平屋顶
    g.add(mesh(RB(2.05, 0.09, 1.35, 0.03), std(PALETTE.cream), { y: 1.74, name: 'roof' }));
    // 玻璃墙
    const glass = new THREE.MeshStandardMaterial({
      color: '#DDEAEA', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.32,
    });
    const wallN = mesh(new THREE.PlaneGeometry(1.7, 1.45), glass, { y: 0.9, z: -0.55, name: 'glass' });
    wallN.material.side = THREE.DoubleSide; wallN.castShadow = false;
    g.add(wallN);
    // 内部发光工作台屏幕
    g.add(mesh(RB(0.9, 0.05, 0.45, 0.02), std(PALETTE.woodLight), { y: 0.62, z: -0.25, name: 'desk' }));
    const uiTex = loadImageTexture('', { width: 512, height: 384, badge: '03', title: 'UI/UX 设计', subtitle: 'Interface', accent: '#D97F3E', footer: 'STUDIO · 待替换' });
    const uiScreen = makeSignBoard({ width: 0.66, height: 0.42, depth: 0.03, texture: uiTex, frameColor: '#6B5640', emissive: 0.8 });
    uiScreen.position.set(0, 0.95, -0.32);
    g.add(uiScreen);
    // 长椅
    g.add(mesh(RB(1.3, 0.07, 0.4, 0.02), std(PALETTE.wood), { x: 0.1, y: 0.42, z: 1.05, name: 'bench_seat' }));
    g.add(mesh(RB(0.07, 0.34, 0.36, 0.02), frame, { x: -0.45, y: 0.22, z: 1.05 }));
    g.add(mesh(RB(0.07, 0.34, 0.36, 0.02), frame, { x: 0.65, y: 0.22, z: 1.05 }));
  },

  // ---- 04 冬 · 红砖校园钟楼 + 暖光复古路灯 --------------------------------------
  station_edu(g) {
    g.add(mesh(RB(2.4, 0.18, 1.8, 0.05), std(PALETTE.stone), { y: 0.09, name: 'yard' }));
    // 红砖塔身
    g.add(mesh(RB(0.85, 2.1, 0.85, 0.04), std(PALETTE.brick), { y: 1.2, z: -0.3, name: 'tower' }));
    g.add(mesh(RB(0.95, 0.14, 0.95, 0.03), std(PALETTE.brickDark), { y: 2.3, z: -0.3 }));
    // 钟面（白盘 + 指针，白色自发光便于冬季识别）
    const face = mesh(new THREE.CircleGeometry(0.26, 32), glowMat('#FFF6E0', 0.55, 'glow_clock'), { y: 1.86, z: 0.135, name: 'glow_clock' });
    face.castShadow = false;
    g.add(face);
    g.add(mesh(RB(0.035, 0.2, 0.01, 0.005), std(PALETTE.roof), { y: 1.9, z: 0.145 }));
    g.add(mesh(RB(0.16, 0.035, 0.01, 0.005), std(PALETTE.roof), { y: 1.86, z: 0.145 }));
    // 尖顶
    g.add(mesh(new THREE.ConeGeometry(0.62, 0.55, 4), std(PALETTE.roof), { y: 2.65, z: -0.3, ry: Math.PI / 4, name: 'spire' }));
    // 暖光复古路灯 ×2
    const lampPost = (x, z) => {
      const p = new THREE.Group();
      p.add(mesh(new THREE.CylinderGeometry(0.03, 0.045, 1.45, 10), std('#4A4038'), { y: 0.72 }));
      p.add(mesh(new THREE.SphereGeometry(0.1, 14, 12), glowMat('#FFD98A', 1.6, 'lamp_street'), { y: 1.5, name: 'lamp_street' }));
      p.add(mesh(new THREE.ConeGeometry(0.14, 0.12, 10), std('#4A4038'), { y: 1.63 }));
      p.position.set(x, 0.18, z);
      g.add(p);
    };
    lampPost(-0.95, 0.55);
    lampPost(0.95, 0.55);
    // 门
    g.add(mesh(RB(0.34, 0.6, 0.05, 0.02), std(PALETTE.woodDark), { y: 0.48, z: 0.14, name: 'door' }));
  },

  // ---- 05 冬 · 雪夜小木屋 + 圆顶天文台 + 发光控制台 ------------------------------
  station_python(g) {
    g.add(mesh(RB(2.6, 0.16, 1.9, 0.05), std('#E8EEF2'), { y: 0.08, name: 'snow_pad' }));
    // 小木屋
    g.add(mesh(RB(1.15, 0.85, 0.95, 0.04), std(PALETTE.wood), { x: -0.55, y: 0.58, z: -0.25, name: 'cabin' }));
    const roofL = mesh(RB(1.3, 0.08, 0.62, 0.02), std(PALETTE.roof), { x: -0.55, y: 1.12, z: -0.47, rx: 0.5 });
    const roofR = mesh(RB(1.3, 0.08, 0.62, 0.02), std(PALETTE.roof), { x: -0.55, y: 1.12, z: -0.03, rx: -0.5 });
    g.add(roofL, roofR);
    // 屋顶积雪
    g.add(mesh(RB(1.32, 0.06, 0.6, 0.03), std('#F4F8FA'), { x: -0.55, y: 1.19, z: -0.5, rx: 0.5, name: 'snow_roof' }));
    g.add(mesh(RB(1.32, 0.06, 0.6, 0.03), std('#F4F8FA'), { x: -0.55, y: 1.19, z: 0.0, rx: -0.5, name: 'snow_roof' }));
    // 暖黄窗
    g.add(mesh(RB(0.26, 0.26, 0.03, 0.01), glowMat('#FFD98A', 1.5, 'window_cabin'), { x: -0.32, y: 0.62, z: 0.24, name: 'window_cabin' }));
    g.add(mesh(RB(0.03, 0.26, 0.26, 0.01), glowMat('#FFD98A', 1.5, 'window_cabin'), { x: 0.035, y: 0.62, z: -0.25, name: 'window_cabin' }));
    // 圆顶天文台
    g.add(mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.75, 20), std(PALETTE.cream), { x: 0.75, y: 0.53, z: -0.35, name: 'observatory' }));
    const dome = mesh(new THREE.SphereGeometry(0.44, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), std(PALETTE.teal), { x: 0.75, y: 0.9, z: -0.35, name: 'dome' });
    g.add(dome);
    g.add(mesh(RB(0.1, 0.1, 0.5, 0.02), std(PALETTE.roof), { x: 0.75, y: 1.15, z: -0.2, rx: -0.5, name: 'telescope' }));
    // 发光控制台屏幕
    const consoleTex = loadImageTexture('', { width: 512, height: 384, badge: '05', title: 'Python GUI', subtitle: 'Streamlit Apps', accent: '#7E93B8', footer: 'CONSOLE · 待替换' });
    const consoleScreen = makeSignBoard({ width: 0.72, height: 0.48, depth: 0.04, texture: consoleTex, frameColor: '#54627A', emissive: 1.0 });
    consoleScreen.position.set(0.45, 0.72, 0.62); consoleScreen.rotation.x = -0.28; consoleScreen.rotation.y = -0.35;
    g.add(consoleScreen);
    g.add(mesh(RB(0.85, 0.34, 0.5, 0.03), std('#8B99AC'), { x: 0.45, y: 0.33, z: 0.6, ry: -0.35, name: 'console_desk' }));
  },

  // ---- 植被 ------------------------------------------------------------------
  tree_sakura(g, entry) {
    const tint = entry.tint || '#F4BFCB';
    g.add(mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.9, 8), std(PALETTE.woodDark), { y: 0.45, name: 'trunk' }));
    const blob = new THREE.IcosahedronGeometry(0.42, 1);
    g.add(mesh(blob, std(tint, { roughness: 0.95 }), { y: 1.15, name: 'crown' }));
    g.add(mesh(blob, std('#F7CDD6', { roughness: 0.95 }), { x: 0.3, y: 0.95, z: 0.12 }));
    g.add(mesh(blob, std(tint, { roughness: 0.95 }), { x: -0.28, y: 1.0, z: -0.15 }));
    g.children[1].scale.setScalar(1.15);
    g.children[2].scale.setScalar(0.7);
    g.children[3].scale.setScalar(0.65);
  },

  tree_palm(g) {
    const trunk = mesh(new THREE.CylinderGeometry(0.06, 0.1, 1.5, 8), std('#B08A5E'), { y: 0.75, rz: 0.08, name: 'trunk' });
    g.add(trunk);
    const leafGeo = new THREE.ConeGeometry(0.16, 1.1, 6);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const leaf = mesh(leafGeo, std('#7FB069', { roughness: 0.9 }), {
        x: 0.12 + Math.cos(a) * 0.42, y: 1.62, z: Math.sin(a) * 0.42,
        rz: Math.cos(a) * 1.25, rx: -Math.sin(a) * 1.25, name: 'palm_leaf',
      });
      leaf.scale.set(1, 1, 0.35);
      g.add(leaf);
    }
    g.add(mesh(new THREE.SphereGeometry(0.09, 10, 8), std('#8A6742'), { x: 0.1, y: 1.52, z: 0.06, name: 'coconut' }));
  },

  tree_autumn(g, entry) {
    const tint = entry.tint || '#E8B04B';
    g.add(mesh(new THREE.CylinderGeometry(0.07, 0.12, 0.95, 8), std(PALETTE.woodDark), { y: 0.48, name: 'trunk' }));
    const blob = new THREE.IcosahedronGeometry(0.4, 1);
    const c1 = mesh(blob, std(tint, { roughness: 0.95 }), { y: 1.2, name: 'crown' });
    c1.scale.setScalar(1.2);
    const c2 = mesh(blob, std('#D97F3E', { roughness: 0.95 }), { x: 0.3, y: 0.98, z: 0.1 });
    c2.scale.setScalar(0.7);
    const c3 = mesh(blob, std(tint, { roughness: 0.95 }), { x: -0.26, y: 1.02, z: -0.12 });
    c3.scale.setScalar(0.62);
    g.add(c1, c2, c3);
  },

  tree_pine_snow(g) {
    g.add(mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.5, 8), std(PALETTE.woodDark), { y: 0.25, name: 'trunk' }));
    const green = std('#6E8B67', { roughness: 0.95 });
    const snow = std('#F4F8FA', { roughness: 0.9 });
    const tiers = [[0.5, 0.62, 0.75], [0.38, 0.5, 1.18], [0.26, 0.42, 1.56]];
    tiers.forEach(([r, h, y]) => {
      g.add(mesh(new THREE.ConeGeometry(r, h, 10), green, { y, name: 'pine' }));
      g.add(mesh(new THREE.ConeGeometry(r * 0.72, h * 0.4, 10), snow, { y: y + h * 0.3, name: 'snow_cap' }));
    });
  },
};

// ============================================================================
// 暖光登记：网格名或材质名命中 glow / window / lamp 关键词 → 进入 glowRegistry
// ============================================================================
function registerShadowsAndGlow(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => {
      if (!m) return;
      if (GLOW_RE.test(o.name) || GLOW_RE.test(m.name)) {
        if (m.emissiveIntensity === undefined) m.emissiveIntensity = 1;
        if (m.userData.baseEmissive === undefined) m.userData.baseEmissive = m.emissiveIntensity;
        if (!glowRegistry.includes(m)) glowRegistry.push(m);
      }
    });
  });
}

// ============================================================================
// 自动归心 / 贴地 / 等比缩放
//   返回外层 Group：内部模型缩放至 targetHeight * scaleMultiplier，
//   min.y 对齐 Group 的 y=0，水平中心对齐 (0,0)，再叠加 yOffset。
// ============================================================================
function normalizeInto(entry, inner) {
  const outer = new THREE.Group();
  outer.name = `entry_${entry.id}`;
  outer.userData.entryId = entry.id;

  const box = new THREE.Box3().setFromObject(inner);
  const size = box.getSize(new THREE.Vector3());
  const target = (entry.targetHeight || size.y || 1) * (entry.scaleMultiplier ?? 1);
  const s = size.y > 0 ? target / size.y : 1;
  inner.scale.setScalar(s);

  const box2 = new THREE.Box3().setFromObject(inner);
  const center = box2.getCenter(new THREE.Vector3());
  inner.position.x -= center.x;
  inner.position.z -= center.z;
  inner.position.y -= box2.min.y;
  inner.position.y += entry.yOffset || 0;

  // 列车朝向修正：把模型“车头”轴转到本地 +Z
  if (entry.forwardAxis && entry.forwardAxis !== '+Z') {
    const rot = { '-Z': Math.PI, '+X': Math.PI / 2, '-X': -Math.PI / 2 }[entry.forwardAxis] || 0;
    inner.rotation.y += rot;
  }

  outer.add(inner);
  outer.userData.inner = inner;
  return outer;
}

// ============================================================================
// 统一入口：加载 .glb（失败降级占位），返回外层 Group
// ============================================================================
export async function loadEntry(entry) {
  let inner = null;
  if (entry.modelUrl) {
    try {
      const gltf = await gltfLoader.loadAsync(entry.modelUrl);
      inner = gltf.scene;
    } catch {
      console.info(`[loader] ${entry.id} 模型加载失败，使用占位模型: ${entry.modelUrl}`);
    }
  }
  if (!inner) inner = buildPlaceholder(entry);
  registerShadowsAndGlow(inner);
  return normalizeInto(entry, inner);
}

// 重新按 entry 参数归一化（调试面板实时改 targetHeight / scaleMultiplier / yOffset 用）
export function renormalize(outer, entry) {
  const inner = outer.userData.inner;
  if (!inner) return;
  inner.position.set(0, 0, 0);
  inner.scale.setScalar(1);
  const box = new THREE.Box3().setFromObject(inner);
  const size = box.getSize(new THREE.Vector3());
  const target = (entry.targetHeight || size.y || 1) * (entry.scaleMultiplier ?? 1);
  const s = size.y > 0 ? target / size.y : 1;
  inner.scale.setScalar(s);
  const box2 = new THREE.Box3().setFromObject(inner);
  const center = box2.getCenter(new THREE.Vector3());
  inner.position.x -= center.x;
  inner.position.z -= center.z;
  inner.position.y -= box2.min.y;
  inner.position.y += entry.yOffset || 0;
}
