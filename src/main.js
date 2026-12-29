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
import './style.css';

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
  labelAnchors[i] = new THREE.Vector3(sc.x, sb.max.y + 0.5, sc.z);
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
  for (const v of CONFIG.train.vehicles) await addEntry(v, scene);
  for (const t of CONFIG.trees) await addEntry(t, scene);
  // 地表细节：花 / 草 / 落叶 / 雪堆 / 脚印，严格避让轨道、湖湾与站点底座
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
    lists.flat().forEach((w) => { if (!w.image) jobs.push(() => workImageSrc(w, st)); });
  });
  const step = () => { const j = jobs.shift(); if (j) { j(); setTimeout(step, 0); } };
  if (window.requestIdleCallback) requestIdleCallback(step, { timeout: 3000 });
  else setTimeout(step, 500);
}

function renderWorks(st, works) {
  const worksEl = document.getElementById('panel-works');
  worksEl.innerHTML = '';
  worksEl.classList.toggle('portrait', !!st.portrait);
  works.forEach((w) => {
    const card = document.createElement('div');
    card.className = 'work-card';
    const img = document.createElement('img');
    img.alt = w.title;
    img.src = workImageSrc(w, st);
    img.onerror = () => { img.onerror = null; img.src = workImageSrc({ ...w, image: '' }, st); };
    const body = document.createElement('div');
    body.className = 'wc-body';
    const title = document.createElement('div');
    title.className = 'wc-title';
    title.textContent = w.title;
    const desc = document.createElement('div');
    desc.className = 'wc-desc';
    desc.textContent = w.desc;
    body.append(title, desc);
    card.append(img, body);
    worksEl.appendChild(card);
  });
}

function showPanel(i) {
  const st = CONFIG.stations[i];
  panel.style.setProperty('--theme', st.themeColor || '#D98E6C');
  document.getElementById('panel-no').textContent = st.id;
  document.getElementById('panel-season').textContent = `${st.seasonLabel} · ${st.nameEn}`;
  document.getElementById('panel-title').textContent = st.name;
  document.getElementById('panel-en').textContent = st.nameEn;
  document.getElementById('panel-intro').textContent = st.intro;

  // 双 Tab（01 春 · 教育科技：Web 系统 / Python · Streamlit）
  const tabsEl = document.getElementById('panel-tabs');
  tabsEl.innerHTML = '';
  if (st.tabs && st.tabs.length) {
    tabsEl.style.display = 'flex';
    const activate = (ti) => {
      tabsEl.querySelectorAll('button').forEach((b, bi) => b.classList.toggle('active', bi === ti));
      renderWorks(st, st.tabs[ti].works);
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

  document.getElementById('btn-prev').onclick = () => goToStation((i + CONFIG.stations.length - 1) % CONFIG.stations.length);
  document.getElementById('btn-next').onclick = () => goToStation((i + 1) % CONFIG.stations.length);
  panel.classList.add('open');
  panel.setAttribute('aria-hidden', 'false');
  document.body.classList.add('panel-open');
}

function hidePanel() {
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
    b.append(dot, no, document.createTextNode(`${st.seasonLabel} · ${st.name}`));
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
    lab.append(ldot, lno, document.createTextNode(` | ${st.name}`));
    lab.addEventListener('click', () => goToStation(i));
    labelsLayer.appendChild(lab);
    labelEls.push(lab);
  });
  document.getElementById('btn-overview').addEventListener('click', backToOverview);
  document.getElementById('panel-close').addEventListener('click', backToOverview);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (resumeModal.isOpen()) return;      // 弹窗自行处理 Esc，不触发返回全景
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

renderer.domElement.addEventListener('pointermove', (e) => {
  if (resumeModal.isOpen()) return;
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  renderer.domElement.style.cursor =
    raycaster.intersectObjects(trainGroups(), true).length ? 'pointer' : '';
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
  // 命中列车整组（车头 + 两节车厢的任一子 mesh）→ 弹出简历，点击坐标用于开合动效
  if (raycaster.intersectObjects(trainGroups(), true).length) {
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
    trainT = wrap01(trainT + CONFIG.train.cruiseSpeed * dt);
    trainProxy.t = trainT;
  }
  updateTrain();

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
  });
  await buildWorld();
  pondMesh = scene.getObjectByName('pond') || null;
  crownMesh = scene.getObjectByName('bigtree_crown') || null;
  pondCtl = await setupPondInteraction();
  ripples = [];
  scene.traverse((o) => { if (o.name === 'pond_ripple') ripples.push(o); });
  buildUI();
  prewarmPlaceholders();
  setupDebug();
  applySeason('overview', 0.1);
  animate();
  window.__SCENE_READY__ = true;
  console.info('[WORKS IN SEASON] ready · 按 D 或 URL 加 ?debug=true 打开调试面板');
})();
