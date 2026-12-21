// ============================================================================
// WORKS IN SEASON · 唯一集中配置文件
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

  // ---- 岛屿底座（四象限四季地表） -------------------------------------------
  island: {
    id: 'island',
    modelUrl: '',
    placeholderType: 'island',
    targetHeight: 1.15,
    scaleMultiplier: 1,
    position: [0, 0, 0],
    rotationDeg: [0, 0, 0],
    yOffset: 0,
    radius: 15,
    pond: { offset: [3.4, 6.2], radius: 3.1 },
    // 四象限地表色（柔和低饱和，与站点主题色呼应）
    quadrants: {
      spring: '#D9E4B8',   // 春浅草（θ 0°~90°）
      summer: '#B2D993',   // 夏鲜绿（θ -90°~0°）
      autumn: '#E8D3A0',   // 秋暖麦（θ -180°~-90°）
      winter: '#EFF4F7',   // 冬淡雪（θ 90°~180°）
    },
  },

  // ---- 闭合环形铁轨 --------------------------------------------------------
  rail: {
    baseY: 1.18,
    gauge: 0.30,
    sleeperSpacing: 0.55,
    controlPoints: [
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

  // ---- 小火车 --------------------------------------------------------------
  train: {
    cruiseSpeed: 0.012,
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

  // ---- 4 个作品集站点（春夏秋冬各一，顺时针四象限分布） -----------------------
  stations: [
    {
      id: '01', season: 'spring', seasonLabel: '春',
      name: '教育科技', nameEn: 'EdTech Systems',
      themeColor: '#EDB3D0',
      trackT: 0.125,
      labelHeight: 2.9,
      camPos: [13.9, 4.9, 13.7], camTarget: [8.2, 1.9, 8.2],
      intro: '为课堂与自学场景打造的教育科技产品，从 Web 系统到 Python 桌面工具，稳定、清晰、好维护。',
      tabs: [
        {
          label: 'Web 系统',
          works: [
            { title: '课程表管理后台', image: '', desc: '排课冲突检测 · 权限分级' },
            { title: '在线测验平台', image: '', desc: '自动批改 · 错题本与统计' },
            { title: '校园公告系统', image: '', desc: '富文本发布 · 已读回执' },
          ],
        },
        {
          label: 'Python / Streamlit',
          works: [
            { title: '数据看板 Streamlit', image: '', desc: '上传 CSV 即刻出图 · 缓存优化' },
            { title: '桌面整理小助手', image: '', desc: 'Tkinter GUI · 文件自动归类' },
            { title: '天文摄影计算器', image: '', desc: '曝光堆栈参数一键换算' },
          ],
        },
      ],
      works: [],
      models: [
        {
          id: 'station_spring', modelUrl: '', placeholderType: 'fountain',
          targetHeight: 1.7, scaleMultiplier: 1,
          position: [8.2, 0, 8.2], rotationDeg: [0, 45, 0], yOffset: 0,
        },
      ],
    },
    {
      id: '02', season: 'summer', seasonLabel: '夏',
      name: '游戏作品', nameEn: 'Games',
      themeColor: '#9AD375',
      trackT: 0.375,
      labelHeight: 4.2,
      camPos: [12.4, 4.4, -12.4], camTarget: [8.2, 2.4, -8.2],
      intro: '轻松向的独立小游戏与交互原型，在茂盛的树荫下慢慢打磨手感与关卡。',
      works: [
        { title: '海岛跳跳乐', image: '', desc: '平台跳跃原型 · 关卡与手感打磨' },
        { title: '街机厅物语', image: '', desc: '复古像素风经营小游戏' },
        { title: '椰林弹珠台', image: '', desc: '物理弹珠 · 积分与挑战模式' },
      ],
      models: [
        {
          id: 'station_summer', modelUrl: '', placeholderType: 'big_tree',
          targetHeight: 3.4, scaleMultiplier: 1,
          position: [8.2, 0, -8.2], rotationDeg: [0, 135, 0], yOffset: 0,
        },
      ],
    },
    {
      id: '03', season: 'autumn', seasonLabel: '秋',
      name: '界面与体验', nameEn: 'UI / UX',
      themeColor: '#E9A763',
      trackT: 0.625,
      labelHeight: 2.6,
      camPos: [-12.4, 4.2, -12.4], camTarget: [-8.2, 1.9, -8.2],
      intro: '克制、清晰、有呼吸感的界面与体验设计，像秋收一样把细节一筐筐归置好。',
      works: [
        { title: '手账 App 重设计', image: '', desc: '信息架构梳理 · 设计系统搭建' },
        { title: '天气组件库', image: '', desc: '毛玻璃质感 · 60+ 组件变体' },
        { title: '阅读器夜间模式', image: '', desc: '护眼配色 · 可用性测试报告' },
      ],
      models: [
        {
          id: 'station_autumn', modelUrl: '', placeholderType: 'farmland',
          targetHeight: 1.5, scaleMultiplier: 1,
          position: [-8.2, 0, -8.2], rotationDeg: [0, 225, 0], yOffset: 0,
        },
      ],
    },
    {
      id: '04', season: 'winter', seasonLabel: '冬',
      name: '平面与海报', nameEn: 'Print & Posters',
      themeColor: '#94D1ED',
      trackT: 0.875,
      labelHeight: 3.2,
      camPos: [-12.4, 4.4, 12.4], camTarget: [-8.2, 2.2, 8.2],
      portrait: true,
      intro: '以温暖纸感与留白为基调的海报与平面视觉，雪夜小屋里点着灯慢慢画。',
      works: [
        { title: '樱花祭主视觉', image: '', desc: '春季市集海报 · 柔粉单色印刷感' },
        { title: '铁道纪行系列', image: '', desc: '三连连幅 · 留白与描边的节奏' },
        { title: '字体实验海报', image: '', desc: '手写标题字 × 网格排版' },
      ],
      models: [
        {
          id: 'station_winter', modelUrl: '', placeholderType: 'snow_house',
          targetHeight: 2.5, scaleMultiplier: 1,
          position: [-8.2, 0, 8.2], rotationDeg: [0, 315, 0], yOffset: 0,
        },
      ],
    },
  ],

  // ---- 植被（按四季象限聚簇，避开核心主体与铁路视线） --------------------------
  trees: [
    // 春象限 · 樱花
    { id: 'tree_sakura_1', modelUrl: '', placeholderType: 'tree_sakura', targetHeight: 2.3, scaleMultiplier: 1, position: [3.31, 0, 12.36], rotationDeg: [0, 20, 0], yOffset: 0, tint: '#F4BFCB' },
    { id: 'tree_sakura_2', modelUrl: '', placeholderType: 'tree_sakura', targetHeight: 1.9, scaleMultiplier: 1, position: [12.46, 0, 3.34], rotationDeg: [0, 130, 0], yOffset: 0, tint: '#F7CDD6' },
    { id: 'tree_sakura_3', modelUrl: '', placeholderType: 'tree_sakura', targetHeight: 1.7, scaleMultiplier: 1, position: [6.3, 0, 2.1], rotationDeg: [0, 260, 0], yOffset: 0, tint: '#F4BFCB' },
    // 夏象限 · 棕榈
    { id: 'tree_palm_1', modelUrl: '', placeholderType: 'tree_palm', targetHeight: 2.5, scaleMultiplier: 1, position: [12.46, 0, -3.34], rotationDeg: [0, 0, 0], yOffset: 0 },
    { id: 'tree_palm_2', modelUrl: '', placeholderType: 'tree_palm', targetHeight: 2.3, scaleMultiplier: 1, position: [3.31, 0, -12.36], rotationDeg: [0, 80, 0], yOffset: 0 },
    { id: 'tree_palm_3', modelUrl: '', placeholderType: 'tree_palm', targetHeight: 2.0, scaleMultiplier: 1, position: [4.81, 0, -4.81], rotationDeg: [0, 200, 0], yOffset: 0 },
    // 秋象限 · 秋叶（tint 支持黄 / 橘 / 红微调）
    { id: 'tree_autumn_1', modelUrl: '', placeholderType: 'tree_autumn', targetHeight: 2.4, scaleMultiplier: 1, position: [-3.31, 0, -12.36], rotationDeg: [0, 40, 0], yOffset: 0, tint: '#E8B04B' },
    { id: 'tree_autumn_2', modelUrl: '', placeholderType: 'tree_autumn', targetHeight: 2.0, scaleMultiplier: 1, position: [-12.46, 0, -3.34], rotationDeg: [0, 170, 0], yOffset: 0, tint: '#D97F3E' },
    { id: 'tree_autumn_3', modelUrl: '', placeholderType: 'tree_autumn', targetHeight: 1.8, scaleMultiplier: 1, position: [-4.95, 0, -4.95], rotationDeg: [0, 300, 0], yOffset: 0, tint: '#C95F4A' },
    // 冬象限 · 积雪松树
    { id: 'tree_pine_1', modelUrl: '', placeholderType: 'tree_pine_snow', targetHeight: 2.4, scaleMultiplier: 1, position: [-3.31, 0, 12.36], rotationDeg: [0, 10, 0], yOffset: 0 },
    { id: 'tree_pine_2', modelUrl: '', placeholderType: 'tree_pine_snow', targetHeight: 2.1, scaleMultiplier: 1, position: [-12.46, 0, 3.34], rotationDeg: [0, 95, 0], yOffset: 0 },
    { id: 'tree_pine_3', modelUrl: '', placeholderType: 'tree_pine_snow', targetHeight: 1.9, scaleMultiplier: 1, position: [-5.09, 0, 5.09], rotationDeg: [0, 180, 0], yOffset: 0 },
  ],

  // ---- 四季环境参数（背景/雾色由奶油白与站点 themeColor 动态混色） -------------
  seasons: {
    overview: {
      fogNear: 34, fogFar: 95,
      hemiSky: '#FFF6E6', hemiGround: '#D9C6AC', hemiIntensity: 1.0,
      sunColor: '#FFF1DA', sunIntensity: 2.1,
      glow: 1.0, particle: 'dust',
    },
    spring: {
      fogNear: 34, fogFar: 95,
      hemiSky: '#FFF0EE', hemiGround: '#E4C9BE', hemiIntensity: 1.05,
      sunColor: '#FFE9DC', sunIntensity: 2.05,
      glow: 1.05, particle: 'petal',
    },
    summer: {
      fogNear: 36, fogFar: 100,
      hemiSky: '#F4FBEF', hemiGround: '#C9D6BE', hemiIntensity: 1.1,
      sunColor: '#FFF6E2', sunIntensity: 2.5,
      glow: 0.9, particle: 'breeze',
    },
    autumn: {
      fogNear: 34, fogFar: 95,
      hemiSky: '#FFF2DF', hemiGround: '#D8BE9E', hemiIntensity: 1.0,
      sunColor: '#FFDFA8', sunIntensity: 2.3,
      glow: 1.1, particle: 'leaf',
    },
    winter: {
      fogNear: 26, fogFar: 78,
      hemiSky: '#F0F5FA', hemiGround: '#C3CBD4', hemiIntensity: 0.9,
      sunColor: '#EAF0F8', sunIntensity: 1.6,
      glow: 2.1, particle: 'snow',
    },
  },

  // ---- 粒子贴图（留空则用 Canvas 自动生成柔边图） ----------------------------
  particles: {
    textures: { dust: '', petal: '', breeze: '', leaf: '', snow: '', mist: '' },
  },
};
