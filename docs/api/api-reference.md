# Elvora AI Commerce OS — API Reference & Security Standards

Base Path: `/api/v1`

## 1. Standard Response Formats

### Successful Response
```json
{
  "success": true,
  "data": {},
  "meta": {
    "requestId": "550e8400-e29b-41d4-a716-446655440000"
  }
}
```

### Standard Error Response
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": []
  },
  "meta": {
    "requestId": "550e8400-e29b-41d4-a716-446655440000"
  }
}
```

---

## 2. Authentication & Session Cookies

- **Session Type**: Signed HTTP-only, SameSite=Lax JWT token cookies (`elvora_session`) with `Bearer <token>` authorization header support.
- **Password Security**: Argon2id password hashing. Raw passwords are never stored, returned, or written to logs.
- **Throttling**: 20 requests per 15-minute window on sensitive authentication endpoints (`/auth/login`, `/auth/register`).

---

## 3. Role-Based Access Control (RBAC)

| Role | Permissions & Access |
|---|---|
| **OWNER** | Full superuser access to organization, memberships, store creation, settings, and approvals. |
| **ADMIN** | Manage organization profile, add/remove stores, review and execute approval tickets. |
| **MANAGER** | Review approvals, inspect audit activity, manage product publishing workflows. |
| **OPERATOR** | Create approval tickets, view store fleet status, read-only activity logs. |
| **VIEWER** | Strictly read-only access across store fleet and dashboards. Write operations return 403 `FORBIDDEN`. |

---

## 4. Multi-Tenant & Store Isolation Rules

1. Every tenant-scoped request requires `x-organization-id` and validates membership against MongoDB.
2. Store-scoped actions verify that the requested `storeId` belongs to the tenant. Mismatches return 404 `STORE_NOT_FOUND`.
3. Never trust client-supplied tenant identifiers without verified database membership.

---

## 5. Endpoints Overview

- `GET /api/v1/docs`: Full JSON OpenAPI 3.0.3 specification.
- `POST /api/v1/auth/register`: Create user and tenant.
- `POST /api/v1/auth/login`: Issue session.
- `GET /api/v1/organizations`: List memberships.
- `GET /api/v1/stores`: List stores.
- `GET /api/v1/approvals`: Inspect approvals.
- `POST /api/v1/approvals/:id/approve`: Approve request.
- `GET /api/v1/activity`: Append-only audit log entries.
- `GET /api/v1/health`: Basic liveness check.
- `GET /api/v1/health/ready`: Database readiness check.
- `GET /api/v1/health/worker`: Background worker health.
