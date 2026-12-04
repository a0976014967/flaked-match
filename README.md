# flaked

多人动作守家游戏，外加好友房对局服。玩家操控鸽子主角，保护基地，并用可摧毁的路障改变入侵者路线。成功拾取或击倒时，画面会短暂显示「鸽了」。

本仓库是整个项目的开发仓库：网页试玩、Unity 官方客户端、对局服和设计文档都在这里。日常从 `main` 拉分支开发，评审后合回 `main`。

## 线上地址

- 公开试玩页：https://flaked-v1-solo-1c4132.deed.page/
- 对局服 HTTP：https://flaked-match-production.up.railway.app
- 对局服 WebSocket：`wss://flaked-match-production.up.railway.app/`

健康检查：`GET /` 或 `GET /health`，返回 `{"ok":true,"service":"flaked-match",...}`。

## 目录

| 路径 | 内容 |
| --- | --- |
| `webplay/` | 可玩网页客户端（原生 HTML/CSS/JS）。日常网页工作在这里。 |
| `unity/` | Unity 2022.3 官方客户端。用 Unity Hub 打开这一层，不要打开仓库根目录。 |
| `server/`、`src/` | 正在运行的 Node 对局服。Railway 只构建并启动这一层。 |
| `docs/` | 设计文档与[三人开发大纲](docs/三人开发大纲.md)。 |

`webplay/server/match_server.mjs` 和 `unity/Server/` 不是线上对局服，不要用它们覆盖仓库根目录的 `server/` 或 `src/`。

源角色表不在这个公开仓库里。网页美术是现场绘制的几何图形；Unity 敌人图目录只保留说明，缺图时回退为色块。

## 对局服

无额外 npm 依赖。

- 启动：`npm start`（即 `node server/match_server.mjs`）
- 监听：`HOST`（默认 `0.0.0.0`）、`PORT`（默认 `8788`；Railway 会注入 `PORT`）

Railway 项目 `flaked-match` 从 `main` 部署，只用这一份已有服务，不要新建第二个项目或服务。构建配置：

- `railway.toml`：Railpack，启动命令 `npm start`，健康检查 `/health`，监视路径只盯对局服文件；
- `railpack.json`：固定使用 Node 提供器，不把仓库认成 .NET / Unity 工程；
- `.dockerignore` 与 `.nixpacksignore`：构建上下文排除 `unity/` 和 `webplay/`。

根目录的 `render.yaml` 和 `Dockerfile` 是早期 Render 路径留下的。当前对外好友房用的是上面的 Railway 服务。`Dockerfile` 若被使用，也只复制根目录的对局服。

## 文档

- [三人开发大纲](docs/三人开发大纲.md)
- [开发文档](docs/开发文档.md)
- [开发规范](docs/开发规范.md)
- [数值参考说明](docs/数值参考说明.md)
