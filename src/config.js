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
    // 更近更高的俯视机位：岛屿占满画面（用户确认的取景，勿随意改动）
    camPos: [16.0, 16.9, 17.4],
    camTarget: [0.3, -1.3, -0.3],
  },

  // ---- 渲染 ---------------------------------------------------------------
  renderer: {
    exposure: 1.05,
    maxPixelRatio: 1.5,   // 上限 1.5：高分屏像素量比 2.0 少约 44%，视角转换更流畅
  },

  // ---- 岛屿底座（四象限四季地表） -------------------------------------------
  // 半径外扩至 18，轨道（≈10）与 4 个站点（≈13.3）之间留出清晰净空
  island: {
    id: 'island',
    modelUrl: '',
    placeholderType: 'island',
    // 岛体总高（含向下延伸的土层收分）；与 loader.js 岛屿几何实际高度保持一致，
    // 否则 normalizeInto 等比缩放会连半径一起缩掉
    targetHeight: 2.0,
    scaleMultiplier: 1,
    position: [0, 0, 0],
    rotationDeg: [0, 0, 0],
    yOffset: 0,
    radius: 18,
    // 岛心浅湖湾（已避开冬 / 春象限接缝）
    pond: { offset: [1.4, 0.8], radius: 2.6 },
    // 四象限地表底色（柔和奶油粉彩调，与站点主题色呼应）
    quadrants: {
      spring: '#F4D6E4',   // 春 · 浅樱粉奶油花地（θ 0°~90°）
      summer: '#C6E2A6',   // 夏 · 浅嫩绿草地（θ 270°~360°）
      autumn: '#EDD3A4',   // 秋 · 浅杏金麦黄地（θ 180°~270°）
      winter: '#F5F9FC',   // 冬 · 奶油雪白晕冰蓝（θ 90°~180°）
    },
  },

  // ---- 中央池塘点击交互（点击水波纹 + 小海豚探头气泡） ------------------------
  pondInteraction: {
    enabled: true,
    modelUrl: './models/dolphin_pond.glb',
    targetHeight: 1.0,
    // GLB 原始为侧视跃出水面弧线（嘴轴 (-X,+Y) 上挑，非轴对齐）；运行时 align 层
    // 已按实测嘴轴/背脊轴做四元数校正，把嘴尖转到局部 +Z、背鳍到 +Y，
    // 本值仅作残余微调：校正后嘴轴即 +Z，故取 0，任意角度鼻子都正对相机
    facingOffsetDeg: 0,
    // 绕 align 层 X 轴抬头角：45~55° 近乎垂直跃出，尾尖深埋水面下，不再断成浮空碎块
    pitchUpDeg: 50,
    text: 'Next stop: your team?',
    staySeconds: 3.0,
    riseSeconds: 0.45,
    sinkSeconds: 0.45,
    peekRatio: 0.55,
    maxClickRadiusRatio: 0.5,
    margin: 0.28,
  },

  // ---- 地表细节（InstancedMesh 散布 + 雪地脚印） -----------------------------
  ground: {
    density: 1,            // 花草 / 落叶 / 雪堆密度倍率（0.5 稀疏 · 1 标准 · 1.5 茂密）
    // 雪地 3 个小脚印：04 冬雪屋门前开阔雪地，朝铁轨方向走去（全景与进站镜头均无遮挡）
    // 位置/朝向随雪屋同步绕岛心旋转（Δθ=+3.26°），保持「门前朝铁轨」构图
    footprint: { position: [-11.04, 10.89], rotationDeg: 41.74 },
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

  // ---- 简历弹窗（点击列车打开；PDF 文件放 public/ 下，改文件名只动这里） -------
  resume: {
    url: './resume.pdf',
    title: '简历 · Resume.pdf',
  },

  // ---- 4 个作品集站点（春夏秋冬各一，顺时针四象限分布） -----------------------
  stations: [
    {
      id: '01', season: 'spring', seasonLabel: '春',
      name: '教育科技', nameEn: 'EdTech Systems',
      themeColor: '#EDB3D0',
      trackT: 0.1353,
      // 切向偏移机位：从站点侧前方看，列车（内侧轨道）与喷泉左右错开同框，不再互相遮挡
      camPos: [15.79, 6.2, 2.39], camTarget: [9.24, 2.7, 8.12],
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
          id: 'station_spring', modelUrl: './models/fountain_spring.glb', placeholderType: 'fountain',
          // 真喷泉为纯石质无水模型：金属度/粗糙度修正 + 石材微暖提亮；水体由 fountainWater 程序化补全
          stoneFix: true,
          fountainWater: {
            enabled: true,
            color: '#6BD4EA',
            shallowColor: '#A5ECF7',
            foamColor: '#FFFFFF',
            opacity: 0.82,
            speed: 1.0,
            spoutY: 0.99,
            levels: [
              { y: 0.22, r: 0.76, rimR: 0.82 },
              { y: 0.50, r: 0.39, rimR: 0.43 },
              { y: 0.72, r: 0.34, rimR: 0.38 },
              { y: 0.94, r: 0.18, rimR: 0.26 },
            ],
            // 解析抛物线水滴：gravity/speed/spread 手感参数，countScale 控制总量倍率
            droplets: { enabled: true, gravity: 4.2, speed: 0.9, size: 0.12, countScale: 1, spread: 1.0 },
          },
          targetHeight: 2.1, scaleMultiplier: 1,
          position: [10.52, 0, 9.24], rotationDeg: [0, 48.69, 0], yOffset: 0,
        },
      ],
    },
    {
      id: '02', season: 'summer', seasonLabel: '夏',
      name: '游戏作品', nameEn: 'Games',
      themeColor: '#9AD375',
      trackT: 0.3855,
      camPos: [2.36, 6.8, -15.79], camTarget: [8.11, 3.3, -9.26],
      intro: '轻松向的独立小游戏与交互原型，在茂盛的树荫下慢慢打磨手感与关卡。',
      works: [
        { title: '海岛跳跳乐', image: '', desc: '平台跳跃原型 · 关卡与手感打磨' },
        { title: '街机厅物语', image: '', desc: '复古像素风经营小游戏' },
        { title: '椰林弹珠台', image: '', desc: '物理弹珠 · 积分与挑战模式' },
      ],
      models: [
        {
          id: 'station_summer', modelUrl: '', placeholderType: 'big_tree',
          // 仅替换大树主体（树干+树冠），草垫/木凳保留；失败降级回代码树
          treeBodyUrl: './models/tree_summer.glb',
          leafFix: false,        // 新树为实心低多边形块，不跑镂空/提亮逻辑
          trunkCenter: false,
          colorFix: true,        // 恢复深暖木棕树干 + 明亮树冠配色
          targetHeight: 2.8, scaleMultiplier: 1,
          position: [9.22, 0, -10.53], rotationDeg: [0, 138.79, 0], yOffset: 0,
        },
      ],
    },
    {
      id: '03', season: 'autumn', seasonLabel: '秋',
      name: '界面与体验', nameEn: 'UI / UX',
      themeColor: '#E9A763',
      trackT: 0.6162,
      // 农田占地最宽，机位再拉远一点
      camPos: [-16.56, 6.4, -4.72], camTarget: [-8.21, 2.7, -9.17],
      intro: '克制、清晰、有呼吸感的界面与体验设计，像秋收一样把细节一筐筐归置好。',
      works: [
        { title: '手账 App 重设计', image: '', desc: '信息架构梳理 · 设计系统搭建' },
        { title: '天气组件库', image: '', desc: '毛玻璃质感 · 60+ 组件变体' },
        { title: '阅读器夜间模式', image: '', desc: '护眼配色 · 可用性测试报告' },
      ],
      models: [
        {
          id: 'station_autumn', modelUrl: './models/autumn_field.glb', placeholderType: 'farmland',
          // 该 GLB palette 贴图带无意义 alpha + alphaMode BLEND，需强制材质修复（仅对本模型生效）
          materialRepair: true,
          targetHeight: 1.5, scaleMultiplier: 1.4,
          // r 取 13.2：农田是四站中占地最宽的模型，14.0 时外缘悬空出岛，内移收进扇形带
          position: [-8.81, 0, -9.83], rotationDeg: [0, 132.45, 0], yOffset: 0,
        },
      ],
    },
    {
      id: '04', season: 'winter', seasonLabel: '冬',
      name: '平面与海报', nameEn: 'Print & Posters',
      themeColor: '#94D1ED',
      trackT: 0.8660,
      camPos: [-4.73, 6.6, 16.16], camTarget: [-9.18, 3, 8.19],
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
          // 仅替换房屋主体，雪地底座/暖光路灯/海报告示板/脚印保留；失败降级回代码雪屋
          houseUrl: './models/house_winter.glb',
          // 程序化积雪参数：threshold 积雪法线阈值 · softness 过渡柔和度 ·
          // minHeightRatio 积雪最低高度比 · strength 积雪强度
          winterSnow: { enabled: true, threshold: 0.45, softness: 0.18, minHeightRatio: 0.35, strength: 0.92 },
          targetHeight: 2.5, scaleMultiplier: 1.5,
          position: [-10.45, 0, 9.32], rotationDeg: [0, 41.75, 0], yOffset: 0,
        },
      ],
    },
  ],

  // ---- 植被（按四季象限聚簇，避开核心主体与铁路视线） --------------------------
  trees: [
    // 春象限 · 樱花（均已换真模型；同一 GLB 仅加载 1 次后 clone 复用，失败降级占位树）
    { id: 'tree_sakura_1', modelUrl: './models/spring_tree.glb', placeholderType: 'tree_sakura', targetHeight: 2.3, scaleMultiplier: 1, position: [3.5, 0, 13.0], rotationDeg: [0, 20, 0], yOffset: 0, tint: '#F4BFCB' },
    { id: 'tree_sakura_2', modelUrl: './models/spring_tree.glb', placeholderType: 'tree_sakura', targetHeight: 1.9, scaleMultiplier: 1, position: [13.0, 0, 3.6], rotationDeg: [0, 130, 0], yOffset: 0, tint: '#F7CDD6' },
    { id: 'tree_sakura_3', modelUrl: './models/spring_tree.glb', placeholderType: 'tree_sakura', targetHeight: 1.7, scaleMultiplier: 1, position: [6.3, 0, 2.1], rotationDeg: [0, 260, 0], yOffset: 0, tint: '#F4BFCB' },
    // 夏象限 · 配角树（tree_summer_small.glb 仅加载 1 次后 clone 复用，失败降级占位棕榈）
    { id: 'tree_palm_1', modelUrl: './models/tree_summer_small.glb', placeholderType: 'tree_palm', targetHeight: 1.9, scaleMultiplier: 1, position: [14.5, 0, -5.6], rotationDeg: [0, 25, 0], yOffset: 0, matteFix: true },
    { id: 'tree_palm_2', modelUrl: './models/tree_summer_small.glb', placeholderType: 'tree_palm', targetHeight: 1.75, scaleMultiplier: 1, position: [4, 0, -15], rotationDeg: [0, 140, 0], yOffset: 0, matteFix: true },
    { id: 'tree_palm_3', modelUrl: './models/tree_summer_small.glb', placeholderType: 'tree_palm', targetHeight: 1.55, scaleMultiplier: 1, position: [4.81, 0, -4.81], rotationDeg: [0, 260, 0], yOffset: 0, matteFix: true },
    // 秋象限 · 秋叶（tint 支持黄 / 橘 / 红微调）
    { id: 'tree_autumn_1', modelUrl: '', placeholderType: 'tree_autumn', targetHeight: 2.4, scaleMultiplier: 1, position: [-4.0, 0, -15.0], rotationDeg: [0, 40, 0], yOffset: 0, tint: '#E8B04B' },
    { id: 'tree_autumn_2', modelUrl: '', placeholderType: 'tree_autumn', targetHeight: 2.0, scaleMultiplier: 1, position: [-15.0, 0, -4.1], rotationDeg: [0, 170, 0], yOffset: 0, tint: '#D97F3E' },
    { id: 'tree_autumn_3', modelUrl: '', placeholderType: 'tree_autumn', targetHeight: 1.8, scaleMultiplier: 1, position: [-4.95, 0, -4.95], rotationDeg: [0, 300, 0], yOffset: 0, tint: '#C95F4A' },
    // 冬象限 · 积雪松树（tree_winter.glb 仅加载 1 次后 clone 复用，失败降级占位松树；scaleMultiplier 1.5 整体放大）
    { id: 'tree_pine_1', modelUrl: './models/tree_winter.glb', placeholderType: 'tree_pine_snow', targetHeight: 2.4, scaleMultiplier: 1.5, position: [-8.309, 0, 12.641], rotationDeg: [0, 10, 0], yOffset: 0 },
    { id: 'tree_pine_2', modelUrl: './models/tree_winter.glb', placeholderType: 'tree_pine_snow', targetHeight: 2.1, scaleMultiplier: 1.5, position: [-15.0, 0, 4.1], rotationDeg: [0, 95, 0], yOffset: 0 },
    { id: 'tree_pine_3', modelUrl: './models/tree_winter.glb', placeholderType: 'tree_pine_snow', targetHeight: 1.9, scaleMultiplier: 1.5, position: [-5.09, 0, 5.09], rotationDeg: [0, 180, 0], yOffset: 0 },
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
