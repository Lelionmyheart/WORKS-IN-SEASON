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
import { makeQuadrantTextures, makeSkirtTexture, makePondTexture } from './ground.js';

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

  // ---- 岛屿底座：暖陶土岛体 + 波浪过渡四象限地表 + 岛心浅湖湾 ------------------
  island(g, entry) {
    const R = entry.radius || 18;
    const pond = entry.pond || { offset: [1.4, 0.8], radius: 2.6 };
    // 岛体：三层土层向下收分（表土 → 深土 → 岩层），给岛屿厚度与漂浮小岛的体积感，
    // 不再是薄薄一张椭圆碟。总高约 2.0，与 config.island.targetHeight 保持一致，
    // 归一化缩放 ≈1，半径不被缩掉；草面高度由 main.js 实测，站点/轨道自动对齐。
    g.add(mesh(new THREE.CylinderGeometry(R, R * 0.88, 0.95, 96), std('#D9BE9C'), { y: 0.475, name: 'island_base' }));
    g.add(mesh(new THREE.CylinderGeometry(R * 0.88, R * 0.76, 0.38, 96), std('#BE9868'), { y: -0.19, name: 'island_soil' }));
    g.add(mesh(new THREE.CylinderGeometry(R * 0.76, R * 0.52, 0.42, 96), std('#9E7A52'), { y: -0.59, name: 'island_rock' }));
    // 草面基层（中性米色，承载四季地表贴图圆盘）
    const grass = mesh(new THREE.CylinderGeometry(R * 0.985, R * 0.995, 0.25, 96), std('#E7DFC9'), { y: 1.02, name: 'island_grass' });
    g.add(grass);
    // 裙边：沿圆周随季节角度平滑渐变（春花边 / 夏草边 / 秋落叶边 / 冬积雪垂边）
    const skirt = mesh(
      new THREE.CylinderGeometry(R * 0.99, R * 0.982, 0.34, 128, 1, true),
      new THREE.MeshStandardMaterial({ map: makeSkirtTexture(entry.quadrants), roughness: 0.92 }),
      { y: 1.0, name: 'island_skirt' },
    );
    skirt.castShadow = false;
    g.add(skirt);
    // 四季地表：2048² CanvasTexture + bumpMap，波浪扰动边界 + 宽羽化融合
    const { map, bump } = makeQuadrantTextures(2048, entry.quadrants);
    const ground = mesh(
      new THREE.CircleGeometry(R * 0.975, 128),
      new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 0.035, roughness: 0.95 }),
      { y: 1.149, rx: -Math.PI / 2, name: 'quadrant_ground' },
    );
    ground.castShadow = false;
    g.add(ground);
    // 岛心浅湖湾：浅沙湾底 + 半透明渐变水面 + 涟漪环 + 卵石镶边
    const [px, pz] = pond.offset;
    g.add(mesh(
      new THREE.CircleGeometry(pond.radius + 0.55, 48),
      std('#EBDDBD', { roughness: 0.95 }),
      { x: px, y: 1.152, z: pz, rx: -Math.PI / 2, name: 'pond_sand' },
    ));
    const water = mesh(
      new THREE.CircleGeometry(pond.radius, 48),
      new THREE.MeshStandardMaterial({ map: makePondTexture(), transparent: true, opacity: 0.92, roughness: 0.18, metalness: 0.05 }),
      { x: px, y: 1.162, z: pz, rx: -Math.PI / 2, name: 'pond' },
    );
    water.castShadow = false;
    g.add(water);
    // 涟漪环 ×2（main.js 每帧缩放呼吸）
    for (let i = 0; i < 2; i++) {
      const ring = mesh(
        new THREE.TorusGeometry(pond.radius * 0.62, 0.022, 6, 48),
        new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.28 }),
        { x: px, y: 1.168, z: pz, rx: Math.PI / 2, name: 'pond_ripple' },
      );
      ring.castShadow = false;
      g.add(ring);
    }
    // 圆润小卵石镶边
    const pebbleGeo = new THREE.SphereGeometry(0.09, 8, 6);
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      const pr = pond.radius + 0.3 + Math.sin(i * 2.7) * 0.1;
      const p = mesh(pebbleGeo, std(i % 3 ? '#D9CDB4' : '#C9BFA8', { roughness: 0.9 }), { x: px + Math.cos(a) * pr, y: 1.16, z: pz + Math.sin(a) * pr, ry: a });
      p.scale.set(0.8 + (i % 4) * 0.18, 0.55, 0.8 + ((i + 2) % 3) * 0.2);
      g.add(p);
    }
    // 点缀圆石（全部位于轨道净空区以内、湖湾之外）
    const stoneGeo = new THREE.SphereGeometry(0.22, 12, 10);
    [[-4.2, 7.2, 0.26], [7.8, -3.0, 0.2], [-7.2, -4.9, 0.3], [1.9, -6.9, 0.18]].forEach(([sx, sz, s], i) => {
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

  // ---- 01 春 · 简约喷泉（#EDB3D0 花簇点缀 + 活水水面/水柱/涟漪） -----------------
  fountain(g) {
    // 清澈浅蓝活水材质（微透明带光泽）
    const waterMat = (op = 0.92) => new THREE.MeshStandardMaterial({
      color: '#7EC8E3', transparent: true, opacity: op, roughness: 0.12, metalness: 0.08,
    });
    // 广场浅石圆盘
    g.add(mesh(new THREE.CylinderGeometry(1.5, 1.55, 0.12, 40), std('#EAE0CC'), { y: 0.06, name: 'plaza' }));
    // 下层水池（双层圆润浅石色）
    g.add(mesh(new THREE.CylinderGeometry(1.02, 1.08, 0.3, 36), std('#F0E8D8'), { y: 0.27, name: 'fountain_basin' }));
    g.add(mesh(new THREE.TorusGeometry(1.02, 0.06, 10, 40), std('#E4D9C2'), { y: 0.43, rx: Math.PI / 2 }));
    // 池内清澈浅蓝水面（高于池底顶面 0.42、低于池沿，不被池体遮挡）
    const water = mesh(new THREE.CircleGeometry(0.94, 36), waterMat(), { y: 0.45, rx: -Math.PI / 2, name: 'fountain_water' });
    water.castShadow = false;
    g.add(water);
    // 下层水面同心涟漪环 ×2（main.js 每帧缩放呼吸）
    for (let i = 0; i < 2; i++) {
      const ring = mesh(
        new THREE.TorusGeometry(0.52, 0.014, 6, 36),
        new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.3 }),
        { y: 0.455, rx: Math.PI / 2, name: 'pond_ripple' },
      );
      ring.castShadow = false;
      g.add(ring);
    }
    // 中央立柱 + 上层小水池
    g.add(mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.55, 14), std('#F0E8D8'), { y: 0.62 }));
    g.add(mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.14, 24), std('#F0E8D8'), { y: 0.94, name: 'fountain_tier' }));
    g.add(mesh(new THREE.TorusGeometry(0.42, 0.04, 8, 28), std('#E4D9C2'), { y: 1.01, rx: Math.PI / 2 }));
    // 上层水面须高于上层圆盘顶面（y=1.01）才可见，低于盘沿顶（y≈1.05）
    const water2 = mesh(new THREE.CircleGeometry(0.375, 24), waterMat(), { y: 1.022, rx: -Math.PI / 2, name: 'fountain_water' });
    water2.castShadow = false;
    g.add(water2);
    // 顶部小涌泉珠 + 中央细水柱
    g.add(mesh(new THREE.SphereGeometry(0.07, 12, 10), waterMat(0.95), { y: 1.08, name: 'fountain_water' }));
    const jet = mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.22, 8), waterMat(0.7), { y: 1.06, name: 'fountain_water' });
    jet.castShadow = false;
    g.add(jet);
    // 四道等角度对称水弧：以喷泉中心轴为对称中心均匀分布，任何视角都对称。
    // 起始角 45° 对角分布（叠加站点组 45° 旋转后朝向世界坐标轴向），
    // 与全景/春站镜头视轴错开约 45°，避免一条水弧正对镜头遮住中心。
    // 轨迹在上层圆盘边缘（r≈0.46、盘沿顶 y≈1.05）上方 y≈1.25 处通过，
    // 不穿圆盘/立柱/池沿；落点 r=0.75 在下层水面（r=0.94）范围内。
    const arcProfile = [
      [0.03, 1.14], [0.18, 1.32], [0.38, 1.34],
      [0.55, 1.18], [0.68, 0.85], [0.75, 0.45],
    ];
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i / 4) * Math.PI * 2;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const arcCurve = new THREE.CatmullRomCurve3(
        arcProfile.map(([r, y]) => new THREE.Vector3(dx * r, y, dz * r)),
      );
      const arc = mesh(new THREE.TubeGeometry(arcCurve, 24, 0.016, 6, false), waterMat(0.6), { name: 'fountain_water' });
      arc.castShadow = false;
      g.add(arc);
      // 落点小涟漪环，标示水弧落入水面
      const splash = mesh(
        new THREE.TorusGeometry(0.055, 0.008, 6, 20),
        new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.35 }),
        { x: dx * 0.75, y: 0.455, z: dz * 0.75, rx: Math.PI / 2, name: 'fountain_water' },
      );
      splash.castShadow = false;
      g.add(splash);
    }
    // 池边柔和粉色花簇（呼应 #EDB3D0）
    const bloom = new THREE.IcosahedronGeometry(0.09, 1);
    [[1.25, 0.35], [-0.4, 1.3], [-1.28, -0.3], [0.35, -1.32]].forEach(([fx, fz], i) => {
      const b = mesh(bloom, std(i % 2 ? '#F2C4DC' : '#EDB3D0', { roughness: 0.95 }), { x: fx, y: 0.16, z: fz, name: 'flower' });
      b.scale.set(1.3, 0.8, 1.3);
      g.add(b);
      g.add(mesh(new THREE.IcosahedronGeometry(0.05, 1), std('#8FB573'), { x: fx * 1.12, y: 0.12, z: fz * 1.12, name: 'shrub' }));
    });
  },

  // ---- 02 夏 · 茂盛大树（#9AD375 明暗绿阶 + 小木凳） ---------------------------
  big_tree(g) {
    // 小草坪丘
    const mound = mesh(new THREE.CylinderGeometry(1.6, 1.75, 0.16, 36), std('#A9D68A'), { y: 0.08, name: 'mound' });
    g.add(mound);
    // 连续微弯树干（一整根渐细圆柱，无任何接缝）
    g.add(mesh(
      new THREE.CylinderGeometry(0.1, 0.2, Math.hypot(0.2, 1.8), 12),
      std('#8A6742'),
      { x: 0.1, y: 1.0, rz: Math.atan2(0.2, 1.8), name: 'trunk' },
    ));
    // 多层次饱满树冠（明暗绿阶）
    const crown = new THREE.Group();
    crown.name = 'bigtree_crown';
    const blob = new THREE.IcosahedronGeometry(0.55, 1);
    const layers = [
      [0.2, 2.3, 0, 1.5, '#9AD375'],
      [0.9, 2.15, 0.35, 1.0, '#8AC565'],
      [-0.75, 2.2, 0.3, 0.95, '#A9DE85'],
      [0.1, 2.25, -0.75, 1.05, '#7CB85A'],
      [-0.35, 2.9, -0.15, 0.9, '#B8E39A'],
      [0.55, 2.85, 0.55, 0.7, '#9AD375'],
    ];
    layers.forEach(([x, y, z, s, c]) => {
      const b = new THREE.Mesh(blob, std(c, { roughness: 0.95 }));
      b.position.set(x, y, z);
      b.scale.setScalar(s);
      b.castShadow = b.receiveShadow = true;
      crown.add(b);
    });
    g.add(crown);
    // 小木凳（凳板 + 对齐两端下方、贴齐草丘顶的支撑腿）
    const bench = new THREE.Group();
    bench.position.set(-1.0, 0, 0.75);
    bench.rotation.y = 0.5;
    bench.add(mesh(RB(0.7, 0.06, 0.28, 0.02), std(PALETTE.wood), { y: 0.32, name: 'bench' }));
    [-0.28, 0.28].forEach((lx) => {
      bench.add(mesh(RB(0.05, 0.14, 0.24, 0.01), std(PALETTE.woodDark), { x: lx, y: 0.23 }));
    });
    g.add(bench);
    // 圆石点缀
    g.add(mesh(new THREE.SphereGeometry(0.14, 12, 10), std(PALETTE.stone), { x: 1.15, y: 0.2, z: -0.6, name: 'stone' }));
    g.add(mesh(new THREE.SphereGeometry(0.1, 12, 10), std(PALETTE.stone), { x: 1.35, y: 0.18, z: -0.35, name: 'stone' }));
  },

  // ---- 03 秋 · 丰收的农田（梯田麦浪 + 栅栏南瓜干草卷） ---------------------------
  farmland(g) {
    // 错落梯田底座（两层暖土色）
    g.add(mesh(RB(2.6, 0.22, 1.7, 0.05), std('#D9B77C'), { y: 0.11, name: 'terrace' }));
    g.add(mesh(RB(1.9, 0.2, 1.25, 0.05), std('#CEA767'), { x: -0.2, y: 0.31, z: -0.15, name: 'terrace' }));
    // 金黄麦浪（几排饱满的庄稼行，暖杏橘渐变）
    const wheatGeo = new THREE.SphereGeometry(0.09, 8, 8);
    const wheatColors = ['#E9B04B', '#E9A763', '#DF9A4E'];
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 7; i++) {
        const w = mesh(
          wheatGeo,
          std(wheatColors[(row + i) % 3], { roughness: 0.95 }),
          { x: -0.95 + i * 0.3, y: 0.48 + (row === 2 ? -0.06 : 0), z: -0.55 + row * 0.42, name: 'wheat' },
        );
        w.scale.set(0.8, 1.6, 0.8);
        g.add(w);
        // 细麦秆
        g.add(mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.16, 5), std('#C9A25E'), { x: -0.95 + i * 0.3, y: 0.42, z: -0.55 + row * 0.42 }));
      }
    }
    // 矮木栅栏（右侧）
    const fenceMat = std(PALETTE.woodDark);
    [-0.5, 0, 0.5].forEach((fz) => {
      g.add(mesh(RB(0.05, 0.32, 0.05, 0.01), fenceMat, { x: 1.15, y: 0.38, z: fz }));
    });
    g.add(mesh(RB(0.04, 0.05, 1.2, 0.01), fenceMat, { x: 1.15, y: 0.48 }));
    // 圆滚滚小南瓜 ×3
    const pumpkin = new THREE.SphereGeometry(0.13, 14, 12);
    [[0.95, 0.85], [0.65, 0.95], [0.85, 0.55]].forEach(([px, pz], i) => {
      const p = mesh(pumpkin, std(i === 1 ? '#DF8A3E' : '#E9A763', { roughness: 0.8 }), { x: px, y: 0.32, z: pz, name: 'pumpkin' });
      p.scale.set(1.15, 0.85, 1.15);
      g.add(p);
      g.add(mesh(new THREE.CylinderGeometry(0.015, 0.025, 0.07, 6), std('#7CB85A'), { x: px, y: 0.44, z: pz }));
    });
    // 干草卷
    const hay = mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.28, 14), std('#E4C375', { roughness: 0.95 }), { x: -1.05, y: 0.4, z: 0.7, rz: Math.PI / 2, ry: 0.4, name: 'hay' });
    g.add(hay);
    g.add(mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.24, 14), std('#E4C375'), { x: -0.7, y: 0.38, z: 0.85, rz: Math.PI / 2, ry: -0.3, name: 'hay' }));
  },

  // ---- 04 冬 · 落雪的屋子（#94D1ED 冰蓝阴影 + 暖窗路灯 + 海报告示板） --------------
  snow_house(g) {
    // 雪地
    g.add(mesh(RB(2.6, 0.18, 2.1, 0.07), std('#F2F6F9'), { y: 0.09, name: 'snow_pad' }));
    // 小屋主体（暖木色）
    g.add(mesh(RB(1.2, 0.85, 1.0, 0.05), std('#C9A87C'), { y: 0.6, z: -0.15, name: 'cabin' }));
    // 尖顶屋顶（两片，「^」字人字坡，屋脊朝内、檐口朝下盖住墙体）
    g.add(mesh(RB(1.42, 0.09, 0.66, 0.02), std(PALETTE.roof), { y: 1.16, z: -0.4, rx: -0.52, name: 'roof' }));
    g.add(mesh(RB(1.42, 0.09, 0.66, 0.02), std(PALETTE.roof), { y: 1.16, z: 0.1, rx: 0.52, name: 'roof' }));
    // 厚实圆润积雪（随屋坡同向，边缘微垂，阴影带浅冰蓝）
    const snowMat = std('#F6FAFC', { roughness: 0.85 });
    const snowL = mesh(RB(1.46, 0.14, 0.68, 0.06), snowMat, { y: 1.26, z: -0.42, rx: -0.52, name: 'snow_roof' });
    const snowR = mesh(RB(1.46, 0.14, 0.68, 0.06), snowMat, { y: 1.26, z: 0.12, rx: 0.52, name: 'snow_roof' });
    g.add(snowL, snowR);
    g.add(mesh(RB(1.48, 0.1, 0.12, 0.05), snowMat, { y: 1.44, z: -0.15, name: 'snow_ridge' }));
    // 烟囱 + 轻烟团（从烟囱口稳稳向上飘，逐渐变大变淡）
    g.add(mesh(RB(0.14, 0.4, 0.14, 0.02), std('#B0573F'), { x: 0.35, y: 1.42, z: -0.3, name: 'chimney' }));
    const smokeMat = (op) => new THREE.MeshStandardMaterial({
      color: '#FFFFFF', transparent: true, opacity: op, roughness: 1, depthWrite: false,
    });
    [
      [0.35, 1.64, -0.3, 0.065, 0.7],    // 贴着烟囱口（烟囱顶 y≈1.62）
      [0.38, 1.78, -0.29, 0.09, 0.5],
      [0.43, 1.94, -0.27, 0.115, 0.3],
    ].forEach(([sx, sy, sz, sr, op]) => {
      const sm = mesh(new THREE.SphereGeometry(sr, 10, 8), smokeMat(op), { x: sx, y: sy, z: sz, name: 'smoke' });
      sm.castShadow = false;
      g.add(sm);
    });
    // 暖黄发光窗 ×2（冬季自动提亮）
    g.add(mesh(RB(0.28, 0.28, 0.04, 0.01), glowMat('#FFD98A', 1.5, 'window_cabin'), { x: -0.25, y: 0.65, z: 0.37, name: 'window_cabin' }));
    g.add(mesh(RB(0.04, 0.26, 0.26, 0.01), glowMat('#FFD98A', 1.5, 'window_cabin'), { x: 0.62, y: 0.65, z: -0.15, name: 'window_cabin' }));
    // 木门
    g.add(mesh(RB(0.3, 0.55, 0.05, 0.02), std(PALETTE.woodDark), { x: 0.25, y: 0.46, z: 0.37, name: 'door' }));
    // 复古小路灯（lamp 关键词，立在雪屋旁地面上，贴地 y = 0）
    const lamp = new THREE.Group();
    lamp.add(mesh(new THREE.CylinderGeometry(0.03, 0.045, 1.35, 10), std('#4A4038'), { y: 0.68 }));
    lamp.add(mesh(new THREE.SphereGeometry(0.1, 14, 12), glowMat('#FFD98A', 1.6, 'lamp_street'), { y: 1.42, name: 'lamp_street' }));
    lamp.add(mesh(new THREE.ConeGeometry(0.14, 0.12, 10), std('#4A4038'), { y: 1.55 }));
    lamp.position.set(-1.35, 0, 0.8);
    g.add(lamp);
    // 海报告示板（竖版 3:4，UV 归一化贴片 + 微弱自发光，冬季暗光下也不发黑）
    const posterTex = loadImageTexture('', {
      width: 480, height: 640, badge: '04', title: '平面与海报',
      subtitle: 'Print & Posters', accent: '#94D1ED', footer: 'POSTER · 待替换',
    });
    const board = makeSignBoard({ width: 0.72, height: 0.96, texture: posterTex, frameColor: PALETTE.woodDark, emissive: 0.45 });
    board.position.set(1.05, 0.85, 0.55);
    // 进站镜头已切向偏移（config 冬站 camPos [-3.8, 6.6, 16.4]），立牌同步转约 88°：
    // 站点组朝向 -45° + 本地 87.7° ≈ 世界 42.7°，正面正对新镜头，内容可读
    board.rotation.y = 1.53;
    g.add(board);
    g.add(mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.5, 8), std(PALETTE.woodDark), { x: 1.05, y: 0.32, z: 0.52 }));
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
