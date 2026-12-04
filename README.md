# flaked 对局服（Render 部署包）

最小可运行的好友房对局服：WebSocket + 权威模拟。无 npm 依赖。

- 启动：`npm start`（即 `node server/match_server.mjs`）
- 监听：`HOST`（默认 `0.0.0.0`）、`PORT`（默认 `8788`；Render 会注入 `PORT`）
- 健康检查：`GET /` 或 `GET /health`，返回 `{"ok":true,"service":"flaked-match",...}`
- 客户端连接：`wss://<你的服务>.onrender.com`

Render 官方可绑定的 Git 提供商是 GitHub / GitLab / Bitbucket / Cursor Origin，不含 Gitee。没有「直接上传文件夹」入口。注册完成后的具体步骤见配套说明。
