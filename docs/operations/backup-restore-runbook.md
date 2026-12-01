# Elvora OS — MongoDB Backup & Disaster Recovery Runbook

## 1. Current Cluster & Backup Capability Audit
- **Database:** `shopify-ecommerce` (3-node MongoDB Atlas replica set, 39 collections).
- **Transaction Support:** Verified (replica set primary supports multi-document ACID transactions).
- **Automated Cloud Backup / PITR:**
  - **Atlas M0 (Free) / Shared Tiers:** Do **not** include Atlas Continuous Cloud Backup or Point-in-Time Recovery (PITR). Logical backups (`mongodump` / scheduled Node export) must be used if staying on free tier.
  - **Atlas M10+ (Paid Dedicated Tier):** Provides automated Cloud Backup snapshots + Continuous Cloud Backup (PITR). **Not activated** during Phase 3.3 (requires explicit paid tier upgrade approval).
- **Local CLI Tools:** `mongodump` / `mongorestore` (MongoDB Database Tools) are not pre-installed on this workstation; install MongoDB Database Tools or run via an ephemeral `mongo:7` container for production logical dumps.

---

## 2. Backup Policy, Retention & RPO / RTO Targets

| Tier | Backup Method | Frequency | Retention | Target RPO | Target RTO | Cost |
|---|---|---|---|---|---|---|
| **Current (Free / Non-Paid)** | Scheduled logical backup (`mongodump --archive --gzip`) to encrypted private object storage | Daily (02:00 UTC) | 14 daily, 4 weekly | **24 hours** | **1–2 hours** | \$0 (within free storage quotas) |
| **Production Recommended (M10+)** | MongoDB Atlas Cloud Backup + Continuous PITR | Continuous oplog + 6-hour snapshots | 7 days PITR, 30 daily, 12 monthly | **< 5 minutes** | **15–30 minutes** | Paid (Atlas M10+ cluster + backup storage) |

---

## 3. Security & Handling Rules (Non-Negotiable)
1. **Never commit backup archives or `.env` files** to Git or Docker images.
2. **Never log `MONGODB_URI`** or database credentials in backup scripts, CI logs, or stdout.
3. **Encrypt backups at rest** (AES-256 / KMS or `gpg` / `age` before off-host upload) and restrict bucket access to least-privilege IAM roles.
4. **Never restore directly onto production** without first verifying the archive in an isolated staging/test database.

---

## 4. Logical Backup Procedure (Zero-Paid-Service Path)
Run using `MONGODB_URI` injected via secret manager (never passed in shell history or printed):

```bash
# Example using official MongoDB Database Tools container (no local install required)
docker run --rm \
  -e MONGODB_URI \
  -v "$(pwd)/backups:/backups" \
  mongo:7 \
  sh -c 'mongodump --uri="$MONGODB_URI" --archive="/backups/elvora-$(date -u +%Y%m%dT%H%M%SZ).gz" --gzip'
```

---

## 5. Disaster Recovery & Restore Procedure

### Step 1 — Isolate Target Database
Always restore into a **separate verification database** first (e.g., `elvora_restore_verify_<date>`), never directly over production.

### Step 2 — Execute Restore
- **From Logical Archive:**
  ```bash
  docker run --rm \
    -e TARGET_MONGODB_URI \
    -v "$(pwd)/backups:/backups:ro" \
    mongo:7 \
    sh -c 'mongorestore --uri="$TARGET_MONGODB_URI" --archive="/backups/<archive>.gz" --gzip --nsFrom="shopify-ecommerce.*" --nsTo="elvora_restore_verify.*"'
  ```
- **From Atlas Cloud Backup (M10+):** Use Atlas Console -> Backup -> Restore -> Choose target staging cluster/database or PITR timestamp.

### Step 3 — Post-Restore Verification Checklist
1. **Collection & Document Parity:** Confirm all expected collections and document counts match the backup manifest.
2. **Index Integrity:** Verify unique indexes (`email`, `store slug`, `reservationKey`, `movementKey`, `receiptKey`) exist and are valid.
3. **Tenant Isolation Check:** Confirm records for Organization A and Organization B remain strictly partitioned by `organizationId`.
4. **Transaction Integrity Check:** Execute a test `session.withTransaction()` write/rollback cycle against the restored replica-set database.
5. **Cutover (Only After Verification Passes):** Update `MONGODB_URI` in secret manager, restart API & Worker services, and verify `GET /api/v1/health/ready` returns `200 READY`.

---

## 6. Automated Restore Drill
Run the isolated restore verification suite (uses an ephemeral `MongoMemoryReplSet`, never touches production):

```bash
node --test tests/backup_restore_verification.test.ts
```

---

## 7. Deployment Security, Least-Privilege Account & Zero-Cost 4-Week Retention

### Least-Privilege Atlas Backup User
- Create a dedicated MongoDB Atlas database user (e.g., `elvora_backup_ro`) with **only** the built-in `read` role scoped to the `shopify-ecommerce` database.
- Never reuse the read/write application user or an `atlasAdmin` account for backups.

### Network Security (Never Open `0.0.0.0/0`)
- **Do NOT** add `0.0.0.0/0` to MongoDB Atlas Network Access to accommodate dynamic GitHub-hosted runner IPs.
- Recommended zero-cost compliant topologies:
  1. **Self-hosted GitHub Actions runner** on a machine/VPS with a static IP allowlisted in Atlas.
  2. **Scheduled local/VPS cron job** running `node scripts/backup-mongodb.mjs` from a single static allowlisted IP.

### Zero-Cost 4-Week Off-Host Retention Options
1. **GitHub Actions Weekly Artifacts (28 days):** Implemented in `.github/workflows/backup-mongodb.yml` (`retention-days: 28` for Sunday/`--weekly` archives; free within GitHub Actions 500MB storage quota for private repos / unlimited for public).
2. **Cloudflare R2 (Free Tier — 10 GB/month, \$0 egress):** Sync `backups/weekly/*.gz.enc*` using `rclone` or AWS S3-compatible CLI with lifecycle rule set to 28 days.
3. **Backblaze B2 (Free Tier — 10 GB):** Sync encrypted archives with bucket lifecycle rule set to 28 days.
