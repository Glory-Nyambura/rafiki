# API

## Deployment status

- `GET /api/health`
- `POST /api/assess` — synthetic demonstration rule only; not a diagnosis or emergency detector.

Pairing and health-reading route source exists in `backend/index.ts`, but has not been deployed or verified against a provisioned AppDeploy database. The web client requests private readings only after `auth.getUser()` restores an authenticated account. The Android worker keeps local readings queued until the backend acknowledges them. Do not treat cloud synchronization as operational until the tables are provisioned, the AppDeploy transaction and router contracts are checked in the managed runtime, the backend is deployed, and an actual phone-to-dashboard test passes.

## Required cloud schema and routes before enabling real data

The local source defines these routes:

- `POST /api/pairing/codes` — AppDeploy-authenticated; creates a twenty-character code valid for ten minutes.
- `POST /api/pairing/redeem` — accepts a one-time code and Android device identity; returns a one-time plaintext credential once.
- `GET /api/pairing/devices` — authenticated account owner; lists active/revoked devices without credential material.
- `POST /api/pairing/devices/revoke` — authenticated account owner; revokes a device record.
- `POST /api/health-readings` — paired-device credential bearer authentication; accepts 1–100 readings.
- `GET /api/health-readings` — authenticated account owner; returns at most 500 owned readings.
- `GET /api/health-readings/latest` — authenticated account owner; returns the newest owned reading.

Provision dedicated AppDeploy tables before application writes:

- `rafiki_health_readings`: primary key `id`, fields `owner_id`, `device_id`, `metric`, `bpm`, `timestamp`, `device_name`, `source`, `created_at`.
- `rafiki_paired_devices`: primary key `id`, fields `owner_id`, `device_id`, `device_name`, `credential_hash`, `created_at`, `revoked_at`, `last_sync_at`.
- `rafiki_pairing_codes`: primary key `id`, fields `owner_id`, `code_hash`, `expires_at`, `consumed_at`, `created_at`.
- `rafiki_upload_receipts`: primary key `id`, fields `owner_id`, `device_id`, `reading_ids`, `created_at`.

Recommended indexes: `(owner_id, timestamp)` on `rafiki_health_readings`, `(owner_id, created_at)` on `rafiki_paired_devices`, `(code_hash, expires_at)` on `rafiki_pairing_codes`, and `(owner_id, device_id)` on `rafiki_upload_receipts`.

The source uses `requireAuth()` on account routes and derives ownership from the authenticated request context. Device requests use revocable per-device credentials, with only the SHA-256 credential hash stored server-side. Upload batches are limited to 100 readings and 64 KiB; BPM must be an integer from 25 through 240 and timestamps are Unix milliseconds. Stable reading IDs and batch receipts support retry handling.

Before enabling cloud sync, provision all four catalogs above in AppDeploy and verify the exact `db.tx.update(..., { patch: true, if: ... })` condition behavior and request-header access in the deployed SDK. The workspace has no AppDeploy database catalog, deploy tool connection, or deployed-source access, so neither provisioning nor deployment was performed. The source currently performs bounded `db.list()` reads (500–1,000 records) and filters by owner or lookup hash in application code; this is intentionally capped but can omit records once catalogs grow. Replace these with verified indexed/partitioned SDK queries before production-scale use. No rate limiter or retention/deletion workflow has been configured.

Never put an AppDeploy access token, shared API key, or service credential in the APK. The pairing credential is a revocable device credential, not an AppDeploy API key.