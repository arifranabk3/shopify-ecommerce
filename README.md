# Elvora AI Commerce OS
## Phase 1 — Foundation & Command Center

Stand-alone, multi-tenant, multi-store Commerce Operating System.

### Structure
- `apps/web`: Next.js 14+ UI
- `apps/api`: Express / Fastify TypeScript API
- `apps/worker`: MongoDB Persistent Job Queue Worker
- `packages/database`: Mongoose models, connection, migrations & indexes
- `packages/validation`: Zod schemas & contracts
- `packages/shared`: Enums, constants, utilities
- `packages/approval-engine`: Policy evaluation & state transitions
- `packages/audit-engine`: Immutable audit trail logging
- `packages/job-engine`: MongoDB job queue scheduler & processor

### Setup
```bash
npm install
npm run build
npm run dev
```
