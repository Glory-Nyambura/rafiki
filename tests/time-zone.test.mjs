import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

const originalTimeZone = process.env.TZ;
const originalAppTimeZone = process.env.VITE_TIME_ZONE;
process.env.TZ = 'America/Los_Angeles';
process.env.VITE_TIME_ZONE = 'Africa/Nairobi';

let server;
let dates;

before(async () => {
  server = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
  });
  dates = await server.ssrLoadModule('/src/services/health-data.ts');
});

after(async () => {
  await server?.close();
  if (originalTimeZone === undefined) delete process.env.TZ;
  else process.env.TZ = originalTimeZone;
  if (originalAppTimeZone === undefined) delete process.env.VITE_TIME_ZONE;
  else process.env.VITE_TIME_ZONE = originalAppTimeZone;
});

test('uses Nairobi dates and times independently of the host timezone', () => {
  const instant = new Date('2026-12-01T21:30:00.000Z');
  assert.equal(dates.appTimeZone, 'Africa/Nairobi');
  assert.equal(dates.dateKeyFromDate(instant), '2026-12-02');
  assert.equal(
    dates.formatDateInAppTimeZone(instant, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
    '00:30',
  );
});

test('converts Nairobi wall-clock dates to UTC timestamps', () => {
  assert.equal(
    dates.dateForKey('2026-12-02', 0).toISOString(),
    '2026-12-01T21:00:00.000Z',
  );
});

test('performs date and month arithmetic using calendar days', () => {
  assert.equal(dates.addDaysToDateKey('2026-12-31', 1), '2027-01-01');
  assert.equal(dates.addMonthsToDateKey('2026-12-18', 1), '2027-01-01');
  assert.equal(dates.daysBetweenDateKeys('2026-12-01', '2026-12-02'), 1);
});

test('hides simulator records when simulation mode is off without hiding real sources', () => {
  const records = [
    { id: 'sim', source: 'simulator' },
    { id: 'manual', source: 'manual' },
    { id: 'device', source: 'device' },
  ];
  assert.deepEqual(dates.recordsForSimulationMode(records, false), records.slice(1));
  assert.deepEqual(dates.recordsForSimulationMode(records, true), records);
});
