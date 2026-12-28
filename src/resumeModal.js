// ============================================================================
// resumeModal.js · 点击列车弹出简历 PDF 窗口
//   pdfjs-dist 全页渲染到高分辨率 Canvas（2x × devicePixelRatio 超采样，放大不糊）
//   滚轮缩放 0.6~4x（指针锚点）· 拖拽平移（边界约束）· 双击复位适配宽度
//   macOS Quick Look 式开合动效：transform-origin 动态指向点击坐标
// ============================================================================
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

const ZOOM_MIN = 0.6;
const ZOOM_MAX = 4;
const EDGE_MARGIN = 80;        // 拖拽边界：文档至少保留 80px 在视野内
const FIT_PADDING = 36;
const CLOSE_MS = 340;          // 关闭动画时长（略大于 320ms 过渡）

export function initResumeModal({ orbit, resume }) {
  // ---- DOM ------------------------------------------------------------------
  const overlay = document.createElement('div');
  overlay.id = 'resume-overlay';
  overlay.style.display = 'none';

  const win = document.createElement('div');
  win.className = 'resume-window';

  const titlebar = document.createElement('div');
  titlebar.className = 'resume-titlebar';
  const title = document.createElement('span');
  title.className = 'resume-title';
  title.textContent = resume.title || 'Resume';
  const closeBtn = document.createElement('button');
  closeBtn.className = 'resume-close';
  closeBtn.title = '关闭 (Esc)';
  closeBtn.textContent = '×';
  titlebar.append(title, closeBtn);

  const body = document.createElement('div');
  body.className = 'resume-body';
  const content = document.createElement('div');
  content.className = 'resume-content';
  body.appendChild(content);

  win.append(titlebar, body);
  overlay.appendChild(win);
  document.body.appendChild(overlay);

  // ---- 状态 -------------------------------------------------------------------
  let isOpen = false;
  let isClosing = false;
  let orbitWasEnabled = true;
  let scale = 1, tx = 0, ty = 0;
  let contentW = 0, contentH = 0;
  let renderPromise = null;
  const pageTops = [];           // 每页在内容坐标系中的顶部位置（文档内跳转用）
  const pageCanvases = [];       // { page, canvas, renderedScale } 缩放超阈值时按需重渲染
  const MAX_RENDER_SCALE = 6;    // 单页栅格化倍率上限（防超大 canvas 爆内存）

  const applyTransform = () => {
    content.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
  };

  // 需求约定：CV 始终在窗口居中部分 —— 水平方向锁定居中，只放行垂直平移
  const centerX = () => {
    tx = (body.clientWidth - contentW * scale) / 2;
  };

  // 边界约束：内容较视野小时退化为居中，较大时至少保留 EDGE_MARGIN 在视野内
  const clampAxis = (v, viewLen, contentLen) => {
    const lo = Math.min(EDGE_MARGIN, viewLen - contentLen * scale - EDGE_MARGIN);
    const hi = EDGE_MARGIN;
    return lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v));
  };
  const clampTy = (v) => clampAxis(v, body.clientHeight, contentH);

  // 复位至适配宽度（双击 / 首次渲染完成）
  function fitToWidth() {
    const bw = body.clientWidth, bh = body.clientHeight;
    if (!contentW || !bw) return;
    scale = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, (bw - FIT_PADDING * 2) / contentW));
    centerX();
    ty = contentH * scale <= bh ? (bh - contentH * scale) / 2 : FIT_PADDING;
    applyTransform();
  }

  // 文档内超链接：解析 destination → 页码，垂直滚动到该页顶（水平保持居中）
  async function jumpToDestination(pdf, dest) {
    try {
      const explicit = typeof dest === 'string' ? await pdf.getDestination(dest) : dest;
      if (!explicit) return;
      const idx = await pdf.getPageIndex(explicit[0]);
      ty = clampTy(FIT_PADDING - pageTops[idx] * scale);
      centerX();
      applyTransform();
    } catch (err) {
      console.warn('[resume] 文档内跳转失败：', err);
    }
  }

  // ---- PDF 渲染 ---------------------------------------------------------------
  async function renderPdf() {
    const loadingEl = document.createElement('div');
    loadingEl.className = 'resume-loading';
    loadingEl.textContent = '简历加载中…';
    body.appendChild(loadingEl);
    try {
      const pdf = await pdfjsLib.getDocument({ url: resume.url }).promise;
      // 2x 超采样 × devicePixelRatio（上限 2）：放大到 4x 依然清晰
      const renderScale = 2 * Math.min(window.devicePixelRatio || 1, 2);
      content.innerHTML = '';
      let maxW = 0, totalH = 0;
      pageTops.length = 0;
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const vp1 = page.getViewport({ scale: 1 });
        // 每页包一层 pagebox：Canvas + 透明注解层（超链接热区）叠加
        const pageBox = document.createElement('div');
        pageBox.className = 'resume-pagebox';
        pageBox.style.width = `${vp1.width}px`;
        pageBox.style.height = `${vp1.height}px`;
        const canvas = document.createElement('canvas');
        canvas.className = 'resume-page';
        const vp = page.getViewport({ scale: renderScale });
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);
        await page.render({ canvas, viewport: vp }).promise;
        pageCanvases.push({ page, canvas, renderedScale: renderScale });
        pageBox.appendChild(canvas);
        content.appendChild(pageBox);
        maxW = Math.max(maxW, vp1.width);
        pageTops.push(totalH);
        totalH += vp1.height;

        // 超链接：按注解矩形铺透明 <a> 热区，随内容 transform 一起缩放
        const annotations = await page.getAnnotations();
        const links = annotations.filter((a) => a.subtype === 'Link');
        if (links.length) {
          const layer = document.createElement('div');
          layer.className = 'resume-annos';
          for (const a of links) {
            // v6 移除了 convertToViewportRectangle：用两个角点换算（PDF 原点在左下，注意 y 翻转）
            const [rx1, ry1, rx2, ry2] = a.rect;
            const [tx1, ty1] = vp1.convertToViewportPoint(rx1, ry2);
            const [tx2, ty2] = vp1.convertToViewportPoint(rx2, ry1);
            const el = document.createElement('a');
            el.className = 'resume-link';
            el.style.left = `${Math.min(tx1, tx2)}px`;
            el.style.top = `${Math.min(ty1, ty2)}px`;
            el.style.width = `${Math.abs(tx2 - tx1)}px`;
            el.style.height = `${Math.abs(ty2 - ty1)}px`;
            if (a.url) {
              el.href = a.url;
              el.target = '_blank';
              el.rel = 'noopener';
            } else if (a.dest) {
              // 文档内跳转：定位到目标页顶
              el.href = '#';
              el.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                jumpToDestination(pdf, a.dest);
              });
            }
            layer.appendChild(el);
          }
          pageBox.appendChild(layer);
        }
      }
      contentW = maxW;
      contentH = totalH + (pdf.numPages - 1) * 18;   // 与 .resume-content 的 gap 一致
      fitToWidth();
    } catch (err) {
      console.error('[resume] PDF 加载失败：', err);
      content.innerHTML = '';
      const errEl = document.createElement('div');
      errEl.className = 'resume-error';
      const msg = document.createElement('p');
      msg.textContent = '简历加载失败，请尝试在新标签页中打开。';
      const link = document.createElement('a');
      link.href = resume.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = '新标签页打开 PDF →';
      errEl.append(msg, link);
      body.appendChild(errEl);
    } finally {
      loadingEl.remove();
    }
  }

  // 缩放自适应重渲染：Canvas 栅格化倍率跟进 缩放级别 × devicePixelRatio，
  // 任意放大倍率下都保持与原 PDF 一致的清晰度（防抖 180ms，超采样 1.25x 余量）
  let rerenderTimer = null;
  function scheduleRerender() {
    clearTimeout(rerenderTimer);
    rerenderTimer = setTimeout(rerenderForZoom, 180);
  }
  async function rerenderForZoom() {
    const dpr = window.devicePixelRatio || 1;
    await Promise.all(pageCanvases.map(async (rec) => {
      const needed = Math.min(MAX_RENDER_SCALE, scale * dpr * 1.25);
      if (needed <= rec.renderedScale * 1.1) return;      // 滞后阈值，避免抖动
      const vp = rec.page.getViewport({ scale: needed });
      rec.canvas.width = Math.floor(vp.width);
      rec.canvas.height = Math.floor(vp.height);
      await rec.page.render({ canvas: rec.canvas, viewport: vp }).promise;
      rec.renderedScale = needed;
    }));
  }

  // ---- 交互：滚轮缩放 / 拖拽平移 / 双击复位 ---------------------------------------
  body.addEventListener('wheel', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!contentW) return;
    const rect = body.getBoundingClientRect();
    const my = e.clientY - rect.top;
    const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, scale * Math.exp(-e.deltaY * 0.0016)));
    if (next === scale) return;
    // 指针锚点：缩放前后鼠标下的文档点保持不动，避免大幅跳动（仅垂直向，水平恒居中）
    ty = my - ((my - ty) / scale) * next;
    scale = next;
    centerX();
    ty = clampTy(ty);
    applyTransform();
    scheduleRerender();          // 放大后按新倍率重栅格化，保持原 PDF 清晰度
  }, { passive: false });

  let drag = null;
  body.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.target.closest('a')) return;        // 点超链接时不发起拖拽
    drag = { y: e.clientY, ty };
    body.classList.add('dragging');
    body.setPointerCapture(e.pointerId);
  });
  body.addEventListener('pointermove', (e) => {
    if (!drag) return;
    ty = clampTy(drag.ty + e.clientY - drag.y);
    applyTransform();
  });
  const endDrag = () => { drag = null; body.classList.remove('dragging'); };
  body.addEventListener('pointerup', endDrag);
  body.addEventListener('pointercancel', endDrag);

  body.addEventListener('dblclick', (e) => {
    e.preventDefault();
    e.stopPropagation();
    fitToWidth();
  });

  // ---- 开合（macOS Quick Look：transform-origin 指向点击坐标） ---------------------
  function placeOriginAt(x, y) {
    const wr = win.getBoundingClientRect();
    win.style.transformOrigin = `${x - wr.left}px ${y - wr.top}px`;
  }

  function openAt(x, y) {
    if (isOpen || isClosing) return;
    isOpen = true;
    orbitWasEnabled = orbit.enabled;      // 暂停 OrbitControls，关闭后恢复原值
    orbit.enabled = false;
    overlay.style.display = 'flex';
    void overlay.offsetWidth;             // 强制 reflow，确保起始态生效
    placeOriginAt(x, y);
    win.style.transition = 'none';
    win.style.opacity = '0';
    win.style.transform = 'scale(0.15)';
    void win.offsetWidth;
    win.style.transition = 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease-out';
    win.style.opacity = '1';
    win.style.transform = 'scale(1)';
    if (!renderPromise) renderPromise = renderPdf();
    else if (contentW) fitToWidth();      // 重开时按当前窗口尺寸重新适配
  }

  function close() {
    if (!isOpen || isClosing) return;
    isClosing = true;
    win.style.transform = 'scale(0.15)';
    win.style.opacity = '0';
    setTimeout(() => {
      overlay.style.display = 'none';
      isOpen = false;
      isClosing = false;
      orbit.enabled = orbitWasEnabled;
    }, CLOSE_MS);
  }

  closeBtn.addEventListener('click', (e) => { e.stopPropagation(); close(); });
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  // 遮罩层兜底拦截滚轮（正常已由覆盖层挡住画布，这里防穿透）
  overlay.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen) {
      e.stopPropagation();
      close();
    }
  });

  return {
    open: openAt,
    close,
    isOpen: () => isOpen || isClosing,
  };
}
