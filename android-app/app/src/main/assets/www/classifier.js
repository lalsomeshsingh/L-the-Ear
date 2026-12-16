/**
 * Little Ear — Calibrated Cry Classifier & Context Engine (classifier.js)
 * Combines 14+ VAD-gated acoustic features with age-adjusted pitch baselines,
 * optional parent context priors, local calibration, and transparent evidence attribution.
 */
(function (global) {
  'use strict';

  const CATEGORIES = ['hunger', 'tired', 'pain', 'gas', 'attention'];

  const META = {
    hunger: {
      label: 'Hungry',
      short: 'Hunger',
      icon: '🍼',
      phrase: 'hungry',
      color: '#5B7FFF',
      checklist: [
        'Look for rooting, lip-smacking, or sucking on hands/fingers.',
        'Offer breast or bottle; pace feeding if baby gulps quickly.',
        'If fed very recently, consider a growth-spurt cluster feed or burp break.'
      ]
    },
    tired: {
      label: 'Tired / sleepy',
      short: 'Sleepy',
      icon: '🌙',
      phrase: 'tired and ready for sleep',
      color: '#8B74FF',
      checklist: [
        'Dim lights, lower noise, and reduce visual stimulation.',
        'Use rhythmic shushing, gentle swaying, or swaddling (if age-appropriate).',
        'Watch for eye-rubbing, yawning, or zoning out.'
      ]
    },
    pain: {
      label: 'Discomfort or pain',
      short: 'Pain / distress',
      icon: '🩹',
      phrase: 'in physical pain or acute discomfort',
      color: '#E8447F',
      checklist: [
        'Check diaper, tight clothing tags, hair tourniquets on fingers/toes, and skin temperature.',
        'Inspect for sudden startle, ear tugging, or fever.',
        'If intense high-pitched crying continues or seems unusual, contact a pediatrician.'
      ]
    },
    gas: {
      label: 'Gas or tummy ache',
      short: 'Gas / colic',
      icon: '💨',
      phrase: 'dealing with gas or tummy discomfort',
      color: '#F08C3E',
      checklist: [
        'Try gentle bicycle legs or clockwise tummy massage.',
        'Hold upright against your shoulder and gently pat/rub the back to burp.',
        'Watch for knee-pulling, back-arching, or clenched fists.'
      ]
    },
    attention: {
      label: 'Needs comfort / fussy',
      short: 'Comfort',
      icon: '🤲',
      phrase: 'fussy and wanting to be held or comforted',
      color: '#32A89C',
      checklist: [
        'Try skin-to-skin holding, slow walking, or calm talking/singing.',
        'Change scenery or check if baby is too warm or too cool.',
        'Notice if crying eases quickly as soon as picked up.'
      ]
    }
  };

  // Age-specific expected F0 baseline shift (Hz). Must match train_final_model.py AGE_F0_OFFSET.
  const AGE_F0_OFFSET = {
    newborn: 55,
    '1_3m': 25,
    '3_6m': 0,
    '6plus': -30
  };

  function modelSoftmax(logits) {
    const m = Math.max.apply(null, logits);
    const ex = logits.map(v => Math.exp(v - m));
    const s = ex.reduce((a, b) => a + b, 0) || 1;
    return ex.map(v => v / s);
  }

  /**
   * Run the trained Donate-a-Cry ensemble (L2 Logistic Regression + 64 Balanced Extra-Trees).
   */
  function predictTrainedModel(f, f0Shift) {
    const model = global.LittleEarModel;
    if (!model || !model.scaler || !model.logreg || !model.trees) return null;

    const mm = f.mfccMean || new Array(13).fill(0);
    const ms = f.mfccStd || new Array(13).fill(0);
    const adjP = f.medianPitch > 0 ? f.medianPitch - f0Shift : 0;

    const rawVec = [
      adjP,
      f.pitchSpreadHz,
      f.pitchCv,
      f.hyperphonationRatio,
      f.jitterPct,
      f.shimmerPct,
      f.meanHnrDb,
      f.meanArchScore,
      f.meanPitchSlopeHzPerSec,
      f.boutRatePerSec,
      f.meanBoutDurSec,
      f.dutyCycle,
      f.meanOnsetSharpness,
      f.meanCentroid,
      f.meanFlatness,
      f.meanTiltDb,
      f.meanStrainRatio,
      f.medianF1,
      f.formantSpread,
      typeof f.voicedRatio === 'number' ? f.voicedRatio : 0.5,
      f.mfccRoughness,
      f.mfccDynamics,
      mm[1] || 0, mm[2] || 0, mm[3] || 0, mm[4] || 0, mm[6] || 0, mm[11] || 0, mm[12] || 0,
      ms[1] || 0, ms[2] || 0, ms[6] || 0
    ];

    const means = model.scaler.means;
    const stds = model.scaler.stds;
    const x = new Array(rawVec.length);
    for (let j = 0; j < rawVec.length; j++) {
      const val = Number.isFinite(rawVec[j]) ? rawVec[j] : 0;
      const z = (val - means[j]) / stds[j];
      x[j] = Math.max(-4.5, Math.min(4.5, z));
    }

    // 1. L2 Logistic Regression probabilities
    const W = model.logreg.W;
    const b = model.logreg.b;
    const lrLogits = new Array(model.classes.length);
    for (let c = 0; c < model.classes.length; c++) {
      let s = b[c];
      const Wc = W[c];
      for (let j = 0; j < x.length; j++) s += Wc[j] * x[j];
      lrLogits[c] = s;
    }
    const lrProbs = modelSoftmax(lrLogits);

    // 2. Balanced Extra-Trees probabilities
    const etProbs = new Array(model.classes.length).fill(0);
    const trees = model.trees;
    for (let t = 0; t < trees.length; t++) {
      let node = trees[t];
      while (!node.l) {
        node = x[node.f] <= node.t ? node.a : node.b;
      }
      for (let c = 0; c < model.classes.length; c++) {
        etProbs[c] += node.p[c];
      }
    }
    const etSum = etProbs.reduce((u, v) => u + v, 0) || 1;
    for (let c = 0; c < etProbs.length; c++) etProbs[c] /= etSum;

    // 3. Calibrated Ensemble blend (55% LogReg + 45% Extra-Trees)
    const out = {};
    for (let c = 0; c < model.classes.length; c++) {
      const name = model.classes[c];
      out[name] = 0.55 * lrProbs[c] + 0.45 * etProbs[c];
    }
    return out;
  }

  function clamp01(v) {
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(1, v));
  }

  function bandScore(val, center, width) {
    if (!Number.isFinite(val) || val <= 0) return 0;
    const z = (val - center) / width;
    return Math.exp(-0.5 * z * z);
  }

  function rampUp(val, low, high) {
    return clamp01((val - low) / Math.max(1e-6, high - low));
  }

  function rampDown(val, low, high) {
    return clamp01((high - val) / Math.max(1e-6, high - low));
  }

  function softmax(logits, temperature) {
    const T = temperature || 1.0;
    const maxLogit = Math.max.apply(null, Object.values(logits));
    const exps = {};
    let sum = 0;
    for (let i = 0; i < CATEGORIES.length; i++) {
      const k = CATEGORIES[i];
      const e = Math.exp((logits[k] - maxLogit) / T);
      exps[k] = e;
      sum += e;
    }
    const probs = {};
    for (let i = 0; i < CATEGORIES.length; i++) {
      const k = CATEGORIES[i];
      probs[k] = sum > 0 ? exps[k] / sum : 1 / CATEGORIES.length;
    }
    return probs;
  }

  /**
   * Compute personalized adjustments from confirmed local feedback history.
   */
  function computeCalibration(history) {
    const adj = { f0Offset: 0, catBias: { hunger: 0, tired: 0, pain: 0, gas: 0, attention: 0 }, sampleCount: 0 };
    if (!Array.isArray(history) || history.length === 0) return adj;

    const confirmed = history.filter(h => h && h.confirmedCause && META[h.confirmedCause]);
    adj.sampleCount = confirmed.length;
    if (confirmed.length < 3) return adj;

    // Gentle shrinkage-bounded pitch baseline personalization
    const hungerPitches = confirmed
      .filter(h => h.confirmedCause === 'hunger' && h.medianPitch > 200)
      .map(h => h.medianPitch);
    if (hungerPitches.length >= 2) {
      const avgHungerF0 = hungerPitches.reduce((a, b) => a + b, 0) / hungerPitches.length;
      adj.f0Offset = Math.max(-55, Math.min(55, (avgHungerF0 - 425) * 0.45));
    }
    return adj;
  }

  /**
   * Classify DSP analysis output into ranked cause probabilities, evidence items,
   * and confidence/quality flags.
   */
  function classify(analysis, options) {
    const opts = options || {};
    const ageGroup = opts.ageGroup || '1_3m';
    const contextTags = Array.isArray(opts.contextTags) ? opts.contextTags : [];
    const calibration = computeCalibration(opts.history);

    if (!analysis || !analysis.ok || analysis.cryDetected === false) {
      return {
        valid: false,
        cryDetected: false,
        noDetectionReason: analysis ? (analysis.noDetectionReason || analysis.quality || 'no_cry') : 'no_cry',
        quality: analysis ? analysis.quality : 'too_quiet',
        reason: 'No infant cry detected.'
      };
    }

    const f = analysis.features;
    const f0Shift = (AGE_F0_OFFSET[ageGroup] || 0) + calibration.f0Offset;
    const adjPitch = f.medianPitch > 0 ? f.medianPitch - f0Shift : 0;

    // Raw log-evidence accumulators (balanced ceilings across all 5 causes)
    const logits = { hunger: 0.25, tired: 0.15, pain: 0.0, gas: 0.10, attention: 0.30 };
    const evidence = { hunger: [], tired: [], pain: [], gas: [], attention: [] };

    function addEv(cat, weight, reason, key, args) {
      logits[cat] += weight;
      if (weight >= 0.30 && reason) {
        evidence[cat].push({ weight, reason, key, args: args || [] });
      }
    }

    // Gate for pain-specific spectral/perturbation signals so normal-pitch room noise never falsely defaults to Discomfort/Pain
    const hasHighPitchDistress = adjPitch >= 490 || f.hyperphonationRatio >= 0.10;
    const painVoiceGate = hasHighPitchDistress ? 1.0 : 0.35;

    // 1. Fundamental Frequency (F0)
    if (adjPitch > 0) {
      const hz = Math.round(f.medianPitch);
      addEv('pain', rampUp(adjPitch, 505, 670) * 1.35, `High baseline pitch (${hz} Hz)`, 'highPitch', [hz]);
      addEv('hunger', bandScore(adjPitch, 425, 72) * 1.10, `Typical hunger pitch range (${hz} Hz)`, 'hungerPitch', [hz]);
      addEv('tired', rampDown(adjPitch, 285, 405) * 1.35, `Lower sleepy pitch (${hz} Hz)`, 'tiredPitch', [hz]);
      addEv('attention', bandScore(adjPitch, 385, 78) * 0.85, `Moderate fussing pitch (${hz} Hz)`, 'modPitch', [hz]);
      addEv('gas', bandScore(adjPitch, 455, 90) * 0.55, null);
    }

    // 2. Hyperphonation (> 650 Hz episodes — strong acute pain/distress indicator)
    if (f.hyperphonationRatio > 0.10) {
      const w = rampUp(f.hyperphonationRatio, 0.10, 0.40) * 1.95;
      const pctHyper = Math.round(f.hyperphonationRatio * 100);
      addEv('pain', w, `Hyperphonated peaks (${pctHyper}% > 650 Hz)`, 'hyper', [pctHyper]);
    }

    // 3. Pitch Contour Inside Bouts: Arched Melody (Hunger) vs Descending Droop (Tired)
    if (f.meanArchScore > 0.05) {
      addEv('hunger', rampUp(f.meanArchScore, 0.05, 0.22) * 1.60, `Arched rise-fall pitch melody`, 'arch');
    }
    if (f.meanPitchSlopeHzPerSec < -8) {
      const s = Math.round(f.meanPitchSlopeHzPerSec);
      const lowBonus = adjPitch > 0 && adjPitch < 370 ? 0.45 : 0;
      addEv('tired', rampUp(-f.meanPitchSlopeHzPerSec, 8, 45) * 1.85 + lowBonus, `Descending wail contour (${s} Hz/s)`, 'descSlope', [s]);
      logits.hunger -= rampUp(-f.meanPitchSlopeHzPerSec, 14, 55) * 0.45;
    }
    if (f.pitchCv < 0.14 && adjPitch > 495) {
      addEv('pain', rampDown(f.pitchCv, 0.05, 0.16) * 0.85, `Sustained tense high pitch`, 'tenseFlat');
    }

    // 4. Onset Attack Sharpness (Abrupt spike vs gradual ramp)
    if (f.meanOnsetSharpness > 0) {
      addEv('pain', rampUp(f.meanOnsetSharpness, 0.54, 0.94) * 1.05 * painVoiceGate, `Sudden sharp cry onset`, 'sharpOnset');
      addEv('gas', rampUp(f.meanOnsetSharpness, 0.38, 0.86) * 1.10, `Abrupt burst onset`, 'burstOnset');
      addEv('tired', rampDown(f.meanOnsetSharpness, 0.12, 0.48) * 1.05, `Gradual, drawn-out onset`, 'gradualOnset');
      addEv('hunger', bandScore(f.meanOnsetSharpness, 0.34, 0.15) * 0.55, null);
    }

    // 5. Temporal Bout Structure (Choppiness / Bout Rate / Bout Duration)
    if (f.boutCount > 0) {
      const durStr = f.meanBoutDurSec.toFixed(1);
      addEv('gas', rampUp(f.boutRatePerSec, 0.65, 1.2) * 2.05, `Choppy staccato bursts (${f.boutCount} bouts, ${durStr}s avg)`, 'choppyBouts', [f.boutCount, durStr]);
      addEv('gas', rampDown(f.meanBoutDurSec, 0.35, 0.80) * 1.30, null);

      if (f.boutRatePerSec > 0.82) {
        logits.hunger -= rampUp(f.boutRatePerSec, 0.82, 1.30) * 0.75;
      }

      addEv('hunger', bandScore(f.meanBoutDurSec, 1.25, 0.45) * 1.25, `Rhythmic cry cycles (${durStr}s per bout)`, 'rhythmicBouts', [durStr]);

      if (f.meanBoutDurSec > 1.65) {
        if (adjPitch > 505) {
          const maxStr = f.maxBoutDurSec.toFixed(1);
          addEv('pain', rampUp(f.meanBoutDurSec, 1.7, 3.2) * 0.95, `Prolonged intense cry (${maxStr}s max)`, 'longPain', [maxStr]);
        } else {
          addEv('tired', rampUp(f.meanBoutDurSec, 1.65, 2.8) * 1.30, `Long drawn-out wails (${durStr}s avg)`, 'longTired', [durStr]);
        }
      }

      addEv('attention', bandScore(f.dutyCycle, 0.34, 0.16) * 1.00, `Intermittent fussing with pauses`, 'intermittent');
    }

    // 6. Harmonics-to-Noise Ratio (HNR) & Perturbation (Jitter / Shimmer)
    if (f.meanHnrDb !== 0) {
      const hnrStr = f.meanHnrDb.toFixed(1);
      addEv('hunger', rampUp(f.meanHnrDb, 8.5, 18) * 1.05, `Clear harmonic tone (HNR ${hnrStr} dB)`, 'clearHnr', [hnrStr]);
      addEv('attention', rampUp(f.meanHnrDb, 7.5, 16) * 0.65, null);
      addEv('pain', rampDown(f.meanHnrDb, 1.5, 9.5) * 0.85 * painVoiceGate, `Strained/dysphonic voice (HNR ${hnrStr} dB)`, 'strainedPain', [hnrStr]);
      addEv('gas', rampDown(f.meanHnrDb, 1.5, 11.5) * 1.05, `Strained vocal texture (HNR ${hnrStr} dB)`, 'strainedGas', [hnrStr]);
    }
    if (f.jitterPct > 1.3) {
      const jitStr = f.jitterPct.toFixed(1);
      addEv('pain', rampUp(f.jitterPct, 1.5, 4.2) * 0.75 * painVoiceGate, `High pitch instability (jitter ${jitStr}%)`, 'jitterPain', [jitStr]);
      addEv('gas', rampUp(f.jitterPct, 1.3, 3.8) * 0.80, `Irregular strained vocal cycles`, 'jitterGas');
    }

    // 7. Spectral Brightness, Flatness & High-Freq Strain (within 210-3400 Hz cry band)
    const centHz = Math.round(f.meanCentroid);
    addEv('pain', rampUp(f.meanCentroid, 1750, 2650) * 0.80 * painVoiceGate, `Bright harsh spectrum (${centHz} Hz)`, 'brightSpec', [centHz]);
    addEv('tired', rampDown(f.meanCentroid, 1250, 2100) * 0.80, `Softer, warmer spectral tone`, 'warmSpec');
    addEv('gas', rampUp(f.meanFlatness, 0.05, 0.25) * 0.95, `Higher breath/grunt noise texture`, 'gruntNoise');
    addEv('pain', rampUp(f.meanStrainRatio, 0.24, 0.55) * 0.75 * painVoiceGate, `Strong upper-band vocal tension`, 'upperTension');

    // 8. Downsampled LPC Formants (F1 & F2-F1 spread)
    if (f.medianF1 > 0) {
      const f1Hz = Math.round(f.medianF1);
      addEv('pain', rampUp(f.medianF1, 740, 1080) * 0.85 * painVoiceGate, `Tense raised F1 formant (${f1Hz} Hz)`, 'highF1', [f1Hz]);
      addEv('hunger', bandScore(f.medianF1, 560, 140) * 0.55, null);
    }
    if (f.formantSpread > 0) {
      addEv('tired', rampUp(f.formantSpread, 950, 1450) * 0.80, `Open relaxed vocal-tract spacing`, 'openSpread');
    }

    // 9. MFCC Roughness & Dynamics
    if (f.mfccRoughness > 0) {
      addEv('pain', rampUp(f.mfccRoughness, 2.5, 4.8) * 0.50 * painVoiceGate, null);
      addEv('gas', rampUp(f.mfccDynamics, 0.34, 0.95) * 0.90, `Rapidly shifting cepstral timbre`, 'mfccDyn');
    }

    // Bioacoustic Softmax Probabilities (clinical evidence rules)
    const bioProbs = softmax(logits, 1.05);

    // Trained Donate-a-Cry ML Ensemble Probabilities (702 real infant cries)
    const mlProbs = predictTrainedModel(f, f0Shift);

    // Hybrid combination: 55% trained real-cry ML model + 45% bioacoustic log-evidence
    const combinedBaseLogits = {};
    for (let i = 0; i < CATEGORIES.length; i++) {
      const k = CATEGORIES[i];
      const bioLp = Math.log(Math.max(1e-6, bioProbs[k]));
      if (mlProbs && mlProbs[k] > 0) {
        const mlLp = Math.log(Math.max(1e-6, mlProbs[k]));
        combinedBaseLogits[k] = 0.55 * mlLp + 0.45 * bioLp;
      } else {
        combinedBaseLogits[k] = bioLp;
      }
    }
    const audioProbs = softmax(combinedBaseLogits, 0.88);

    // Optional Parent Context Log-Prior Adjustments (kept separate so user sees pure audio vs combined)
    const combinedLogits = Object.assign({}, combinedBaseLogits);
    const contextBoosts = [];

    if (contextTags.includes('hungry_window')) {
      combinedLogits.hunger += 0.95;
      contextBoosts.push('2.5+ hrs since last feed -> Hunger');
    }
    if (contextTags.includes('tired_window')) {
      combinedLogits.tired += 0.95;
      contextBoosts.push('Past wake window -> Tired');
    }
    if (contextTags.includes('post_feed_gas')) {
      combinedLogits.gas += 1.05;
      contextBoosts.push('Post-feed squirming -> Gas');
    }
    if (contextTags.includes('sudden_event')) {
      combinedLogits.pain += 1.10;
      contextBoosts.push('Sudden startle/bump -> Discomfort');
    }

    const finalProbs = contextTags.length > 0 ? softmax(combinedLogits, 1.15) : audioProbs;

    function toRoundedPercents(probs, order) {
      const out = {};
      let sum = 0;
      for (let i = 0; i < order.length; i++) {
        const k = order[i];
        out[k] = Math.round(probs[k] * 100);
        sum += out[k];
      }
      if (sum !== 100) out[order[0]] += 100 - sum;
      return out;
    }

    const sorted = CATEGORIES.slice().sort((a, b) => finalProbs[b] - finalProbs[a]);
    const audioSorted = CATEGORIES.slice().sort((a, b) => audioProbs[b] - audioProbs[a]);
    const pct = toRoundedPercents(finalProbs, sorted);
    const audioPct = toRoundedPercents(audioProbs, audioSorted);

    const top = sorted[0];
    const second = sorted[1];
    const margin = pct[top] - pct[second];

    let confidenceLevel = 'moderate';
    let confidenceKey = 'moderate';
    let confidenceLabel = 'Moderate match';
    if (analysis.adultSpeechSuspected) {
      confidenceLevel = 'low';
      confidenceKey = 'lowSpeech';
      confidenceLabel = 'Low pitch — may be speech';
    } else if (analysis.quality === 'noisy' || analysis.quality === 'short') {
      confidenceLevel = 'low';
      confidenceKey = analysis.quality === 'noisy' ? 'lowNoisy' : 'lowShort';
      confidenceLabel = analysis.quality === 'noisy' ? 'Noisy recording' : 'Short sample';
    } else if (margin >= 18 && pct[top] >= 38) {
      confidenceLevel = 'high';
      confidenceKey = 'high';
      confidenceLabel = 'Clear acoustic pattern';
    } else if (margin < 8) {
      confidenceLevel = 'blended';
      confidenceKey = 'blended';
      confidenceLabel = 'Blended signals';
    }

    let headlineMode = 'mod';
    let headline;
    if (analysis.adultSpeechSuspected) {
      headlineMode = 'speech';
      headline = `Low-pitched sound detected — if this is an infant cry, it leans ${META[top].phrase}.`;
    } else if (margin >= 18) {
      headlineMode = 'high';
      headline = `Likely ${META[top].phrase}.`;
    } else if (margin >= 8) {
      headlineMode = 'mod';
      headline = `Leaning toward ${META[top].phrase}.`;
    } else {
      headlineMode = 'mixed';
      headline = `Mixed signals — could be ${META[top].phrase} or ${META[second].phrase}.`;
    }

    // Top 4 acoustic reasons for top guess (sorted by strength)
    const sortedEvidence = evidence[top]
      .slice()
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 4);
    const topReasons = sortedEvidence.map(e => e.reason);
    const topEvidenceItems = sortedEvidence.map(e => ({ key: e.key, args: e.args, fallback: e.reason }));

    if (topReasons.length === 0) {
      topReasons.push('Balanced acoustic profile across pitch, tone, and rhythm');
      topEvidenceItems.push({ key: 'balancedFallback', args: [], fallback: topReasons[0] });
    }

    return {
      valid: true,
      quality: analysis.quality,
      adultSpeechSuspected: analysis.adultSpeechSuspected,
      confidenceLevel,
      confidenceKey,
      confidenceLabel,
      headlineMode,
      headline,
      top,
      second,
      third: sorted[2],
      margin,
      sorted,
      pct,
      audioPct,
      topReasons,
      topEvidenceItems,
      contextBoosts,
      contextTagsApplied: contextTags.slice(),
      calibrationUsed: calibration.sampleCount >= 3,
      trainedModelUsed: !!mlProbs,
      meta: META
    };
  }

  global.LittleEarClassifier = {
    CATEGORIES,
    META,
    classify,
    computeCalibration
  };
})(typeof window !== 'undefined' ? window : globalThis);
