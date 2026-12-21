把 .glb 模型文件放进这个目录，然后去 src/config.js 把对应条目的 modelUrl
从 "" 改成 './models/文件名.glb' 即可完成替换（其余字段都不用动，
加载器会自动归心、贴地、等比缩放到 targetHeight）。

建议文件名与 config.js 中的条目 id 对应：

  island.glb            岛屿底座（含水面）
  train_loco.glb        火车头（车头朝向不一致时改条目里的 forwardAxis）
  train_car.glb         车厢（train_car_1 / train_car_2 可共用）
  station_poster.glb    01 春 · 海报设计站台
  station_game.glb      02 夏 · 游戏作品站台
  station_uiux.glb      03 秋 · UI/UX 设计站台
  station_edu.glb       04 冬 · 教育向 Web 站台
  station_python.glb    05 冬 · Python GUI 站台
  tree_sakura.glb       樱花树
  tree_palm.glb         棕榈树
  tree_autumn.glb       秋叶树
  tree_pine_snow.glb    积雪松树

提示：网格名或材质名包含 glow / window / lamp 的部分会在冬季场景自动提亮。
换模后用 ?debug=true 打开调试面板，鼠标拖拽摆位，最后一键导出 JSON 粘回
src/config.js。
