import React, { useMemo, useState } from 'react';
import { EXERCISE_CATEGORIES } from '../data/exerciseCatalog';
import { computeE1RM, formatEffort, formatLoad, getSystemMass } from '../utils/progressionEngine';
import { getExerciseHistorySeries } from '../utils/storage';
import SparkChart from './SparkChart';

export default function ExercisesCatalogView({
  catalog,
  workoutsHistory,
  currentBodyweight,
  notation,
  onCreateCustomExercise,
}) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [selectedId, setSelectedId] = useState('weighted-pull-up');
  const [showCreateForm, setShowCreateForm] = useState(false);

  const [newName, setNewName] = useState('');
  const [newCat, setNewCat] = useState('Weighted Calisthenics');
  const [newLoadMode, setNewLoadMode] = useState('bw_plus');
  const [newMuscles, setNewMuscles] = useState('');
  const [newGoalRpe, setNewGoalRpe] = useState(8.0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((ex) => {
      const catOk = category === 'All' || ex.category === category;
      const qOk =
        !q ||
        ex.name.toLowerCase().includes(q) ||
        ex.muscles.toLowerCase().includes(q) ||
        ex.category.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [catalog, search, category]);

  const activeEx =
    catalog.find((e) => e.id === selectedId) || filtered[0] || catalog[0];

  const activeHistory = useMemo(
    () => (activeEx ? getExerciseHistorySeries(workoutsHistory, activeEx.id) : []),
    [workoutsHistory, activeEx]
  );

  const e1rmPoints = activeHistory.map((entry) => {
    const best = entry.sets.reduce((acc, s) => {
      const sys = getSystemMass(activeEx.loadMode, s.load, entry.bodyweightKg);
      return Math.max(acc, computeE1RM(sys, s.reps, s.rpe));
    }, 0);
    return { label: entry.date, value: Math.round(best) };
  });

  const handleCreate = (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const id = `custom-${Date.now()}`;
    onCreateCustomExercise({
      id,
      name: newName.trim(),
      category: newCat,
      loadMode: newLoadMode,
      muscles: newMuscles.trim() || 'Compound',
      defaultRepRange: [6, 10],
      defaultGoalRpe: Number(newGoalRpe),
      defaultLoadStep: newLoadMode === 'bw_only' ? 0 : 2.5,
      defaultRestSec: 120,
      cue: 'Custom movement added to your local catalog.',
    });
    setSelectedId(id);
    setNewName('');
    setNewMuscles('');
    setShowCreateForm(false);
  };

  return (
    <section aria-label="Exercise Library" style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
        <div>
          <h1>Standard & Weighted Calisthenics Library</h1>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
            Inspect system-mass physics, personal e1RM progression curves, or add custom exercises.
          </p>
        </div>
        <button
          id="new-custom-exercise-btn"
          type="button"
          className="btn btn-primary"
          onClick={() => setShowCreateForm((v) => !v)}
        >
          {showCreateForm ? 'Close Builder' : '+ Custom Exercise'}
        </button>
      </div>

      {showCreateForm && (
        <form
          onSubmit={handleCreate}
          className="surface-card"
          style={{ padding: '1.1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.75rem', alignItems: 'end' }}
        >
          <div>
            <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
              Exercise Name
            </label>
            <input
              type="text"
              className="text-input"
              placeholder="e.g., One-Arm Assisted Chin-Up"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              required
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
              Category
            </label>
            <select className="select-input" value={newCat} onChange={(e) => setNewCat(e.target.value)}>
              {EXERCISE_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
              Load Physics
            </label>
            <select className="select-input" value={newLoadMode} onChange={(e) => setNewLoadMode(e.target.value)}>
              <option value="bw_plus">Bodyweight + External (Belt/Vest/Assist)</option>
              <option value="bw_only">Bodyweight Only</option>
              <option value="external">External Weight (Barbell/DB/Cable)</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
              Primary Muscles
            </label>
            <input
              type="text"
              className="text-input"
              placeholder="e.g., Lats, Biceps"
              value={newMuscles}
              onChange={(e) => setNewMuscles(e.target.value)}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
              Default Target RPE
            </label>
            <select className="select-input mono" value={newGoalRpe} onChange={(e) => setNewGoalRpe(e.target.value)}>
              {[7.0, 7.5, 8.0, 8.5, 9.0, 9.5].map((r) => (
                <option key={r} value={r}>
                  {formatEffort(r, notation)}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn btn-primary">
            Add to Catalog
          </button>
        </form>
      )}

      <div className="split-studio">
        {/* Left: Searchable Catalog */}
        <div className="surface-card" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <input
            id="catalog-search-input"
            type="text"
            className="text-input"
            placeholder="Search exercises or target muscles..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <div style={{ display: 'flex', gap: '0.35rem', overflowX: 'auto', paddingBottom: '0.2rem' }}>
            {EXERCISE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`segmented-btn ${category === cat ? 'active' : ''}`}
                style={{ border: '1px solid var(--border-subtle)' }}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '0.55rem' }}>
            {filtered.map((ex) => {
              const isSelected = activeEx?.id === ex.id;
              const loadTag =
                ex.loadMode === 'bw_plus' ? 'BW + kg' : ex.loadMode === 'bw_only' ? 'BW Only' : 'External kg';
              return (
                <button
                  key={ex.id}
                  type="button"
                  className="sub-panel"
                  style={{
                    textAlign: 'left',
                    borderColor: isSelected ? 'var(--accent-primary)' : 'var(--border-subtle)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: '0.5rem',
                  }}
                  onClick={() => setSelectedId(ex.id)}
                >
                  <div>
                    <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>{ex.name}</div>
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '0.12rem' }}>
                      {ex.muscles}
                    </div>
                  </div>
                  <span className="badge badge-neutral mono">{loadTag}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Selected Exercise Analytics & Physics */}
        {activeEx && (
          <aside className="surface-card" style={{ padding: '1.1rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div>
              <span className="badge badge-accent">{activeEx.category}</span>
              <h2 style={{ marginTop: '0.35rem' }}>{activeEx.name}</h2>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                {activeEx.cue}
              </p>
            </div>

            <div className="metric-grid">
              <div className="sub-panel">
                <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>Load Mode</div>
                <div className="mono" style={{ fontSize: '0.9rem', fontWeight: 700, marginTop: '0.15rem' }}>
                  {activeEx.loadMode === 'bw_plus'
                    ? `BW (${currentBodyweight}kg) + Belt`
                    : activeEx.loadMode === 'bw_only'
                    ? `Pure BW (${currentBodyweight}kg)`
                    : 'External Load'}
                </div>
              </div>
              <div className="sub-panel">
                <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>Default Goal</div>
                <div className="mono" style={{ fontSize: '0.9rem', fontWeight: 700, marginTop: '0.15rem' }}>
                  {activeEx.defaultRepRange[0]}–{activeEx.defaultRepRange[1]} @ {formatEffort(activeEx.defaultGoalRpe, notation)}
                </div>
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.35rem', color: 'var(--text-secondary)' }}>
                Historical System e1RM (kg)
              </div>
              <SparkChart points={e1rmPoints} unit="kg" height={160} />
            </div>

            {activeHistory.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Logged Sessions</div>
                {[...activeHistory].reverse().map((h) => (
                  <div
                    key={h.workoutId}
                    className="sub-panel mono"
                    style={{ fontSize: '0.76rem', display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}
                  >
                    <span style={{ color: 'var(--text-muted)' }}>{h.date}</span>
                    <span>
                      {h.sets
                        .map((s) => `${formatLoad(activeEx.loadMode, s.load)}×${s.reps}@${s.rpe}`)
                        .join(', ')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </aside>
        )}
      </div>
    </section>
  );
}
