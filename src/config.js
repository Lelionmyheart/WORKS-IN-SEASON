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
    // 参考示意图从岛屿 +X 侧俯看，保留后退后的距离与俯视高度
    camPos: [28.38, 19.95, -0.30],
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
    // 安全收缩目标：运行时按 4 站点真实 Box3 外缘 maxStationOuterR 实测收紧到
    // maxStationOuterR + outerMargin（只改岛面几何外缘半径与撒点范围，岛体高度与
    // 缩放不变 → 池塘 waterY / 海豚 / 站点 / 镜头坐标零变化）
    outerMargin: 1.1,
    shrinkEnabled: false,      // 手动锚定期：锁定底盘半径（站点坐标已人工微调，跳过自动收缩）
    // 加厚浮岛底座：世界空间侧壁（不进入 island inner，岛顶面 y=0 严格不动）
    // depth 向下延展 · bottomShrink 底部收窄比例
    baseWall: { depth: 1.15, bottomShrink: 0.95 },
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
    // 车头烟囱小烟团对象池：发射口 = loco_chimney 子网格顶面中心 + offset（世界坐标锁定）
    smoke: {
      enabled: true, count: 16, offset: [0, 0.04, 0],
      interval: 0.3,          // 每 0.25~0.35s 一颗（±15% 随机）
      lifeMin: 1.6, lifeMax: 2.2,
      sizeMin: 0.28, sizeMax: 1.35,
      rise: 0.38, drift: 0.1, opacity: 0.5,
    },
    vehicles: [
      {
        id: 'train_loco', modelUrl: '', placeholderType: 'loco',
        targetHeight: 0.82, scaleMultiplier: 1.2,
        position: [0, 0, 0], rotationDeg: [0, 0, 0], yOffset: 0,
        forwardAxis: '+Z', arcDist: 0,
      },
      {
        id: 'train_car_1', modelUrl: '', placeholderType: 'car',
        targetHeight: 0.66, scaleMultiplier: 1.2,
        position: [0, 0, 0], rotationDeg: [0, 0, 0], yOffset: 0,
        forwardAxis: '+Z', arcDist: 0.021,
      },
      {
        id: 'train_car_2', modelUrl: '', placeholderType: 'car',
        targetHeight: 0.66, scaleMultiplier: 1.2,
        position: [0, 0, 0], rotationDeg: [0, 0, 0], yOffset: 0,
        forwardAxis: '+Z', arcDist: 0.046,
      },
    ],
  },

  // ---- 复用现有树木 GLB 的组团克隆（零新模型；不出底盘 / 避轨道 / 避池塘 / 避站点） ---
  treeClones: {
    enabled: true,
    perSeason: 3,            // 每季 3 组（1+2+1 棵），全岛共 16 棵
    scaleMin: 0.55,
    scaleMax: 1.05,
    seed: 20261230,          // 布局固定种子：每次加载克隆/石板位置稳定可复现（换布局改种子）
  },

  // ---- 简历弹窗（点击列车打开；PDF 文件放 public/ 下，改文件名只动这里） -------
  resume: {
    url: './resume.pdf',
    title: '简历 · Resume.pdf',
  },

  // ---- 4 个作品集站点（春夏秋冬各一，顺时针四象限分布） -----------------------
  stations: [
    {
      id: '01', season: 'spring', seasonLabel: 'Spring', seasonLabelEn: 'Spring',
      name: 'Edu & Tools', nameEn: 'Edu & Tools',
      // 顶部导航 / 3D 悬浮标签 / 侧栏胶囊共用「Spring · Edu & Tools」（对齐 04 英文风格）
      navName: 'Spring · Edu & Tools', labelName: 'Spring · Edu & Tools', capsule: 'Spring · Edu & Tools',
      flatGrid: true,             // 01 春站：去 Tab，4 作品 2×2 一屏平铺（排版参考冬站顶部）
      themeColor: '#EDB3D0',
      trackT: 0.1353,
      // 切向偏移机位：从站点侧前方看，列车（内侧轨道）与喷泉左右错开同框，不再互相遮挡
      camPos: [15.79, 6.2, 2.39], camTarget: [9.24, 2.7, 8.12],
      intro: 'Classroom apps and practical utilities built with web technologies and Python.',
      works: [
        {
          title: 'Detective Classroom',
          category: 'Web Apps',
          shortDesc: 'An AI detective classroom game designed for whole-class, team-based science investigations.',
          desc: 'An AI detective classroom game designed for whole-class, team-based science investigations. Teachers host a case while student groups explore scenes, collect evidence, question suspects, and vote on a final conclusion.',
          link: 'https://ai-detective-classroom.onrender.com/',
          linkLabel: 'Live Demo',
          coverBg: 'linear-gradient(#4B3F2D, #120E0B)',   // 截图上缘深棕 → 下缘黑棕
          images: ['./images/detectiveClassroom.png'],
        },
        {
          title: 'LIFT Lab',
          category: 'Web Apps',
          shortDesc: 'An interactive STEM learning platform for elevator dispatch and computational thinking.',
          desc: 'An interactive STEM learning platform for elevator dispatch and computational thinking. Built with HTML, CSS and JavaScript for a two-lesson S3 module, its four modules progress from modelling and controlled experiments to coding, debugging and evidence-based decision-making.',
          link: 'https://lelionmyheart.github.io/Elevator-Dispatch-Lab/',
          linkLabel: 'Live Demo',
          coverBg: '#8D9CA9',                            // 截图四周实测蓝灰主色
          images: ['./images/LIFT LAB.png'],
        },
        {
          title: 'Rainwater Smart Planner',
          category: 'Python Apps',
          shortDesc: "A Streamlit app that turns Open-Meteo's 7-day rainfall forecast into a smart rainwater harvesting and water-use schedule.",
          desc: "A Streamlit app that turns Open-Meteo's 7-day rainfall forecast into a smart rainwater harvesting and water-use schedule. It simulates daily rooftop tank balance and optimizes household tasks to avoid shortfalls for high-priority needs.",
          link: 'https://rainwater-smart-planner.streamlit.app/',
          linkLabel: 'Live Demo',
          coverBg: 'linear-gradient(90deg, #132D3B, #153141)',   // 截图左右缘深蓝青
          images: ['./images/Rainsmartplanner.png'],
        },
        {
          title: 'WiFi Coverage',
          category: 'Python Apps',
          shortDesc: 'An interactive Python and Tkinter learning package that challenges Secondary 3 students to optimize campus Wi-Fi coverage by choosing three router sites.',
          desc: 'An interactive Python and Tkinter learning package that challenges Secondary 3 students to optimize campus Wi-Fi coverage by choosing three router sites. Through a three-lesson sequence, students model coverage mathematically, code and debug the solution, and justify their design with evidence.',
          link: 'https://github.com/Lelionmyheart/WiFi_Coverage',
          linkLabel: 'View on GitHub',
          coverBg: 'linear-gradient(#E2E0DC, #CECECE)',   // 截图上缘浅灰白 → 下缘灰（消底部灰条）
          images: ['./images/wificoverage.png'],
        },
      ],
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
          innerBoost: 1.9,        // 喷泉整组放大目标 1.8~2.0x（GLB 单 mesh，详见汇报）
          innerBoostMin: 1.8,
          labelLift: 0.4,         // 标签抬高，避免压住水柱顶部
          fixed: true,            // 手动锚定：跳过 enlargeStation 坐标自动修正
          position: [10.126, 0, 8.686], rotationDeg: [0, 48.69, 0], yOffset: 0,
        },
      ],
    },
    {
      id: '02', season: 'summer', seasonLabel: 'Summer', seasonLabelEn: 'Summer',
      name: 'Games', nameEn: 'Games',
      // 顶部导航 / 3D 悬浮标签 / 侧栏胶囊共用「Summer · Games」（对齐 01/04 英文风格）
      navName: 'Summer · Games', labelName: 'Summer · Games', capsule: 'Summer · Games',
      flatGrid: true,             // 02 夏站：分組小標 + 2×2 卡片 100vh 一屏零滚动
      themeColor: '#9AD375',
      trackT: 0.3855,
      camPos: [2.36, 6.8, -15.79], camTarget: [8.11, 3.3, -9.26],
      intro: 'Gameplay mechanics, card preparation, and cinematic encounters built with Unity and Unreal Engine.',
      // 02 夏站 · 遊戲欄目：Unity / Unreal Engine 上下兩組（小標複用 04 冬站樣式）
      // coverBg 為封面截圖上下緣實測主色（比例差自然融入）；videoUrl 預留本地 mp4，embedUrl/githubUrl 預留
      groups: [
        {
          label: 'Unity • 2 Projects',
          works: [
            {
              title: 'Unity Cook Kitchen',
              cardRole: 'Gameplay Development',
              tag: 'Unity · Gameplay Development',
              shortDesc: 'A Unity cooking game built around back kitchen gameplay, where the opening level guides players to add ingredients and seasonings step by step.',
              desc: 'A Unity cooking game built around back kitchen gameplay, where the opening level guides players to add ingredients and seasonings step by step. Different combinations of ingredients, prepared under the game\'s cooking rules, produce different finished dishes.',
              cover: './images/unity_cook.png',
              coverBg: 'linear-gradient(#C5C4B2, #B9A281)',
              videoUrl: './animations/Unity_Cook.mp4',
              embedUrl: '',
              githubUrl: '',
            },
            {
              title: 'Unity Cook Card',
              cardRole: 'Card Selection System',
              tag: 'Unity · Card Selection System',
              shortDesc: 'A Unity card selection screen that serves as the preparation step before cooking begins.',
              desc: 'A Unity card selection screen that serves as the preparation step before cooking begins. Players browse their cards and choose the ones they want based on the attributes and skills they need for the level.',
              cover: './images/unity_card.png',
              coverBg: 'linear-gradient(#11100E, #BFB096)',
              videoUrl: './animations/Unity_Card.mp4',
              embedUrl: '',
              githubUrl: '',
            },
          ],
        },
        {
          label: 'Unreal Engine • 2 Projects',
          works: [
            {
              title: 'UE Cook Game',
              cardRole: 'Cooking Gameplay',
              tag: 'Unreal Engine · Cooking Gameplay',
              shortDesc: 'Players prepare the dishes customers order, following different preparation rules for each dish category, and send the finished dishes over to them.',
              desc: 'Players prepare the dishes customers order, following different preparation rules for each dish category, and send the finished dishes over to them. Each customer has a mood value, and serving them while their mood is higher earns more money.',
              cover: './images/UE_cook.png',
              coverBg: 'linear-gradient(#3C78AC, #C3916D)',
              videoUrl: './animations/COOK.mp4',
              embedUrl: '',
              githubUrl: '',
            },
            {
              title: 'Monster Animation',
              cardRole: 'Camera & Environment',
              tag: 'Unreal Engine · Camera & Environment',
              shortDesc: 'An Unreal Engine animation showcasing a confrontation with a monster.',
              desc: 'An Unreal Engine animation showcasing a confrontation with a monster. Camera movement and environment design shape how the encounter unfolds.',
              cover: './images/UE_monster.png',
              coverBg: 'linear-gradient(#000000, #E7D6B8)',
              videoUrl: './animations/人兽对战奔跑.mp4',
              embedUrl: '',
              githubUrl: '',
            },
          ],
        },
      ],
      works: [],
      models: [
        {
          id: 'station_summer', modelUrl: '', placeholderType: 'big_tree',
          // 仅替换大树主体（树干+树冠），草垫/木凳保留；失败降级回代码树
          treeBodyUrl: './models/tree_summer.glb',
          leafFix: false,        // 新树为实心低多边形块，不跑镂空/提亮逻辑
          trunkCenter: false,
          colorFix: true,        // 恢复深暖木棕树干 + 明亮树冠配色
          targetHeight: 2.8, scaleMultiplier: 1,
          innerBoost: 1.6,       // 仅绿树簇(树干+树冠)与小长椅放大 1.5~1.7x，草垫保持当前
          fixed: true,           // 手动锚定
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
          fixed: true,           // 手动锚定
          // r 取 13.2：农田是四站中占地最宽的模型，14.0 时外缘悬空出岛，内移收进扇形带
          position: [-8.81, 0, -10.147], rotationDeg: [0, 132.45, 0], yOffset: 0,
        },
      ],
    },
    {
      id: '04', season: 'winter', seasonLabel: 'Winter', seasonLabelEn: 'Winter',
      name: 'Print & Animation', nameEn: 'Print & Animation',
      themeColor: '#94D1ED',
      trackT: 0.8660,
      camPos: [-4.73, 6.6, 16.16], camTarget: [-9.18, 3, 8.19],
      portrait: true,
      singleScreen: true,       // 一屏零滚动：一行 5 海报（2+3）+ 下方逐帧动画视频区
      labelLift: 0.7,           // 标签抬高，避开屋顶十字尖角
      intro: '以温暖纸感与留白为基调的海报与平面视觉，雪夜小屋里点着灯慢慢画。',
      // 04 冬站海报按系列分组（2+3 一行 5 张，点开进灯箱循环切换）
      // 04 冬站三段一屏排版：系列一 3 张 / 系列二 2 张 / 逐帧动画封面 1 张（点开均进灯箱）
      series: [
        {
          title: 'Series I · PSA Posters',
          desc: '',
          items: [
            { title: 'Glacier Melt', image: './images/冰川融化.png', desc: '' },
            { title: 'Ocean Protection', image: './images/海洋保护.png', desc: '' },
            { title: 'Air Pollution', image: './images/空气污染.png', desc: '' },
          ],
        },
        {
          title: 'Series II · Culture Posters',
          desc: '',
          items: [
            { title: 'Song Rhyme', image: './images/宋韵.png', desc: '' },
            { title: 'Liangzhu', image: './images/良渚.png', desc: '' },
          ],
        },
      ],
      // 逐帧动画（侧栏仅封面入口，点击进全屏灯箱播放）
      animations: [
        { title: 'Four Seasons Rhapsody', desc: 'Frame-by-Frame', meta: '0:30', media: './animations/四季狂想.mp4', poster: './images/四季狂想封面.png' },
      ],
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
          targetHeight: 2.5, scaleMultiplier: 2.3,
          scaleBoost: 1.0,        // 2.3 顶点严格界 [路基外缘+0.2, 岛半径-0.3] 内；本行仅校验/居中
          boundsIn: 0.2, boundsOut: 0.3, reGround: false,
          fixed: true,            // 手动锚定：跳过 enlargeStation/reGround 等坐标自动修正
          position: [-10.45, 0.545, 8.196], rotationDeg: [0, 41.75, 0], yOffset: 0,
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
    { id: 'tree_pine_1', modelUrl: './models/tree_winter.glb', placeholderType: 'tree_pine_snow', targetHeight: 2.4, scaleMultiplier: 1.5, position: [-2.794, 0, 12.151], rotationDeg: [0, 10, 0], yOffset: 0, fixed: true },
    { id: 'tree_pine_2', modelUrl: './models/tree_winter.glb', placeholderType: 'tree_pine_snow', targetHeight: 2.1, scaleMultiplier: 1.5, position: [-14.257, 0, 2.738], rotationDeg: [0, 95, 0], yOffset: 0, fixed: true },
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
