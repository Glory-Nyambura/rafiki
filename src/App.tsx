import { useEffect, useRef, useState, type ComponentType } from 'react';
import { api } from './services/api';
import { getAppDeployClient, type AppDeployUser } from './services/appdeploy';
import HealthDashboard from './components/HealthDashboard';
import MyProfile from './components/MyProfile';
import {
  appearanceStorageKey, defaultAppearancePreferences, loadAppearancePreferences,
  resolveEffectiveMode, saveAppearancePreferences, type AppearancePreferences,
} from './design-system/appearance';
import {
  createHealthRecord, loadDashboardPreferences,
  loadHealthRecords, selectedDateKey, dateKeyFromDate, formatDateInAppTimeZone, saveDashboardPreferences,
  recordsForSimulationMode,
  saveHealthRecords, defaultDashboardPreferences, defaultPersonalProfile, personalProfileKey,
  dashboardPrefsKey, healthRecordsKey, type DashboardPreferences, type HealthRecord, type PersonalProfile,
} from './services/health-data';
import {
  Activity, AlertTriangle, ArrowUpRight, BatteryFull, CheckCircle2,
  ChevronRight, Clock3, HeartPulse, MapPin, MessageCircle, Shield,
  ShieldCheck, Smartphone, Siren, Watch, Wifi,
} from 'lucide-react';

type IconType = ComponentType<{ size?: number; className?: string }>;
type EventKind = 'success' | 'info' | 'danger';
type EventRecord = { id: number; time: string; title: string; detail: string; kind: EventKind };
type WatchFaceStyle = 'classic' | 'pulse' | 'minimal';
type WatchFaceProps = { heartRate: number | null; activity: string; alertStage: string; remaining: number; face: WatchFaceStyle };

function WatchFace({ heartRate, activity, alertStage, remaining, face }: WatchFaceProps) {
  return (
    <div className="watch-stage">
      <div className="watch-strap watch-strap-top" />
      <div className="watch-case">
        <div className="watch-crown" />
        <div className="watch-bezel">
          <div className={`watch-screen watch-face-${face}`}>
            <div className="watch-topline"><span><Wifi size={12} /> CONNECTED</span><BatteryFull size={15} /></div>
            <div className="watch-time">10:08</div>
            {face !== 'minimal' && <div className="watch-date">FRIDAY · 20 NOV</div>}
            <div className="watch-heart"><HeartPulse size={17} /><strong>{heartRate ?? '—'}</strong><small>BPM</small></div>
            {face === 'pulse' && <svg className="watch-face-wave" viewBox="0 0 100 18" aria-hidden="true"><path d="M0 10h25l5-1 5 2 6-1 7-8 6 15 6-7h14l5 2 6-1 5 1h10" /></svg>}
            {face !== 'minimal' && <div className="watch-divider" />}
            <div className="watch-activity"><Activity size={14} /><span>{activity.toUpperCase()}</span></div>
            {alertStage === 'countdown' && <div className="watch-alert"><AlertTriangle size={15} /><strong>{String(remaining).padStart(2, '0')}s</strong><span>CHECK IN</span></div>}
            {alertStage === 'escalated' && <div className="watch-alert escalated"><Siren size={15} /><strong>HELP</strong><span>ALERT ACTIVE</span></div>}
            {alertStage === 'safe' && <div className="watch-safe"><ShieldCheck size={13} /> ALL GOOD</div>}
          </div>
        </div>
      </div>
      <div className="watch-strap watch-strap-bottom" />
    </div>
  );
}

function localEmergencyAssessment(heartRate: number, activity: string, responsive: boolean): boolean {
  const exercising = activity === 'exercise' || activity === 'exercising';
  return heartRate >= 130 && !exercising && !responsive;
}

function StatCard({ icon: Icon, label, value, note, tone }: { icon: IconType; label: string; value: string; note: string; tone: string }) {
  return <div className="stat-card"><div className={'stat-icon ' + tone}><Icon size={17} /></div><div className="stat-copy"><span>{label}</span><strong>{value}</strong><small>{note}</small></div></div>;
}

function App() {
  const [authState, setAuthState] = useState<'restoring' | 'signedOut' | 'signedIn' | 'unavailable'>('restoring');
  const [authUser, setAuthUser] = useState<AppDeployUser | null>(null);
  const [authError, setAuthError] = useState('');
  const [cloudRecords, setCloudRecords] = useState<HealthRecord[]>([]);
  const [cloudStatus, setCloudStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [pairedDevices, setPairedDevices] = useState<Array<{id: string; name: string; lastSyncAt?: number; revokedAt?: number}>>([]);
  const [activeTab, setActiveTab] = useState('health');
  const [appearance, setAppearance] = useState<AppearancePreferences>(loadAppearancePreferences);
  const [systemPrefersDark, setSystemPrefersDark] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches === true,
  );
  const theme = appearance.paletteId;
  const effectiveMode = resolveEffectiveMode(appearance.mode, systemPrefersDark);
  const [simulationEnabled, setSimulationEnabled] = useState(() => {
    try { return localStorage.getItem('rafiki-simulation-mode') !== 'false'; }
    catch { return true; }
  });
  const [watchFace, setWatchFace] = useState<WatchFaceStyle>(() => {
    try { const saved = localStorage.getItem('rafiki-watch-face'); return saved === 'pulse' || saved === 'minimal' ? saved : 'classic'; }
    catch { return 'classic'; }
  });
  const [heartRate, setHeartRate] = useState(() => {
    const today = dateKeyFromDate(new Date());
    const latest = loadHealthRecords(simulationEnabled).filter(record => record.metric === 'heartRate' && record.quality === 'available' && dateKeyFromDate(new Date(record.timestamp)) === today).sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];
    return latest?.value ?? 78;
  });
  const [activity, setActivity] = useState('Resting');
  const [alertStage, setAlertStage] = useState('safe');
  const [remaining, setRemaining] = useState(30);
  const [assessment, setAssessment] = useState('Simulation: no emergency detected');
  const simulationRunId = useRef(0);
  const [apiStatus, setApiStatus] = useState('Checking backend');
  const [events, setEvents] = useState<EventRecord[]>([
    { id: 1, time: '09:42 AM', title: 'Watch connected', detail: 'Rafiki simulator connected successfully.', kind: 'success' },
    { id: 2, time: '08:15 AM', title: 'Daily check-in', detail: 'No issues reported. Activity status normal.', kind: 'info' },
  ]);
  const [profile, setProfile] = useState<PersonalProfile>(() => {
    try {
      const saved = localStorage.getItem(personalProfileKey);
      return saved ? { ...defaultPersonalProfile, ...(JSON.parse(saved) as Partial<PersonalProfile>) } : defaultPersonalProfile;
    } catch { return defaultPersonalProfile; }
  });
  const [savedNotice, setSavedNotice] = useState(false);
  const [healthRecords, setHealthRecords] = useState<HealthRecord[]>(() => [
    ...loadHealthRecords(simulationEnabled),
    ...(simulationEnabled ? [createHealthRecord('heartRate', 78, 'bpm', new Date(), { activity: 'Resting' }, 'simulator')] : []),
  ]);
  const [dashboardPreferences, setDashboardPreferences] = useState<DashboardPreferences>(loadDashboardPreferences);
  const [selectedHealthDate, setSelectedHealthDate] = useState(() => {
    try { return localStorage.getItem(selectedDateKey) || dateKeyFromDate(new Date()); }
    catch { return dateKeyFromDate(new Date()); }
  });

  useEffect(() => { localStorage.setItem(personalProfileKey, JSON.stringify(profile)); }, [profile]);
  useEffect(() => { saveAppearancePreferences(localStorage, appearance); }, [appearance]);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const preference = window.matchMedia('(prefers-color-scheme: dark)');
    const updateSystemMode = (event: MediaQueryListEvent) => setSystemPrefersDark(event.matches);
    setSystemPrefersDark(preference.matches);
    if (typeof preference.addEventListener === 'function') {
      preference.addEventListener('change', updateSystemMode);
      return () => preference.removeEventListener('change', updateSystemMode);
    }
    preference.addListener(updateSystemMode);
    return () => preference.removeListener(updateSystemMode);
  }, []);
  useEffect(() => { localStorage.setItem('rafiki-simulation-mode', String(simulationEnabled)); }, [simulationEnabled]);
  useEffect(() => { localStorage.setItem('rafiki-watch-face', watchFace); }, [watchFace]);
  useEffect(() => { saveHealthRecords(healthRecords); }, [healthRecords]);
  useEffect(() => { saveDashboardPreferences(dashboardPreferences); }, [dashboardPreferences]);
  useEffect(() => { localStorage.setItem(selectedDateKey, selectedHealthDate); }, [selectedHealthDate]);
  useEffect(() => {
    api.get('/api/health').then(() => setApiStatus('Backend online')).catch(() => setApiStatus('Simulation mode'));
  }, []);
  useEffect(() => {
    let active = true;
    getAppDeployClient().then(client => client.auth.getUser()).then(user => {
      if (!active) return;
      setAuthUser(user);
      setAuthState(user ? 'signedIn' : 'signedOut');
    }).catch(() => {
      if (active) setAuthState('unavailable');
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (authState !== 'signedIn') {
      setCloudRecords([]);
      setCloudStatus('idle');
      setPairedDevices([]);
      return;
    }
    let active = true;
    setCloudStatus('loading');
    const refresh = async () => {
      try {
        const response = await api.get('/api/health-readings', { limit: 500 });
        const payload = response.data as { items?: unknown };
        const items = Array.isArray(payload?.items) ? payload.items : [];
        const parsed = items.flatMap((item): HealthRecord[] => {
          if (!item || typeof item !== 'object') return [];
          const row = item as Record<string, unknown>;
          if (row.metric !== 'heartRate' || typeof row.bpm !== 'number' || (typeof row.timestamp !== 'string' && typeof row.timestamp !== 'number')) return [];
          const timestamp = typeof row.timestamp === 'number'
            ? new Date(row.timestamp)
            : new Date(String(row.timestamp));
          if (!Number.isFinite(timestamp.getTime())) return [];
          if (!Number.isInteger(row.bpm) || row.bpm < 25 || row.bpm > 240) return [];
          return [{
            id: String(row.id),
            metric: 'heartRate',
            value: row.bpm,
            unit: 'bpm',
            timestamp: timestamp.toISOString(),
            source: 'device',
            quality: 'available',
            userId: authUser?.userId || '',
            metadata: { deviceName: String(row.deviceName || row.device_name || 'Utarudi GS77'), origin: 'Bluetooth Low Energy' },
          }];
        });
        if (active) {
          setCloudRecords(parsed);
          setCloudStatus('ready');
        }
      } catch {
        if (active) setCloudStatus('error');
      }

      try {
        const response = await api.get('/api/pairing/devices');
        const payload = response.data as { items?: unknown };
        if (active && Array.isArray(payload?.items)) {
          setPairedDevices(payload.items as Array<{id: string; name: string; lastSyncAt?: number; revokedAt?: number}>);
        }
      } catch {
        if (active) setPairedDevices([]);
      }
    };
    void refresh();
    const refreshTimer = window.setInterval(() => { void refresh(); }, 30_000);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
    };
  }, [authState, authUser?.userId]);
  useEffect(() => {
    if (alertStage !== 'countdown') return undefined;
    const timer = window.setInterval(() => {
      setRemaining(current => {
        if (current <= 1) {
          window.clearInterval(timer);
          setAlertStage('escalated');
          setAssessment('Emergency workflow activated in simulation');
          setEvents(items => [{ id: Date.now(), time: formatDateInAppTimeZone(new Date(), { hour: '2-digit', minute: '2-digit' }), title: 'Simulated emergency escalated', detail: 'The countdown ended without cancellation. No real calls or messages were sent.', kind: 'danger' }, ...items]);
          return 0;
        }
        return current - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [alertStage]);

  function addEvent(title: string, detail: string, kind: EventKind = 'info') {
    setEvents(items => [{ id: Date.now(), time: formatDateInAppTimeZone(new Date(), { hour: '2-digit', minute: '2-digit' }), title, detail, kind }, ...items]);
  }

  function recordSimulatedHeartRate(value: number, context: string) {
    if (!simulationEnabled) return;
    const reading = createHealthRecord('heartRate', value, 'bpm', new Date(), { activity: context }, 'simulator');
    setHealthRecords(items => [...items, reading]);
  }

  async function runScenario(type: 'normal' | 'exercise' | 'emergency') {
    if (!simulationEnabled) return;
    const runId = ++simulationRunId.current;
    if (type === 'normal') {
      setHeartRate(78); setActivity('Resting'); setAlertStage('safe'); setRemaining(30); setAssessment('Simulation: no emergency detected');
      recordSimulatedHeartRate(78, 'Resting');
      addEvent('Normal readings restored', 'Simulated heart rate returned to a resting range.', 'success'); return;
    }
    if (type === 'exercise') {
      setHeartRate(146); setActivity('Exercising'); setAlertStage('safe'); setRemaining(30); setAssessment('Simulated elevated heart rate with exercise context');
      recordSimulatedHeartRate(146, 'Exercising');
      setHealthRecords(items => [...items, createHealthRecord('exercise', 32, 'minutes', new Date(), { type: 'Walk', calories: 214, distanceKm: 4.8 }, 'simulator')]);
      addEvent('Exercise scenario started', 'Elevated heart rate is interpreted alongside active movement.', 'info'); return;
    }
    setHeartRate(148); setActivity('Still / inactive'); setAlertStage('checking'); setAssessment('Assessing simulated readings…');
    recordSimulatedHeartRate(148, 'Still / inactive');
    let risk = localEmergencyAssessment(148, 'still', false);
    try {
      const response = await api.post('/api/assess', { heartRate: 148, activity: 'still', responsiveness: 'unresponsive' });
      const result = response.data as { risk?: unknown; simulated?: unknown };
      if (result.simulated !== true || (result.risk !== 'possible_emergency' && result.risk !== 'no_emergency')) {
        throw new Error('Backend response was not a valid simulation assessment.');
      }
      risk = result.risk === 'possible_emergency';
      setApiStatus('Backend online · simulation');
    } catch {
      setApiStatus('Local simulation fallback');
    }
    if (runId !== simulationRunId.current) return;
    if (risk) {
      setRemaining(30); setAlertStage('countdown'); setAssessment('Simulated assessment: possible emergency · user check-in required');
      addEvent('Possible simulated emergency', 'Simulated readings started the 30-second check-in. This is not a real emergency detection.', 'danger');
    } else { setAlertStage('safe'); setAssessment('Simulated assessment: no emergency detected'); }
  }

  function toggleSimulationMode() {
    const enabled = !simulationEnabled;
    setSimulationEnabled(enabled);
    if (!enabled) {
      simulationRunId.current += 1;
      setAlertStage('safe');
      setRemaining(30);
      setAssessment('Simulation paused. No real emergency assessment is running.');
    } else {
      setAssessment('Simulation enabled. Readings are synthetic.');
    }
    addEvent(enabled ? 'Simulation enabled' : 'Simulation paused', enabled
      ? 'Synthetic sensor scenarios can be run. Physical and manual records remain separate.'
      : 'Synthetic scenario controls are paused. Existing records were kept.');
  }

  function cancelAlert() {
    setAlertStage('cancelled'); setAssessment('Alert cancelled by user'); setRemaining(30);
    addEvent('Emergency alert cancelled', 'The simulated user confirmed they were okay.', 'success');
  }
  function confirmEmergency() {
    setAlertStage('escalated'); setAssessment('Emergency workflow activated in simulation'); setRemaining(0);
    addEvent('Emergency confirmed', 'The simulated emergency workflow was activated. No real calls or messages were sent.', 'danger');
  }
  function updateProfile(field: keyof PersonalProfile, value: string) {
    setProfile(current => ({ ...current, [field]: value })); setSavedNotice(false);
  }
  function saveProfile() {
    localStorage.setItem(personalProfileKey, JSON.stringify(profile)); setSavedNotice(true);
    addEvent('Emergency profile saved', 'Your prototype profile was saved in this browser.', 'success');
  }
  function recordProfileMetric(metric: 'height' | 'weight', value: number) {
    const unit = metric === 'height' ? 'cm' : 'kg';
    setHealthRecords(items => [...items, createHealthRecord(metric, value, unit, new Date(), {}, 'manual')]);
  }
  function exportPersonalData() {
    const payload = { exportedAt: new Date().toISOString(), profile, healthRecords, dashboardPreferences, appearancePreferences: appearance, theme, simulationEnabled, watchFace };
    const file = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rafiki-personal-data-${dateKeyFromDate(new Date())}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function deletePersonalData() {
    for (const key of [personalProfileKey, healthRecordsKey, dashboardPrefsKey, selectedDateKey, appearanceStorageKey, 'rafiki-dashboard-theme', 'rafiki-simulation-mode', 'rafiki-watch-face']) localStorage.removeItem(key);
    setProfile({ ...defaultPersonalProfile });
    setHealthRecords([]);
    setDashboardPreferences({ ...defaultDashboardPreferences, visible: [...defaultDashboardPreferences.visible], order: [...defaultDashboardPreferences.order], reminders: { ...defaultDashboardPreferences.reminders } });
    setSelectedHealthDate(dateKeyFromDate(new Date()));
    setAppearance({ ...defaultAppearancePreferences });
    setSimulationEnabled(true);
    setWatchFace('classic');
    setHeartRate(78);
    setActivity('Resting');
    setEvents([]);
  }

  async function revokePairedDevice(deviceRecordId: string) {
    try {
      await api.post('/api/pairing/devices/revoke', { deviceRecordId });
      setPairedDevices(items => items.map(item => item.id === deviceRecordId ? { ...item, revokedAt: Date.now() } : item));
    } catch {
      setAuthError('Could not revoke the paired device.');
    }
  }

  const isAlert = alertStage === 'countdown' || alertStage === 'escalated';
  const navItems: { id: string; label: string; icon: IconType }[] = [
    { id: 'health', label: 'Health dashboard', icon: HeartPulse },
    { id: 'profile', label: 'My profile', icon: ShieldCheck },
    { id: 'overview', label: 'Overview', icon: Activity },
    { id: 'watch', label: 'Watch simulator', icon: Watch },
    { id: 'companion', label: 'Phone companion', icon: Smartphone },
    { id: 'events', label: 'Event history', icon: Clock3 },
  ];

  return (
    <div className={`app-shell theme-${theme}`} data-appearance-mode={appearance.mode} data-effective-mode={effectiveMode} data-font={appearance.fontId}>
      <header className="topbar">
        <div className="brand"><div className="brand-mark"><Shield size={21} /></div><div><div className="brand-name">rafiki<span>.</span></div><div className="brand-subtitle">PERSONAL HEALTH & SAFETY</div></div></div>
        <div className="topbar-right"><span className="prototype-pill" title="This prototype is for controlled demonstration only"><span className="pulse-dot" /> DEMONSTRATION</span><button type="button" className={`button button-outline simulation-toggle ${simulationEnabled ? 'is-on' : 'is-off'}`} aria-pressed={simulationEnabled} onClick={toggleSimulationMode}>Simulation {simulationEnabled ? 'On' : 'Off'}</button><span className="backend-status"><span className="status-dot" /> {apiStatus}</span><span className="backend-status">Sync unavailable · backend pending</span><div className="avatar">{profile.name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase() || 'U'}</div></div>
      </header>
      {authState === 'unavailable' && <div className="health-summary-strip"><span>Account synchronisation is not available yet. Rafiki is using the local prototype only until the independent backend is deployed.</span></div>}
      {authError && <div className="health-summary-strip" role="alert">{authError}</div>}
      <div className="workspace">
        <aside className="sidebar"><div className="sidebar-label">WORKSPACE</div><nav>
          {navItems.map(item => { const Icon = item.icon; return <button key={item.id} className={'nav-item ' + (activeTab === item.id ? 'active' : '')} onClick={() => setActiveTab(item.id)}><Icon size={17} /><span>{item.label}</span>{activeTab === item.id && <ChevronRight size={15} className="nav-chevron" />}</button>; })}
        </nav>
        <div className="sidebar-bottom"><div className="sidebar-note-icon"><ShieldCheck size={17} /></div><strong>Built around your safety</strong><p>Your information stays under your control. This prototype uses simulated data only.</p><span className="version-label">PROTOTYPE V1.0</span></div></aside>
        <main className="main-content">
          {activeTab === 'health' && <HealthDashboard records={healthRecords} deviceRecords={cloudRecords} pairedDevices={pairedDevices} onRevokeDevice={revokePairedDevice} setRecords={setHealthRecords} selectedDate={selectedHealthDate} setSelectedDate={setSelectedHealthDate} preferences={dashboardPreferences} setPreferences={setDashboardPreferences} simulationEnabled={simulationEnabled} cloudStatus={cloudStatus} />}
          {activeTab === 'profile' && <MyProfile profile={profile} onChange={updateProfile} onSave={saveProfile} savedNotice={savedNotice} preferences={dashboardPreferences} onPreferencesChange={setDashboardPreferences} records={recordsForSimulationMode(healthRecords, simulationEnabled)} onRecordMetric={recordProfileMetric} appearance={appearance} onAppearanceChange={setAppearance} onExport={exportPersonalData} onDelete={deletePersonalData} />}
          {activeTab === 'overview' && <>
            <div className="page-heading"><div><div className="eyebrow">YOUR PERSONAL COMPANION</div><h1>Good morning, {profile.name.split(' ')[0] || 'Alex'}.</h1><p>Here is your Rafiki system at a glance.</p></div><div className="date-chip"><Clock3 size={15} /> {formatDateInAppTimeZone(new Date(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div></div>
            {isAlert && <div className={'alert-banner ' + (alertStage === 'escalated' ? 'alert-critical' : '')}><div className="alert-banner-icon"><AlertTriangle size={20} /></div><div className="alert-banner-copy"><strong>{alertStage === 'escalated' ? 'Simulated emergency workflow active' : 'Simulated check-in is running'}</strong><span>{alertStage === 'escalated' ? 'This is a simulation. No emergency services or contacts have been called.' : 'A simulated assessment requested a check-in. This is not a real emergency detection.'}</span></div>{alertStage === 'countdown' && <div className="countdown-chip">{String(remaining).padStart(2, '0')}s</div>}{alertStage === 'countdown' && <button className="button button-light" onClick={cancelAlert}>I'm okay</button>}{alertStage === 'countdown' && <button className="button button-danger" onClick={confirmEmergency}>Need help</button>}</div>}
            <div className="stats-grid">
              <StatCard icon={HeartPulse} label="HEART RATE" value={simulationEnabled ? `${heartRate} bpm` : 'Paused'} note={simulationEnabled ? `Simulated · ${activity}` : 'Simulation mode off'} tone="rose" />
              <StatCard icon={Activity} label="ACTIVITY" value={simulationEnabled ? activity : 'Paused'} note="Simulated movement" tone="blue" />
              <StatCard icon={ShieldCheck} label="SAFETY STATUS" value={isAlert ? 'Attention' : 'All clear'} note={assessment} tone={isAlert ? 'amber' : 'green'} />
              <StatCard icon={BatteryFull} label="WATCH BATTERY" value={simulationEnabled ? '86%' : '—'} note={simulationEnabled ? 'Simulated battery' : 'No battery data available'} tone="violet" />
            </div>
            <div className="overview-grid">
              <section className="panel watch-panel"><div className="panel-heading"><div><span className="eyebrow">DEVICE PREVIEW</span><h2>Your Rafiki watch</h2></div><span className="connected-label"><span className="status-dot" /> {simulationEnabled ? 'Simulation' : 'Preview paused'}</span></div><WatchFace heartRate={simulationEnabled ? heartRate : null} activity={simulationEnabled ? activity : 'Paused'} alertStage={simulationEnabled ? alertStage : 'safe'} remaining={remaining} face={watchFace} /><div className="watch-caption">Round smartwatch · Interactive simulation</div><button className="text-button" onClick={() => setActiveTab('watch')}>Open watch controls <ArrowUpRight size={15} /></button></section>
              <section className="panel scenario-panel"><div className="panel-heading"><div><span className="eyebrow">TEST ENVIRONMENT</span><h2>Try a scenario</h2></div><span className="simulation-tag">SIMULATED</span></div><p className="panel-intro">Change the watch readings to see how Rafiki responds to different situations.</p>
                <button className="scenario-button" disabled={!simulationEnabled} onClick={() => runScenario('normal')}><span className="scenario-icon calm"><CheckCircle2 size={18} /></span><span><strong>Normal activity</strong><small>Resting · 78 bpm · Responsive</small></span><ChevronRight size={17} /></button>
                <button className="scenario-button" disabled={!simulationEnabled} onClick={() => runScenario('exercise')}><span className="scenario-icon exercise"><Activity size={18} /></span><span><strong>During exercise</strong><small>Active · 146 bpm · Responsive</small></span><ChevronRight size={17} /></button>
                <button className="scenario-button" disabled={!simulationEnabled} onClick={() => runScenario('emergency')}><span className="scenario-icon danger"><AlertTriangle size={18} /></span><span><strong>Possible emergency</strong><small>Still · 148 bpm · No response</small></span><ChevronRight size={17} /></button>
                <div className="assessment-box"><div className="assessment-indicator"><span className={isAlert ? 'danger-dot' : 'status-dot'} /></div><div><strong>Context assessment</strong><p>{assessment}</p></div></div>
              </section>
            </div>
            <div className="lower-grid">
              <section className="panel compact-panel"><div className="panel-heading"><div><span className="eyebrow">EMERGENCY INFORMATION</span><h2>Medical profile</h2></div><button className="icon-button" onClick={() => setActiveTab('companion')}><ArrowUpRight size={17} /></button></div><div className="profile-summary"><div className="profile-avatar">{(profile.name || 'A').slice(0, 1).toUpperCase()}</div><div><strong>{profile.name}</strong><span>Blood type {profile.bloodType || 'Not set'}</span></div></div><div className="profile-detail"><span>Allergies</span><strong>{profile.allergies || 'None recorded'}</strong></div><div className="profile-detail"><span>Trusted contact</span><strong>{profile.contactName || 'Not set'}</strong></div></section>
              <section className="panel compact-panel"><div className="panel-heading"><div><span className="eyebrow">RECENT ACTIVITY</span><h2>Latest events</h2></div><button className="text-button" onClick={() => setActiveTab('events')}>View all <ChevronRight size={14} /></button></div>{events.slice(0, 2).map(event => <div className="mini-event" key={event.id}><span className={'event-marker ' + event.kind}><span /></span><div><strong>{event.title}</strong><p>{event.detail}</p><small>{event.time}</small></div></div>)}</section>
            </div>
          </>}

          {activeTab === 'watch' && <>
            <div className="page-heading"><div><div className="eyebrow">DEVICE LAB</div><h1>Watch simulator</h1><p>Explore the round watch interface and change its simulated sensor inputs.</p></div><span className="simulation-tag">NO PHYSICAL WATCH REQUIRED</span></div>
            <div className="watch-lab-grid"><section className="panel watch-lab-preview"><WatchFace heartRate={simulationEnabled ? heartRate : null} activity={activity} alertStage={alertStage} remaining={remaining} face={watchFace} /><h2>Rafiki round watch</h2><p>Always-on style display · Simulated sensors</p></section>
              <section className="panel controls-panel"><span className="eyebrow">SENSOR CONTROLS</span><h2>Simulate watch readings</h2><div className="control-row"><div><strong>Heart rate</strong><small>{simulationEnabled ? 'Beats per minute · simulated' : 'Simulation mode is off'}</small></div><strong className="control-value">{simulationEnabled ? `${heartRate} bpm` : 'Paused'}</strong></div>
                <div className="watch-face-picker"><span className="eyebrow">WATCH FACE</span><div className="choice-row">{([{ id: 'classic', label: 'Classic' }, { id: 'pulse', label: 'Pulse' }, { id: 'minimal', label: 'Minimal' }] as { id: WatchFaceStyle; label: string }[]).map(option => <button key={option.id} className={'choice-button ' + (watchFace === option.id ? 'selected' : '')} onClick={() => setWatchFace(option.id)}>{option.label}</button>)}</div></div>
                <input aria-label="Simulated heart rate" type="range" min="45" max="190" value={heartRate} disabled={!simulationEnabled} onChange={event => { const value = Number(event.target.value); setHeartRate(value); recordSimulatedHeartRate(value, activity); setAlertStage('safe'); setAssessment('Manual simulated sensor adjustment'); }} />
                <div className="range-labels"><span>45 bpm</span><span>190 bpm</span></div><div className="control-row"><div><strong>Activity context</strong><small>What is the wearer doing?</small></div></div>
                <div className="choice-row">{['Resting', 'Exercising', 'Still / inactive'].map(choice => <button key={choice} disabled={!simulationEnabled} className={'choice-button ' + (activity === choice ? 'selected' : '')} onClick={() => setActivity(choice)}>{choice}</button>)}</div>
                <div className="control-actions"><button className="button button-primary" disabled={!simulationEnabled} onClick={() => runScenario('emergency')}>Run emergency scenario</button><button className="button button-outline" disabled={!simulationEnabled} onClick={() => runScenario('normal')}>Reset readings</button></div><p className="helper-note"><ShieldCheck size={14} /> Readings are synthetic and are not medical measurements.</p>
              </section></div>
            {isAlert && <div className="panel alert-actions"><div><strong>{alertStage === 'countdown' ? 'Check-in countdown is running' : 'Simulated emergency is active'}</strong><p>{alertStage === 'countdown' ? 'Cancel the alert if the wearer is okay, or confirm that help is needed.' : 'The simulated workflow has been activated.'}</p></div>{alertStage === 'countdown' && <><button className="button button-light" onClick={cancelAlert}>I'm okay</button><button className="button button-danger" onClick={confirmEmergency}>Need help</button></>}</div>}
          </>}

          {activeTab === 'companion' && <>
            <div className="page-heading"><div><div className="eyebrow">YOUR PERSONAL COMPANION</div><h1>Phone companion</h1><p>Your health, movement and connected devices in one place.</p></div><span className="simulation-tag">{simulationEnabled ? 'SIMULATED DATA' : 'SIMULATION OFF'}</span></div>
            <section className="companion-dashboard">
              <div className="companion-dashboard-header"><div className="companion-brand"><span className="companion-brand-mark"><Shield size={16} /></span><span>rafiki<span>.</span></span></div><span className="companion-sync"><i /> {simulationEnabled ? 'DEMO WATCH PREVIEW' : 'NO LIVE DEVICE SYNC'}</span></div>
              <div className="companion-greeting"><div><span>{formatDateInAppTimeZone(new Date(), { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase()}</span><h2>Hi, {profile.name.split(' ')[0] || 'Alex'} <span>✦</span></h2><p>Here’s how your day is looking.</p></div><div className="companion-greeting-avatar">{(profile.name || 'A').slice(0, 1).toUpperCase()}</div></div>
              <div className="companion-cards">
                <article className="companion-card health-card"><div className="companion-card-top"><span className="companion-card-label"><HeartPulse size={14} /> HEALTH DATA</span><span className="companion-live-tag"><i /> {simulationEnabled ? 'SIMULATION ON' : 'SIMULATION OFF'}</span></div><div className="health-reading"><strong>{simulationEnabled ? heartRate : '—'}</strong><span>bpm</span></div><div className="health-context"><span className="health-pulse-line"><svg viewBox="0 0 220 54" role="img" aria-label="Illustrative heart rate waveform"><path d="M0 31h37l9-2 7 3 8-1 8-21 8 37 8-19h16l8 3 7-1 8-2 8-2 9 2 7-1 9-2 6 2 7-1 5 2h30" /></svg></span><span>{simulationEnabled ? activity : 'Simulation paused'} <small>· simulated</small></span></div><div className="health-footer"><span><span className="health-dot" /> Heart rate</span><strong>{isAlert ? 'Simulated check-in' : simulationEnabled ? 'Simulated reading' : 'Simulation paused'}</strong></div></article>
                <article className="companion-card exercise-card"><div className="companion-card-top"><span className="companion-card-label"><Activity size={14} /> EXERCISE RECORD</span><span className="exercise-date">TODAY</span></div><div className="exercise-summary"><div><strong>{simulationEnabled ? <>32<span> min</span></> : '—'}</strong><small>Active time</small></div><div className="exercise-divider" /><div><strong>{simulationEnabled ? <>4.8<span> km</span></> : '—'}</strong><small>Distance</small></div></div><div className="exercise-progress"><span style={{ width: simulationEnabled ? undefined : '0%' }} /></div><div className="exercise-footer"><span><Activity size={13} /> {simulationEnabled ? (activity === 'Resting' ? 'Ready when you are' : activity) : 'Simulation paused'}</span><button onClick={() => setActiveTab('watch')} aria-label="Open activity controls"><ArrowUpRight size={15} /></button></div><small className="companion-disclaimer">{simulationEnabled ? 'Illustrative demo workout' : 'No real exercise data available'}</small></article>
                <article className="companion-card device-card"><div className="companion-card-top"><span className="companion-card-label"><Watch size={14} /> DEVICE MANAGEMENT</span><button className="device-more" onClick={() => setActiveTab('watch')} aria-label="Manage connected watch"><ArrowUpRight size={14} /></button></div><div className="device-visual"><div className="device-watch"><Watch size={40} strokeWidth={1.4} /></div><div><strong>{simulationEnabled ? 'Rafiki Watch' : 'No device data'}</strong><span><i /> {simulationEnabled ? 'Demo preview' : 'Cloud sync unavailable'}</span></div></div><div className="device-battery"><span><BatteryFull size={14} /> Battery</span><strong>{simulationEnabled ? '86%' : '—'}</strong></div><div className="device-battery-track"><span style={{ width: simulationEnabled ? undefined : '0%' }} /></div><button className="device-manage" onClick={() => setActiveTab('watch')}>Manage device <ChevronRight size={14} /></button></article>
              </div>
              <div className="companion-safety-note"><ShieldCheck size={15} /><span>Private by design</span><small>GS77 currently provides heart-rate readings only. Account sync is unavailable until the Rafiki backend is deployed.</small><ArrowUpRight size={14} /></div>
            </section>
            <div className="companion-settings-grid"><section className="panel profile-form"><div className="panel-heading"><div><span className="eyebrow">PERSONAL INFORMATION</span><h2>My profile</h2></div><div className="form-icon"><ShieldCheck size={20} /></div></div>
              <p className="panel-intro">Your personal and emergency information is managed from one place.</p>
              <div className="profile-summary"><div className="profile-avatar">{(profile.name || 'G').slice(0, 1).toUpperCase()}</div><div><strong>{profile.name || 'Name not set'}</strong><span>{profile.age ? `${profile.age} years` : 'Age not provided'}{profile.gender ? ` · ${profile.gender}` : ''}</span></div></div>
              <div className="profile-detail"><span>Blood type</span><strong>{profile.bloodType || 'Not provided'}</strong></div><div className="profile-detail"><span>Allergies</span><strong>{profile.allergies || 'None recorded'}</strong></div><div className="profile-detail"><span>Emergency contact</span><strong>{profile.contactName || 'Not set'}</strong></div>
              <div className="form-footer"><span className="privacy-note"><Shield size={14} /> Stored in this browser demo</span><button className="button button-primary" onClick={() => setActiveTab('profile')}>Open My Profile <ArrowUpRight size={15} /></button></div>
            </section>
            <section className="panel companion-side"><div className="privacy-heading-icon"><ShieldCheck size={20} /></div><span className="eyebrow">SAFETY & PRIVACY</span><h2>Your safety, your choices.</h2><p>Rafiki is being designed to share only the information you authorise, when the agreed conditions are met.</p>
              <div className="privacy-feature"><ShieldCheck size={17} /><span><strong>Consent-led sharing</strong><small>You decide what information can be shared.</small></span></div>
              <div className="privacy-feature"><MapPin size={17} /><span><strong>Location permissions</strong><small>Location access will be configurable.</small></span></div>
              <div className="privacy-feature"><MessageCircle size={17} /><span><strong>Language preferences</strong><small>English, Kiswahili and Sheng are planned.</small></span></div>
            </section></div>
          </>}

          {activeTab === 'events' && <>
            <div className="page-heading"><div><div className="eyebrow">AUDIT TRAIL</div><h1>Event history</h1><p>Review what has happened during this prototype session.</p></div><button className="button button-outline" onClick={() => setEvents([])}>Clear history</button></div>
            <section className="panel events-panel">{events.length === 0 ? <div className="empty-state"><Clock3 size={28} /><strong>No events yet</strong><p>Run a watch scenario to create a new event.</p></div> : events.map(event => <div className="event-row" key={event.id}><span className={'event-marker ' + event.kind}><span /></span><div className="event-row-copy"><strong>{event.title}</strong><p>{event.detail}</p></div><time>{event.time}</time></div>)}</section>
          </>}
          <footer className="footer-note"><span>RAFIKI · PROTOTYPE V1.0</span><span>Simulation only · Not a medical device or emergency service</span></footer>
        </main>
      </div>
    </div>
  );
}
export default App;
