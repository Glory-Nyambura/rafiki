// AppDeploy-managed backend entry point. This file is deployed in AppDeploy, not run by Vite.
import { router, json, error, requireAuth, db } from '@appdeploy/sdk';
import {
  authenticatedOwner,
  canRedeemPairingCode,
  filterOwnedItems,
  hasUploadReceipt,
  isRevokedDevice,
  isValidBatch,
  isValidBpm,
  isValidDeviceId,
  isValidPairingCode,
  isValidReading,
} from './health-validation.mjs';

const PAIRING_CODES_TABLE = 'rafiki_pairing_codes';
const PAIRED_DEVICES_TABLE = 'rafiki_paired_devices';
const HEALTH_READINGS_TABLE = 'rafiki_health_readings';
const UPLOAD_RECEIPTS_TABLE = 'rafiki_upload_receipts';

type RouteContext = {
  body?: Record<string, unknown>;
  headers?: Record<string, string>;
  user?: { userId: string };
};

const textEncoder = new TextEncoder();

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(value));
  return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function randomHex(bytes = 32): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)))
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');
}

function randomPairingCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const random = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(random, byte => alphabet[byte % alphabet.length]).join('');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function getBearerCredential(headers: Record<string, string> | undefined): string | null {
  if (!headers) return null;
  const authorization = Object.entries(headers).find(([key]) => key.toLowerCase() === 'authorization')?.[1];
  if (!authorization?.startsWith('Bearer ')) return null;
  const credential = authorization.slice('Bearer '.length).trim();
  return credential.length >= 32 && credential.length <= 128 ? credential : null;
}

async function findPairedDevice(ctx: RouteContext) {
  const credential = getBearerCredential(ctx.headers);
  if (!credential) return null;
  const credentialHash = await sha256Hex(credential);
  const { items } = await db.list(PAIRED_DEVICES_TABLE, { limit: 1000 });
  return (items as Array<Record<string, unknown>>).find(item =>
    item.credential_hash === credentialHash &&
    !isRevokedDevice(item)
  ) || null;
}

export const handler = router({
  'GET /api/health': [async () => json({ status: 'ok', service: 'rafiki-prototype-api', mode: 'simulation' })],
  'POST /api/assess': [async ({ body }) => {
    const input = (body || {}) as { heartRate?: number; activity?: string; responsiveness?: string };
    if (typeof input.heartRate !== 'number' || typeof input.activity !== 'string' || typeof input.responsiveness !== 'string') return error('heartRate, activity and responsiveness are required', 400);
    const possibleEmergency = input.heartRate >= 130 && input.activity !== 'exercise' && input.responsiveness === 'unresponsive';
    return json({ risk: possibleEmergency ? 'possible_emergency' : 'no_emergency', explanation: possibleEmergency ? 'The simulated readings meet the prototype emergency rule.' : 'The simulated readings do not meet the prototype emergency rule.', simulated: true, rule: 'elevated heart rate + no exercise context + no response' });
  }],
  'POST /api/pairing/codes': [requireAuth(), async (ctx: RouteContext) => {
    const ownerId = authenticatedOwner(ctx);
    if (!ownerId) return error('Authentication required', 401);
    const now = Date.now();
    const code = randomPairingCode();
    const codeHash = await sha256Hex(code);
    const id = randomHex(16);
    await db.add(PAIRING_CODES_TABLE, [{
      id,
      owner_id: ownerId,
      code_hash: codeHash,
      expires_at: now + 10 * 60 * 1000,
      consumed_at: null,
      created_at: now,
    }]);
    return json({ code, expiresInSeconds: 600 });
  }],
  'POST /api/pairing/redeem': [async (ctx: RouteContext) => {
    const body = ctx.body || {};
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
    const deviceName = typeof body.deviceName === 'string' ? body.deviceName.trim().slice(0, 80) : '';
    if (!isValidPairingCode(code)) return error('Invalid pairing code', 400);
    if (!isValidDeviceId(deviceId)) return error('Invalid device identity', 400);
    if (!deviceName) return error('Device name is required', 400);

    const codeHash = await sha256Hex(code);
    const now = Date.now();
    const { items } = await db.list(PAIRING_CODES_TABLE, { limit: 1000 });
    const pairingCode = (items as Array<Record<string, unknown>>).find(item => item.code_hash === codeHash);
    if (!pairingCode) return error('Pairing code is invalid or expired', 404);
    if (pairingCode.consumed_at != null) return error('Pairing code was already used', 409);
    if (!canRedeemPairingCode(pairingCode, now)) return error('Pairing code is invalid or expired', 410);
    if (typeof pairingCode.owner_id !== 'string') return error('Invalid pairing code', 400);

    const credential = randomHex(32);
    const credentialHash = await sha256Hex(credential);
    const pairedDeviceId = randomHex(16);
    await db.transact(async () => {
      await db.tx.update(PAIRING_CODES_TABLE, [pairingCode.id], {
        consumed_at: now,
      }, {
        patch: true,
        if: { consumed_at: null },
      });
      await db.tx.add(PAIRED_DEVICES_TABLE, [{
        id: pairedDeviceId,
        owner_id: pairingCode.owner_id,
        device_id: deviceId,
        device_name: deviceName,
        credential_hash: credentialHash,
        created_at: now,
        revoked_at: null,
        last_sync_at: null,
      }]);
    });
    return json({ credential, deviceId: pairedDeviceId });
  }],
  'GET /api/pairing/devices': [requireAuth(), async (ctx: RouteContext) => {
    const ownerId = authenticatedOwner(ctx);
    if (!ownerId) return error('Authentication required', 401);
    const { items } = await db.list(PAIRED_DEVICES_TABLE, { limit: 500 });
    const devices = (items as Array<Record<string, unknown>>)
      .filter(item => item.owner_id === ownerId)
      .slice(0, 100)
      .map(item => ({
        id: item.id,
        deviceId: item.device_id,
        name: item.device_name,
        createdAt: item.created_at,
        revokedAt: item.revoked_at,
        lastSyncAt: item.last_sync_at,
      }));
    return json({ items: devices });
  }],
  'POST /api/pairing/devices/revoke': [requireAuth(), async (ctx: RouteContext) => {
    const ownerId = authenticatedOwner(ctx);
    if (!ownerId) return error('Authentication required', 401);
    const body = ctx.body || {};
    const deviceRecordId = typeof body.deviceRecordId === 'string' ? body.deviceRecordId : '';
    if (!deviceRecordId) return error('deviceRecordId is required', 400);
    const { items } = await db.list(PAIRED_DEVICES_TABLE, { limit: 500 });
    const device = (items as Array<Record<string, unknown>>).find(item =>
      item.id === deviceRecordId && item.owner_id === ownerId
    );
    if (!device) return error('Device not found', 404);
    await db.update(PAIRED_DEVICES_TABLE, [deviceRecordId], {
      revoked_at: Date.now(),
    }, { patch: true });
    return json({ ok: true });
  }],
  'POST /api/health-readings': [async (ctx: RouteContext) => {
    const device = await findPairedDevice(ctx);
    if (!device) return error('Invalid or revoked device credential', 401);
    if (typeof device.owner_id !== 'string' || typeof device.device_id !== 'string') return error('Invalid paired device', 401);
    const body = ctx.body || {};
    const readings = body.readings;
    const batchId = typeof body.batchId === 'string' ? body.batchId : '';
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(batchId)) return error('Invalid batchId', 400);
    if (!isValidBatch(readings)) return error('Batch must contain 1–100 readings', 400);
    if (JSON.stringify(body).length > 65536) return error('Batch payload is too large', 413);

    const now = Date.now();
    const acceptedIds: string[] = [];
    const uniqueIds = new Set<string>();
    const rows: Array<Record<string, unknown>> = [];
    for (const reading of readings) {
      if (!isRecord(reading)) return error('Invalid reading', 400);
      const id = typeof reading.id === 'string' ? reading.id.trim() : '';
      const bpm = reading.bpm;
      const timestamp = reading.timestamp;
      if (!isValidReading(reading, now)) return error('Invalid reading', 400);
      if (uniqueIds.has(id)) return error('Duplicate reading ID in batch', 400);
      uniqueIds.add(id);
      acceptedIds.push(id);
      rows.push({
        id,
        owner_id: device.owner_id,
        device_id: device.device_id,
        metric: 'heartRate',
        bpm,
        timestamp,
        device_name: 'Utarudi GS77',
        source: 'device',
        created_at: now,
      });
    }

    const { items: existingReceipts } = await db.list(UPLOAD_RECEIPTS_TABLE, { limit: 1000 });
    if (hasUploadReceipt(existingReceipts as Array<Record<string, unknown>>, batchId, device.owner_id, device.device_id)) {
      return json({ ok: true, accepted: 0, duplicate: true, readingIds: acceptedIds });
    }

    await db.transact(async () => {
      await db.tx.add(UPLOAD_RECEIPTS_TABLE, [{
        id: batchId,
        owner_id: device.owner_id,
        device_id: device.device_id,
        reading_ids: JSON.stringify(acceptedIds),
        created_at: now,
      }]);
      await db.tx.add(HEALTH_READINGS_TABLE, rows);
      await db.tx.update(PAIRED_DEVICES_TABLE, [device.id], {
        last_sync_at: now,
      }, { patch: true });
    });
    return json({ ok: true, accepted: rows.length, duplicate: false, readingIds: acceptedIds });
  }],
  'GET /api/health-readings': [requireAuth(), async (ctx: RouteContext) => {
    const ownerId = authenticatedOwner(ctx);
    if (!ownerId) return error('Authentication required', 401);
    const { items } = await db.list(HEALTH_READINGS_TABLE, { limit: 500 });
    const readings = filterOwnedItems(items as Array<Record<string, unknown>>, ownerId)
      .filter(item => item.metric === 'heartRate')
      .sort((a, b) => Number(b.timestamp) - Number(a.timestamp))
      .slice(0, 500)
      .map(item => ({
        id: item.id,
        metric: 'heartRate',
        bpm: item.bpm,
        timestamp: item.timestamp,
        deviceId: item.device_id,
        deviceName: item.device_name,
        source: 'device',
      }));
    return json({ items: readings });
  }],
  'GET /api/health-readings/latest': [requireAuth(), async (ctx: RouteContext) => {
    const ownerId = authenticatedOwner(ctx);
    if (!ownerId) return error('Authentication required', 401);
    const { items } = await db.list(HEALTH_READINGS_TABLE, { limit: 500 });
    const latest = filterOwnedItems(items as Array<Record<string, unknown>>, ownerId)
      .filter(item => item.metric === 'heartRate')
      .sort((a, b) => Number(b.timestamp) - Number(a.timestamp))[0];
    if (!latest) return json({ reading: null });
    return json({ reading: {
      id: latest.id,
      metric: 'heartRate',
      bpm: latest.bpm,
      timestamp: latest.timestamp,
      deviceId: latest.device_id,
      deviceName: latest.device_name,
      source: 'device',
    } });
  }],
});
