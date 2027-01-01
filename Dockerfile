# Node 26 is the current Active LTS.
FROM node:26-bookworm-slim AS builder
WORKDIR /app

COPY package*.json ./
RUN npm ci --legacy-peer-deps

COPY . .
# Prerendering must not seed a database into the build layer: the production
# database lives on a mounted volume and is initialized on first request.
RUN ATELIER29_DB_PATH=:memory: npm run build

# Keep only production dependencies in the runtime image: ESLint, Vitest and
# the TypeScript toolchain are build-time only.
RUN npm prune --omit=dev

# ── Runner ────────────────────────────────────────────────────────────────────
FROM node:26-bookworm-slim AS runner
WORKDIR /app

# Outbound HTTPS (e.g. Turso) needs a CA bundle: the slim image ships none.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# npm is only needed to build: removing it also removes its bundled dependency
# tree from the production image. The app runs the Next binary directly.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

ENV NODE_ENV=production
ENV PORT=3000
ENV ATELIER29_DB_PATH=/app/data/atelier29.db

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./
COPY --from=builder /app/next.config.ts ./

# SQLite database: mount a host directory or volume on /app/data to persist it.
RUN mkdir -p /app/data
VOLUME /app/data

EXPOSE 3000

CMD ["node", "node_modules/next/dist/bin/next", "start"]
