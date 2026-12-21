把海报 / 作品截图 / 粒子透明 PNG 放进这个目录，然后去 src/config.js
把对应字段从 "" 改成 './images/文件名.png' 即可。

一、2D 展板作品卡（stations → 每一站 works 里的 image 字段）
建议 4:3 或 3:4 比例，命名随意，例如：
  poster_sakura.jpg       01 春 · 海报设计作品图
  game_island.jpg         02 夏 · 游戏作品截图
  uiux_app.jpg            03 秋 · UI/UX 设计稿
  edu_web.jpg             04 冬 · Web 系统截图
  python_gui.jpg          05 冬 · Python GUI 截图

二、粒子透明 PNG（config.particles.textures，留空就用自动 Canvas 柔边图）
  particle_petal.png      樱花瓣
  particle_leaf.png       落叶
  particle_snow.png       雪花
  particle_sparkle.png    夏日微光
  particle_dust.png       微尘

提示：所有图片都会自动设置 sRGB 色彩空间；路径留空或加载失败时会
显示带「↑ TOP 顶部」方向标记的占位图，方便检查是否倒置或拉伸。
