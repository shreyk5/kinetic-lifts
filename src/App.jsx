import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ActiveWorkout from './components/ActiveWorkout';
import AuthSyncModal from './components/AuthSyncModal';
import BodyweightHistoryView from './components/BodyweightHistoryView';
import ExercisesCatalogView from './components/ExercisesCatalogView';
import RestTimerPill from './components/RestTimerPill';
import TemplatesView from './components/TemplatesView';
import { computeSmartPrescription } from './utils/progressionEngine';
import {
  createInitialState,
  exportWorkoutsCSV,
  getAllExercises,
  getLastExercisePerformance,
  getLatestBodyweight,
  loadState,
  saveState,
} from './utils/storage';
import {
  getSupabaseClient,
  mergeVaultStates,
  pullCloudVault,
  pushCloudVault,
} from './utils/supabaseSync';

function playCompletionChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Audio optional
  }
}

export default function App() {
  const [appState, setAppState] = useState(() => loadState());
  const [activeNav, setActiveNav] = useState(() =>
    appState.activeWorkout ? 'workout' : 'templates'
  );
  const [restTimer, setRestTimer] = useState(null);

  // Cloud Auth & Sync State
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [configVersion, setConfigVersion] = useState(0);
  const [user, setUser] = useState(null);
  const [syncStatus, setSyncStatus] = useState('idle'); // 'idle' | 'syncing' | 'synced' | 'error'
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [syncError, setSyncError] = useState('');
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(null);

  const isApplyingRemoteRef = useRef(false);
  const appStateRef = useRef(appState);

  // Capture Android/Desktop Chrome PWA install prompt
  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Helper to update state with monotonic updatedAt timestamp for conflict-free cloud merge
  const commitLocalState = useCallback((updater) => {
    setAppState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      return { ...next, updatedAt: Date.now() };
    });
  }, []);

  // Persist locally & apply theme
  useEffect(() => {
    appStateRef.current = appState;
    const theme = appState.settings?.theme || 'dark';
    document.documentElement.setAttribute('data-theme', theme);
    saveState(appState);
  }, [appState]);

  // Pull & Merge from Supabase Vault on sign-in or app focus
  const syncFromCloud = useCallback(async (client, activeUser) => {
    if (!client || !activeUser) return;
    setSyncStatus('syncing');
    setSyncError('');
    try {
      const cloudPayload = await pullCloudVault(client, activeUser.id);
      isApplyingRemoteRef.current = true;
      const merged = mergeVaultStates(appStateRef.current, cloudPayload);
      setAppState(merged);
      await pushCloudVault(client, activeUser.id, merged);
      setSyncStatus('synced');
      setLastSyncedAt(Date.now());
    } catch (err) {
      setSyncStatus('error');
      setSyncError(err?.message || 'Could not reach cloud vault.');
    } finally {
      setTimeout(() => {
        isApplyingRemoteRef.current = false;
      }, 50);
    }
  }, []);

  // Subscribe to Supabase Auth session lifecycle
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return undefined;

    client.auth.getSession().then(({ data }) => {
      const currentUser = data?.session?.user || null;
      setUser(currentUser);
      if (currentUser) syncFromCloud(client, currentUser);
    });

    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user || null;
      setUser(nextUser);
      if (nextUser) {
        syncFromCloud(client, nextUser);
      } else {
        setSyncStatus('idle');
      }
    });

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        client.auth.getSession().then(({ data }) => {
          if (data?.session?.user) syncFromCloud(client, data.session.user);
        });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      sub?.subscription?.unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [configVersion, syncFromCloud]);

  // Debounced background push whenever local state changes while signed in
  useEffect(() => {
    if (!user || isApplyingRemoteRef.current) return undefined;
    const client = getSupabaseClient();
    if (!client) return undefined;

    const timer = setTimeout(async () => {
      try {
        setSyncStatus('syncing');
        await pushCloudVault(client, user.id, appState);
        setSyncStatus('synced');
        setLastSyncedAt(Date.now());
        setSyncError('');
      } catch (err) {
        setSyncStatus('error');
        setSyncError(err?.message || 'Offline — changes saved locally.');
      }
    }, 1000);

    return () => clearTimeout(timer);
  }, [appState, user]);

  // Tick Rest Timer
  useEffect(() => {
    if (!restTimer || restTimer.remainingSec <= 0) return undefined;
    const id = setInterval(() => {
      setRestTimer((prev) => {
        if (!prev) return null;
        if (prev.remainingSec <= 1) {
          playCompletionChime();
          return null;
        }
        return { ...prev, remainingSec: prev.remainingSec - 1 };
      });
    }, 1000);
    return () => clearInterval(id);
  }, [restTimer]);

  const catalog = useMemo(
    () => getAllExercises(appState.customExercises),
    [appState.customExercises]
  );
  const catalogById = useMemo(
    () => Object.fromEntries(catalog.map((e) => [e.id, e])),
    [catalog]
  );
  const currentBodyweight = useMemo(
    () => getLatestBodyweight(appState.bodyweightLogs),
    [appState.bodyweightLogs]
  );
  const notation = appState.settings?.notation || 'dual';
  const theme = appState.settings?.theme || 'dark';

  // --- Auth Handlers ---
  const handleSignInGoogle = async () => {
    const client = getSupabaseClient();
    if (!client) return;
    await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
  };

  const handleSendMagicLink = async (email) => {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase not configured yet.');
    const { error } = await client.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) throw error;
  };

  const handleEmailPasswordAuth = async (email, password, isSignUp) => {
    const client = getSupabaseClient();
    if (!client) throw new Error('Supabase not configured yet.');
    const res = isSignUp
      ? await client.auth.signUp({ email, password })
      : await client.auth.signInWithPassword({ email, password });
    if (res.error) throw res.error;
  };

  const handleSignOut = async () => {
    const client = getSupabaseClient();
    if (client) await client.auth.signOut();
    setUser(null);
    setSyncStatus('idle');
  };

  const handleTriggerInstallPWA = async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    setDeferredInstallPrompt(null);
  };

  // --- Settings ---
  const setNotation = (nextNotation) => {
    commitLocalState((prev) => ({
      ...prev,
      settings: { ...prev.settings, notation: nextNotation },
    }));
  };

  const toggleTheme = () => {
    commitLocalState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme: prev.settings.theme === 'dark' ? 'light' : 'dark',
      },
    }));
  };

  // --- Launch Workout from Template ---
  const startWorkoutFromTemplate = (tpl) => {
    const bwToday = currentBodyweight;
    const builtExercises = tpl.exercises.map((tEx, idx) => {
      const meta = catalogById[tEx.exerciseId] || {
        id: tEx.exerciseId,
        loadMode: 'external',
        defaultRepRange: [6, 10],
        defaultGoalRpe: 8.0,
        defaultLoadStep: 2.5,
        defaultRestSec: 120,
      };
      const lastSession = getLastExercisePerformance(appState.workouts, tEx.exerciseId);
      const prevWarmup = lastSession?.sets?.find((s) => s.type === 'W') || null;
      const prevWorking = lastSession ? lastSession.sets.filter((s) => s.type !== 'W') : [];

      let wCounter = 0;
      const sets = tEx.setBlueprint.map((bp) => {
        if (bp.type === 'W') {
          return {
            type: 'W',
            load: prevWarmup ? prevWarmup.load : meta.loadMode === 'external' ? 20 : 0,
            reps: prevWarmup ? prevWarmup.reps : 6,
            rpe: 6.0,
            done: false,
          };
        }
        const prevMatch =
          prevWorking[wCounter] || prevWorking[prevWorking.length - 1] || null;
        wCounter += 1;

        if (!prevMatch) {
          return {
            type: bp.type || '1',
            load: meta.loadMode === 'external' ? 40 : 0,
            reps: tEx.repRange[0],
            rpe: tEx.goalRpe,
            done: false,
          };
        }

        const rx = computeSmartPrescription({
          loadMode: meta.loadMode,
          prevLoad: prevMatch.load,
          prevReps: prevMatch.reps,
          prevRpe: prevMatch.rpe,
          prevBodyweight: lastSession.bodyweightKg,
          currentBodyweight: bwToday,
          goalRpe: tEx.goalRpe,
          repRange: tEx.repRange,
          loadStep: tEx.loadStep || meta.defaultLoadStep || 2.5,
          notation,
        });

        return {
          type: bp.type || '1',
          load: rx.sugLoad,
          reps: rx.sugReps,
          rpe: tEx.goalRpe,
          done: false,
        };
      });

      return {
        uid: `active-ex-${Date.now()}-${idx}`,
        exerciseId: tEx.exerciseId,
        supersetGroup: tEx.supersetGroup || '',
        repRange: [...tEx.repRange],
        goalRpe: tEx.goalRpe,
        loadStep: tEx.loadStep ?? meta.defaultLoadStep ?? 2.5,
        restSec: tEx.restSec || meta.defaultRestSec || 120,
        sets,
      };
    });

    const session = {
      id: `wk-${Date.now()}`,
      templateId: tpl.id,
      name: tpl.name,
      startedAt: Date.now(),
      bodyweightKg: bwToday,
      exercises: builtExercises,
    };

    commitLocalState((prev) => ({ ...prev, activeWorkout: session }));
    setActiveNav('workout');
  };

  const startEmptyWorkout = () => {
    const emptySession = {
      id: `wk-${Date.now()}`,
      templateId: null,
      name: 'Freestyle Session',
      startedAt: Date.now(),
      bodyweightKg: currentBodyweight,
      exercises: [],
    };
    commitLocalState((prev) => ({ ...prev, activeWorkout: emptySession }));
    setActiveNav('workout');
  };

  const handleFinishWorkout = ({ syncTemplate, elapsedSec }) => {
    const active = appState.activeWorkout;
    if (!active) return;

    const cleanedExercises = active.exercises
      .map((ex) => {
        const loggedSets = ex.sets.filter((s) => s.done);
        const finalSets = (loggedSets.length > 0 ? loggedSets : ex.sets).map((s) => ({
          type: s.type,
          load: Number(s.load),
          reps: Number(s.reps),
          rpe: Number(s.rpe),
        }));
        return {
          exerciseId: ex.exerciseId,
          goalRpe: ex.goalRpe,
          repRange: ex.repRange,
          sets: finalSets,
        };
      })
      .filter((e) => e.sets.length > 0);

    const completedRecord = {
      id: active.id,
      templateId: active.templateId,
      name: active.name,
      date: new Date().toISOString().slice(0, 10),
      durationSec: elapsedSec,
      bodyweightKg: active.bodyweightKg,
      exercises: cleanedExercises,
    };

    commitLocalState((prev) => {
      let updatedTemplates = prev.templates;
      if (syncTemplate && active.templateId) {
        updatedTemplates = prev.templates.map((tpl) => {
          if (tpl.id !== active.templateId) return tpl;
          return {
            ...tpl,
            exercises: active.exercises.map((aEx) => ({
              exerciseId: aEx.exerciseId,
              supersetGroup: aEx.supersetGroup || '',
              repRange: [...aEx.repRange],
              goalRpe: aEx.goalRpe,
              loadStep: aEx.loadStep,
              restSec: aEx.restSec,
              setBlueprint: aEx.sets.map((s) => ({ type: s.type })),
            })),
          };
        });
      }

      return {
        ...prev,
        templates: updatedTemplates,
        workouts: [...prev.workouts, completedRecord],
        activeWorkout: null,
      };
    });

    setRestTimer(null);
    setActiveNav('bodyweight');
  };

  const handleDiscardWorkout = () => {
    commitLocalState((prev) => ({ ...prev, activeWorkout: null }));
    setRestTimer(null);
    setActiveNav('templates');
  };

  // --- CRUD Handlers ---
  const handleSaveTemplate = (tpl) => {
    commitLocalState((prev) => {
      const exists = prev.templates.some((t) => t.id === tpl.id);
      const nextTemplates = exists
        ? prev.templates.map((t) => (t.id === tpl.id ? tpl : t))
        : [tpl, ...prev.templates];
      return { ...prev, templates: nextTemplates };
    });
  };

  const handleDeleteTemplate = (tplId) => {
    commitLocalState((prev) => ({
      ...prev,
      templates: prev.templates.filter((t) => t.id !== tplId),
    }));
  };

  const handleAddBodyweight = ({ date, weightKg, note }) => {
    commitLocalState((prev) => {
      const sameDayIdx = prev.bodyweightLogs.findIndex((b) => b.date === date);
      let nextLogs;
      if (sameDayIdx !== -1) {
        nextLogs = prev.bodyweightLogs.map((b, i) =>
          i === sameDayIdx ? { ...b, weightKg, note: note || b.note } : b
        );
      } else {
        nextLogs = [
          ...prev.bodyweightLogs,
          { id: `bw-${Date.now()}`, date, weightKg, note },
        ];
      }
      return { ...prev, bodyweightLogs: nextLogs };
    });
  };

  const handleLogBodyweightQuick = (weightKg) => {
    const today = new Date().toISOString().slice(0, 10);
    handleAddBodyweight({ date: today, weightKg, note: 'Updated during workout' });
  };

  const handleDeleteBodyweight = (bwId) => {
    commitLocalState((prev) => ({
      ...prev,
      bodyweightLogs: prev.bodyweightLogs.filter((b) => b.id !== bwId),
    }));
  };

  const handleDeleteWorkout = (wkId) => {
    commitLocalState((prev) => ({
      ...prev,
      workouts: prev.workouts.filter((w) => w.id !== wkId),
    }));
  };

  const downloadBlob = (content, filename, mime) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJSON = () => {
    downloadBlob(
      JSON.stringify(appState, null, 2),
      `kinetic-backup-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
  };

  const handleExportCSV = () => {
    const csv = exportWorkoutsCSV(appState);
    downloadBlob(
      csv,
      `kinetic-workouts-${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv'
    );
  };

  const handleImportJSON = (imported) => {
    if (!imported || !Array.isArray(imported.templates) || !Array.isArray(imported.workouts)) {
      alert('Backup JSON is missing templates or workouts arrays.');
      return;
    }
    commitLocalState({ ...createInitialState(), ...imported });
  };

  const handleResetDemo = () => {
    commitLocalState(createInitialState());
    setRestTimer(null);
    setActiveNav('templates');
  };

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="header-inner">
          <div className="header-top-row">
            <div className="brand-lockup">
              <span className="brand-mark">K</span>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.96rem', letterSpacing: '-0.02em' }}>
                  KINETIC
                </div>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                  Strength & Weighted Calisthenics
                </div>
              </div>
            </div>

            <div className="header-utilities">
              <button
                id="header-bodyweight-pill"
                type="button"
                className="btn-outline-subtle mono"
                style={{ padding: '0.32rem 0.65rem', fontSize: '0.76rem' }}
                onClick={() => setActiveNav('bodyweight')}
                title="View or log current bodyweight"
              >
                BW {currentBodyweight.toFixed(1)} kg
              </button>

              <div className="segmented" role="group" aria-label="Effort Notation">
                {[
                  { id: 'rpe', label: 'RPE' },
                  { id: 'rir', label: 'RIR' },
                  { id: 'dual', label: 'RPE + RIR' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    id={`notation-${opt.id}-btn`}
                    type="button"
                    className={`segmented-btn ${notation === opt.id ? 'active' : ''}`}
                    onClick={() => setNotation(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                id="cloud-sync-btn"
                type="button"
                className="btn-outline-subtle"
                style={{ padding: '0.32rem 0.68rem', fontSize: '0.76rem' }}
                onClick={() => setAuthModalOpen(true)}
              >
                {user
                  ? syncStatus === 'syncing'
                    ? 'Syncing…'
                    : '● Synced'
                  : 'Sync / App'}
              </button>

              <button
                id="theme-toggle-btn"
                type="button"
                className="btn-outline-subtle"
                style={{ padding: '0.32rem 0.62rem', fontSize: '0.76rem' }}
                onClick={toggleTheme}
              >
                {theme === 'dark' ? 'Dark' : 'Light'}
              </button>
            </div>
          </div>

          <div className="nav-strip">
            <nav className="nav-tabs" aria-label="Primary Navigation">
              <button
                id="nav-templates"
                type="button"
                className={`nav-tab ${activeNav === 'templates' ? 'active' : ''}`}
                onClick={() => setActiveNav('templates')}
              >
                Templates
              </button>
              <button
                id="nav-workout"
                type="button"
                className={`nav-tab ${activeNav === 'workout' ? 'active' : ''}`}
                onClick={() => setActiveNav('workout')}
              >
                {appState.activeWorkout && <span className="nav-tab-live-dot" />}
                {appState.activeWorkout ? 'Active Session' : 'Workout Studio'}
              </button>
              <button
                id="nav-exercises"
                type="button"
                className={`nav-tab ${activeNav === 'exercises' ? 'active' : ''}`}
                onClick={() => setActiveNav('exercises')}
              >
                Exercises ({catalog.length})
              </button>
              <button
                id="nav-bodyweight"
                type="button"
                className={`nav-tab ${activeNav === 'bodyweight' ? 'active' : ''}`}
                onClick={() => setActiveNav('bodyweight')}
              >
                Bodyweight & History
              </button>
            </nav>
          </div>
        </div>
      </header>

      <main className="main-container">
        {activeNav === 'templates' && (
          <TemplatesView
            templates={appState.templates}
            catalog={catalog}
            workoutsHistory={appState.workouts}
            notation={notation}
            hasActiveWorkout={Boolean(appState.activeWorkout)}
            onStartTemplate={startWorkoutFromTemplate}
            onStartEmptyWorkout={startEmptyWorkout}
            onResumeWorkout={() => setActiveNav('workout')}
            onSaveTemplate={handleSaveTemplate}
            onDeleteTemplate={handleDeleteTemplate}
          />
        )}

        {activeNav === 'workout' &&
          (appState.activeWorkout ? (
            <ActiveWorkout
              activeWorkout={appState.activeWorkout}
              catalog={catalog}
              workoutsHistory={appState.workouts}
              templates={appState.templates}
              notation={notation}
              onUpdateActiveWorkout={(nextWk) =>
                commitLocalState((prev) => ({ ...prev, activeWorkout: nextWk }))
              }
              onStartRestTimer={(sec, exName) =>
                setRestTimer({ totalSec: sec, remainingSec: sec, exerciseName: exName })
              }
              onFinishWorkout={handleFinishWorkout}
              onDiscardWorkout={handleDiscardWorkout}
              onLogBodyweightQuick={handleLogBodyweightQuick}
            />
          ) : (
            <div className="surface-card" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <h1>Launch Workout Studio</h1>
                <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                  Pick a workout template below to auto-populate Smart e1RM Load & Rep suggestions, or begin an empty freestyle session.
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
                {appState.templates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="btn btn-primary"
                    onClick={() => startWorkoutFromTemplate(tpl)}
                  >
                    Start &ldquo;{tpl.name}&rdquo; →
                  </button>
                ))}
                <button type="button" className="btn-outline-subtle" onClick={startEmptyWorkout}>
                  Empty Freestyle Session
                </button>
              </div>
            </div>
          ))}

        {activeNav === 'exercises' && (
          <ExercisesCatalogView
            catalog={catalog}
            workoutsHistory={appState.workouts}
            currentBodyweight={currentBodyweight}
            notation={notation}
            onCreateCustomExercise={(customEx) =>
              commitLocalState((prev) => ({
                ...prev,
                customExercises: [...prev.customExercises, customEx],
              }))
            }
          />
        )}

        {activeNav === 'bodyweight' && (
          <BodyweightHistoryView
            bodyweightLogs={appState.bodyweightLogs}
            workouts={appState.workouts}
            catalog={catalog}
            notation={notation}
            onAddBodyweight={handleAddBodyweight}
            onDeleteBodyweight={handleDeleteBodyweight}
            onDeleteWorkout={handleDeleteWorkout}
            onExportJSON={handleExportJSON}
            onImportJSON={handleImportJSON}
            onExportCSV={handleExportCSV}
            onResetDemo={handleResetDemo}
          />
        )}
      </main>

      <RestTimerPill
        timer={restTimer}
        onAdjust={(delta) =>
          setRestTimer((prev) =>
            prev
              ? {
                  ...prev,
                  remainingSec: Math.max(0, prev.remainingSec + delta),
                  totalSec: Math.max(prev.totalSec, prev.remainingSec + delta),
                }
              : null
          )
        }
        onSkip={() => setRestTimer(null)}
      />

      <AuthSyncModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        user={user}
        syncStatus={syncStatus}
        lastSyncedAt={lastSyncedAt}
        syncError={syncError}
        deferredInstallPrompt={deferredInstallPrompt}
        onTriggerInstallPWA={handleTriggerInstallPWA}
        onConfigUpdated={() => setConfigVersion((v) => v + 1)}
        onSignInGoogle={handleSignInGoogle}
        onSendMagicLink={handleSendMagicLink}
        onEmailPasswordAuth={handleEmailPasswordAuth}
        onSignOut={handleSignOut}
        onForceSyncNow={() => {
          const client = getSupabaseClient();
          if (client && user) syncFromCloud(client, user);
        }}
      />
    </div>
  );
}
