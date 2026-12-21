// ============================================================================
// particles.js · 四季代码粒子系统（纯 Three.js Points，不使用 .glb）
//   dust    微尘光斑（默认全景）
//   petal   春 · 斜向慢飘淡粉花瓣（#EDB3D0）
//   breeze  夏 · 翠绿 / 暖白光斑与微风叶片（#9AD375）
//   leaf    秋 · 旋转飘落暖金 / 杏橘秋叶（#E9A763）
//   snow    冬 · 柔和飘雪（纯白与极淡 #94D1ED 混色）
//   mist    春 · 喷泉水雾（局部发射器，独立于主粒子）
// 每种粒子预留透明 PNG 纹理路径（config.particles.textures），留空时用
// Canvas 画纯白柔边轮廓图，再按季节染色。
// ============================================================================
import * as THREE from 'three';
import { gsap } from 'gsap';

const BOUNDS = { x: 17, yMin: 0.6, yMax: 11, z: 17 };

// ---- Canvas 柔边轮廓图 -------------------------------------------------------
function softCanvas(shape) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 64);
  g.fillStyle = '#ffffff';
  g.shadowColor = 'rgba(255,255,255,0.9)';
  g.shadowBlur = 8;
  g.translate(32, 32);
  g.beginPath();
  if (shape === 'petal') {          // 花瓣：椭圆带尖
    g.moveTo(0, -18);
    g.bezierCurveTo(14, -10, 12, 12, 0, 18);
    g.bezierCurveTo(-12, 12, -14, -10, 0, -18);
  } else if (shape === 'leaf') {    // 叶子：菱形弧边
    g.moveTo(0, -16);
    g.quadraticCurveTo(14, 0, 0, 16);
    g.quadraticCurveTo(-14, 0, 0, -16);
  } else {                          // dot：柔边圆点
    g.arc(0, 0, 12, 0, Math.PI * 2);
  }
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeSystem({ count, size, color, colors, shape, textureUrl, behavior, blending }) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count * 4);   // 相位 / 速度系数 / 摆动幅度 / 尺寸系数
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() * 2 - 1) * BOUNDS.x;
    pos[i * 3 + 1] = BOUNDS.yMin + Math.random() * (BOUNDS.yMax - BOUNDS.yMin);
    pos[i * 3 + 2] = (Math.random() * 2 - 1) * BOUNDS.z;
    seed[i * 4] = Math.random() * Math.PI * 2;
    seed[i * 4 + 1] = 0.6 + Math.random() * 0.8;
    seed[i * 4 + 2] = 0.3 + Math.random() * 0.7;
    seed[i * 4 + 3] = 0.7 + Math.random() * 0.6;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));

  const mat = new THREE.PointsMaterial({
    size, transparent: true, opacity: 0, depthWrite: false,
    color: color || 0xffffff, sizeAttenuation: true,
    blending: blending || THREE.NormalBlending,
  });
  if (colors) {
    const col = new Float32Array(count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      c.set(colors[Math.floor(Math.random() * colors.length)]);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    mat.vertexColors = true;
  }

  const sys = { points: new THREE.Points(geo, mat), seed, behavior, count, baseOpacity: 1 };
  sys.points.frustumCulled = false;

  // 纹理：优先透明 PNG，失败/留空用 Canvas 柔边图
  const applyTex = (tex) => { mat.map = tex; mat.needsUpdate = true; };
  if (textureUrl) {
    new THREE.TextureLoader().load(
      textureUrl,
      (t) => { t.colorSpace = THREE.SRGBColorSpace; applyTex(t); },
      undefined,
      () => { console.info(`[particles] 粒子贴图加载失败，使用 Canvas 纹理: ${textureUrl}`); applyTex(softCanvas(shape)); },
    );
  } else {
    applyTex(softCanvas(shape));
  }
  return sys;
}

// ---- 各季节粒子行为（每帧更新 positions） --------------------------------------
const BEHAVIORS = {
  dust(p, s, dt, t) {
    p[0] += Math.sin(t * 0.3 + s[0]) * 0.05 * dt;
    p[1] += Math.cos(t * 0.22 + s[0]) * 0.04 * dt;
    p[2] += Math.sin(t * 0.26 + s[0] * 2) * 0.05 * dt;
  },
  petal(p, s, dt, t) {
    p[0] -= 0.55 * s[1] * dt;                 // 斜向慢飘
    p[1] -= 0.38 * s[1] * dt;
    p[2] += Math.sin(t * 1.2 + s[0]) * 0.35 * s[2] * dt;
    if (p[1] < BOUNDS.yMin || p[0] < -BOUNDS.x) {
      p[0] = BOUNDS.x * (0.4 + Math.random() * 0.6);
      p[1] = BOUNDS.yMax * (0.6 + Math.random() * 0.4);
      p[2] = (Math.random() * 2 - 1) * BOUNDS.z;
    }
  },
  breeze(p, s, dt, t) {
    p[1] += 0.3 * s[1] * dt;                  // 缓慢轻浮上升
    p[0] += Math.sin(t * 0.9 + s[0]) * 0.3 * s[2] * dt;
    p[2] += Math.cos(t * 0.8 + s[0]) * 0.28 * s[2] * dt;
    if (p[1] > BOUNDS.yMax) {
      p[1] = BOUNDS.yMin + Math.random() * 1.5;
      p[0] = (Math.random() * 2 - 1) * BOUNDS.x;
      p[2] = (Math.random() * 2 - 1) * BOUNDS.z;
    }
  },
  mist(p, s, dt, t) {
    p[1] += 0.5 * s[1] * dt;                  // 水雾轻盈上升（局部坐标）
    p[0] += Math.sin(t * 1.4 + s[0]) * 0.1 * s[2] * dt;
    p[2] += Math.cos(t * 1.1 + s[0]) * 0.1 * s[2] * dt;
    if (p[1] > 1.2) {                          // 到达顶部回落到泉口
      p[0] = (Math.random() * 2 - 1) * 0.25;
      p[1] = Math.random() * 0.15;
      p[2] = (Math.random() * 2 - 1) * 0.25;
    }
  },
  leaf(p, s, dt, t) {
    p[1] -= 0.5 * s[1] * dt;                  // 飘落 + 螺旋摆动模拟旋转
    p[0] += Math.sin(t * 1.6 + s[0]) * 0.55 * s[2] * dt;
    p[2] += Math.cos(t * 1.3 + s[0]) * 0.4 * s[2] * dt;
    if (p[1] < BOUNDS.yMin) {
      p[1] = BOUNDS.yMax * (0.7 + Math.random() * 0.3);
      p[0] = (Math.random() * 2 - 1) * BOUNDS.x;
      p[2] = (Math.random() * 2 - 1) * BOUNDS.z;
    }
  },
  snow(p, s, dt, t) {
    p[1] -= 0.45 * s[1] * dt;                 // 轻柔飘雪
    p[0] += Math.sin(t * 0.7 + s[0]) * 0.25 * s[2] * dt;
    p[2] += Math.cos(t * 0.55 + s[0]) * 0.18 * s[2] * dt;
    if (p[1] < BOUNDS.yMin) {
      p[1] = BOUNDS.yMax;
      p[0] = (Math.random() * 2 - 1) * BOUNDS.x;
      p[2] = (Math.random() * 2 - 1) * BOUNDS.z;
    }
  },
};

export class SeasonParticles {
  constructor(scene, textureCfg = {}) {
    this.systems = {
      dust: makeSystem({
        count: 110, size: 0.09, color: '#FFE9C8', shape: 'dot',
        textureUrl: textureCfg.dust || '', behavior: 'dust',
        blending: THREE.AdditiveBlending,
      }),
      petal: makeSystem({
        count: 240, size: 0.14, color: '#F2C4DC', shape: 'petal',
        textureUrl: textureCfg.petal || '', behavior: 'petal',
      }),
      breeze: makeSystem({
        count: 170, size: 0.09, colors: ['#9AD375', '#DFF2C8', '#FFF6E0'], shape: 'leaf',
        textureUrl: textureCfg.breeze || '', behavior: 'breeze',
        blending: THREE.AdditiveBlending,
      }),
      leaf: makeSystem({
        count: 200, size: 0.13, colors: ['#E9B04B', '#E9A763', '#D97F3E'], shape: 'leaf',
        textureUrl: textureCfg.leaf || '', behavior: 'leaf',
      }),
      snow: makeSystem({
        count: 330, size: 0.1, colors: ['#FFFFFF', '#EAF6FC', '#DFF1FA'], shape: 'dot',
        textureUrl: textureCfg.snow || '', behavior: 'snow',
      }),
      mist: makeSystem({
        count: 70, size: 0.12, color: '#FFFFFF', shape: 'dot',
        textureUrl: textureCfg.mist || '', behavior: 'mist',
        blending: THREE.AdditiveBlending,
      }),
    };
    this.systems.dust.baseOpacity = 0.5;
    this.systems.petal.baseOpacity = 0.9;
    this.systems.breeze.baseOpacity = 0.7;
    this.systems.leaf.baseOpacity = 0.9;
    this.systems.snow.baseOpacity = 0.85;
    this.systems.mist.baseOpacity = 0.4;
    Object.values(this.systems).forEach((s) => scene.add(s.points));
    // 水雾是局部发射器：初始位置收拢在泉口附近，整体位置由 setMistPosition 放置
    const mp = this.systems.mist.points.geometry.attributes.position.array;
    for (let i = 0; i < this.systems.mist.count; i++) {
      mp[i * 3] = (Math.random() * 2 - 1) * 0.25;
      mp[i * 3 + 1] = Math.random() * 1.2;
      mp[i * 3 + 2] = (Math.random() * 2 - 1) * 0.25;
    }
    this.active = null;
    this.mistOn = false;
  }

  // 放置喷泉水雾发射器（世界坐标）
  setMistPosition(x, y, z) {
    this.systems.mist.points.position.set(x, y, z);
  }

  // 水雾独立开关（春季随花瓣一起开启）
  setMistActive(on) {
    this.mistOn = on;
    const m = this.systems.mist.points.material;
    gsap.to(m, { opacity: on ? this.systems.mist.baseOpacity : 0, duration: 1.2, ease: 'sine.inOut' });
  }

  // 切换季节粒子：旧的淡出，新的淡入（GSAP 平滑过渡）
  // 水雾 mist 是局部发射器，由 setMistActive 独立控制，不参与此处切换
  setActive(name) {
    if (this.active === name) return;
    this.active = name;
    Object.entries(this.systems).forEach(([key, s]) => {
      if (key === 'mist') return;
      gsap.to(s.points.material, {
        opacity: key === name ? s.baseOpacity : 0,
        duration: 1.4,
        ease: 'sine.inOut',
      });
    });
  }

  update(dt, t) {
    Object.values(this.systems).forEach((s) => {
      if (s.points.material.opacity < 0.01) return;   // 休眠系统不耗性能
      const pos = s.points.geometry.attributes.position.array;
      const fn = BEHAVIORS[s.behavior];
      for (let i = 0; i < s.count; i++) {
        const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
        fn(p, s.seed.subarray(i * 4, i * 4 + 4), dt, t);
        pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1]; pos[i * 3 + 2] = p[2];
      }
      s.points.geometry.attributes.position.needsUpdate = true;
    });
  }
}
