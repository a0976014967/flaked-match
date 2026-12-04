# 敌人像素图占位说明

源角色表不在这个公开仓库里。不要把原图或下面这些切片 PNG 加回来。文件缺失时，游戏回退为色块占位。

若以后使用已获授权的原创图，职责与格子对照仍是：

| 文件名（StreamingAssets/Enemies） | 原表格子（行,列，从 0 计） | 对应兵种 |
| --- | --- | --- |
| shield_swordsman.png | (0, 0) | 盾剑士（地面） |
| archer.png | (0, 3) | 弓箭手（较快地面） |
| executioner.png | (2, 4) | 处决者（砸路障） |
| bone_dragon.png | (5, 1) | 骨龙（无视路障） |

`Tools/slice_skeleton_roster.py` 仍在工程里，但本公开仓库不提供它要读取的原图。不要把脚本输出提交进来。

运行时以点过滤（FilterMode.Point）显示。保持像素风，不重绘成其他风格。
