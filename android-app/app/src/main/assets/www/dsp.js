/**
 * Little Ear — Offline Digital Signal Processing Engine (dsp.js)
 * Pure-JS, deterministic, zero-dependency acoustic feature extraction for infant cries.
 * Includes cry-bandpass filtering (210-3400 Hz), adaptive spectral noise subtraction,
 * noise-gated playback audio synthesis, and strict cry-vs-non-cry detection.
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

  // ---------------- Biquad Filters & Pre-processing ----------------
  function applyBiquad(input, sampleRate, type, cutoffHz) {
    const n = input.length;
    const out = new Float32Array(n);
    if (n === 0) return out;

    const fc = Math.min(cutoffHz, sampleRate * 0.45);
    const omega = (2 * Math.PI * fc) / sampleRate;
    const sn = Math.sin(omega);
    const cs = Math.cos(omega);
    const q = Math.SQRT1_2;
    const alpha = sn / (2 * q);

    let b0, b1, b2;
    if (type === 'lowpass') {
      b0 = (1 - cs) / 2;
      b1 = 1 - cs;
      b2 = (1 - cs) / 2;
    } else {
      b0 = (1 + cs) / 2;
      b1 = -(1 + cs);
      b2 = (1 + cs) / 2;
    }
    const a0 = 1 + alpha;
    const a1 = -2 * cs;
    const a2 = 1 - alpha;

    const nb0 = b0 / a0, nb1 = b1 / a0, nb2 = b2 / a0;
    const na1 = a1 / a0, na2 = a2 / a0;

    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < n; i++) {
      const x0 = input[i];
      const y0 = nb0 * x0 + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
      out[i] = y0;
      x2 = x1; x1 = x0;
      y2 = y1; y1 = y0;
    }
    return out;
  }

  /**
   * Remove DC offset, auto-gain quiet far-mic recordings, and produce:
   * - broadSignal (95 Hz HPF for adult-speech check)
   * - crySignal (210-3400 Hz Butterworth bandpass to strip room rumble, fan drone & >3.4 kHz hiss)
   */
  function preprocessSignal(input, sampleRate) {
    const n = input.length;
    const zeroMean = new Float32Array(n);
    if (n === 0) return { broadSignal: zeroMean, crySignal: zeroMean, gainApplied: 1 };

    let dc = 0;
    for (let i = 0; i < n; i++) dc += input[i];
    dc /= n;
    for (let i = 0; i < n; i++) zeroMean[i] = input[i] - dc;

    const broad = applyBiquad(zeroMean, sampleRate, 'highpass', 95);
    let maxAbs = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.abs(broad[i]);
      if (a > maxAbs) maxAbs = a;
    }

    let gainApplied = 1;
    if (maxAbs >= 0.004 && maxAbs < 0.35) {
      gainApplied = Math.min(25, 0.35 / maxAbs);
      for (let i = 0; i < n; i++) broad[i] *= gainApplied;
    }

    // Isolate the infant cry frequency band (210 Hz - 3400 Hz)
    const hpf = applyBiquad(broad, sampleRate, 'highpass', 210);
    const crySignal = sampleRate > 8200 ? applyBiquad(hpf, sampleRate, 'lowpass', 3400) : hpf;

    return { broadSignal: broad, crySignal, gainApplied };
  }

  /**
   * Anti-aliased downsampler to ~12 kHz for accurate LPC formant estimation.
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
    const N = frame.length;
    const re = new Float32Array(N);
    const im = new Float32Array(N);

    for (let i = 0; i < N; i++) {
      const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
      re[i] = frame[i] * w;
    }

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
  function yinPitch(frame, sampleRate, minHz, maxHz) {
    const N = frame.length;
    const halfN = N >> 1;
    const minLag = Math.max(2, Math.floor(sampleRate / (maxHz || 1150)));
    const maxLag = Math.min(halfN - 2, Math.ceil(sampleRate / (minHz || 115)));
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

    const cmndf = new Float32Array(maxLag + 1);
    cmndf[0] = 1;
    let runningSum = 0;
    for (let tau = 1; tau <= maxLag; tau++) {
      runningSum += diff[tau];
      cmndf[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1;
    }

    const threshold = 0.17;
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

    if (bestTau === -1) {
      let minVal = Infinity;
      for (let tau = minLag; tau <= maxLag; tau++) {
        if (cmndf[tau] < minVal) {
          minVal = cmndf[tau];
          bestTau = tau;
        }
      }
      if (minVal > 0.36 || bestTau <= 0) {
        return { pitch: 0, confidence: Math.max(0, 1 - minVal), hnrDb: 0 };
      }
    }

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
    const r = Math.max(0.01, Math.min(0.995, 1 - minCmndf));
    const hnrDb = 10 * Math.log10(r / (1 - r));
    const pitch = sampleRate / refinedTau;

    if (pitch < (minHz || 115) || pitch > (maxHz || 1150)) {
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
    const maxFreq = Math.min(3600, sampleRate12k * 0.475);
    const spec = new Float64Array(nPts);
    const freqs = new Float64Array(nPts);

    for (let i = 0; i < nPts; i++) {
      const freq = 180 + (i / (nPts - 1)) * (maxFreq - 180);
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
    const f2 = chosen[1] && chosen[1].freq >= 900 && chosen[1].freq <= 3400 ? chosen[1].freq : 0;
    const f3 = chosen[2] ? chosen[2].freq : 0;
    return { f1, f2, f3 };
  }

  // ---------------- Main Analysis Pipeline ----------------
  function analyzeAudio(rawSamples, sampleRate) {
    const totalDurationSec = rawSamples.length / sampleRate;
    const { broadSignal, crySignal } = preprocessSignal(rawSamples, sampleRate);

    let frameSize = 2048;
    if (sampleRate <= 11025) frameSize = 512;
    else if (sampleRate <= 24000) frameSize = 1024;
    const hopSize = Math.max(64, Math.round(sampleRate * 0.012));
    const hopSec = hopSize / sampleRate;
    const numFrames = Math.max(0, Math.floor((crySignal.length - frameSize) / hopSize) + 1);

    if (numFrames < 6) {
      return {
        ok: false,
        cryDetected: false,
        noDetectionReason: 'too_short',
        reason: 'too_short',
        durationSec: totalDurationSec,
        sampleRate
      };
    }

    const down = downsample(crySignal, sampleRate, 12000);
    const downHop = Math.round(hopSec * down.sampleRate);
    const downFrameSize = Math.max(256, Math.round(down.sampleRate * 0.043));

    const maxAnalysisHz = Math.min(3500, sampleRate * 0.475);
    const melFilters = createMelFilterbank(26, frameSize, sampleRate, 180, maxAnalysisHz);
    const binHz = sampleRate / frameSize;
    const bins = frameSize >> 1;

    // Pass 1: Frame RMS, ZCR, and raw FFT power spectra on cry-band signal
    const frames = [];
    for (let f = 0; f < numFrames; f++) {
      const start = f * hopSize;
      const frame = crySignal.subarray(start, start + frameSize);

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

      const mag = fftMagnitude(frame);
      const rawPower = new Float32Array(bins);
      for (let k = 1; k < bins; k++) rawPower[k] = mag[k] * mag[k];

      frames.push({
        t: (start + frameSize * 0.5) / sampleRate,
        rms,
        zcr,
        rawPower,
        start
      });
    }

    // Adaptive noise floor & Spectral Noise Profile estimation (quietest 20% of frames)
    const rmsArr = frames.map(fr => fr.rms);
    const noiseFloorRms = Math.max(0.0012, percentile(rmsArr, 0.15));
    const peakRms = percentile(rmsArr, 0.96);
    const snrDb = 20 * Math.log10(Math.max(peakRms, 1e-6) / Math.max(noiseFloorRms, 1e-6));

    const sortedByRms = frames.slice().sort((a, b) => a.rms - b.rms);
    const noiseCount = Math.max(2, Math.floor(frames.length * 0.20));
    const noisePowerSpec = new Float32Array(bins);
    for (let i = 0; i < noiseCount; i++) {
      const rp = sortedByRms[i].rawPower;
      for (let k = 1; k < bins; k++) noisePowerSpec[k] += rp[k] / noiseCount;
    }

    // Apply adaptive spectral subtraction when ambient noise is present
    const applyNoiseSub = snrDb < 28 && snrDb > 2;
    const subAlpha = applyNoiseSub ? (snrDb < 14 ? 1.55 : (snrDb < 20 ? 1.25 : 0.95)) : 0;
    let totalRawPow = 0;
    let totalCleanPow = 0;

    for (let f = 0; f < frames.length; f++) {
      const fr = frames[f];
      const rp = fr.rawPower;
      const cleanPower = new Float32Array(bins);
      let magSum = 0;
      let weightedFreqSum = 0;
      let logSum = 0;
      let arithSum = 0;
      let validFlatBins = 0;
      let lowBandEnergy = 0;
      let highBandEnergy = 0;
      let strainEnergy = 0;
      let totalEnergy = 0;

      for (let k = 1; k < bins; k++) {
        const freq = k * binHz;
        const pRaw = rp[k];
        const pSub = applyNoiseSub
          ? Math.max(pRaw * 0.08, pRaw - subAlpha * noisePowerSpec[k])
          : pRaw;
        cleanPower[k] = pSub;

        if (freq <= maxAnalysisHz) {
          totalRawPow += pRaw;
          totalCleanPow += pSub;
          const m = Math.sqrt(pSub);
          magSum += m;
          weightedFreqSum += freq * m;
          totalEnergy += pSub;
          if (freq >= 200 && freq <= 800) lowBandEnergy += pSub;
          if (freq >= 1500 && freq <= maxAnalysisHz) highBandEnergy += pSub;
          if (freq >= 2000 && freq <= maxAnalysisHz) strainEnergy += pSub;
        }
        if (freq >= 180 && freq <= maxAnalysisHz) {
          logSum += Math.log(Math.max(pSub, 1e-14));
          arithSum += pSub;
          validFlatBins++;
        }
      }

      fr.powerSpec = cleanPower;
      fr.centroid = magSum > 0 ? weightedFreqSum / magSum : 0;
      const geomMean = validFlatBins > 0 ? Math.exp(logSum / validFlatBins) : 0;
      const meanPower = validFlatBins > 0 ? arithSum / validFlatBins : 0;
      fr.flatness = meanPower > 1e-14 ? Math.min(1, geomMean / meanPower) : 0;

      let rolloff = 0;
      const rollTarget = totalEnergy * 0.85;
      let cumEnergy = 0;
      for (let k = 1; k < bins; k++) {
        const freq = k * binHz;
        if (freq > maxAnalysisHz) break;
        cumEnergy += cleanPower[k];
        if (cumEnergy >= rollTarget) {
          rolloff = freq;
          break;
        }
      }
      fr.rolloff = rolloff;
      fr.spectralTiltDb = 10 * Math.log10((lowBandEnergy + 1e-12) / (highBandEnergy + 1e-12));
      fr.strainRatio = totalEnergy > 1e-12 ? strainEnergy / totalEnergy : 0;
    }

    // Measure total environmental noise attenuation (210Hz-3.4kHz bandpass + spectral subtraction)
    let broadQuietSq = 0;
    let cryQuietSq = 0;
    const checkN = Math.min(frames.length, Math.max(4, Math.floor(frames.length * 0.25)));
    for (let i = 0; i < checkN; i++) {
      const st = sortedByRms[i].start;
      for (let k = st; k < st + frameSize && k < broadSignal.length; k += 4) {
        broadQuietSq += broadSignal[k] * broadSignal[k];
        cryQuietSq += crySignal[k] * crySignal[k];
      }
    }
    const bandAttenDb = broadQuietSq > 1e-10 && cryQuietSq > 1e-10
      ? Math.max(0, 10 * Math.log10(broadQuietSq / cryQuietSq))
      : 0;
    const specAttenDb = applyNoiseSub && totalRawPow > 0 && totalCleanPow > 0
      ? Math.max(0, 10 * Math.log10(totalRawPow / totalCleanPow))
      : 0;
    const noiseReducedDb = bandAttenDb + specAttenDb;

    // Hysteresis VAD thresholds relative to recording's dynamic range
    const onsetThresh = Math.max(0.008, Math.max(noiseFloorRms * 2.4, peakRms * 0.20));
    const offsetThresh = Math.max(0.005, Math.max(noiseFloorRms * 1.6, peakRms * 0.12));

    let active = false;
    for (let i = 0; i < frames.length; i++) {
      if (!active && frames[i].rms >= onsetThresh) active = true;
      else if (active && frames[i].rms < offsetThresh) active = false;
      frames[i].active = active;
    }

    // Check broadSignal pitch on active frames to distinguish adult speech (<230 Hz) vs infant cry
    let adultSpeechFrames = 0;
    const pitchRaw = new Float32Array(frames.length);
    const mfccFrames = [];
    const formantsList = [];

    for (let i = 0; i < frames.length; i++) {
      const fr = frames[i];
      if (!fr.active && fr.rms < offsetThresh * 1.2) {
        fr.pitch = 0;
        fr.pitchConf = 0;
        fr.hnrDb = 0;
        fr.isCryFrame = false;
        continue;
      }

      // Check broad-band pitch first to catch low-pitched adult speech (100-230 Hz)
      const broadSlice = broadSignal.subarray(fr.start, fr.start + frameSize);
      const yBroad = yinPitch(broadSlice, sampleRate, 105, 1150);

      // Run cry-band YIN pitch (220-1150 Hz) for high resistance to fan/traffic rumble
      const crySlice = crySignal.subarray(fr.start, fr.start + frameSize);
      const yCry = yinPitch(crySlice, sampleRate, 220, 1150);

      if (yBroad.pitch > 0 && yBroad.pitch < 230 && yBroad.confidence >= 0.62 && yCry.confidence < 0.68) {
        adultSpeechFrames++;
        fr.pitch = 0;
        fr.pitchConf = 0;
        fr.hnrDb = 0;
        fr.isCryFrame = false;
      } else {
        fr.pitch = yCry.pitch;
        fr.pitchConf = yCry.confidence;
        fr.hnrDb = yCry.hnrDb;
        fr.isCryFrame = fr.active && yCry.pitch >= 230 && yCry.pitch <= 1050 && yCry.confidence >= 0.48;
      }
      pitchRaw[i] = fr.pitch;
    }

    // Smooth pitch contour and re-evaluate cry-frame membership
    const pitchSmoothed = medianFilter3(pitchRaw);
    for (let i = 0; i < frames.length; i++) {
      frames[i].pitch = pitchSmoothed[i];
      frames[i].isCryFrame = frames[i].active && frames[i].pitch >= 230 && frames[i].pitch <= 1050 && frames[i].pitchConf >= 0.46;
    }

    // Segment cry bouts ONLY where active cry-voiced support exists
    const minGapFrames = Math.round(0.14 / hopSec);
    const minBoutFrames = Math.round(0.12 / hopSec);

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
        // Require at least 3 cry-voiced frames inside a bout so pure claps/bumps aren't counted as cry bouts
        let cryInBout = 0;
        for (let k = boutStart; k < i; k++) if (frames[k].isCryFrame) cryInBout++;
        if (len >= minBoutFrames && cryInBout >= 3) {
          bouts.push({ startIdx: boutStart, endIdx: i - 1 });
        } else {
          for (let k = boutStart; k < i; k++) {
            frames[k].active = false;
            frames[k].isCryFrame = false;
          }
        }
        boutStart = -1;
      }
    }

    // Extract MFCCs and Formants strictly on confirmed cry-voiced frames
    for (let i = 0; i < frames.length; i++) {
      const fr = frames[i];
      if (!fr.isCryFrame) continue;

      const mfcc = computeMfcc(fr.powerSpec, melFilters, 13);
      fr.mfcc = mfcc;
      mfccFrames.push(mfcc);

      if (i % 3 === 0) {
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

    const cryFrames = frames.filter(fr => fr.isCryFrame);
    const activeFrames = frames.filter(fr => fr.active);
    const cryPitches = cryFrames.map(fr => fr.pitch);

    // Strict Cry vs. Non-Cry Detection Gate
    const activeTimeSec = activeFrames.length * hopSec;
    const cryVoicedSec = cryFrames.length * hopSec;
    const adultSpeechSuspected = adultSpeechFrames >= 12 && adultSpeechFrames > cryFrames.length * 1.25;
    const tooQuiet = peakRms < 0.008 || snrDb < 4.0;
    const tooShort = totalDurationSec < 1.2;
    const enoughCryEvidence =
      !tooQuiet &&
      !tooShort &&
      !adultSpeechSuspected &&
      bouts.length >= 1 &&
      cryFrames.length >= 16 &&
      cryVoicedSec >= 0.20;

    let noDetectionReason = '';
    if (!enoughCryEvidence) {
      if (tooQuiet) noDetectionReason = 'too_quiet';
      else if (adultSpeechSuspected) noDetectionReason = 'non_cry_speech';
      else if (tooShort) noDetectionReason = 'too_short';
      else noDetectionReason = 'no_cry';
    }

    // Summary Pitch & Perturbation Metrics
    const medianPitch = median(cryPitches);
    const p10Pitch = percentile(cryPitches, 0.10);
    const p90Pitch = percentile(cryPitches, 0.90);
    const pitchSpreadHz = p90Pitch - p10Pitch;
    const pitchStd = stddev(cryPitches);
    const pitchCv = medianPitch > 0 ? pitchStd / medianPitch : 0;
    const hyperphonationRatio = cryPitches.length > 0
      ? cryPitches.filter(p => p > 650).length / cryPitches.length
      : 0;

    const jitterDiffs = [];
    const shimmerDiffs = [];
    for (let i = 1; i < frames.length; i++) {
      const prev = frames[i - 1], curr = frames[i];
      if (prev.isCryFrame && curr.isCryFrame && prev.pitch > 0 && curr.pitch > 0) {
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
    const onsetSlopes = [];
    const archScores = [];
    const fallSlopes = [];

    for (let b = 0; b < bouts.length; b++) {
      const { startIdx, endIdx } = bouts[b];
      const dur = (endIdx - startIdx + 1) * hopSec;
      boutDurations.push(dur);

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
        onsetSlopes.push(Math.min(1, ((bPeak - startRms) / bPeak) / (timeToPeak / 0.12)));
      }

      const bPitches = [];
      for (let k = startIdx; k <= endIdx; k++) {
        if (frames[k].isCryFrame) bPitches.push({ t: frames[k].t, p: frames[k].pitch });
      }
      if (bPitches.length >= 6) {
        const third = Math.floor(bPitches.length / 3);
        const early = mean(bPitches.slice(0, third).map(x => x.p));
        const mid = mean(bPitches.slice(third, 2 * third).map(x => x.p));
        const late = mean(bPitches.slice(2 * third).map(x => x.p));

        if (mid > 0) {
          const rise = (mid - early) / mid;
          const fall = (mid - late) / mid;
          const arch = rise > 0 && fall > 0 ? Math.min(rise, fall) * 2 : 0;
          archScores.push(arch);
        }

        const dt = Math.max(0.1, bPitches[bPitches.length - 1].t - bPitches[0].t);
        fallSlopes.push((late - early) / dt);
      }
    }

    const dutyCycle = totalDurationSec > 0 ? activeTimeSec / totalDurationSec : 0;
    const boutRatePerSec = totalDurationSec > 0 ? bouts.length / totalDurationSec : 0;
    const meanBoutDurSec = mean(boutDurations);
    const maxBoutDurSec = boutDurations.length ? Math.max.apply(null, boutDurations) : 0;
    const meanOnsetSharpness = mean(onsetSlopes);
    const meanArchScore = mean(archScores);
    const meanPitchSlopeHzPerSec = mean(fallSlopes);

    // Spectral averages computed STRICTLY on cryFrames (noise-subtracted, cry-band-filtered)
    const specSource = cryFrames.length > 0 ? cryFrames : activeFrames;
    const meanHnrDb = mean(cryFrames.map(fr => fr.hnrDb));
    const meanCentroid = mean(specSource.map(fr => fr.centroid));
    const meanRolloff = mean(specSource.map(fr => fr.rolloff));
    const meanZcr = mean(specSource.map(fr => fr.zcr));
    const meanFlatness = mean(specSource.map(fr => fr.flatness));
    const meanTiltDb = mean(specSource.map(fr => fr.spectralTiltDb));
    const meanStrainRatio = mean(specSource.map(fr => fr.strainRatio));
    const meanActiveRms = mean(specSource.map(fr => fr.rms));

    const f1s = formantsList.map(x => x.f1).filter(v => v > 0);
    const f2s = formantsList.map(x => x.f2).filter(v => v > 0);
    const medianF1 = median(f1s);
    const medianF2 = median(f2s);
    const formantSpread = medianF1 > 0 && medianF2 > 0 ? medianF2 - medianF1 : 0;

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

    // Synthesize cry-emphasized noise-gated playback audio (crySignal attenuated in non-cry gaps)
    const filteredSamples = new Float32Array(crySignal.length);
    if (enoughCryEvidence) {
      // Smooth per-sample envelope gate from frame isCryFrame / active
      const frameGate = new Float32Array(frames.length);
      for (let i = 0; i < frames.length; i++) {
        frameGate[i] = frames[i].isCryFrame ? 1.0 : (frames[i].active ? 0.55 : 0.12);
      }
      for (let i = 0; i < crySignal.length; i++) {
        const fIdx = Math.min(frames.length - 1, Math.floor(i / hopSize));
        filteredSamples[i] = Math.max(-1, Math.min(1, crySignal[i] * frameGate[fIdx]));
      }
    }

    let quality = 'good';
    if (!enoughCryEvidence) quality = noDetectionReason;
    else if (snrDb < 9) quality = 'noisy';
    else if (totalDurationSec < 3.5 || cryVoicedSec < 0.8) quality = 'short';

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
        if (frames[k].isCryFrame) ps.push(frames[k].pitch);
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
      ok: enoughCryEvidence,
      cryDetected: enoughCryEvidence,
      noDetectionReason,
      quality,
      adultSpeechSuspected,
      durationSec: totalDurationSec,
      activeTimeSec,
      cryVoicedSec,
      sampleRate,
      snrDb,
      noiseReducedDb,
      noiseFloorRms,
      peakRms,
      meanActiveRms,
      voicedCount: cryFrames.length,
      filteredSamples,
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
        voicedRatio: activeFrames.length > 0 ? cryFrames.length / activeFrames.length : 0,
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
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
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
  function synthesizeCryDemo(type, sampleRate) {
    const sr = sampleRate || 44100;
    const duration = 8.5;
    const n = Math.floor(sr * duration);
    const out = new Float32Array(n);

    let seed = 1234567;
    function rand() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 0xFFFFFFFF) * 2 - 1;
    }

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
        bouts: [[0.35, 3.1], [4.5, 7.3]],
        baseF0: 645,
        f0Arch: 55,
        f0Slope: -12,
        jitter: 0.036,
        noiseMix: 0.28,
        attackSec: 0.022,
        f1: 880, f2: 1920
      },
      tired: {
        bouts: [[0.5, 2.7], [3.4, 5.6], [6.2, 8.1]],
        baseF0: 350,
        f0Arch: 10,
        f0Slope: -75,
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
        noiseMix: 0.36,
        attackSec: 0.035,
        f1: 680, f2: 1620
      }
    };

    const cfg = profiles[type] || profiles.hunger;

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

        let glottal = 0;
        for (let h = 1; h <= 7; h++) {
          glottal += (Math.sin(2 * Math.PI * h * phase) / Math.pow(h, 1.15));
        }
        const excitation = (1 - cfg.noiseMix) * glottal + cfg.noiseMix * rand() * 1.8;

        const s1 = stepRes(r1, excitation) * 0.45;
        const s2 = stepRes(r2, excitation) * 0.30;
        const s3 = stepRes(r3, excitation) * 0.15;
        out[i] = Math.tanh((s1 + s2 + s3) * 0.14) * env * 0.72;
      } else {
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
