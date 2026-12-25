// ============================================================================
// ground.js · 四季地面程序化生成（纯代码，不引入地面 .glb）
//   · makeQuadrantTextures  高分辨率 CanvasTexture 地面 + bumpMap
//                           （象限边界带低频正弦波浪扰动 + 宽羽化渐变）
//   · makeSkirtTexture      岛屿裙边随季节角度平滑渐变的环带贴图
//   · makePondTexture       湖湾浅水径向渐变贴图
//   · makeFootprintTexture  雪地脚印 Canvas（凹痕内阴影）
//   · quadrantAt            世界方位角 → 象限序号（贴图 / 裙边 / 装饰共用）
//   · buildGroundDetails    InstancedMesh 地表细节 + 雪地 3 个脚印
// ============================================================================
import * as THREE from 'three';

const TAU = Math.PI * 2;
const norm = (a) => ((a % TAU) + TAU) % TAU;

// ---- 象限判定（贴图 / 裙边 / 装饰散布共用同一套角度逻辑） ----------------------
// 低频正弦扰动让分界线呈有机波浪，不再是生硬的「+」字切缝
function warp(a) { return a + 0.12 * Math.sin(3 * a + 1.7) + 0.07 * Math.sin(6 * a + 4.2); }
// 世界方位角 → 0 春(+x,+z) / 1 冬(-x,+z) / 2 秋(-x,-z) / 3 夏(+x,-z)
export function quadrantAt(a) { return Math.floor(norm(warp(norm(a))) / (Math.PI / 2)) % 4; }

// ---- 象限调色板 ---------------------------------------------------------------
// base 底色可在 config.island.quadrants 覆盖；flecks 为地表细节斑色；
// edge 为裙边上沿的季节色（春花边 / 夏草边 / 秋落叶边 / 冬积雪垂边）
const QUAD_STYLE = [
  { key: 'spring', flecks: ['#EDB3D0', '#F7DCE9', '#E7A9C5', '#C9DEA8'], edge: '#D9E5B8' },
  { key: 'winter', flecks: ['#DCEEF8', '#CFE6F4', '#B7DAEF', '#FFFFFF'], edge: '#F2F7FA' },
  { key: 'autumn', flecks: ['#E9A763', '#DF9A4E', '#D9B77C', '#C98A4E'], edge: '#E3C188' },
  { key: 'summer', flecks: ['#B2D993', '#A9D68A', '#DFF0C4', '#8FB573'], edge: '#ACD68C' },
];
const DEFAULT_BASE = { spring: '#F4D6E4', winter: '#F5F9FC', autumn: '#EDD3A4', summer: '#C6E2A6' };

function resolvePalette(quadCfg = {}) {
  return QUAD_STYLE.map((s) => ({ ...s, base: quadCfg[s.key] || DEFAULT_BASE[s.key] }));
}

const tmpC = new THREE.Color();
// 带波浪扰动 + 宽羽化的象限混色（field: 'base' 地面底色 / 'edge' 裙边色）
function blendShade(a, palette, field, out) {
  const w = norm(warp(norm(a)));
  const q = Math.floor(w / (Math.PI / 2)) % 4;
  const f = (w % (Math.PI / 2)) / (Math.PI / 2);
  const t = THREE.MathUtils.smoothstep(f, 0.58, 1);   // 宽羽化过渡带
  out.set(palette[q][field]);
  tmpC.set(palette[(q + 1) % 4][field]);
  out.lerp(tmpC, t);
  return out;
}

// 确定性伪随机（每次生成的纹理一致，便于调试对照）
function makeRnd(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

// ============================================================================
// 四季地面贴图（CanvasTexture + bumpMap）
// ============================================================================
export function makeQuadrantTextures(size = 2048, quadCfg) {
  const palette = resolvePalette(quadCfg);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const d = img.data;
  const col = new THREE.Color();

  for (let y = 0; y < size; y++) {
    const ny = (y / size - 0.5) * 2;
    for (let x = 0; x < size; x++) {
      const nx = (x / size - 0.5) * 2;
      const a = Math.atan2(ny, nx);           // 圆面局部 +y → 世界 -z（含贴图 Y 翻转）
      blendShade(a, palette, 'base', col);
      // 低频明度起伏，绘本感柔和光影
      const shade = 0.962 + 0.038 * Math.sin(nx * 5.1 + ny * 3.7 + Math.sin(nx * 2.3) * 1.4);
      const i4 = (y * size + x) * 4;
      d[i4] = Math.min(255, col.r * 255 * shade);
      d[i4 + 1] = Math.min(255, col.g * 255 * shade);
      d[i4 + 2] = Math.min(255, col.b * 255 * shade);
      d[i4 + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);

  const rnd = makeRnd(20261222);
  // 季节细节斑：春花斑 / 夏草点 / 秋叶痕 / 冬雪光
  for (let i = 0; i < 5200; i++) {
    const a = rnd() * TAU;
    const rr = Math.sqrt(rnd()) * 0.96;
    const px = (Math.cos(a) * rr * 0.5 + 0.5) * size;
    const py = (Math.sin(a) * rr * 0.5 + 0.5) * size;    // 世界 z → 画布 y（含贴图 Y 翻转）
    const flecks = palette[quadrantAt(a)].flecks;
    g.fillStyle = flecks[Math.floor(rnd() * flecks.length)];
    g.globalAlpha = 0.10 + rnd() * 0.22;
    const rad = (0.7 + rnd() * 2.4) * (size / 1024);
    g.beginPath();
    g.ellipse(px, py, rad * (0.7 + rnd() * 0.6), rad, rnd() * TAU, 0, TAU);
    g.fill();
  }
  // 冬象限冰蓝晕染（雪地不死灰，背光处透 #94D1ED）
  for (let i = 0; i < 7; i++) {
    const a = Math.PI / 2 + rnd() * (Math.PI / 2);
    const rr = 0.2 + rnd() * 0.62;
    const px = (Math.cos(a) * rr * 0.5 + 0.5) * size;
    const py = (Math.sin(a) * rr * 0.5 + 0.5) * size;   // 世界 z → 画布 y（含贴图 Y 翻转）
    const grad = g.createRadialGradient(px, py, 0, px, py, size * (0.04 + rnd() * 0.035));
    grad.addColorStop(0, 'rgba(148, 209, 237, 0.18)');
    grad.addColorStop(1, 'rgba(148, 209, 237, 0)');
    g.globalAlpha = 1;
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  g.globalAlpha = 1;

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  // bumpMap：低频起伏 + 斑点颗粒
  const bs = 1024;
  const bc = document.createElement('canvas');
  bc.width = bc.height = bs;
  const bg = bc.getContext('2d');
  const bimg = bg.createImageData(bs, bs);
  const bd = bimg.data;
  const brnd = makeRnd(987654);
  for (let y = 0; y < bs; y++) {
    const ny = (y / bs - 0.5) * 2;
    for (let x = 0; x < bs; x++) {
      const nx = (x / bs - 0.5) * 2;
      const v = 128
        + 20 * Math.sin(nx * 6.3 + ny * 2.1) * Math.sin(ny * 5.2 - nx * 1.7)
        + 14 * (brnd() - 0.5);
      const i4 = (y * bs + x) * 4;
      bd[i4] = bd[i4 + 1] = bd[i4 + 2] = Math.max(0, Math.min(255, v));
      bd[i4 + 3] = 255;
    }
  }
  bg.putImageData(bimg, 0, 0);
  const bump = new THREE.CanvasTexture(bc);
  return { map, bump };
}

// ============================================================================
// 岛屿裙边贴图：沿圆周随季节角度平滑渐变（雪地边缘不再是绿边）
// ============================================================================
export function makeSkirtTexture(quadCfg) {
  const palette = resolvePalette(quadCfg);
  const w = 1024;
  const h = 64;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const col = new THREE.Color();
  for (let x = 0; x < w; x++) {
    // CylinderGeometry 顶点：x = r·sin(θ), z = r·cos(θ)，θ = u·2π
    // → 世界方位角 a = atan2(z, x) = π/2 - u·2π
    const a = norm(Math.PI / 2 - (x / w) * TAU);
    blendShade(a, palette, 'edge', col);
    g.fillStyle = `#${col.getHexString()}`;
    g.fillRect(x, 0, 1, h);
  }
  // 顶部略亮、底部微暗的纵向渐变 + 细竖纹，增加厚度感
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(255,255,255,0.16)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(120,100,80,0.16)');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(120,100,80,0.05)';
  for (let x = 0; x < w; x += 9) g.fillRect(x, 0, 1, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ============================================================================
// 湖湾浅水贴图：径向渐变 + 淡内圈波纹
// ============================================================================
export function makePondTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grad.addColorStop(0, '#DAF1F8');
  grad.addColorStop(0.6, '#ADDDEC');
  grad.addColorStop(1, '#8FC9DE');
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  g.strokeStyle = 'rgba(255,255,255,0.28)';
  g.lineWidth = 2;
  [0.3, 0.55, 0.8].forEach((r) => {
    g.beginPath();
    g.arc(s / 2, s / 2, s * 0.5 * r, 0, TAU);
    g.stroke();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ============================================================================
// 雪地脚印贴图：左右交错 3 步，圆润靴印（前掌 + 小脚跟）+ 柔和冰蓝内阴影
// ============================================================================
export function makeFootprintTexture() {
  const w = 256;
  const h = 384;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.clearRect(0, 0, w, h);

  function boot(x, y, angle, mirror) {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    if (mirror) g.scale(-1, 1);
    g.shadowColor = 'rgba(90, 142, 196, 0.95)';
    g.shadowBlur = 8;
    g.fillStyle = 'rgba(110, 160, 212, 0.78)';
    // 前方脚掌（微翘椭圆）
    g.beginPath();
    g.ellipse(0, -13, 11, 16, 0, 0, TAU);
    g.fill();
    // 后方小脚跟
    g.beginPath();
    g.ellipse(0, 15, 7.5, 9.5, 0, 0, TAU);
    g.fill();
    // 足弓连接（内收，靴子轮廓）
    g.fillRect(-6.5, -4, 13, 14);
    g.restore();
  }

  // 3 步自然左右交错（行走方向沿画布 -y）
  boot(w / 2 - 20, 70, 0.07, false);
  boot(w / 2 + 20, 192, -0.05, true);
  boot(w / 2 - 20, 314, 0.06, false);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ============================================================================
// 地表细节：InstancedMesh 散布（严格避让轨道 / 湖湾 / 站点底座）
// ============================================================================
function std(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0.02, ...opts });
}

export function buildGroundDetails({ R = 18, y = 0, clear, density = 1, footprint = {} } = {}) {
  const group = new THREE.Group();
  group.name = 'ground_details';
  if (typeof clear !== 'function') return group;

  const rnd = makeRnd(135792468);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  // 在指定象限内撒点，逐一过 isAreaClear 净空检测
  function scatter(qi, count, rMin, rMax, clearance) {
    const pts = [];
    let guard = count * 40;
    const center = qi * (Math.PI / 2) + Math.PI / 4;
    while (pts.length < count && guard-- > 0) {
      const a = center + (rnd() - 0.5) * Math.PI * 0.56;
      const rr = rMin + Math.sqrt(rnd()) * (rMax - rMin);
      const x = Math.cos(a) * rr;
      const z = Math.sin(a) * rr;
      if (quadrantAt(a) !== qi) continue;
      if (!clear(x, z, clearance)) continue;
      pts.push([x, z]);
    }
    return pts;
  }
  // 全岛撒点（内圈留白点缀用）
  function scatterAny(count, rMin, rMax, clearance) {
    const pts = [];
    let guard = count * 40;
    while (pts.length < count && guard-- > 0) {
      const a = rnd() * TAU;
      const rr = rMin + Math.sqrt(rnd()) * (rMax - rMin);
      const x = Math.cos(a) * rr;
      const z = Math.sin(a) * rr;
      if (!clear(x, z, clearance)) continue;
      pts.push([x, z]);
    }
    return pts;
  }

  function instanced(geo, mat, placements) {
    if (!placements.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, placements.length);
    placements.forEach((p, i) => {
      dummy.position.set(p.x, y + (p.y ?? 0), p.z);
      dummy.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0);
      dummy.scale.setScalar(p.s ?? 1);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      if (p.color) m.setColorAt(i, col.set(p.color));
    });
    m.castShadow = false;   // 地表小细节不投影：阴影不可见，却占满阴影图绘制
    m.receiveShadow = true;
    group.add(m);
    return m;
  }

  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const R_OUT = R * 0.84;

  // ---- 春 · 主题色花地（#EDB3D0 花簇 + 奶油花心 + 嫩绿小叶） -------------------
  const flowerPts = scatter(0, Math.round(110 * density), 3.4, R_OUT, 0.26);
  const petalGeo = new THREE.IcosahedronGeometry(0.075, 1);
  petalGeo.scale(1.25, 0.55, 1.25);
  instanced(petalGeo, std('#FFFFFF', { roughness: 0.95 }), flowerPts.map(([x, z]) => ({
    x, z, y: 0.055, s: 0.8 + rnd() * 0.6, ry: rnd() * TAU, rz: (rnd() - 0.5) * 0.4,
    color: pick(['#EDB3D0', '#F2C4DC', '#F7DCE9', '#E7A9C5']),
  })));
  instanced(new THREE.SphereGeometry(0.028, 8, 6), std('#FFF3D6'), flowerPts.map(([x, z]) => ({ x, z, y: 0.095 })));
  instanced(
    (() => { const gg = new THREE.IcosahedronGeometry(0.045, 0); gg.scale(1.2, 0.5, 1.2); return gg; })(),
    std('#8FB573'),
    flowerPts.filter((_, i) => i % 3 === 0).map(([x, z]) => ({
      x: x + 0.14, z: z - 0.1, y: 0.04, s: 0.7 + rnd() * 0.5, ry: rnd() * TAU,
      color: pick(['#8FB573', '#A9C98F']),
    })),
  );

  // ---- 夏 · 主题色草地（成簇微弯草叶 + 奶油白小雏菊） ---------------------------
  const bladePts = scatter(3, Math.round(230 * density), 3.4, R_OUT, 0.16);
  const bladeGeo = new THREE.ConeGeometry(0.035, 0.26, 5);
  bladeGeo.translate(0, 0.13, 0);
  instanced(bladeGeo, std('#FFFFFF', { roughness: 0.95 }), bladePts.map(([x, z]) => ({
    x, z, s: 0.75 + rnd() * 0.7, ry: rnd() * TAU, rz: (rnd() - 0.5) * 0.7,
    color: pick(['#9AD375', '#8AC565', '#B8E39A']),
  })));
  instanced(
    new THREE.SphereGeometry(0.04, 8, 6),
    std('#FFFDF5', { roughness: 0.7 }),
    scatter(3, Math.round(20 * density), 3.6, R_OUT, 0.2).map(([x, z]) => ({ x, z, y: 0.05 })),
  );

  // ---- 秋 · 主题色落叶地（微卷落叶 + 极少圆润小南瓜） ----------------------------
  const leafPts = scatter(2, Math.round(120 * density), 3.4, R_OUT, 0.16);
  instanced(
    new THREE.PlaneGeometry(0.17, 0.12),
    std('#FFFFFF', { roughness: 0.95, side: THREE.DoubleSide }),
    leafPts.map(([x, z]) => ({
      x, z, y: 0.02 + rnd() * 0.02, rx: -Math.PI / 2 + (rnd() - 0.5) * 0.7,
      ry: rnd() * TAU, s: 0.8 + rnd() * 0.6,
      color: pick(['#E9A763', '#DF8A3E', '#D97F3E', '#E8C07A']),
    })),
  );
  instanced(
    (() => { const gg = new THREE.SphereGeometry(0.11, 12, 10); gg.scale(1.15, 0.85, 1.15); return gg; })(),
    std('#DF8A3E', { roughness: 0.85 }),
    scatter(2, 3, 4.5, R_OUT, 0.32).map(([x, z]) => ({ x, z, y: 0.08, color: pick(['#DF8A3E', '#E9A763']) })),
  );

  // ---- 冬 · 柔和圆扁小雪堆 ------------------------------------------------------
  const moundGeo = new THREE.SphereGeometry(0.16, 10, 8);
  moundGeo.scale(1, 0.45, 1);
  instanced(moundGeo, std('#FFFFFF', { roughness: 0.95 }),
    scatter(1, Math.round(24 * density), 3.4, R_OUT, 0.3).map(([x, z]) => ({
      x, z, y: 0.02, s: 0.7 + rnd() * 0.9, ry: rnd() * TAU,
      color: pick(['#F6FAFC', '#EDF5FA', '#F9FCFE']),
    })));

  // ---- 内圈留白点缀：低矮灌木 + 鹅卵石小径 ---------------------------------------
  const shrubGeo = new THREE.IcosahedronGeometry(0.15, 1);
  shrubGeo.scale(1, 0.7, 1);
  instanced(shrubGeo, std('#A9C98F', { roughness: 0.95 }),
    scatterAny(Math.round(12 * density), 3.6, 8.4, 0.36).map(([x, z]) => ({
      x, z, y: 0.06, s: 0.7 + rnd() * 0.7, ry: rnd() * TAU,
      color: pick(['#A9C98F', '#8FB573', '#BFD6A8']),
    })));
  instanced(
    (() => { const gg = new THREE.SphereGeometry(0.06, 8, 6); gg.scale(1.2, 0.55, 1); return gg; })(),
    std('#CFC4B0', { roughness: 0.9 }),
    scatterAny(Math.round(26 * density), 3.4, 9.2, 0.14).map(([x, z]) => ({
      x, z, y: 0.025, s: 0.7 + rnd() * 0.9, ry: rnd() * TAU,
      color: pick(['#CFC4B0', '#D9CDB4', '#C4BBA6']),
    })));

  // ---- 冬 · 雪地 3 个清晰小脚印（Canvas 凹痕 + bumpMap + polygonOffset 双保险） ----
  const fpTex = makeFootprintTexture();
  const fpMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.05, 1.55),
    new THREE.MeshStandardMaterial({
      map: fpTex, transparent: true, roughness: 0.92,
      bumpMap: fpTex, bumpScale: 0.015,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      depthWrite: false,
    }),
  );
  fpMesh.rotation.x = -Math.PI / 2;
  fpMesh.receiveShadow = true;
  const fpGroup = new THREE.Group();
  fpGroup.name = 'footprints';
  fpGroup.add(fpMesh);
  fpGroup.position.set(footprint.position?.[0] ?? -8.3, y + 0.012, footprint.position?.[1] ?? 8.3);
  fpGroup.rotation.y = THREE.MathUtils.degToRad(footprint.rotationDeg ?? 0);
  group.add(fpGroup);

  return group;
}
