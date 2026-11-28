import { DEFAULT_EXERCISES } from '../data/exerciseCatalog';

const STORAGE_KEY = 'kinetic_workout_tracker_v1';
const IDB_NAME = 'kinetic_tracker_idb';
const IDB_STORE = 'app_state';

function daysAgoISO(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export function createInitialState() {
  return {
    settings: {
      theme: 'dark',       // Native dark mode by default
      notation: 'dual',    // 'rpe' | 'rir' | 'dual'
    },
    customExercises: [],
    bodyweightLogs: [],
    templates: [
      {
        id: 'tpl-upper-cali',
        name: 'Upper A — Weighted Calisthenics & Press',
        description: 'Heavy weighted vertical pull + parallel dip superset + strict overhead press.',
        exercises: [
          {
            exerciseId: 'weighted-pull-up',
            supersetGroup: '',
            repRange: [6, 10],
            goalRpe: 8.0,
            loadStep: 2.5,
            restSec: 150,
            setBlueprint: [
              { type: 'W' },
              { type: '1' },
              { type: '1' },
              { type: '1' },
            ],
          },
          {
            exerciseId: 'weighted-dip',
            supersetGroup: 'A1',
            repRange: [6, 10],
            goalRpe: 8.5,
            loadStep: 2.5,
            restSec: 90,
            setBlueprint: [{ type: '1' }, { type: '1' }, { type: '1' }],
          },
          {
            exerciseId: 'ring-face-pull',
            supersetGroup: 'A2',
            repRange: [12, 18],
            goalRpe: 9.0,
            loadStep: 0,
            restSec: 90,
            setBlueprint: [{ type: '1' }, { type: '1' }, { type: '1' }],
          },
          {
            exerciseId: 'barbell-ohp',
            supersetGroup: '',
            repRange: [6, 10],
            goalRpe: 7.5,
            loadStep: 2.5,
            restSec: 150,
            setBlueprint: [{ type: '1' }, { type: '1' }],
          },
        ],
      },
      {
        id: 'tpl-lower-strength',
        name: 'Lower A — Squat, RDL & Weighted Pistol',
        description: 'Barbell axial strength paired with unilateral weighted calisthenics.',
        exercises: [
          {
            exerciseId: 'barbell-squat',
            supersetGroup: '',
            repRange: [5, 8],
            goalRpe: 8.0,
            loadStep: 2.5,
            restSec: 180,
            setBlueprint: [{ type: 'W' }, { type: '1' }, { type: '1' }, { type: '1' }],
          },
          {
            exerciseId: 'romanian-deadlift',
            supersetGroup: '',
            repRange: [6, 10],
            goalRpe: 8.0,
            loadStep: 2.5,
            restSec: 150,
            setBlueprint: [{ type: '1' }, { type: '1' }, { type: '1' }],
          },
          {
            exerciseId: 'weighted-pistol-squat',
            supersetGroup: 'B1',
            repRange: [5, 10],
            goalRpe: 8.0,
            loadStep: 2.5,
            restSec: 90,
            setBlueprint: [{ type: '1' }, { type: '1' }],
          },
          {
            exerciseId: 'nordic-curl',
            supersetGroup: 'B2',
            repRange: [4, 8],
            goalRpe: 8.5,
            loadStep: 0,
            restSec: 90,
            setBlueprint: [{ type: '1' }, { type: '1' }],
          },
        ],
      },
      {
        id: 'tpl-skills-rings',
        name: 'Upper B — Muscle-Ups, Rings & Levers',
        description: 'Explosive bar/ring transitions, front lever rows, and hypertrophy finishers.',
        exercises: [
          {
            exerciseId: 'bar-muscle-up',
            supersetGroup: '',
            repRange: [3, 6],
            goalRpe: 8.0,
            loadStep: 1.25,
            restSec: 180,
            setBlueprint: [{ type: '1' }, { type: '1' }, { type: '1' }],
          },
          {
            exerciseId: 'front-lever-row',
            supersetGroup: '',
            repRange: [5, 10],
            goalRpe: 8.0,
            loadStep: 0,
            restSec: 150,
            setBlueprint: [{ type: '1' }, { type: '1' }, { type: '1' }],
          },
          {
            exerciseId: 'weighted-ring-dip',
            supersetGroup: '',
            repRange: [5, 9],
            goalRpe: 8.0,
            loadStep: 2.5,
            restSec: 150,
            setBlueprint: [{ type: '1' }, { type: '1' }, { type: '1' }],
          },
          {
            exerciseId: 'hanging-leg-raise',
            supersetGroup: '',
            repRange: [8, 15],
            goalRpe: 8.5,
            loadStep: 0,
            restSec: 75,
            setBlueprint: [{ type: '1' }, { type: '1' }, { type: '1' }],
          },
        ],
      },
    ],
    workouts: [],
    activeWorkout: null,
  };
}

// IndexedDB background mirror so data persists reliably even under storage pressure
function mirrorToIndexedDB(data) {
  try {
    if (typeof indexedDB === 'undefined') return;
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(data, 'root');
    };
  } catch {
    // Non-fatal fallback to localStorage
  }
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = createInitialState();
      saveState(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw);
    return { ...createInitialState(), ...parsed, workouts: (parsed.workouts || []).filter(w => !String(w.id).startsWith('wk-seed-')), bodyweightLogs: (parsed.bodyweightLogs || []).filter(b => !/^bw-[1-6]$/.test(String(b.id))) };
  } catch {
    return createInitialState();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    mirrorToIndexedDB(state);
  } catch {
    // Ignore quota errors
  }
}

export function getAllExercises(customExercises = []) {
  return [...DEFAULT_EXERCISES, ...customExercises];
}

export function getLatestBodyweight(bodyweightLogs = []) {
  if (!bodyweightLogs.length) return 78.0;
  const sorted = [...bodyweightLogs].sort((a, b) => a.date.localeCompare(b.date));
  return Number(sorted[sorted.length - 1].weightKg) || 78.0;
}

/**
 * Look up the most recent completed session for a specific exerciseId
 * so we can populate Previous sets & compute Smart Load/Rep prescriptions.
 */
export function getLastExercisePerformance(workouts = [], exerciseId) {
  const sorted = [...workouts].sort((a, b) => b.date.localeCompare(a.date));
  for (const wk of sorted) {
    const found = wk.exercises.find((e) => e.exerciseId === exerciseId);
    if (found && found.sets && found.sets.length > 0) {
      return {
        date: wk.date,
        bodyweightKg: wk.bodyweightKg || 78.0,
        sets: found.sets,
      };
    }
  }
  return null;
}

export function getExerciseHistorySeries(workouts = [], exerciseId) {
  const asc = [...workouts].sort((a, b) => a.date.localeCompare(b.date));
  const series = [];
  for (const wk of asc) {
    const ex = wk.exercises.find((e) => e.exerciseId === exerciseId);
    if (!ex) continue;
    const workingSets = ex.sets.filter((s) => s.type !== 'W');
    if (!workingSets.length) continue;
    series.push({
      workoutId: wk.id,
      date: wk.date,
      bodyweightKg: wk.bodyweightKg || 78.0,
      sets: workingSets,
    });
  }
  return series;
}

export function exportWorkoutsCSV(state) {
  const catalog = getAllExercises(state.customExercises);
  const byId = Object.fromEntries(catalog.map((e) => [e.id, e]));
  const rows = [
    [
      'Date',
      'Workout Name',
      'Duration (sec)',
      'Bodyweight (kg)',
      'Exercise Name',
      'Category',
      'Load Mode',
      'Set Order',
      'Set Type',
      'External Weight (kg)',
      'Reps',
      'RPE',
      'RIR',
    ].join(','),
  ];

  state.workouts.forEach((wk) => {
    wk.exercises.forEach((exEntry) => {
      const meta = byId[exEntry.exerciseId] || {
        name: exEntry.exerciseId,
        category: 'Custom',
        loadMode: 'external',
      };
      exEntry.sets.forEach((s, idx) => {
        const rir = +(10 - Number(s.rpe)).toFixed(1);
        rows.push(
          [
            wk.date,
            `"${wk.name.replace(/"/g, '""')}"`,
            wk.durationSec || 0,
            wk.bodyweightKg || '',
            `"${meta.name.replace(/"/g, '""')}"`,
            `"${meta.category}"`,
            meta.loadMode,
            idx + 1,
            s.type,
            s.load,
            s.reps,
            s.rpe,
            rir,
          ].join(',')
        );
      });
    });
  });

  return rows.join('\n');
}
