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
import { makeQuadrantTextures, makeSkirtTexture, makePondTexture } from './ground.js';

export const glowRegistry = [];          // 暖光材质列表（冬季统一提亮）
export const modelSwapListeners = [];    // 占位主体被真模型替换后的回调（main.js 刷新标签锚点等）
const GLOW_RE = /glow|window|lamp/i;
const gltfLoader = new GLTFLoader();

// ============================================================================
// 通用材质克隆修正（不污染共享缓存材质，不动子网格变换）
//   · matteFix：哑光粘土化（配角绿树等）metalness 0 / roughness 0.85 / flatShading
//   · stoneFix：石材修正 metalness 0.05 / roughness 0.86 / 颜色乘柔和暖白
// ============================================================================
function cloneAndFixMaterials(root, { metalness = 0, roughness = 0.85, flatShading = false, warmTint = null } = {}) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => {
      const c = m.clone();
      c.metalness = metalness;
      c.roughness = roughness;
      if (flatShading) c.flatShading = true;
      c.transparent = false;
      c.depthWrite = true;
      c.opacity = 1;
      if (c.map) c.map.colorSpace = THREE.SRGBColorSpace;
      if (warmTint && c.color) c.color.multiply(new THREE.Color(warmTint));
      c.needsUpdate = true;
      return c;
    });
    o.material = Array.isArray(o.material) ? mats : mats[0];
  });
}

// ============================================================================
// 喷泉程序化动态水体（fountain_spring.glb 为纯石质模型，按归一化高度 H 与
// 最大半径 maxR 比例化构建；挂在 inner 组上，随调试面板重归一化同步缩放）
//   · 各层：水面圆盘 + 泡沫圈 + 扩散涟漪环（pond_ripple 名复用 main.js 动画）
//   · 顶部：圆锥喷口 + 水柱，由 fountainWaterRegistry 驱动脉动
//   · 水滴：参数化弹道（初速/重力/落点按层预计算），三层托碗分接，
//     单个 THREE.Points（一次 draw call、每帧几百次浮点运算，开销可忽略）
// ============================================================================
let dropTexture = null;
function makeDropTexture() {
  if (dropTexture) return dropTexture;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 32;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  // 小而亮的芯 + 快速衰减光晕：叠加蓝青顶点色后呈晶莹水珠感
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  dropTexture = new THREE.CanvasTexture(cv);
  return dropTexture;
}
export const fountainWaterRegistry = [];
function attachFountainWater(outer, entry) {
  const fw = entry.fountainWater;
  const host = outer.userData.inner || outer;
  // 重载（站点放大/renormalize）会重建 outer：先摘除旧水体组并替换旧注册项，
  // 避免 fountainWaterRegistry 累积死引用、每帧重复驱动
  const oldGroup = host.getObjectByName('fountainWaterGroup');
  if (oldGroup) host.remove(oldGroup);
  const gi = fountainWaterRegistry.findIndex((r) => r.host === host);
  if (gi >= 0) fountainWaterRegistry.splice(gi, 1);
  const box = new THREE.Box3().setFromObject(outer);
  const size = box.getSize(new THREE.Vector3());
  const H = size.y;
  const maxR = Math.max(size.x, size.z) / 2;
  const g = new THREE.Group();
  g.name = 'fountainWaterGroup';
  const waterMat = (color, op) => new THREE.MeshStandardMaterial({
    color, transparent: true, opacity: op, roughness: 0.12, metalness: 0.05,
    emissive: new THREE.Color(color), emissiveIntensity: 0.12, depthWrite: false,
  });
  const foamMat = (op = 0.5) => new THREE.MeshBasicMaterial({ color: fw.foamColor, transparent: true, opacity: op });
  const discs = [];
  (fw.levels || []).forEach((lv, i) => {
    const y = lv.y * H;
    const top = i === fw.levels.length - 1;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(lv.r * maxR, 32), waterMat(top ? fw.shallowColor : fw.color, fw.opacity));
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = y;
    disc.castShadow = false;
    disc.name = 'fountain_water';
    g.add(disc);
    discs.push(disc);
  });
  // 底池两圈扩散涟漪（pond_ripple：main.js 每帧缩放呼吸）
  for (let i = 0; i < 2; i++) {
    const lv = fw.levels[0];
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(lv.r * maxR * 0.55, Math.max(0.008, maxR * 0.01), 6, 40),
      foamMat(0.3),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = lv.y * H + 0.006;
    ring.name = 'pond_ripple';
    ring.castShadow = false;
    g.add(ring);
  }
  // 顶部上涌水柱（实心蓝锥已移除，改由水滴中柱呈现）
  const spoutY = fw.spoutY * H;
  const jet = new THREE.Mesh(new THREE.CylinderGeometry(maxR * 0.016, maxR * 0.026, maxR * 0.14, 8), waterMat(fw.color, fw.opacity * 0.7));
  jet.position.y = spoutY - maxR * 0.04;
  jet.castShadow = false;
  g.add(jet);
  // 水滴喷溅：解析抛物线全周期（上升→越顶→下落），4 组弹道构建期预计算，
  // 单个共享 Points（NormalBlending / depthWrite:false），逐点透明度/颜色/大小
  let dropletUpdate = null;
  const fd = fw.droplets;
  if (fd && fd.enabled) {
    const cs = fd.countScale ?? 1;
    const G = fd.gravity || 4.2;
    const yOf = (lv) => lv.y * H;
    const rOf = (lv) => lv.r * maxR;
    const rimOf = (lv) => lv.rimR * maxR;
    const L = fw.levels;
    const spread = fd.spread ?? 1;                        // 伞弧宽窄微调系数
    const clampR = (lv, r) => Math.min(r * spread, rOf(lv) * 0.95);   // 严格不洒出池沿
    const mkDrop = (y0, yApex, y1, r0, r1) => {
      const tUp = Math.sqrt((2 * (yApex - y0)) / G);
      const tDown = Math.sqrt((2 * Math.max(yApex - y1, 0.005)) / G);
      const T = tUp + tDown;
      return { y0, T, vy: G * tUp, vr: (r1 - r0) / T, r0, age0: Math.random() * T, ang: Math.random() * Math.PI * 2 };
    };
    const defs = [];
    const addGroup = (cnt, mk) => { for (let i = 0; i < Math.round(cnt * cs); i++) defs.push(mk()); };
    // ① 顶口中柱（压低收短，不挡两侧弧线）→ 落 L3 内 0.25~0.55r
    addGroup(50, () => mkDrop(spoutY, spoutY + (0.08 + Math.random() * 0.06) * H, yOf(L[3]) + 0.012, 0, clampR(L[3], rOf(L[3]) * (0.25 + Math.random() * 0.3))));
    // ② 顶口 360° 宽伞弧（yApex 0.10~0.16H，留足横抛空间），拆内外两档：
    //    内档落 L3 外圈 0.72~0.94r；主外档越过 L3 碗沿，宽弧甩入 L2 中外圈 0.65~0.92r
    addGroup(38, () => mkDrop(spoutY, spoutY + (0.10 + Math.random() * 0.06) * H, yOf(L[3]) + 0.012, 0, clampR(L[3], rOf(L[3]) * (0.72 + Math.random() * 0.22))));
    addGroup(72, () => mkDrop(spoutY, spoutY + (0.10 + Math.random() * 0.06) * H, yOf(L[2]) + 0.012, 0, clampR(L[2], rOf(L[2]) * (0.65 + Math.random() * 0.27))));
    // ③ 级联 L3→2 / L2→1 / L1→0：起点贴上唇 rimR×0.98，拱高 +0.05~0.09H，落点外移 0.72~0.94r
    for (let u = 3; u >= 1; u--) {
      const l = u - 1;
      addGroup(70, () => mkDrop(
        yOf(L[u]) + 0.004,
        yOf(L[u]) + (0.05 + Math.random() * 0.04) * H,
        yOf(L[l]) + 0.012,
        rimOf(L[u]) * 0.98,
        clampR(L[l], rOf(L[l]) * (0.72 + Math.random() * 0.22)),
      ));
    }
    const n = defs.length;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const alp = new Float32Array(n);
    const siz = new Float32Array(n);
    const twPh = new Float32Array(n);      // 晶莹闪烁：每滴独立相位/频率
    const twFq = new Float32Array(n);
    // 蓝青水色为主，混入约 1/5 纯白提升白昼晶莹感（顶点色 × 柔和圆点贴图，不发死白）
    const PAL = [new THREE.Color('#46C0E4'), new THREE.Color('#6CD9F4'), new THREE.Color('#99E8FA'), new THREE.Color('#FFFFFF')];
    const WGT = [0.3, 0.3, 0.2, 0.2];
    for (let i = 0; i < n; i++) {
      let pick = Math.random(), ci = 0;
      while (ci < 3 && pick > WGT[ci]) { pick -= WGT[ci]; ci++; }
      col[i * 3] = PAL[ci].r; col[i * 3 + 1] = PAL[ci].g; col[i * 3 + 2] = PAL[ci].b;
      siz[i] = 0.7 + Math.random() * 0.6;
      twPh[i] = Math.random() * Math.PI * 2;
      twFq[i] = 5 + Math.random() * 6;
      alp[i] = 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alp, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(siz, 1));
    const dmat = new THREE.PointsMaterial({
      map: makeDropTexture(), size: fd.size || 0.09, vertexColors: true,
      transparent: true, depthWrite: false, sizeAttenuation: true,
    });
    // 注入逐点透明度与大小属性（含 customProgramCacheKey 隔离编译缓存）
    dmat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aAlpha;\nattribute float aSize;\nvarying float vAlpha;')
        .replace('gl_PointSize = size;', 'gl_PointSize = size * aSize;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vAlpha;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vAlpha;');
    };
    dmat.customProgramCacheKey = () => 'fountain-droplets';
    const pts = new THREE.Points(geo, dmat);
    pts.name = 'fountain_droplets';
    pts.frustumCulled = false;
    g.add(pts);
    let simT = 0;
    dropletUpdate = (dt, sp) => {
      simT += dt * sp;
      for (let i = 0; i < n; i++) {
        const d = defs[i];
        const age = (d.age0 + simT) % d.T;
        const p = age / d.T;
        const r = d.r0 + d.vr * age;
        pos[i * 3] = Math.cos(d.ang) * r;
        pos[i * 3 + 1] = d.y0 + d.vy * age - 0.5 * G * age * age;
        pos[i * 3 + 2] = Math.sin(d.ang) * r;
        alp[i] = (p < 0.08 ? p / 0.08 : p > 0.86 ? Math.max(0, (1 - p) / 0.14) : 1)
          * (0.74 + 0.26 * Math.sin(simT * twFq[i] + twPh[i]));   // 晶莹微闪
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aAlpha.needsUpdate = true;
    };
  }
  host.add(g);
  const reg = {
    host,
    update(dt, t) {
      const sp = fw.speed || 1;
      jet.scale.y = 1 + Math.sin(t * 6 * sp) * 0.1;
      discs.forEach((d, i) => { d.material.opacity = fw.opacity + Math.sin(t * 2.2 * sp + i * 1.3) * 0.045; });
      if (dropletUpdate) dropletUpdate(dt, sp);
    },
  };
  fountainWaterRegistry.push(reg);
}

// ============================================================================
// 低多边形模型渲染修复（仅对 entry.materialRepair 标记的模型生效，如 03 秋站树套装）
//   · 全网格克隆材质，绝不动子 Mesh 的 position/scale/rotation
//   · palette 贴图带无意义 alpha 通道 + glTF alphaMode BLEND 时 three.js 会关
//     depthWrite，单网格自混合 → 石头黑面 / 红叶重叠发暗：强制不透明 +
//     depthWrite，叶片类保留 alphaTest 裁边
//   · 强制 DoubleSide（防负缩放/反法线剔除掏空）、哑光 flatShading、
//     过黑色略提亮、无有效法线时 computeVertexNormals、树冠免 receiveShadow
// ============================================================================
function repairAutumnField(root) {
  let meshCount = 0;
  let negScaleNodes = 0;
  root.traverse((o) => {
    if ([o.scale.x, o.scale.y, o.scale.z].some((v) => v < 0)) negScaleNodes++;
    if (!o.isMesh) return;
    meshCount++;
    const hadNormals = !!o.geometry.attributes.normal;
    if (!hadNormals) o.geometry.computeVertexNormals();
    const converted = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => {
      const c = m.clone();
      const orig = `transparent=${c.transparent} metalness=${c.metalness} side=${c.side}`;
      const hasAlpha = !!(c.transparent || c.alphaTest > 0) && !!(c.map || c.alphaMap);
      if (hasAlpha) {
        // 叶片类：alphaTest 裁边替代 BLEND，保留镂空又不自混合
        c.transparent = false;
        c.alphaTest = 0.4;
        c.depthWrite = true;
        c.opacity = 1;
      } else {
        // 无透明通道：彻底关闭透明
        c.transparent = false;
        c.depthWrite = true;
        c.opacity = 1;
      }
      c.side = THREE.DoubleSide;
      c.metalness = 0.05;
      c.roughness = 0.85;
      c.flatShading = true;
      if (c.color) {
        const mx = Math.max(c.color.r, c.color.g, c.color.b);
        if (mx < 0.1) c.color.lerp(new THREE.Color('#6B5D4F'), 0.6);   // 死黑略提亮
      }
      c.needsUpdate = true;
      console.info(`[loader] 秋站材质修复 mesh="${o.name}" ${orig} → opaque matte DoubleSide`);
      return c;
    });
    o.material = Array.isArray(o.material) ? converted : converted[0];
    o.castShadow = true;
    // 树冠/碎叶不接收阴影（防自阴影黑斑）；土坡/地面保留
    o.receiveShadow = !/leaf|foliage|crown|galho|branch/i.test(o.name || '');
  });
  console.info(`[loader] 秋站模型修复完成: mesh 数量=${meshCount}, 负缩放节点=${negScaleNodes}`);
}

// ---- GLB 共享缓存：同一 url 仅解析一次，后续 .clone() 复用 --------------------
const glbCache = new Map();
function loadGlbOnce(url) {
  if (!glbCache.has(url)) {
    glbCache.set(url, gltfLoader.loadAsync(url)
      .then((gltf) => { fixClayMaterials(gltf.scene); return gltf.scene; })
      .catch((err) => { glbCache.delete(url); throw err; }));
  }
  return glbCache.get(url);
}

// ---- 材质兼容：白模（无贴图且颜色近白）统一转哑光粘土，便于后续分色 -------------
function fixClayMaterials(root) {
  const names = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
      if (!m || m.userData.clayChecked) return;
      m.userData.clayChecked = true;
      const isWhite = !m.map && (!m.color || (m.color.r > 0.92 && m.color.g > 0.92 && m.color.b > 0.92));
      if (isWhite) {
        m.roughness = 0.78;
        m.metalness = 0.05;
        names.push(o.name || '(未命名 mesh)');
      }
    });
  });
  if (names.length) {
    console.info(`[loader] 白模转哑光粘土(roughness 0.78 / metalness 0.05): ${names.join(', ')}`);
  }
}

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

  // ---- 02 夏 · 茂盛大树（#9AD375 明暗绿阶，直接立在草坪上） ----------------------
  big_tree(g, entry) {
    // 小草坪丘（草垫保持当前尺寸：不进入 innerBoost 组）
    g.add(mesh(new THREE.CylinderGeometry(1.6, 1.75, 0.16, 36), std('#A9D68A'), { y: 0.08, name: 'mound' }));
    // 绿树簇（树干 + 树冠）独立 inner 组：innerBoost 只放大树簇，绕地面原点缩放 → 树干底部始终贴地
    const inner = new THREE.Group();
    inner.name = 'bigtree_inner';
    g.add(inner);
    // 连续微弯树干（一整根渐细圆柱，无任何接缝）
    const trunk = mesh(
      new THREE.CylinderGeometry(0.1, 0.2, Math.hypot(0.2, 1.8), 12),
      std('#8A6742'),
      { x: 0.1, y: 1.0, rz: Math.atan2(0.2, 1.8), name: 'trunk' },
    );
    inner.add(trunk);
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
    inner.add(crown);
    // 小木凳：组原点设在草垫顶接触点（y=0.16），缩放绕接触点 → 放大后仍稳稳贴地不悬空
    const bench = new THREE.Group();
    bench.name = 'bigtree_bench';
    bench.position.set(0.3, 0.16, 1.0);
    bench.rotation.y = -0.4;
    bench.add(mesh(RB(0.7, 0.06, 0.28, 0.02), std(PALETTE.wood), { y: 0.16, name: 'bench' }));
    [-0.28, 0.28].forEach((lx) => {
      bench.add(mesh(RB(0.05, 0.14, 0.24, 0.01), std(PALETTE.woodDark), { x: lx, y: 0.07 }));
    });
    g.add(bench);
    // 真模型异步替换树干 + 树冠（草垫 / 木凳保留；加载失败保留代码树）
    // bodyHeight 预乘 innerBoost：inner 组绕地面原点均匀缩放，树簇高度随 boost 精确等比
    g.updateMatrixWorld(true);
    const bodyBox = new THREE.Box3().setFromObject(crown).expandByObject(trunk);
    swapTreeBody(g, entry.treeBodyUrl, [trunk, crown],
      bodyBox.getSize(new THREE.Vector3()).y * (entry.innerBoost ?? 1), entry);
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
  snow_house(g, entry) {
    // 小屋主体（暖木色，直接立在雪地上，无底座）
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
    // 真模型异步替换房屋主体（脚印全部保留；
    // 高度实测排除烟团，避免真屋被拉高；失败降级回代码雪屋）
    const HOUSE_BODY_RE = /^(cabin|roof|snow_roof|snow_ridge|chimney|smoke|window|door)/;
    const bodyParts = g.children.filter((c) => HOUSE_BODY_RE.test(c.name || ''));
    g.updateMatrixWorld(true);
    const bodyBox = new THREE.Box3();
    bodyParts.filter((p) => p.name !== 'smoke').forEach((p) => bodyBox.expandByObject(p));
    swapTreeBody(g, entry.houseUrl, bodyParts, bodyBox.getSize(new THREE.Vector3()).y, entry, {
      name: '',
      onApplied: (tree) => {
        if (entry.winterSnow && entry.winterSnow.enabled) applySnowShader(tree, entry.winterSnow);
      },
    });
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
// 程序化积雪 Shader（onBeforeCompile）
//   · 顶点：beginnormal_vertex / begin_vertex 后传世界空间法线 vSnowWorldNormal、
//     世界坐标 vSnowWorldPos 与高度比 vSnowHeightRatio（按 Box3 归一化到 [0,1]，
//     世界空间计算，不随相机旋转滑动）
//   · 片元：map_fragment 后算积雪遮罩 = 朝上程度 × 轻微 sin/cos 边缘扰动 ×
//     高度遮罩 smoothstep(minH, minH + 0.1, ratio)（雪落屋顶/上层，不糊墙根）；
//     积雪色 #F7FAFD、过渡边缘混 #94D1ED 冰蓝；roughnessmap_fragment 把覆雪区
//     粗糙度调到 0.88 保持哑光
//   · 每个 mesh 克隆材质，避免污染共享缓存材质；非 MeshStandardMaterial 转标准
//     材质并保留原 map / color
// ============================================================================
const SNOW_WHITE = new THREE.Color('#F7FAFD');
const SNOW_ICE = new THREE.Color('#94D1ED');
function applySnowShader(root, opts) {
  const { threshold, softness, minHeightRatio, strength } = opts;
  root.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(root);
  const minY = box.min.y;
  const invH = 1 / Math.max(box.max.y - box.min.y, 1e-5);
  root.traverse((o) => {
    if (!o.isMesh) return;
    // 窗 / 灯 / 玻璃：不盖雪；保留或开启微弱暖黄自发光（进入 glowRegistry 冬季提亮）
    if (/window|lamp|glass/i.test(o.name || '')) {
      const glowMats = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => {
        const c = m.clone();
        if (c.emissive) {
          if ((c.emissiveIntensity ?? 0) < 0.3) {
            c.emissive = new THREE.Color('#FFD98A');
            c.emissiveIntensity = 0.3;
          }
          if (c.userData.baseEmissive === undefined) c.userData.baseEmissive = c.emissiveIntensity;
          if (!glowRegistry.includes(c)) glowRegistry.push(c);
        }
        return c;
      });
      o.material = Array.isArray(o.material) ? glowMats : glowMats[0];
      console.info(`[loader] 积雪豁免网格（保留暖光）: ${o.name}`);
      return;
    }
    const convert = (m) => {
      const c = m.isMeshStandardMaterial ? m.clone() : new THREE.MeshStandardMaterial({
        map: m.map || null,
        color: m.color ? m.color.clone() : new THREE.Color('#FFFFFF'),
        roughness: 0.85, metalness: 0.05,
      });
      c.userData.clayChecked = true;      // 已挂积雪 shader 的材质不再参与白模转换
      return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(convert) : convert(o.material);
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uSnowThreshold = { value: threshold };
        shader.uniforms.uSnowSoftness = { value: softness };
        shader.uniforms.uSnowMinH = { value: minHeightRatio };
        shader.uniforms.uSnowStrength = { value: strength };
        shader.uniforms.uSnowMinY = { value: minY };
        shader.uniforms.uSnowInvH = { value: invH };
        shader.uniforms.uSnowWhite = { value: SNOW_WHITE };
        shader.uniforms.uSnowIce = { value: SNOW_ICE };
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>
            varying vec3 vSnowWorldNormal;
            varying vec3 vSnowWorldPos;
            varying float vSnowHeightRatio;
            uniform float uSnowMinY;
            uniform float uSnowInvH;`)
          .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
            vSnowWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            vec4 snowWorldPos = modelMatrix * vec4(transformed, 1.0);
            vSnowWorldPos = snowWorldPos.xyz;
            vSnowHeightRatio = clamp((snowWorldPos.y - uSnowMinY) * uSnowInvH, 0.0, 1.0);`);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `#include <common>
            varying vec3 vSnowWorldNormal;
            varying vec3 vSnowWorldPos;
            varying float vSnowHeightRatio;
            uniform float uSnowThreshold;
            uniform float uSnowSoftness;
            uniform float uSnowMinH;
            uniform float uSnowStrength;
            uniform vec3 uSnowWhite;
            uniform vec3 uSnowIce;`)
          .replace('#include <map_fragment>', `#include <map_fragment>
            float snowEdge = sin(vSnowWorldPos.x * 7.3) * cos(vSnowWorldPos.z * 8.1) * 0.045;
            float snowMask = smoothstep(uSnowThreshold - snowEdge, uSnowThreshold + uSnowSoftness - snowEdge, vSnowWorldNormal.y)
              * smoothstep(uSnowMinH, uSnowMinH + 0.1, vSnowHeightRatio);
            snowMask = clamp(snowMask * uSnowStrength, 0.0, 1.0);
            vec3 snowTint = mix(uSnowIce, uSnowWhite, clamp(snowMask * 1.8, 0.0, 1.0));
            diffuseColor.rgb = mix(diffuseColor.rgb, snowTint, snowMask);`)
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
            roughnessFactor = mix(roughnessFactor, 0.88, snowMask);`);
      };
      // 自定义 cacheKey：区分积雪 shader 与普通材质，并隔离不同参数的编译缓存
      m.customProgramCacheKey = () =>
        `snow|${threshold}|${softness}|${minHeightRatio}|${strength}|${minY.toFixed(3)}|${invH.toFixed(5)}`;
      m.needsUpdate = true;
    });
  });
}

// ============================================================================
// 夏站大树（tree_summer.glb）材质修复（仅 entry.leafFix 标记的模型生效）
//   · 树叶网格（名称/材质名含 galho|leaf|leaves|foliage）：
//     情况 A（贴图四角 alpha≈0，自带透明通道）→ alphaTest 镂空；
//     情况 B（无 alpha、四角不透明纯黑）→ Canvas 抠黑底生成新贴图再 alphaTest。
//     统一 transparent=false / depthWrite=true / alphaTest=0.45 / DoubleSide，
//     渲染与投影都按叶片轮廓镂空（alphaTest 会被阴影深度材质继承）
//   · 树干 + 树叶统一哑光：roughness 0.92 / metalness 0 / 清空 roughnessMap
//     与 metalnessMap / MeshPhysicalMaterial 归零 clearcoat；树干略提亮暖棕
// ============================================================================
function classifyLeafTexture(map) {
  const img = map && map.image;
  if (!img || !img.width) return 'A';                 // 无法采样按情况 A 处理
  const cv = document.createElement('canvas');
  const w = cv.width = Math.min(img.width, 64);
  const h = cv.height = Math.min(img.height, 64);
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const px = (x, y) => { const i = (y * w + x) * 4; return [d[i], d[i + 1], d[i + 2], d[i + 3]]; };
  const corners = [px(0, 0), px(w - 1, 0), px(0, h - 1), px(w - 1, h - 1)];
  if (corners.every(([, , , a]) => a < 16)) return 'A';
  if (corners.every(([r, g, b]) => Math.max(r, g, b) < 25)) return 'B';
  return 'A';
}

function makeCutoutTexture(map) {
  const img = map.image;
  const cv = document.createElement('canvas');
  cv.width = img.width;
  cv.height = img.height;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const im = ctx.getImageData(0, 0, cv.width, cv.height);
  const d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    // 仅「极暗且非偏绿」的背景像素抠透明，避免误删暗部深绿小叶和叶缘
    if (Math.max(d[i], d[i + 1], d[i + 2]) < 12 && d[i + 1] <= d[i] + 6) d[i + 3] = 0;
  }
  ctx.putImageData(im, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = map.colorSpace;     // 保持 SRGBColorSpace
  tex.flipY = map.flipY;
  tex.wrapS = map.wrapS;
  tex.wrapT = map.wrapT;
  return tex;
}

function fixSummerTreeMaterials(root) {
  const LEAF_RE = /galho|leaf|leaves|foliage/i;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const isLeaf = LEAF_RE.test(o.name || '') || mats.some((m) => LEAF_RE.test(m.name || ''));
    const out = mats.map((m) => {
      const c = m.isMeshStandardMaterial
        ? m.clone()
        : new THREE.MeshStandardMaterial({
            map: m.map || null,
            color: m.color ? m.color.clone() : new THREE.Color('#FFFFFF'),
            roughness: 0.92, metalness: 0,
          });
      if (c.isMeshPhysicalMaterial) c.clearcoat = 0;
      c.roughnessMap = null;             // 清掉叶面白光斑/树干油亮的粗糙度贴图
      c.metalnessMap = null;
      c.roughness = 0.92;
      c.metalness = 0;
      c.side = THREE.DoubleSide;
      if (isLeaf) {
        const kind = classifyLeafTexture(c.map);
        if (kind === 'B' && c.map) c.map = makeCutoutTexture(c.map);
        c.transparent = false;
        c.depthWrite = true;
        c.alphaTest = 0.22;
        console.info(`[loader] 夏树树叶镂空(情况${kind}${kind === 'B' ? '·已Canvas抠黑底' : '·贴图自带alpha'}): mesh="${o.name}"`);
      } else {
        if (c.color) c.color.setRGB(1.1, 1.02, 0.92);   // 柔和暖棕略提亮
        console.info(`[loader] 夏树树干哑光(roughness 0.92 / metalness 0): mesh="${o.name}"`);
      }
      c.needsUpdate = true;
      return c;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
  });
}

// ============================================================================
// 夏站新树配色恢复（仅 entry.colorFix 标记时触发）：打印各网格原材质信息，
// 强制不透明 + 哑光 flatShading；树干恢复深暖木棕，树冠保留各团色差并向
// #9AD375 提亮靠拢，极弱同色自发光防背光面死黑
// ============================================================================
function fixSummerTreeColors(root) {
  const LEAF_RE = /leaf|foliage|icosphere/i;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const isLeaf = LEAF_RE.test(o.name || '') || mats.some((m) => LEAF_RE.test(m.name || ''));
    const out = mats.map((m) => {
      const c = m.clone();
      console.info(`[loader] 夏树材质 mesh="${o.name}" mat="${m.name}" color=#${c.color.getHexString()} map=${!!c.map} vertexColors=${!!c.vertexColors} metalness=${c.metalness} roughness=${c.roughness}`);
      c.transparent = false;
      c.alphaTest = 0;
      c.depthWrite = true;
      c.side = THREE.DoubleSide;
      c.metalness = 0;
      c.roughness = 0.85;
      c.flatShading = true;
      if (c.map) c.map.colorSpace = THREE.SRGBColorSpace;   // 保留原 map 并确保色彩空间
      if (isLeaf) {
        c.color.lerp(new THREE.Color('#9AD375'), 0.35);     // 提亮靠拢橄榄绿/翠绿，保留团色差
        if (Math.max(c.color.r, c.color.g, c.color.b) < 0.45) c.color.multiplyScalar(1.25);
        c.emissive = c.color.clone();
        c.emissiveIntensity = 0.1;                          // 极弱自发光防背光死黑
      } else {
        c.color.set('#634832');                             // 深暖木棕
      }
      c.needsUpdate = true;
      return c;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
  });
}

// ============================================================================
// 占位主体异步替换为 GLB 真模型（大树树干树冠 / 冬站房屋主体共用）
//   · 原地修改占位 inner Group（外层 entry Group 不变 → 调试面板拖拽/拾取绑定不失效）
//   · X/Z 归心、底部贴地（Box3.min.y = 0）、按原主体高等比缩放、开启阴影
//   · opts.name：替换后对象命名（默认 bigtree_crown 复用夏日摇摆动画；传 '' 不命名）
//   · opts.onApplied(tree)：替换后的附加处理（如积雪 Shader）
//   · 加载失败静默保留代码占位
// ============================================================================
function swapTreeBody(hostGroup, url, removeTargets, bodyHeight, entry, opts = {}) {
  if (!url) return;
  loadGlbOnce(url).then((src) => {
    const tree = src.clone();
    if (opts.name !== undefined ? opts.name : 'bigtree_crown') {
      tree.name = opts.name !== undefined ? opts.name : 'bigtree_crown';
    }
    const box = new THREE.Box3().setFromObject(tree);
    const size = box.getSize(new THREE.Vector3());
    if (size.y > 0) tree.scale.setScalar(bodyHeight / size.y);
    if (entry.trunkCenter) {
      // 按树干底部区域（模型高度下 25% 顶点）的 X/Z 中心对齐草垫圆心，
      // 避免按整树 Box3 外框归心把树干甩到边缘
      const boxT = new THREE.Box3().setFromObject(tree);
      const yCut = boxT.min.y + (boxT.max.y - boxT.min.y) * 0.25;
      let sx = 0, sz = 0, n = 0;
      const v = new THREE.Vector3();
      tree.updateWorldMatrix(true, true);
      tree.traverse((o) => {
        if (!o.isMesh) return;
        const pos = o.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          if (v.y <= yCut) { sx += v.x; sz += v.z; n++; }
        }
      });
      if (n) { tree.position.x -= sx / n; tree.position.z -= sz / n; }
    } else {
      const box2 = new THREE.Box3().setFromObject(tree);
      const center = box2.getCenter(new THREE.Vector3());
      tree.position.x -= center.x;
      tree.position.z -= center.z;
    }
    // 垂直贴地：trunkCenter 模式按「树干」（非叶网格）的最低处贴地——本模型叶片卡片
    // 尖比树干底还低 1.26，按整树 Box3 贴地会把树干架空导致悬浮；
    // yOffset 已由 normalizeInto 施加在 hostGroup 上，这里不再重复叠加
    const LEAF_RE = /galho|leaf|leaves|foliage/i;
    const groundBox = new THREE.Box3();
    let trunkFound = false;
    if (entry.trunkCenter) {
      tree.updateWorldMatrix(true, true);
      tree.traverse((o) => {
        if (!o.isMesh) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        if (LEAF_RE.test(o.name || '') || mats.some((m) => LEAF_RE.test(m.name || ''))) return;
        groundBox.expandByObject(o);
        trunkFound = true;
      });
    }
    if (!trunkFound) groundBox.setFromObject(tree);
    tree.position.y -= groundBox.min.y;     // 树干底部贴地
    removeTargets.forEach((t) => { if (t.parent) t.parent.remove(t); });   // 目标可能在子组（bigtree_inner）里
    hostGroup.add(tree);
    registerShadowsAndGlow(tree);
    if (entry.leafFix) fixSummerTreeMaterials(tree);
    if (entry.colorFix) fixSummerTreeColors(tree);
    if (opts.onApplied) opts.onApplied(tree);
    modelSwapListeners.forEach((fn) => fn(entry.id));
  }).catch(() => console.info(`[loader] ${entry.id} 真模型加载失败，保留占位模型: ${url}`));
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

// ---- 站点内组放大：fountain_inner（喷泉整组：石体+全部动态水）或 bigtree_inner（绿树簇） --
// 绕地面原点缩放；长椅 bigtree_bench 绕草垫顶接触点缩放。均在 normalizeInto 之后调用，
// 外圈地盘/草垫尺寸已由 targetHeight 锁定不变
function applyInnerBoost(outer, boost) {
  const inner = outer.getObjectByName('fountain_inner') || outer.getObjectByName('bigtree_inner');
  if (inner) inner.scale.setScalar(boost);
  const bench = outer.getObjectByName('bigtree_bench');
  if (bench) bench.scale.setScalar(boost);
}

// ============================================================================
// 统一入口：加载 .glb（失败降级占位），返回外层 Group
// ============================================================================
export async function loadEntry(entry) {
  let inner = null;
  if (entry.modelUrl) {
    try {
      inner = (await loadGlbOnce(entry.modelUrl)).clone();   // 同 url 仅加载 1 次，克隆复用
    } catch {
      console.info(`[loader] ${entry.id} 模型加载失败，使用占位模型: ${entry.modelUrl}`);
    }
  }
  if (!inner) inner = buildPlaceholder(entry);
  if (entry.matteFix) cloneAndFixMaterials(inner, { metalness: 0, roughness: 0.85, flatShading: true });
  if (entry.stoneFix) cloneAndFixMaterials(inner, { metalness: 0.05, roughness: 0.86, warmTint: '#EDE6DF' });
  registerShadowsAndGlow(inner);
  if (entry.materialRepair) repairAutumnField(inner);
  const outer = normalizeInto(entry, inner);
  // 喷泉 innerBoost：fountain_inner 组包裹石体模型（动态水随后也挂到该模型组内），
  // 整体绕地面原点放大 → 石体与全部水柱/水滴严格同步缩放
  if (entry.innerBoost && entry.fountainWater?.enabled) {
    const fwrap = new THREE.Group();
    fwrap.name = 'fountain_inner';
    outer.add(fwrap);
    fwrap.add(inner);        // reparent（normalizeInto 已挂 outer 下）
  }
  if (entry.fountainWater && entry.fountainWater.enabled) attachFountainWater(outer, entry);
  if (entry.innerBoost) applyInnerBoost(outer, entry.innerBoost);
  return outer;
}

// ---- 场景道具加载（中央池塘小海豚等）：同 url 仅加载 1 次后克隆，归一化；失败抛错 ----
export async function loadProp(entry) {
  if (!entry.modelUrl) return null;
  const inner = (await loadGlbOnce(entry.modelUrl)).clone();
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
