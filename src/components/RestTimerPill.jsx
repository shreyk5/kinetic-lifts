import React from 'react';

export default function RestTimerPill({ timer, onAdjust, onSkip }) {
  if (!timer || timer.remainingSec <= 0) return null;

  const mins = String(Math.floor(timer.remainingSec / 60)).padStart(2, '0');
  const secs = String(timer.remainingSec % 60).padStart(2, '0');
  const pct = Math.max(0, Math.min(100, (timer.remainingSec / Math.max(1, timer.totalSec)) * 100));

  return (
    <aside className="rest-pill" aria-live="polite" id="ambient-rest-timer">
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="rest-pill-inner">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
          <span
            style={{
              width: 9,
              height: 9,
              borderRadius: '50%',
              background: 'var(--accent-primary)',
              flexShrink: 0,
            }}
          />
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: '0.74rem',
                color: 'var(--text-secondary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              Rest · {timer.exerciseName}
            </div>
            <div className="mono" style={{ fontSize: '1.08rem', fontWeight: 700 }}>
              {mins}:{secs}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
          <button
            id="rest-minus-15-btn"
            type="button"
            className="btn btn-secondary mono"
            style={{ padding: '0.35rem 0.6rem', fontSize: '0.76rem' }}
            onClick={() => onAdjust(-15)}
          >
            -15s
          </button>
          <button
            id="rest-plus-15-btn"
            type="button"
            className="btn btn-secondary mono"
            style={{ padding: '0.35rem 0.6rem', fontSize: '0.76rem' }}
            onClick={() => onAdjust(15)}
          >
            +15s
          </button>
          <button
            id="rest-skip-btn"
            type="button"
            className="btn btn-primary"
            style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem' }}
            onClick={onSkip}
          >
            Skip
          </button>
        </div>
      </div>
    </aside>
  );
}
