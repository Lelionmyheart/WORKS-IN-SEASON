// ============================================================================
// THE SEASONS EXPRESS · 唯一集中配置文件
// 后续替换真模型 / 真图时，只改这个文件即可：
//   · 模型：把 .glb 放进 public/models/，把对应条目的 modelUrl 改成 './models/xxx.glb'
//   · 图片：把图片放进 public/images/，把对应条目的 image 改成 './images/xxx.png'
//   · 摆位：浏览器打开 ?debug=true（或按 D），鼠标拖拽后点「导出 JSON」粘回这里
// ============================================================================

export const CONFIG = {

  // ---- 全景初始机位 --------------------------------------------------------
  overview: {
    camPos: [19, 14.5, 21],
    camTarget: [0, 0.8, 0],
  },

  // ---- 渲染 ---------------------------------------------------------------
  renderer: {
    exposure: 1.05,
    maxPixelRatio: 2,
  },

  // ---- 岛屿底座 -----------------------------------------------------------
  island: {
    id: 'island',
    modelUrl: '',
    placeholderType: 'island',
    targetHeight: 1.15,          // 岛体厚度（不含水面）
    scaleMultiplier: 1,
    position: [0, 0, 0],
    rotationDeg: [0, 0, 0],
    yOffset: 0,
    radius: 15,
    pond: { offset: [3.4, 6.2], radius: 3.1 },   // 浅蓝水面（相对岛中心）
  },

  // ---- 闭合环形铁轨 --------------------------------------------------------
  rail: {
    baseY: 1.18,                 // 轨面所在高度（岛顶草面之上）
    gauge: 0.30,                 // 双轨间距
    sleeperSpacing: 0.55,        // 枕木间隔（弧长）
    controlPoints: [             // 闭合 CatmullRom 控制点（y 忽略，用 baseY）
      [0.0, 0, 10.0],
      [7.3, 0, 7.1],
      [10.2, 0, 0.2],
      [7.0, 0, -7.2],
      [-0.2, 0, -10.1],
      [-7.2, 0, -7.0],
      [-10.1, 0, -0.2],
      [-7.0, 0, 7.3],
    ],
  },

  // ---- 小火车（trainT=0 在正南 90° 方位，沿控制点顺序行进） -----------------
  train: {
    cruiseSpeed: 0.012,          // 巡航速度（归一化弧长 / 秒）
    vehicles: [
      {
        id: 'train_loco', modelUrl: '', placeholderType: 'loco',
        targetHeight: 0.82, scaleMultiplier: 1,
        position: [0, 0, 0], rotationDeg: [0, 0, 0], yOffset: 0,
        forwardAxis: '+Z', arcDist: 0,
      },
      {
        id: 'train_car_1', modelUrl: '', placeholderType: 'car',
        targetHeight: 0.66, scaleMultiplier: 1,
        position: [0, 0, 0], rotationDeg: [0, 0, 0], yOffset: 0,
        forwardAxis: '+Z', arcDist: 0.021,
      },
      {
        id: 'train_car_2', modelUrl: '', placeholderType: 'car',
        targetHeight: 0.66, scaleMultiplier: 1,
        position: [0, 0, 0], rotationDeg: [0, 0, 0], yOffset: 0,
        forwardAxis: '+Z', arcDist: 0.042,
      },
    ],
  },

  // ---- 5 个作品集站点（顺时针：01 春 → 02 夏 → 03 秋 → 04 冬 → 05 冬） --------
  stations: [
    {
      id: '01', season: 'spring', seasonLabel: '春',
      name: '海报设计', nameEn: 'Posters & Graphic',
      trackT: 0.8,
      labelHeight: 3.4,
      camPos: [-16.2, 3.4, 6.6], camTarget: [-10.9, 1.4, 3.6],
      intro: '以温暖纸感与留白为基调的海报与平面视觉练习，记录四季里的灵感切片。',
      works: [
        { title: '樱花祭主视觉', image: '', desc: '春季市集海报 · 柔粉单色印刷感' },
        { title: '铁道纪行系列', image: '', desc: '三连连幅 · 留白与描边的节奏' },
        { title: '字体实验海报', image: '', desc: '手写标题字 × 网格排版' },
      ],
      models: [
        {
          id: 'station_poster', modelUrl: '', placeholderType: 'station_poster',
          targetHeight: 2.6, scaleMultiplier: 1,
          position: [-11.04, 0, 3.58], rotationDeg: [0, 288, 0], yOffset: 0,
        },
      ],
    },
    {
      id: '02', season: 'summer', seasonLabel: '夏',
      name: '游戏作品', nameEn: 'Game Design',
      trackT: 0.0,
      labelHeight: 3.4,
      camPos: [2.6, 3.4, 17.2], camTarget: [0, 1.3, 11.4],
      intro: '轻松向的独立小游戏与交互原型，像素与海风味的夏日游乐场。',
      works: [
        { title: '海岛跳跳乐', image: '', desc: '平台跳跃原型 · 关卡与手感打磨' },
        { title: '街机厅物语', image: '', desc: '复古像素风经营小游戏' },
        { title: '椰林弹珠台', image: '', desc: '物理弹珠 · 积分与挑战模式' },
      ],
      models: [
        {
          id: 'station_game', modelUrl: '', placeholderType: 'station_game',
          targetHeight: 2.7, scaleMultiplier: 1,
          position: [0, 0, 11.6], rotationDeg: [0, 0, 0], yOffset: 0,
        },
      ],
    },
    {
      id: '03', season: 'autumn', seasonLabel: '秋',
      name: 'UI/UX 设计', nameEn: 'UI/UX Design',
      trackT: 0.2,
      labelHeight: 3.4,
      camPos: [16.2, 3.4, 6.8], camTarget: [10.9, 1.4, 3.6],
      intro: '克制、清晰、有呼吸感的界面设计，从设计系统到高保真原型。',
      works: [
        { title: '手账 App 重设计', image: '', desc: '信息架构梳理 · 设计系统搭建' },
        { title: '天气组件库', image: '', desc: '毛玻璃质感 · 60+ 组件变体' },
        { title: '阅读器夜间模式', image: '', desc: '护眼配色 · 可用性测试报告' },
      ],
      models: [
        {
          id: 'station_uiux', modelUrl: '', placeholderType: 'station_uiux',
          targetHeight: 2.6, scaleMultiplier: 1,
          position: [11.04, 0, 3.58], rotationDeg: [0, 72, 0], yOffset: 0,
        },
      ],
    },
    {
      id: '04', season: 'winter', seasonLabel: '冬',
      name: '教育向 Web 系统', nameEn: 'Educational Web',
      trackT: 0.4,
      labelHeight: 3.6,
      camPos: [10.8, 3.6, -14.2], camTarget: [6.8, 1.6, -9.3],
      intro: '为课堂与自学场景搭建的 Web 系统，稳定、清晰、好维护。',
      works: [
        { title: '课程表管理后台', image: '', desc: '排课冲突检测 · 权限分级' },
        { title: '在线测验平台', image: '', desc: '自动批改 · 错题本与统计' },
        { title: '校园公告系统', image: '', desc: '富文本发布 · 已读回执' },
      ],
      models: [
        {
          id: 'station_edu', modelUrl: '', placeholderType: 'station_edu',
          targetHeight: 3.1, scaleMultiplier: 1,
          position: [6.82, 0, -9.39], rotationDeg: [0, 144, 0], yOffset: 0,
        },
      ],
    },
    {
      id: '05', season: 'winterDusk', seasonLabel: '冬',
      name: 'Python GUI · Streamlit', nameEn: 'Python GUI & Streamlit',
      trackT: 0.6,
      labelHeight: 3.6,
      camPos: [-11.9, 4.3, -16.4], camTarget: [-6.8, 1.3, -9.3],
      intro: '雪夜小木屋里敲出来的桌面工具与数据应用，小快灵，解决真问题。',
      works: [
        { title: '数据看板 Streamlit', image: '', desc: '上传 CSV 即刻出图 · 缓存优化' },
        { title: '桌面整理小助手', image: '', desc: 'Tkinter GUI · 文件自动归类' },
        { title: '天文摄影计算器', image: '', desc: '曝光堆栈参数一键换算' },
      ],
      models: [
        {
          id: 'station_python', modelUrl: '', placeholderType: 'station_python',
          targetHeight: 2.9, scaleMultiplier: 1,
          position: [-6.82, 0, -9.39], rotationDeg: [0, 216, 0], yOffset: 0,
        },
      ],
    },
  ],

  // ---- 植被（placeholderType: tree_sakura / tree_palm / tree_autumn / tree_pine_snow）
  trees: [
    // 春 · 樱花聚簇（01 站附近）
    { id: 'tree_sakura_1', modelUrl: '', placeholderType: 'tree_sakura', targetHeight: 2.3, scaleMultiplier: 1, position: [-12.68, 0, 1.78], rotationDeg: [0, 20, 0], yOffset: 0, tint: '#F4BFCB' },
    { id: 'tree_sakura_2', modelUrl: '', placeholderType: 'tree_sakura', targetHeight: 1.9, scaleMultiplier: 1, position: [-10.83, 0, 6.25], rotationDeg: [0, 130, 0], yOffset: 0, tint: '#F7CDD6' },
    { id: 'tree_sakura_3', modelUrl: '', placeholderType: 'tree_sakura', targetHeight: 2.1, scaleMultiplier: 1, position: [-7.05, 0, 2.57], rotationDeg: [0, 260, 0], yOffset: 0, tint: '#F4BFCB' },
    // 夏 · 棕榈聚簇（02 站 / 水边）
    { id: 'tree_palm_1', modelUrl: '', placeholderType: 'tree_palm', targetHeight: 2.7, scaleMultiplier: 1, position: [3.26, 0, 12.17], rotationDeg: [0, 0, 0], yOffset: 0 },
    { id: 'tree_palm_2', modelUrl: '', placeholderType: 'tree_palm', targetHeight: 2.4, scaleMultiplier: 1, position: [-3.26, 0, 12.17], rotationDeg: [0, 80, 0], yOffset: 0 },
    { id: 'tree_palm_3', modelUrl: '', placeholderType: 'tree_palm', targetHeight: 2.2, scaleMultiplier: 1, position: [5.6, 0, 8.4], rotationDeg: [0, 200, 0], yOffset: 0 },
    // 秋 · 秋叶聚簇（03 站附近，tint 支持黄 / 橘 / 红微调）
    { id: 'tree_autumn_1', modelUrl: '', placeholderType: 'tree_autumn', targetHeight: 2.4, scaleMultiplier: 1, position: [11.08, 0, 6.4], rotationDeg: [0, 40, 0], yOffset: 0, tint: '#E8B04B' },
    { id: 'tree_autumn_2', modelUrl: '', placeholderType: 'tree_autumn', targetHeight: 2.0, scaleMultiplier: 1, position: [12.45, 0, 1.09], rotationDeg: [0, 170, 0], yOffset: 0, tint: '#D97F3E' },
    { id: 'tree_autumn_3', modelUrl: '', placeholderType: 'tree_autumn', targetHeight: 2.2, scaleMultiplier: 1, position: [7.14, 0, 2.6], rotationDeg: [0, 300, 0], yOffset: 0, tint: '#C95F4A' },
    // 冬 · 积雪松树（04 / 05 站之间与外围）
    { id: 'tree_pine_1', modelUrl: '', placeholderType: 'tree_pine_snow', targetHeight: 2.6, scaleMultiplier: 1, position: [9.65, 0, -8.1], rotationDeg: [0, 10, 0], yOffset: 0 },
    { id: 'tree_pine_2', modelUrl: '', placeholderType: 'tree_pine_snow', targetHeight: 2.2, scaleMultiplier: 1, position: [4.24, 0, -11.65], rotationDeg: [0, 95, 0], yOffset: 0 },
    { id: 'tree_pine_3', modelUrl: '', placeholderType: 'tree_pine_snow', targetHeight: 2.5, scaleMultiplier: 1, position: [-4.31, 0, -11.84], rotationDeg: [0, 180, 0], yOffset: 0 },
    { id: 'tree_pine_4', modelUrl: '', placeholderType: 'tree_pine_snow', targetHeight: 2.1, scaleMultiplier: 1, position: [-9.58, 0, -8.03], rotationDeg: [0, 265, 0], yOffset: 0 },
    { id: 'tree_pine_5', modelUrl: '', placeholderType: 'tree_pine_snow', targetHeight: 2.8, scaleMultiplier: 1, position: [0, 0, -8.0], rotationDeg: [0, 330, 0], yOffset: 0 },
    { id: 'tree_pine_6', modelUrl: '', placeholderType: 'tree_pine_snow', targetHeight: 2.0, scaleMultiplier: 1, position: [-7.52, 0, -2.74], rotationDeg: [0, 55, 0], yOffset: 0 },
  ],

  // ---- 四季环境参数（GSAP 平滑过渡的目标值） -------------------------------
  seasons: {
    overview: {
      bg: '#F7F3EB', fog: '#F7F3EB', fogNear: 34, fogFar: 95,
      hemiSky: '#FFF6E6', hemiGround: '#D9C6AC', hemiIntensity: 1.0,
      sunColor: '#FFF1DA', sunIntensity: 2.1,
      glow: 1.0, particle: 'dust',
    },
    spring: {
      bg: '#F9EFEA', fog: '#F9EFEA', fogNear: 34, fogFar: 95,
      hemiSky: '#FFF0EE', hemiGround: '#E4C9BE', hemiIntensity: 1.05,
      sunColor: '#FFE9DC', sunIntensity: 2.05,
      glow: 1.05, particle: 'petal',
    },
    summer: {
      bg: '#EAF3F2', fog: '#EAF3F2', fogNear: 36, fogFar: 100,
      hemiSky: '#F2FBFF', hemiGround: '#C9D6CE', hemiIntensity: 1.1,
      sunColor: '#FFF6E2', sunIntensity: 2.6,
      glow: 0.9, particle: 'sparkle',
    },
    autumn: {
      bg: '#F6EBDD', fog: '#F6EBDD', fogNear: 34, fogFar: 95,
      hemiSky: '#FFF2DF', hemiGround: '#D8BE9E', hemiIntensity: 1.0,
      sunColor: '#FFDFA8', sunIntensity: 2.3,
      glow: 1.1, particle: 'leaf',
    },
    winter: {
      bg: '#EDF1F4', fog: '#E8EEF2', fogNear: 26, fogFar: 80,
      hemiSky: '#F0F5FA', hemiGround: '#C3CBD4', hemiIntensity: 0.9,
      sunColor: '#EAF0F8', sunIntensity: 1.6,
      glow: 1.9, particle: 'snow',
    },
    winterDusk: {
      bg: '#E9ECF1', fog: '#E2E7EE', fogNear: 24, fogFar: 74,
      hemiSky: '#E8EDF5', hemiGround: '#B9C0CD', hemiIntensity: 0.85,
      sunColor: '#DDE5F0', sunIntensity: 1.3,
      glow: 2.3, particle: 'snow',
    },
  },

  // ---- 粒子贴图（留空则用 Canvas 自动生成柔边图） ----------------------------
  particles: {
    textures: { dust: '', petal: '', leaf: '', snow: '', sparkle: '' },
  },
};
