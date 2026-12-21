// ============================================================================
// textures.js · 2D 贴图工具
//   · loadImageTexture   真图加载 + 失败/留空时 Canvas 占位图降级
//   · makePlaceholderCanvas  带编号 / 名称 / 边框 / ↑TOP 朝向标记的占位图
//   · normalizeShapeUV   ShapeGeometry UV 归一化到 [0,1]，防止黑图拉伸
//   · makeSignBoard      挤出体 + 正面贴片（带防 Z-fighting 安全偏移）
// ============================================================================
import * as THREE from 'three';

const texLoader = new THREE.TextureLoader();

// ---- Canvas 占位图 ----------------------------------------------------------
// 画出场馆编号、作品名、四周边框和 ↑TOP 朝向标记，替换真图前可直观检查
// 是否倒置 / 镜像 / 拉伸。
export function makePlaceholderCanvas({
  width = 512,
  height = 640,
  badge = '01',
  title = '作品标题',
  subtitle = '',
  accent = '#D98E9B',
  footer = 'PLACEHOLDER',
} = {}) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const g = c.getContext('2d');

  // 底色（暖奶油纸感）
  g.fillStyle = '#FBF6EC';
  g.fillRect(0, 0, width, height);

  // 淡淡的纸纹斜线
  g.strokeStyle = 'rgba(180,160,130,0.10)';
  g.lineWidth = 1;
  for (let i = -height; i < width; i += 14) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + height, height); g.stroke();
  }

  // 四周边框（双线）
  g.strokeStyle = accent; g.lineWidth = Math.max(4, width * 0.012);
  g.strokeRect(width * 0.045, height * 0.045, width * 0.91, height * 0.91);
  g.strokeStyle = 'rgba(120,100,80,0.45)'; g.lineWidth = 1.5;
  g.strokeRect(width * 0.075, height * 0.075, width * 0.85, height * 0.85);

  // ↑ TOP 朝向标记（顶部居中）
  g.fillStyle = accent;
  const ax = width / 2, ay = height * 0.115;
  g.beginPath();
  g.moveTo(ax, ay - height * 0.028);
  g.lineTo(ax - width * 0.035, ay + height * 0.012);
  g.lineTo(ax + width * 0.035, ay + height * 0.012);
  g.closePath(); g.fill();
  g.fillRect(ax - width * 0.008, ay + height * 0.012, width * 0.016, height * 0.035);
  g.font = `600 ${Math.round(height * 0.032)}px system-ui, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('↑ TOP 顶部', ax, ay + height * 0.075);

  // 大编号
  g.fillStyle = accent;
  g.font = `800 ${Math.round(height * 0.20)}px system-ui, sans-serif`;
  g.fillText(badge, ax, height * 0.40);

  // 作品名与副标题
  g.fillStyle = '#5B4A38';
  g.font = `700 ${Math.round(height * 0.052)}px system-ui, sans-serif`;
  g.fillText(title, ax, height * 0.56);
  if (subtitle) {
    g.fillStyle = 'rgba(91,74,56,0.7)';
    g.font = `400 ${Math.round(height * 0.034)}px system-ui, sans-serif`;
    g.fillText(subtitle, ax, height * 0.63);
  }

  // 底部标记条
  g.fillStyle = 'rgba(120,100,80,0.55)';
  g.font = `500 ${Math.round(height * 0.026)}px system-ui, sans-serif`;
  g.fillText(footer, ax, height * 0.90);

  // 四角定位十字（检查镜像/旋转用：左上十字多一撇）
  g.strokeStyle = 'rgba(120,100,80,0.8)'; g.lineWidth = 2;
  const cross = (x, y, extra) => {
    g.beginPath();
    g.moveTo(x - 10, y); g.lineTo(x + 10, y);
    g.moveTo(x, y - 10); g.lineTo(x, y + 10);
    if (extra) { g.moveTo(x + 4, y - 14); g.lineTo(x + 14, y - 14); }
    g.stroke();
  };
  cross(width * 0.09, height * 0.09, true);
  cross(width * 0.91, height * 0.09);
  cross(width * 0.09, height * 0.91);
  cross(width * 0.91, height * 0.91);

  return c;
}

export function canvasTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---- 真图加载 + 占位降级 -----------------------------------------------------
// url 为空或加载失败时保留带方向标记的占位图，绝不黑图。
export function loadImageTexture(url, phOpts = {}) {
  const fallback = canvasTexture(makePlaceholderCanvas(phOpts));
  if (!url) return fallback;
  texLoader.load(
    url,
    (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      fallback.image = tex.image;
      fallback.needsUpdate = true;
    },
    undefined,
    () => console.info(`[textures] 图片加载失败，保留占位图: ${url}`),
  );
  return fallback;
}

// ---- ShapeGeometry UV 归一化 -------------------------------------------------
// ShapeGeometry 默认把顶点坐标直接当 UV，图片会被裁切/拉伸甚至全黑。
// 这里按包围盒把 uv 手动归一化到 [0,1]。
export function normalizeShapeUV(geometry) {
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox;
  const sizeX = bb.max.x - bb.min.x || 1;
  const sizeY = bb.max.y - bb.min.y || 1;
  const pos = geometry.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) - bb.min.x) / sizeX;
    uv[i * 2 + 1] = (pos.getY(i) - bb.min.y) / sizeY;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

// ---- 圆角矩形 Shape ----------------------------------------------------------
export function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}

// ---- 带厚度展板：挤出框 + 正面贴图贴片 ----------------------------------------
// 正面贴片用单独的 ShapeGeometry 承载图片（UV 已归一化），并放在挤出体
// 最外表面之外（depth + bevelThickness + 0.002 安全偏移），避免 Z-fighting。
export function makeSignBoard({
  width = 1,
  height = 1.3,
  depth = 0.06,
  radius = 0.05,
  bevel = 0.008,
  texture = null,
  frameColor = '#8A6742',
  emissive = 0,          // >0 时正面自发光（屏幕类）
} = {}) {
  const group = new THREE.Group();
  const shape = roundedRectShape(width, height, radius);

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2,
    curveSegments: 12,
  });
  const frame = new THREE.Mesh(
    extrude,
    new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.7, metalness: 0.05 }),
  );
  frame.castShadow = frame.receiveShadow = true;
  group.add(frame);

  if (texture) {
    const faceShape = roundedRectShape(width * 0.94, height * 0.94, radius * 0.8);
    const faceGeo = normalizeShapeUV(new THREE.ShapeGeometry(faceShape, 12));
    const faceMat = emissive > 0
      ? new THREE.MeshStandardMaterial({ map: texture, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: emissive, roughness: 0.6 })
      : new THREE.MeshBasicMaterial({ map: texture, toneMapped: true });
    const face = new THREE.Mesh(faceGeo, faceMat);
    face.position.z = depth + bevel + 0.002;   // 防 Z-fighting 安全偏移
    face.name = emissive > 0 ? 'glow_face' : 'poster_face';
    group.add(face);
  }
  return group;
}
