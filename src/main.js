// ============================================================================
// main.js · WORKS IN SEASON 主场景
//   渲染器 / 轨道与列车 / 交互状态机（overview → traveling → focused）/
//   四季环境过渡 / 胶囊标签 / 2D 展板 / 调试面板接入
// ============================================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { gsap } from 'gsap';
import { CONFIG } from './config.js';
import { loadEntry, glowRegistry, modelSwapListeners, fountainWaterRegistry, loadProp } from './loader.js';
import { SeasonParticles } from './particles.js';
import { makePlaceholderCanvas } from './textures.js';
import { buildGroundDetails } from './ground.js';
import { initDebugPanel } from './debugPanel.js';
import { initResumeModal } from './resumeModal.js';

const wrap01 = (t) => ((t % 1) + 1) % 1;
const rad = (d) => THREE.MathUtils.degToRad(d);

// ---- 渲染器 / 场景 / 相机 ------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.renderer.maxPixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// 太阳位置固定、绝大多数物体静止：阴影图隔帧更新即可，
// 列车阴影最多滞后一帧不可察觉，阴影绘制开销减半
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = CONFIG.renderer.exposure;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#F7F3EB');
scene.fog = new THREE.Fog('#F7F3EB', CONFIG.seasons.overview.fogNear, CONFIG.seasons.overview.fogFar);

const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 400);

// 全景机位：宽屏用 config 的近机位让岛屿占满画面；窄屏（宽高比小）沿视线方向
// 自动后退，避免岛屿左右被裁掉。aspect ≥ 1.45 时不后退，竖屏最多后退 2.1 倍。
function overviewCamPos() {
  const target = new THREE.Vector3().fromArray(CONFIG.overview.camTarget);
  const pos = new THREE.Vector3().fromArray(CONFIG.overview.camPos);
  const factor = THREE.MathUtils.clamp(1.45 / (innerWidth / innerHeight), 1, 2.1);
  return target.clone().add(pos.sub(target).multiplyScalar(factor));
}
camera.position.copy(overviewCamPos());

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.fromArray(CONFIG.overview.camTarget);
orbit.enableDamping = true;
orbit.dampingFactor = 0.06;
orbit.maxPolarAngle = Math.PI * 0.46;      // 不穿到岛底
orbit.minDistance = 6;
orbit.maxDistance = 55;
orbit.enablePan = false;

// ---- 灯光 ----------------------------------------------------------------------
const hemi = new THREE.HemisphereLight(CONFIG.seasons.overview.hemiSky, CONFIG.seasons.overview.hemiGround, CONFIG.seasons.overview.hemiIntensity);
scene.add(hemi);
const sun = new THREE.DirectionalLight(CONFIG.seasons.overview.sunColor, CONFIG.seasons.overview.sunIntensity);
sun.position.set(16, 24, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -22; sun.shadow.camera.right = 22;
sun.shadow.camera.top = 22; sun.shadow.camera.bottom = -22;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 70;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.03;      // 低多边形斜面防黑色三角形自阴影伪影
scene.add(sun);

// ============================================================================
// 闭合环形铁轨：CatmullRomCurve3 + 程序化双轨 + 枕木
// ============================================================================
let curve = null;
const trackGroup = new THREE.Group();
scene.add(trackGroup);
const helperGroup = new THREE.Group();      // 轨道辅助线 + 控制点标记球
helperGroup.visible = false;
scene.add(helperGroup);
const controlSpheres = [];

const railMat = new THREE.MeshStandardMaterial({ color: '#A79B87', roughness: 0.3, metalness: 0.72 });
const sleeperMat = new THREE.MeshStandardMaterial({ color: '#96785A', roughness: 0.9 });
const ballastMat = new THREE.MeshStandardMaterial({ color: '#D9CFBE', roughness: 0.95, metalness: 0.02 });

// ---- 碎石环带噪点贴图（低饱和暖灰褐） ----------------------------------------------
let gravelTexture = null;
function makeGravelTexture() {
  if (gravelTexture) return gravelTexture;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#C7B8A1';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const v = 145 + Math.floor(Math.random() * 70);
    ctx.fillStyle = `rgba(${v},${v - 12},${v - 32},${0.25 + Math.random() * 0.4})`;
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 1.6, 1.6);
  }
  gravelTexture = new THREE.CanvasTexture(cv);
  gravelTexture.wrapS = gravelTexture.wrapT = THREE.RepeatWrapping;
  gravelTexture.colorSpace = THREE.SRGBColorSpace;
  return gravelTexture;
}

function buildTrack() {
  // 清旧
  trackGroup.traverse((o) => { if (o.isMesh || o.isInstancedMesh) { o.geometry.dispose(); } });
  trackGroup.clear();

  const pts = CONFIG.rail.controlPoints.map(([x, , z]) => new THREE.Vector3(x, CONFIG.rail.baseY, z));
  curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.6);

  const N = 260;
  const gauge = CONFIG.rail.gauge;
  // 双轨：沿曲线采样，按水平法线左右偏移
  [-gauge / 2, gauge / 2].forEach((off) => {
    const railPts = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const p = curve.getPointAt(t);
      const tan = curve.getTangentAt(t);
      const n = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
      railPts.push(new THREE.Vector3(p.x + n.x * off, p.y, p.z + n.z * off));
    }
    const railCurve = new THREE.CatmullRomCurve3(railPts, true);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(railCurve, N, 0.032, 8, true), railMat);
    tube.castShadow = tube.receiveShadow = true;
    trackGroup.add(tube);
  });

  // 道砟路基带：浅米灰弧形碎石带，压扁贴合地面，托住枕木不再像「贴地梯子」
  const ballastGeo = new THREE.TubeGeometry(curve, N, gauge / 2 + 0.27, 10, true);
  ballastGeo.translate(0, -CONFIG.rail.baseY, 0);       // 先归到 y≈0 再压扁，避免整体下沉
  const ballast = new THREE.Mesh(ballastGeo, ballastMat);
  ballast.scale.y = 0.26;
  ballast.position.y = CONFIG.rail.baseY - 0.13;        // 顶部略低于枕木底
  ballast.receiveShadow = true;
  trackGroup.add(ballast);

  // 枕木：InstancedMesh 沿弧长均布（收细宽度，藏进道砟带）
  const len = curve.getLength();
  const count = Math.floor(len / CONFIG.rail.sleeperSpacing);
  const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(gauge + 0.24, 0.04, 0.13), sleeperMat, count);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    const t = i / count;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    q.setFromAxisAngle(up, Math.atan2(tan.x, tan.z));
    m4.compose(new THREE.Vector3(p.x, p.y - 0.045, p.z), q, new THREE.Vector3(1, 1, 1));
    sleepers.setMatrixAt(i, m4);
  }
  sleepers.castShadow = sleepers.receiveShadow = true;
  trackGroup.add(sleepers);

  // 极薄碎石环带：枕木正下方贴地（y=surfaceY+0.006 防 Z-fighting，比枕木略宽），
  // 低饱和暖灰褐哑光 + 噪点贴图；不参与点击射线
  {
    const { minR, maxR } = trackBandR();
    const tex = makeGravelTexture();
    tex.repeat.set(48, 3);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(minR - 0.48, maxR + 0.48, 160),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.96, metalness: 0.02 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = surfaceY + 0.006;
    ring.receiveShadow = true;
    ring.castShadow = false;
    ring.name = 'track_gravel';
    trackGroup.add(ring);
  }

  // 辅助线
  helperGroup.clear();
  controlSpheres.length = 0;
  const linePts = curve.getPoints(160);
  const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
  const line = new THREE.LineLoop(lineGeo, new THREE.LineBasicMaterial({ color: '#D98E6C' }));
  line.position.y += 0.12;
  helperGroup.add(line);
  pts.forEach((p, i) => {
    const s = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 10),
      new THREE.MeshBasicMaterial({ color: '#D98E6C' }),
    );
    s.position.copy(p).y += 0.15;
    s.userData.cpIndex = i;
    helperGroup.add(s);
    controlSpheres.push(s);
  });
}

// ============================================================================
// 加载所有条目（岛屿 / 站点 / 列车 / 植被）
// ============================================================================
const entries = new Map();       // entryId -> { entry, group, reload }
const stationRoots = [];         // 供点击拾取
const labelAnchors = [];         // 每站核心主体 Box3 实测的标签锚点（顶部中心）
let surfaceY = 0.94;             // 岛屿草面世界高度（加载后实测，所有地表物体落在草坪上）

// 标签锚点：按站点核心主体 Group 的真实 Box3 计算顶部中心，不用硬编码偏移
// （真模型异步替换完成后会重算一次，见 init 中的 modelSwapListeners 注册）
function refreshLabelAnchor(i) {
  const sb = new THREE.Box3().setFromObject(stationRoots[i]);
  const sc = sb.getCenter(new THREE.Vector3());
  const lift = 0.5 + (CONFIG.stations[i].labelLift ?? 0);    // 04 抬高避开屋顶十字尖角
  labelAnchors[i] = new THREE.Vector3(sc.x, sb.max.y + lift, sc.z);
}

async function addEntry(entry, parent) {
  const group = await loadEntry(entry);
  const onLawn = entry.id !== 'island' && !entry.id.startsWith('train_');
  group.position.set(entry.position[0], entry.position[1] + (onLawn ? surfaceY : 0), entry.position[2]);
  group.rotation.set(rad(entry.rotationDeg[0]), rad(entry.rotationDeg[1]), rad(entry.rotationDeg[2]));
  parent.add(group);
  const rec = { entry, group };
  rec.reload = async () => {
    const p = rec.group.parent;
    p.remove(rec.group);
    const g = await loadEntry(rec.entry);
    g.position.copy(rec.group.position);
    g.rotation.set(rad(rec.entry.rotationDeg[0]), rad(rec.entry.rotationDeg[1]), rad(rec.entry.rotationDeg[2]));
    p.add(g);
    rec.group = g;
  };
  entries.set(entry.id, rec);
  return rec;
}

async function buildWorld() {
  const islandRec = await addEntry(CONFIG.island, scene);
  // 实测草面高度：地表站点与树木落在草坪上，轨道也随之对齐
  const grass = islandRec.group.getObjectByName('island_grass');
  if (grass) {
    // 岛体归一化会平移内层 Group，先更新世界矩阵再实测草面高度，
    // 否则 Box3 拿到的是未平移的本地坐标，站点/轨道会沉进地表
    islandRec.group.updateMatrixWorld(true);
    surfaceY = new THREE.Box3().setFromObject(grass).max.y;
    CONFIG.rail.baseY = surfaceY + 0.1;
    buildTrack();
  }
  for (const st of CONFIG.stations) {
    const root = new THREE.Group();
    root.userData.stationIndex = CONFIG.stations.indexOf(st);
    scene.add(root);
    stationRoots.push(root);
    for (const m of st.models) await addEntry(m, root);
    // 标签锚点：核心主体真实 Box3 顶部中心
    refreshLabelAnchor(CONFIG.stations.indexOf(st));
  }
  // 01/02/04 放大（须在收缩底盘前：岛半径按放大后的站点外缘计算）
  for (let i = 0; i < CONFIG.stations.length; i++) {
    const m = CONFIG.stations[i].models[0];
    if (CONFIG.stations[i].scaleBoost || m.innerBoost) await enlargeStation(i);
  }
  for (const v of CONFIG.train.vehicles) await addEntry(v, scene);
  // 安全收缩底盘（按站点 Box3 外缘），再建加厚底座侧壁；二者均不动岛体高度/缩放
  await shrinkIsland(islandRec);
  buildIslandBase();
  for (const t of CONFIG.trees) {
    const rec = await addEntry(t, scene);
    if (keepTreeInside(rec)) movedTrees.push(t.id);   // 旧树越界自动内收
  }
  addTreeClones();                                   // 复用现有树木 GLB 组团克隆
  // 地表细节：花 / 草 / 落叶 / 雪堆 / 脚印，严格避让轨道、湖湾与站点底座
  //（撒点由 buildGroundDetails 内部 R*0.84 + clear 双保险夹紧在新半径内）
  scene.add(buildGroundDetails({
    R: CONFIG.island.radius,
    y: surfaceY + 0.005,
    clear: makeClearance(),
    density: CONFIG.ground?.density ?? 1,
    footprint: CONFIG.ground?.footprint,
  }));
  // 喷泉水雾发射器就位（01 春 · 喷泉顶部）
  const fountainRec = entries.get('station_spring');
  if (fountainRec) {
    const fb = new THREE.Box3().setFromObject(fountainRec.group);
    const c = fb.getCenter(new THREE.Vector3());
    particles.setMistPosition(c.x, fb.max.y - 0.15, c.z);
  }
}

// ============================================================================
// 列车运动（永远沿车头正向行驶，禁止掉头 / 倒车；车厢按固定弧长顺轨跟随）
// ============================================================================
let trainT = 0.15;
const direction = 1;               // train_loco 正面为 +Z，与 t 递增的巡航方向一致，恒定不反向
let cruising = true;
const trainProxy = { t: trainT };

function updateTrain() {
  if (!curve) return;
  CONFIG.train.vehicles.forEach((v) => {
    const rec = entries.get(v.id);
    if (!rec) return;
    const t = wrap01(trainT - direction * v.arcDist);
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    rec.group.position.set(p.x, p.y + 0.055, p.z);
    const d = tan.clone().multiplyScalar(direction);
    rec.group.rotation.set(0, Math.atan2(d.x, d.z), 0);
  });
}

// ---- 净空检测：只允许在「岛面以内 + 轨道安全区以外 + 避开湖湾 / 站点 / 树木」散布 ----
function makeClearance() {
  const trackPts = [];
  for (let i = 0; i < 160; i++) trackPts.push(curve.getPointAt(i / 160));
  // 站点净空：按核心主体 Box3 实测半径 + 安全边距
  const stationClear = stationRoots.map((root) => {
    const b = new THREE.Box3().setFromObject(root);
    const c = b.getCenter(new THREE.Vector3());
    const size = b.getSize(new THREE.Vector3());
    return { x: c.x, z: c.z, r: Math.max(size.x, size.z) / 2 + 0.35 };
  });
  const pond = CONFIG.island.pond;
  const trees = CONFIG.trees.map((t) => ({ x: t.position[0], z: t.position[2] }));
  const R = CONFIG.island.radius;
  const TRACK_CLEAR = 0.85;        // 距铁轨中心线至少 trackHalfWidth + 安全边距
  return (x, z, r = 0.2) => {
    if (Math.hypot(x, z) + r > R * 0.86) return false;                    // 不贴岛屿外沿
    for (const p of trackPts) if (Math.hypot(x - p.x, z - p.z) < TRACK_CLEAR + r) return false;
    for (const s of stationClear) if (Math.hypot(x - s.x, z - s.z) < s.r + r) return false;
    if (Math.hypot(x - pond.offset[0], z - pond.offset[1]) < pond.radius + 0.7 + r) return false;
    for (const t of trees) if (Math.hypot(x - t.x, z - t.z) < 0.75 + r) return false;
    return true;
  };
}

// ---- 世界 Box3 水平外缘半径（8 角点距岛心最大值） --------------------------------
function boxOuterR(b) {
  let m = 0;
  for (let i = 0; i < 8; i++) {
    const x = i & 1 ? b.max.x : b.min.x;
    const z = i & 4 ? b.max.z : b.min.z;
    m = Math.max(m, Math.hypot(x, z));
  }
  return m;
}

// ---- 轨道水平半径带（采样闭合曲线） ------------------------------------------------
function trackBandR() {
  let minR = Infinity, maxR = 0;
  if (curve) {
    for (let i = 0; i < 160; i++) {
      const p = curve.getPointAt(i / 160);
      const r = Math.hypot(p.x, p.z);
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
    }
  }
  return { minR, maxR };
}

// ---- 安全收缩底盘半径：按 4 站点真实 Box3 外缘收紧 ----------------------------------
// 只改岛面几何外缘半径与撒点范围；岛体高度与缩放不变 → surfaceY / 池塘 waterY /
// 海豚 / 站点 / 镜头坐标零变化
async function shrinkIsland(islandRec) {
  if (CONFIG.island.shrinkEnabled === false) {
    console.info(`[island] 底盘半径锁定（shrinkEnabled=false），保持 R=${CONFIG.island.radius}`);
    return;
  }
  const stationOuter = Math.max(
    ...stationRoots.map((r) => boxOuterR(new THREE.Box3().setFromObject(r))),
    0,
  );
  const { maxR: trackOuter } = trackBandR();
  const margin = CONFIG.island.outerMargin ?? 1.1;
  const newR = Math.max(stationOuter, trackOuter + 0.6) + margin;
  if (newR >= CONFIG.island.radius - 0.01) {
    console.info(`[island] 底盘半径保持 ${CONFIG.island.radius}（maxStationOuterR=${stationOuter.toFixed(2)}，无需收缩）`);
    return;
  }
  const oldR = CONFIG.island.radius;
  CONFIG.island.radius = +newR.toFixed(2);
  console.info(`[island] 底盘半径 ${oldR} → ${CONFIG.island.radius}（maxStationOuterR=${stationOuter.toFixed(2)} + margin ${margin}，轨道外缘 ${trackOuter.toFixed(2)}）`);
  await islandRec.reload();
  // 防御性复测：岛体缩放不变时 surfaceY 必然不变；万一漂移则重建轨道（站点/池塘 y 不受影响）
  const grass = islandRec.group.getObjectByName('island_grass');
  if (grass) {
    islandRec.group.updateMatrixWorld(true);
    const sy = new THREE.Box3().setFromObject(grass).max.y;
    if (Math.abs(sy - surfaceY) > 1e-4) {
      surfaceY = sy;
      CONFIG.rail.baseY = surfaceY + 0.1;
      buildTrack();
      console.warn('[island] surfaceY 漂移，已同步轨道高度:', surfaceY.toFixed(4));
    }
  }
}

// ---- 站点真实顶点 XZ 到岛心半径范围（不用 Box3 空域角点） ---------------------------
const _vrV = new THREE.Vector3();
function vertexRadiusRange(root) {
  root.updateWorldMatrix(true, true);
  let rIn = Infinity;
  let rOut = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;                                  // Points（水滴）等非网格跳过
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      _vrV.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      const r = Math.hypot(_vrV.x, _vrV.z);
      if (r < rIn) rIn = r;
      if (r > rOut) rOut = r;
    }
  });
  if (!isFinite(rIn)) rIn = 0;
  return { rIn, rOut };
}

// ---- 01/02/04 站点放大：真实顶点半径判据 [路基外缘+0.1, 岛半径-0.15]，卡界自动降档 ----
// scaleBoost 模式（01/04）：整站等比放大（04 配置已写 2.625 → boost 1.0 仅校验）
// innerBoost 模式（02）：草垫保持当前，仅绿树簇 + 小长椅放大 1.5~1.7x（贴地不悬空）
// 真模型异步替换后复测只降不升 → 必收敛；喷泉水体按缩放后 Box3 构建自动同步
async function enlargeStation(i) {
  const st = CONFIG.stations[i];
  const model = st.models[0];
  const rec = entries.get(model.id);
  if (!rec || (!st.scaleBoost && !model.innerBoost)) return;
  if (model.fixed) {
    console.info(`[station] ${st.id} 手动锚定（fixed），跳过 enlargeStation 自动修正`);
    return;
  }
  if (st._enlarging) return;
  st._enlarging = true;
  try {
    const innerMode = !st.scaleBoost && !!model.innerBoost;
    if (st._scaleBase === undefined) st._scaleBase = model.scaleMultiplier ?? 1;
    if (st._boost === undefined) st._boost = st.scaleBoost ?? model.innerBoost ?? 1;
    const floor = innerMode ? (model.innerBoostMin ?? 1.5) : 1.0;
    const mIn = model.boundsIn ?? 0.1;                       // 内缘余量（04 用 0.2）
    const mOut = model.boundsOut ?? 0.15;                    // 外缘余量（04 用 0.3）
    const rMin = trackBandR().maxR + 0.48 + mIn;             // 路基外缘 + mIn
    const rMax = () => CONFIG.island.radius - mOut;
    const EPS = 0.05;
    const mp = model.position;
    const th = Math.atan2(mp[2], mp[0]);
    let rIn = 0;
    let rOut = 0;
    for (let attempt = 0; attempt < 16; attempt++) {
      if (innerMode) model.innerBoost = +st._boost.toFixed(3);
      else model.scaleMultiplier = +(st._scaleBase * st._boost).toFixed(3);
      await rec.reload();
      rec.group.position.x = mp[0];                          // reload 复制旧位，对齐 entry
      rec.group.position.z = mp[2];
      rec.group.updateMatrixWorld(true);
      ({ rIn, rOut } = vertexRadiusRange(rec.group));
      console.info(`[station] ${st.id} ${innerMode ? 'innerBoost' : 'scale'}=${innerMode ? model.innerBoost : model.scaleMultiplier} 顶点界[${rIn.toFixed(2)}, ${rOut.toFixed(2)}] 目标界[${rMin.toFixed(2)}, ${rMax().toFixed(2)}]`);
      if (rIn >= rMin - EPS && rOut <= rMax() + EPS) break;  // 界内，完成
      // 沿原 θ 微挪 r 居中
      const half = (rOut - rIn) / 2;
      const mid = (rIn + rOut) / 2;
      const lo = rMin + half - EPS;
      const hi = rMax() - half + EPS;
      const d = Math.hypot(mp[0], mp[2]);
      if (lo <= hi) {
        const nd = d + Math.min(Math.max(mid, lo), hi) - mid;
        if (Math.abs(nd - d) > 0.005) {
          mp[0] = +(Math.cos(th) * nd).toFixed(2);
          mp[2] = +(Math.sin(th) * nd).toFixed(2);
          continue;
        }
      }
      if (st._boost <= floor + 0.001) break;                 // 到下限仍卡界：保持该档
      st._boost = Math.max(floor, st._boost - 0.0625);       // 降档复测
    }
    refreshLabelAnchor(i);                                   // 刷新标签锚点（镜头不动）
    console.info(`[station] ${st.id} 完成: ${innerMode ? `innerBoost ${model.innerBoost}` : `scaleMultiplier ${model.scaleMultiplier}`}，r=${Math.hypot(mp[0], mp[2]).toFixed(2)}，顶点余量 内=${(rIn - rMin).toFixed(2)} 外=${(rMax() - rOut).toFixed(2)}`);
    // 贴地修正：按世界 minY 重算 yOffset，严格贴合 surfaceY（04 底座/台阶防陷地/悬空）
    if (model.reGround) {
      rec.group.updateMatrixWorld(true);
      const minY = new THREE.Box3().setFromObject(rec.group).min.y;
      const dy = surfaceY - minY;
      if (Math.abs(dy) > 0.01) {
        model.yOffset = +((model.yOffset || 0) + dy).toFixed(3);
        await rec.reload();
        rec.group.position.x = mp[0];
        rec.group.position.z = mp[2];
        console.info(`[station] ${st.id} 贴地修正 yOffset → ${model.yOffset}（minY 偏差 ${dy.toFixed(3)}）`);
      }
    }
  } finally {
    st._enlarging = false;
  }
}

// ---- 加厚浮岛底座（世界空间侧壁，不进入 island inner → 岛顶面 y=0 / waterY 零变化） --
// 微倒角上沿 + 暖棕陶土圆台侧壁 + 底部径向渐变投影；不参与任何点击射线
let islandBaseWall = null;
let underglowTexture = null;
function makeUnderglowTexture() {
  if (underglowTexture) return underglowTexture;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 128);
  g.addColorStop(0, 'rgba(110,95,78,0.34)');
  g.addColorStop(0.55, 'rgba(110,95,78,0.15)');
  g.addColorStop(1, 'rgba(110,95,78,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  underglowTexture = new THREE.CanvasTexture(cv);
  return underglowTexture;
}
function buildIslandBase() {
  const rec = entries.get('island');
  if (!rec) return;
  if (islandBaseWall) { scene.remove(islandBaseWall); islandBaseWall = null; }
  const inner = rec.group.userData.inner;
  const s = inner ? Math.abs(inner.scale.x) : 1;
  const rimR = CONFIG.island.radius * 0.985 * s;           // 草盘外缘世界半径
  const bw = CONFIG.island.baseWall || {};
  const depth = bw.depth ?? 1.15;
  const shrink = bw.bottomShrink ?? 0.95;
  const g = new THREE.Group();
  g.name = 'island_basewall';
  const solid = (geo, color, roughness, y, name) => {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02 }));
    m.position.y = y;
    m.name = name;
    m.castShadow = false;                                  // 悬空侧壁无接收面，关掉省阴影图
    m.receiveShadow = false;
    g.add(m);
    return m;
  };
  // 微倒角上沿（厚 0.22）：草盘下缘 → 侧壁的圆润过渡
  solid(new THREE.CylinderGeometry(rimR + 0.012, rimR * 0.868, 0.22, 96), '#C8A87E', 0.9, -0.09, 'island_chamfer');
  // 暖棕陶土圆台侧壁：向下延展 depth，底部收窄 shrink，低模哑光
  solid(new THREE.CylinderGeometry(rimR * 0.868, rimR * 0.868 * shrink, depth, 96), '#B08A5E', 0.92, -0.2 - depth / 2, 'island_wall');
  // 底座正下方柔和浅暖灰径向渐变投影（depthWrite:false，无锯齿）
  const glow = new THREE.Mesh(
    new THREE.CircleGeometry(rimR * 1.5, 48),
    new THREE.MeshBasicMaterial({ map: makeUnderglowTexture(), transparent: true, depthWrite: false }),
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = -0.24 - depth;
  glow.name = 'island_underglow';
  glow.castShadow = false;
  glow.receiveShadow = false;
  g.add(glow);
  g.traverse((o) => { o.raycast = () => {}; });            // 严禁干扰池塘/列车点击射线
  scene.add(g);
  islandBaseWall = g;
}

// ---- 旧树越界自动内收（同方位角沿径向内移，避开铁轨/站点净空），返回是否移动过 ------
function keepTreeInside(rec) {
  if (rec.entry.fixed) return false;                       // 手动锚定：不内收
  const R = CONFIG.island.radius;
  const b = new THREE.Box3().setFromObject(rec.group);
  const outer = boxOuterR(b);
  if (outer <= R - 0.45) return false;
  const size = b.getSize(new THREE.Vector3());
  const canopyR = Math.max(size.x, size.z) / 2;
  const p = rec.group.position;
  const d = Math.hypot(p.x, p.z) || 1;
  const target = Math.max(1.5, R - 0.45 - canopyR);
  const az = Math.atan2(p.z, p.x);
  const clearFn = makeClearance();
  let nx = Math.cos(az) * target;
  let nz = Math.sin(az) * target;
  for (const da of [0.1, -0.1, 0.22, -0.22, 0.38, -0.38, 0.6, -0.6]) {
    const x = Math.cos(az + da) * target;
    const z = Math.sin(az + da) * target;
    if (clearFn(x, z, canopyR * 0.5)) { nx = x; nz = z; break; }
  }
  rec.entry.position[0] = +nx.toFixed(2);
  rec.entry.position[2] = +nz.toFixed(2);
  p.x = nx;
  p.z = nz;
  console.info(`[trees] 旧树内收 ${rec.entry.id}: 半径 ${d.toFixed(2)} → ${Math.hypot(nx, nz).toFixed(2)}（外缘 ${outer.toFixed(2)} > 界 ${(R - 0.45).toFixed(2)}）`);
  return true;
}

// ---- 季节扇区工具：象限边界放错季树是红线，落点/挪移一律按扇区硬约束 -------------
// config 四季象限：春 0~90° · 冬 90~180° · 秋 180~270° · 夏 270~360°
function sectorOfDeg(azDeg) {
  const a = ((azDeg % 360) + 360) % 360;
  if (a < 90) return 'spring';
  if (a < 180) return 'winter';
  if (a < 270) return 'autumn';
  return 'summer';
}
// 方位角到某季节扇区的角距（度，扇区内为 0）
function azSectorDist(azDeg, sector) {
  const a = ((azDeg % 360) + 360) % 360;
  const ranges = { spring: [0, 90], winter: [90, 180], autumn: [180, 270], summer: [270, 360] };
  const [s0, s1] = ranges[sector] || [0, 0];
  const mid = (s0 + s1) / 2;
  const half = (s1 - s0) / 2;
  const diff = Math.abs(((a - mid) % 360 + 540) % 360 - 180);
  return Math.max(0, diff - half);
}
// 固定种子伪随机（克隆树/石板布局用，保证每次加载稳定可复现）
function makeRnd(seed) {
  let s = (seed ?? 1) >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
// 每季安全域：θ_mid ± 24°（θ_mid 为四季象限中轴 45/135/225/315°，与岛面 shader 纯色中心角一致）
const SEASON_ZONE_HALF_DEG = 24;
function treeSeasonOf(idOrLabel) {
  if (/sakura/.test(idOrLabel)) return 'spring';
  if (/palm/.test(idOrLabel)) return 'summer';
  if (/autumn/.test(idOrLabel)) return 'autumn';
  if (/pine/.test(idOrLabel)) return 'winter';
  return null;
}

// ---- 复用现有树木 GLB 组团克隆（零新模型；保持原材质/阴影） --------------------------
// 每棵同时满足：centerDist + canopyR <= R-0.5 · 避开轨道净空 · 距池塘石框 >= canopyR+0.45
// · 不侵入站点 Box3（makeClearance）· 站点正前方留路不挡 01~04 镜头
const newTrees = [];
function addTreeClones() {
  const cfg = CONFIG.treeClones;
  if (!cfg?.enabled) return;
  const rnd = makeRnd(cfg.seed);                           // 固定种子：布局稳定可复现
  const R = CONFIG.island.radius;
  const clearFn = makeClearance();
  const pond = CONFIG.island.pond;
  const pondSafe = Math.hypot(pond.offset[0], pond.offset[1]) + pond.radius + 0.45;
  const srcIds = {
    spring: 'tree_sakura_1', summer: 'tree_palm_1',
    autumn: 'tree_autumn_1', winter: 'tree_pine_1',
  };
  const { minR: tIn } = trackBandR();
  const clusterPattern = [1, 2, 1];                          // 3 组/季 → 全岛 16 棵
  for (const st of CONFIG.stations) {
    const srcRec = entries.get(srcIds[st.season]);
    if (!srcRec) continue;
    const mp = st.models[0].position;
    const stAz = Math.atan2(mp[2], mp[0]);
    const stDist = Math.hypot(mp[0], mp[2]);
    for (let c = 0; c < Math.min(cfg.perSeason, clusterPattern.length); c++) {
      const side = c === 1 ? -1 : 1;                         // 站点侧后方左右交替
      const az = stAz + side * (0.5 + rnd() * 0.28);
      for (let k = 0; k < clusterPattern[c]; k++) {
        const clone = srcRec.group.clone(true);
        clone.scale.setScalar(cfg.scaleMin + rnd() * (cfg.scaleMax - cfg.scaleMin));
        clone.rotation.y = rnd() * Math.PI * 2;
        clone.updateMatrixWorld(true);
        const cs = new THREE.Box3().setFromObject(clone).getSize(new THREE.Vector3());
        const canopyR = Math.max(cs.x, cs.z) / 2;
        let placed = false;
        for (let tries = 0; tries < 30 && !placed; tries++) {
          const outerBand = tries < 18;                      // 优先站点圈外后方，其次内圈角落
          const rr = outerBand
            ? stDist + 0.9 + rnd() * 1.6
            : 6.8 + rnd() * Math.max(0.5, tIn - 8.1);
          const aa = az + (rnd() - 0.5) * 0.24;
          if (azSectorDist(aa * 180 / Math.PI, st.season) > SEASON_ZONE_HALF_DEG) continue;   // 跨季红线
          const x = Math.cos(aa) * rr;
          const z = Math.sin(aa) * rr;
          if (Math.hypot(x, z) + canopyR > R - 0.5) continue;
          if (Math.hypot(x - pond.offset[0], z - pond.offset[1]) < pondSafe + canopyR) continue;
          if (Math.abs(Math.atan2(Math.sin(aa - stAz), Math.cos(aa - stAz))) < 0.14
            && Math.abs(rr - stDist) < 2.6) continue;        // 站点正前方：留给石板路与镜头
          if (!clearFn(x, z, canopyR * 0.55)) continue;
          clone.position.set(x, surfaceY, z);
          placed = true;
        }
        if (!placed) { console.info(`[trees] ${st.season} 克隆树无安全位，跳过`); continue; }
        clone.name = `tree_clone_${st.season}_${c}_${k}`;
        scene.add(clone);
        newTrees.push({ label: clone.name, obj: clone });
      }
    }
  }
  console.info(`[trees] 新增克隆树 ${newTrees.length} 棵`);
}

// ---- 轨道内圈石板位置登记（供树 vs 石板重合校验） ----------------------------------
const stonePlacements = [];

// ---- 四向石板小路：中央池塘石框外缘 → 内轨前（仅轨道内圈一段，不穿插轨条） ------------
// 扁平不规则低模圆石（7 边扁圆柱）错落贴地，奶油灰呼应池塘石沿；不参与点击射线
function buildStonePaths() {
  stonePlacements.length = 0;
  const pond = CONFIG.island.pond;
  const pondOuter = Math.hypot(pond.offset[0], pond.offset[1]) + pond.radius + 0.55;
  const { minR: tIn } = trackBandR();
  const placements = [];
  CONFIG.stations.forEach((st) => {
    const mp = st.models[0].position;
    const az = Math.atan2(mp[2], mp[0]);                     // 站点方位 = 该季扇区中轴方向
    // 只保留内圈段：池塘石框外缘 → 内轨前；轨道外圈（含喷泉前广场外）石板一律不生成
    const segs = [
      [pondOuter, tIn - 0.55],
    ];
    for (const [r0, r1] of segs) {
      if (r1 - r0 < 0.7) continue;
      const n = Math.max(3, Math.round((r1 - r0) / 0.8));
      for (let i = 0; i <= n; i++) {
        const rr = r0 + ((r1 - r0) * i) / n + (Math.random() - 0.5) * 0.14;
        const aa = az + (Math.random() - 0.5) * 0.05;
        placements.push({ x: Math.cos(aa) * rr, z: Math.sin(aa) * rr, s: 0.26 + Math.random() * 0.16 });
      }
    }
  });
  if (!placements.length) return;
  const rnd = makeRnd((CONFIG.treeClones?.seed ?? 1) + 7);   // 固定种子：石板布局稳定可复现
  const geo = new THREE.CylinderGeometry(1, 1.08, 1, 7);
  const inst = new THREE.InstancedMesh(
    geo,
    new THREE.MeshStandardMaterial({ color: '#D9CDB4', roughness: 0.95, metalness: 0.02 }),
    placements.length,
  );
  const dummy = new THREE.Object3D();
  placements.forEach((p, i) => {
    dummy.position.set(p.x, surfaceY + 0.014, p.z);
    dummy.rotation.set(0, rnd() * Math.PI, 0);
    dummy.scale.set(p.s, p.s * 0.3, p.s * (0.8 + rnd() * 0.35));
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    stonePlacements.push({ x: p.x, z: p.z, r: p.s * 1.15 });   // 登记外接半径
  });
  inst.castShadow = false;
  inst.receiveShadow = true;
  inst.name = 'stone_paths';
  inst.raycast = () => {};
  scene.add(inst);
}

// ---- 树挪移：以原方位角/半径为偏好环形搜索全约束空位 -------------------------------
// 约束：不出底盘（R-0.45）· 池塘安全距 · 轨道/站点净空（makeClearance）·
// 树间距（canopyR_A+canopyR_B+0.35）· 石板路（stoneR+trunkR+0.45）
function treeSpotFree(x, z, self, trees) {
  const trunkR = Math.max(0.15, self.canopyR * 0.18);
  for (const o of trees) {
    if (o === self || !o.obj.parent) continue;
    const need = self.canopyR + o.canopyR + 0.35;
    if (Math.hypot(x - o.obj.position.x, z - o.obj.position.z) < need) return false;
  }
  for (const s of stonePlacements) {
    if (Math.hypot(x - s.x, z - s.z) < s.r + trunkR + 0.45) return false;
  }
  return true;
}
function relocateTree(t, trees) {
  const R = CONFIG.island.radius;
  const pond = CONFIG.island.pond;
  const pondSafe = Math.hypot(pond.offset[0], pond.offset[1]) + pond.radius + 0.45;
  const clearFn = makeClearance();
  const p = t.obj.position;
  const d0 = Math.hypot(p.x, p.z) || 1;
  const az0 = Math.atan2(p.z, p.x);
  const homeSeason = treeSeasonOf(t.label);
  const azStep = [0, 0.14, -0.14, 0.28, -0.28, 0.45, -0.45, 0.7, -0.7, 1.0, -1.0];
  const rMul = [1, 1.08, 0.92, 1.16, 0.84, 1.28, 0.74];
  for (const rm of rMul) {
    for (const da of azStep) {
      const azDeg = (az0 + da) * 180 / Math.PI;
      if (homeSeason && azSectorDist(azDeg, homeSeason) > SEASON_ZONE_HALF_DEG) continue;   // 跨季红线
      const rr = Math.min(d0 * rm, R - 0.5 - t.canopyR);
      if (rr < 2.5) continue;
      const x = Math.cos(az0 + da) * rr;
      const z = Math.sin(az0 + da) * rr;
      if (Math.hypot(x, z) + t.canopyR > R - 0.45) continue;
      if (Math.hypot(x - pond.offset[0], z - pond.offset[1]) < pondSafe + t.canopyR) continue;
      if (!clearFn(x, z, t.canopyR * 0.55)) continue;
      if (!treeSpotFree(x, z, t, trees)) continue;
      const old = `(${p.x.toFixed(2)}, ${p.z.toFixed(2)})`;
      p.x = x;
      p.z = z;
      if (!t.isClone) {
        const en = CONFIG.trees.find((e) => e.id === t.label);
        if (en) { en.position[0] = +x.toFixed(2); en.position[2] = +z.toFixed(2); }
      }
      console.info(`[trees] 挪移 ${t.label}: ${old} → (${x.toFixed(2)}, ${z.toFixed(2)})`);
      return true;
    }
  }
  return false;
}
function removeCloneTree(t, trees) {
  t.obj.parent && t.obj.parent.remove(t.obj);
  const i = newTrees.findIndex((n) => n.label === t.label);
  if (i >= 0) newTrees.splice(i, 1);
  console.info(`[trees] 区域拥挤且无安全空位，移除克隆树 ${t.label}（保留原景树）`);
}

// ---- 全局重合排查：树 vs 轨道内圈石板、树 vs 树 ------------------------------------
// 原景树优先保留：能挪则挪；克隆树挪不开才移除并记录
// ---- 收集全部树（原景树 + 克隆树），含缩放后真实树冠水平外扩半径 ---------------------
function collectAllTrees() {
  const trees = [];
  for (const t of CONFIG.trees) {
    const rec = entries.get(t.id);
    if (!rec) continue;
    const size = new THREE.Box3().setFromObject(rec.group).getSize(new THREE.Vector3());
    trees.push({ label: t.id, obj: rec.group, isClone: false, fixed: !!t.fixed, canopyR: Math.max(size.x, size.z) / 2 });
  }
  for (const nt of newTrees) {
    const size = new THREE.Box3().setFromObject(nt.obj).getSize(new THREE.Vector3());
    trees.push({ label: nt.label, obj: nt.obj, isClone: true, fixed: false, canopyR: Math.max(size.x, size.z) / 2 });
  }
  return trees;
}

// ---- 清跨季树：每季限 θ_mid ± 36° 安全域，越域树挪回本季（挤则删克隆树） ------------
function sweepCrossSeasonTrees() {
  const trees = collectAllTrees();
  let moved = 0;
  let removed = 0;
  for (const t of trees) {
    if (!t.obj.parent || t.fixed) continue;                // 手动锚定：不跨季挪移
    const season = treeSeasonOf(t.label);
    if (!season) continue;
    const az = Math.atan2(t.obj.position.z, t.obj.position.x) * 180 / Math.PI;
    if (azSectorDist(az, season) <= SEASON_ZONE_HALF_DEG) continue;
    if (relocateTree(t, trees)) moved++;
    else if (t.isClone) { removeCloneTree(t, trees); removed++; }
    else console.warn('[trees] 原景树跨季安全域且挪移失败（保持原位）:', t.label);
  }
  if (moved || removed) {
    console.info(`[trees] 跨季归位完成：挪移 ${moved} 棵，移除克隆 ${removed} 棵`);
  }
  return { moved, removed };
}

function resolveTreeOverlaps() {
  if (!stonePlacements.length && !newTrees.length) return;
  const trees = collectAllTrees();
  const alive = (t) => !!t.obj.parent;
  const trunkR = (t) => Math.max(0.15, t.canopyR * 0.18);
  let moves = 0;
  let removed = 0;
  // ⓪ 树 vs 站点真实 Box3（XZ 相交，圆测速判会漏角-角穿插）：
  //   侵入放大站点（如 04 左下屋檐/墙角、偏棚）的树挪开，克隆挪不开才删除
  const stationBoxes = stationRoots
    .map((r) => new THREE.Box3().setFromObject(r))
    .filter((b) => isFinite(b.min.x));
  const hitStation = (t) => {
    const b = new THREE.Box3().setFromObject(t.obj);
    return stationBoxes.some((s) =>
      b.min.x < s.max.x && b.max.x > s.min.x && b.min.z < s.max.z && b.max.z > s.min.z);
  };
  let sGuard = 10;
  let sChanged = true;
  while (sChanged && sGuard-- > 0) {
    sChanged = false;
    for (const t of trees) {
      if (!alive(t) || t.fixed || !hitStation(t)) continue;
      if (relocateTree(t, trees)) { moves++; sChanged = true; }
      else if (t.isClone) { removeCloneTree(t, trees); removed++; sChanged = true; }
      else console.warn('[trees] 原景树侵入站点 Box3 且挪移失败（保持原位）:', t.label);
    }
  }
  // ① 树 vs 石板：压住/贴着石板路的树挪离中轴（春樱/夏棕榈/秋红橙/冬松内圈均在排查内）
  for (const t of trees) {
    if (!alive(t) || t.fixed) continue;
    const hit = stonePlacements.some((s) =>
      Math.hypot(t.obj.position.x - s.x, t.obj.position.z - s.z) < s.r + trunkR(t) + 0.45);
    if (!hit) continue;
    if (relocateTree(t, trees)) moves++;
    else if (t.isClone) { removeCloneTree(t, trees); removed++; }
  }
  // ② 树 vs 树：两两中心距 >= canopyR_A + canopyR_B + 0.35（如夏秋交界外圈穿模）
  let guard = 60;
  let changed = true;
  while (changed && guard-- > 0) {
    changed = false;
    for (let i = 0; i < trees.length && !changed; i++) {
      if (!alive(trees[i]) || trees[i].fixed) continue;
      for (let j = i + 1; j < trees.length; j++) {
        if (!alive(trees[j]) || trees[j].fixed) continue;
        const a = trees[i];
        const b = trees[j];
        const need = a.canopyR + b.canopyR + 0.35;
        if (Math.hypot(a.obj.position.x - b.obj.position.x, a.obj.position.z - b.obj.position.z) >= need) continue;
        // 克隆树优先挪；同原景树挪树冠小的一棵；都挪不开才移除克隆树
        const mover = a.isClone !== b.isClone ? (a.isClone ? a : b) : (a.canopyR <= b.canopyR ? a : b);
        const keeper = mover === a ? b : a;
        if (relocateTree(mover, trees)) moves++;
        else if (mover.isClone) { removeCloneTree(mover, trees); removed++; }
        else if (relocateTree(keeper, trees)) moves++;
        else if (keeper.isClone) { removeCloneTree(keeper, trees); removed++; }
        else console.warn('[trees] 两棵原景树无法错开且无克隆树可移除:', a.label, b.label);
        changed = true;
        break;
      }
    }
  }
  console.info(`[trees] 重合排查完成：挪移 ${moves} 棵，移除克隆 ${removed} 棵，在场树 ${trees.filter(alive).length} 棵`);
}

// ---- 火车头小烟团（轻量对象池）：世界坐标锁定，轨后拖尾上升淡出 ---------------------
const smoke = { pool: [], cursor: 0, timer: 0 };
function setupSmoke() {
  const cfg = CONFIG.train.smoke;
  if (!cfg?.enabled) return;
  const geo = new THREE.SphereGeometry(0.11, 8, 6);
  for (let i = 0; i < cfg.count; i++) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color: '#FFFFFF', transparent: true, opacity: 0, depthWrite: false,
    }));
    m.castShadow = false;
    m.visible = false;
    m.raycast = () => {};                                    // 不参与任何点击射线
    scene.add(m);
    smoke.pool.push({ mesh: m, age: 0, life: 0, active: false, driftX: 0, driftZ: 0 });
  }
}
function smokeUpdate(dt) {
  const cfg = CONFIG.train.smoke;
  if (!cfg?.enabled || !smoke.pool.length) return;
  smoke.timer -= dt;
  if (smoke.timer <= 0) {
    smoke.timer = cfg.interval * (0.85 + Math.random() * 0.3);
    const rec = entries.get('train_loco');
    if (rec) {
      // 发射口：loco_chimney 子网格顶面中心 + 配置偏移；真模型替换后回退整组 Box3 顶面
      let p = null;
      const ch = rec.group.getObjectByName('loco_chimney');
      if (ch) {
        const b = new THREE.Box3().setFromObject(ch);
        p = new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2);
      } else {
        const b = new THREE.Box3().setFromObject(rec.group);
        p = new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2);
      }
      const puff = smoke.pool[smoke.cursor++ % smoke.pool.length];
      puff.active = true;
      puff.age = 0;
      puff.life = cfg.lifeMin + Math.random() * (cfg.lifeMax - cfg.lifeMin);
      puff.driftX = (Math.random() - 0.5) * cfg.drift * 2;
      puff.driftZ = (Math.random() - 0.5) * cfg.drift * 2;
      puff.mesh.position.copy(p).add(new THREE.Vector3().fromArray(cfg.offset));
      puff.mesh.visible = true;
    }
  }
  for (const puff of smoke.pool) {
    if (!puff.active) continue;
    puff.age += dt;
    const k = puff.age / puff.life;
    if (k >= 1) {
      puff.active = false;
      puff.mesh.visible = false;
      puff.mesh.material.opacity = 0;
      continue;
    }
    puff.mesh.scale.setScalar(cfg.sizeMin + (cfg.sizeMax - cfg.sizeMin) * k);
    puff.mesh.position.y += cfg.rise * dt;
    puff.mesh.position.x += puff.driftX * dt;
    puff.mesh.position.z += puff.driftZ * dt;
    puff.mesh.material.opacity = cfg.opacity * (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85);
  }
}

// ---- 最终空间自检：所有地面物体水平包络必须落在底盘顶面内（撒点由构造保证 R*0.84 界内） --
const movedTrees = [];
function auditIslandBounds() {
  const R = CONFIG.island.radius;
  let maxOuter = 0;
  let worst = '';
  const check = (label, obj) => {
    if (!obj) return 0;
    const m = boxOuterR(new THREE.Box3().setFromObject(obj));
    if (m > maxOuter) { maxOuter = m; worst = label; }
    return m;
  };
  stationRoots.forEach((r, i) => check(`station_${CONFIG.stations[i].id}`, r));
  for (const t of CONFIG.trees) check(`tree_${t.id}`, entries.get(t.id)?.group);
  newTrees.forEach((t) => check(t.label, t.obj));
  check('track', trackGroup);
  check('stone_paths', scene.getObjectByName('stone_paths'));
  check('basewall', islandBaseWall);
  const ok = maxOuter <= R;
  console.info(`[audit] 底盘半径 R=${R.toFixed(2)}｜最靠边=${worst} outer=${maxOuter.toFixed(2)}｜剩余安全距=${(R - maxOuter).toFixed(2)}｜${ok ? '全部在界内 ✓' : '存在越界，自动内收'}`);
  if (!ok) {
    for (const t of CONFIG.trees) {
      const rec = entries.get(t.id);
      if (rec && boxOuterR(new THREE.Box3().setFromObject(rec.group)) > R && keepTreeInside(rec)) {
        movedTrees.push(t.id);
      }
    }
    newTrees.forEach((t) => {
      const b = new THREE.Box3().setFromObject(t.obj);
      if (boxOuterR(b) <= R) return;
      const size = b.getSize(new THREE.Vector3());
      const canopyR = Math.max(size.x, size.z) / 2;
      const p = t.obj.position;
      const d = Math.hypot(p.x, p.z) || 1;
      const target = Math.max(1.5, R - 0.45 - canopyR);
      p.x *= target / d;
      p.z *= target / d;
      console.info(`[audit] 克隆树内收 ${t.label}`);
    });
  }
}

// ============================================================================
// 四季环境切换（GSAP 平滑过渡）
// ============================================================================
const particles = new SeasonParticles(scene, CONFIG.particles.textures);
let pondMesh = null;
let crownMesh = null;
let summerActive = false;
let ripples = [];

function tweenColor(colorObj, hex, dur) {
  const c = new THREE.Color(hex);
  gsap.to(colorObj, { r: c.r, g: c.g, b: c.b, duration: dur, ease: 'sine.inOut' });
}

// 背景与雾色：奶油白 #F7F3EB 与站点 themeColor 按 15%~25% 柔和混色
const CREAM = new THREE.Color('#F7F3EB');
function seasonBaseColor(key) {
  const st = CONFIG.stations.find((s) => s.season === key);
  if (!st) return CREAM.clone();
  return CREAM.clone().lerp(new THREE.Color(st.themeColor), 0.2);
}

function applySeason(key, dur = 1.6) {
  const s = CONFIG.seasons[key];
  if (!s) return;
  const bg = seasonBaseColor(key);
  gsap.to(scene.background, { r: bg.r, g: bg.g, b: bg.b, duration: dur, ease: 'sine.inOut' });
  const fogC = bg.clone().lerp(CREAM, 0.25);
  gsap.to(scene.fog.color, { r: fogC.r, g: fogC.g, b: fogC.b, duration: dur, ease: 'sine.inOut' });
  gsap.to(scene.fog, { near: s.fogNear, far: s.fogFar, duration: dur, ease: 'sine.inOut' });
  tweenColor(hemi.color, s.hemiSky, dur);
  tweenColor(hemi.groundColor, s.hemiGround, dur);
  gsap.to(hemi, { intensity: s.hemiIntensity, duration: dur });
  tweenColor(sun.color, s.sunColor, dur);
  gsap.to(sun, { intensity: s.sunIntensity, duration: dur });
  // 冬季点亮暖黄窗户与路灯
  glowRegistry.forEach((m) => {
    gsap.to(m, { emissiveIntensity: (m.userData.baseEmissive ?? 1) * s.glow, duration: dur });
  });
  particles.setActive(s.particle);
  particles.setMistActive(false);   // 01 春站喷泉已由程序化蓝青水滴呈现，关闭旧版白色喷雾（SeasonParticles mist）
  summerActive = key === 'summer';
}

// ============================================================================
// 交互状态机：overview / traveling / focused
// ============================================================================
let state = 'overview';
let focusedStation = -1;

const panel = document.getElementById('panel');
const labelsLayer = document.getElementById('labels');
const labelEls = [];

function dimUI(on) { document.body.classList.toggle('ui-dim', on); }

function setNavActive(i) {
  document.querySelectorAll('#station-nav button').forEach((b, bi) => {
    b.classList.toggle('active', bi === i);
  });
}

function goToStation(i) {
  if (state === 'traveling') {
    // 允许随时跳转：先杀掉进行中的补间
    gsap.killTweensOf(trainProxy);
    gsap.killTweensOf(camera.position);
    gsap.killTweensOf(orbit.target);
  }
  hidePanel();
  const st = CONFIG.stations[i];
  const cur = wrap01(trainT);
  // 正向剩余弧长：始终沿车头方向绕环形铁轨向前驶到目标站，绝不掉头
  let delta = (st.trackT - cur + 1) % 1;
  // 已在目标点极近范围：直接判定到站，不无意义绕满一圈
  if (delta < 0.004 || delta > 0.996) delta = 0;
  state = 'traveling';
  cruising = false;
  orbit.enabled = false;
  dimUI(true);
  setNavActive(i);

  const dur = delta === 0 ? 0.6 : 1.3 + delta * 4.5;
  trainProxy.t = cur;
  // progress 从 currentT 单调推进到 currentT + delta，采样时取模过 0/1 接缝
  gsap.to(trainProxy, {
    t: cur + delta, duration: dur, ease: 'power2.inOut',
    onUpdate: () => { trainT = trainProxy.t; },
  });
  // 进站定格：整体沿相机右方向偏移，让站点主体视觉居中在左侧空白区（避开右侧面板）
  const camPos = new THREE.Vector3().fromArray(st.camPos);
  const camTgt = new THREE.Vector3().fromArray(st.camTarget);
  const camFwd = camTgt.clone().sub(camPos).normalize();
  const camRight = new THREE.Vector3().crossVectors(camFwd, new THREE.Vector3(0, 1, 0)).normalize();
  const halfW = camPos.distanceTo(camTgt)
    * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
  const sideOff = camRight.multiplyScalar(halfW * 0.28);
  camPos.add(sideOff);
  camTgt.add(sideOff);
  gsap.to(camera.position, {
    x: camPos.x, y: camPos.y, z: camPos.z,
    duration: Math.max(1.2, dur * 0.85), ease: 'power2.inOut',
  });
  gsap.to(orbit.target, {
    x: camTgt.x, y: camTgt.y, z: camTgt.z,
    duration: Math.max(1.2, dur * 0.85), ease: 'power2.inOut',
    onComplete: () => {
      state = 'focused';
      focusedStation = i;
      orbit.enabled = false;      // 到站锁定视角
      showPanel(i);
    },
  });
  applySeason(st.season);
}

function backToOverview() {
  if (state === 'overview') return;
  gsap.killTweensOf(trainProxy);
  gsap.killTweensOf(camera.position);
  gsap.killTweensOf(orbit.target);
  hidePanel();
  state = 'traveling';
  focusedStation = -1;
  setNavActive(-1);
  applySeason('overview');
  const homePos = overviewCamPos();
  gsap.to(camera.position, {
    x: homePos.x, y: homePos.y, z: homePos.z,
    duration: 1.6, ease: 'power2.inOut',
  });
  gsap.to(orbit.target, {
    x: CONFIG.overview.camTarget[0], y: CONFIG.overview.camTarget[1], z: CONFIG.overview.camTarget[2],
    duration: 1.6, ease: 'power2.inOut',
    onComplete: () => {
      state = 'overview';
      cruising = true;
      orbit.enabled = true;
      dimUI(false);
    },
  });
}

// ---- 2D 作品集展板 --------------------------------------------------------------
const placeholderCache = new Map();
function workImageSrc(work, st) {
  if (work.image) return work.image;
  const key = `${st.id}|${work.title}`;
  if (!placeholderCache.has(key)) {
    placeholderCache.set(key, makePlaceholderCanvas({
      badge: st.id, title: work.title, subtitle: st.nameEn,
      accent: st.themeColor || '#D98E6C', footer: `${st.name} · 待替换`,
    }).toDataURL('image/png'));
  }
  return placeholderCache.get(key);
}

// 空闲时预生成全部占位图，避免到站瞬间同步画布+PNG 编码造成卡顿
function prewarmPlaceholders() {
  const jobs = [];
  CONFIG.stations.forEach((st) => {
    const lists = st.tabs ? st.tabs.map((t) => t.works) : [st.works];
    lists.flat().forEach((w) => { if (!w.image && !Array.isArray(w.images)) jobs.push(() => workImageSrc(w, st)); });
  });
  const step = () => { const j = jobs.shift(); if (j) { j(); setTimeout(step, 0); } };
  if (window.requestIdleCallback) requestIdleCallback(step, { timeout: 3000 });
  else setTimeout(step, 500);
}

// 侧栏卡片封面：images[] 格式（01 春 · 全英文站）优先取 images[0]，
// 为空或加载失败时降级为与主题色匹配的英文斜纹占位块（零中文）
function makeCover(w, st) {
  const box = document.createElement('div');
  box.className = 'wc-cover';
  if (Array.isArray(w.images)) {
    if (w.images.length) {
      const img = document.createElement('img');
      img.alt = w.title;
      img.src = w.images[0];
      // 封面框底色取截图边缘实测主色（config coverBg），比例差自然融入画面
      if (w.coverBg) img.style.background = w.coverBg;
      img.addEventListener('error', () => {
        const ph = document.createElement('div');
        ph.className = 'wc-empty';
        ph.textContent = 'Screenshot pending';
        img.replaceWith(ph);
      }, { once: true });
      box.appendChild(img);
    } else {
      const ph = document.createElement('div');
      ph.className = 'wc-empty';
      ph.textContent = 'Screenshot pending';
      box.appendChild(ph);
    }
  } else {
    const img = document.createElement('img');
    img.alt = w.title;
    img.src = workImageSrc(w, st);
    img.onerror = () => { img.onerror = null; img.src = workImageSrc({ ...w, image: '' }, st); };
    box.appendChild(img);
  }
  return box;
}

function renderWorks(st, works, tabLabel) {
  const worksEl = document.getElementById('panel-works');
  worksEl.innerHTML = '';
  worksEl.classList.remove('groups');
  worksEl.classList.toggle('portrait', !!st.portrait);
  worksEl.classList.toggle('flat4', !!st.flatGrid);   // 01 春站：2×2 一屏平铺
  works.forEach((w) => {
    const card = document.createElement('div');
    card.className = 'work-card';
    const cover = makeCover(w, st);
    const body = document.createElement('div');
    body.className = 'wc-body';
    const title = document.createElement('div');
    title.className = 'wc-title';
    title.textContent = w.title;
    const desc = document.createElement('div');
    desc.className = 'wc-desc';
    desc.textContent = w.shortDesc || w.desc;         // 短简介完整显示，零截断
    body.append(title, desc);
    // 01 春 · 全英文站：带外链的作品卡显示英文角标，点击整卡打开居中详情弹窗
    if (w.link) {
      const badge = document.createElement('span');
      badge.className = 'wc-badge';
      badge.textContent = 'Details ›';
      body.appendChild(badge);
      card.classList.add('clickable');
      card.addEventListener('click', () => ensureWorkModal().open(w, w.category || tabLabel || '', st));
    }
    card.append(cover, body);
    worksEl.appendChild(card);
  });
}

// ---- 02 夏站 · 遊戲分組：小標複用 04 的 .ps-head/.ps-title/.ps-line 體系 ------------------
function mkGroupCard(st, w) {
  const card = document.createElement('div');
  card.className = 'work-card clickable';
  const cover = document.createElement('div');
  cover.className = 'wc-cover';
  if (w.cover) {
    const img = document.createElement('img');
    img.alt = w.title;
    img.src = w.cover;
    if (w.coverBg) img.style.background = w.coverBg;   // 截圖邊緣實測主色，比例差自然融入
    img.addEventListener('error', () => {
      const ph = document.createElement('div');
      ph.className = 'wc-empty';
      ph.textContent = w.title;                         // 圖缺時含項目名的簡潔佔位
      img.replaceWith(ph);
    }, { once: true });
    cover.appendChild(img);
  } else {
    const ph = document.createElement('div');
    ph.className = 'wc-empty';
    ph.textContent = w.title;
    cover.appendChild(ph);
  }
  const body = document.createElement('div');
  body.className = 'wc-body';
  const title = document.createElement('div');
  title.className = 'wc-title';
  title.textContent = w.title;
  const role = document.createElement('div');
  role.className = 'wc-role';
  role.textContent = w.cardRole || '';
  const desc = document.createElement('div');
  desc.className = 'wc-desc';
  desc.textContent = w.shortDesc || w.desc;             // 完整短介紹，零截斷
  const badge = document.createElement('span');
  badge.className = 'wc-badge';
  badge.textContent = 'Watch demo';
  body.append(title, role, desc, badge);
  card.append(cover, body);
  card.addEventListener('click', () => ensureWorkModal().open(w, '', st));
  return card;
}

function renderGroups(st, groups) {
  const worksEl = document.getElementById('panel-works');
  worksEl.innerHTML = '';
  worksEl.classList.remove('portrait', 'flat4');        // 本層僅為分組容器，網格在每組內
  worksEl.classList.add('groups');                      // 覆蓋 .panel-works 的 2 列 grid 行為
  groups.forEach((g) => {
    const sec = document.createElement('div');
    sec.className = 'gw-sec';
    const head = document.createElement('div');
    head.className = 'ps-head';                         // 複用冬站小標樣式（字號/字重/暖灰棕）
    const t = document.createElement('span');
    t.className = 'ps-title';
    t.textContent = g.label;
    const line = document.createElement('span');
    line.className = 'ps-line';
    head.append(t, line);
    const grid = document.createElement('div');
    grid.className = 'panel-works flat4 gw-grid';
    (g.works || []).forEach((w) => grid.appendChild(mkGroupCard(st, w)));
    sec.append(head, grid);
    worksEl.appendChild(sec);
  });
}

// ---- 全屏居中灯箱：同时支持海报(<img>)与逐帧动画(<video>) ----------------------------
// 打开列表中多项显示 ‹/› 与方向键循环（切走立即停播上一段）；Esc/×/点遮罩仅关灯箱，
// 关闭即 pause + currentTime=0 + 移除 src，声音立刻停止；拦截点击/滚轮/拖拽冒泡
let lightbox = null;
function ensureLightbox() {
  if (lightbox) return lightbox;
  const box = document.createElement('div');
  box.id = 'lightbox';
  box.setAttribute('aria-hidden', 'true');
  const stage = document.createElement('div');
  stage.className = 'lb-stage';
  const cap = document.createElement('div');
  cap.className = 'lb-caption';
  const btn = (cls, label) => {
    const b = document.createElement('button');
    b.className = cls;
    b.textContent = label;
    b.setAttribute('aria-label', label);
    return b;
  };
  const bClose = btn('lb-close', '×');
  const bPrev = btn('lb-prev', '‹');
  const bNext = btn('lb-next', '›');
  box.append(stage, cap, bClose, bPrev, bNext);
  document.body.appendChild(box);
  const state = { list: [], idx: 0 };
  let vid = null;
  const clearVideo = () => {
    if (!vid) return;
    vid.pause();
    vid.removeAttribute('src');
    vid.load();
    vid.remove();
    vid = null;
  };
  const show = () => {
    const it = state.list[state.idx];
    if (!it) return;
    clearVideo();
    stage.innerHTML = '';
    if (it.type === 'video') {
      vid = document.createElement('video');
      vid.controls = true;
      vid.playsInline = true;
      vid.autoplay = true;
      if (it.poster) vid.poster = it.poster;
      vid.src = it.src;
      stage.appendChild(vid);
    } else {
      const img = document.createElement('img');
      img.src = it.src;
      img.alt = it.title || '';
      stage.appendChild(img);
    }
    cap.textContent = [it.title, it.sub].filter(Boolean).join(' · ');
    const multi = state.list.length > 1;
    bPrev.style.display = multi ? '' : 'none';
    bNext.style.display = multi ? '' : 'none';
    box.classList.add('open');
    box.setAttribute('aria-hidden', 'false');
  };
  const close = () => {
    clearVideo();
    stage.innerHTML = '';
    box.classList.remove('open');
    box.setAttribute('aria-hidden', 'true');
  };
  const step = (d) => { state.idx = (state.idx + d + state.list.length) % state.list.length; show(); };
  bClose.addEventListener('click', close);
  bPrev.addEventListener('click', (e) => { e.stopPropagation(); step(-1); });
  bNext.addEventListener('click', (e) => { e.stopPropagation(); step(1); });
  box.addEventListener('click', (e) => { if (e.target === box || e.target === stage) close(); });
  ['pointerdown', 'wheel', 'touchmove'].forEach((ev) =>
    box.addEventListener(ev, (e) => e.stopPropagation(), { passive: true }));
  window.addEventListener('keydown', (e) => {
    if (!box.classList.contains('open')) return;
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
  });
  lightbox = { open(list, idx) { state.list = list; state.idx = idx; show(); } };
  return lightbox;
}

// ---- 01 春 · 全英文站：居中作品详情弹窗（左文右图，挂载 body 顶层） ----------------------
// 遮罩毛玻璃 + 双栏网格；images > 1 时提供 ‹/› 切换；× / 点空白遮罩 / Esc 仅关闭弹窗，
// 不触发返回全景（buildUI 的 Esc 分支有 isOpen 守卫）；拦截点击/滚轮/拖拽冒泡
let workModal = null;
function ensureWorkModal() {
  if (workModal) return workModal;
  const box = document.createElement('div');
  box.id = 'work-modal';
  box.setAttribute('aria-hidden', 'true');
  const dlg = document.createElement('div');
  dlg.className = 'wm-dialog';
  const left = document.createElement('div');
  left.className = 'wm-left';
  const cat = document.createElement('span');
  cat.className = 'wm-cat';
  const h3 = document.createElement('h3');
  h3.className = 'wm-title';
  const desc = document.createElement('p');
  desc.className = 'wm-desc';
  const link = document.createElement('a');
  link.className = 'wm-link';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  left.append(cat, h3, desc, link);
  const right = document.createElement('div');
  right.className = 'wm-right';
  const shot = document.createElement('div');
  shot.className = 'wm-shot';
  const counter = document.createElement('span');
  counter.className = 'wm-counter';
  right.append(shot, counter);
  const btn = (cls, label) => {
    const b = document.createElement('button');
    b.className = cls;
    b.textContent = label;
    b.setAttribute('aria-label', label);
    return b;
  };
  const bClose = btn('wm-close', '×');
  const bPrev = btn('wm-prev', '‹');
  const bNext = btn('wm-next', '›');
  dlg.append(left, right, bClose);      // × 挂在窗口内部右上角（dlg 已 position: relative）
  box.append(dlg, bPrev, bNext);
  document.body.appendChild(box);

  const state = { work: null, cat: '', idx: 0 };
  let mediaEl = null;          // 正在播放的 <video> / <iframe>（關閉必停聲卸載）
  const stopMedia = () => {
    if (!mediaEl) return;
    if (mediaEl.tagName === 'VIDEO') {
      mediaEl.pause();
      mediaEl.currentTime = 0;
      mediaEl.removeAttribute('src');
      mediaEl.load();
    } else {
      mediaEl.src = 'about:blank';          // iframe 卸載，防背景續播
    }
    mediaEl.remove();
    mediaEl = null;
  };
  const renderShot = () => {
    const w = state.work || {};
    const imgs = Array.isArray(w.images) ? w.images : [];
    const videoSrc = w.videoUrl || w.embedUrl || '';
    shot.innerHTML = '';
    stopMedia();
    if (videoSrc) {
      // 16:9 影片區（懶加載）：先封面 + 播放鈕，點擊後切 <video>/<iframe>
      const frame = document.createElement('div');
      frame.className = 'wm-media';
      if (w.cover) {
        const img = document.createElement('img');
        img.alt = w.title;
        img.src = w.cover;
        if (w.coverBg) img.style.background = w.coverBg;
        img.addEventListener('error', () => img.remove(), { once: true });
        frame.appendChild(img);
      }
      const play = document.createElement('button');
      play.className = 'wm-play';
      play.setAttribute('aria-label', 'Play video');
      play.appendChild(document.createElement('span'));
      play.addEventListener('click', (e) => {
        e.stopPropagation();
        frame.querySelector('img')?.remove();
        play.remove();
        if (w.videoUrl) {
          const v = document.createElement('video');
          v.controls = true;
          v.autoplay = true;
          v.playsInline = true;
          v.src = w.videoUrl;
          frame.appendChild(v);
          mediaEl = v;
          v.play()?.catch?.(() => {});      // 部分環境需顯式播放（拒絕時靜默）
        } else {
          const f = document.createElement('iframe');
          f.src = w.embedUrl;
          f.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
          f.setAttribute('allowfullscreen', '');
          frame.appendChild(f);
          mediaEl = f;
        }
      });
      frame.appendChild(play);
      shot.appendChild(frame);
    } else if (!imgs.length) {
      const ph = document.createElement('div');
      ph.className = 'wm-empty';
      ph.textContent = 'Screenshot preview coming soon';
      shot.appendChild(ph);
    } else {
      const img = document.createElement('img');
      img.alt = w.title;
      img.src = imgs[state.idx];
      img.addEventListener('error', () => {
        const ph = document.createElement('div');
        ph.className = 'wm-empty';
        ph.textContent = 'Screenshot preview coming soon';
        img.replaceWith(ph);
      }, { once: true });
      shot.appendChild(img);
    }
    const multi = imgs.length > 1;
    bPrev.style.display = multi ? '' : 'none';
    bNext.style.display = multi ? '' : 'none';
    counter.textContent = multi ? `${state.idx + 1} / ${imgs.length}` : '';
  };
  const show = () => {
    const w = state.work;
    if (!w) return;
    box.style.setProperty('--theme', state.theme || '#EDB3D0');
    cat.textContent = w.tag || state.cat;
    h3.textContent = w.title;
    desc.textContent = w.desc || '';
    const href = w.link || w.githubUrl || '';
    link.href = href || '#';
    link.textContent = href ? `${w.linkLabel || (w.githubUrl && !w.link ? 'GitHub' : 'Open')} ↗` : '';
    link.style.display = href ? '' : 'none';
    renderShot();
    box.classList.add('open');
    box.setAttribute('aria-hidden', 'false');
  };
  const close = () => {
    stopMedia();                   // 任何關閉入口：立即暫停歸零 <video>、卸載 <iframe>
    box.classList.remove('open');
    box.setAttribute('aria-hidden', 'true');
  };
  const step = (d) => {
    const imgs = state.work?.images || [];
    if (imgs.length < 2) return;
    state.idx = (state.idx + d + imgs.length) % imgs.length;
    renderShot();
  };
  bClose.addEventListener('click', close);
  bPrev.addEventListener('click', (e) => { e.stopPropagation(); step(-1); });
  bNext.addEventListener('click', (e) => { e.stopPropagation(); step(1); });
  box.addEventListener('click', (e) => { if (e.target === box || e.target === dlg) close(); });
  ['pointerdown', 'wheel', 'touchmove'].forEach((ev) =>
    box.addEventListener(ev, (e) => e.stopPropagation(), { passive: true }));
  window.addEventListener('keydown', (e) => {
    if (!box.classList.contains('open')) return;
    if (e.key === 'Escape') { e.stopPropagation(); close(); }   // 仅关弹窗；侧栏 Esc 由 isOpen 守卫拦截
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
  });
  workModal = {
    open(w, cat, st) { state.work = w; state.cat = cat; state.theme = st?.themeColor; state.idx = 0; show(); },
    isOpen: () => box.classList.contains('open'),
  };
  return workModal;
}

// ---- 04 冬站一屏三段排版：两段海报 + 逐帧动画封面，全部按素材真实比例计算帧尺寸 ----------
// H = min(H_max, (W - (n-1)·gap) / Σr_i)，卡片 width = H·r_i（零裁切、零留白、不变形）；
// 图片 onload / 预览视频 loadedmetadata / ResizeObserver 触发重算
let worksRO = null;
let fitRaf = 0;
function fitPosterRows(scope) {
  cancelAnimationFrame(fitRaf);
  fitRaf = requestAnimationFrame(() => {
    scope.querySelectorAll('.ps-sec').forEach((sec) => {
      const row = sec.querySelector('.ps-row');
      const head = sec.querySelector('.ps-head');
      if (!row || !head) return;
      const cards = [...row.children];
      if (!cards.length) return;
      const W = row.clientWidth;
      const Hmax = sec.clientHeight - head.offsetHeight - 8;
      if (Hmax < 60) return;                       // 回退滚动档：保持既有尺寸
      const gap = parseFloat(getComputedStyle(row).columnGap || getComputedStyle(row).gap) || 12;
      const rs = cards.map((c) => parseFloat(c.dataset.r) || 0.75);
      const sum = rs.reduce((a, b) => a + b, 0);
      const H = Math.min(Hmax, (W - (cards.length - 1) * gap) / sum);
      cards.forEach((c, i) => {
        c.style.width = `${(H * rs[i]).toFixed(1)}px`;
        c.style.height = `${H.toFixed(1)}px`;
      });
    });
  });
}
function renderSeries(st, series) {
  const worksEl = document.getElementById('panel-works');
  worksEl.innerHTML = '';
  worksEl.classList.remove('groups');
  worksEl.classList.toggle('portrait', !!st.portrait);
  const flat = [];          // 海报灯箱列表
  const animList = [];      // 动画灯箱列表
  const mkSec = (titleText) => {
    const sec = document.createElement('div');
    sec.className = 'ps-sec';
    const head = document.createElement('div');
    head.className = 'ps-head';
    const t = document.createElement('span');
    t.className = 'ps-title';
    t.textContent = titleText;
    const line = document.createElement('span');
    line.className = 'ps-line';
    head.append(t, line);
    const row = document.createElement('div');
    row.className = 'ps-row';
    sec.append(head, row);
    return { sec, row };
  };
  const mkPosterCard = (w) => {
    const card = document.createElement('div');
    card.className = 'ps-card';
    card.dataset.r = '0.75';
    const img = document.createElement('img');
    img.alt = w.title || '';
    img.src = workImageSrc(w, st);
    img.onerror = () => { img.onerror = null; img.src = workImageSrc({ ...w, image: '' }, st); };
    img.addEventListener('load', () => {
      if (img.naturalWidth) { card.dataset.r = (img.naturalWidth / img.naturalHeight).toFixed(4); fitPosterRows(worksEl); }
    });
    card.appendChild(img);
    const entry = { type: 'img', src: img.src, title: w.title || '', sub: '' };
    flat.push(entry);
    if (w.title) {
      const cap = document.createElement('span');
      cap.className = 'ps-cap';
      cap.textContent = w.title;
      card.appendChild(cap);
    }
    card.addEventListener('click', () => ensureLightbox().open(flat, flat.indexOf(entry)));
    return card;
  };
  const mkAnimCard = (a) => {
    const card = document.createElement('div');
    card.className = 'ps-card ps-anim';
    card.dataset.r = '1.7778';                     // 16:9 兜底，真实比例随元数据更新
    const lower = (a.media || '').split('?')[0].split('#')[0].toLowerCase();
    if (a.poster) {
      const img = document.createElement('img');
      img.alt = a.title || '';
      img.src = a.poster;
      img.addEventListener('load', () => {
        if (img.naturalWidth) { card.dataset.r = (img.naturalWidth / img.naturalHeight).toFixed(4); fitPosterRows(worksEl); }
      });
      card.appendChild(img);
    } else if (/\.(mp4|webm|mov|m4v)$/.test(lower)) {
      // 侧栏禁播：静音首帧静态预览
      const v = document.createElement('video');
      v.className = 'pv';
      v.muted = true;
      v.playsInline = true;
      v.preload = 'metadata';
      v.src = a.media;
      v.addEventListener('loadedmetadata', () => {
        if (v.videoWidth) { card.dataset.r = (v.videoWidth / v.videoHeight).toFixed(4); fitPosterRows(worksEl); }
      });
      card.appendChild(v);
    } else if (/\.(gif|webp|png|jpe?g)$/.test(lower)) {
      const img = document.createElement('img');
      img.alt = a.title || '';
      img.src = a.media;
      card.appendChild(img);
    } else {
      const ph = document.createElement('div');
      ph.className = 'ps-empty';
      card.appendChild(ph);
    }
    const grad = document.createElement('div');
    grad.className = 'ps-grad';
    const play = document.createElement('div');
    play.className = 'ps-play';
    play.appendChild(document.createElement('span'));
    card.append(grad, play);
    const cap = document.createElement('span');
    cap.className = 'ps-cap';
    cap.textContent = [a.title, a.desc].filter(Boolean).join(' · ');
    card.appendChild(cap);
    const entry = { type: /\.(mp4|webm|mov|m4v)$/.test(lower) ? 'video' : 'img', src: a.media, poster: a.poster || '', title: a.title || '', sub: [a.desc, a.meta].filter(Boolean).join(' · ') };
    animList.push(entry);
    card.addEventListener('click', () => ensureLightbox().open(animList, animList.indexOf(entry)));
    return card;
  };
  // 两段海报
  series.forEach((sr) => {
    const { sec, row } = mkSec(sr.title || '');
    (sr.items || []).forEach((w) => row.appendChild(mkPosterCard(w)));
    worksEl.appendChild(sec);
  });
  // 逐帧动画封面段（仅封面入口，点击进灯箱播放）
  const anims = st.animations || [];
  if (anims.length) {
    const a0 = anims[0];
    const { sec, row } = mkSec(`Frame-by-Frame${a0.meta ? ` · ${a0.meta}` : ''}`);
    anims.forEach((a) => row.appendChild(mkAnimCard(a)));
    worksEl.appendChild(sec);
  }
  // 比例自适应：ResizeObserver + 首帧重算
  if (worksRO) worksRO.disconnect();
  worksRO = new ResizeObserver(() => fitPosterRows(worksEl));
  worksRO.observe(worksEl);
  fitPosterRows(worksEl);
}

function showPanel(i) {
  const st = CONFIG.stations[i];
  panel.style.setProperty('--theme', st.themeColor || '#D98E6C');
  panel.classList.toggle('single', !!st.singleScreen);      // 04 一屏零滚动排版
  panel.classList.toggle('flat', !!st.flatGrid);            // 01/02 flatGrid 站：100vh 一屏零滚动
  panel.classList.toggle('grp', !!(st.groups && st.groups.length));   // 02 分組站：再收緊一檔
  document.getElementById('panel-no').textContent = st.id;
  document.getElementById('panel-season').textContent = st.capsule || `${st.seasonLabelEn || st.seasonLabel} · ${st.nameEn}`;
  document.getElementById('panel-title').textContent = st.name;
  const enEl = document.getElementById('panel-en');
  enEl.textContent = st.nameEn;
  enEl.style.display = (st.nameEn && st.nameEn !== st.name) ? '' : 'none';   // 全英站去重复副标题行
  document.getElementById('panel-intro').textContent = st.intro;

  // 双 Tab（01 春 · 教育科技：Web 系统 / Python · Streamlit）
  const tabsEl = document.getElementById('panel-tabs');
  tabsEl.innerHTML = '';
  if (st.series && st.series.length) {
    // 04 冬站：三段一屏（两段海报 + 逐帧动画封面），点开进灯箱
    tabsEl.style.display = 'none';
    renderSeries(st, st.series);
  } else if (st.groups && st.groups.length) {
    // 02 夏站：Unity / Unreal Engine 分組小標（複用 04 樣式）+ 2×2 卡片，點卡片進燈箱
    tabsEl.style.display = 'none';
    renderGroups(st, st.groups);
  } else if (st.tabs && st.tabs.length) {
    tabsEl.style.display = 'flex';
    const activate = (ti) => {
      tabsEl.querySelectorAll('button').forEach((b, bi) => b.classList.toggle('active', bi === ti));
      renderWorks(st, st.tabs[ti].works, st.tabs[ti].label);
    };
    st.tabs.forEach((tab, ti) => {
      const b = document.createElement('button');
      b.textContent = tab.label;
      b.addEventListener('click', () => activate(ti));
      tabsEl.appendChild(b);
    });
    activate(0);
  } else {
    tabsEl.style.display = 'none';
    renderWorks(st, st.works);
  }

  // flatGrid 站（01 春 / 02 夏 · 全英文）：底部 Previous / Next 与 Back 链接整体隐藏（顶部四季导航 + 右上角 × 保留）
  const isFlat = !!st.flatGrid;
  const btnRow = document.getElementById('btn-prev').parentElement;
  const actions = btnRow.parentElement;
  actions.style.display = isFlat ? 'none' : '';
  if (!isFlat) {
    document.getElementById('btn-overview').textContent = '返回全景';
    document.getElementById('btn-overview').className = 'btn primary';
    btnRow.style.display = '';
    document.getElementById('btn-prev').textContent = '← 上一站';
    document.getElementById('btn-next').textContent = '下一站 →';
  }
  document.getElementById('panel-close').title = isFlat ? 'Back to Overview (Esc)' : '返回全景 (Esc)';
  document.getElementById('btn-prev').onclick = () => goToStation((i + CONFIG.stations.length - 1) % CONFIG.stations.length);
  document.getElementById('btn-next').onclick = () => goToStation((i + 1) % CONFIG.stations.length);
  panel.classList.add('open');
  panel.setAttribute('aria-hidden', 'false');
  document.body.classList.add('panel-open');
}

function hidePanel() {
  panel.querySelectorAll('video').forEach((v) => { v.pause(); });   // 关面板自动暂停视频
  panel.classList.remove('open');
  panel.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('panel-open');
}

// ---- 顶部导航 / 胶囊标签 -----------------------------------------------------------
function buildUI() {
  const nav = document.getElementById('station-nav');
  CONFIG.stations.forEach((st, i) => {
    const b = document.createElement('button');
    b.style.setProperty('--theme', st.themeColor);
    const dot = document.createElement('span');
    dot.className = 'nav-dot';
    dot.style.background = st.themeColor;
    const no = document.createElement('span');
    no.className = 'no';
    no.textContent = st.id;
    b.append(dot, no, document.createTextNode(st.navName || `${st.seasonLabel} · ${st.name}`));
    b.addEventListener('click', () => goToStation(i));
    nav.appendChild(b);

    const lab = document.createElement('div');
    lab.className = 'station-label';
    lab.style.setProperty('--theme', st.themeColor);
    const ldot = document.createElement('span');
    ldot.className = 'nav-dot';
    ldot.style.background = st.themeColor;
    const lno = document.createElement('span');
    lno.className = 'no';
    lno.textContent = st.id;
    lab.append(ldot, lno, document.createTextNode(` | ${st.labelName || st.name}`));
    lab.addEventListener('click', () => goToStation(i));
    labelsLayer.appendChild(lab);
    labelEls.push(lab);
  });
  document.getElementById('btn-overview').addEventListener('click', backToOverview);
  document.getElementById('panel-close').addEventListener('click', backToOverview);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (resumeModal.isOpen()) return;      // 弹窗自行处理 Esc，不触发返回全景
      if (document.getElementById('lightbox')?.classList.contains('open')) return;   // 灯箱自行处理，不关侧栏
      if (workModal?.isOpen()) return;       // 01 作品详情弹窗自行处理，不关 01 侧栏
      backToOverview();
    }
  });
}

const projV = new THREE.Vector3();
function updateLabels() {
  CONFIG.stations.forEach((st, i) => {
    const el = labelEls[i];
    const anchor = labelAnchors[i];
    if (!anchor || state !== 'overview') {
      if (el.dataset.hidden !== '1') {
        el.dataset.hidden = '1';
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
      }
      return;
    }
    projV.copy(anchor).project(camera);
    if (projV.z > 1) {
      if (el.dataset.hidden !== '1') {
        el.dataset.hidden = '1';
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
      }
      return;
    }
    if (el.dataset.hidden === '1') {
      el.dataset.hidden = '';
      el.style.opacity = '1';
      el.style.pointerEvents = 'auto';
    }
    // transform 位移不触发重排，比每帧写 left/top 便宜
    el.style.transform = `translate(${(projV.x * 0.5 + 0.5) * innerWidth}px, ${(-projV.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
  });
}

// ---- 3D 点击拾取站点 ------------------------------------------------------------------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downXY = null;

// ---- 列车整组拾取 → 简历弹窗 ------------------------------------------------------------
// trainGroups 用 getter 延迟取：真模型异步替换（rec.reload 换组）后仍命中最新组
const resumeModal = initResumeModal({ orbit, resume: CONFIG.resume });
const trainGroups = () =>
  CONFIG.train.vehicles.map((v) => entries.get(v.id)?.group).filter(Boolean);

// ============================================================================
// 列车点击引导：车头灯 + 两节车厢侧窗同步「双闪 + 停顿」，隔次冒 Open CV 气泡
//   · 材质隔离检查：glowMat 每网格独立材质，另做场景级共用扫描，共用才 clone
//   · 初始化分别备份各自 color / emissive / emissiveIntensity，恢复不写死底色
//   · 全程时间轴由 animate 的 dt 驱动（无 setInterval）；hasOpenedCv 仅存内存
// ============================================================================
const cvGuide = (() => {
  const FLASH = { on1: 0.15, off: 0.12, on2: 0.15, rest: 3.6 };
  const CYCLE = FLASH.on1 + FLASH.off + FLASH.on2 + FLASH.rest;   // ≈4.02s → 隔次气泡 ≈8s
  const BUBBLE_STAY = 1.9;           // 气泡停留（尾段含 0.2s 淡出）
  const BUBBLE_FADE = 0.2;
  const AMBER = new THREE.Color('#FFD166');
  const targets = [];                // { mesh, mat, orig:{ color, emissive, intensity } }
  let halo = null;
  let bubble = null;
  let armRemaining = Infinity;       // 首次双闪倒计时（由 animate 的 delta 驱动）
  let started = false;
  let guideTime = 0;
  let lastCycle = 0;
  let bubbleUntil = -1;              // 周期气泡截止（guideT）
  let hover = false;
  let hasOpenedCv = false;           // 仅当前会话：首次打开 CV 后永久静默
  let bubbleOpacity = 0;
  let haloTex = null;
  let speedMul = 1;                  // hover 减速系数（平滑过渡）
  const _e = new THREE.Color();
  const _c = new THREE.Color();
  const _v = new THREE.Vector3();
  const _box = new THREE.Box3();

  // 径向暖黄光晕纹理（车头灯专用）
  function makeHaloTexture() {
    if (haloTex) return haloTex;
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, 'rgba(255, 214, 140, 0.85)');
    g.addColorStop(0.4, 'rgba(255, 209, 102, 0.32)');
    g.addColorStop(1, 'rgba(255, 209, 102, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    haloTex = new THREE.CanvasTexture(cv);
    return haloTex;
  }

  // 收集车头灯 + 全部车厢侧窗；材质被列车外网格共用才 clone 隔离
  function collect() {
    const NAME_RE = /^(lamp_head|window_car)$/;
    const trainMeshes = [];
    const materialsOf = (o) => Array.isArray(o.material) ? o.material : [o.material];
    trainGroups().forEach((g) => g.traverse((o) => { if (o.isMesh) trainMeshes.push(o); }));
    const matOwners = new Map();
    scene.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      materialsOf(o).forEach((m) => {
        if (!m) return;
        if (!matOwners.has(m)) matOwners.set(m, []);
        matOwners.get(m).push(o);
      });
    });
    let cloned = 0;
    trainMeshes.forEach((o) => {
      if (!NAME_RE.test(o.name || '')) return;
      const mats = materialsOf(o).map((source) => {
        if (!source) return source;
        let mat = source;
        const owners = matOwners.get(source) || [];
        if (owners.some((x) => !trainMeshes.includes(x))) {
          mat = source.clone();
          cloned++;
          if (!glowRegistry.includes(mat)) glowRegistry.push(mat);
        }
        targets.push({
          mesh: o, mat,
          orig: {
            color: mat.color?.clone() || null,
            emissive: mat.emissive?.clone() || null,
            intensity: mat.emissiveIntensity,
          },
        });
        return mat;
      });
      o.material = Array.isArray(o.material) ? mats : mats[0];
    });
    if (cloned) console.info(`[cvGuide] ${cloned} 个闪灯材质与场景共用，已 clone 隔离`);

    // 光晕挂在灯体网格上，跟随 normalizeInto 的内层缩放与移动
    const lamp = entries.get('train_loco')?.group.getObjectByName('lamp_head');
    if (lamp) {
      halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: makeHaloTexture(), color: '#FFD166', transparent: true, opacity: 0,
        depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
      }));
      halo.scale.setScalar(0.72);
      halo.position.set(0, 0, 0.08);            // 放在灯体前方，避免被车头灯网格遮住
      halo.raycast = () => {};
      lamp.add(halo);
    }

    // Open CV 气泡：直接复用池塘气泡样式体系（.pond-bubble），不挡点击
    bubble = document.createElement('div');
    bubble.className = 'pond-bubble cv-bubble';
    bubble.textContent = 'Open CV';
    bubble.style.display = 'none';
    bubble.style.visibility = 'hidden';
    bubble.style.opacity = '0';
    document.body.appendChild(bubble);
    console.info(`[cvGuide] 闪灯目标 ${targets.length} 个（lamp_head + window_car）`);
  }

  // 透明点击盒：略微扩大整列命中区（colorWrite:false 不渲染但可命中射线）
  function addHitboxes() {
    trainGroups().forEach((g) => {
      if (g.getObjectByName('train_hitbox')) return;
      const b = new THREE.Box3().setFromObject(g);
      const size = b.getSize(new THREE.Vector3());
      const c = b.getCenter(new THREE.Vector3());
      g.worldToLocal(c);
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(size.x * 1.4, size.y * 1.6, size.z * 1.3),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
      );
      box.name = 'train_hitbox';
      box.castShadow = box.receiveShadow = false;
      box.position.copy(c);
      g.add(box);
    });
  }

  // 双闪时序：亮0.15 → 回落0.12 → 亮0.15 → 停顿3.6（其余时间保持各自原底光）
  function flashLevel(gt) {
    const c = gt % CYCLE;
    if (c < FLASH.on1) return 1;
    if (c < FLASH.on1 + FLASH.off) return 0;
    if (c < FLASH.on1 + FLASH.off + FLASH.on2) return 1;
    return 0;
  }

  function update(dt) {
    // hover 减速：未开 CV 时更明显（方便追点），开过后仅轻微减速便于重开
    const mulTarget = !hover ? 1 : (hasOpenedCv ? 0.6 : 0.35);
    speedMul += (mulTarget - speedMul) * (1 - Math.exp(-dt / 0.15));

    if (!started && Number.isFinite(armRemaining)) {
      armRemaining = Math.max(0, armRemaining - dt);
      if (armRemaining === 0) {
        started = true;
        bubbleUntil = BUBBLE_STAY;        // 首次双闪同步冒一次 Open CV
      }
    }
    if (started) guideTime += dt;
    const gt = guideTime;
    const level = started && !hasOpenedCv ? flashLevel(gt) : 0;

    // 隔次气泡：第 1、3、5… 个双闪结束后浮出（约每 8s 一次）
    if (started && !hasOpenedCv) {
      const cycle = Math.floor(gt / CYCLE) + 1;
      if (cycle !== lastCycle) {
        lastCycle = cycle;
        if (cycle % 2 === 1) bubbleUntil = gt + BUBBLE_STAY;
      }
    }

    // 灯光在约 90ms 内平滑过渡；提高峰值并完整转为琥珀色，确保短闪也清晰
    const k = 1 - Math.exp(-dt / 0.03);
    const hint = (!hasOpenedCv && hover) ? 1.12 : 1;
    const peak = 6;                      // 浅色背景上也能清楚看见的双闪峰值
    for (const { mat, orig } of targets) {
      const tgtI = orig.intensity * (1 + (peak - 1) * level) * hint;
      mat.emissiveIntensity += (tgtI - mat.emissiveIntensity) * k;
      if (orig.emissive && mat.emissive) {
        _e.copy(orig.emissive).lerp(AMBER, level);
        mat.emissive.lerp(_e, k);
      }
      if (orig.color && mat.color) {
        _c.copy(orig.color).lerp(AMBER, level);
        mat.color.lerp(_c, k);
      }
    }
    if (halo) {
      const tgtO = hasOpenedCv ? 0 : Math.min(0.9, 0.88 * level + (hover ? 0.18 : 0));
      halo.material.opacity += (tgtO - halo.material.opacity) * k;
    }

    // 气泡显隐与 3D→2D 投影（CV 弹窗 / 灯箱 / 作品弹窗 / 站点详情时自动隐藏）
    const blocked = resumeModal.isOpen()
      || !!document.getElementById('lightbox')?.classList.contains('open')
      || !!(workModal && workModal.isOpen())
      || document.body.classList.contains('panel-open')
      || state !== 'overview';
    const wantBubble = !hasOpenedCv && !blocked && (hover || (started && gt < bubbleUntil));
    if (!bubble) return;
    if (wantBubble && bubble.style.display !== 'block') bubble.style.display = 'block';
    const targetOpacity = wantBubble ? 1 : 0;
    const opacityStep = dt / BUBBLE_FADE;
    bubbleOpacity = targetOpacity > bubbleOpacity
      ? Math.min(targetOpacity, bubbleOpacity + opacityStep)
      : Math.max(targetOpacity, bubbleOpacity - opacityStep);
    bubble.style.opacity = String(bubbleOpacity);
    if (!wantBubble && bubbleOpacity === 0) {
      bubble.style.display = 'none';
      bubble.style.visibility = 'hidden';
      return;
    }
    if (bubble.style.display === 'none') return;
    const rec = entries.get('train_loco');
    if (!rec) return;
    _box.setFromObject(rec.group);
    _v.set((_box.min.x + _box.max.x) / 2, _box.max.y + 0.42, (_box.min.z + _box.max.z) / 2);
    _v.project(camera);
    if (_v.z > 1) { bubble.style.visibility = 'hidden'; return; }
    bubble.style.visibility = 'visible';
    bubble.style.left = `${(_v.x * 0.5 + 0.5) * innerWidth}px`;
    bubble.style.top = `${(-_v.y * 0.5 + 0.5) * innerHeight - 10}px`;
  }

  return {
    collect,
    addHitboxes,
    arm: (delay) => { armRemaining = delay; },
    update,
    setHover: (h) => { hover = h; },
    markOpened: () => {                       // 首次点击火车打开 CV：当帧静默
      if (hasOpenedCv) return;
      hasOpenedCv = true;
    },
    speedMul: () => speedMul,
    hasOpened: () => hasOpenedCv,
    stats: () => ({
      targets: targets.length,
      hasOpenedCv,
      speedMul: +speedMul.toFixed(3),
      intensities: targets.map((t) => +t.mat.emissiveIntensity.toFixed(3)),
    }),
  };
})();

renderer.domElement.addEventListener('pointermove', (e) => {
  if (resumeModal.isOpen()) return;
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hitTrain = raycaster.intersectObjects(trainGroups(), true).length > 0;
  renderer.domElement.style.cursor = hitTrain ? 'pointer' : '';
  cvGuide.setHover(hitTrain);          // hover 火车：减速 + 微亮暖黄 + 立即显示 Open CV
});

renderer.domElement.addEventListener('pointerdown', (e) => { downXY = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downXY) return;
  const moved = Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]);
  downXY = null;
  if (moved > 6) return;                       // 拖拽视角不算点击
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(stationRoots, true);
  if (hits.length) {
    let obj = hits[0].object;
    while (obj) {
      if (obj.userData && obj.userData.stationIndex !== undefined) {
        goToStation(obj.userData.stationIndex);
        return;
      }
      obj = obj.parent;
    }
  }
  // 命中列车整组（车头 + 两节车厢的任一子 mesh / 透明点击盒）→ 弹出简历，点击坐标用于开合动效
  if (raycaster.intersectObjects(trainGroups(), true).length) {
    cvGuide.markOpened();              // 首次打开 CV 后：双闪与气泡永久静默（仅内存状态）
    resumeModal.open(e.clientX, e.clientY);
  }
});

// ============================================================================
// 中央池塘点击交互：点击水波纹（RingGeometry 对象池）+ 小海豚探头气泡
//   状态机 idle → rising → staying → sinking → idle（该 GLB 无内置动画，浮动代替）
// ============================================================================
const PI_CFG = CONFIG.pondInteraction;
let pondCtl = null;

async function setupPondInteraction() {
  if (!PI_CFG?.enabled) return null;
  const pondMesh = scene.getObjectByName('pond');
  if (!pondMesh) return null;

  const pondCenter = new THREE.Vector3();
  pondMesh.getWorldPosition(pondCenter);
  const waterY = pondCenter.y;
  // 真实水面内半径：取水面网格（非石沿）的世界缩放 × 圆半径，椭圆取短轴保守值
  pondMesh.updateWorldMatrix(true, false);
  const ws = new THREE.Vector3();
  pondMesh.getWorldScale(ws);
  const radiusParam = pondMesh.geometry?.parameters?.radius ?? CONFIG.island.pond.radius;
  const waterR = radiusParam * Math.min(Math.abs(ws.x), Math.abs(ws.z));
  renderer.localClippingEnabled = true;

  // ---- 点击波纹对象池：5 个 RingGeometry 复用，扩散上限 = waterR − 距池心 ------------
  const ripplePool = [];
  const rippleGeo = new THREE.RingGeometry(0.85, 1.0, 48);
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(rippleGeo, new THREE.MeshBasicMaterial({
      color: '#FFFFFF', transparent: true, opacity: 0, depthWrite: false, depthTest: true,
    }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = waterY + 0.005;
    m.visible = false;
    m.castShadow = false;
    scene.add(m);
    ripplePool.push({ mesh: m, t: 1, dur: 1.1, maxR: 1 });
  }
  let rippleCursor = 0;
  function spawnRipple(x, z, wantR = 1.6) {
    const r = ripplePool[rippleCursor++ % ripplePool.length];
    r.mesh.position.set(x, waterY + 0.005, z);
    r.mesh.visible = true;
    r.t = 0;
    // 最大扩散半径钳制在池水内：waterR − 命中点到池心距离（下限 0.05）
    const d = Math.hypot(x - pondCenter.x, z - pondCenter.z);
    r.maxR = Math.max(0.05, Math.min(wantR, waterR - d));
  }

  // ---- 小海豚：三层结构 ---------------------------------------------------------
  // dolphinRoot（世界 x/y/z + 每帧 Y 轴朝向）→ dolphinAlign（一次性四元数校正朝向 + 抬头角）
  // → dolphinModel（loadProp 归一化：同 url 仅加载 1 次、缩放到底面居中、SRGB 贴图）
  // GLB 体检（解析 dolphin_pond.glb）：单 mesh 801 顶点，法线齐全无 NaN；256² RGBA 贴图
  // alpha 全 255；alphaMode BLEND + doubleSided（「发虚被水面盖住」根因）；无 AnimationClip /
  // 无 skin（不存在覆盖 root/align 的内置动画）；原始 Box3 ≈ 3.26×2.34×1.59，侧视跃出水面
  // 弧线姿态：嘴轴 f≈(-0.841,0.52,-0.147)，背脊 d≈(0.52,0.841,0)，尾尖在 (+X,-Y)
  let dolphinModel = null, dolphinH = 1, halfLen = 0.5, safeR = 0, centerLocked = false;
  const dolphinRoot = new THREE.Group();
  dolphinRoot.name = 'pond_dolphin_root';
  const dolphinAlign = new THREE.Group();
  dolphinAlign.name = 'pond_dolphin_align';
  dolphinRoot.add(dolphinAlign);
  scene.add(dolphinRoot);                          // 挂在未旋转场景根下，yaw 无需父组补偿
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -waterY);   // y >= waterY 才可见
  try {
    dolphinModel = await loadProp({
      id: 'pond_dolphin', modelUrl: PI_CFG.modelUrl,
      targetHeight: PI_CFG.targetHeight, scaleMultiplier: 1, yOffset: 0,
    });
  } catch {
    console.info('[pond] 海豚模型加载失败，仅保留点击波纹：', PI_CFG.modelUrl);
  }
  if (dolphinModel) {
    // ---- 材质强制不透明实心：根治「整只发虚、被蓝水面/白波纹盖住」 ------------------
    // GLB 材质为 alphaMode BLEND + doubleSided：transparent 会关 depthWrite，与水面/
    // 波纹互相穿透排序发虚。贴图 alpha 实测全 255 → 直接 opaque；若换贴图真带透明
    // 通道则自动改走 alphaTest 裁边（保持实心，绝不回到 BLEND）
    const textureHasAlpha = (map) => {
      const img = map && map.image;
      if (!img || !img.width) return false;
      const cv = document.createElement('canvas');
      cv.width = cv.height = 8;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, 8, 8);
      const d = ctx.getImageData(0, 0, 8, 8).data;
      for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
      return false;
    };
    const forceSolid = (m) => {
      const c = m.clone();                  // 仅海豚克隆材质挂水平裁剪面，不污染共享缓存
      c.transparent = false;
      c.opacity = 1;
      c.depthWrite = true;
      c.depthTest = true;
      c.side = THREE.FrontSide;
      c.alphaTest = textureHasAlpha(c.map) ? 0.4 : 0;
      if (c.map) c.map.colorSpace = THREE.SRGBColorSpace;
      c.clippingPlanes = [clipPlane];       // y >= waterY 才可见，水下部分被水平面裁掉
      c.clipShadows = true;
      c.needsUpdate = true;
      return c;
    };
    dolphinModel.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      o.material = Array.isArray(o.material) ? o.material.map(forceSolid) : forceSolid(o.material);
      o.castShadow = false;                 // 投影/接收全关：根治水下残影与鼻头暗块自阴影
      o.receiveShadow = false;
    });
    // ---- align 层一次性校正：实测嘴轴 → 局部 +Z、背脊轴 → +Y，再绕 X 抬头 pitchUpDeg --
    // qAlign 取 [r d f] 基矩阵的转置（正交阵的逆）：模型向量 f 映射到 +Z、d 到 +Y，
    // r = d×f 保证右手系（取 f×d 会得到行列式 -1 的镜像，不是旋转）
    const fAxis = new THREE.Vector3(-0.841, 0.52, -0.147).normalize();   // 模型局部实测嘴轴
    const dAxis = new THREE.Vector3(0.52, 0.841, 0).normalize();         // 模型局部实测背脊轴
    dAxis.addScaledVector(fAxis, -dAxis.dot(fAxis)).normalize();         // 格拉姆-施密特正交化
    const rAxis = new THREE.Vector3().crossVectors(dAxis, fAxis);        // 右侧轴（右手系）
    const qAlign = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(rAxis, dAxis, fAxis).transpose(),
    );
    const X_AXIS = new THREE.Vector3(1, 0, 0);
    const qPitch = new THREE.Quaternion().setFromAxisAngle(X_AXIS, -rad(PI_CFG.pitchUpDeg));
    dolphinAlign.quaternion.copy(qPitch).multiply(qAlign);
    // align 内 Box3 中心归零：抬头旋转绕体轴心，模型不甩偏
    const c = new THREE.Box3().setFromObject(dolphinModel).getCenter(new THREE.Vector3());
    dolphinModel.position.sub(c);
    dolphinAlign.add(dolphinModel);
    dolphinModel.visible = false;
    // ---- 姿态校验：世界坐标必须 snoutY > bodyCenterY > tailY，不满足立即翻转 pitch 符号 -
    // 原始嘴尖/尾尖 GLB 局部坐标（体检解析得到）；root 此刻在原点，世界坐标即模型坐标
    const innerM = dolphinModel.userData.inner || dolphinModel;
    const SNOUT_RAW = new THREE.Vector3(-1.36, 1.33, -0.75);
    const TAIL_RAW = new THREE.Vector3(1.83, 0.15, -0.25);
    const tipWorld = (p) => p.applyMatrix4(innerM.matrixWorld);
    dolphinRoot.updateMatrixWorld(true);
    let snoutW = tipWorld(SNOUT_RAW.clone());
    let tailW = tipWorld(TAIL_RAW.clone());
    if (!(snoutW.y > tailW.y)) {
      qPitch.setFromAxisAngle(X_AXIS, +rad(PI_CFG.pitchUpDeg));
      dolphinAlign.quaternion.copy(qPitch).multiply(qAlign);
      dolphinRoot.updateMatrixWorld(true);
      snoutW = tipWorld(SNOUT_RAW.clone());
      tailW = tipWorld(TAIL_RAW.clone());
      console.warn('[pond] 抬头角方向与实测嘴轴相反，已翻转 rotation.x 符号');
    }
    const dsBox = new THREE.Box3().setFromObject(dolphinRoot);
    const bodyW = dsBox.getCenter(new THREE.Vector3());
    dolphinH = dsBox.getSize(new THREE.Vector3()).y || 1;
    if (!(snoutW.y > bodyW.y && bodyW.y > tailW.y)) {
      console.warn('[pond] 海豚姿态校验未通过 snout>body>tail:',
        snoutW.y.toFixed(3), bodyW.y.toFixed(3), tailW.y.toFixed(3));
    }
    // 尾尖余量：rising/staying 全程 tailWorldY < waterY - 0.05（root 在 y=0 时尾尖即 tailW.y，
    // peekY = waterY + 0.05·dolphinH，尾尖出水余量 = -0.05 - 0.05·dolphinH - tailW.y）
    if (!(tailW.y < -0.05 - 0.05 * dolphinH)) {
      console.warn('[pond] 尾尖出水余量不足: tailY=', tailW.y.toFixed(3), 'dolphinH=', dolphinH.toFixed(3));
    }
    // 实测包络（含抬头角）：水平半长 halfLen（任意 Y 朝向不出界；垂直高 dolphinH 已取值）
    const ds = dsBox.getSize(new THREE.Vector3());
    halfLen = Math.max(ds.x, ds.z) * 0.5;
    // 双保险安全圈：点击波纹仍在鼠标处，海豚只在此小圈内探头
    safeR = Math.max(0, Math.min(waterR * 0.35, waterR - halfLen - PI_CFG.margin));
    if (waterR - halfLen - PI_CFG.margin <= 0) {
      centerLocked = true;
      console.warn('[pond] 海豚模型相对池塘过大，固定池心展示');
    }
  }

  // ---- 柔和白沫环：贴住水面裁剪切口 (x, waterY+0.006, z)，掩盖水平断面生硬感 --------
  const foam = new THREE.Mesh(
    new THREE.RingGeometry(0.82, 1.0, 40),
    new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0, depthWrite: false, depthTest: true }),
  );
  foam.rotation.x = -Math.PI / 2;
  foam.name = 'pond_foam';
  foam.castShadow = false;
  foam.visible = false;
  scene.add(foam);

  // ---- 复用 HTML 气泡（圆角毛玻璃胶囊 + 底部小尖角） ---------------------------
  const bubble = document.createElement('div');
  bubble.className = 'pond-bubble';
  bubble.textContent = PI_CFG.text;
  bubble.style.display = 'none';               // 初始隐藏（update 首次 staying 时才显示）
  document.body.appendChild(bubble);
  let bubbleHideTimer = null;

  // ---- 状态机 ------------------------------------------------------------------
  const S = { state: 'idle', t: 0, stayLeft: 0, x: 0, z: 0, bounceT: 1 };
  // 模型已在 align 层 Box3 居中：top = y + H/2，按露出比例反推 root 高度
  const hiddenY = () => waterY - dolphinH / 2 - 0.05;
  const peekY = () => waterY + (PI_CFG.peekRatio - 0.5) * dolphinH;
  const easeOutBack = (k) => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * (k - 1) ** 3 + c1 * (k - 1) ** 2;
  };

  function activateAt(px, pz) {
    spawnRipple(px, pz, 1.6);                    // 扩散上限由 spawnRipple 按 waterR 钳制
    if (!dolphinModel) return;
    // 海豚探头点夹紧进安全圈（点击波纹仍留在鼠标命中处）
    if (centerLocked) px = pondCenter.x, pz = pondCenter.z;
    if (S.state === 'idle') {
      S.x = px; S.z = pz;
      dolphinRoot.position.set(px, hiddenY(), pz);
      dolphinModel.visible = true;
      S.state = 'rising';
      S.t = 0;
      S.bounceT = 1;
    } else {
      // 激活期间再点击：海豚挪到新点轻弹一下，并重置停留计时器
      S.x = px; S.z = pz;
      dolphinRoot.position.x = px;
      dolphinRoot.position.z = pz;
      S.bounceT = 0;
      S.stayLeft = PI_CFG.staySeconds;
      clearTimeout(bubbleHideTimer);
      bubble.classList.remove('hiding');
    }
  }

  // ---- 点击 / 悬停拾取（独立于站点/列车拾取，互不干扰） ------------------------
  const pondRay = new THREE.Raycaster();
  const pondPtr = new THREE.Vector2();
  let pondDown = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { pondDown = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!pondDown) return;
    const moved = Math.hypot(e.clientX - pondDown[0], e.clientY - pondDown[1]);
    pondDown = null;
    if (moved > 6) return;                       // 拖拽视角不算点击
    pondPtr.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    pondRay.setFromCamera(pondPtr, camera);
    const hit = pondRay.intersectObject(pondMesh, false)[0];
    if (!hit) return;
    // 夹紧活动半径：有海豚时按 safeR 安全圈（池心锁定则为 0），无海豚按 ratio 内圈
    const dx = hit.point.x - pondCenter.x, dz = hit.point.z - pondCenter.z;
    const d = Math.hypot(dx, dz);
    const maxD = dolphinModel ? (centerLocked ? 0 : safeR) : waterR * PI_CFG.maxClickRadiusRatio;
    const k = d > maxD && d > 0 ? maxD / d : 1;
    activateAt(pondCenter.x + dx * k, pondCenter.z + dz * k);
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (resumeModal.isOpen()) return;
    pondPtr.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    pondRay.setFromCamera(pondPtr, camera);
    if (pondRay.intersectObject(pondMesh, false).length) {
      renderer.domElement.style.cursor = 'pointer';
    }
  });

  // ---- 每帧更新：波纹池 + 状态机 + 气泡投影 -------------------------------------
  const proj = new THREE.Vector3();
  const tmpRootPos = new THREE.Vector3();
  const headBox = new THREE.Box3();
  const toDolphin = new THREE.Vector3();
  const camFwd = new THREE.Vector3();

  function update(dt, t) {
    for (const r of ripplePool) {
      if (r.t >= r.dur) { r.mesh.visible = false; continue; }
      r.t += dt;
      const k = Math.min(r.t / r.dur, 1);
      const ease = 1 - (1 - k) * (1 - k);
      r.mesh.scale.setScalar(Math.max(0.05, r.maxR * ease));
      r.mesh.material.opacity = 0.5 * (1 - k);
      if (k >= 1) r.mesh.visible = false;
    }
    if (!dolphinModel) return;

    // 柔和白沫环跟随探头点，掩盖水面水平裁剪的生硬切口（随升/沉淡入淡出）
    if (S.state === 'idle') {
      if (foam.visible) { foam.material.opacity = 0; foam.visible = false; }
    } else {
      foam.visible = true;
      foam.position.set(dolphinRoot.position.x, waterY + 0.006, dolphinRoot.position.z);
      foam.scale.setScalar(Math.max(0.05, halfLen * 1.2));
      foam.material.opacity = S.state === 'sinking'
        ? 0.3 * (1 - Math.min(S.t / PI_CFG.sinkSeconds, 1))
        : S.state === 'rising'
          ? 0.3 * Math.min(S.t / PI_CFG.riseSeconds, 1)
          : 0.3 + Math.sin(t * 2.2) * 0.04;
    }

    // 非 idle 期间每帧锁定水平朝向（只动 Y 轴，防斜躺穿模）。align 层已把实测嘴轴
    // 校正到局部 +Z：yaw = atan2(dx,dz) 即令 +Z（嘴尖）正对相机，facingOffsetDeg 只做微调
    if (S.state !== 'idle') {
      dolphinRoot.getWorldPosition(tmpRootPos);
      dolphinRoot.rotation.y = Math.atan2(
        camera.position.x - tmpRootPos.x, camera.position.z - tmpRootPos.z,
      ) + rad(PI_CFG.facingOffsetDeg);
      // 双保险限位：root 水平位置始终夹在安全圈内，绝对撞不到石框
      const adx = dolphinRoot.position.x - pondCenter.x;
      const adz = dolphinRoot.position.z - pondCenter.z;
      const ad = Math.hypot(adx, adz);
      const lim = centerLocked ? 0 : safeR;
      if (ad > lim && ad > 0) {
        const ak = lim / ad;
        dolphinRoot.position.x = pondCenter.x + adx * ak;
        dolphinRoot.position.z = pondCenter.z + adz * ak;
        S.x = dolphinRoot.position.x;
        S.z = dolphinRoot.position.z;
      }
    }

    let y = null;
    if (S.state === 'rising') {
      S.t += dt;
      const k = Math.min(S.t / PI_CFG.riseSeconds, 1);
      y = hiddenY() + (peekY() - hiddenY()) * easeOutBack(k);
      if (k >= 1) {
        S.state = 'staying';
        S.stayLeft = PI_CFG.staySeconds;
        spawnRipple(S.x, S.z, 0.55);             // 出水瞬间补一圈小波纹
      }
    } else if (S.state === 'staying') {
      S.stayLeft -= dt;
      y = peekY() + Math.sin(t * 2.2) * 0.02;    // 无内置动画：轻微浮动
      if (S.stayLeft <= 0) {
        S.state = 'sinking';
        S.t = 0;
        bubble.classList.add('hiding');          // 0.2s 淡出
        bubbleHideTimer = setTimeout(() => { bubble.style.display = 'none'; }, 220);
      }
    } else if (S.state === 'sinking') {
      S.t += dt;
      const k = Math.min(S.t / PI_CFG.sinkSeconds, 1);
      y = peekY() + (hiddenY() - peekY()) * (k * k);
      if (k >= 1) {
        S.state = 'idle';
        dolphinModel.visible = false;
        spawnRipple(S.x, S.z, 0.55);             // 入水瞬间补一圈小波纹
      }
    }
    if (y !== null) {
      if (S.bounceT < 0.3) {                     // 再点击的轻弹位移
        S.bounceT += dt;
        y += 0.07 * Math.sin(Math.PI * Math.min(S.bounceT / 0.3, 1));
      }
      dolphinRoot.position.y = y;
    }
    if (S.state === 'staying' || S.state === 'sinking') {
      if (S.state === 'staying' && bubble.style.display !== 'block') {
        bubble.style.display = 'block';
        bubble.classList.remove('hiding');
      }
      headBox.setFromObject(dolphinModel);   // 每帧读最新世界 Box3 顶面中心投影
      proj.set((headBox.min.x + headBox.max.x) / 2, headBox.max.y, (headBox.min.z + headBox.max.z) / 2)
        .project(camera);
      toDolphin.set(dolphinRoot.position.x - camera.position.x, 0, dolphinRoot.position.z - camera.position.z);
      camera.getWorldDirection(camFwd);
      bubble.style.left = `${(proj.x * 0.5 + 0.5) * innerWidth}px`;
      bubble.style.top = `${(-proj.y * 0.5 + 0.5) * innerHeight - 12}px`;
      bubble.style.visibility = (toDolphin.dot(camFwd) > 0 && proj.z < 1) ? 'visible' : 'hidden';
    }
  }

  return { update };
}

// ============================================================================
// 调试面板接入
// ============================================================================
function setupDebug() {
  initDebugPanel({
    scene, camera, renderer, orbit, config: CONFIG, entries,
    trackApi: {
      controlSpheres,
      rebuildFromPoints() { buildTrack(); },
      setHelpersVisible(v) { helperGroup.visible = v; },
      previewT(t) { cruising = false; trainT = t; trainProxy.t = t; },
      previewDone() { if (state === 'overview') cruising = true; },
    },
    cameraApi: {
      previewSeason(i) { applySeason(CONFIG.stations[i].season); },
      captureStationCam(i) {
        CONFIG.stations[i].camPos = camera.position.toArray().map((v) => Math.round(v * 100) / 100);
        CONFIG.stations[i].camTarget = orbit.target.toArray().map((v) => Math.round(v * 100) / 100);
        console.info(`[debug] 已采集 ${CONFIG.stations[i].id} 进站镜头`, CONFIG.stations[i].camPos, CONFIG.stations[i].camTarget);
      },
      captureOverview() {
        CONFIG.overview.camPos = camera.position.toArray().map((v) => Math.round(v * 100) / 100);
        CONFIG.overview.camTarget = orbit.target.toArray().map((v) => Math.round(v * 100) / 100);
        console.info('[debug] 已采集全景机位', CONFIG.overview.camPos, CONFIG.overview.camTarget);
      },
    },
    treesApi: {
      duplicate(id) {
        const rec = entries.get(id);
        if (!rec || !CONFIG.trees.includes(rec.entry)) return false;
        const n = CONFIG.trees.filter((t) => t.id.startsWith(rec.entry.id)).length + 1;
        const copy = {
          ...rec.entry,
          id: `${rec.entry.id}_c${n}`,
          position: [rec.entry.position[0] + 0.9, rec.entry.position[1], rec.entry.position[2] + 0.4],
        };
        CONFIG.trees.push(copy);
        addEntry(copy, scene);
        return true;
      },
      add(type) {
        const entry = {
          id: `tree_new_${Date.now() % 100000}`, modelUrl: '', placeholderType: type,
          targetHeight: 2.2, scaleMultiplier: 1, position: [2, 0, 2], rotationDeg: [0, 0, 0], yOffset: 0,
          ...(type === 'tree_autumn' || type === 'tree_sakura' ? { tint: '#E8B04B' } : {}),
        };
        CONFIG.trees.push(entry);
        addEntry(entry, scene);
        return true;
      },
      remove(id) {
        const rec = entries.get(id);
        if (!rec || !CONFIG.trees.includes(rec.entry)) return false;
        rec.group.parent && rec.group.parent.remove(rec.group);
        CONFIG.trees.splice(CONFIG.trees.indexOf(rec.entry), 1);
        entries.delete(id);
        return true;
      },
    },
    getState: () => state,
  });
}

// ============================================================================
// 渲染循环 / resize
// ============================================================================
const clock = new THREE.Clock();
let frameNo = 0;

function animate() {
  requestAnimationFrame(animate);
  if ((frameNo++ & 1) === 0) renderer.shadowMap.needsUpdate = true;
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  if (cruising && state === 'overview') {
    trainT = wrap01(trainT + CONFIG.train.cruiseSpeed * dt * cvGuide.speedMul());
    trainProxy.t = trainT;
  }
  updateTrain();
  smokeUpdate(dt);                                         // 车头烟囱烟团对象池
  cvGuide.update(dt);                                      // 列车双闪引导 + Open CV 气泡

  if (state === 'overview' && orbit.enabled) orbit.update();
  else camera.lookAt(orbit.target);   // 行进/到站期间镜头始终注视目标点

  particles.update(dt, t);
  fountainWaterRegistry.forEach((u) => u.update(dt, t));   // 喷泉水体脉动
  pondCtl?.update(dt, t);                                  // 池塘点击波纹 + 海豚状态机

  // 夏季水面波光
  if (pondMesh && summerActive) {
    pondMesh.material.emissive.set('#BFE8F2');
    pondMesh.material.emissiveIntensity = 0.18 + Math.sin(t * 2.2) * 0.14;
  } else if (pondMesh && pondMesh.material.emissiveIntensity !== 0) {
    pondMesh.material.emissiveIntensity = 0;
  }

  // 湖湾涟漪：两圈错相位扩散淡出
  ripples.forEach((r, i) => {
    const ph = (t * 0.35 + i * 0.5) % 1;
    r.scale.setScalar(0.45 + ph * 0.62);
    r.material.opacity = 0.3 * (1 - ph);
  });

  // 夏日大树树冠轻微呼吸摆动
  if (crownMesh) {
    const sway = summerActive ? 1 : 0.3;
    crownMesh.rotation.z = Math.sin(t * 0.8) * 0.018 * sway;
    crownMesh.rotation.x = Math.cos(t * 0.6) * 0.012 * sway;
  }

  updateLabels();
  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ============================================================================
// 启动
// ============================================================================
(async function init() {
  buildTrack();
  // 真模型异步替换完成后：刷新对应站点悬浮标签的 Box3 锚点（大树变高/变矮）
  modelSwapListeners.push((entryId) => {
    CONFIG.stations.forEach((st, i) => {
      if (st.models.some((m) => m.id === entryId)) refreshLabelAnchor(i);
    });
    // 夏日摇摆动画引用换成真树（命名沿用 bigtree_crown）
    if (entryId === 'station_summer') {
      crownMesh = scene.getObjectByName('bigtree_crown') || crownMesh;
    }
    // 真模型替换改变站点 Box3：按真实顶点外缘复测 01/02/04 放大倍率（只降不升，必收敛）
    const si = CONFIG.stations.findIndex((s) => (s.scaleBoost || s.models[0].innerBoost) && s.models.some((m) => m.id === entryId));
    if (si >= 0) enlargeStation(si);
    // 真模型替换可能改变站点 Box3：复测空间越界（树自动内收并记录）
    auditIslandBounds();
  });
  await buildWorld();
  pondMesh = scene.getObjectByName('pond') || null;
  crownMesh = scene.getObjectByName('bigtree_crown') || null;
  pondCtl = await setupPondInteraction();
  ripples = [];
  scene.traverse((o) => { if (o.name === 'pond_ripple') ripples.push(o); });
  buildStonePaths();                                       // 四向石板小路（仅轨道内圈：池塘外缘 → 内轨前）
  sweepCrossSeasonTrees();                                 // 清跨季树：θ_mid ± 36° 安全域归位（挤则删克隆树）
  resolveTreeOverlaps();                                   // 全局重合排查（树vs石板 / 树vs树，挪移或移除克隆树）
  setupSmoke();                                            // 车头烟团对象池
  cvGuide.collect();                                       // 收集车头灯/侧窗材质（含共用检查）
  cvGuide.addHitboxes();                                   // 整列透明点击盒（易点中优化）
  buildUI();
  prewarmPlaceholders();
  setupDebug();
  auditIslandBounds();                                     // 最终空间自检（越界自动内收并记录）
  applySeason('overview', 0.1);
  cvGuide.arm(2.5);                                        // 加载完成约 2.5s 后首次双闪
  animate();
  window.__SCENE_READY__ = true;
  window.__CV_GUIDE__ = cvGuide;      // 调试自检句柄（与 __SCENE_READY__ 同级）
  console.info('[WORKS IN SEASON] ready · 按 D 或 URL 加 ?debug=true 打开调试面板');
})();
