/**
 * Unified e1RM + RIR-Equivalence Smart Load & Rep Progression Engine.
 *
 * Factors in:
 *  1. Last session's external load, reps, actual RPE/RIR, AND bodyweight at that session
 *  2. Current bodyweight today (crucial for Weighted Calisthenics & Bodyweight moves!)
 *  3. Per-exercise configurable Target RPE/RIR, Rep Range [min, max], and minimum Load Step
 */

export function rpeToRir(rpe) {
  return Math.max(0, +(10 - Number(rpe)).toFixed(1));
}

export function formatEffort(rpe, notation = 'dual') {
  const cleanRpe = +Number(rpe).toFixed(1);
  const rir = rpeToRir(cleanRpe);
  if (notation === 'rpe') return `RPE ${cleanRpe}`;
  if (notation === 'rir') return `${rir} RIR`;
  return `RPE ${cleanRpe} · ${rir} RIR`;
}

export function formatLoad(loadMode, externalLoad) {
  const val = +Number(externalLoad || 0).toFixed(2);
  if (loadMode === 'bw_only') return 'BW';
  if (loadMode === 'bw_plus') {
    if (val === 0) return 'BW (+0 kg)';
    return val > 0 ? `+${val} kg` : `${val} kg`;
  }
  return `${val} kg`;
}

export function getSystemMass(loadMode, externalLoad, bodyweightKg) {
  const bw = Number(bodyweightKg) || 75;
  const ext = Number(externalLoad) || 0;
  if (loadMode === 'bw_only') return bw;
  if (loadMode === 'bw_plus') return Math.max(10, bw + ext);
  return Math.max(1, ext);
}

export function computeE1RM(systemMass, reps, rpe) {
  const rir = rpeToRir(rpe);
  const maxReps = Number(reps) + rir;
  if (systemMass <= 0 || reps <= 0) return 0;
  return systemMass * (1 + maxReps / 30);
}

export function computeSmartPrescription({
  loadMode = 'external',
  prevLoad = 0,
  prevReps = 8,
  prevRpe = 8,
  prevBodyweight = 78,
  currentBodyweight = 78,
  goalRpe = 8,
  repRange = [6, 10],
  loadStep = 2.5,
  notation = 'dual',
}) {
  const [rangeMin, rangeMax] = repRange;
  const step = loadStep > 0 ? loadStep : 2.5;
  const lastRir = rpeToRir(prevRpe);
  const goalRir = rpeToRir(goalRpe);
  // Positive rirDelta => set felt easier than goal (extra reserve). Negative => overshot effort!
  const rirDelta = +(lastRir - goalRir).toFixed(1);

  const prevSysLoad = getSystemMass(loadMode, prevLoad, prevBodyweight);
  const currSameExtSysLoad = getSystemMass(loadMode, prevLoad, currentBodyweight);
  const bwShift = +(currentBodyweight - prevBodyweight).toFixed(1);

  const maxRepsAtPrevSys = prevReps + lastRir;
  const e1rm = computeE1RM(prevSysLoad, prevReps, prevRpe);

  // Realistic session adaptation: 0% if user overshot target effort by >0.5 RPE (never assume magical jumps!),
  // ~1.2% progressive overload nudge when on-target or easier.
  const adaptFactor = rirDelta < -0.5 ? 1.0 : 1.012;
  const targetE1rm = e1rm * adaptFactor;

  // How many reps does keeping the SAME external load yield today (accounting for any bodyweight shift)?
  const rawSameLoadReps = 30 * (targetE1rm / currSameExtSysLoad - 1) - goalRir;
  const sameLoadReps = Math.max(1, Math.round(rawSameLoadReps));

  const roundExtLoad = (idealSysLoad) => {
    const rawExt = loadMode === 'bw_plus' ? idealSysLoad - currentBodyweight : idealSysLoad;
    const rounded = Math.round(rawExt / step) * step;
    const clean = +rounded.toFixed(2);
    return loadMode === 'external' ? Math.max(step, clean) : Math.max(-35, clean);
  };

  const repsForExtLoad = (extVal, refE1rm) => {
    const sys = getSystemMass(loadMode, extVal, currentBodyweight);
    const raw = 30 * (refE1rm / sys - 1) - goalRir;
    return Math.max(1, Math.round(raw));
  };

  const bwNote =
    (loadMode === 'bw_plus' || loadMode === 'bw_only') && Math.abs(bwShift) >= 0.5
      ? ` (includes ${bwShift > 0 ? `+${bwShift}` : bwShift} kg BW change)`
      : '';

  // 1. EFFORT OVERSHOOT (e.g., 8 reps @ RPE 10 when Goal is RPE 7)
  if (rirDelta < -0.5) {
    if (loadMode === 'bw_only' || (sameLoadReps >= rangeMin && prevReps - sameLoadReps <= 1)) {
      const altExt = loadMode !== 'bw_only' ? roundExtLoad(currSameExtSysLoad - step) : prevLoad;
      const altReps =
        loadMode !== 'bw_only'
          ? Math.min(rangeMax, repsForExtLoad(altExt, e1rm))
          : sameLoadReps;
      return {
        action: 'reduce_reps',
        tone: 'warning',
        badge: 'Trim Reps',
        headline: `↓ Trim to ${sameLoadReps} reps · Overshot ${formatEffort(prevRpe, notation)} last session`,
        sugLoad: prevLoad,
        sugReps: sameLoadReps,
        e1rm: Math.round(e1rm),
        sameLoadReps,
        altText:
          loadMode !== 'bw_only'
            ? `Or lower load to ${formatLoad(loadMode, altExt)} × ${altReps} reps`
            : null,
        reason: `Last session hit ${formatEffort(prevRpe, notation)} vs your ${formatEffort(goalRpe, notation)} goal${bwNote}. Keeping ${formatLoad(loadMode, prevLoad)} equates to ~${sameLoadReps} reps at target effort.`,
      };
    }

    // Keeping same weight drops reps below rangeMin -> prescribe a realistic Load Deload!
    const desiredReps = Math.min(rangeMax, Math.max(rangeMin, prevReps));
    const idealSys = e1rm / (1 + (desiredReps + goalRir) / 30);
    let newExt = roundExtLoad(idealSys);
    if (newExt >= prevLoad) newExt = +(prevLoad - step).toFixed(2);
    const matchedReps = Math.max(rangeMin, Math.min(rangeMax, repsForExtLoad(newExt, e1rm)));

    return {
      action: 'reduce_load',
      tone: 'warning',
      badge: 'Deload Weight',
      headline: `↓ Deload to ${formatLoad(loadMode, newExt)} · Overshot ${formatEffort(prevRpe, notation)} last session`,
      sugLoad: newExt,
      sugReps: matchedReps,
      e1rm: Math.round(e1rm),
      sameLoadReps,
      altText: `Keeping ${formatLoad(loadMode, prevLoad)} yields ~${sameLoadReps} reps @ ${formatEffort(goalRpe, notation)} (below ${rangeMin}–${rangeMax})`,
      reason: `${prevReps} reps @ ${formatEffort(prevRpe, notation)} = ~${maxRepsAtPrevSys} max-rep capacity${bwNote}. Stopping at ${formatEffort(goalRpe, notation)} on the same weight drops to ~${sameLoadReps} reps, so load adjusts to ${formatLoad(loadMode, newExt)} × ${matchedReps}.`,
    };
  }

  // 2. HIGH RESERVE / UNDERSHOT EFFORT (Last RPE < Goal RPE - 0.5)
  if (rirDelta > 0.5) {
    if (sameLoadReps > rangeMax && loadMode !== 'bw_only') {
      const desiredReps = Math.min(rangeMax - 1, Math.max(rangeMin, prevReps));
      const idealSys = targetE1rm / (1 + (desiredReps + goalRir) / 30);
      let newExt = roundExtLoad(idealSys);
      if (newExt <= prevLoad) newExt = +(prevLoad + step).toFixed(2);
      const matchedReps = Math.max(
        rangeMin,
        Math.min(rangeMax, repsForExtLoad(newExt, targetE1rm))
      );

      return {
        action: 'increase_load',
        tone: 'success',
        badge: 'Increase Load',
        headline: `↑ Increase to ${formatLoad(loadMode, newExt)} × ${matchedReps} · High reserve last session`,
        sugLoad: newExt,
        sugReps: matchedReps,
        e1rm: Math.round(e1rm),
        sameLoadReps,
        altText: `Or keep ${formatLoad(loadMode, prevLoad)} × ${sameLoadReps} reps`,
        reason: `Last set logged ${formatEffort(prevRpe, notation)} — reaching ${formatEffort(goalRpe, notation)} at ${formatLoad(loadMode, prevLoad)} would take ~${sameLoadReps} reps (past ${rangeMin}–${rangeMax})${bwNote}. Bumping load to ${formatLoad(loadMode, newExt)} × ${matchedReps}.`,
      };
    }

    const targetReps = Math.max(prevReps + 1, sameLoadReps);
    const diff = targetReps - prevReps;
    return {
      action: 'increase_reps',
      tone: 'success',
      badge: `+${diff} Reps`,
      headline: `↑ Target ${formatLoad(loadMode, prevLoad)} × ${targetReps} (+${diff} rep${diff > 1 ? 's' : ''}) · Extra reserve last session`,
      sugLoad: prevLoad,
      sugReps: targetReps,
      e1rm: Math.round(e1rm),
      sameLoadReps,
      altText: null,
      reason: `Left ${rirDelta} extra RIR vs your ${formatEffort(goalRpe, notation)} target${bwNote} — prescribing ${targetReps} reps at ${formatLoad(loadMode, prevLoad)}.`,
    };
  }

  // 3. ON-TARGET EFFORT (Within ±0.5 RPE of Goal)
  if (loadMode !== 'bw_only' && bwShift >= 2.0 && sameLoadReps <= prevReps) {
    const cReps = Math.max(rangeMin, sameLoadReps);
    return {
      action: 'consolidate',
      tone: 'info',
      badge: 'Match Reps',
      headline: `→ Match ${formatLoad(loadMode, prevLoad)} × ${cReps} · Bodyweight up +${bwShift} kg`,
      sugLoad: prevLoad,
      sugReps: cReps,
      e1rm: Math.round(e1rm),
      sameLoadReps,
      altText: null,
      reason: `Bodyweight is up +${bwShift} kg since last session — matching ${formatLoad(loadMode, prevLoad)} × ${cReps} reps already increases total moved mass!`,
    };
  }

  if (prevReps >= rangeMax && loadMode !== 'bw_only') {
    const newExt = +(prevLoad + step).toFixed(2);
    const newSys = getSystemMass(loadMode, newExt, currentBodyweight);
    const rawNewLoadReps = 30 * (targetE1rm / newSys - 1) - goalRir;
    const matchedReps = Math.max(
      rangeMin,
      Math.min(rangeMax - 1, Math.floor(rawNewLoadReps))
    );
    return {
      action: 'increase_load',
      tone: 'success',
      badge: `+${step} kg`,
      headline: `↑ Increase to ${formatLoad(loadMode, newExt)} × ${matchedReps} · Hit top of ${rangeMin}–${rangeMax} range`,
      sugLoad: newExt,
      sugReps: matchedReps,
      e1rm: Math.round(e1rm),
      sameLoadReps,
      altText: `Or stay at ${formatLoad(loadMode, prevLoad)} × ${prevReps + 1} reps`,
      reason: `Hit ${prevReps} reps (top of ${rangeMin}–${rangeMax}) right on ${formatEffort(goalRpe, notation)}${bwNote}. Stepping up load by +${step} kg to ${formatLoad(loadMode, newExt)} × ${matchedReps}.`,
    };
  }

  return {
    action: 'increase_reps',
    tone: 'info',
    badge: '+1 Rep',
    headline: `↑ Aim for ${formatLoad(loadMode, prevLoad)} × ${prevReps + 1} (+1 rep) · On target last session`,
    sugLoad: prevLoad,
    sugReps: prevReps + 1,
    e1rm: Math.round(e1rm),
    sameLoadReps: prevReps + 1,
    altText: null,
    reason: `Hit ${prevReps} reps on target (${formatEffort(prevRpe, notation)}) inside ${rangeMin}–${rangeMax}${bwNote} — aiming for ${prevReps + 1} reps today.`,
  };
}
