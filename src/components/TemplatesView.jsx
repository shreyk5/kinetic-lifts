import React, { useMemo, useState } from 'react';
import { EXERCISE_CATEGORIES } from '../data/exerciseCatalog';
import { formatEffort } from '../utils/progressionEngine';

export default function TemplatesView({
  templates,
  catalog,
  workoutsHistory,
  notation,
  hasActiveWorkout,
  onStartTemplate,
  onStartEmptyWorkout,
  onResumeWorkout,
  onSaveTemplate,
  onDeleteTemplate,
}) {
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerCategory, setPickerCategory] = useState('All');

  const catalogById = useMemo(
    () => Object.fromEntries(catalog.map((e) => [e.id, e])),
    [catalog]
  );

  const openNewTemplate = () => {
    setEditingTemplate({
      id: `tpl-${Date.now()}`,
      name: 'Custom Strength & Calisthenics',
      description: 'Focused progressive overload template.',
      isNew: true,
      exercises: [
        {
          exerciseId: 'weighted-pull-up',
          supersetGroup: '',
          repRange: [6, 10],
          goalRpe: 8.0,
          loadStep: 2.5,
          restSec: 150,
          setBlueprint: [{ type: 'W' }, { type: '1' }, { type: '1' }, { type: '1' }],
        },
      ],
    });
  };

  const openEditTemplate = (tpl) => {
    setEditingTemplate(JSON.parse(JSON.stringify(tpl)));
  };

  const duplicateTemplate = (tpl) => {
    const copy = JSON.parse(JSON.stringify(tpl));
    copy.id = `tpl-${Date.now()}`;
    copy.name = `${tpl.name} (Copy)`;
    onSaveTemplate(copy);
  };

  const getLastDoneDate = (tplId) => {
    const matches = workoutsHistory
      .filter((w) => w.templateId === tplId)
      .sort((a, b) => b.date.localeCompare(a.date));
    return matches[0]?.date || null;
  };

  // --- Template Editor Mode ---
  if (editingTemplate) {
    const filteredCatalog = catalog.filter((ex) => {
      const catOk = pickerCategory === 'All' || ex.category === pickerCategory;
      const q = pickerSearch.trim().toLowerCase();
      const qOk =
        !q ||
        ex.name.toLowerCase().includes(q) ||
        ex.muscles.toLowerCase().includes(q) ||
        ex.category.toLowerCase().includes(q);
      return catOk && qOk;
    });

    const updateTplEx = (idx, updater) => {
      setEditingTemplate((prev) => ({
        ...prev,
        exercises: prev.exercises.map((item, i) => (i === idx ? updater(item) : item)),
      }));
    };

    const moveTplEx = (idx, dir) => {
      const target = idx + dir;
      if (target < 0 || target >= editingTemplate.exercises.length) return;
      const arr = [...editingTemplate.exercises];
      const [picked] = arr.splice(idx, 1);
      arr.splice(target, 0, picked);
      setEditingTemplate((prev) => ({ ...prev, exercises: arr }));
    };

    const removeTplEx = (idx) => {
      setEditingTemplate((prev) => ({
        ...prev,
        exercises: prev.exercises.filter((_, i) => i !== idx),
      }));
    };

    const appendExerciseToTemplate = (meta) => {
      setEditingTemplate((prev) => ({
        ...prev,
        exercises: [
          ...prev.exercises,
          {
            exerciseId: meta.id,
            supersetGroup: '',
            repRange: [...meta.defaultRepRange],
            goalRpe: meta.defaultGoalRpe,
            loadStep: meta.defaultLoadStep,
            restSec: meta.defaultRestSec,
            setBlueprint: [{ type: '1' }, { type: '1' }, { type: '1' }],
          },
        ],
      }));
    };

    const handleCommitTemplate = (e) => {
      e.preventDefault();
      if (!editingTemplate.name.trim() || editingTemplate.exercises.length === 0) return;
      const clean = { ...editingTemplate };
      delete clean.isNew;
      onSaveTemplate(clean);
      setEditingTemplate(null);
    };

    return (
      <section aria-label="Template Studio Editor" style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
          <div>
            <h1>{editingTemplate.isNew ? 'Create Workout Template' : 'Edit Workout Template'}</h1>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Configure exercises, sets, supersets, and per-exercise RPE/RIR & rep-range targets.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setEditingTemplate(null)}>
              Cancel
            </button>
            <button id="save-template-btn" type="button" className="btn btn-primary" onClick={handleCommitTemplate}>
              Save Template
            </button>
          </div>
        </div>

        <div className="split-studio">
          {/* Left: Template Details & Exercise Group */}
          <form onSubmit={handleCommitTemplate} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="surface-card" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
                  Template Name
                </label>
                <input
                  id="template-name-input"
                  type="text"
                  className="text-input"
                  value={editingTemplate.name}
                  onChange={(e) => setEditingTemplate({ ...editingTemplate, name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
                  Notes / Focus
                </label>
                <input
                  type="text"
                  className="text-input"
                  value={editingTemplate.description || ''}
                  onChange={(e) => setEditingTemplate({ ...editingTemplate, description: e.target.value })}
                  placeholder="Optional session focus..."
                />
              </div>
            </div>

            {editingTemplate.exercises.map((exItem, idx) => {
              const meta = catalogById[exItem.exerciseId] || {
                name: exItem.exerciseId,
                category: 'Custom',
                loadMode: 'external',
              };
              const hasWarmup = exItem.setBlueprint.some((s) => s.type === 'W');
              const workingCount = exItem.setBlueprint.filter((s) => s.type !== 'W').length;

              const rebuildBlueprint = (warmupFlag, workCnt) => {
                const nextBp = [];
                if (warmupFlag) nextBp.push({ type: 'W' });
                for (let i = 0; i < Math.max(1, workCnt); i += 1) {
                  nextBp.push({ type: '1' });
                }
                return nextBp;
              };

              return (
                <div key={`${exItem.exerciseId}-${idx}`} className="surface-card" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <span className="badge badge-neutral mono">#{idx + 1}</span>
                        {exItem.supersetGroup && (
                          <span className="badge badge-superset mono">{exItem.supersetGroup}</span>
                        )}
                        <h3>{meta.name}</h3>
                        <span className="badge badge-neutral">{meta.category}</span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '0.25rem' }}>
                      <button
                        type="button"
                        className="btn btn-ghost mono"
                        onClick={() => moveTplEx(idx, -1)}
                        disabled={idx === 0}
                        title="Move up"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost mono"
                        onClick={() => moveTplEx(idx, 1)}
                        disabled={idx === editingTemplate.exercises.length - 1}
                        title="Move down"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ color: 'var(--status-danger)' }}
                        onClick={() => removeTplEx(idx)}
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {/* Per-Exercise Goal RPE Slider */}
                  <div className="sub-panel">
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', marginBottom: '0.2rem' }}>
                      <span style={{ color: 'var(--text-secondary)' }}>Per-Exercise Effort Target</span>
                      <strong className="mono" style={{ color: 'var(--accent-primary)' }}>
                        {formatEffort(exItem.goalRpe, notation)}
                      </strong>
                    </div>
                    <input
                      type="range"
                      min="6"
                      max="10"
                      step="0.5"
                      value={exItem.goalRpe}
                      onChange={(e) => updateTplEx(idx, (it) => ({ ...it, goalRpe: Number(e.target.value) }))}
                    />
                  </div>

                  {/* Sets, Rep Range, Step, Superset */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(115px, 1fr))', gap: '0.5rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.73rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
                        Working Sets
                      </label>
                      <select
                        className="select-input mono"
                        value={workingCount}
                        onChange={(e) =>
                          updateTplEx(idx, (it) => ({
                            ...it,
                            setBlueprint: rebuildBlueprint(hasWarmup, Number(e.target.value)),
                          }))
                        }
                      >
                        {[1, 2, 3, 4, 5, 6].map((n) => (
                          <option key={n} value={n}>
                            {n} sets
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.73rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
                        Warmup Set
                      </label>
                      <select
                        className="select-input"
                        value={hasWarmup ? 'yes' : 'no'}
                        onChange={(e) =>
                          updateTplEx(idx, (it) => ({
                            ...it,
                            setBlueprint: rebuildBlueprint(e.target.value === 'yes', workingCount),
                          }))
                        }
                      >
                        <option value="yes">1 Warmup (W)</option>
                        <option value="no">None</option>
                      </select>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.73rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
                        Min–Max Reps
                      </label>
                      <div style={{ display: 'flex', gap: '0.25rem' }}>
                        <input
                          type="number"
                          min="1"
                          max="30"
                          className="text-input mono"
                          style={{ padding: '0.45rem' }}
                          value={exItem.repRange[0]}
                          onChange={(e) =>
                            updateTplEx(idx, (it) => ({
                              ...it,
                              repRange: [Math.max(1, Number(e.target.value)), Math.max(Number(e.target.value) + 1, it.repRange[1])],
                            }))
                          }
                        />
                        <input
                          type="number"
                          min="2"
                          max="40"
                          className="text-input mono"
                          style={{ padding: '0.45rem' }}
                          value={exItem.repRange[1]}
                          onChange={(e) =>
                            updateTplEx(idx, (it) => ({
                              ...it,
                              repRange: [it.repRange[0], Math.max(it.repRange[0] + 1, Number(e.target.value))],
                            }))
                          }
                        />
                      </div>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.73rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
                        Superset
                      </label>
                      <select
                        className="select-input mono"
                        value={exItem.supersetGroup || ''}
                        onChange={(e) => updateTplEx(idx, (it) => ({ ...it, supersetGroup: e.target.value }))}
                      >
                        <option value="">None</option>
                        <option value="A1">A1</option>
                        <option value="A2">A2</option>
                        <option value="B1">B1</option>
                        <option value="B2">B2</option>
                      </select>
                    </div>
                  </div>
                </div>
              );
            })}
          </form>

          {/* Right (or Stacked on Mobile): Exercise Library Picker */}
          <div className="surface-card" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
            <div>
              <h2>Add Exercises to Template</h2>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                Tap any movement below to append it to &ldquo;{editingTemplate.name}&rdquo;.
              </p>
            </div>

            <input
              type="text"
              className="text-input"
              placeholder="Search Weighted Pull-Up, Muscle-Up, Squat..."
              value={pickerSearch}
              onChange={(e) => setPickerSearch(e.target.value)}
            />

            <div style={{ display: 'flex', gap: '0.35rem', overflowX: 'auto', paddingBottom: '0.2rem' }}>
              {EXERCISE_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`segmented-btn ${pickerCategory === cat ? 'active' : ''}`}
                  style={{ border: '1px solid var(--border-subtle)' }}
                  onClick={() => setPickerCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', maxHeight: '440px', overflowY: 'auto' }}>
              {filteredCatalog.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  className="sub-panel"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    textAlign: 'left',
                    gap: '0.5rem',
                  }}
                  onClick={() => appendExerciseToTemplate(ex)}
                >
                  <div>
                    <div style={{ fontSize: '0.83rem', fontWeight: 600 }}>{ex.name}</div>
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                      {ex.category} · {ex.muscles}
                    </div>
                  </div>
                  <span className="badge badge-accent">+ Add</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    );
  }

  // --- Default Templates Dashboard ---
  return (
    <section aria-label="Workout Templates" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {hasActiveWorkout && (
        <div
          className="surface-card"
          style={{
            padding: '0.9rem 1.1rem',
            borderColor: 'var(--accent-primary)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div>
            <span className="badge badge-accent">Session In Progress</span>
            <p style={{ fontSize: '0.84rem', marginTop: '0.25rem' }}>
              You have an active workout underway. Resume where you left off anytime.
            </p>
          </div>
          <button type="button" className="btn btn-primary" onClick={onResumeWorkout}>
            Resume Active Workout →
          </button>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
        <div>
          <h1>Workout Templates</h1>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
            Launch a structured workout with smart e1RM load & rep prescriptions, or build a custom template.
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button
            id="start-empty-workout-btn"
            type="button"
            className="btn btn-secondary"
            onClick={onStartEmptyWorkout}
          >
            Start Empty Session
          </button>
          <button
            id="create-template-btn"
            type="button"
            className="btn btn-primary"
            onClick={openNewTemplate}
          >
            + New Template
          </button>
        </div>
      </div>

      <div className="grid-cards">
        {templates.map((tpl) => {
          const lastDone = getLastDoneDate(tpl.id);
          const totalSets = tpl.exercises.reduce((acc, ex) => acc + ex.setBlueprint.length, 0);

          return (
            <article
              key={tpl.id}
              className="surface-card"
              style={{ padding: '1.1rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1rem' }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  <span className="mono">{lastDone ? `Last: ${lastDone}` : 'Ready to launch'}</span>
                  <span className="mono">{totalSets} sets</span>
                </div>

                <div>
                  <h2>{tpl.name}</h2>
                  {tpl.description && (
                    <p style={{ fontSize: '0.79rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                      {tpl.description}
                    </p>
                  )}
                </div>

                {/* Exercise Breakdown with Per-Exercise RPE/RIR Goals */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  {tpl.exercises.map((ex, i) => {
                    const meta = catalogById[ex.exerciseId] || { name: ex.exerciseId };
                    return (
                      <div
                        key={`${ex.exerciseId}-${i}`}
                        className="sub-panel"
                        style={{
                          padding: '0.48rem 0.65rem',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.4rem',
                        }}
                      >
                        <div style={{ fontSize: '0.8rem', fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {ex.supersetGroup && (
                            <span className="badge badge-superset mono" style={{ marginRight: '0.35rem' }}>
                              {ex.supersetGroup}
                            </span>
                          )}
                          {meta.name}
                        </div>
                        <span className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', flexShrink: 0 }}>
                          {ex.repRange[0]}–{ex.repRange[1]} @ {formatEffort(ex.goalRpe, notation)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                <button
                  id={`launch-${tpl.id}`}
                  type="button"
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  onClick={() => onStartTemplate(tpl)}
                >
                  Start Workout →
                </button>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.35rem' }}>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ flex: 1, fontSize: '0.76rem' }}
                    onClick={() => openEditTemplate(tpl)}
                  >
                    Edit Goals & Sets
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ fontSize: '0.76rem' }}
                    onClick={() => duplicateTemplate(tpl)}
                  >
                    Duplicate
                  </button>
                  {templates.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ fontSize: '0.76rem', color: 'var(--status-danger)' }}
                      onClick={() => onDeleteTemplate(tpl.id)}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
