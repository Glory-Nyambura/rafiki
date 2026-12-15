export type MetricId = 'steps' | 'heartRate' | 'bloodPressure' | 'stress' | 'sleep' | 'spo2' | 'exercise' | 'weight' | 'height' | 'water' | 'cycle';
export type HealthSource = 'simulator' | 'manual' | 'device';
export type HealthQuality = 'available' | 'unavailable' | 'estimated';

export type HealthRecord = {
  id: string;
  metric: MetricId;
  value: number | null;
  unit: string;
  timestamp: string;
  source: HealthSource;
  quality: HealthQuality;
  userId: string;
  metadata?: Record<string, string | number | boolean>;
};

export function recordsForSimulationMode(records: HealthRecord[], simulationEnabled: boolean): HealthRecord[] {
  return simulationEnabled ? records : records.filter(record => record.source !== 'simulator');
}

export const metricIds: MetricId[] = ['steps', 'heartRate', 'bloodPressure', 'stress', 'sleep', 'spo2', 'exercise', 'weight', 'height', 'water', 'cycle'];
export const primaryMetricIds: MetricId[] = ['steps', 'heartRate', 'bloodPressure', 'stress', 'sleep', 'spo2'];
export const secondaryMetricIds: MetricId[] = ['exercise', 'weight', 'height', 'water', 'cycle'];
export const healthRecordsKey = 'rafiki-health-records-v1';
export const dashboardPrefsKey = 'rafiki-health-dashboard-prefs-v1';
export const selectedDateKey = 'rafiki-health-selected-date-v1';
export const demoUserId = 'demo-user';
export const appTimeZone = import.meta.env.VITE_TIME_ZONE || 'Africa/Nairobi';

const zonedDateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: appTimeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

type ZonedDateParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

function zonedDateParts(date: Date): ZonedDateParts {
  const parts = zonedDateTimeFormatter.formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, Number(part.value)]));
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
    second: values.second,
  };
}

function dateKeyFromParts(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseDateKey(dateKey: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) throw new RangeError(`Invalid date key: ${dateKey}`);
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

export type DashboardPreferences = {
  visible: MetricId[];
  order: MetricId[];
  stepGoal: number;
  calorieGoal: number;
  exerciseMinutesGoal: number;
  waterGoal: number;
  reminders: { water: boolean; exercise: boolean; sleep: boolean; cycle: boolean };
  waterIntervalHours: number;
  exerciseDaysPerWeek: number;
  sleepReminderTime: string;
  cycleReminderDays: number;
  cycleLength: number;
  periodLength: number;
  lastPeriodStart: string;
};

export type PersonalProfile = {
  name: string;
  age: string;
  gender: string;
  bloodType: string;
  allergies: string;
  medicalConditions: string;
  medications: string;
  contactName: string;
  contactPhone: string;
  preferredLanguage: string;
};

export const personalProfileKey = 'rafiki-profile';
export const defaultPersonalProfile: PersonalProfile = {
  name: 'Glory',
  age: '',
  gender: '',
  bloodType: '',
  allergies: '',
  medicalConditions: '',
  medications: '',
  contactName: '',
  contactPhone: '',
  preferredLanguage: 'English',
};

export const defaultDashboardPreferences: DashboardPreferences = {
  visible: [...primaryMetricIds],
  order: [...metricIds],
  stepGoal: 8000,
  calorieGoal: 2200,
  exerciseMinutesGoal: 30,
  waterGoal: 2000,
  reminders: { water: false, exercise: false, sleep: false, cycle: false },
  waterIntervalHours: 2,
  exerciseDaysPerWeek: 3,
  sleepReminderTime: '22:00',
  cycleReminderDays: 2,
  cycleLength: 28,
  periodLength: 5,
  lastPeriodStart: dateKeyFromDate(new Date(Date.now() - 13 * 86400000)),
};

export function dateKeyFromDate(date: Date): string {
  const { year, month, day } = zonedDateParts(date);
  return dateKeyFromParts(year, month, day);
}

export function dateForKey(dateKey: string, hour = 12): Date {
  const { year, month, day } = parseDateKey(dateKey);
  const targetUtc = Date.UTC(year, month - 1, day, hour);
  const represented = zonedDateParts(new Date(targetUtc));
  const representedAsUtc = Date.UTC(
    represented.year,
    represented.month - 1,
    represented.day,
    represented.hour,
    represented.minute,
    represented.second,
  );
  return new Date(targetUtc - (representedAsUtc - targetUtc));
}

export function hourInAppTimeZone(date: Date): number {
  return zonedDateParts(date).hour;
}

export function formatDateInAppTimeZone(date: Date, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(undefined, { ...options, timeZone: appTimeZone }).format(date);
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const { year, month, day } = parseDateKey(dateKey);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return dateKeyFromParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function addMonthsToDateKey(dateKey: string, months: number): string {
  const { year, month } = parseDateKey(dateKey);
  const date = new Date(Date.UTC(year, month - 1 + months, 1));
  return dateKeyFromParts(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
}

export function daysBetweenDateKeys(startDate: string, endDate: string): number {
  const start = parseDateKey(startDate);
  const end = parseDateKey(endDate);
  return (Date.UTC(end.year, end.month - 1, end.day) - Date.UTC(start.year, start.month - 1, start.day)) / 86400000;
}

function record(metric: MetricId, value: number | null, unit: string, dateKey: string, hour: number, metadata: HealthRecord['metadata'] = {}, quality: HealthQuality = 'available'): HealthRecord {
  return {
    id: `${metric}-${dateKey}-${hour}-${Math.random().toString(36).slice(2, 8)}`,
    metric,
    value,
    unit,
    timestamp: dateForKey(dateKey, hour).toISOString(),
    source: 'simulator',
    quality,
    userId: demoUserId,
    ...(Object.keys(metadata).length ? { metadata } : {}),
  };
}

export function seedDemoRecords(today = new Date()): HealthRecord[] {
  const records: HealthRecord[] = [];
  const todayKey = dateKeyFromDate(today);
  const currentHour = hourInAppTimeZone(today);
  for (let daysAgo = 29; daysAgo >= 0; daysAgo--) {
    const dateKey = addDaysToDateKey(todayKey, -daysAgo);
    const { year, month, day } = parseDateKey(dateKey);
    const dayIndex = Math.floor(Date.UTC(year, month - 1, day) / 86400000);
    const steps = 4300 + ((dayIndex * 673) % 6600);
    const sleepMinutes = 372 + ((dayIndex * 37) % 108);
    const deep = Math.round(sleepMinutes * 0.22);
    const rem = Math.round(sleepMinutes * 0.24);
    const light = sleepMinutes - deep - rem;

    const isToday = dateKey === todayKey;
    records.push(record('steps', steps, 'steps', dateKey, isToday ? currentHour : 23, { goalProgress: Math.round(steps / 8000 * 100) }));
    records.push(record('sleep', sleepMinutes, 'minutes', dateKey, 7, { deepMinutes: deep, remMinutes: rem, lightMinutes: light, interruptions: (dayIndex % 3) + 1 }));
    records.push(record('bloodPressure', 112 + (dayIndex % 12), 'mmHg', dateKey, 9, { diastolic: 70 + (dayIndex % 9) }));
    records.push(record('stress', 24 + ((dayIndex * 11) % 55), 'score', dateKey, 8));
    for (const hour of [11, 14, 17, 20]) {
      if (!isToday || hour <= currentHour) records.push(record('stress', 20 + ((dayIndex * 7 + hour * 3) % 65), 'score', dateKey, hour));
    }
    for (const hour of [8, 14, 20]) {
      if (!isToday || hour <= currentHour) records.push(record('spo2', 96 + ((dayIndex + hour) % 4), '%', dateKey, hour));
    }
    for (let hour = 0; hour < 24; hour++) {
      if (hour < 6 || hour === 23 || (isToday && hour > currentHour)) {
        records.push(record('heartRate', null, 'bpm', dateKey, hour, {}, 'unavailable'));
      } else {
        const variation = ((dayIndex * 17 + hour * 13) % 19) - 9;
        const daytimeLift = hour >= 10 && hour <= 17 ? 7 : 0;
        records.push(record('heartRate', 67 + variation + daytimeLift, 'bpm', dateKey, hour));
      }
    }
    for (const hour of [8, 11, 14, 17, 20, 22]) {
      if (!isToday || hour <= currentHour) records.push(record('water', 250 + ((dayIndex + hour) % 2) * 50, 'ml', dateKey, hour));
    }
    if (daysAgo % 2 === 0 && (!isToday || currentHour >= 18)) records.push(record('exercise', 25 + ((dayIndex * 5) % 36), 'minutes', dateKey, 18, { type: ['Walk', 'Run', 'Cycling'][dayIndex % 3], calories: 130 + ((dayIndex * 23) % 240), distanceKm: Number((2.1 + ((dayIndex * 7) % 54) / 10).toFixed(1)) }));
    if (daysAgo % 7 === 0) records.push(record('weight', 67.2 + ((dayIndex * 3) % 16) / 10, 'kg', dateKey, 7));
    if (daysAgo === 29) records.push(record('height', 168, 'cm', dateKey, 7));
  }
  return records;
}

export function loadHealthRecords(seedIfEmpty = true): HealthRecord[] {
  try {
    const stored = localStorage.getItem(healthRecordsKey);
    if (!stored) return seedIfEmpty ? seedDemoRecords() : [];
    const parsed: unknown = JSON.parse(stored);
    if (Array.isArray(parsed) && parsed.every(item => item && typeof item === 'object' && metricIds.includes((item as HealthRecord).metric))) {
      const today = dateKeyFromDate(new Date());
      const currentHour = hourInAppTimeZone(new Date());
      return (parsed as HealthRecord[]).flatMap(item => {
        const timestamp = new Date(item.timestamp);
        if (item.source !== 'simulator' || dateKeyFromDate(timestamp) !== today || hourInAppTimeZone(timestamp) <= currentHour) return [item];
        if (item.metric === 'heartRate') return [{ ...item, value: null, quality: 'unavailable' as const }];
        if (item.metric === 'steps') return [{ ...item, value: item.value === null ? null : Math.round(item.value * Math.min(1, Math.max(0.1, currentHour / 18))), timestamp: dateForKey(today, currentHour).toISOString() }];
        return [];
      });
    }
  } catch { /* Start with fresh demo records if stored data cannot be read. */ }
  return seedIfEmpty ? seedDemoRecords() : [];
}

export function loadDashboardPreferences(): DashboardPreferences {
  try {
    const parsed = JSON.parse(localStorage.getItem(dashboardPrefsKey) || 'null') as Partial<DashboardPreferences> | null;
    if (!parsed) return defaultDashboardPreferences;
    const order = Array.isArray(parsed.order) ? parsed.order.filter((id): id is MetricId => metricIds.includes(id as MetricId)) : [...primaryMetricIds];
    const visible = Array.isArray(parsed.visible) ? parsed.visible.filter((id): id is MetricId => metricIds.includes(id as MetricId)) : [...primaryMetricIds];
    return {
      ...defaultDashboardPreferences,
      ...parsed,
      order: [...new Set([...order, ...metricIds])],
      visible: [...new Set(visible)],
      reminders: { ...defaultDashboardPreferences.reminders, ...parsed.reminders },
    };
  } catch { return defaultDashboardPreferences; }
}

export function saveHealthRecords(records: HealthRecord[]): void {
  localStorage.setItem(healthRecordsKey, JSON.stringify(records));
}

export function saveDashboardPreferences(preferences: DashboardPreferences): void {
  localStorage.setItem(dashboardPrefsKey, JSON.stringify(preferences));
}

export function createHealthRecord(metric: MetricId, value: number | null, unit: string, timestamp = new Date(), metadata: HealthRecord['metadata'] = {}, source: HealthSource = 'manual'): HealthRecord {
  return {
    id: `${metric}-${timestamp.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
    metric,
    value,
    unit,
    timestamp: timestamp.toISOString(),
    source,
    quality: value === null ? 'unavailable' : 'available',
    userId: demoUserId,
    ...(Object.keys(metadata).length ? { metadata } : {}),
  };
}
