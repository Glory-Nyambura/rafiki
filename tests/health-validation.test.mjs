import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidBpm,
  isValidTimestamp,
  isValidPairingCode,
  isValidDeviceId,
  isValidBatch,
  isValidReading,
  filterOwnedItems,
  authenticatedOwner,
  canRedeemPairingCode,
  isRevokedDevice,
  hasUploadReceipt,
  shouldRetryHttpStatus,
} from '../backend/health-validation.mjs';

test('rejects invalid BPM values', () => {
  for (const bpm of [24, 241, 72.5, null, '72', undefined]) assert.equal(isValidBpm(bpm), false);
  assert.equal(isValidBpm(25), true);
  assert.equal(isValidBpm(240), true);
});

test('rejects malformed and future timestamps', () => {
  const now = 1764166400000;
  assert.equal(isValidTimestamp(now - 1000, now), true);
  assert.equal(isValidTimestamp(now + 300001, now), false);
  assert.equal(isValidTimestamp('1764166400000', now), false);
});

test('validates pairing codes and stable device identities', () => {
  assert.equal(isValidPairingCode('A1BCDE2345ABCDEF2345'), false);
  assert.equal(isValidPairingCode('ABCDEF2345IJKLMNOPQR'), false);
  assert.equal(isValidPairingCode('ABCDEF2345ABCDEF2345'), true);
  assert.equal(isValidDeviceId('device_123'), true);
  assert.equal(isValidDeviceId('../bad'), false);
});

test('bounds batch sizes', () => {
  assert.equal(isValidBatch([]), false);
  assert.equal(isValidBatch(Array.from({ length: 100 }, () => ({}))), true);
  assert.equal(isValidBatch(Array.from({ length: 101 }, () => ({}))), false);
});

test('rejects invalid reading ids, BPMs, and timestamps', () => {
  const now = 1764166400000;
  const valid = { id: 'reading_123', bpm: 72, timestamp: now };
  assert.equal(isValidReading(valid, now), true);
  assert.equal(isValidReading({ ...valid, id: 'bad/id' }, now), false);
  assert.equal(isValidReading({ ...valid, bpm: 241 }, now), false);
  assert.equal(isValidReading({ ...valid, timestamp: 'not-a-time' }, now), false);
});

test('ownership isolation filters records by owner', () => {
  const items = [{ id: '1', owner_id: 'alice' }, { id: '2', owner_id: 'bob' }];
  assert.deepEqual(filterOwnedItems(items, 'alice'), [{ id: '1', owner_id: 'alice' }]);
  assert.deepEqual(filterOwnedItems(items, 'mallory'), []);
});

test('requires a verified owner identity from authenticated context', () => {
  assert.equal(authenticatedOwner({ user: { userId: 'owner-1' } }), 'owner-1');
  assert.equal(authenticatedOwner({ user: { userId: '' } }), null);
  assert.equal(authenticatedOwner({ body: { userId: 'forged-owner' } }), null);
});

test('pairing code is one-time and expires at its deadline', () => {
  const record = { consumed_at: null, expires_at: 5000 };
  assert.equal(canRedeemPairingCode(record, 4999), true);
  assert.equal(canRedeemPairingCode(record, 5000), false);
  assert.equal(canRedeemPairingCode({ ...record, consumed_at: 1 }, 4999), false);
});

test('revoked device credentials are rejected', () => {
  assert.equal(isRevokedDevice({ revoked_at: null }), false);
  assert.equal(isRevokedDevice({ revoked_at: 1000 }), true);
  assert.equal(isRevokedDevice(null), true);
});

test('upload receipt scope is idempotent per owner and device', () => {
  const receipts = [{ id: 'batch-1', owner_id: 'owner-1', device_id: 'phone-1' }];
  assert.equal(hasUploadReceipt(receipts, 'batch-1', 'owner-1', 'phone-1'), true);
  assert.equal(hasUploadReceipt(receipts, 'batch-1', 'owner-2', 'phone-1'), false);
  assert.equal(hasUploadReceipt(receipts, 'batch-1', 'owner-1', 'phone-2'), false);
});

test('retries temporary HTTP failures only', () => {
  assert.equal(shouldRetryHttpStatus(429), true);
  assert.equal(shouldRetryHttpStatus(503), true);
  assert.equal(shouldRetryHttpStatus(400), false);
  assert.equal(shouldRetryHttpStatus(401), false);
});
