// ============================================================================
// debugPanel.js · 浏览器可视化拖拽摆位调试面板
//   · 入口：URL 带 ?debug=true，或按 D，或点右下角「调试」
//   · 点击选中 + TransformControls 拖拽（W/E/R 切换 移动/旋转/缩放）
//   · lil-gui：参数微调 / trackT 停靠预览 / 轨道辅助线 / 植被增删复制 /
//     镜头机位采集 / 导出与 config.js 结构一致的 JSON
// ============================================================================
import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import GUI from 'lil-gui';
import { renormalize } from './loader.js';

export function initDebugPanel(ctx) {
  const {
    scene, camera, renderer, orbit, config,
    entries,                 // Map<entryId, { entry, group }>
    trackApi,                // { rebuildFromPoints(pts2D), setHelpersVisible(v), controlSpheres, previewT(t) }
    cameraApi,               // { previewSeason(i), captureStationCam(i), captureOverview() }
    treesApi,                // { duplicate(id), add(type), remove(id) }
    getState,                // () => 'overview' | 'traveling' | 'focused'
  } = ctx;

  // ---- 开关 ----------------------------------------------------------------
  let enabled = new URLSearchParams(location.search).get('debug') === 'true';
  let gui = null;
  let tc = null;
  let selectedId = null;

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function selectableList() {
    const list = { '（不选）': '' };
    entries.forEach((_, id) => { list[id] = id; });
    config.rail.controlPoints.forEach((_, i) => { list[`轨道控制点 cp_${i}`] = `cp_${i}`; });
    return list;
  }

  function findEntryRecord(id) { return entries.get(id) || null; }

  function select(id) {
    selectedId = id || null;
    if (!tc) return;
    tc.detach();
    const helper = tc.getHelper ? tc.getHelper() : tc;
    helper.visible = !!id;
    if (!id) return;
    if (id.startsWith('cp_')) {
      const i = Number(id.slice(3));
      const sphere = trackApi.controlSpheres[i];
      if (sphere) tc.attach(sphere);
      return;
    }
    const rec = findEntryRecord(id);
    if (rec) tc.attach(rec.group);
  }

  // ---- TransformControls -----------------------------------------------------
  function ensureTransformControls() {
    if (tc) return;
    tc = new TransformControls(camera, renderer.domElement);
    tc.setSize(0.85);
    // r169+：辅助可视化通过 getHelper() 加入场景
    const helper = tc.getHelper ? tc.getHelper() : tc;
    helper.name = 'debug_transform_helper';
    scene.add(helper);
    // 拖拽坐标轴时临时禁用 OrbitControls，松手恢复
    tc.addEventListener('dragging-changed', (e) => { orbit.enabled = !e.value; });
    tc.addEventListener('objectChange', () => {
      if (selectedId && selectedId.startsWith('cp_')) {
        syncControlPointsFromSpheres();
      } else if (selectedId) {
        const rec = findEntryRecord(selectedId);
        if (rec) {
          rec.entry.position = rec.group.position.toArray();
          const d = THREE.MathUtils.radToDeg;
          rec.entry.rotationDeg = [d(rec.group.rotation.x), d(rec.group.rotation.y), d(rec.group.rotation.z)];
        }
      }
      refreshInspector();
    });
    window.addEventListener('keydown', (e) => {
      if (!enabled || e.target.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      if (k === 'w') tc.setMode('translate');
      if (k === 'e') tc.setMode('rotate');
      if (k === 'r') tc.setMode('scale');
    });
  }

  function syncControlPointsFromSpheres() {
    const pts = trackApi.controlSpheres.map((s) => [s.position.x, 0, s.position.z]);
    pts.forEach((p, i) => { config.rail.controlPoints[i] = p; });
    trackApi.rebuildFromPoints(pts);
  }

  // ---- lil-gui ---------------------------------------------------------------
  let inspectorControllers = [];
  const params = {
    select: '',
    trackT: 0,
    showHelpers: false,
    newTreeType: 'tree_sakura',
    seasonPreview: 0,
  };

  function clearInspector(folder) {
    inspectorControllers.forEach((c) => c.destroy());
    inspectorControllers = [];
  }

  function refreshInspector() {
    if (!gui) return;
    inspectorControllers.forEach((c) => c.updateDisplay());
  }

  function buildGui() {
    gui = new GUI({ title: '四季列车 · 调试面板' });

    // 对象选择
    const fSel = gui.addFolder('① 对象选择');
    fSel.add(params, 'select', selectableList()).name('选中对象').onChange(select).listen();
    const modes = { 移动: () => tc && tc.setMode('translate'), 旋转: () => tc && tc.setMode('rotate'), 缩放: () => tc && tc.setMode('scale') };
    fSel.add(modes, '移动');
    fSel.add(modes, '旋转');
    fSel.add(modes, '缩放');
    fSel.open();

    // 选中对象参数
    const fIns = gui.addFolder('② 选中对象参数');
    const bindInspector = () => {
      clearInspector(fIns);
      const rec = findEntryRecord(selectedId);
      if (!rec) return;
      const { entry } = rec;
      const push = (c) => inspectorControllers.push(c);
      push(fIns.add(entry, 'targetHeight', 0.1, 20, 0.05).name('目标高度').onChange(() => renormalize(rec.group, entry)));
      push(fIns.add(entry, 'scaleMultiplier', 0.1, 5, 0.05).name('缩放倍率').onChange(() => renormalize(rec.group, entry)));
      push(fIns.add(entry, 'yOffset', -3, 3, 0.01).name('Y 偏移').onChange(() => renormalize(rec.group, entry)));
      if (entry.forwardAxis !== undefined) {
        push(fIns.add(entry, 'forwardAxis', ['+Z', '-Z', '+X', '-X']).name('车头朝向').onChange(() => {
          // 重新加载该载具以应用朝向（简单可靠）
          rec.reload && rec.reload();
        }));
      }
      if (entry.tint !== undefined) {
        push(fIns.addColor(entry, 'tint').name('秋叶微调色').onChange(() => rec.reload && rec.reload()));
      }
      push(fIns.add({ p: entry.position }, 'p').name('位置（拖坐标轴修改）').disable());
    };
    gui.onChange(() => {}); // 占位，保持 gui 活跃
    const relink = { 刷新参数面板: bindInspector };
    fSel.add(relink, '刷新参数面板');
    fIns.open();

    // 轨道
    const fRail = gui.addFolder('③ 轨道与列车');
    fRail.add(params, 'trackT', 0, 1, 0.001).name('trackT 停靠预览')
      .onChange((v) => trackApi.previewT(v))
      .onFinishChange(() => trackApi.previewDone && trackApi.previewDone())
      .listen();
    fRail.add(params, 'showHelpers').name('显示轨道辅助线/控制点').onChange((v) => trackApi.setHelpersVisible(v));
    fRail.open();

    // 植被
    const fTree = gui.addFolder('④ 植被');
    fTree.add(params, 'newTreeType', ['tree_sakura', 'tree_palm', 'tree_autumn', 'tree_pine_snow']).name('新树类型');
    fTree.add({ 复制当前树: () => { if (selectedId && treesApi.duplicate(selectedId)) rebuildSelector(); } }, '复制当前树');
    fTree.add({ 新增一棵树: () => { if (treesApi.add(params.newTreeType)) rebuildSelector(); } }, '新增一棵树');
    fTree.add({
      删除选中树: () => {
        if (selectedId && treesApi.remove(selectedId)) { select(''); params.select = ''; rebuildSelector(); }
      },
    }, '删除选中树');

    // 镜头机位
    const fCam = gui.addFolder('⑤ 镜头机位');
    const stationOptions = {};
    config.stations.forEach((s, i) => { stationOptions[`${s.id} ${s.seasonLabel}·${s.name}`] = i; });
    fCam.add(params, 'seasonPreview', stationOptions).name('选中站点').listen();
    fCam.add({ fn: () => cameraApi.previewSeason(params.seasonPreview) }, 'fn').name('预览选中站点季节氛围');
    fCam.add({ fn: () => cameraApi.captureStationCam(params.seasonPreview) }, 'fn').name('设为该站进站镜头 (camPos / camTarget)');
    fCam.add({ fn: () => cameraApi.captureOverview() }, 'fn').name('设为全景初始机位 (overview)');

    // 导出
    const fExp = gui.addFolder('⑥ 导出 JSON');
    fExp.add({ 复制布局JSON: () => exportJSON(true) }, '复制布局JSON');
    fExp.add({ 下载config_json: () => exportJSON(false) }, '下载config_json');

    function rebuildSelector() {
      // 重建下拉选项（树木增删后）
      const names = Object.keys(selectableList());
      fSel.controllers.forEach((c) => {
        if (c._name === '选中对象') { c.options(selectableList()); }
      });
      void names;
    }
    gui._rebuildSelector = rebuildSelector;
  }

  // ---- 导出 JSON（结构与 src/config.js 严格一致） ------------------------------
  function exportJSON(toClipboard) {
    const out = {
      overview: {
        camPos: round3(config.overview.camPos),
        camTarget: round3(config.overview.camTarget),
      },
      island: stripEntry(config.island),
      rail: { ...config.rail, controlPoints: config.rail.controlPoints.map(round3) },
      train: { cruiseSpeed: config.train.cruiseSpeed, vehicles: config.train.vehicles.map(stripEntry) },
      stations: config.stations.map((s) => ({
        ...s,
        camPos: round3(s.camPos),
        camTarget: round3(s.camTarget),
        models: s.models.map(stripEntry),
      })),
      trees: config.trees.map(stripEntry),
      seasons: config.seasons,
      particles: config.particles,
    };
    const json = JSON.stringify(out, null, 2);
    if (toClipboard) {
      navigator.clipboard.writeText(json)
        .then(() => console.info('[debug] 布局 JSON 已复制到剪贴板'))
        .catch(() => console.info('[debug] 剪贴板不可用，请用下载按钮'));
    } else {
      const blob = new Blob([json], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'config.json';
      a.click();
      URL.revokeObjectURL(a.href);
    }
  }
  const round3 = (arr) => arr.map((v) => Math.round(v * 1000) / 1000);
  function stripEntry(e) {
    const o = { ...e };
    if (e.position) o.position = round3(e.position);
    if (e.rotationDeg) o.rotationDeg = round3(e.rotationDeg);
    return o;
  }

  // ---- 点击选中 ----------------------------------------------------------------
  function onPointerDown(e) {
    if (!enabled || !tc || (tc.dragging)) return;
    if (e.target !== renderer.domElement) return;
    pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const groups = [];
    entries.forEach((rec) => groups.push(rec.group));
    trackApi.controlSpheres.forEach((s) => groups.push(s));
    const hits = raycaster.intersectObjects(groups, true);
    if (!hits.length) { select(''); params.select = ''; return; }
    let obj = hits[0].object;
    while (obj) {
      if (obj.userData && obj.userData.entryId) {
        select(obj.userData.entryId);
        params.select = obj.userData.entryId;
        return;
      }
      if (obj.userData && obj.userData.cpIndex !== undefined) {
        select(`cp_${obj.userData.cpIndex}`);
        params.select = `cp_${obj.userData.cpIndex}`;
        return;
      }
      obj = obj.parent;
    }
  }

  // ---- 开关逻辑 ------------------------------------------------------------------
  function apply() {
    if (enabled) {
      ensureTransformControls();
      if (!gui) buildGui();
      gui.show();
      tc.enabled = true;
      if (tc.getHelper) tc.getHelper().visible = !!selectedId;
      renderer.domElement.addEventListener('pointerdown', onPointerDown);
    } else {
      if (gui) gui.hide();
      if (tc) { tc.detach(); tc.enabled = false; if (tc.getHelper) tc.getHelper().visible = false; }
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
    }
    console.info(`[debug] 调试面板 ${enabled ? '已开启' : '已关闭'}`);
  }

  window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'd' && !e.metaKey && !e.ctrlKey && e.target.tagName !== 'INPUT') {
      enabled = !enabled;
      apply();
    }
  });
  document.getElementById('debug-btn')?.addEventListener('click', () => {
    enabled = !enabled;
    apply();
  });

  apply();
  return {
    get enabled() { return enabled; },
    refreshAfterTreeChange() { gui && gui._rebuildSelector && gui._rebuildSelector(); },
  };
}
