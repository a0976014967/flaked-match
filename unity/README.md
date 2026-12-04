# flaked

多人动作守家游戏。玩家操控鸽子主角，保护基地，并用可摧毁的路障改变入侵者路线。仓库名是「鸽了」的谐音。成功拾取金币/材料或击倒敌人时，画面会短暂显示「鸽了」。

项目仍叫 flaked，玩法是方案 A，**不是**「余烬酒馆」。后者只作为波次结构、兵种职责和第一轮战斗/经济数字的参考，见 [docs/数值参考说明.md](./docs/数值参考说明.md)。

## 文档

- [开发文档](./docs/开发文档.md)
- [开发规范](./docs/开发规范.md)
- [数值参考说明](./docs/数值参考说明.md)

## 如何打开并试玩（v1 单人切片）

1. 使用 **Unity 2022.3 LTS**（工程声明版本为 `2022.3.22f1`，同系列 LTS 也可打开）。渲染管线是 **Built-in**，不要用 URP/HDRP 模板覆盖工程。
2. 用 Unity Hub 打开本目录（仓库里的 `unity/`，含 `Assets/`、`Packages/`、`ProjectSettings/`）。不要打开 GitHub 仓库根目录，根目录是对局服。
3. 打开场景 `Assets/_Game/Scenes/PlayScene.unity`，按 Play。地图、鸽子、基地、入口和 HUD 由 `GameBootstrap` 在运行时创建，不需要再手工摆预制体。
4. 本切片使用旧版 Input Manager（Player Settings 里 Active Input Handling = Input Manager），不必安装新输入系统包。

### 操作

| 按键 | 作用 |
| --- | --- |
| WASD / 方向键 | 移动 |
| 鼠标移动 | 第三人称视角 |
| 鼠标左键 | 攻击；已选路障时改为放置 |
| 鼠标右键或 Q | 技能（击退） |
| 1 / 2 / 3 | 选择标准 / 加固 / 长路障 |
| Esc | 取消放置选择 |
| R 或滚轮 | 旋转长路障 |
| E | 在基地商店范围内开关商店 |
| B / C | 商店打开时：用金币购买 / 用材料合成当前所选类型 |
| 空格 | 准备阶段提前开下一波 |

准备阶段可在商店购买或合成路障，也可收回自己放下的路障（退回一半花费）。战斗中不能收回。路障有生命值，可被处决者砸毁；骨龙会无视路障。总路障数量有上限，且不能封死通往基地的路（寻路会在放置或摧毁后重算）。

HUD 为简体中文。若本机没有可用中文字体，部分字可能显示为方框；代码会尝试常见系统中文字体。

## 敌人图

v1 使用四种敌人：盾剑士、弓箭手、处决者（砸路障）、骨龙（飞行绕路）。运行时若存在对应 PNG，会从 `Assets/StreamingAssets/Enemies/` 以点过滤加载。

源角色表不在这个公开仓库里。这里没有原图，也没有上述四张切片 PNG。文件缺失时，游戏回退为色块占位。说明见 `Assets/_Game/Art/Generated/Enemies/PLACEHOLDER.md` 和 `Assets/StreamingAssets/Enemies/README.md`。不要把那套角色表或切片图加回这个公开仓库。

UI / 图标的矢量源在 `Assets/_Game/Art/SvgSource/`。第一切片的 HUD 由代码绘制，不依赖 Vector Graphics 导入器；导入流程见开发规范第 10 节。

## 验证情况

权威逻辑在 `Assets/_Game/Shared/Simulation/`，不引用 `UnityEngine`，可用本机 .NET 8 跑测试（不需要 Unity Editor）：

```bash
./Tools/run_sim_tests.sh
# 或：
# DOTNET_ROOT=/workspace/dotnet PATH="$DOTNET_ROOT:$PATH" dotnet run -c Release --project Tools/Flaked.Sim.Tests
```

本仓库写入时：**模拟测试已通过**（寻路、封路拒绝、收回后重算、商店/合成钱包、「鸽了」合并、波次成长、飞行绕路、处决者砸墙等）。

**未在 Unity Editor 中做过 Play 模式试玩**——写代码的环境没有安装 Unity Editor，因此不能声称已经在编辑器里跑过这场游戏。请在本地用 2022.3 打开 `PlayScene` 做第一次画面与操作确认。

对局服务仅有 `Server/README.md` 占位。线上好友房用的是仓库根目录的 Node 对局服，不是这个目录。三人好友房和微信平台层仍按文档后期接入；当前 PC 输入实现位于 `Assets/_Game/Platform/PC/`，微信侧只有空壳。

## 目录摘要

- `Assets/_Game/Shared/Simulation/` — 权威对局模拟（三端共用目标）
- `Assets/_Game/Gameplay/` — 鸽子外观、相机、敌人图集
- `Assets/_Game/UI/GameHud.cs` — 简体中文 HUD
- `Assets/_Game/Settings/GameBootstrap.cs` — 运行时组合根
- `Assets/_Game/Platform/` — 输入、登录、网络、存储等平台接口
- `Tools/Flaked.Sim.Tests/` — 无编辑器的模拟测试
