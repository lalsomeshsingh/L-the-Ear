/**
 * Little Ear — Offline Digital Signal Processing Engine (dsp.js)
 * Pure-JS, deterministic, zero-dependency acoustic feature extraction for infant cries.
 * Operates identically on live microphone PCM captures and decoded audio files.
 */
(function (global) {
  'use strict';

  // ---------------- Math & Array Utilities ----------------
  function mean(arr) {
    let sum = 0;
    let count = 0;
    for (let i = 0; i < arr.length; i++) {
      const v = arr[i];
      if (Number.isFinite(v)) {
        sum += v;
        count++;
      }
    }
    return count > 0 ? sum / count : 0;
  }

  function stddev(arr) {
    const clean = [];
    for (let i = 0; i < arr.length; i++) {
      if (Number.isFinite(arr[i])) clean.push(arr[i]);
    }
    if (clean.length < 2) return 0;
    const m = mean(clean);
    let acc = 0;
    for (let i = 0; i < clean.length; i++) {
      const d = clean[i] - m;
      acc += d * d;
    }
    return Math.sqrt(acc / clean.length);
  }

  function percentile(arr, p) {
    const clean = [];
    for (let i = 0; i < arr.length; i++) {
      if (Number.isFinite(arr[i])) clean.push(arr[i]);
    }
    if (clean.length === 0) return 0;
    clean.sort((a, b) => a - b);
    const idx = Math.max(0, Math.min(1, p)) * (clean.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return clean[lo];
    return clean[lo] + (clean[hi] - clean[lo]) * (idx - lo);
  }

  function median(arr) {
    return percentile(arr, 0.5);
  }

  function medianFilter3(arr) {
    const out = arr.slice();
    for (let i = 1; i < arr.length - 1; i++) {
      const a = arr[i - 1], b = arr[i], c = arr[i + 1];
      if (a > 0 && b > 0 && c > 0) {
        const s = [a, b, c].sort((x, y) => x - y);
        out[i] = s[1];
      }
    }
    return out;
  }

  // ---------------- Pre-processing Filters ----------------
  /**
   * Remove DC offset and apply 2nd-order Butterworth High-Pass Filter (~100 Hz)
   * to strip room rumble, HVAC hum, and mic-handling thumps.
   */
  function preprocessSignal(input, sampleRate, cutoffHz) {
    const n = input.length;
    const out = new Float32Array(n);
    if (n === 0) return out;

    let dc = 0;
    for (let i = 0; i < n; i++) dc += input[i];
    dc /= n;

    const fc = cutoffHz || 100;
    const omega = (2 * Math.PI * fc) / sampleRate;
    const sn = Math.sin(omega);
    const cs = Math.cos(omega);
    const q = Math.SQRT1_2; // Butterworth Q = 0.7071
    const alpha = sn / (2 * q);

    const b0 = (1 + cs) / 2;
    const b1 = -(1 + cs);
    const b2 = (1 + cs) / 2;
    const a0 = 1 + alpha;
    const a1 = -2 * cs;
    const a2 = 1 - alpha;

    const nb0 = b0 / a0, nb1 = b1 / a0, nb2 = b2 / a0;
    const na1 = a1 / a0, na2 = a2 / a0;

    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    let maxAbs = 0;
    for (let i = 0; i < n; i++) {
      const x0 = input[i] - dc;
      const y0 = nb0 * x0 + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
      out[i] = y0;
      const ay = Math.abs(y0);
      if (ay > maxAbs) maxAbs = ay;
      x2 = x1; x1 = x0;
      y2 = y1; y1 = y0;
    }

    // Automatic gain normalization for quiet far-mic recordings (only if clearly above digital floor)
    if (maxAbs >= 0.004 && maxAbs < 0.35) {
      const gain = Math.min(25, 0.35 / maxAbs);
      for (let i = 0; i < n; i++) out[i] *= gain;
    }
    return out;
  }

  /**
   * Anti-aliased linear-phase boxcar + linear interpolation downsampler to ~12 kHz
   * so LPC order 12 models 0–6 kHz formants cleanly instead of wasting poles up to 24 kHz.
   */
  function downsample(signal, srcRate, targetRate) {
    if (srcRate <= targetRate) {
      return { samples: signal, sampleRate: srcRate };
    }
    const ratio = srcRate / targetRate;
    const outLen = Math.floor(signal.length / ratio);
    const out = new Float32Array(outLen);
    const halfWin = Math.max(1, Math.floor(ratio / 2));

    for (let i = 0; i < outLen; i++) {
      const center = i * ratio;
      const cInt = Math.floor(center);
      let sum = 0;
      let count = 0;
      const start = Math.max(0, cInt - halfWin);
      const end = Math.min(signal.length - 1, cInt + halfWin);
      for (let j = start; j <= end; j++) {
        sum += signal[j];
        count++;
      }
      out[i] = count > 0 ? sum / count : 0;
    }
    return { samples: out, sampleRate: targetRate };
  }

  // ---------------- Radix-2 Cooley-Tukey FFT ----------------
  function fftMagnitude(frame) {
    const N = frame.length; // Must be power of 2
    const re = new Float32Array(N);
    const im = new Float32Array(N);

    // Hann window
    for (let i = 0; i < N; i++) {
      const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
      re[i] = frame[i] * w;
    }

    // Bit reversal permutation
    let j = 0;
    for (let i = 0; i < N; i++) {
      if (i < j) {
        const tr = re[i]; re[i] = re[j]; re[j] = tr;
      }
      let m = N >> 1;
      while (m >= 1 && j >= m) {
        j -= m;
        m >>= 1;
      }
      j += m;
    }

    // Butterfly stages
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1;
      const step = (-2 * Math.PI) / size;
      const wStepRe = Math.cos(step);
      const wStepIm = Math.sin(step);
      for (let start = 0; start < N; start += size) {
        let wRe = 1;
        let wIm = 0;
        for (let k = 0; k < half; k++) {
          const evenIdx = start + k;
          const oddIdx = evenIdx + half;
          const tRe = wRe * re[oddIdx] - wIm * im[oddIdx];
          const tIm = wRe * im[oddIdx] + wIm * re[oddIdx];
          re[oddIdx] = re[evenIdx] - tRe;
          im[oddIdx] = im[evenIdx] - tIm;
          re[evenIdx] += tRe;
          im[evenIdx] += tIm;
          const nextWRe = wRe * wStepRe - wIm * wStepIm;
          wIm = wRe * wStepIm + wIm * wStepRe;
          wRe = nextWRe;
        }
      }
    }

    const bins = N >> 1;
    const mag = new Float32Array(bins);
    for (let i = 0; i < bins; i++) {
      mag[i] = Math.hypot(re[i], im[i]);
    }
    return mag;
  }

  // ---------------- YIN Pitch Tracker + HNR ----------------
  /**
   * YIN algorithm (de Cheveigné & Kawahara, 2002) with parabolic interpolation.
   * Returns { pitch, confidence, hnrDb } for a frame.
   */
  function yinPitch(frame, sampleRate, minHz, maxHz) {
    const N = frame.length;
    const halfN = N >> 1;
    const minLag = Math.max(2, Math.floor(sampleRate / (maxHz || 1150)));
    const maxLag = Math.min(halfN - 2, Math.ceil(sampleRate / (minHz || 140)));
    if (maxLag <= minLag + 2) return { pitch: 0, confidence: 0, hnrDb: 0 };

    const diff = new Float32Array(maxLag + 1);
    for (let tau = 1; tau <= maxLag; tau++) {
      let sum = 0;
      for (let i = 0; i < halfN; i++) {
        const d = frame[i] - frame[i + tau];
        sum += d * d;
      }
      diff[tau] = sum;
    }

    // Cumulative Mean Normalized Difference Function (CMNDF)
    const cmndf = new Float32Array(maxLag + 1);
    cmndf[0] = 1;
    let runningSum = 0;
    for (let tau = 1; tau <= maxLag; tau++) {
      runningSum += diff[tau];
      cmndf[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1;
    }

    const threshold = 0.16;
    let bestTau = -1;
    for (let tau = minLag; tau <= maxLag; tau++) {
      if (cmndf[tau] < threshold) {
        while (tau + 1 <= maxLag && cmndf[tau + 1] < cmndf[tau]) {
          tau++;
        }
        bestTau = tau;
        break;
      }
    }

    // Fallback to global minimum if slightly above strict threshold
    if (bestTau === -1) {
      let minVal = Infinity;
      for (let tau = minLag; tau <= maxLag; tau++) {
        if (cmndf[tau] < minVal) {
          minVal = cmndf[tau];
          bestTau = tau;
        }
      }
      if (minVal > 0.35 || bestTau <= 0) {
        return { pitch: 0, confidence: Math.max(0, 1 - minVal), hnrDb: 0 };
      }
    }

    // Parabolic interpolation around bestTau
    let refinedTau = bestTau;
    if (bestTau > minLag && bestTau < maxLag) {
      const s0 = cmndf[bestTau - 1];
      const s1 = cmndf[bestTau];
      const s2 = cmndf[bestTau + 1];
      const denom = 2 * s1 - s2 - s0;
      if (Math.abs(denom) > 1e-9) {
        const shift = (s2 - s0) / (2 * denom);
        if (Math.abs(shift) < 1) refinedTau += shift;
      }
    }

    const minCmndf = Math.max(0.001, Math.min(0.999, cmndf[bestTau]));
    const confidence = 1 - minCmndf;
    // Periodicity ratio r ≈ 1 - cmndf -> HNR = 10 * log10(r / (1 - r))
    const r = Math.max(0.01, Math.min(0.995, 1 - minCmndf));
    const hnrDb = 10 * Math.log10(r / (1 - r));
    const pitch = sampleRate / refinedTau;

    if (pitch < (minHz || 140) || pitch > (maxHz || 1150)) {
      return { pitch: 0, confidence: 0, hnrDb: 0 };
    }
    return { pitch, confidence, hnrDb };
  }

  // ---------------- Mel Filterbank & 13 MFCCs ----------------
  function hzToMel(hz) {
    return 2595 * Math.log10(1 + hz / 700);
  }
  function melToHz(mel) {
    return 700 * (Math.pow(10, mel / 2595) - 1);
  }

  function createMelFilterbank(numFilters, fftSize, sampleRate, minHz, maxHz) {
    const numBins = fftSize >> 1;
    const minMel = hzToMel(minHz);
    const maxMel = hzToMel(Math.min(maxHz, sampleRate / 2));
    const melPoints = new Float32Array(numFilters + 2);
    for (let i = 0; i < melPoints.length; i++) {
      melPoints[i] = minMel + ((maxMel - minMel) * i) / (numFilters + 1);
    }
    const binPoints = new Int32Array(melPoints.length);
    for (let i = 0; i < melPoints.length; i++) {
      const hz = melToHz(melPoints[i]);
      binPoints[i] = Math.min(numBins - 1, Math.max(0, Math.floor(((fftSize + 1) * hz) / sampleRate)));
    }

    const filters = [];
    for (let m = 1; m <= numFilters; m++) {
      const f = new Float32Array(numBins);
      const left = binPoints[m - 1];
      const center = binPoints[m];
      const right = binPoints[m + 1];
      for (let k = left; k < center; k++) {
        if (center > left) f[k] = (k - left) / (center - left);
      }
      for (let k = center; k <= right; k++) {
        if (right > center) f[k] = (right - k) / (right - center);
      }
      filters.push(f);
    }
    return filters;
  }

  function computeMfcc(powerSpec, filterbank, numCoeffs) {
    const M = filterbank.length;
    const logEnergies = new Float32Array(M);
    for (let m = 0; m < M; m++) {
      const filt = filterbank[m];
      let e = 0;
      for (let k = 0; k < filt.length; k++) {
        if (filt[k] > 0) e += powerSpec[k] * filt[k];
      }
      logEnergies[m] = Math.log(Math.max(e, 1e-12));
    }

    const coeffs = new Float32Array(numCoeffs);
    const scale = Math.sqrt(2 / M);
    for (let n = 0; n < numCoeffs; n++) {
      let sum = 0;
      for (let m = 0; m < M; m++) {
        sum += logEnergies[m] * Math.cos((Math.PI * n * (m + 0.5)) / M);
      }
      coeffs[n] = (n === 0 ? Math.sqrt(1 / M) : scale) * sum;
    }
    return coeffs;
  }

  // ---------------- Downsampled LPC Formant Tracker ----------------
  function estimateFormants12k(frame12k, sampleRate12k) {
    const n = frame12k.length;
    if (n < 64) return null;

    const x = new Float32Array(n);
    x[0] = frame12k[0];
    for (let i = 1; i < n; i++) x[i] = frame12k[i] - 0.97 * frame12k[i - 1];
    for (let i = 0; i < n; i++) {
      x[i] *= 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (n - 1));
    }

    const order = 12;
    const R = new Float64Array(order + 1);
    for (let lag = 0; lag <= order; lag++) {
      let sum = 0;
      for (let i = 0; i < n - lag; i++) sum += x[i] * x[i + lag];
      R[lag] = sum;
    }
    if (R[0] <= 1e-10) return null;

    let a = new Float64Array(order + 1);
    a[0] = 1;
    let e = R[0];
    for (let i = 1; i <= order; i++) {
      let acc = R[i];
      for (let j = 1; j < i; j++) acc += a[j] * R[i - j];
      const k = -acc / e;
      if (!Number.isFinite(k) || Math.abs(k) >= 0.999) break;
      const nextA = new Float64Array(a);
      for (let j = 1; j < i; j++) nextA[j] = a[j] + k * a[i - j];
      nextA[i] = k;
      a = nextA;
      e *= 1 - k * k;
      if (e <= 1e-12) break;
    }

    const nPts = 240;
    const maxFreq = Math.min(3800, sampleRate12k * 0.475);
    const spec = new Float64Array(nPts);
    const freqs = new Float64Array(nPts);

    for (let i = 0; i < nPts; i++) {
      const freq = 150 + (i / (nPts - 1)) * (maxFreq - 150);
      let real = 1;
      let imag = 0;
      for (let k = 1; k <= order; k++) {
        const ang = (-2 * Math.PI * freq * k) / sampleRate12k;
        real += a[k] * Math.cos(ang);
        imag += a[k] * Math.sin(ang);
      }
      spec[i] = 1 / Math.max(1e-6, Math.hypot(real, imag));
      freqs[i] = freq;
    }

    // Pick prominent peaks separated by at least 260 Hz
    const candidates = [];
    for (let i = 2; i < nPts - 2; i++) {
      if (spec[i] > spec[i - 1] && spec[i] > spec[i + 1] && spec[i] > spec[i - 2] && spec[i] > spec[i + 2]) {
        candidates.push({ freq: freqs[i], mag: spec[i] });
      }
    }
    candidates.sort((u, v) => v.mag - u.mag);

    const chosen = [];
    for (let i = 0; i < candidates.length; i++) {
      const cand = candidates[i];
      let tooClose = false;
      for (let j = 0; j < chosen.length; j++) {
        if (Math.abs(cand.freq - chosen[j].freq) < 260) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) chosen.push(cand);
      if (chosen.length === 3) break;
    }
    chosen.sort((u, v) => u.freq - v.freq);

    const f1 = chosen[0] && chosen[0].freq >= 250 && chosen[0].freq <= 1600 ? chosen[0].freq : 0;
    const f2 = chosen[1] && chosen[1].freq >= 900 && chosen[1].freq <= 3600 ? chosen[1].freq : 0;
    const f3 = chosen[2] ? chosen[2].freq : 0;
    return { f1, f2, f3 };
  }

  // ---------------- Main Analysis Pipeline ----------------
  /**
   * Analyze a mono Float32Array audio buffer at sampleRate.
   * Returns rich frame series, segmented cry bouts, acoustic summary, and quality metrics.
   */
  function analyzeAudio(rawSamples, sampleRate) {
    const totalDurationSec = rawSamples.length / sampleRate;
    const filtered = preprocessSignal(rawSamples, sampleRate, 95);

    // Sample-rate-invariant frame (~45-64ms power-of-2) and hop (~12ms)
    let frameSize = 2048;
    if (sampleRate <= 11025) frameSize = 512;
    else if (sampleRate <= 24000) frameSize = 1024;
    const hopSize = Math.max(64, Math.round(sampleRate * 0.012));
    const hopSec = hopSize / sampleRate;
    const numFrames = Math.max(0, Math.floor((filtered.length - frameSize) / hopSize) + 1);

    if (numFrames < 6) {
      return {
        ok: false,
        reason: 'too_short',
        durationSec: totalDurationSec,
        sampleRate
      };
    }

    const down = downsample(filtered, sampleRate, 12000);
    const downHop = Math.round(hopSec * down.sampleRate);
    const downFrameSize = Math.max(256, Math.round(down.sampleRate * 0.043));

    // Cap Mel & spectral bandwidth to 3800 Hz so 8 kHz phone/corpus audio and 48 kHz live mic share the same feature space
    const maxAnalysisHz = Math.min(3800, sampleRate * 0.475);
    const melFilters = createMelFilterbank(26, frameSize, sampleRate, 100, maxAnalysisHz);
    const binHz = sampleRate / frameSize;

    const frames = [];
    for (let f = 0; f < numFrames; f++) {
      const start = f * hopSize;
      const frame = filtered.subarray(start, start + frameSize);

      // RMS & ZCR
      let sumSq = 0;
      let zcrCount = 0;
      for (let i = 0; i < frameSize; i++) {
        const s = frame[i];
        sumSq += s * s;
        if (i > 0 && ((frame[i - 1] >= 0 && s < 0) || (frame[i - 1] < 0 && s >= 0))) {
          zcrCount++;
        }
      }
      const rms = Math.sqrt(sumSq / frameSize);
      const zcr = zcrCount / frameSize;

      // FFT spectral descriptors
      const mag = fftMagnitude(frame);
      const bins = mag.length;
      const powerSpec = new Float32Array(bins);
      let magSum = 0;
      let weightedFreqSum = 0;
      let logSum = 0;
      let arithSum = 0;
      let validFlatBins = 0;
      let lowBandEnergy = 0;  // 200 - 800 Hz
      let highBandEnergy = 0; // 1500 - 3800 Hz
      let strainEnergy = 0;   // 2000 - 3800 Hz
      let totalEnergy = 0;

      for (let k = 1; k < bins; k++) {
        const freq = k * binHz;
        const m = mag[k];
        const p = m * m;
        powerSpec[k] = p;

        if (freq <= maxAnalysisHz) {
          magSum += m;
          weightedFreqSum += freq * m;
          totalEnergy += p;
          if (freq >= 200 && freq <= 800) lowBandEnergy += p;
          if (freq >= 1500 && freq <= maxAnalysisHz) highBandEnergy += p;
          if (freq >= 2000 && freq <= maxAnalysisHz) strainEnergy += p;
        }
        if (freq >= 150 && freq <= maxAnalysisHz) {
          logSum += Math.log(Math.max(p, 1e-14));
          arithSum += p;
          validFlatBins++;
        }
      }

      const centroid = magSum > 0 ? weightedFreqSum / magSum : 0;
      const geomMean = validFlatBins > 0 ? Math.exp(logSum / validFlatBins) : 0;
      const meanPower = validFlatBins > 0 ? arithSum / validFlatBins : 0;
      const flatness = meanPower > 1e-14 ? Math.min(1, geomMean / meanPower) : 0;

      // 85% Spectral Rolloff
      let rolloff = 0;
      const rollTarget = totalEnergy * 0.85;
      let cumEnergy = 0;
      for (let k = 1; k < bins; k++) {
        const freq = k * binHz;
        if (freq > maxAnalysisHz) break;
        cumEnergy += powerSpec[k];
        if (cumEnergy >= rollTarget) {
          rolloff = freq;
          break;
        }
      }

      const spectralTiltDb = 10 * Math.log10((lowBandEnergy + 1e-12) / (highBandEnergy + 1e-12));
      const strainRatio = totalEnergy > 1e-12 ? strainEnergy / totalEnergy : 0;

      frames.push({
        t: (start + frameSize * 0.5) / sampleRate,
        rms,
        zcr,
        centroid,
        rolloff,
        flatness,
        spectralTiltDb,
        strainRatio,
        powerSpec,
        start
      });
    }

    // Adaptive noise floor & Voice Activity Detection (VAD)
    const rmsArr = frames.map(fr => fr.rms);
    const noiseFloorRms = Math.max(0.0015, percentile(rmsArr, 0.15));
    const peakRms = percentile(rmsArr, 0.96);
    const snrDb = 20 * Math.log10(Math.max(peakRms, 1e-6) / Math.max(noiseFloorRms, 1e-6));

    // Hysteresis VAD thresholds relative to recording's dynamic range
    const onsetThresh = Math.max(0.009, Math.max(noiseFloorRms * 2.5, peakRms * 0.19));
    const offsetThresh = Math.max(0.006, Math.max(noiseFloorRms * 1.7, peakRms * 0.11));

    let active = false;
    for (let i = 0; i < frames.length; i++) {
      if (!active && frames[i].rms >= onsetThresh) active = true;
      else if (active && frames[i].rms < offsetThresh) active = false;
      frames[i].active = active;
    }

    // Segment cry bouts (merge short gaps < 140ms, drop blips < 120ms)
    const minGapFrames = Math.round(0.14 / hopSec);
    const minBoutFrames = Math.round(0.12 / hopSec);

    // Bridge tiny gaps inside cry bursts
    let gapCount = 0;
    for (let i = 0; i < frames.length; i++) {
      if (!frames[i].active) {
        gapCount++;
      } else {
        if (gapCount > 0 && gapCount <= minGapFrames && i - gapCount > 0) {
          for (let g = i - gapCount; g < i; g++) frames[g].active = true;
        }
        gapCount = 0;
      }
    }

    const bouts = [];
    let boutStart = -1;
    for (let i = 0; i <= frames.length; i++) {
      const isAct = i < frames.length && frames[i].active;
      if (isAct && boutStart === -1) {
        boutStart = i;
      } else if (!isAct && boutStart !== -1) {
        const len = i - boutStart;
        if (len >= minBoutFrames) {
          bouts.push({ startIdx: boutStart, endIdx: i - 1 });
        } else {
          for (let k = boutStart; k < i; k++) frames[k].active = false;
        }
        boutStart = -1;
      }
    }

    // Run YIN pitch, MFCCs, and LPC formants ONLY on active/cry-candidate frames (faster + cleaner)
    const mfccFrames = [];
    const formantsList = [];
    const pitchRaw = new Float32Array(frames.length);

    for (let i = 0; i < frames.length; i++) {
      const fr = frames[i];
      if (!fr.active && fr.rms < offsetThresh * 1.2) {
        fr.pitch = 0;
        fr.pitchConf = 0;
        fr.hnrDb = 0;
        continue;
      }
      const slice = filtered.subarray(fr.start, fr.start + frameSize);
      const y = yinPitch(slice, sampleRate, 130, 1150);
      fr.pitch = y.pitch;
      fr.pitchConf = y.confidence;
      fr.hnrDb = y.hnrDb;
      pitchRaw[i] = y.pitch;

      if (fr.active) {
        const mfcc = computeMfcc(fr.powerSpec, melFilters, 13);
        fr.mfcc = mfcc;
        mfccFrames.push(mfcc);

        // Decimate formant extraction every 3rd active frame (~32ms)
        if (i % 3 === 0 && y.pitch > 0) {
          const dStart = Math.floor(i * downHop);
          if (dStart + downFrameSize <= down.samples.length) {
            const fm = estimateFormants12k(
              down.samples.subarray(dStart, dStart + downFrameSize),
              down.sampleRate
            );
            if (fm) formantsList.push(fm);
          }
        }
      }
    }

    // Smooth pitch contour to eliminate single-frame octave blips
    const pitchSmoothed = medianFilter3(pitchRaw);
    for (let i = 0; i < frames.length; i++) {
      frames[i].pitch = pitchSmoothed[i];
    }

    // Voiced cry frames (infant-range or general voiced)
    const voicedFrames = frames.filter(fr => fr.active && fr.pitch > 0);
    const activeFrames = frames.filter(fr => fr.active);

    const voicedPitches = voicedFrames.map(fr => fr.pitch);
    const adultLowPitches = voicedPitches.filter(p => p < 245).length;
    const infantBandPitches = voicedPitches.filter(p => p >= 245 && p <= 1050);

    // Summary Pitch & Perturbation Metrics
    const medianPitch = median(voicedPitches);
    const p10Pitch = percentile(voicedPitches, 0.10);
    const p90Pitch = percentile(voicedPitches, 0.90);
    const pitchSpreadHz = p90Pitch - p10Pitch;
    const pitchStd = stddev(voicedPitches);
    const pitchCv = medianPitch > 0 ? pitchStd / medianPitch : 0;
    const hyperphonationRatio = voicedPitches.length > 0
      ? voicedPitches.filter(p => p > 650).length / voicedPitches.length
      : 0;

    // Cycle-to-cycle Jitter (relative % pitch perturbation across adjacent voiced frames)
    const jitterDiffs = [];
    const shimmerDiffs = [];
    for (let i = 1; i < frames.length; i++) {
      const prev = frames[i - 1], curr = frames[i];
      if (prev.active && curr.active && prev.pitch > 0 && curr.pitch > 0) {
        jitterDiffs.push(Math.abs(curr.pitch - prev.pitch) / ((curr.pitch + prev.pitch) * 0.5));
        if (prev.rms > 0 && curr.rms > 0) {
          shimmerDiffs.push(Math.abs(curr.rms - prev.rms) / ((curr.rms + prev.rms) * 0.5));
        }
      }
    }
    const jitterPct = mean(jitterDiffs) * 100;
    const shimmerPct = mean(shimmerDiffs) * 100;

    // Bout-level contour & temporal metrics
    const boutDurations = [];
    const onsetSlopes = []; // normalized energy rise speed in first 150ms
    const archScores = [];  // rising then falling melody inside bout
    const fallSlopes = [];  // overall pitch slope (Hz/sec) inside bout

    for (let b = 0; b < bouts.length; b++) {
      const { startIdx, endIdx } = bouts[b];
      const dur = (endIdx - startIdx + 1) * hopSec;
      boutDurations.push(dur);

      // Peak RMS in this bout
      let bPeak = 0;
      let bPeakIdx = startIdx;
      const winEnd = Math.min(endIdx, startIdx + Math.round(0.35 / hopSec));
      for (let k = startIdx; k <= winEnd; k++) {
        if (frames[k].rms > bPeak) {
          bPeak = frames[k].rms;
          bPeakIdx = k;
        }
      }
      const timeToPeak = Math.max(hopSec, (bPeakIdx - startIdx + 1) * hopSec);
      const startRms = frames[startIdx].rms;
      if (bPeak > 0) {
        // 1.0 = instantaneous spike, 0.2 = slow gradual swell
        onsetSlopes.push(Math.min(1, ((bPeak - startRms) / bPeak) / (timeToPeak / 0.12)));
      }

      // Bout pitch contour shape (split bout into early / mid / late thirds)
      const bPitches = [];
      for (let k = startIdx; k <= endIdx; k++) {
        if (frames[k].pitch > 0) bPitches.push({ t: frames[k].t, p: frames[k].pitch });
      }
      if (bPitches.length >= 6) {
        const third = Math.floor(bPitches.length / 3);
        const early = mean(bPitches.slice(0, third).map(x => x.p));
        const mid = mean(bPitches.slice(third, 2 * third).map(x => x.p));
        const late = mean(bPitches.slice(2 * third).map(x => x.p));

        if (mid > 0) {
          // Positive arch when middle rises above both start and end
          const rise = (mid - early) / mid;
          const fall = (mid - late) / mid;
          const arch = rise > 0 && fall > 0 ? Math.min(rise, fall) * 2 : 0;
          archScores.push(arch);
        }

        const dt = Math.max(0.1, bPitches[bPitches.length - 1].t - bPitches[0].t);
        fallSlopes.push((late - early) / dt); // negative = descending pitch
      }
    }

    const activeTimeSec = activeFrames.length * hopSec;
    const dutyCycle = totalDurationSec > 0 ? activeTimeSec / totalDurationSec : 0;
    const boutRatePerSec = totalDurationSec > 0 ? bouts.length / totalDurationSec : 0;
    const meanBoutDurSec = mean(boutDurations);
    const maxBoutDurSec = boutDurations.length ? Math.max.apply(null, boutDurations) : 0;
    const meanOnsetSharpness = mean(onsetSlopes);
    const meanArchScore = mean(archScores);
    const meanPitchSlopeHzPerSec = mean(fallSlopes);

    // Spectral & Cepstral averages over active/voiced frames ONLY (no silence contamination!)
    const meanHnrDb = mean(voicedFrames.map(fr => fr.hnrDb));
    const meanCentroid = mean(activeFrames.map(fr => fr.centroid));
    const meanRolloff = mean(activeFrames.map(fr => fr.rolloff));
    const meanZcr = mean(activeFrames.map(fr => fr.zcr));
    const meanFlatness = mean(activeFrames.map(fr => fr.flatness));
    const meanTiltDb = mean(activeFrames.map(fr => fr.spectralTiltDb));
    const meanStrainRatio = mean(activeFrames.map(fr => fr.strainRatio));
    const meanActiveRms = mean(activeFrames.map(fr => fr.rms));

    // Formants
    const f1s = formantsList.map(x => x.f1).filter(v => v > 0);
    const f2s = formantsList.map(x => x.f2).filter(v => v > 0);
    const medianF1 = median(f1s);
    const medianF2 = median(f2s);
    const formantSpread = medianF1 > 0 && medianF2 > 0 ? medianF2 - medianF1 : 0;

    // MFCC mean + std + temporal delta variance
    const meanMfcc = new Array(13).fill(0);
    const stdMfcc = new Array(13).fill(0);
    const deltaMfccMag = [];
    if (mfccFrames.length > 0) {
      for (let i = 0; i < mfccFrames.length; i++) {
        for (let c = 0; c < 13; c++) meanMfcc[c] += mfccFrames[i][c];
        if (i > 0) {
          let dSum = 0;
          for (let c = 1; c <= 6; c++) {
            dSum += Math.abs(mfccFrames[i][c] - mfccFrames[i - 1][c]);
          }
          deltaMfccMag.push(dSum / 6);
        }
      }
      for (let c = 0; c < 13; c++) meanMfcc[c] /= mfccFrames.length;
      for (let i = 0; i < mfccFrames.length; i++) {
        for (let c = 0; c < 13; c++) {
          const d = mfccFrames[i][c] - meanMfcc[c];
          stdMfcc[c] += d * d;
        }
      }
      for (let c = 0; c < 13; c++) stdMfcc[c] = Math.sqrt(stdMfcc[c] / mfccFrames.length);
    }
    let mfccRoughness = 0;
    for (let c = 1; c <= 5; c++) mfccRoughness += Math.abs(meanMfcc[c]);
    mfccRoughness /= 5;
    const mfccDynamics = mean(deltaMfccMag);

    // Signal quality & infant-cry plausibility check
    const hasEnoughSignal = voicedFrames.length >= 10 && activeTimeSec >= 0.4 && peakRms >= 0.012;
    const adultSpeechSuspected =
      voicedPitches.length >= 12 &&
      adultLowPitches / voicedPitches.length > 0.68 &&
      infantBandPitches.length < 8;

    let quality = 'good';
    if (!hasEnoughSignal) quality = 'too_quiet';
    else if (adultSpeechSuspected) quality = 'non_cry';
    else if (snrDb < 8) quality = 'noisy';
    else if (totalDurationSec < 4 || activeTimeSec < 1.2) quality = 'short';

    // Downsampled timeline points (~180 bins) for Canvas visualization
    const timelineBins = 180;
    const timeline = [];
    const step = Math.max(1, frames.length / timelineBins);
    for (let i = 0; i < timelineBins && Math.floor(i * step) < frames.length; i++) {
      const f0 = Math.floor(i * step);
      const f1 = Math.min(frames.length, Math.floor((i + 1) * step));
      let maxR = 0;
      const ps = [];
      let anyAct = false;
      for (let k = f0; k < f1; k++) {
        if (frames[k].rms > maxR) maxR = frames[k].rms;
        if (frames[k].pitch > 0) ps.push(frames[k].pitch);
        if (frames[k].active) anyAct = true;
      }
      timeline.push({
        t: frames[f0].t,
        rms: maxR,
        pitch: ps.length ? median(ps) : 0,
        active: anyAct
      });
    }

    return {
      ok: hasEnoughSignal,
      quality,
      adultSpeechSuspected,
      durationSec: totalDurationSec,
      activeTimeSec,
      sampleRate,
      snrDb,
      noiseFloorRms,
      peakRms,
      meanActiveRms,
      voicedCount: voicedFrames.length,
      bouts: bouts.map(b => ({
        startSec: frames[b.startIdx].t,
        endSec: frames[b.endIdx].t,
        durationSec: (b.endIdx - b.startIdx + 1) * hopSec
      })),
      timeline,
      features: {
        medianPitch,
        p10Pitch,
        p90Pitch,
        pitchSpreadHz,
        pitchCv,
        hyperphonationRatio,
        jitterPct,
        shimmerPct,
        meanHnrDb,
        boutCount: bouts.length,
        boutRatePerSec,
        meanBoutDurSec,
        maxBoutDurSec,
        dutyCycle,
        meanOnsetSharpness,
        meanArchScore,
        meanPitchSlopeHzPerSec,
        meanCentroid,
        meanRolloff,
        meanZcr,
        meanFlatness,
        meanTiltDb,
        meanStrainRatio,
        medianF1,
        medianF2,
        formantSpread,
        mfccRoughness,
        mfccDynamics,
        mfccMean: meanMfcc,
        mfccStd: stdMfcc,
        voicedRatio: activeFrames.length > 0 ? voicedFrames.length / activeFrames.length : 0,
        snrDb
      }
    };
  }

  // ---------------- WAV Encoder (for universal playback & export) ----------------
  function encodeWavBlob(samples, sampleRate) {
    const numSamples = samples.length;
    const buffer = new ArrayBuffer(44 + numSamples * 2);
    const view = new DataView(buffer);

    function writeStr(offset, str) {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    }

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + numSamples * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, numSamples * 2, true);

    let offset = 44;
    for (let i = 0; i < numSamples; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
      offset += 2;
    }

    return new Blob([buffer], { type: 'audio/wav' });
  }

  // ---------------- Acoustic Cry Synthesizer (Demo / Verification) ----------------
  /**
   * Generates realistic synthetic infant cry PCM signals with target F0 contour,
   * formants (F1/F2/F3), breath pauses, onset envelope, and aspiration noise.
   * Useful both for testing the DSP pipeline and letting parents demo the UI.
   */
  function synthesizeCryDemo(type, sampleRate) {
    const sr = sampleRate || 44100;
    const duration = 8.5;
    const n = Math.floor(sr * duration);
    const out = new Float32Array(n);

    // Simple deterministic LCG PRNG for reproducible tests
    let seed = 1234567;
    function rand() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 0xFFFFFFFF) * 2 - 1;
    }

    // Configure cry profile parameters
    const profiles = {
      hunger: {
        bouts: [[0.4, 1.85], [2.25, 3.7], [4.1, 5.55], [5.95, 7.45]],
        baseF0: 420,
        f0Arch: 95,
        f0Slope: 0,
        jitter: 0.008,
        noiseMix: 0.06,
        attackSec: 0.16,
        f1: 580, f2: 1450
      },
      pain: {
        bouts: [[0.35, 3.1], [4.5, 7.3]], // sudden intense long cry + breath-hold pause
        baseF0: 645,
        f0Arch: 55,
        f0Slope: -12,
        jitter: 0.036,
        noiseMix: 0.28,
        attackSec: 0.022, // abrupt onset
        f1: 880, f2: 1920
      },
      tired: {
        bouts: [[0.5, 2.7], [3.4, 5.6], [6.2, 8.1]],
        baseF0: 350,
        f0Arch: 10,
        f0Slope: -75, // drooping descending wail
        jitter: 0.012,
        noiseMix: 0.09,
        attackSec: 0.30,
        f1: 490, f2: 1680
      },
      gas: {
        bouts: [
          [0.3, 0.72], [0.95, 1.4], [1.65, 2.08], [2.45, 2.88],
          [3.2, 3.65], [4.0, 4.48], [4.85, 5.28], [5.7, 6.18], [6.6, 7.1]
        ],
        baseF0: 465,
        f0Arch: 35,
        f0Slope: 15,
        jitter: 0.036,
        noiseMix: 0.36, // strained/noisy grunting texture
        attackSec: 0.035,
        f1: 680, f2: 1620
      }
    };

    const cfg = profiles[type] || profiles.hunger;

    // 2nd-order bandpass resonator helper
    function makeResonator(freq, bw) {
      const r = Math.exp((-Math.PI * bw) / sr);
      const theta = (2 * Math.PI * freq) / sr;
      return { a1: -2 * r * Math.cos(theta), a2: r * r, y1: 0, y2: 0 };
    }
    function stepRes(res, x) {
      const y = x - res.a1 * res.y1 - res.a2 * res.y2;
      res.y2 = res.y1;
      res.y1 = y;
      return y;
    }

    const r1 = makeResonator(cfg.f1, 120);
    const r2 = makeResonator(cfg.f2, 180);
    const r3 = makeResonator(3100, 260);

    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      let env = 0;
      let localNorm = 0;

      for (let b = 0; b < cfg.bouts.length; b++) {
        const [bs, be] = cfg.bouts[b];
        if (t >= bs && t <= be) {
          const dur = be - bs;
          localNorm = (t - bs) / dur;
          const att = Math.min(1, (t - bs) / cfg.attackSec);
          const rel = Math.min(1, (be - t) / 0.14);
          env = att * rel;
          break;
        }
      }

      if (env > 0) {
        const arch = Math.sin(Math.PI * localNorm) * cfg.f0Arch;
        const slope = (localNorm - 0.5) * cfg.f0Slope;
        const vibrato = Math.sin(2 * Math.PI * 5.2 * t) * 8;
        const jit = 1 + rand() * cfg.jitter;
        const f0 = Math.max(180, (cfg.baseF0 + arch + slope + vibrato) * jit);

        phase += f0 / sr;
        if (phase >= 1) phase -= 1;

        // Glottal pulse harmonic stack (richer harmonics than pure sine)
        let glottal = 0;
        for (let h = 1; h <= 7; h++) {
          glottal += (Math.sin(2 * Math.PI * h * phase) / Math.pow(h, 1.15));
        }
        const excitation = (1 - cfg.noiseMix) * glottal + cfg.noiseMix * rand() * 1.8;

        // Parallel formant vocal-tract shaping
        const s1 = stepRes(r1, excitation) * 0.45;
        const s2 = stepRes(r2, excitation) * 0.30;
        const s3 = stepRes(r3, excitation) * 0.15;
        out[i] = Math.tanh((s1 + s2 + s3) * 0.14) * env * 0.72;
      } else {
        // Gentle room-floor noise during pauses
        out[i] = rand() * 0.0025;
      }
    }

    return { samples: out, sampleRate: sr };
  }

  global.LittleEarDSP = {
    analyzeAudio,
    yinPitch,
    encodeWavBlob,
    synthesizeCryDemo,
    utils: { mean, stddev, median, percentile }
  };
})(typeof window !== 'undefined' ? window : globalThis);
