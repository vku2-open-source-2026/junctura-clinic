# SPDX-FileCopyrightText: 2026 Junctura Contributors
# SPDX-License-Identifier: Apache-2.0

# Stage 1: install libraries from the lockfiles and build the web interface.
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY web/package.json web/package-lock.json web/
RUN npm --prefix web ci
COPY web web
COPY scripts/copy-font-notices.mjs scripts/
RUN npm run build

# Stage 2: a small runtime image with the server, its production libraries and the built interface.
FROM node:24-bookworm-slim
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=5181 \
    JUNCTURA_HEALTH_DIR=/junctura-health
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY package.json ./
COPY server server
COPY --from=build /app/web/dist web/dist
COPY LICENSE NOTICE ./
USER node
EXPOSE 5181
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5181)+'/api/config').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "server/main.mjs"]
