# syntax=docker/dockerfile:1

# ==============================================================================
# Stage 1: Builder — install dependencies and compile workspace packages + API
# ==============================================================================
FROM node:22-slim AS builder

WORKDIR /app

COPY package.json package-lock.json turbo.json tsconfig.json ./
COPY packages ./packages
COPY apps/api ./apps/api

RUN npm ci --ignore-scripts=false

RUN npm run build -- --filter=@elvora/audit-engine && npm run build -- --filter=@elvora/api

# ==============================================================================
# Stage 2: Production Runtime — minimal, non-root, no devDependencies or secrets
# ==============================================================================
FROM node:22-slim AS runner

WORKDIR /app

ENV NODE_ENV=production \
    API_HOST=0.0.0.0 \
    API_PORT=4000

COPY package.json package-lock.json ./
COPY packages/api-contracts/package.json ./packages/api-contracts/package.json
COPY packages/approval-engine/package.json ./packages/approval-engine/package.json
COPY packages/audit-engine/package.json ./packages/audit-engine/package.json
COPY packages/database/package.json ./packages/database/package.json
COPY packages/job-engine/package.json ./packages/job-engine/package.json
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/validation/package.json ./packages/validation/package.json
COPY apps/api/package.json ./apps/api/package.json

RUN npm ci --omit=dev

COPY --from=builder /app/packages/api-contracts/dist ./packages/api-contracts/dist
COPY --from=builder /app/packages/approval-engine/dist ./packages/approval-engine/dist
COPY --from=builder /app/packages/audit-engine/dist ./packages/audit-engine/dist
COPY --from=builder /app/packages/database/dist ./packages/database/dist
COPY --from=builder /app/packages/job-engine/dist ./packages/job-engine/dist
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/validation/dist ./packages/validation/dist
COPY --from=builder /app/apps/api/dist ./apps/api/dist

RUN chown -R node:node /app
USER node

EXPOSE 4000

STOPSIGNAL SIGTERM

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.API_PORT || 4000) + '/api/v1/health/ready').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/api/dist/server.js"]
