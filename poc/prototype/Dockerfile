FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile
COPY tsconfig.json vite*.ts ./
COPY web ./web
COPY poc/folder-agent ./poc/folder-agent
RUN pnpm cloud:build

FROM node:22-bookworm-slim
WORKDIR /app
COPY --from=build /app/web/dist-cloud ./web/dist-cloud
COPY scripts/cloud/server.mjs ./scripts/cloud/server.mjs
USER node
EXPOSE 8080
CMD ["node", "scripts/cloud/server.mjs"]
