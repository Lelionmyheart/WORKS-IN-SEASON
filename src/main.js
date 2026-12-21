// ============================================================================
// main.js · WORKS IN SEASON 主场景
//   渲染器 / 轨道与列车 / 交互状态机（overview → traveling → focused）/
//   四季环境过渡 / 胶囊标签 / 2D 展板 / 调试面板接入
// ============================================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { gsap } from 'gsap';
import { CONFIG } from './config.js';
import { loadEntry, glowRegistry } from './loader.js';
import { SeasonParticles } from './particles.js';
import { makePlaceholderCanvas } from './textures.js';
import { initDebugPanel } from './debugPanel.js';
import './style.css';

const wrap01 = (t) => ((t % 1) + 1) % 1;
const rad = (d) => THREE.MathUtils.degToRad(d);

// ---- 渲染器 / 场景 / 相机 ------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.renderer.maxPixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = CONFIG.renderer.exposure;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#F7F3EB');
scene.fog = new THREE.Fog('#F7F3EB', CONFIG.seasons.overview.fogNear, CONFIG.seasons.overview.fogFar);

const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 400);
camera.position.fromArray(CONFIG.overview.camPos);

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
sun.shadow.bias = -0.0004;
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

const railMat = new THREE.MeshStandardMaterial({ color: '#8B7E6A', roughness: 0.45, metalness: 0.55 });
const sleeperMat = new THREE.MeshStandardMaterial({ color: '#8A6742', roughness: 0.9 });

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

  // 枕木：InstancedMesh 沿弧长均布
  const len = curve.getLength();
  const count = Math.floor(len / CONFIG.rail.sleeperSpacing);
  const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(gauge + 0.3, 0.045, 0.15), sleeperMat, count);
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
let surfaceY = 0.94;             // 岛屿草面世界高度（加载后实测，所有地表物体落在草坪上）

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
  }
  for (const v of CONFIG.train.vehicles) await addEntry(v, scene);
  for (const t of CONFIG.trees) await addEntry(t, scene);
  // 喷泉水雾发射器就位（01 春 · 喷泉顶部）
  const fountainRec = entries.get('station_spring');
  if (fountainRec) {
    const fb = new THREE.Box3().setFromObject(fountainRec.group);
    const c = fb.getCenter(new THREE.Vector3());
    particles.setMistPosition(c.x, fb.max.y - 0.15, c.z);
  }
}

// ============================================================================
// 列车运动（最短路径 / 车厢跟随 / 双向一致）
// ============================================================================
let trainT = 0.15;
let direction = 1;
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

// ============================================================================
// 四季环境切换（GSAP 平滑过渡）
// ============================================================================
const particles = new SeasonParticles(scene, CONFIG.particles.textures);
let pondMesh = null;
let crownMesh = null;
let summerActive = false;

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
  particles.setMistActive(key === 'spring');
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
  // 最短有符号弧长差 delta ∈ [-0.5, 0.5]
  let delta = st.trackT - cur;
  delta -= Math.round(delta);
  direction = delta >= 0 ? 1 : -1;
  state = 'traveling';
  cruising = false;
  orbit.enabled = false;
  dimUI(true);
  setNavActive(i);

  const dur = 1.3 + Math.abs(delta) * 4.5;
  trainProxy.t = cur;
  gsap.to(trainProxy, {
    t: cur + delta, duration: dur, ease: 'power2.inOut',
    onUpdate: () => { trainT = trainProxy.t; },
  });
  gsap.to(camera.position, {
    x: st.camPos[0], y: st.camPos[1], z: st.camPos[2],
    duration: Math.max(1.2, dur * 0.85), ease: 'power2.inOut',
  });
  gsap.to(orbit.target, {
    x: st.camTarget[0], y: st.camTarget[1], z: st.camTarget[2],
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
  gsap.to(camera.position, {
    x: CONFIG.overview.camPos[0], y: CONFIG.overview.camPos[1], z: CONFIG.overview.camPos[2],
    duration: 1.6, ease: 'power2.inOut',
  });
  gsap.to(orbit.target, {
    x: CONFIG.overview.camTarget[0], y: CONFIG.overview.camTarget[1], z: CONFIG.overview.camTarget[2],
    duration: 1.6, ease: 'power2.inOut',
    onComplete: () => {
      state = 'overview';
      direction = 1;
      cruising = true;
      orbit.enabled = true;
      dimUI(false);
    },
  });
}

// ---- 2D 作品集展板 --------------------------------------------------------------
function workImageSrc(work, st) {
  if (work.image) return work.image;
  return makePlaceholderCanvas({
    badge: st.id, title: work.title, subtitle: st.nameEn,
    accent: st.themeColor || '#D98E6C', footer: `${st.name} · 待替换`,
  }).toDataURL('image/png');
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
    if (e.key === 'Escape') backToOverview();
  });
}

const projV = new THREE.Vector3();
function updateLabels() {
  CONFIG.stations.forEach((st, i) => {
    const el = labelEls[i];
    const m = st.models[0];
    projV.set(m.position[0], surfaceY + m.position[1] + st.labelHeight, m.position[2]);
    projV.project(camera);
    if (projV.z > 1 || state !== 'overview') {
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
      return;
    }
    el.style.opacity = '1';
    el.style.pointerEvents = 'auto';
    el.style.left = `${(projV.x * 0.5 + 0.5) * innerWidth}px`;
    el.style.top = `${(-projV.y * 0.5 + 0.5) * innerHeight}px`;
  });
}

// ---- 3D 点击拾取站点 ------------------------------------------------------------------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downXY = null;

renderer.domElement.addEventListener('pointerdown', (e) => { downXY = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downXY) return;
  const moved = Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]);
  downXY = null;
  if (moved > 6) return;                       // 拖拽视角不算点击
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(stationRoots, true);
  if (!hits.length) return;
  let obj = hits[0].object;
  while (obj) {
    if (obj.userData && obj.userData.stationIndex !== undefined) {
      goToStation(obj.userData.stationIndex);
      return;
    }
    obj = obj.parent;
  }
});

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

function animate() {
  requestAnimationFrame(animate);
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

  // 夏季水面波光
  if (pondMesh && summerActive) {
    pondMesh.material.emissive.set('#BFE8F2');
    pondMesh.material.emissiveIntensity = 0.18 + Math.sin(t * 2.2) * 0.14;
  } else if (pondMesh && pondMesh.material.emissiveIntensity !== 0) {
    pondMesh.material.emissiveIntensity = 0;
  }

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
  await buildWorld();
  pondMesh = scene.getObjectByName('pond') || null;
  crownMesh = scene.getObjectByName('bigtree_crown') || null;
  buildUI();
  setupDebug();
  applySeason('overview', 0.1);
  animate();
  window.__SCENE_READY__ = true;
  console.info('[WORKS IN SEASON] ready · 按 D 或 URL 加 ?debug=true 打开调试面板');
})();
