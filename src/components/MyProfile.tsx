import { useEffect, useState, type FormEvent } from 'react';
import { Activity, Check, Download, HeartPulse, Palette, ShieldCheck, Trash2, UserRound, Weight, X } from 'lucide-react';
import {
  appearancePalettes, fontOptions, isAppearanceMode, isFontId,
  type AppearancePreferences,
} from '../design-system/appearance';
import type { DashboardPreferences, HealthRecord, PersonalProfile } from '../services/health-data';

type MyProfileProps = {
  profile: PersonalProfile;
  onChange: (field: keyof PersonalProfile, value: string) => void;
  onSave: () => void;
  savedNotice: boolean;
  preferences: DashboardPreferences;
  onPreferencesChange: (preferences: DashboardPreferences) => void;
  records: HealthRecord[];
  onRecordMetric: (metric: 'height' | 'weight', value: number) => void;
  appearance: AppearancePreferences;
  onAppearanceChange: (appearance: AppearancePreferences) => void;
  onExport: () => void;
  onDelete: () => void;
};

function latestValue(records: HealthRecord[], metric: 'height' | 'weight'): number | null {
  const latest = records.filter(record => record.metric === metric && record.value !== null && record.quality === 'available').sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];
  return latest?.value ?? null;
}

function MyProfile({ profile, onChange, onSave, savedNotice, preferences, onPreferencesChange, records, onRecordMetric, appearance, onAppearanceChange, onExport, onDelete }: MyProfileProps) {
  const [height, setHeight] = useState(() => latestValue(records, 'height')?.toString() || '');
  const [weight, setWeight] = useState(() => latestValue(records, 'weight')?.toString() || '');
  const [showDelete, setShowDelete] = useState(false);
  const currentHeight = latestValue(records, 'height');
  const currentWeight = latestValue(records, 'weight');

  useEffect(() => {
    setHeight(currentHeight?.toString() || '');
    setWeight(currentWeight?.toString() || '');
  }, [currentHeight, currentWeight]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedHeight = Number(height);
    const parsedWeight = Number(weight);
    if (parsedHeight > 0 && parsedHeight !== currentHeight) onRecordMetric('height', parsedHeight);
    if (parsedWeight > 0 && parsedWeight !== currentWeight) onRecordMetric('weight', parsedWeight);
    onSave();
  }

  function updateGoal(field: 'stepGoal' | 'calorieGoal' | 'exerciseMinutesGoal', value: string) {
    onPreferencesChange({ ...preferences, [field]: Number(value) });
  }

  return <div className="profile-page">
    <div className="profile-page-heading"><div><div className="eyebrow">ACCOUNT & PREFERENCES</div><h1>My profile</h1><p>Your personal details, health goals and data controls.</p></div><div className="profile-privacy-status"><ShieldCheck size={16} /><span><strong>Private to this browser</strong><small>Demo data is stored locally</small></span></div></div>

    <div className="profile-layout">
      <div className="profile-main-column">
        <form className="panel profile-section profile-details-form" onSubmit={submit}>
          <div className="profile-section-heading"><span className="profile-section-icon"><UserRound size={17} /></span><div><h2>Personal information</h2><p>Information about you and your emergency profile.</p></div></div>
          <div className="profile-input-grid">
            <label>Full name<input value={profile.name} onChange={event => onChange('name', event.target.value)} placeholder="Your name" /></label>
            <label>Age<input type="number" min="1" max="120" value={profile.age} onChange={event => onChange('age', event.target.value)} placeholder="Age" /></label>
            <label>Gender<select value={profile.gender} onChange={event => onChange('gender', event.target.value)}><option value="">Prefer not to say</option><option>Woman</option><option>Man</option><option>Non-binary</option><option>Self-describe</option></select></label>
            <label>Blood type<select value={profile.bloodType} onChange={event => onChange('bloodType', event.target.value)}><option value="">Not provided</option>{['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(value => <option key={value}>{value}</option>)}</select></label>
            <label>Height (cm)<input type="number" min="50" max="260" step="0.1" value={height} onChange={event => setHeight(event.target.value)} placeholder="Add height" /></label>
            <label>Weight (kg)<input type="number" min="20" max="400" step="0.1" value={weight} onChange={event => setWeight(event.target.value)} placeholder="Add weight" /></label>
          </div>
          <div className="profile-subsection-heading"><HeartPulse size={15} /><span>Emergency medical profile</span></div>
          <div className="profile-input-grid">
            <label>Known allergies<input value={profile.allergies} onChange={event => onChange('allergies', event.target.value)} placeholder="None recorded" /></label>
            <label>Current medications<input value={profile.medications} onChange={event => onChange('medications', event.target.value)} placeholder="Optional" /></label>
            <label className="profile-field-wide">Medical conditions or notes<textarea rows={3} value={profile.medicalConditions} onChange={event => onChange('medicalConditions', event.target.value)} placeholder="Optional notes for an emergency contact" /></label>
          </div>
          <div className="profile-subsection-heading"><Activity size={15} /><span>Emergency contact</span></div>
          <div className="profile-input-grid">
            <label>Contact name<input value={profile.contactName} onChange={event => onChange('contactName', event.target.value)} placeholder="Contact name" /></label>
            <label>Phone number<input type="tel" value={profile.contactPhone} onChange={event => onChange('contactPhone', event.target.value)} placeholder="+254..." /></label>
            <label>Preferred language<select value={profile.preferredLanguage} onChange={event => onChange('preferredLanguage', event.target.value)}><option>English</option><option>Kiswahili</option><option>Sheng</option><option>Other</option></select></label>
          </div>
          <div className="profile-form-actions"><span>Health details are optional and remain in this browser.</span><button className="button button-primary" type="submit"><Check size={15} /> Save profile</button></div>
          {savedNotice && <p className="profile-saved-note"><Check size={14} /> Profile saved to this browser.</p>}
        </form>

        <section className="panel profile-section profile-goals-section">
          <div className="profile-section-heading"><span className="profile-section-icon goals-icon"><Activity size={17} /></span><div><h2>Daily goals</h2><p>Set personal targets for your dashboard.</p></div></div>
          <div className="profile-goal-grid">
            <label><span>Steps</span><div><input type="number" min="1000" max="50000" step="500" value={preferences.stepGoal} onChange={event => updateGoal('stepGoal', event.target.value)} /><small>steps / day</small></div></label>
            <label><span>Calories</span><div><input type="number" min="500" max="10000" step="50" value={preferences.calorieGoal} onChange={event => updateGoal('calorieGoal', event.target.value)} /><small>kcal / day</small></div></label>
            <label><span>Exercise time</span><div><input type="number" min="5" max="300" step="5" value={preferences.exerciseMinutesGoal} onChange={event => updateGoal('exerciseMinutesGoal', event.target.value)} /><small>minutes / day</small></div></label>
          </div>
          <p className="profile-goal-note">Goals are personal targets, not medical recommendations.</p>
        </section>
      </div>

      <aside className="profile-side-column">
        <section className="panel profile-section appearance-section">
          <div className="profile-section-heading"><span className="profile-section-icon appearance-icon"><Palette size={17} /></span><div><h2>Appearance</h2><p>Choose a mode, palette and font independently.</p></div></div>
          <div className="appearance-controls">
            <label className="appearance-setting" htmlFor="appearance-mode">
              <span>Appearance mode</span>
              <select id="appearance-mode" value={appearance.mode} onChange={event => {
                const mode = event.currentTarget.value;
                if (isAppearanceMode(mode)) onAppearanceChange({ ...appearance, mode });
              }}>
                <option value="system">System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </label>
            <fieldset className="appearance-palette-field">
              <legend>Colour palette</legend>
              <div className="profile-theme-options" role="group" aria-label="Colour palette">
                {appearancePalettes.map(option => <button key={option.id} type="button" className={`profile-theme-option ${appearance.paletteId === option.id ? 'selected' : ''}`} onClick={() => onAppearanceChange({ ...appearance, paletteId: option.id })} aria-pressed={appearance.paletteId === option.id}>
                  <span className="profile-theme-swatch" aria-hidden="true"><i style={{ background: option.light.accent }} /><i style={{ background: option.dark.accent }} /></span>
                  <span>{option.name}</span>{appearance.paletteId === option.id && <Check size={14} />}
                </button>)}
              </div>
            </fieldset>
            <label className="appearance-setting" htmlFor="appearance-font">
              <span>Font</span>
              <select id="appearance-font" value={appearance.fontId} onChange={event => {
                const fontId = event.currentTarget.value;
                if (isFontId(fontId)) onAppearanceChange({ ...appearance, fontId });
              }}>
                {fontOptions.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
              </select>
            </label>
          </div>
        </section>

        <section className="panel profile-section measurements-section">
          <div className="profile-section-heading"><span className="profile-section-icon measurements-icon"><Weight size={17} /></span><div><h2>Latest measurements</h2><p>Height and weight are timestamped health records.</p></div></div>
          <div className="measurement-summary"><div><span>HEIGHT</span><strong>{currentHeight === null ? '—' : `${currentHeight} cm`}</strong></div><div><span>WEIGHT</span><strong>{currentWeight === null ? '—' : `${currentWeight} kg`}</strong></div></div>
        </section>

        <section className="panel profile-section data-management-section">
          <div className="profile-section-heading"><span className="profile-section-icon data-icon"><ShieldCheck size={17} /></span><div><h2>Personal data</h2><p>Export or clear locally stored profile and health records.</p></div></div>
          <button className="profile-data-action" onClick={onExport}><Download size={16} /><span><strong>Export my data</strong><small>Download profile, goals and health history as JSON</small></span></button>
          <button className="profile-data-action delete-action" onClick={() => setShowDelete(true)}><Trash2 size={16} /><span><strong>Delete personal data</strong><small>Clear profile and stored health records from this browser</small></span></button>
          <p className="profile-data-warning">This prototype stores demo and manually entered data in browser storage. Avoid entering sensitive real medical information.</p>
        </section>
      </aside>
    </div>

    {showDelete && <div className="health-modal-backdrop" role="presentation" onMouseDown={event => event.target === event.currentTarget && setShowDelete(false)}><section className="health-modal profile-delete-modal" role="dialog" aria-modal="true" aria-labelledby="delete-profile-title"><div className="health-modal-heading"><div><span className="eyebrow">DATA MANAGEMENT</span><h2 id="delete-profile-title">Delete personal data?</h2></div><button className="icon-button" onClick={() => setShowDelete(false)} aria-label="Close delete confirmation"><X size={17} /></button></div><p>This clears your profile details, health records, dashboard preferences and appearance settings from this browser. This cannot be undone.</p><div className="manage-actions"><button className="health-today-button" onClick={() => setShowDelete(false)}>Cancel</button><button className="button button-danger" onClick={() => { onDelete(); setShowDelete(false); }}><Trash2 size={14} /> Delete data</button></div></section></div>}
  </div>;
}

export default MyProfile;
