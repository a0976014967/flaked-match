# 可选：推到 Docker Hub 后，在 Render 用 Existing Image 部署（无需 GitHub）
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
