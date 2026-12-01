import { useState, type ComponentType } from 'react';
import {
  Activity, ArrowLeft, ArrowRight, Bell, CalendarDays, Check, ChevronDown, ChevronUp,
  Droplets, Footprints, HeartPulse, Moon, Plus, Settings2, ShieldCheck, Sparkles,
  Timer, Weight, Wind, X,
} from 'lucide-react';
import {
  createHealthRecord, dateForKey, dateKeyFromDate, defaultDashboardPreferences,
  primaryMetricIds, secondaryMetricIds, type DashboardPreferences, type HealthSource,
  type HealthRecord, type MetricId,
} from '../services/health-data';

type IconType = ComponentType<{ size?: number; className?: string }>;
type TimeRange = 'day' | 'week' | 'month';
export type DashboardTheme = 'rafiki' | 'ocean' | 'rose';
type DashboardProps = {
  records: HealthRecord[];
  deviceRecords: HealthRecord[];
  pairedDevices: Array<{id: string; name: string; lastSyncAt?: number; revokedAt?: number}>;
  onRevokeDevice: (deviceRecordId: string) => void;
  setRecords: (records: HealthRecord[] | ((current: HealthRecord[]) => HealthRecord[])) => void;
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  preferences: DashboardPreferences;
  setPreferences: (preferences: DashboardPreferences | ((current: DashboardPreferences) => DashboardPreferences)) => void;
  simulationEnabled: boolean;
  cloudStatus: 'idle' | 'loading' | 'ready' | 'error';
  signedIn: boolean;
};

const metricConfig: Record<MetricId, { label: string; short: string; icon: IconType; color: string; unit: string }> = {
  steps: { label: 'Steps', short: 'STEPS', icon: Footprints, color: 'color-mix(in srgb, var(--ui-accent) 45%, #58d98b)', unit: 'steps' },
  heartRate: { label: 'Heart rate', short: 'HEART RATE', icon: HeartPulse, color: 'var(--ui-accent)', unit: 'bpm' },
  bloodPressure: { label: 'Blood pressure', short: 'BLOOD PRESSURE', icon: Activity, color: 'color-mix(in srgb, var(--ui-accent) 45%, #e5b35e)', unit: 'mmHg' },
  stress: { label: 'Stress', short: 'STRESS LEVEL', icon: Wind, color: 'color-mix(in srgb, var(--ui-accent) 45%, #67b7e8)', unit: 'score' },
  sleep: { label: 'Sleep', short: 'SLEEP', icon: Moon, color: 'color-mix(in srgb, var(--ui-accent) 45%, #b3a5f4)', unit: 'hours' },
  spo2: { label: 'Blood oxygen', short: 'BLOOD OXYGEN', icon: Sparkles, color: 'color-mix(in srgb, var(--ui-accent) 45%, #78cfc2)', unit: '%' },
  exercise: { label: 'Exercise', short: 'EXERCISE', icon: Timer, color: 'color-mix(in srgb, var(--ui-accent) 45%, #f39b67)', unit: 'minutes' },
  weight: { label: 'Weight', short: 'WEIGHT', icon: Weight, color: 'color-mix(in srgb, var(--ui-accent) 45%, #d99fc8)', unit: 'kg' },
  height: { label: 'Height', short: 'HEIGHT', icon: Activity, color: 'color-mix(in srgb, var(--ui-accent) 45%, #8eb5dc)', unit: 'cm' },
  water: { label: 'Water intake', short: 'WATER INTAKE', icon: Droplets, color: 'color-mix(in srgb, var(--ui-accent) 45%, #69b7ec)', unit: 'ml' },
  cycle: { label: 'Cycle tracking', short: 'CYCLE', icon: CalendarDays, color: 'color-mix(in srgb, var(--ui-accent) 45%, #f18ba8)', unit: 'day' },
};

function datesEndingAt(endDate: string, count: number): string[] {
  const end = dateForKey(endDate);
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(end);
    date.setDate(end.getDate() - (count - index - 1));
    return dateKeyFromDate(date);
  });
}

function recordsForDate(records: HealthRecord[], metric: MetricId, date: string): HealthRecord[] {
  return records.filter(item => item.metric === metric && dateKeyFromDate(new Date(item.timestamp)) === date);
}

function estimatedCycleDay(date: string, preferences: DashboardPreferences): number {
  const start = dateForKey(preferences.lastPeriodStart);
  const selected = dateForKey(date);
  const elapsed = Math.floor((selected.getTime() - start.getTime()) / 86400000);
  return ((elapsed % preferences.cycleLength) + preferences.cycleLength) % preferences.cycleLength + 1;
}

function latestAvailable(items: HealthRecord[]): HealthRecord | undefined {
  return [...items].filter(item => item.quality === 'available' && item.value !== null).sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];
}

function preferredHeartRateRecord(items: HealthRecord[]): HealthRecord | undefined {
  return latestAvailable(items.filter(item => item.source === 'device')) ?? latestAvailable(items);
}

function sourceLabel(source: HealthSource): string {
  if (source === 'device') return 'GS77 device';
  if (source === 'simulator') return 'Simulated';
  return 'Manual';
}

function sourceCssVariable(source: HealthSource): string {
  return `var(--ui-source-${source})`;
}

function dayRecord(records: HealthRecord[], metric: MetricId, date: string): HealthRecord | undefined {
  const items = recordsForDate(records, metric, date);
  return metric === 'heartRate' ? preferredHeartRateRecord(items) : latestAvailable(items);
}

function dayValue(records: HealthRecord[], metric: MetricId, date: string): number | null {
  const items = recordsForDate(records, metric, date);
  if (metric === 'water') return items.reduce((sum, item) => sum + (item.value || 0), 0) || null;
  if (metric === 'exercise') return items.reduce((sum, item) => sum + (item.value || 0), 0) || null;
  return dayRecord(records, metric, date)?.value ?? null;
}

function formatValue(metric: MetricId, value: number | null): string {
  if (value === null) return 'No reading';
  if (metric === 'steps') return Math.round(value).toLocaleString();
  if (metric === 'heartRate') return `${Math.round(value)} bpm`;
  if (metric === 'sleep') return `${Math.floor(value / 60)}h ${String(Math.round(value % 60)).padStart(2, '0')}m`;
  if (metric === 'water') return value >= 1000 ? `${(value / 1000).toFixed(1)} L` : `${Math.round(value)} ml`;
  if (metric === 'exercise') return `${Math.round(value)} min`;
  if (metric === 'stress') return `${Math.round(value)} / 100`;
  if (metric === 'bloodPressure') return `${Math.round(value)} systolic`;
  if (metric === 'spo2') return `${Math.round(value)}%`;
  return `${Number(value.toFixed(1))} ${metricConfig[metric].unit}`;
}

function ChartBars({ values, color, label, dense = false }: { values: { label: string; value: number | null; detail: string; source?: HealthSource }[]; color: string; label: string; dense?: boolean }) {
  const max = Math.max(...values.map(item => item.value || 0), 1);
  return <div className={`health-bars ${dense ? 'health-bars-dense' : ''}`} role="img" aria-label={label}>
    {values.map((item, index) => <div className="health-bar-column" key={`${item.label}-${index}`}>
      <div className="health-bar-track"><span style={{ height: item.value === null ? '0%' : `${Math.max(3, (item.value / max) * 100)}%`, background: item.source ? sourceCssVariable(item.source) : color }} title={`${item.label}: ${item.detail}${item.source ? ` · ${sourceLabel(item.source)}` : ''}`} /></div>
      <span className="health-bar-label">{item.label}</span>
    </div>)}
  </div>;
}

function HeartRateChart({ items }: { items: HealthRecord[] }) {
  const byHour = Array.from({ length: 24 }, (_, hour) => {
    const hourItems = items.filter(item => new Date(item.timestamp).getHours() === hour);
    return preferredHeartRateRecord(hourItems);
  });
  const plot = { left: 34, right: 690, top: 14, bottom: 166 };
  const y = (value: number) => plot.bottom - ((value - 40) / 140) * (plot.bottom - plot.top);
  const x = (hour: number) => plot.left + (hour / 23) * (plot.right - plot.left);
  const sources: HealthSource[] = ['device', 'manual', 'simulator'];
  const paths = sources.flatMap(source => {
    const sourcePaths: string[] = [];
    let segment: string[] = [];
    byHour.forEach((item, hour) => {
      if (!item || item.source !== source || item.quality !== 'available' || item.value === null) {
        if (segment.length) sourcePaths.push(segment.join(' '));
        segment = [];
      } else segment.push(`${x(hour)},${y(item.value)}`);
    });
    if (segment.length) sourcePaths.push(segment.join(' '));
    return sourcePaths.map(path => ({ path, source }));
  });
  const available = byHour.filter((item): item is HealthRecord => Boolean(item && item.quality === 'available' && item.value !== null)).map(item => item.value as number);
  const minimum = available.length ? Math.min(...available) : null;
  const maximum = available.length ? Math.max(...available) : null;
  const average = available.length ? Math.round(available.reduce((sum, value) => sum + value, 0) / available.length) : null;

  return <>
    <div className="heart-chart-wrap">
      <svg className="heart-chart" viewBox="0 0 720 202" role="img" aria-label="Hourly heart rate, with gaps where sensor readings are unavailable">
        {[40, 80, 120, 160].map(value => <g key={value}><line x1={plot.left} x2={plot.right} y1={y(value)} y2={y(value)} className="chart-gridline" /><text x="3" y={y(value) + 4} className="chart-axis-label">{value}</text></g>)}
        {paths.map(({ path, source }, index) => <polyline key={`${source}-${index}`} points={path} fill="none" stroke={sourceCssVariable(source)} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />)}
        {byHour.map((item, hour) => item?.quality === 'available' && item.value !== null ? <circle key={item.id} cx={x(hour)} cy={y(item.value)} r="3" fill={sourceCssVariable(item.source)}><title>{`${String(hour).padStart(2, '0')}:00 · ${item.value} ${item.unit} · ${sourceLabel(item.source)}`}</title></circle> : null)}
        {[0, 4, 8, 12, 16, 20, 23].map(hour => <text key={hour} x={x(hour)} y="190" textAnchor="middle" className="chart-axis-label">{String(hour).padStart(2, '0')}:00</text>)}
      </svg>
    </div>
    <div className="chart-legend"><span><i className="legend-source device" /> GS77 device</span><span><i className="legend-source manual" /> Manual</span><span><i className="legend-source simulator" /> Simulated</span><span><i className="legend-gap" /> No sensor data</span></div>
    <div className="heart-summary"><div><span>LOWEST</span><strong>{minimum === null ? '—' : `${minimum} bpm`}</strong></div><div><span>AVERAGE</span><strong>{average === null ? '—' : `${average} bpm`}</strong></div><div><span>HIGHEST</span><strong>{maximum === null ? '—' : `${maximum} bpm`}</strong></div></div>
  </>;
}

function MetricSparkline({ values, metric, color, sources }: { values: number[]; metric: MetricId; color: string; sources?: HealthSource[] }) {
  if (!values.length) return <span className="metric-no-trend">No trend yet</span>;
  const maximum = Math.max(...values);
  const minimum = Math.min(...values);
  const spread = maximum - minimum || 1;
  const points = values.map((value, index) => `${values.length === 1 ? 70 : (index / (values.length - 1)) * 140},${27 - ((value - minimum) / spread) * 21}`).join(' ');
  const useBars = ['steps', 'sleep', 'exercise', 'water'].includes(metric);
  return <svg className="metric-sparkline" viewBox="0 0 140 32" preserveAspectRatio="none" role="img" aria-label={`${metricConfig[metric].label} recent trend`}>
    <line x1="0" x2="140" y1="29" y2="29" className="metric-sparkline-baseline" />
    {useBars ? values.map((value, index) => { const height = 4 + ((value - minimum) / spread) * 19; const x = 4 + index * (132 / Math.max(1, values.length)); return <rect key={index} x={x} y={28 - height} width="5" height={height} rx="2" fill={color}><title>{value}</title></rect>; }) : <><polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />{sources?.map((source, index) => { const x = values.length === 1 ? 70 : (index / (values.length - 1)) * 140; const y = 27 - ((values[index] - minimum) / spread) * 21; return <circle key={`${source}-${index}`} cx={x} cy={y} r="2" fill={sourceCssVariable(source)}><title>{`${values[index]} bpm · ${sourceLabel(source)}`}</title></circle>; })}</>}
  </svg>;
}

function MetricCard({ metric, records, date, goal, onOpen, compact = false, displayOverride, noteOverride }: { metric: MetricId; records: HealthRecord[]; date: string; goal: number; onOpen: () => void; compact?: boolean; displayOverride?: string; noteOverride?: string }) {
  const config = metricConfig[metric];
  const Icon = config.icon;
  const dateRecords = recordsForDate(records, metric, date);
  const record = metric === 'heartRate' ? preferredHeartRateRecord(dateRecords) : latestAvailable(dateRecords);
  const value = metric === 'heartRate' ? record?.value ?? null : dayValue(records, metric, date);
  const isMissing = value === null && !displayOverride;
  const displayValue = displayOverride || (metric === 'steps' && value !== null ? `${formatValue(metric, value)} steps` : metric === 'bloodPressure' && record?.metadata?.diastolic !== undefined && value !== null ? `${Math.round(value)} / ${record.metadata.diastolic} mmHg` : formatValue(metric, value));
  const progress = (metric === 'steps' || metric === 'water') && value !== null ? Math.min(100, (value / goal) * 100) : null;
  const note = isMissing ? 'No data recorded' : `${record ? sourceLabel(record.source) : 'Recorded'}${record ? ` · ${new Date(record.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}`;
  const trendRecords = metric === 'heartRate'
    ? [...dateRecords].filter(item => item.quality === 'available' && item.value !== null).sort((a, b) => a.timestamp.localeCompare(b.timestamp)).slice(-12)
    : [];
  const trendValues = metric === 'heartRate'
    ? trendRecords.map(item => item.value as number)
    : datesEndingAt(date, 7).map(day => dayValue(records, metric, day)).filter((item): item is number => item !== null);
  const cardNote = noteOverride || (progress !== null ? `${Math.round((value || 0) / goal * 100)}% of ${goal.toLocaleString()} ${metric === 'steps' ? 'step' : 'ml'} goal` : note);

  return <button className={`metric-card ${compact ? 'metric-card-compact' : ''}`} onClick={onOpen} style={{ '--metric-accent': config.color } as React.CSSProperties}>
    <span className="metric-card-main"><span className="metric-icon"><Icon size={21} /></span><span className="metric-card-copy"><span className="metric-card-heading">{config.label}<ArrowRight size={14} className="metric-open-icon" /></span><small>{cardNote}</small></span><strong className={`metric-card-value ${isMissing ? 'metric-no-data' : ''}`}>{displayValue}</strong></span>
    <span className="metric-card-trend"><MetricSparkline values={trendValues} metric={metric} color={config.color} sources={metric === 'heartRate' ? trendRecords.map(item => item.source) : undefined} />{progress !== null && <span className="metric-progress-wrap"><span className="metric-progress"><i style={{ width: `${progress}%` }} /></span><small>{Math.round(progress)}%</small></span>}</span>
  </button>;
}

function HealthDashboard({ records, deviceRecords, pairedDevices, onRevokeDevice, setRecords, selectedDate, setSelectedDate, preferences, setPreferences, simulationEnabled, cloudStatus, signedIn }: DashboardProps) {
  const [detailMetric, setDetailMetric] = useState<MetricId | null>(null);
  const [range, setRange] = useState<TimeRange>('week');
  const [showManage, setShowManage] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => dateForKey(selectedDate));
  const dashboardRecords = [
    ...(simulationEnabled ? records : records.filter(record => record.source !== 'simulator')),
    ...deviceRecords,
  ];
  const today = dateKeyFromDate(new Date());
  const selectedIsToday = selectedDate === today;
  const selectedDateLabel = dateForKey(selectedDate).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const primaryVisible = preferences.order.filter(metric => primaryMetricIds.includes(metric) && preferences.visible.includes(metric));
  const secondaryVisible = preferences.order.filter(metric => secondaryMetricIds.includes(metric) && preferences.visible.includes(metric));
  const weekDates = datesEndingAt(selectedDate, 7);
  const rangeDates = range === 'day' ? [selectedDate] : datesEndingAt(selectedDate, range === 'week' ? 7 : 30);
  const cycleDay = estimatedCycleDay(selectedDate, preferences);
  const cycleStart = dateForKey(preferences.lastPeriodStart);
  const selectedCycleDate = dateForKey(selectedDate);
  const cyclesElapsed = Math.max(0, Math.floor((selectedCycleDate.getTime() - cycleStart.getTime()) / (preferences.cycleLength * 86400000)));
  const estimatedNextPeriod = new Date(cycleStart);
  estimatedNextPeriod.setDate(cycleStart.getDate() + (cyclesElapsed + 1) * preferences.cycleLength);

  function addReading(metric: MetricId, value: number, unit: string, metadata: HealthRecord['metadata'] = {}) {
    const newRecord = createHealthRecord(metric, value, unit, dateForKey(selectedDate, new Date().getHours()), metadata);
    setRecords(current => [...current, newRecord]);
  }

  function recordPeriodStart() {
    const newRecord = createHealthRecord('cycle', 1, 'day', dateForKey(selectedDate), { event: 'period-start' }, 'manual');
    setRecords(current => [...current, newRecord]);
    setPreferences(current => ({ ...current, lastPeriodStart: selectedDate }));
  }

  function moveMetric(metric: MetricId, direction: -1 | 1) {
    setPreferences(current => {
      const order = [...current.order];
      const index = order.indexOf(metric);
      const target = Math.max(0, Math.min(order.length - 1, index + direction));
      [order[index], order[target]] = [order[target], order[index]];
      return { ...current, order };
    });
  }

  function toggleVisible(metric: MetricId) {
    setPreferences(current => ({ ...current, visible: current.visible.includes(metric) ? current.visible.filter(id => id !== metric) : [...current.visible, metric] }));
  }

  function calendarControl() {
    const firstDay = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
    const daysInMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0).getDate();
    const cells = [...Array(firstDay.getDay()).fill(null), ...Array.from({ length: daysInMonth }, (_, index) => index + 1)];
    const datesWithRecords = new Set(dashboardRecords.map(record => dateKeyFromDate(new Date(record.timestamp))));
    return <div className="calendar-popover-wrap"><button className="health-calendar-control" title="Choose a date across all health metrics" aria-label="Open health history calendar" aria-expanded={showCalendar} onClick={() => { setCalendarMonth(dateForKey(selectedDate)); setShowCalendar(value => !value); }}><CalendarDays size={16} /><span>{dateForKey(selectedDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span></button>{showCalendar && <div className="health-calendar-popover" role="dialog" aria-label="Health history calendar"><div className="health-calendar-heading"><button aria-label="Previous month" onClick={() => setCalendarMonth(date => new Date(date.getFullYear(), date.getMonth() - 1, 1))}><ArrowLeft size={14} /></button><strong>{calendarMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong><button aria-label="Next month" disabled={new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1) > new Date(new Date().getFullYear(), new Date().getMonth(), 1)} onClick={() => setCalendarMonth(date => new Date(date.getFullYear(), date.getMonth() + 1, 1))}><ArrowRight size={14} /></button></div><div className="health-calendar-grid">{['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(day => <span className="calendar-weekday" key={day}>{day}</span>)}{cells.map((day, index) => { if (!day) return <span className="calendar-empty-cell" key={`empty-${index}`} />; const date = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), day); const key = dateKeyFromDate(date); const hasRecords = datesWithRecords.has(key); const future = date > new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()); return <button key={key} className={`calendar-day ${key === selectedDate ? 'selected' : ''} ${hasRecords ? 'has-records' : ''}`} disabled={future} aria-label={`${date.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}${hasRecords ? ', records available' : ', no records'}`} title={hasRecords ? 'Records available' : 'No records'} onClick={() => { setSelectedDate(key); setShowCalendar(false); }}>{day}{hasRecords && <i />}</button>; })}</div><div className="calendar-key"><span><i /> Records available</span><span>No mark · No records</span></div></div>}</div>;
  }

  function dateAndRangeControls(showRanges = true) {
    return <div className="health-date-controls">{calendarControl()}{showRanges && <div className="health-range-tabs" role="group" aria-label="Historical range">{(['week', 'month'] as TimeRange[]).map(option => <button key={option} className={range === option ? 'selected' : ''} onClick={() => setRange(option)}>{option[0].toUpperCase() + option.slice(1)}</button>)}</div>}</div>;
  }

  if (detailMetric) {
    const config = metricConfig[detailMetric];
    const Icon = config.icon;
    const scopedRecords = dashboardRecords.filter(record => record.metric === detailMetric && rangeDates.includes(dateKeyFromDate(new Date(record.timestamp))));
    const chartValues = range === 'day' && ['stress', 'spo2', 'water', 'exercise', 'bloodPressure', 'weight', 'height'].includes(detailMetric)
      ? (() => {
        const samples = recordsForDate(dashboardRecords, detailMetric, selectedDate).filter(item => item.quality === 'available' && item.value !== null).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
        let waterTotal = 0;
        return samples.map(item => {
          if (detailMetric === 'water') waterTotal += item.value || 0;
          const value = detailMetric === 'water' ? waterTotal : item.value;
          const label = new Date(item.timestamp).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
          const detail = detailMetric === 'bloodPressure' && item.metadata?.diastolic !== undefined
            ? `${item.value} / ${item.metadata.diastolic} mmHg`
            : detailMetric === 'water' ? `${waterTotal} ml total` : formatValue(detailMetric, value);
          return { label, value, detail };
        });
      })()
      : rangeDates.map(date => {
        const selectedRecord = detailMetric === 'heartRate' ? dayRecord(dashboardRecords, detailMetric, date) : undefined;
        const dateValue = detailMetric === 'cycle' ? estimatedCycleDay(date, preferences) : selectedRecord?.value ?? dayValue(dashboardRecords, detailMetric, date);
        const label = range === 'day' ? `${String(dateForKey(date).getHours()).padStart(2, '0')}:00` : dateForKey(date).toLocaleDateString(undefined, { weekday: range === 'week' ? 'short' : undefined, day: range === 'month' ? 'numeric' : undefined });
        const detail = dateValue === null ? 'No reading' : formatValue(detailMetric, dateValue);
        return { label, value: dateValue, detail, ...(selectedRecord ? { source: selectedRecord.source } : {}) };
      });
    const availableValues = detailMetric === 'heartRate' && range !== 'day'
      ? chartValues.filter(item => item.value !== null).map(item => item.value as number)
      : detailMetric === 'cycle' || detailMetric === 'steps' || detailMetric === 'water' || detailMetric === 'exercise'
        ? range === 'day' && detailMetric !== 'cycle'
          ? [dayValue(dashboardRecords, detailMetric, selectedDate)].filter((value): value is number => value !== null)
          : chartValues.filter(item => item.value !== null).map(item => item.value as number)
        : scopedRecords.filter(record => record.quality === 'available' && record.value !== null).map(record => record.value as number);
    const aggregate = detailMetric === 'water' || detailMetric === 'exercise' || detailMetric === 'steps'
      ? availableValues.length ? availableValues.reduce((sum, value) => sum + value, 0) : null
      : availableValues.length ? availableValues.reduce((sum, value) => sum + value, 0) / availableValues.length : null;
    const averageValue = availableValues.length ? availableValues.reduce((sum, value) => sum + value, 0) / availableValues.length : null;
    const detailValues = range === 'day' && detailMetric === 'heartRate'
      ? null
      : chartValues;
    const lastRecord = detailMetric === 'heartRate' ? preferredHeartRateRecord(scopedRecords) : latestAvailable(scopedRecords);
    const lastRecordSource = lastRecord ? sourceLabel(lastRecord.source) : 'No records for this period';
    const periodCaption = range === 'day' ? selectedDateLabel : `${range === 'week' ? '7 days' : '30 days'} ending ${dateForKey(selectedDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;

    return <div className="health-page">
      <div className="health-page-heading"><div><button className="health-back-button" onClick={() => setDetailMetric(null)}><ArrowLeft size={15} /> Health dashboard</button><div className="health-title-row"><span className="health-title-icon" style={{ color: config.color }}><Icon size={19} /></span><div><div className="eyebrow">METRIC DETAILS</div><h1>{config.label}</h1></div></div><p>{periodCaption} · {detailMetric === 'cycle' ? 'Estimate' : lastRecordSource}</p></div>{dateAndRangeControls()}</div>
      <div className="metric-detail-grid">
        <section className="health-panel metric-detail-main"><div className="health-panel-header"><div><span className="eyebrow">{range.toUpperCase()} SUMMARY</span><h2>{config.label} trend</h2></div><span className="metric-source-badge"><i /> {detailMetric === 'cycle' ? 'ESTIMATE' : lastRecord ? sourceLabel(lastRecord.source).toUpperCase() : 'NO DATA'}</span></div>
          {range === 'day' && detailMetric === 'heartRate' ? <HeartRateChart items={scopedRecords} /> : <>
            <div className="detail-current-reading"><strong>{detailMetric === 'cycle' ? `Cycle day ${cycleDay}` : detailMetric === 'bloodPressure' && lastRecord?.metadata?.diastolic !== undefined ? `${lastRecord.value} / ${lastRecord.metadata.diastolic} mmHg` : formatValue(detailMetric, aggregate === null ? null : detailMetric === 'steps' || detailMetric === 'water' || detailMetric === 'exercise' ? aggregate : Number(aggregate.toFixed(1)))}</strong><span>{detailMetric === 'cycle' ? `Next period estimated ${estimatedNextPeriod.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : range === 'day' ? 'Recorded value' : detailMetric === 'steps' || detailMetric === 'water' || detailMetric === 'exercise' ? 'Period total' : 'Period average'}</span></div>
            <ChartBars values={detailValues || []} color={config.color} label={`${config.label} ${range} chart`} dense={range === 'month'} />
            {range === 'day' && detailMetric === 'sleep' && <SleepStages items={recordsForDate(dashboardRecords, 'sleep', selectedDate)} />}
          </>}
          {detailMetric === 'heartRate' && range !== 'day' && <div className="chart-legend"><span><i className="legend-source device" /> GS77 device</span><span><i className="legend-source manual" /> Manual</span><span><i className="legend-source simulator" /> Simulated</span></div>}
          {!(range === 'day' && detailMetric === 'heartRate') && <div className="detail-stat-row"><div><span>MINIMUM</span><strong>{availableValues.length ? formatValue(detailMetric, Math.min(...availableValues)) : '—'}</strong></div><div><span>MAXIMUM</span><strong>{availableValues.length ? formatValue(detailMetric, Math.max(...availableValues)) : '—'}</strong></div><div><span>AVERAGE</span><strong>{averageValue === null ? '—' : formatValue(detailMetric, Number(averageValue.toFixed(1)))}</strong></div></div>}
          {scopedRecords.some(item => item.quality === 'unavailable') && <p className="availability-note"><i /> Gaps indicate unavailable sensor readings, not zero values.</p>}
        </section>
        <aside className="health-panel detail-context"><span className="eyebrow">ABOUT THIS READING</span><h2>{detailMetric === 'stress' ? 'A wellness indicator' : detailMetric === 'sleep' ? 'Rest and recovery' : 'Your personal record'}</h2><p>{detailMetric === 'stress' ? 'Stress scores are simulated trend indicators and are not clinical measurements or diagnoses.' : detailMetric === 'cycle' ? 'Cycle dates and next-period timing are estimates based only on the information you enter.' : detailMetric === 'sleep' ? 'Sleep duration and stage breakdowns are illustrative simulator data, not a medical assessment.' : 'Values shown are prototype records. Simulated readings are clearly marked and should not be used for medical decisions.'}</p>
          {detailMetric === 'weight' || detailMetric === 'height' ? <MetricEntry metric={detailMetric} onSave={value => addReading(detailMetric, value, config.unit)} /> : null}
          {detailMetric === 'water' ? <div className="water-actions"><button onClick={() => addReading('water', 250, 'ml')}><Plus size={14} /> 250 ml</button><button onClick={() => addReading('water', 500, 'ml')}><Plus size={14} /> 500 ml</button></div> : null}
          {detailMetric === 'bloodPressure' ? <BloodPressureEntry onSave={(systolic, diastolic) => addReading('bloodPressure', systolic, 'mmHg', { diastolic })} /> : null}
          {detailMetric === 'exercise' && <div className="exercise-history-list"><strong>Activity records</strong>{scopedRecords.filter(item => item.quality === 'available').sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 8).map(item => <div key={item.id}><span>{new Date(item.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · {item.metadata?.type || 'Activity'}</span><small>{item.value} min · {item.metadata?.calories || '—'} kcal · {item.metadata?.distanceKm || '—'} km</small></div>)}{!scopedRecords.length && <small>No exercise recorded for this period.</small>}</div>}
          {detailMetric === 'cycle' && <><button className="record-period-button" onClick={recordPeriodStart}><CalendarDays size={14} /> Record period started on this date</button><div className="period-history"><strong>Recorded period starts</strong>{dashboardRecords.filter(item => item.metric === 'cycle' && item.metadata?.event === 'period-start').sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 5).map(item => <span key={item.id}>{new Date(item.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>)}{!dashboardRecords.some(item => item.metric === 'cycle' && item.metadata?.event === 'period-start') && <small>No period starts recorded yet.</small>}</div><p className="estimate-explanation">Prediction uses your entered cycle length and recorded period starts. Timing can vary; this is an estimate, not medical advice.</p></>}
        </aside>
      </div>
    </div>;
  }

  const currentHeartRecord = preferredHeartRateRecord(recordsForDate(dashboardRecords, 'heartRate', selectedDate));
  const heartRateItems = recordsForDate(dashboardRecords, 'heartRate', selectedDate);
  const sleepRecord = latestAvailable(recordsForDate(dashboardRecords, 'sleep', selectedDate));
  const recentDeviceRecords = [...deviceRecords].filter(record => record.metric === 'heartRate' && record.quality === 'available').sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 5);
  const latestDeviceRecord = recentDeviceRecords[0];
  const stepBars = weekDates.map(date => ({ label: dateForKey(date).toLocaleDateString(undefined, { weekday: 'short' }), value: dayValue(dashboardRecords, 'steps', date), detail: formatValue('steps', dayValue(dashboardRecords, 'steps', date)) }));
  const sleepBars = weekDates.map(date => ({ label: dateForKey(date).toLocaleDateString(undefined, { weekday: 'short' }), value: dayValue(dashboardRecords, 'sleep', date), detail: formatValue('sleep', dayValue(dashboardRecords, 'sleep', date)) }));
  return <div className="health-page">
    <div className="health-page-heading"><div><div className="eyebrow">RAFIKI HEALTH</div><h1>Good morning, Glory.</h1><p>{selectedDateLabel}{selectedIsToday ? ' · Today' : ' · Historical view'} <span className="health-simulated-label"><i /> SIMULATION MODE {simulationEnabled ? 'ON' : 'OFF'}</span></p></div><div className="health-heading-actions">{dateAndRangeControls(false)}<button className="health-customize-button" onClick={() => setShowManage(true)}><Settings2 size={15} /> Customize</button></div></div>
    <section className="health-summary-strip" aria-live="polite"><div><span className="summary-indicator"><HeartPulse size={16} /></span><span><strong>Physical watch · Utarudi GS77</strong><small>{latestDeviceRecord ? `Latest: ${latestDeviceRecord.value} bpm · ${new Date(latestDeviceRecord.timestamp).toLocaleString()} · Bluetooth device reading` : cloudStatus === 'loading' ? 'Loading your private device readings…' : cloudStatus === 'error' ? 'Cloud sync is unavailable; your device records are not shown.' : !signedIn ? 'Sign in to check private cloud readings. Demo records remain separate.' : 'No physical device readings have been uploaded yet.'}</small>{recentDeviceRecords.length > 1 && <small>Recent actual readings: {recentDeviceRecords.slice(0, 4).map(record => `${record.value} bpm · ${new Date(record.timestamp).toLocaleTimeString()}`).join(' · ')}</small>}</span></div>{pairedDevices.length ? <span className="health-record-count">{pairedDevices.filter(device => !device.revokedAt).map(device => <span key={device.id}>{device.name} · Paired{device.lastSyncAt ? ` · last sync ${new Date(device.lastSyncAt).toLocaleString()}` : ' · awaiting sync'} <button className="text-button" onClick={() => onRevokeDevice(device.id)}>Revoke</button></span>)}</span> : <span className="health-record-count">No paired Android device</span>}</section>
    <div className="health-summary-strip"><div><span className="summary-indicator"><ShieldCheck size={16} /></span><span><strong>All metrics are for wellness tracking</strong><small>Simulated readings are examples, not medical measurements.</small></span></div><span className="health-record-count">{dashboardRecords.filter(record => dateKeyFromDate(new Date(record.timestamp)) === selectedDate).length} records on this date</span></div>

    <section className="health-section"><div className="health-section-heading"><div><span className="eyebrow">AT A GLANCE</span><h2>Primary health metrics</h2></div><span className="section-side-note">Select a metric to explore history</span></div>
      {primaryVisible.length ? <div className="metric-card-grid">{primaryVisible.map(metric => <MetricCard key={metric} metric={metric} records={dashboardRecords} date={selectedDate} goal={preferences.stepGoal} onOpen={() => { setDetailMetric(metric); setRange('week'); }} />)}</div> : <EmptyMetrics onManage={() => setShowManage(true)} />}
    </section>

    <div className="health-visual-grid">
      <section className="health-panel heart-panel"><div className="health-panel-header"><div><span className="eyebrow">FULL-DAY TREND</span><h2><HeartPulse size={17} /> Heart rate</h2></div><button className="health-link-button" onClick={() => { setDetailMetric('heartRate'); setRange('week'); }}>Details <ArrowRight size={14} /></button></div>
        {currentHeartRecord && selectedIsToday ? <div className={`current-reading-note source-${currentHeartRecord.source}`}><i /> Latest {sourceLabel(currentHeartRecord.source)} reading <strong>{currentHeartRecord.value} {currentHeartRecord.unit}</strong>{currentHeartRecord.source === 'simulator' && currentHeartRecord.metadata?.activity ? <span>· {currentHeartRecord.metadata.activity}</span> : null}</div> : null}
        {heartRateItems.some(item => item.quality === 'available') ? <HeartRateChart items={heartRateItems} /> : <div className="chart-empty"><HeartPulse size={20} /><strong>No heart-rate readings</strong><span>No sensor data was recorded for this date.</span></div>}
      </section>
      <section className="health-panel steps-panel"><div className="health-panel-header"><div><span className="eyebrow">LAST 7 DAYS</span><h2><Footprints size={17} /> Steps</h2></div><button className="health-link-button" onClick={() => { setDetailMetric('steps'); setRange('week'); }}>Details <ArrowRight size={14} /></button></div>
        <div className="mini-chart-total"><strong>{formatValue('steps', dayValue(dashboardRecords, 'steps', selectedDate))}</strong><span>steps on {selectedIsToday ? 'today' : dateForKey(selectedDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span></div><ChartBars values={stepBars} color={metricConfig.steps.color} label="Steps for the last seven days" />
      </section>
    </div>

    <div className="health-visual-grid health-visual-grid-lower">
      <section className="health-panel sleep-panel"><div className="health-panel-header"><div><span className="eyebrow">SLEEP PATTERN</span><h2><Moon size={17} /> Sleep</h2></div><button className="health-link-button" onClick={() => { setDetailMetric('sleep'); setRange('week'); }}>Details <ArrowRight size={14} /></button></div>
        <div className="mini-chart-total"><strong>{sleepRecord ? formatValue('sleep', sleepRecord.value) : 'No data'}</strong><span>duration</span></div><ChartBars values={sleepBars} color={metricConfig.sleep.color} label="Sleep duration for the last seven days" />{sleepRecord && <SleepStages items={recordsForDate(dashboardRecords, 'sleep', selectedDate)} />}
      </section>
      <section className="health-panel stress-panel"><div className="health-panel-header"><div><span className="eyebrow">WELLNESS TREND</span><h2><Wind size={17} /> Stress level</h2></div><button className="health-link-button" onClick={() => { setDetailMetric('stress'); setRange('week'); }}>Details <ArrowRight size={14} /></button></div>
        <ChartBars values={weekDates.map(date => ({ label: dateForKey(date).toLocaleDateString(undefined, { weekday: 'short' }), value: dayValue(dashboardRecords, 'stress', date), detail: formatValue('stress', dayValue(dashboardRecords, 'stress', date)) }))} color={metricConfig.stress.color} label="Stress indicator for the last seven days" /><p className="chart-footnote">A simulated trend indicator, not a clinical score.</p>
      </section>
    </div>

    <section className="health-section wellness-section"><div className="health-section-heading"><div><span className="eyebrow">PERSONAL TRACKING</span><h2>Wellness and more</h2></div><button className="health-link-button" onClick={() => setShowSettings(true)}><Bell size={14} /> Goals & reminders</button></div>
      {secondaryVisible.length ? <div className="metric-card-grid secondary-metric-grid">{secondaryVisible.map(metric => <MetricCard key={metric} metric={metric} records={dashboardRecords} date={selectedDate} goal={metric === 'water' ? preferences.waterGoal : preferences.stepGoal} compact displayOverride={metric === 'cycle' ? `Day ${cycleDay}` : undefined} noteOverride={metric === 'cycle' ? `Next period est. ${estimatedNextPeriod.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : undefined} onOpen={() => { setDetailMetric(metric); setRange('week'); }} />)}</div> : <EmptyMetrics onManage={() => setShowManage(true)} />}
      <div className="wellness-quick-actions"><div className="water-quick-entry"><span className="quick-action-icon"><Droplets size={16} /></span><span><strong>Hydration</strong><small>{Math.round((dayValue(records, 'water', selectedDate) || 0) / preferences.waterGoal * 100)}% of {preferences.waterGoal} ml goal</small></span><button aria-label="Log 250 millilitres of water" onClick={() => addReading('water', 250, 'ml')}><Plus size={15} /> 250 ml</button></div>
        <div className="cycle-summary"><span className="quick-action-icon cycle-icon"><CalendarDays size={16} /></span><span><strong>Cycle estimate</strong><small>Day {cycleDay} · Next period estimated {estimatedNextPeriod.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</small></span><span className="estimate-tag">ESTIMATE</span></div></div>
    </section>

    {showManage && <div className="health-modal-backdrop" role="presentation" onMouseDown={event => event.target === event.currentTarget && setShowManage(false)}><section className="health-modal" role="dialog" aria-modal="true" aria-labelledby="manage-title"><div className="health-modal-heading"><div><span className="eyebrow">PERSONALISE</span><h2 id="manage-title">Manage dashboard</h2></div><button className="icon-button" onClick={() => setShowManage(false)} aria-label="Close dashboard settings"><X size={17} /></button></div><p>Choose which cards to show and arrange their order. Hiding a card never removes its records.</p>
      <div className="manage-list">{preferences.order.map((metric, index) => { const Icon = metricConfig[metric].icon; return <div className="manage-row" key={metric}><label><input type="checkbox" checked={preferences.visible.includes(metric)} onChange={() => toggleVisible(metric)} /><span className="metric-icon" style={{ color: metricConfig[metric].color }}><Icon size={16} /></span><strong>{metricConfig[metric].label}</strong><small>{primaryMetricIds.includes(metric) ? 'Primary' : 'Wellness'}</small></label><div><button onClick={() => moveMetric(metric, -1)} disabled={index === 0} aria-label={`Move ${metricConfig[metric].label} up`}><ChevronUp size={16} /></button><button onClick={() => moveMetric(metric, 1)} disabled={index === preferences.order.length - 1} aria-label={`Move ${metricConfig[metric].label} down`}><ChevronDown size={16} /></button></div></div>; })}</div>
      <div className="manage-actions"><button className="health-today-button" onClick={() => setPreferences({ ...defaultDashboardPreferences, visible: [...defaultDashboardPreferences.visible], order: [...defaultDashboardPreferences.order], reminders: { ...defaultDashboardPreferences.reminders } })}>Restore defaults</button><button className="button button-primary" onClick={() => setShowManage(false)}><Check size={15} /> Done</button></div>
    </section></div>}

    {showSettings && <div className="health-modal-backdrop" role="presentation" onMouseDown={event => event.target === event.currentTarget && setShowSettings(false)}><section className="health-modal reminder-modal" role="dialog" aria-modal="true" aria-labelledby="reminder-title"><div className="health-modal-heading"><div><span className="eyebrow">PERSONAL PREFERENCES</span><h2 id="reminder-title">Goals & reminders</h2></div><button className="icon-button" onClick={() => setShowSettings(false)} aria-label="Close goals and reminders"><X size={17} /></button></div><div className="goal-fields"><label>Daily step goal<input type="number" min="1000" max="50000" step="500" value={preferences.stepGoal} onChange={event => setPreferences(current => ({ ...current, stepGoal: Number(event.target.value) }))} /></label><label>Daily water goal (ml)<input type="number" min="500" max="6000" step="250" value={preferences.waterGoal} onChange={event => setPreferences(current => ({ ...current, waterGoal: Number(event.target.value) }))} /></label><label>Usual cycle length (days)<input type="number" min="18" max="45" value={preferences.cycleLength} onChange={event => setPreferences(current => ({ ...current, cycleLength: Number(event.target.value) }))} /></label><label>Last period start date<input type="date" value={preferences.lastPeriodStart} max={today} onChange={event => setPreferences(current => ({ ...current, lastPeriodStart: event.target.value }))} /></label></div><div className="reminder-options">{(['water', 'exercise', 'sleep', 'cycle'] as const).map(reminder => <label className="reminder-toggle" key={reminder}><span><strong>{reminder[0].toUpperCase() + reminder.slice(1)} reminders</strong><small>{reminder === 'water' ? `Hydration every ${preferences.waterIntervalHours} hours` : reminder === 'exercise' ? `${preferences.exerciseDaysPerWeek} days per week` : reminder === 'sleep' ? `At ${preferences.sleepReminderTime}` : `${preferences.cycleReminderDays} days before estimated period`}</small></span><input type="checkbox" checked={preferences.reminders[reminder]} onChange={event => setPreferences(current => ({ ...current, reminders: { ...current.reminders, [reminder]: event.target.checked } }))} /></label>)}</div>
      <div className="goal-fields reminder-schedule-fields"><label>Water reminder interval<input type="number" min="1" max="8" value={preferences.waterIntervalHours} onChange={event => setPreferences(current => ({ ...current, waterIntervalHours: Number(event.target.value) }))} /></label><label>Exercise goal (days/week)<input type="number" min="1" max="7" value={preferences.exerciseDaysPerWeek} onChange={event => setPreferences(current => ({ ...current, exerciseDaysPerWeek: Number(event.target.value) }))} /></label><label>Sleep reminder time<input type="time" value={preferences.sleepReminderTime} onChange={event => setPreferences(current => ({ ...current, sleepReminderTime: event.target.value }))} /></label><label>Cycle reminder days before<input type="number" min="0" max="7" value={preferences.cycleReminderDays} onChange={event => setPreferences(current => ({ ...current, cycleReminderDays: Number(event.target.value) }))} /></label></div><p className="reminder-disclaimer">Preferences are saved in this browser. Notifications are not sent by this prototype.</p><div className="manage-actions"><button className="button button-primary" onClick={() => setShowSettings(false)}><Check size={15} /> Save preferences</button></div></section></div>}
  </div>;
}

function SleepStages({ items }: { items: HealthRecord[] }) {
  const sleep = latestAvailable(items);
  if (!sleep || !sleep.metadata) return null;
  const stages = [
    { label: 'Deep', value: Number(sleep.metadata.deepMinutes || 0), color: '#7868cb' },
    { label: 'REM', value: Number(sleep.metadata.remMinutes || 0), color: '#a18fe8' },
    { label: 'Light', value: Number(sleep.metadata.lightMinutes || 0), color: '#c4b8f5' },
  ];
  const total = stages.reduce((sum, stage) => sum + stage.value, 0) || 1;
  return <div className="sleep-stage-block"><div className="sleep-stage-bar">{stages.map(stage => <span key={stage.label} style={{ width: `${stage.value / total * 100}%`, background: stage.color }} title={`${stage.label}: ${Math.floor(stage.value / 60)}h ${stage.value % 60}m`} />)}</div><div className="sleep-stage-legend">{stages.map(stage => <span key={stage.label}><i style={{ background: stage.color }} />{stage.label} {Math.floor(stage.value / 60)}h {String(stage.value % 60).padStart(2, '0')}m</span>)}<span>{sleep.metadata.interruptions || 0} interruptions</span></div></div>;
}

function MetricEntry({ metric, onSave }: { metric: 'weight' | 'height'; onSave: (value: number) => void }) {
  const [value, setValue] = useState('');
  return <form className="metric-entry" onSubmit={event => { event.preventDefault(); const amount = Number(value); if (amount > 0) { onSave(amount); setValue(''); } }}><label>{metric === 'weight' ? 'Add weight (kg)' : 'Update height (cm)'}<div><input type="number" step="0.1" min="1" value={value} onChange={event => setValue(event.target.value)} placeholder={metric === 'weight' ? 'e.g. 68.5' : 'e.g. 168'} required /><button className="button button-primary" type="submit"><Plus size={14} /> Save</button></div></label></form>;
}

function BloodPressureEntry({ onSave }: { onSave: (systolic: number, diastolic: number) => void }) {
  const [systolic, setSystolic] = useState('');
  const [diastolic, setDiastolic] = useState('');
  return <form className="metric-entry" onSubmit={event => { event.preventDefault(); if (+systolic > 0 && +diastolic > 0) { onSave(Number(systolic), Number(diastolic)); setSystolic(''); setDiastolic(''); } }}><span>Add a blood pressure record</span><div className="bp-entry-row"><input aria-label="Systolic pressure" type="number" min="50" max="250" value={systolic} onChange={event => setSystolic(event.target.value)} placeholder="Systolic" required /><input aria-label="Diastolic pressure" type="number" min="30" max="150" value={diastolic} onChange={event => setDiastolic(event.target.value)} placeholder="Diastolic" required /><button className="button button-primary" type="submit"><Plus size={14} /> Add</button></div><small>mmHg · Manually entered</small></form>;
}

function EmptyMetrics({ onManage }: { onManage: () => void }) {
  return <div className="health-empty"><span><Settings2 size={18} /></span><strong>No cards selected</strong><p>Add metrics to your dashboard to see their latest records here.</p><button className="health-link-button" onClick={onManage}>Manage cards <ArrowRight size={14} /></button></div>;
}

export default HealthDashboard;