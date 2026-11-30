export function isValidBpm(value) {
  return Number.isInteger(value) && value >= 25 && value <= 240;
}

export function isValidTimestamp(value, now = Date.now()) {
  return typeof value === 'number' &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= now + 300000;
}

export function isValidPairingCode(value) {
  return typeof value === 'string' && /^[A-HJ-NP-Z2-9]{20}$/.test(value);
}

export function isValidDeviceId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{8,128}$/.test(value);
}

export function isValidBatch(readings) {
  return Array.isArray(readings) && readings.length >= 1 && readings.length <= 100;
}

export function isValidReading(reading, now = Date.now()) {
  return reading !== null &&
    typeof reading === 'object' &&
    !Array.isArray(reading) &&
    typeof reading.id === 'string' &&
    /^[A-Za-z0-9_-]{8,128}$/.test(reading.id.trim()) &&
    isValidBpm(reading.bpm) &&
    isValidTimestamp(reading.timestamp, now);
}

export function filterOwnedItems(items, ownerId) {
  if (!Array.isArray(items) || typeof ownerId !== 'string') return [];
  return items.filter(item => item?.owner_id === ownerId);
}

export function authenticatedOwner(context) {
  const userId = context?.user?.userId;
  return typeof userId === 'string' && userId.length > 0 ? userId : null;
}

export function canRedeemPairingCode(record, now = Date.now()) {
  return Boolean(record) &&
    record.consumed_at == null &&
    typeof record.expires_at === 'number' &&
    record.expires_at > now;
}

export function isRevokedDevice(device) {
  return !device || device.revoked_at != null;
}

export function hasUploadReceipt(receipts, batchId, ownerId, deviceId) {
  return Array.isArray(receipts) && receipts.some(receipt =>
    receipt?.id === batchId &&
    receipt?.owner_id === ownerId &&
    receipt?.device_id === deviceId
  );
}

export function shouldRetryHttpStatus(status) {
  return status === 408 || status === 429 || status >= 500;
}
