import React, { useMemo, useState } from 'react';
import { formatEffort, formatLoad, getSystemMass, computeE1RM } from '../utils/progressionEngine';
import SparkChart from './SparkChart';

export default function BodyweightHistoryView({
  bodyweightLogs,
  workouts,
  catalog,
  notation,
  onAddBodyweight,
  onDeleteBodyweight,
  onDeleteWorkout,
  onExportJSON,
  onImportJSON,
  onExportCSV,
  onResetDemo,
}) {
  const sortedBw = useMemo(
    () => [...bodyweightLogs].sort((a, b) => a.date.localeCompare(b.date)),
    [bodyweightLogs]
  );
  const latestBw = sortedBw.length ? sortedBw[sortedBw.length - 1].weightKg : 78.0;

  const [weightInput, setWeightInput] = useState(latestBw);
  const [dateInput, setDateInput] = useState(() => new Date().toISOString().slice(0, 10));
  const [noteInput, setNoteInput] = useState('');

  const catalogById = useMemo(
    () => Object.fromEntries(catalog.map((e) => [e.id, e])),
    [catalog]
  );

  const avgRecent = useMemo(() => {
    const slice = sortedBw.slice(-7);
    if (!slice.length) return latestBw;
    const sum = slice.reduce((acc, item) => acc + Number(item.weightKg), 0);
    return +(sum / slice.length).toFixed(1);
  }, [sortedBw, latestBw]);

  const netChange = useMemo(() => {
    if (sortedBw.length < 2) return 0;
    return +(sortedBw[sortedBw.length - 1].weightKg - sortedBw[0].weightKg).toFixed(1);
  }, [sortedBw]);

  const chartPoints = sortedBw.map((entry) => ({
    label: entry.date,
    value: Number(entry.weightKg),
  }));

  const handleSaveWeight = (e) => {
    e.preventDefault();
    const num = +Number(weightInput).toFixed(1);
    if (!num || num < 30 || num > 250) return;
    onAddBodyweight({
      date: dateInput,
      weightKg: num,
      note: noteInput.trim(),
    });
    setNoteInput('');
  };

  const handleFileImport = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        onImportJSON(parsed);
      } catch {
        alert('Invalid backup JSON file.');
      }
    };
    reader.readAsText(file);
  };

  const sortedWorkouts = useMemo(
    () => [...workouts].sort((a, b) => b.date.localeCompare(a.date)),
    [workouts]
  );

  return (
    <section aria-label="Bodyweight and Workout History" style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
      <div>
        <h1>Bodyweight & Session History</h1>
        <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
          Bodyweight logs automatically link into Weighted Calisthenics system mass (BW + Belt) and next-session load suggestions.
        </p>
      </div>

      {/* Top Split: Bodyweight Logger + Trend Curve */}
      <div className="split-studio">
        {/* Left: Trend Chart & Summary Metrics */}
        <div className="surface-card" style={{ padding: '1.1rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div className="metric-grid">
            <div className="sub-panel">
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Current Bodyweight</div>
              <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--accent-primary)', marginTop: '0.1rem' }}>
                {latestBw.toFixed(1)} kg
              </div>
              <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>Active in Calisthenics math</div>
            </div>

            <div className="sub-panel">
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Rolling 7-Log Avg</div>
              <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 700, marginTop: '0.1rem' }}>
                {avgRecent.toFixed(1)} kg
              </div>
              <div className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                Net change: {netChange > 0 ? `+${netChange}` : netChange} kg
              </div>
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.4rem', color: 'var(--text-secondary)' }}>
              Bodyweight Trend (kg)
            </div>
            <SparkChart points={chartPoints} unit="kg" height={175} />
          </div>

          {/* Weigh-in History Rows */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Recent Weigh-Ins</div>
            {[...sortedBw]
              .reverse()
              .slice(0, 6)
              .map((entry) => (
                <div
                  key={entry.id}
                  className="sub-panel"
                  style={{
                    padding: '0.5rem 0.75rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                    <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {entry.date}
                    </span>
                    <strong className="mono" style={{ fontSize: '0.88rem' }}>
                      {Number(entry.weightKg).toFixed(1)} kg
                    </strong>
                    {entry.note && (
                      <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>· {entry.note}</span>
                    )}
                  </div>
                  {sortedBw.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ padding: '0.2rem 0.45rem', fontSize: '0.74rem' }}
                      onClick={() => onDeleteBodyweight(entry.id)}
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
          </div>
        </div>

        {/* Right: Quick Tactile Weigh-In Logger + Data Portability */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <form
            onSubmit={handleSaveWeight}
            className="surface-card"
            style={{ padding: '1.1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}
          >
            <h2>Log Current Bodyweight</h2>

            <div className="stepper-box">
              <div>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>Weight (kg)</div>
                <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 700 }}>
                  {Number(weightInput).toFixed(1)} kg
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                {[-0.5, -0.1, 0.1, 0.5].map((d) => (
                  <button
                    key={d}
                    type="button"
                    className="stepper-btn mono"
                    onClick={() => setWeightInput((prev) => Math.max(35, +(Number(prev) + d).toFixed(1)))}
                  >
                    {d > 0 ? `+${d}` : d}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
                  Date
                </label>
                <input
                  type="date"
                  className="text-input mono"
                  value={dateInput}
                  onChange={(e) => setDateInput(e.target.value)}
                  required
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
                  Direct Entry (kg)
                </label>
                <input
                  id="direct-bw-input"
                  type="number"
                  step="0.1"
                  min="30"
                  max="250"
                  className="text-input mono"
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
                Context Note (Optional)
              </label>
              <input
                type="text"
                className="text-input"
                placeholder="e.g., Morning fasted, post-training..."
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
              />
            </div>

            <button id="log-bodyweight-btn" type="submit" className="btn btn-primary">
              Save Weigh-In
            </button>
          </form>

          {/* Local-First Backup & Export */}
          <div className="surface-card" style={{ padding: '1.1rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            <div>
              <h3>Local Storage & Data Portability</h3>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                All workouts, templates, and weigh-ins persist offline in IndexedDB + localStorage.
              </p>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              <button type="button" className="btn btn-secondary" onClick={onExportCSV}>
                Export CSV
              </button>
              <button type="button" className="btn btn-secondary" onClick={onExportJSON}>
                Backup JSON
              </button>
              <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                Import JSON
                <input type="file" accept="application/json" style={{ display: 'none' }} onChange={handleFileImport} />
              </label>
              <button type="button" className="btn btn-ghost" style={{ fontSize: '0.76rem' }} onClick={onResetDemo}>
                Reset Demo Seed
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Completed Workouts Feed */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <h2>Completed Workouts ({sortedWorkouts.length})</h2>
        <div className="grid-cards">
          {sortedWorkouts.map((wk) => (
            <article key={wk.id} className="surface-card" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                <div>
                  <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    {wk.date} · {Math.round((wk.durationSec || 0) / 60)} min · BW {wk.bodyweightKg} kg
                  </div>
                  <h3 style={{ marginTop: '0.15rem' }}>{wk.name}</h3>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: '0.2rem 0.45rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}
                  onClick={() => onDeleteWorkout(wk.id)}
                  title="Delete workout log"
                >
                  ✕
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {wk.exercises.map((ex, idx) => {
                  const meta = catalogById[ex.exerciseId] || {
                    name: ex.exerciseId,
                    loadMode: 'external',
                  };
                  const working = ex.sets.filter((s) => s.type !== 'W');
                  const top = working[0] || ex.sets[0];
                  if (!top) return null;
                  const topSys = getSystemMass(meta.loadMode, top.load, wk.bodyweightKg);
                  const topE1rm = Math.round(computeE1RM(topSys, top.reps, top.rpe));

                  return (
                    <div key={`${ex.exerciseId}-${idx}`} className="sub-panel" style={{ padding: '0.55rem 0.7rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 600 }}>
                        <span>{meta.name}</span>
                        <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--accent-primary)' }}>
                          e1RM {topE1rm} kg
                        </span>
                      </div>
                      <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                        {ex.sets
                          .map((s) => `${s.type === 'W' ? '[W] ' : ''}${formatLoad(meta.loadMode, s.load)}×${s.reps} (${formatEffort(s.rpe, notation)})`)
                          .join(' · ')}
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
