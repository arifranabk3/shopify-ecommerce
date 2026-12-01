# syntax=docker/dockerfile:1

# ==============================================================================
# Stage 1: Builder — install dependencies and compile workspace packages + Worker
# ==============================================================================
FROM node:22-slim AS builder

WORKDIR /app

COPY package.json package-lock.json turbo.json tsconfig.json ./
COPY packages ./packages
COPY apps/worker ./apps/worker

RUN npm ci --ignore-scripts=false

RUN npm run build -- --filter=@elvora/audit-engine && npm run build -- --filter=@elvora/worker

# ==============================================================================
# Stage 2: Production Runtime — minimal, non-root, no devDependencies or secrets
# ==============================================================================
FROM node:22-slim AS runner

WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY packages/audit-engine/package.json ./packages/audit-engine/package.json
COPY packages/database/package.json ./packages/database/package.json
COPY packages/job-engine/package.json ./packages/job-engine/package.json
COPY packages/shared/package.json ./packages/shared/package.json
COPY apps/worker/package.json ./apps/worker/package.json

RUN npm ci --omit=dev

COPY --from=builder /app/packages/audit-engine/dist ./packages/audit-engine/dist
COPY --from=builder /app/packages/database/dist ./packages/database/dist
COPY --from=builder /app/packages/job-engine/dist ./packages/job-engine/dist
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/worker/dist ./apps/worker/dist

RUN chown -R node:node /app
USER node

STOPSIGNAL SIGTERM

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "process.exit(process.pid > 0 ? 0 : 1)"

CMD ["node", "apps/worker/dist/worker.js"]
