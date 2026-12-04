# 可选镜像：只复制仓库根目录的对局服。
# Railway 当前用 Railpack（见 railway.toml、railpack.json）。
# .dockerignore 会排除 unity/ 与 webplay/，即使改用本 Dockerfile 也不会把它们打进镜像。
# 早期曾用于 Render 的 Existing Image 路径；对外好友房现在走 Railway。
FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY server ./server
COPY src ./src
ENV HOST=0.0.0.0
ENV PORT=10000
EXPOSE 10000
USER node
CMD ["node", "server/match_server.mjs"]
