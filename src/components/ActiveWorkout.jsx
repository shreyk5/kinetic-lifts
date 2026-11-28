import React, { useEffect, useMemo, useState } from 'react';
import {
  computeE1RM,
  computeSmartPrescription,
  formatEffort,
  formatLoad,
  getSystemMass,
} from '../utils/progressionEngine';
import { getExerciseHistorySeries, getLastExercisePerformance } from '../utils/storage';
import SparkChart from './SparkChart';

// Clean 7-step effort strip matching the reference design: 6, 7, 7.5, 8, 8.5, 9, 10
const EFFORT_TILES = [6, 7, 7.5, 8, 8.5, 9, 10];

export default function ActiveWorkout({
  activeWorkout,
  catalog,
  workoutsHistory,
  templates,
  notation,
  onUpdateActiveWorkout,
  onStartRestTimer,
  onFinishWorkout,
  onDiscardWorkout,
  onLogBodyweightQuick,
}) {
  const [selectedExIndex, setSelectedExIndex] = useState(0);
  const [expandedSetKey, setExpandedSetKey] = useState(() => {
    const firstEx = activeWorkout.exercises[0];
    if (!firstEx) return null;
    const firstUndoneIdx = firstEx.sets.findIndex((s) => !s.done);
    return `${firstEx.uid}-${firstUndoneIdx >= 0 ? firstUndoneIdx : 0}`;
  });
  const [openWhyKeys, setOpenWhyKeys] = useState({});
  const [openTargetDrawers, setOpenTargetDrawers] = useState({});
  const [openMobileTrendDrawers, setOpenMobileTrendDrawers] = useState({});
  const [quickAddQuery, setQuickAddQuery] = useState('');
  const [showQuickAddList, setShowQuickAddList] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [finishModalOpen, setFinishModalOpen] = useState(false);

  // Elapsed workout clock
  useEffect(() => {
    const updateClock = () => {
      const diff = Math.max(0, Math.floor((Date.now() - activeWorkout.startedAt) / 1000));
      setElapsedSec(diff);
    };
    updateClock();
    const id = setInterval(updateClock, 1000);
    return () => clearInterval(id);
  }, [activeWorkout.startedAt]);

  const catalogById = useMemo(
    () => Object.fromEntries(catalog.map((e) => [e.id, e])),
    [catalog]
  );

  // Enrich exercises & sets with Previous performance + Smart Prescriptions
  const enrichedExercises = useMemo(() => {
    return activeWorkout.exercises.map((exItem) => {
      const meta = catalogById[exItem.exerciseId] || {
        id: exItem.exerciseId,
        name: exItem.exerciseId,
        category: 'Custom',
        loadMode: 'external',
        defaultLoadStep: 2.5,
      };
      const lastSession = getLastExercisePerformance(workoutsHistory, exItem.exerciseId);
      let workingIdx = 0;

      const setsWithRx = exItem.sets.map((s) => {
        if (s.type === 'W') {
          return {
            ...s,
            prevSet: lastSession?.sets?.find((ps) => ps.type === 'W') || null,
            prescription: null,
          };
        }
        const prevWorkingSets = lastSession
          ? lastSession.sets.filter((ps) => ps.type !== 'W')
          : [];
        const prevMatch =
          prevWorkingSets[workingIdx] || prevWorkingSets[prevWorkingSets.length - 1] || null;
        workingIdx += 1;

        if (!prevMatch) {
          return { ...s, prevSet: null, prescription: null };
        }

        const rx = computeSmartPrescription({
          loadMode: meta.loadMode,
          prevLoad: prevMatch.load,
          prevReps: prevMatch.reps,
          prevRpe: prevMatch.rpe,
          prevBodyweight: lastSession.bodyweightKg,
          currentBodyweight: activeWorkout.bodyweightKg,
          goalRpe: exItem.goalRpe,
          repRange: exItem.repRange,
          loadStep: exItem.loadStep || meta.defaultLoadStep || 2.5,
          notation,
        });

        return {
          ...s,
          prevSet: prevMatch,
          prevBodyweight: lastSession.bodyweightKg,
          prescription: rx,
        };
      });

      return {
        ...exItem,
        meta,
        lastSession,
        setsWithRx,
      };
    });
  }, [activeWorkout, catalogById, workoutsHistory, notation]);

  const safeSelectedIdx = Math.min(
    Math.max(0, selectedExIndex),
    Math.max(0, enrichedExercises.length - 1)
  );
  const inspectedEx = enrichedExercises[safeSelectedIdx] || null;

  const totalSets = enrichedExercises.reduce((acc, ex) => acc + ex.sets.length, 0);
  const completedSets = enrichedExercises.reduce(
    (acc, ex) => acc + ex.sets.filter((s) => s.done).length,
    0
  );
  const progressPct = totalSets > 0 ? Math.round((completedSets / totalSets) * 100) : 0;

  const formatClock = (sec) => {
    const hrs = Math.floor(sec / 3600);
    const mins = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
    const secs = String(sec % 60).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${mins}:${secs}` : `${mins}:${secs}`;
  };

  // --- Mutations ---
  const mutateExercise = (exUid, updater) => {
    const nextExercises = activeWorkout.exercises.map((ex) =>
      ex.uid === exUid ? updater(ex) : ex
    );
    onUpdateActiveWorkout({ ...activeWorkout, exercises: nextExercises });
  };

  const adjustSessionBodyweight = (delta) => {
    const nextBw = Math.max(35, +(Number(activeWorkout.bodyweightKg) + delta).toFixed(1));
    onUpdateActiveWorkout({ ...activeWorkout, bodyweightKg: nextBw });
    onLogBodyweightQuick(nextBw);
  };

  const updateSetField = (exUid, setIndex, changes) => {
    mutateExercise(exUid, (ex) => ({
      ...ex,
      sets: ex.sets.map((s, idx) => (idx === setIndex ? { ...s, ...changes } : s)),
    }));
  };

  const cycleSetType = (exUid, setIndex) => {
    const order = ['1', 'W', 'D', 'F'];
    mutateExercise(exUid, (ex) => ({
      ...ex,
      sets: ex.sets.map((s, idx) => {
        if (idx !== setIndex) return s;
        const nextType = order[(order.indexOf(s.type) + 1) % order.length];
        return { ...s, type: nextType };
      }),
    }));
  };

  const advanceToNextUnloggedSet = (currentExUid, currentSetIdx) => {
    for (let eIdx = 0; eIdx < enrichedExercises.length; eIdx += 1) {
      const candEx = enrichedExercises[eIdx];
      const sIdx = candEx.sets.findIndex(
        (st, idx) => !(candEx.uid === currentExUid && idx === currentSetIdx) && !st.done
      );
      if (sIdx !== -1) {
        setExpandedSetKey(`${candEx.uid}-${sIdx}`);
        setSelectedExIndex(eIdx);
        return;
      }
    }
    setExpandedSetKey(null);
  };

  // Used when tapping the left checkbox on a collapsed row
  const toggleCheckboxQuick = (exEnriched, setIndex) => {
    const targetSet = exEnriched.sets[setIndex];
    const nextDone = !targetSet.done;
    updateSetField(exEnriched.uid, setIndex, { done: nextDone });
    if (nextDone) {
      onStartRestTimer(exEnriched.restSec || 120, exEnriched.meta.name);
      if (expandedSetKey === `${exEnriched.uid}-${setIndex}`) {
        advanceToNextUnloggedSet(exEnriched.uid, setIndex);
      }
    }
  };

  // Used by the bottom-right Pill CTA ("Log Set" or "Update Set") inside the expanded panel
  const commitExpandedSet = (exEnriched, setIndex) => {
    const targetSet = exEnriched.sets[setIndex];
    if (!targetSet.done) {
      updateSetField(exEnriched.uid, setIndex, { done: true });
      onStartRestTimer(exEnriched.restSec || 120, exEnriched.meta.name);
      advanceToNextUnloggedSet(exEnriched.uid, setIndex);
    } else {
      // Already logged -> "Update Set" saves edits & collapses cleanly
      setExpandedSetKey(null);
    }
  };

  const updatePerExerciseGoal = (exEnriched, field, rawVal) => {
    const nextExercises = activeWorkout.exercises.map((ex) => {
      if (ex.uid !== exEnriched.uid) return ex;
      const updated = { ...ex };
      if (field === 'goalRpe') updated.goalRpe = Number(rawVal);
      if (field === 'rangeMin') {
        updated.repRange = [Math.min(Number(rawVal), ex.repRange[1] - 1), ex.repRange[1]];
      }
      if (field === 'rangeMax') {
        updated.repRange = [ex.repRange[0], Math.max(Number(rawVal), ex.repRange[0] + 1)];
      }
      if (field === 'loadStep') updated.loadStep = Number(rawVal);
      if (field === 'restSec') updated.restSec = Number(rawVal);
      if (field === 'supersetGroup') updated.supersetGroup = rawVal;

      const lastSession = getLastExercisePerformance(workoutsHistory, updated.exerciseId);
      if (lastSession) {
        let wIdx = 0;
        const prevWorking = lastSession.sets.filter((ps) => ps.type !== 'W');
        updated.sets = updated.sets.map((s) => {
          if (s.type === 'W') return s;
          const prevMatch = prevWorking[wIdx] || prevWorking[prevWorking.length - 1];
          wIdx += 1;
          if (!prevMatch || s.done) return s;
          const rx = computeSmartPrescription({
            loadMode: exEnriched.meta.loadMode,
            prevLoad: prevMatch.load,
            prevReps: prevMatch.reps,
            prevRpe: prevMatch.rpe,
            prevBodyweight: lastSession.bodyweightKg,
            currentBodyweight: activeWorkout.bodyweightKg,
            goalRpe: updated.goalRpe,
            repRange: updated.repRange,
            loadStep: updated.loadStep || exEnriched.meta.defaultLoadStep || 2.5,
            notation,
          });
          return {
            ...s,
            load: rx.sugLoad,
            reps: rx.sugReps,
            rpe: updated.goalRpe,
          };
        });
      }
      return updated;
    });

    onUpdateActiveWorkout({ ...activeWorkout, exercises: nextExercises });
  };

  const addSetToExercise = (exEnriched) => {
    const lastSet = exEnriched.sets[exEnriched.sets.length - 1] || {
      type: '1',
      load: 0,
      reps: exEnriched.repRange[0],
      rpe: exEnriched.goalRpe,
    };
    const newIndex = exEnriched.sets.length;
    mutateExercise(exEnriched.uid, (ex) => ({
      ...ex,
      sets: [
        ...ex.sets,
        {
          type: '1',
          load: lastSet.load,
          reps: lastSet.reps,
          rpe: exEnriched.goalRpe,
          done: false,
        },
      ],
    }));
    setExpandedSetKey(`${exEnriched.uid}-${newIndex}`);
  };

  const removeLastSet = (exEnriched) => {
    if (exEnriched.sets.length <= 1) return;
    mutateExercise(exEnriched.uid, (ex) => ({
      ...ex,
      sets: ex.sets.slice(0, -1),
    }));
  };

  const removeExerciseFromWorkout = (exUid) => {
    const filtered = activeWorkout.exercises.filter((e) => e.uid !== exUid);
    onUpdateActiveWorkout({ ...activeWorkout, exercises: filtered });
    setSelectedExIndex(0);
  };

  const quickAddExercise = (meta) => {
    const lastSession = getLastExercisePerformance(workoutsHistory, meta.id);
    const prevWorking = lastSession ? lastSession.sets.filter((s) => s.type !== 'W') : [];
    const newUid = `ex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const initialSets = [0, 1, 2].map((idx) => {
      const pm = prevWorking[idx] || prevWorking[0];
      const rx = pm
        ? computeSmartPrescription({
            loadMode: meta.loadMode,
            prevLoad: pm.load,
            prevReps: pm.reps,
            prevRpe: pm.rpe,
            prevBodyweight: lastSession.bodyweightKg,
            currentBodyweight: activeWorkout.bodyweightKg,
            goalRpe: meta.defaultGoalRpe,
            repRange: meta.defaultRepRange,
            loadStep: meta.defaultLoadStep || 2.5,
            notation,
          })
        : null;

      return {
        type: '1',
        load: rx ? rx.sugLoad : meta.loadMode === 'external' ? 20 : 0,
        reps: rx ? rx.sugReps : meta.defaultRepRange[0],
        rpe: meta.defaultGoalRpe,
        done: false,
      };
    });

    const nextExercises = [
      ...activeWorkout.exercises,
      {
        uid: newUid,
        exerciseId: meta.id,
        supersetGroup: '',
        repRange: [...meta.defaultRepRange],
        goalRpe: meta.defaultGoalRpe,
        loadStep: meta.defaultLoadStep,
        restSec: meta.defaultRestSec,
        sets: initialSets,
      },
    ];
    onUpdateActiveWorkout({ ...activeWorkout, exercises: nextExercises });
    setSelectedExIndex(nextExercises.length - 1);
    setExpandedSetKey(`${newUid}-0`);
    setQuickAddQuery('');
    setShowQuickAddList(false);
  };

  const sourceTemplate = templates.find((t) => t.id === activeWorkout.templateId) || null;
  const hasTemplateChanges = useMemo(() => {
    if (!sourceTemplate) return false;
    if (sourceTemplate.exercises.length !== activeWorkout.exercises.length) return true;
    for (let i = 0; i < sourceTemplate.exercises.length; i += 1) {
      const tEx = sourceTemplate.exercises[i];
      const aEx = activeWorkout.exercises[i];
      if (
        tEx.exerciseId !== aEx.exerciseId ||
        tEx.goalRpe !== aEx.goalRpe ||
        tEx.repRange[0] !== aEx.repRange[0] ||
        tEx.repRange[1] !== aEx.repRange[1] ||
        tEx.setBlueprint.length !== aEx.sets.length
      ) {
        return true;
      }
    }
    return false;
  }, [sourceTemplate, activeWorkout.exercises]);

  // --- Per-Exercise Target Configurator (Opened via "Target" button in card header or Desktop right pane) ---
  const renderGoalConfigurator = (exEnriched) => (
    <div className="sub-panel" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-primary)' }}>
          Exercise Target Configuration
        </span>
        <span className="tabular" style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
          {exEnriched.repRange[0]}–{exEnriched.repRange[1]} reps · {formatEffort(exEnriched.goalRpe, notation)}
        </span>
      </div>

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: '0.3rem' }}>
          <span style={{ color: 'var(--text-secondary)' }}>Goal Effort</span>
          <strong className="tabular">{formatEffort(exEnriched.goalRpe, notation)}</strong>
        </div>
        <input
          type="range"
          min="6"
          max="10"
          step="0.5"
          value={exEnriched.goalRpe}
          onChange={(e) => updatePerExerciseGoal(exEnriched, 'goalRpe', e.target.value)}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.5rem' }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
            Min Reps
          </label>
          <select
            className="select-input tabular"
            value={exEnriched.repRange[0]}
            onChange={(e) => updatePerExerciseGoal(exEnriched, 'rangeMin', e.target.value)}
          >
            {[2, 3, 4, 5, 6, 8, 10, 12, 15].map((n) => (
              <option key={n} value={n}>
                {n} reps
              </option>
            ))}
          </select>
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
            Max Reps
          </label>
          <select
            className="select-input tabular"
            value={exEnriched.repRange[1]}
            onChange={(e) => updatePerExerciseGoal(exEnriched, 'rangeMax', e.target.value)}
          >
            {[5, 6, 8, 10, 12, 15, 18, 20, 25].map((n) => (
              <option key={n} value={n}>
                {n} reps
              </option>
            ))}
          </select>
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
            Weight Step
          </label>
          {exEnriched.meta.loadMode !== 'bw_only' ? (
            <select
              className="select-input mono"
              value={exEnriched.loadStep || 2.5}
              onChange={(e) => updatePerExerciseGoal(exEnriched, 'loadStep', e.target.value)}
            >
              {[1.0, 1.25, 2.0, 2.5, 5.0].map((st) => (
                <option key={st} value={st}>
                  {st} kg
                </option>
              ))}
            </select>
          ) : (
            <div className="select-input" style={{ color: 'var(--text-muted)' }}>
              Bodyweight
            </div>
          )}
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
            Rest Timer
          </label>
          <select
            className="select-input mono"
            value={exEnriched.restSec || 120}
            onChange={(e) => updatePerExerciseGoal(exEnriched, 'restSec', e.target.value)}
          >
            {[60, 75, 90, 120, 150, 180, 240].map((sec) => (
              <option key={sec} value={sec}>
                {Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
        <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>Superset Pairing</span>
        <select
          className="select-input"
          style={{ width: 'auto', padding: '0.3rem 0.65rem' }}
          value={exEnriched.supersetGroup || ''}
          onChange={(e) => updatePerExerciseGoal(exEnriched, 'supersetGroup', e.target.value)}
        >
          <option value="">None</option>
          <option value="A1">Superset A1</option>
          <option value="A2">Superset A2</option>
          <option value="B1">Superset B1</option>
          <option value="B2">Superset B2</option>
        </select>
      </div>
    </div>
  );

  // --- Live Trends & System Mass Panel (Desktop Right Pane + Optional Mobile Toggle) ---
  const renderExerciseAnalytics = (exEnriched) => {
    const primaryWorking = exEnriched.setsWithRx.find((s) => s.type !== 'W') || exEnriched.setsWithRx[0];
    const sysMassToday = primaryWorking
      ? getSystemMass(exEnriched.meta.loadMode, primaryWorking.load, activeWorkout.bodyweightKg)
      : activeWorkout.bodyweightKg;

    const historySeries = getExerciseHistorySeries(workoutsHistory, exEnriched.exerciseId);
    const e1rmPoints = historySeries.map((entry) => {
      const best = entry.sets.reduce((acc, s) => {
        const sys = getSystemMass(exEnriched.meta.loadMode, s.load, entry.bodyweightKg);
        return Math.max(acc, computeE1RM(sys, s.reps, s.rpe));
      }, 0);
      return { label: entry.date, value: Math.round(best) };
    });

    const liveTopE1rm = primaryWorking
      ? Math.round(computeE1RM(sysMassToday, primaryWorking.reps, primaryWorking.rpe))
      : 0;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div className="metric-grid">
          <div className="sub-panel">
            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>System Mass</div>
            <div className="mono" style={{ fontSize: '1.08rem', fontWeight: 700, marginTop: '0.15rem' }}>
              {sysMassToday.toFixed(1)} kg
            </div>
            <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.1rem' }}>
              {exEnriched.meta.loadMode === 'bw_plus'
                ? `${activeWorkout.bodyweightKg} BW + ${primaryWorking?.load || 0}`
                : exEnriched.meta.loadMode === 'bw_only'
                ? `${activeWorkout.bodyweightKg} BW`
                : 'External load'}
            </div>
          </div>

          <div className="sub-panel">
            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>Est. System 1RM</div>
            <div className="mono" style={{ fontSize: '1.08rem', fontWeight: 700, marginTop: '0.15rem' }}>
              {liveTopE1rm ? `${liveTopE1rm} kg` : '—'}
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.1rem' }}>
              RIR-adjusted Epley
            </div>
          </div>
        </div>

        <div>
          <div style={{ fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.4rem', color: 'var(--text-secondary)' }}>
            Historical Est. 1RM
          </div>
          <SparkChart points={e1rmPoints} unit="kg" height={150} />
        </div>

        {historySeries.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
              Recent Sessions
            </div>
            {historySeries
              .slice(-3)
              .reverse()
              .map((h) => {
                const top = h.sets[0];
                return (
                  <div
                    key={h.workoutId}
                    className="sub-panel"
                    style={{
                      padding: '0.5rem 0.75rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: '0.8rem',
                    }}
                  >
                    <span className="mono" style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                      {h.date}
                    </span>
                    <span>
                      <strong className="mono">{formatLoad(exEnriched.meta.loadMode, top.load)}</strong>{' '}
                      <span className="tabular">× {top.reps}</span>
                    </span>
                    <span className="tabular" style={{ color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                      {formatEffort(top.rpe, notation)}
                    </span>
                  </div>
                );
              })}
          </div>
        )}
      </div>
    );
  };

  // --- Clean Set Rows + Expanded Active Panel (Matches Attached Reference Image) ---
  const renderExerciseSets = (exEnriched) => {
    const step = exEnriched.loadStep || exEnriched.meta.defaultLoadStep || 2.5;
    let workCounter = 0;

    return (
      <div>
        <div className="tracker-col-head">
          <div>Set</div>
          <div>Target · Prev</div>
          <div style={{ textAlign: 'right' }}>Status</div>
        </div>

        {exEnriched.setsWithRx.map((s, setIdx) => {
          if (s.type !== 'W') workCounter += 1;
          const displayNum = s.type === 'W' ? 'W' : s.type === 'D' ? 'D' : s.type === 'F' ? 'F' : workCounter;
          const rowKey = `${exEnriched.uid}-${setIdx}`;
          const isExpanded = expandedSetKey === rowKey;
          const isWhyOpen = Boolean(openWhyKeys[rowKey]);
          const rx = s.prescription;

          // Live Est. 1RM for this specific set (updates live as weight/reps/effort change!)
          const setSysMass = getSystemMass(exEnriched.meta.loadMode, s.load, activeWorkout.bodyweightKg);
          const liveSetE1rm = Math.round(computeE1RM(setSysMass, s.reps, s.rpe));

          // Format center weight string cleanly
          const centerWeightDisplay =
            exEnriched.meta.loadMode === 'bw_only'
              ? 'BW'
              : exEnriched.meta.loadMode === 'bw_plus' && Number(s.load) > 0
              ? `+${s.load}`
              : `${s.load}`;

          if (isExpanded) {
            return (
              <div key={rowKey} className="expanded-set-panel" onClick={(e) => e.stopPropagation()}>
                {/* Top Header inside Expanded Set: [3] Set 3 · Editing logged set   Prev: 60 kg × 6 @ RPE 10 */}
                <div className="expanded-top-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <button
                      type="button"
                      className="expanded-set-badge"
                      title="Tap badge to cycle Set Type: Working / Warmup (W) / Drop (D) / Failure (F)"
                      onClick={() => cycleSetType(exEnriched.uid, setIdx)}
                    >
                      {displayNum}
                    </button>
                    <span style={{ fontSize: '0.92rem', fontWeight: 600 }}>
                      {s.type === 'W'
                        ? 'Warmup set'
                        : `Set ${workCounter} · ${s.done ? 'Editing logged set' : 'Active set'}`}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    {s.prevSet && (
                      <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        Prev: <span className="mono">{formatLoad(exEnriched.meta.loadMode, s.prevSet.load)}</span>{' '}
                        <span className="tabular">
                          × {s.prevSet.reps} @ {formatEffort(s.prevSet.rpe, notation)}
                        </span>
                      </span>
                    )}
                    <button
                      type="button"
                      className="btn-ghost"
                      style={{ padding: '0.2rem 0.45rem', fontSize: '0.76rem' }}
                      onClick={() => setExpandedSetKey(null)}
                      title="Collapse set editor"
                    >
                      Close
                    </button>
                  </div>
                </div>

                {/* Compact Smart Callout with Collapsible "Why? ▾" */}
                {rx && (
                  <div className={`smart-callout tone-${rx.tone}`}>
                    <div className="smart-callout-headline">
                      <span>{rx.headline}</span>
                    </div>
                    <button
                      type="button"
                      className="why-toggle-btn"
                      onClick={() =>
                        setOpenWhyKeys((prev) => ({ ...prev, [rowKey]: !prev[rowKey] }))
                      }
                    >
                      Why? {isWhyOpen ? '▴' : '▾'}
                    </button>
                    {isWhyOpen && (
                      <div className="smart-callout-details">
                        <p>{rx.reason}</p>
                        {rx.altText && <p style={{ marginTop: '0.25rem' }}>{rx.altText}</p>}
                        {(Number(s.load) !== rx.sugLoad || Number(s.reps) !== rx.sugReps) && (
                          <button
                            type="button"
                            className="btn btn-outline-subtle"
                            style={{ marginTop: '0.5rem', padding: '0.25rem 0.65rem', fontSize: '0.75rem' }}
                            onClick={() =>
                              updateSetField(exEnriched.uid, setIdx, {
                                load: rx.sugLoad,
                                reps: rx.sugReps,
                                rpe: exEnriched.goalRpe,
                              })
                            }
                          >
                            Apply suggested ({formatLoad(exEnriched.meta.loadMode, rx.sugLoad)} × {rx.sugReps})
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Full-Width Recessed Weight Bar (Monospace Numerals) */}
                <div className="field-block">
                  <div className="field-label-row">
                    <span>
                      {exEnriched.meta.loadMode === 'bw_plus'
                        ? `External Weight (Sys ${setSysMass.toFixed(1)} kg)`
                        : 'Weight'}
                    </span>
                    <span className="mono">
                      {exEnriched.meta.loadMode === 'bw_only' ? `BW (${activeWorkout.bodyweightKg} kg)` : 'kg'}
                    </span>
                  </div>

                  <div className="recessed-stepper-bar">
                    {exEnriched.meta.loadMode !== 'bw_only' ? (
                      <>
                        <button
                          type="button"
                          className="recessed-step-btn mono"
                          onClick={() => {
                            const nextVal = +(Number(s.load) - step).toFixed(2);
                            updateSetField(exEnriched.uid, setIdx, {
                              load: exEnriched.meta.loadMode === 'external' ? Math.max(0, nextVal) : nextVal,
                            });
                          }}
                        >
                          −{step}
                        </button>
                        <div className="recessed-center-value mono">{centerWeightDisplay}</div>
                        <button
                          type="button"
                          className="recessed-step-btn mono"
                          onClick={() =>
                            updateSetField(exEnriched.uid, setIdx, {
                              load: +(Number(s.load) + step).toFixed(2),
                            })
                          }
                        >
                          +{step}
                        </button>
                      </>
                    ) : (
                      <>
                        <span />
                        <div className="recessed-center-value mono">BW</div>
                        <span />
                      </>
                    )}
                  </div>
                </div>

                {/* Full-Width Recessed Reps Bar (UI Sans Numerals) */}
                <div className="field-block">
                  <div className="field-label-row">
                    <span>Reps</span>
                    <span className="tabular">
                      Target {exEnriched.repRange[0]}–{exEnriched.repRange[1]}
                    </span>
                  </div>

                  <div className="recessed-stepper-bar">
                    <button
                      type="button"
                      className="recessed-step-btn"
                      style={{ fontSize: '1.15rem' }}
                      onClick={() =>
                        updateSetField(exEnriched.uid, setIdx, {
                          reps: Math.max(1, Number(s.reps) - 1),
                        })
                      }
                    >
                      −
                    </button>
                    <div className="recessed-center-value tabular">{s.reps}</div>
                    <button
                      type="button"
                      className="recessed-step-btn"
                      style={{ fontSize: '1.15rem' }}
                      onClick={() =>
                        updateSetField(exEnriched.uid, setIdx, {
                          reps: Number(s.reps) + 1,
                        })
                      }
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Effort 7-Tile Row */}
                <div className="field-block">
                  <div className="field-label-row">
                    <span>Effort ({notation === 'rir' ? 'RIR' : 'RPE'})</span>
                    <strong className="tabular" style={{ color: 'var(--text-primary)' }}>
                      {formatEffort(s.rpe, notation)}
                    </strong>
                  </div>

                  <div className="effort-row-grid">
                    {EFFORT_TILES.map((rpeVal) => {
                      const rirVal = +(10 - rpeVal).toFixed(1);
                      const tileLabel = notation === 'rir' ? `${rirVal}` : `${rpeVal}`;
                      const isSelected = Number(s.rpe) === rpeVal;
                      return (
                        <button
                          key={rpeVal}
                          type="button"
                          className={`effort-tile tabular ${isSelected ? 'selected' : ''}`}
                          onClick={() => updateSetField(exEnriched.uid, setIdx, { rpe: rpeVal })}
                        >
                          {tileLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Bottom Footer: Live Est. 1RM + Solid Pill CTA */}
                <div className="expanded-footer-row">
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    Est. 1RM:{' '}
                    <strong className="mono" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                      {liveSetE1rm} kg
                    </strong>
                  </div>

                  <button
                    type="button"
                    className="btn-pill-cta"
                    onClick={() => commitExpandedSet(exEnriched, setIdx)}
                  >
                    {s.done ? 'Update Set' : 'Log Set'}
                  </button>
                </div>
              </div>
            );
          }

          // Collapsed Calm Set Row (Matches top 2 rows in reference image)
          return (
            <div
              key={rowKey}
              className="tracker-set-row"
              onClick={() => setExpandedSetKey(rowKey)}
            >
              <div>
                <button
                  type="button"
                  className={`set-check-box ${s.done ? 'is-logged' : ''} type-${s.type}`}
                  title={s.done ? 'Tap to unlog set' : 'Tap to quick-log set'}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCheckboxQuick(exEnriched, setIdx);
                  }}
                >
                  {s.done ? '✓' : displayNum}
                </button>
              </div>

              <div>
                <div className="tracker-primary-val">
                  <span>
                    <span className="mono">{formatLoad(exEnriched.meta.loadMode, s.load)}</span>{' '}
                    <span className="tabular">× {s.reps}</span>
                  </span>
                  <span className="tracker-primary-effort tabular">
                    {formatEffort(s.rpe, notation)}
                  </span>
                </div>

                <div className="tracker-prev-line">
                  {s.prevSet ? (
                    <>
                      Prev <span className="mono">{formatLoad(exEnriched.meta.loadMode, s.prevSet.load)}</span>{' '}
                      <span className="tabular">
                        × {s.prevSet.reps} @ {formatEffort(s.prevSet.rpe, notation)}
                      </span>
                    </>
                  ) : (
                    <span>No previous session logged</span>
                  )}
                </div>
              </div>

              <div style={{ textAlign: 'right' }}>
                {s.done ? (
                  <span className="tracker-status-logged">Logged</span>
                ) : (
                  <button
                    type="button"
                    className="tracker-status-pending"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCheckboxQuick(exEnriched, setIdx);
                    }}
                  >
                    Log
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {/* Minimal Exercise Card Footer */}
        <div
          style={{
            padding: '0.6rem 1.15rem',
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <div style={{ display: 'flex', gap: '0.35rem' }}>
            <button type="button" className="btn-ghost" onClick={() => addSetToExercise(exEnriched)}>
              + Add Set
            </button>
            {exEnriched.sets.length > 1 && (
              <button type="button" className="btn-ghost" onClick={() => removeLastSet(exEnriched)}>
                − Set
              </button>
            )}
          </div>
          <button
            type="button"
            className="btn-ghost"
            style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}
            onClick={() => removeExerciseFromWorkout(exEnriched.uid)}
          >
            Remove
          </button>
        </div>
      </div>
    );
  };

  const quickAddMatches = useMemo(() => {
    const q = quickAddQuery.trim().toLowerCase();
    return catalog
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          c.muscles.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [catalog, quickAddQuery]);

  return (
    <section aria-label="Active Workout" style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
      {/* Clean Session Header Bar */}
      <div className="surface-card">
        <div className="workout-header-bar">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <h1>{activeWorkout.name}</h1>
              <span className="badge badge-neutral mono">{formatClock(elapsedSec)}</span>
              <span className="tabular" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                {completedSets}/{totalSets} logged
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.32rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Bodyweight:{' '}
                <strong className="mono" style={{ color: 'var(--text-primary)' }}>
                  {activeWorkout.bodyweightKg} kg
                </strong>
              </span>
              <button
                id="session-bw-minus"
                type="button"
                className="badge badge-neutral mono"
                onClick={() => adjustSessionBodyweight(-0.5)}
              >
                −0.5
              </button>
              <button
                id="session-bw-plus"
                type="button"
                className="badge badge-neutral mono"
                onClick={() => adjustSessionBodyweight(0.5)}
              >
                +0.5
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <button id="discard-workout-btn" type="button" className="btn btn-ghost" onClick={onDiscardWorkout}>
              Discard
            </button>
            <button
              id="finish-workout-btn"
              type="button"
              className="btn btn-primary"
              onClick={() => setFinishModalOpen(true)}
            >
              Finish Workout
            </button>
          </div>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      {/* Proposal C Adaptive Split Studio */}
      <div className="split-studio">
        {/* LEFT PANE: Clean Exercise Tracker Cards */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          {enrichedExercises.map((exEnriched, exIdx) => {
            const isDesktopSelected = exIdx === safeSelectedIdx;
            const loggedInEx = exEnriched.sets.filter((s) => s.done).length;
            const isTargetOpen = Boolean(openTargetDrawers[exEnriched.uid]);
            const isMobileTrendOpen = Boolean(openMobileTrendDrawers[exEnriched.uid]);

            return (
              <article
                key={exEnriched.uid}
                className={`surface-card ${isDesktopSelected ? 'selected-desktop' : ''}`}
                onClick={() => setSelectedExIndex(exIdx)}
              >
                {/* Exact Clean Exercise Card Header: Title + Goal line on Left, [Target] on Right */}
                <div className="tracker-card-header">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      {exEnriched.supersetGroup && (
                        <span className="badge badge-superset">{exEnriched.supersetGroup}</span>
                      )}
                      <h3>{exEnriched.meta.name}</h3>
                    </div>
                    <p className="tracker-goal-line tabular">
                      Goal:{' '}
                      <strong>
                        {exEnriched.repRange[0]}–{exEnriched.repRange[1]} reps ·{' '}
                        {formatEffort(exEnriched.goalRpe, notation)}
                      </strong>{' '}
                      · {loggedInEx}/{exEnriched.sets.length} logged
                    </p>
                  </div>

                  <div style={{ display: 'flex', gap: '0.4rem', flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className={`btn-outline-subtle mobile-only-btn ${isMobileTrendOpen ? 'active' : ''}`}
                      onClick={() =>
                        setOpenMobileTrendDrawers((prev) => ({
                          ...prev,
                          [exEnriched.uid]: !prev[exEnriched.uid],
                        }))
                      }
                    >
                      Trends
                    </button>
                    <button
                      type="button"
                      className={`btn-outline-subtle ${isTargetOpen ? 'active' : ''}`}
                      onClick={() =>
                        setOpenTargetDrawers((prev) => ({
                          ...prev,
                          [exEnriched.uid]: !prev[exEnriched.uid],
                        }))
                      }
                    >
                      Target
                    </button>
                  </div>
                </div>

                {/* Optional Inline Per-Exercise Target Drawer when [Target] is clicked */}
                {isTargetOpen && (
                  <div
                    style={{ padding: '0 1.15rem 1rem' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {renderGoalConfigurator(exEnriched)}
                  </div>
                )}

                {/* Optional Mobile Trends Drawer when [Trends] is clicked on <1024px */}
                {isMobileTrendOpen && (
                  <div
                    className="mobile-only-btn"
                    style={{ display: 'block', padding: '0 1.15rem 1rem' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {renderExerciseAnalytics(exEnriched)}
                  </div>
                )}

                {renderExerciseSets(exEnriched)}
              </article>
            );
          })}

          {/* Inline Quick-Add Exercise Bar */}
          <div className="surface-card" style={{ padding: '0.9rem 1.15rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <input
                id="quick-add-exercise-input"
                type="text"
                className="text-input"
                placeholder="+ Add exercise to session (e.g., Weighted Pull-Up, Muscle-Up, Squat)..."
                value={quickAddQuery}
                onFocus={() => setShowQuickAddList(true)}
                onChange={(e) => {
                  setQuickAddQuery(e.target.value);
                  setShowQuickAddList(true);
                }}
              />
              {showQuickAddList && (
                <button
                  type="button"
                  className="btn-outline-subtle"
                  onClick={() => setShowQuickAddList(false)}
                >
                  Done
                </button>
              )}
            </div>

            {showQuickAddList && (
              <div
                style={{
                  marginTop: '0.65rem',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                  gap: '0.45rem',
                }}
              >
                {quickAddMatches.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="sub-panel"
                    style={{
                      textAlign: 'left',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.5rem',
                    }}
                    onClick={() => quickAddExercise(item)}
                  >
                    <div>
                      <div style={{ fontSize: '0.83rem', fontWeight: 600 }}>{item.name}</div>
                      <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>{item.category}</div>
                    </div>
                    <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)' }}>+ Add</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANE (Desktop >= 1024px): Live Exercise Trends, System Mass & Target Studio */}
        <aside className="desktop-inspector" aria-label="Exercise Intelligence Inspector">
          {inspectedEx ? (
            <div
              className="surface-card"
              style={{ padding: '1.15rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}
            >
              <div>
                <div style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  {inspectedEx.meta.category}
                </div>
                <h2 style={{ marginTop: '0.15rem' }}>{inspectedEx.meta.name}</h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                  {inspectedEx.meta.cue || inspectedEx.meta.muscles}
                </p>
              </div>

              {renderGoalConfigurator(inspectedEx)}
              {renderExerciseAnalytics(inspectedEx)}
            </div>
          ) : (
            <div className="surface-card" style={{ padding: '1.25rem', color: 'var(--text-muted)' }}>
              Add an exercise to inspect smart progression & configure effort targets.
            </div>
          )}
        </aside>
      </div>

      {/* Finish Workout & Template Sync Dialog */}
      {finishModalOpen && (
        <div className="modal-backdrop" onClick={() => setFinishModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div>
              <h2>Finish & Save Session?</h2>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.3rem' }}>
                Logged <strong>{completedSets}</strong> of <strong>{totalSets}</strong> sets across{' '}
                <strong>{enrichedExercises.length}</strong> exercises (<span className="mono">{formatClock(elapsedSec)}</span>).
              </p>
            </div>

            {hasTemplateChanges && sourceTemplate && (
              <div className="sub-panel">
                <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                  Update &ldquo;{sourceTemplate.name}&rdquo; Template?
                </div>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                  You modified exercises, set counts, or per-exercise RPE/rep-range targets during this workout.
                </p>
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" className="btn-ghost" onClick={() => setFinishModalOpen(false)}>
                Keep Lifting
              </button>
              {hasTemplateChanges && sourceTemplate ? (
                <>
                  <button
                    id="save-workout-only-btn"
                    type="button"
                    className="btn-outline-subtle"
                    onClick={() => onFinishWorkout({ syncTemplate: false, elapsedSec })}
                  >
                    Save Workout Only
                  </button>
                  <button
                    id="save-and-sync-template-btn"
                    type="button"
                    className="btn-pill-cta"
                    onClick={() => onFinishWorkout({ syncTemplate: true, elapsedSec })}
                  >
                    Save & Update Template
                  </button>
                </>
              ) : (
                <button
                  id="confirm-finish-workout-btn"
                  type="button"
                  className="btn-pill-cta"
                  onClick={() => onFinishWorkout({ syncTemplate: false, elapsedSec })}
                >
                  Save Workout
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
