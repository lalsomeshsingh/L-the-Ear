/**
 * Little Ear — App Controller & Visualizations (app.js)
 * Handles live PCM mic capture, file upload/drop, synthetic cry demos,
 * bilingual UI (English & Odia), voice readout, timeline canvas, and local log.
 */
(() => {
  'use strict';

  const DSP = window.LittleEarDSP;
  const Classifier = window.LittleEarClassifier;
  const I18n = window.LittleEarI18n;
  const STORAGE_KEY = 'littleEarHistory_v2';
  const THEME_KEY = 'littleEarTheme_v2';
  const LANG_KEY = 'littleEarLang_v2';

  // DOM References
  const langEnBtn = document.getElementById('langEnBtn');
  const langOrBtn = document.getElementById('langOrBtn');
  const tabAnalyze = document.getElementById('tabAnalyze');
  const tabHistory = document.getElementById('tabHistory');
  const panelAnalyze = document.getElementById('panelAnalyze');
  const panelHistory = document.getElementById('panelHistory');
  const historyCount = document.getElementById('historyCount');
  const themeToggle = document.getElementById('themeToggle');
  const themeIcon = document.getElementById('themeIcon');

  const ageGroupRow = document.getElementById('ageGroupRow');
  const contextRow = document.getElementById('contextRow');
  const dropZone = document.getElementById('dropZone');
  const autoStopCheck = document.getElementById('autoStopCheck');
  const micRing = document.getElementById('micRing');
  const micBtn = document.getElementById('micBtn');
  const micIcon = document.getElementById('micIcon');
  const stopIcon = document.getElementById('stopIcon');
  const statusText = document.getElementById('statusText');
  const timerPill = document.getElementById('timerPill');
  const livePitchPill = document.getElementById('livePitchPill');
  const signalPill = document.getElementById('signalPill');
  const liveWaveCanvas = document.getElementById('liveWave');
  const liveWaveCtx = liveWaveCanvas.getContext('2d');
  const fileInput = document.getElementById('fileInput');
  const errorBox = document.getElementById('errorBox');

  const resultsSection = document.getElementById('resultsSection');
  const noDetectCard = document.getElementById('noDetectCard');
  const noDetectTitle = document.getElementById('noDetectTitle');
  const noDetectDesc = document.getElementById('noDetectDesc');
  const noDetectRetryBtn = document.getElementById('noDetectRetryBtn');
  const detectedWrap = document.getElementById('detectedWrap');
  const confidenceBadge = document.getElementById('confidenceBadge');
  const qualityBadge = document.getElementById('qualityBadge');
  const noiseFilterBadge = document.getElementById('noiseFilterBadge');
  const speakBtn = document.getElementById('speakBtn');
  const speakChecklistBtn = document.getElementById('speakChecklistBtn');
  const playFilteredBtn = document.getElementById('playFilteredBtn');
  const playRawBtn = document.getElementById('playRawBtn');
  const ttsNotice = document.getElementById('ttsNotice');
  const downloadWavBtn = document.getElementById('downloadWavBtn');
  const newRecordingBtn = document.getElementById('newRecordingBtn');
  const resultHeadline = document.getElementById('resultHeadline');
  const evidenceChips = document.getElementById('evidenceChips');
  const barsList = document.getElementById('barsList');
  const contextDiffBox = document.getElementById('contextDiffBox');
  const feedbackBtns = document.getElementById('feedbackBtns');

  const timelineCanvas = document.getElementById('timelineCanvas');
  const timelineCtx = timelineCanvas.getContext('2d');
  const playbackEl = document.getElementById('playbackEl');
  const timelineCaption = document.getElementById('timelineCaption');
  const checklistTitle = document.getElementById('checklistTitle');
  const sootheList = document.getElementById('sootheList');

  const telemetryToggle = document.getElementById('telemetryToggle');
  const telemetryBody = document.getElementById('telemetryBody');
  const telemetryGrid = document.getElementById('telemetryGrid');

  const calibrationStatus = document.getElementById('calibrationStatus');
  const historyList = document.getElementById('historyList');
  const clearHistoryBtn = document.getElementById('clearHistoryBtn');

  // App State
  let currentLang = 'en';
  let selectedAge = '1_3m';
  const activeContext = new Set();
  let recording = false;
  let audioCtx = null;
  let mediaStream = null;
  let sourceNode = null;
  let analyserNode = null;
  let captureNode = null;
  let muteGain = null;
  let pcmChunks = [];
  let captureSampleRate = 44100;
  let rafId = null;
  let recStartMs = 0;
  let timerInterval = null;
  let lastLivePitchCheck = 0;

  let currentSamples = null;
  let currentSampleRate = 44100;
  let currentAnalysis = null;
  let currentClassification = null;
  let currentWavUrl = null;
  let currentFilteredWavUrl = null;
  let playbackMode = 'filtered';
  let currentLogId = null;
  let isSpeaking = false;

  function L() {
    return I18n.getLangPack(currentLang);
  }

  // ---------------- Localization ----------------
  function applyLanguage(lang) {
    currentLang = lang === 'or' ? 'or' : 'en';
    document.documentElement.setAttribute('lang', currentLang);
    try { localStorage.setItem(LANG_KEY, currentLang); } catch (_) {}

    langEnBtn.classList.toggle('active', currentLang === 'en');
    langOrBtn.classList.toggle('active', currentLang === 'or');
    langEnBtn.setAttribute('aria-pressed', String(currentLang === 'en'));
    langOrBtn.setAttribute('aria-pressed', String(currentLang === 'or'));

    I18n.stopSpeaking();
    isSpeaking = false;
    ttsNotice.classList.add('hidden');

    const t = L();
    document.getElementById('brandTitleText').textContent = t.brandTitle;
    document.getElementById('brandSubText').textContent = t.brandSub;
    document.getElementById('tabAnalyzeText').textContent = t.tabAnalyze;
    document.getElementById('tabHistoryText').textContent = t.tabHistory;
    document.getElementById('ageLabelText').textContent = t.ageLabel;
    document.getElementById('contextLabelText').textContent = t.contextLabel;
    document.getElementById('contextHintText').textContent = t.contextHint;
    document.getElementById('listenHeadingText').textContent = t.listenHeading;
    document.getElementById('listenSubText').textContent = t.listenSub;
    document.getElementById('autoStopText').textContent = t.autoStop;
    document.getElementById('uploadBtnText').textContent = t.uploadBtn;
    document.getElementById('demoLabelText').textContent = t.demoLabel;
    micBtn.setAttribute('aria-label', recording ? t.ariaStopRec : t.ariaStartRec);
    downloadWavBtn.textContent = t.btnSaveWav;
    newRecordingBtn.textContent = t.btnNewRec;
    speakBtn.textContent = t.btnSpeak;
    speakBtn.classList.remove('speaking');
    speakChecklistBtn.textContent = t.btnSpeak;
    speakChecklistBtn.classList.remove('speaking');
    playFilteredBtn.textContent = t.playFiltered;
    playRawBtn.textContent = t.playRaw;
    noDetectTitle.textContent = t.noDetectTitle;
    noDetectRetryBtn.textContent = t.noDetectRetry;
    document.getElementById('feedbackPromptText').textContent = t.feedbackPrompt;
    document.getElementById('timelineTitleText').textContent = t.timelineTitle;
    document.getElementById('legendBoutText').textContent = t.legendBout;
    document.getElementById('legendPitchText').textContent = t.legendPitch;
    timelineCaption.textContent = t.timelineCaption;
    document.getElementById('redFlagsStrong').textContent = t.redFlagsStrong;
    document.getElementById('redFlagsBody').textContent = t.redFlagsBody;
    document.getElementById('telemetryToggleText').textContent = t.telemetryToggle;
    document.getElementById('telemetryFootnoteText').textContent = t.telemetryFootnote;
    document.getElementById('historyHeadingText').textContent = t.historyHeading;
    clearHistoryBtn.textContent = t.clearLogBtn;
    document.getElementById('footerStrong').textContent = t.footerStrong;
    document.getElementById('footerBody').textContent = t.footerBody;

    ageGroupRow.querySelectorAll('.chip').forEach(btn => {
      const k = btn.dataset.age;
      if (t.ageOptions[k]) btn.textContent = t.ageOptions[k];
    });
    contextRow.querySelectorAll('.chip').forEach(btn => {
      const k = btn.dataset.ctx;
      if (t.contextOptions[k]) btn.textContent = t.contextOptions[k];
    });
    document.querySelectorAll('.demo-btn').forEach(btn => {
      const k = btn.dataset.demo;
      if (t.demoNames[k]) btn.textContent = t.demoNames[k];
    });
    feedbackBtns.querySelectorAll('.fb-btn').forEach(btn => {
      const k = btn.dataset.cause;
      if (t.fbLabels[k]) btn.textContent = t.fbLabels[k];
    });

    if (!recording && !currentAnalysis) {
      statusText.textContent = t.statusTap;
      livePitchPill.textContent = `${t.pitchPrefix} —`;
      signalPill.textContent = t.pillReady;
    } else if (currentAnalysis && !currentAnalysis.cryDetected) {
      showNoDetection(currentAnalysis);
    } else if (currentAnalysis && currentAnalysis.ok) {
      statusText.textContent = t.statusAnalyzed(currentAnalysis.durationSec, currentAnalysis.bouts.length);
      livePitchPill.textContent = currentAnalysis.features.medianPitch
        ? `${t.medianF0Prefix} ${Math.round(currentAnalysis.features.medianPitch)} Hz`
        : `${t.pitchPrefix} —`;
      signalPill.textContent = currentAnalysis.quality === 'good' ? t.pillClearSignal : currentAnalysis.quality.replace('_', ' ');
      renderClassification(currentAnalysis, false);
    }

    renderHistory();
  }

  langEnBtn.addEventListener('click', () => applyLanguage('en'));
  langOrBtn.addEventListener('click', () => applyLanguage('or'));

  // ---------------- Theme Management ----------------
  function applyTheme(mode) {
    document.documentElement.setAttribute('data-theme', mode);
    try { localStorage.setItem(THEME_KEY, mode); } catch (_) {}
    if (mode === 'dark') themeIcon.textContent = '☀️';
    else if (mode === 'light') themeIcon.textContent = '🌙';
    else {
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      themeIcon.textContent = prefersDark ? '☀️' : '🌙';
    }
    if (currentAnalysis) drawTimeline(currentAnalysis);
    else drawIdleWave();
  }

  (function initTheme() {
    let saved = 'auto';
    try { saved = localStorage.getItem(THEME_KEY) || 'auto'; } catch (_) {}
    applyTheme(saved);
  })();

  themeToggle.addEventListener('click', () => {
    const curr = document.documentElement.getAttribute('data-theme') || 'auto';
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isCurrentlyDark = curr === 'dark' || (curr === 'auto' && prefersDark);
    applyTheme(isCurrentlyDark ? 'light' : 'dark');
  });

  // ---------------- Voice Readout (TTS) ----------------
  function buildSpeakText(checklistOnly) {
    if (!currentClassification) return '';
    const t = L();
    const res = currentClassification;
    const topCat = t.categories[res.top];
    const secCat = t.categories[res.second];

    let headlineText = '';
    if (res.headlineMode === 'speech') headlineText = t.headlines.speech(topCat.phrase);
    else if (res.headlineMode === 'high') headlineText = t.headlines.high(topCat.phrase);
    else if (res.headlineMode === 'mixed') headlineText = t.headlines.mixed(topCat.phrase, secCat.phrase);
    else headlineText = t.headlines.mod(topCat.phrase);

    const tips = topCat.checklist.join(' ');
    if (checklistOnly) {
      return `${t.checklistTitle(topCat.short)}. ${tips}`;
    }
    return `${headlineText} ${t.checklistTitle(topCat.short)}. ${tips}`;
  }

  function handleSpeak(checklistOnly) {
    const t = L();
    ttsNotice.classList.add('hidden');
    if (isSpeaking) {
      I18n.stopSpeaking();
      isSpeaking = false;
      speakBtn.textContent = t.btnSpeak;
      speakBtn.classList.remove('speaking');
      speakChecklistBtn.textContent = t.btnSpeak;
      speakChecklistBtn.classList.remove('speaking');
      return;
    }

    const text = buildSpeakText(checklistOnly);
    if (!text) return;

    const started = I18n.speakText(
      text,
      currentLang,
      () => {
        isSpeaking = false;
        speakBtn.textContent = L().btnSpeak;
        speakBtn.classList.remove('speaking');
        speakChecklistBtn.textContent = L().btnSpeak;
        speakChecklistBtn.classList.remove('speaking');
      },
      () => {
        isSpeaking = false;
        speakBtn.textContent = L().btnSpeak;
        speakBtn.classList.remove('speaking');
        speakChecklistBtn.textContent = L().btnSpeak;
        speakChecklistBtn.classList.remove('speaking');
        ttsNotice.textContent = L().ttsNoVoice;
        ttsNotice.classList.remove('hidden');
      }
    );

    if (started) {
      isSpeaking = true;
      speakBtn.textContent = t.btnStopSpeak;
      speakBtn.classList.add('speaking');
      speakChecklistBtn.textContent = t.btnStopSpeak;
      speakChecklistBtn.classList.add('speaking');
    }
  }

  speakBtn.addEventListener('click', () => handleSpeak(false));
  speakChecklistBtn.addEventListener('click', () => handleSpeak(true));

  // ---------------- History Storage ----------------
  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveHistory(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 60)));
    } catch (_) {}
    renderHistory();
  }

  function localizeSourceLabel(rawLabel) {
    const t = L();
    if (!rawLabel) return '';
    if (rawLabel === 'Mic') return t.sourceLabels.mic;
    const m = /^Demo \((.+)\)$/.exec(rawLabel);
    if (m) {
      const cat = t.categories[m[1]];
      return `${t.sourceLabels.demoPrefix} (${cat ? cat.short : m[1]})`;
    }
    return rawLabel;
  }

  function renderHistory() {
    const t = L();
    const list = loadHistory();
    historyCount.textContent = String(list.length);

    const cal = Classifier.computeCalibration(list);
    if (cal.sampleCount >= 3) {
      const shiftStr = cal.f0Offset >= 0 ? `+${Math.round(cal.f0Offset)} Hz` : `${Math.round(cal.f0Offset)} Hz`;
      calibrationStatus.textContent = t.calActive(cal.sampleCount, shiftStr);
    } else {
      calibrationStatus.textContent = t.calPending(cal.sampleCount);
    }

    historyList.textContent = '';
    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'history-empty';
      empty.textContent = t.historyEmpty;
      historyList.appendChild(empty);
      return;
    }

    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const meta = Classifier.META[item.top] || Classifier.META.attention;
      const catT = t.categories[item.top] || t.categories.attention;
      const row = document.createElement('div');
      row.className = 'history-item';

      const main = document.createElement('div');
      main.className = 'history-main';

      const title = document.createElement('div');
      title.className = 'history-title';
      title.textContent = `${meta.icon} ${catT.label} (${item.topPct}%)`;
      const srcStr = localizeSourceLabel(item.sourceLabel);
      if (srcStr) title.textContent += ` · ${srcStr}`;

      const sub = document.createElement('div');
      sub.className = 'history-meta';
      const dateStr = new Date(item.ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      sub.textContent = `${dateStr} · ${item.durationSec.toFixed(1)}s · F0 ${item.medianPitch ? Math.round(item.medianPitch) + ' Hz' : '—'} · ${item.bouts}`;

      main.appendChild(title);
      main.appendChild(sub);

      const right = document.createElement('div');
      right.className = 'history-meta';
      if (item.confirmedCause && t.categories[item.confirmedCause]) {
        const cm = Classifier.META[item.confirmedCause];
        const ct = t.categories[item.confirmedCause];
        right.textContent = `${t.confirmedPrefix} ${cm.icon} ${ct.short}`;
      } else {
        right.textContent = t.unconfirmed;
      }

      row.appendChild(main);
      row.appendChild(right);
      historyList.appendChild(row);
    }
  }

  clearHistoryBtn.addEventListener('click', () => {
    saveHistory([]);
  });

  // ---------------- Tabs ----------------
  function switchTab(tab) {
    const isAnalyze = tab === 'analyze';
    tabAnalyze.classList.toggle('active', isAnalyze);
    tabHistory.classList.toggle('active', !isAnalyze);
    tabAnalyze.setAttribute('aria-selected', String(isAnalyze));
    tabHistory.setAttribute('aria-selected', String(!isAnalyze));
    panelAnalyze.classList.toggle('hidden', !isAnalyze);
    panelHistory.classList.toggle('hidden', isAnalyze);
    if (!isAnalyze) renderHistory();
  }

  tabAnalyze.addEventListener('click', () => switchTab('analyze'));
  tabHistory.addEventListener('click', () => switchTab('history'));

  // ---------------- Age & Context Chips ----------------
  ageGroupRow.addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    selectedAge = btn.dataset.age;
    ageGroupRow.querySelectorAll('.chip').forEach(c => {
      const on = c === btn;
      c.classList.toggle('active', on);
      c.setAttribute('aria-pressed', String(on));
    });
    if (currentAnalysis && currentAnalysis.ok) {
      renderClassification(currentAnalysis, false);
    }
  });

  contextRow.addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    const key = btn.dataset.ctx;
    if (activeContext.has(key)) {
      activeContext.delete(key);
      btn.classList.remove('active');
      btn.setAttribute('aria-pressed', 'false');
    } else {
      activeContext.add(key);
      btn.classList.add('active');
      btn.setAttribute('aria-pressed', 'true');
    }
    if (currentAnalysis && currentAnalysis.ok) {
      renderClassification(currentAnalysis, false);
    }
  });

  // ---------------- Canvas Sizing & Drawing Helpers ----------------
  function syncCanvasSize(canvas) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function drawIdleWave() {
    syncCanvasSize(liveWaveCanvas);
    const w = liveWaveCanvas.width;
    const h = liveWaveCanvas.height;
    liveWaveCtx.clearRect(0, 0, w, h);
    liveWaveCtx.beginPath();
    liveWaveCtx.moveTo(0, h / 2);
    liveWaveCtx.lineTo(w, h / 2);
    liveWaveCtx.strokeStyle = cssVar('--line') || '#DCE0F0';
    liveWaveCtx.lineWidth = 2 * (window.devicePixelRatio || 1);
    liveWaveCtx.stroke();
  }

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.classList.remove('hidden');
  }
  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  // ---------------- Live Microphone Recording (Lossless PCM) ----------------
  async function startRecording() {
    if (recording) return;
    const t = L();
    clearError();
    I18n.stopSpeaking();
    isSpeaking = false;
    resultsSection.classList.add('hidden');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showError(t.errMicUnavailable);
      return;
    }

    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        }
      });
    } catch (_) {
      try {
        mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        showError(t.errMicDenied);
        return;
      }
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') await audioCtx.resume();
    captureSampleRate = audioCtx.sampleRate;

    sourceNode = audioCtx.createMediaStreamSource(mediaStream);
    analyserNode = audioCtx.createAnalyser();
    analyserNode.fftSize = 2048;
    sourceNode.connect(analyserNode);

    pcmChunks = [];

    let workletReady = false;
    if (audioCtx.audioWorklet && window.Blob && window.URL) {
      try {
        const procCode = `
          class PcmRecorderProcessor extends AudioWorkletProcessor {
            process(inputs) {
              const input = inputs[0];
              if (input && input[0] && input[0].length > 0) {
                this.port.postMessage(new Float32Array(input[0]));
              }
              return true;
            }
          }
          registerProcessor('pcm-recorder', PcmRecorderProcessor);
        `;
        const blobUrl = URL.createObjectURL(new Blob([procCode], { type: 'application/javascript' }));
        await audioCtx.audioWorklet.addModule(blobUrl);
        URL.revokeObjectURL(blobUrl);
        captureNode = new AudioWorkletNode(audioCtx, 'pcm-recorder');
        captureNode.port.onmessage = (ev) => {
          if (recording && ev.data) pcmChunks.push(ev.data);
        };
        sourceNode.connect(captureNode);
        muteGain = audioCtx.createGain();
        muteGain.gain.value = 0;
        captureNode.connect(muteGain);
        muteGain.connect(audioCtx.destination);
        workletReady = true;
      } catch (_) {
        workletReady = false;
      }
    }

    if (!workletReady) {
      const sp = audioCtx.createScriptProcessor(2048, 1, 1);
      sp.onaudioprocess = (ev) => {
        if (!recording) return;
        const ch = ev.inputBuffer.getChannelData(0);
        pcmChunks.push(new Float32Array(ch));
      };
      sourceNode.connect(sp);
      muteGain = audioCtx.createGain();
      muteGain.gain.value = 0;
      sp.connect(muteGain);
      muteGain.connect(audioCtx.destination);
      captureNode = sp;
    }

    recording = true;
    recStartMs = performance.now();
    micRing.classList.add('recording');
    micIcon.classList.add('hidden');
    stopIcon.classList.remove('hidden');
    micBtn.setAttribute('aria-label', t.ariaStopRec);
    statusText.textContent = t.statusListening;
    statusText.classList.add('active');
    signalPill.className = 'live-pill';
    signalPill.textContent = t.pillDetecting;
    livePitchPill.textContent = `${t.pitchPrefix} —`;

    timerInterval = setInterval(() => {
      const elapsed = (performance.now() - recStartMs) / 1000;
      timerPill.textContent = elapsed.toFixed(1) + 's';
      if (autoStopCheck.checked && elapsed >= 12.0) {
        stopRecording();
      }
    }, 100);

    syncCanvasSize(liveWaveCanvas);
    liveDrawLoop();
  }

  function liveDrawLoop() {
    if (!recording || !analyserNode) return;
    const t = L();
    const buf = new Float32Array(analyserNode.fftSize);
    analyserNode.getFloatTimeDomainData(buf);

    syncCanvasSize(liveWaveCanvas);
    const w = liveWaveCanvas.width;
    const h = liveWaveCanvas.height;
    const dpr = window.devicePixelRatio || 1;

    liveWaveCtx.clearRect(0, 0, w, h);
    liveWaveCtx.beginPath();
    const stepX = w / buf.length;
    let sumSq = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = buf[i];
      sumSq += v * v;
      const y = h / 2 + v * h * 0.44;
      if (i === 0) liveWaveCtx.moveTo(0, y);
      else liveWaveCtx.lineTo(i * stepX, y);
    }
    const grad = liveWaveCtx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, cssVar('--blue') || '#5273FF');
    grad.addColorStop(1, cssVar('--pink') || '#FF639B');
    liveWaveCtx.strokeStyle = grad;
    liveWaveCtx.lineWidth = 2.2 * dpr;
    liveWaveCtx.stroke();

    const rms = Math.sqrt(sumSq / buf.length);
    const now = performance.now();
    if (now - lastLivePitchCheck > 95) {
      lastLivePitchCheck = now;
      if (rms < 0.008) {
        signalPill.className = 'live-pill warn';
        signalPill.textContent = t.pillQuietPause;
        livePitchPill.textContent = `${t.pitchPrefix} —`;
      } else {
        const y = DSP.yinPitch(buf, captureSampleRate, 130, 1150);
        if (y.pitch > 0) {
          livePitchPill.textContent = `${t.pitchPrefix} ${Math.round(y.pitch)} Hz`;
          if (y.pitch >= 240) {
            signalPill.className = 'live-pill good';
            signalPill.textContent = y.pitch > 650 ? t.pillHighPeak : t.pillClearCry;
          } else {
            signalPill.className = 'live-pill warn';
            signalPill.textContent = t.pillLowPitch;
          }
        } else {
          signalPill.className = 'live-pill';
          signalPill.textContent = t.pillUnvoiced;
        }
      }
    }

    rafId = requestAnimationFrame(liveDrawLoop);
  }

  function stopRecording() {
    if (!recording) return;
    const t = L();
    recording = false;
    if (rafId) cancelAnimationFrame(rafId);
    clearInterval(timerInterval);

    micRing.classList.remove('recording');
    micIcon.classList.remove('hidden');
    stopIcon.classList.add('hidden');
    micBtn.setAttribute('aria-label', t.ariaStartRec);
    statusText.classList.remove('active');
    statusText.textContent = t.statusProcessing;

    try { if (captureNode) captureNode.disconnect(); } catch (_) {}
    try { if (sourceNode) sourceNode.disconnect(); } catch (_) {}
    try { if (muteGain) muteGain.disconnect(); } catch (_) {}
    if (mediaStream) mediaStream.getTracks().forEach(tr => tr.stop());
    if (audioCtx) audioCtx.close().catch(() => {});

    let totalLen = 0;
    for (let i = 0; i < pcmChunks.length; i++) totalLen += pcmChunks[i].length;
    const merged = new Float32Array(totalLen);
    let off = 0;
    for (let i = 0; i < pcmChunks.length; i++) {
      merged.set(pcmChunks[i], off);
      off += pcmChunks[i].length;
    }

    setTimeout(() => {
      processBuffer(merged, captureSampleRate, 'Mic');
    }, 30);
  }

  micBtn.addEventListener('click', () => {
    if (recording) stopRecording();
    else startRecording();
  });

  // ---------------- File Upload & Drag-Drop ----------------
  async function handleFile(file) {
    if (!file) return;
    const t = L();
    clearError();
    I18n.stopSpeaking();
    isSpeaking = false;
    if (recording) stopRecording();

    statusText.textContent = t.statusDecoding(file.name);
    try {
      const arrBuf = await file.arrayBuffer();
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const decCtx = new AudioCtx();
      const audioBuf = await decCtx.decodeAudioData(arrBuf);
      await decCtx.close().catch(() => {});

      const numCh = audioBuf.numberOfChannels;
      const len = audioBuf.length;
      const mono = new Float32Array(len);
      for (let c = 0; c < numCh; c++) {
        const chData = audioBuf.getChannelData(c);
        for (let i = 0; i < len; i++) mono[i] += chData[i] / numCh;
      }

      timerPill.textContent = (len / audioBuf.sampleRate).toFixed(1) + 's';
      processBuffer(mono, audioBuf.sampleRate, file.name.slice(0, 22));
    } catch (err) {
      statusText.textContent = L().statusTap;
      showError(L().errDecode);
    }
  }

  fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) {
      handleFile(e.target.files[0]);
      fileInput.value = '';
    }
  });

  ['dragenter', 'dragover'].forEach(evt => {
    dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropZone.classList.add('drag-over');
    });
  });
  ['dragleave', 'drop'].forEach(evt => {
    dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropZone.classList.remove('drag-over');
    });
  });
  dropZone.addEventListener('drop', (e) => {
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleFile(file);
  });

  // ---------------- Synthetic Cry Demo Trigger ----------------
  document.querySelectorAll('.demo-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (recording) stopRecording();
      clearError();
      I18n.stopSpeaking();
      isSpeaking = false;
      const kind = btn.dataset.demo;
      const synth = DSP.synthesizeCryDemo(kind, 44100);
      timerPill.textContent = (synth.samples.length / synth.sampleRate).toFixed(1) + 's';
      processBuffer(synth.samples, synth.sampleRate, `Demo (${kind})`);
    });
  });

  // ---------------- Analysis & Rendering ----------------
  function setPlaybackMode(mode) {
    playbackMode = mode === 'raw' ? 'raw' : 'filtered';
    const useFiltered = playbackMode === 'filtered' && currentFilteredWavUrl;
    playFilteredBtn.classList.toggle('active', useFiltered);
    playRawBtn.classList.toggle('active', !useFiltered);
    playFilteredBtn.setAttribute('aria-pressed', String(useFiltered));
    playRawBtn.setAttribute('aria-pressed', String(!useFiltered));
    playbackEl.src = useFiltered ? currentFilteredWavUrl : (currentWavUrl || '');
  }

  playFilteredBtn.addEventListener('click', () => setPlaybackMode('filtered'));
  playRawBtn.addEventListener('click', () => setPlaybackMode('raw'));

  function showNoDetection(analysis) {
    const t = L();
    const reason = analysis.noDetectionReason || 'no_cry';
    statusText.textContent = t.noDetectTitle;
    signalPill.className = 'live-pill warn';
    signalPill.textContent = t.noDetectTitle;
    livePitchPill.textContent = `${t.pitchPrefix} —`;

    resultsSection.classList.remove('hidden');
    noDetectCard.classList.remove('hidden');
    detectedWrap.classList.add('hidden');
    noDetectTitle.textContent = t.noDetectTitle;
    noDetectDesc.textContent = t.noDetectReasons[reason] || t.noDetectReasons.no_cry;
    noDetectRetryBtn.textContent = t.noDetectRetry;
    renderStaticWaveform(currentSamples || new Float32Array(128));
  }

  function processBuffer(samples, sampleRate, sourceLabel) {
    const t = L();
    currentSamples = samples;
    currentSampleRate = sampleRate;

    if (currentWavUrl) {
      URL.revokeObjectURL(currentWavUrl);
      currentWavUrl = null;
    }
    if (currentFilteredWavUrl) {
      URL.revokeObjectURL(currentFilteredWavUrl);
      currentFilteredWavUrl = null;
    }
    const wavBlob = DSP.encodeWavBlob(samples, sampleRate);
    currentWavUrl = URL.createObjectURL(wavBlob);

    const analysis = DSP.analyzeAudio(samples, sampleRate);
    currentAnalysis = analysis;

    if (!analysis.ok || !analysis.cryDetected) {
      currentClassification = null;
      showNoDetection(analysis);
      return;
    }

    if (analysis.filteredSamples && analysis.filteredSamples.length > 0) {
      const fBlob = DSP.encodeWavBlob(analysis.filteredSamples, sampleRate);
      currentFilteredWavUrl = URL.createObjectURL(fBlob);
    }
    setPlaybackMode(currentFilteredWavUrl ? 'filtered' : 'raw');

    noDetectCard.classList.add('hidden');
    detectedWrap.classList.remove('hidden');
    statusText.textContent = t.statusAnalyzed(analysis.durationSec, analysis.bouts.length);
    signalPill.className = analysis.quality === 'good' ? 'live-pill good' : 'live-pill warn';
    signalPill.textContent = analysis.quality === 'good' ? t.pillClearSignal : analysis.quality.replace('_', ' ');
    livePitchPill.textContent = analysis.features.medianPitch
      ? `${t.medianF0Prefix} ${Math.round(analysis.features.medianPitch)} Hz`
      : `${t.pitchPrefix} —`;

    renderStaticWaveform(samples);
    renderClassification(analysis, true, sourceLabel);
  }

  function renderStaticWaveform(samples) {
    syncCanvasSize(liveWaveCanvas);
    const w = liveWaveCanvas.width;
    const h = liveWaveCanvas.height;
    const dpr = window.devicePixelRatio || 1;
    liveWaveCtx.clearRect(0, 0, w, h);

    const bars = 160;
    const step = Math.max(1, Math.floor(samples.length / bars));
    const barW = w / bars;
    const grad = liveWaveCtx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, cssVar('--blue') || '#5273FF');
    grad.addColorStop(1, cssVar('--pink') || '#FF639B');
    liveWaveCtx.fillStyle = grad;

    for (let i = 0; i < bars; i++) {
      let peak = 0;
      const start = i * step;
      const end = Math.min(samples.length, start + step);
      for (let j = start; j < end; j++) {
        const a = Math.abs(samples[j]);
        if (a > peak) peak = a;
      }
      const bh = Math.max(2 * dpr, peak * h * 0.9);
      liveWaveCtx.fillRect(i * barW + 1, (h - bh) / 2, Math.max(1.5, barW - 2), bh);
    }
  }

  function renderClassification(analysis, saveNewLog, sourceLabel) {
    const t = L();
    const history = loadHistory();
    const res = Classifier.classify(analysis, {
      ageGroup: selectedAge,
      contextTags: Array.from(activeContext),
      history
    });

    if (!res.valid) return;
    currentClassification = res;

    resultsSection.classList.remove('hidden');
    noDetectCard.classList.add('hidden');
    detectedWrap.classList.remove('hidden');
    ttsNotice.classList.add('hidden');
    speakBtn.textContent = t.btnSpeak;
    speakBtn.classList.remove('speaking');
    speakChecklistBtn.textContent = t.btnSpeak;
    speakChecklistBtn.classList.remove('speaking');

    confidenceBadge.textContent = t.confidence[res.confidenceKey] || res.confidenceLabel;
    confidenceBadge.className = `result-badge ${res.confidenceLevel}`;
    qualityBadge.textContent = t.snrBoutsBadge(Math.round(analysis.snrDb), analysis.bouts.length);
    if (analysis.noiseReducedDb && analysis.noiseReducedDb >= 1.0) {
      noiseFilterBadge.textContent = t.noiseBadge(Math.round(analysis.noiseReducedDb));
      noiseFilterBadge.classList.remove('hidden');
    } else {
      noiseFilterBadge.classList.add('hidden');
    }

    const topMeta = res.meta[res.top];
    const topCatT = t.categories[res.top];
    const secCatT = t.categories[res.second];
    let headlineText;
    if (res.headlineMode === 'speech') headlineText = t.headlines.speech(topCatT.phrase);
    else if (res.headlineMode === 'high') headlineText = t.headlines.high(topCatT.phrase);
    else if (res.headlineMode === 'mixed') headlineText = t.headlines.mixed(topCatT.phrase, secCatT.phrase);
    else headlineText = t.headlines.mod(topCatT.phrase);

    resultHeadline.textContent = `${topMeta.icon} ${headlineText}`;

    evidenceChips.textContent = '';
    res.topEvidenceItems.forEach(item => {
      const span = document.createElement('span');
      span.className = 'ev-chip';
      const fn = t.evidence[item.key];
      span.textContent = fn ? fn.apply(null, item.args || []) : item.fallback;
      evidenceChips.appendChild(span);
    });
    if (res.calibrationUsed) {
      const calChip = document.createElement('span');
      calChip.className = 'ev-chip';
      calChip.textContent = t.calChip;
      evidenceChips.appendChild(calChip);
    }

    barsList.textContent = '';
    res.sorted.forEach(key => {
      const m = res.meta[key];
      const ct = t.categories[key];
      const val = res.pct[key];
      const row = document.createElement('div');
      row.className = 'bar-row';

      const label = document.createElement('div');
      label.className = 'bar-label';
      label.textContent = `${m.icon} ${ct.label}`;

      const track = document.createElement('div');
      track.className = 'bar-track';
      const fill = document.createElement('div');
      fill.className = 'bar-fill';
      fill.style.width = `${val}%`;
      fill.style.background = m.color;
      track.appendChild(fill);

      const pct = document.createElement('div');
      pct.className = 'bar-pct';
      pct.textContent = `${val}%`;

      row.appendChild(label);
      row.appendChild(track);
      row.appendChild(pct);
      barsList.appendChild(row);
    });

    if (res.contextTagsApplied && res.contextTagsApplied.length > 0) {
      const topAudioKey = Object.keys(res.audioPct).sort((a, b) => res.audioPct[b] - res.audioPct[a])[0];
      const audioMeta = res.meta[topAudioKey];
      const audioCatT = t.categories[topAudioKey];
      const boostLabels = res.contextTagsApplied.map(k => t.contextBoostNames[k] || k).join('; ');
      contextDiffBox.textContent = t.audioOnlyBanner(audioMeta.icon, audioCatT.label, res.audioPct[topAudioKey], boostLabels);
      contextDiffBox.classList.remove('hidden');
    } else {
      contextDiffBox.classList.add('hidden');
    }

    checklistTitle.textContent = `${topMeta.icon} ${t.checklistTitle(topCatT.short)}`;
    sootheList.textContent = '';
    topCatT.checklist.forEach(tip => {
      const li = document.createElement('li');
      li.textContent = tip;
      sootheList.appendChild(li);
    });

    const f = analysis.features;
    const tl = t.telemetryLabels;
    const telemetryItems = [
      [tl[0], f.medianPitch ? `${Math.round(f.medianPitch)} Hz` : '—'],
      [tl[1], f.p10Pitch ? `${Math.round(f.p10Pitch)}–${Math.round(f.p90Pitch)} Hz` : '—'],
      [tl[2], `${Math.round(f.hyperphonationRatio * 100)}%`],
      [tl[3], `${f.meanArchScore.toFixed(2)} arch · ${Math.round(f.meanPitchSlopeHzPerSec)} Hz/s`],
      [tl[4], `${f.boutCount} (${f.boutRatePerSec.toFixed(2)}/s)`],
      [tl[5], f.meanBoutDurSec ? `${f.meanBoutDurSec.toFixed(2)}s` : '—'],
      [tl[6], `${Math.round(f.meanOnsetSharpness * 100)}%`],
      [tl[7], `${Math.round(f.dutyCycle * 100)}%`],
      [tl[8], `${f.meanHnrDb.toFixed(1)} dB`],
      [tl[9], `${f.jitterPct.toFixed(1)}% / ${f.shimmerPct.toFixed(1)}%`],
      [tl[10], f.medianF1 ? `${Math.round(f.medianF1)} / ${Math.round(f.medianF2 || 0)} Hz` : 'n/a'],
      [tl[11], `${Math.round(f.meanCentroid)} Hz`],
      [tl[12], f.meanFlatness.toFixed(3)],
      [tl[13], `${f.mfccRoughness.toFixed(1)} / ${f.mfccDynamics.toFixed(2)}`]
    ];
    telemetryGrid.textContent = '';
    telemetryItems.forEach(([k, v]) => {
      const box = document.createElement('div');
      box.className = 'tele-item';
      const ke = document.createElement('div');
      ke.className = 'tele-k';
      ke.textContent = k;
      const ve = document.createElement('div');
      ve.className = 'tele-v';
      ve.textContent = v;
      box.appendChild(ke);
      box.appendChild(ve);
      telemetryGrid.appendChild(box);
    });

    if (saveNewLog) {
      currentLogId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const entry = {
        id: currentLogId,
        ts: Date.now(),
        sourceLabel: sourceLabel || 'Clip',
        durationSec: analysis.durationSec,
        bouts: f.boutCount,
        medianPitch: f.medianPitch,
        top: res.top,
        topPct: res.pct[res.top],
        confirmedCause: null
      };
      const updated = [entry].concat(history);
      saveHistory(updated);
      feedbackBtns.querySelectorAll('.fb-btn').forEach(b => b.classList.remove('selected'));
    }

    drawTimeline(analysis);
  }

  // ---------------- Interactive Bout & Pitch Contour Timeline ----------------
  function drawTimeline(analysis, playheadSec) {
    syncCanvasSize(timelineCanvas);
    const w = timelineCanvas.width;
    const h = timelineCanvas.height;
    const dpr = window.devicePixelRatio || 1;
    const ctx = timelineCtx;
    ctx.clearRect(0, 0, w, h);

    const dur = Math.max(0.1, analysis.durationSec);
    const padL = 36 * dpr;
    const padR = 10 * dpr;
    const padT = 12 * dpr;
    const padB = 18 * dpr;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const minF0 = 200;
    const maxF0 = 900;
    const yForPitch = (p) => {
      const norm = Math.max(0, Math.min(1, (p - minF0) / (maxF0 - minF0)));
      return padT + (1 - norm) * plotH;
    };

    ctx.fillStyle = 'rgba(82, 115, 255, 0.14)';
    analysis.bouts.forEach(b => {
      const x1 = padL + (b.startSec / dur) * plotW;
      const x2 = padL + (b.endSec / dur) * plotW;
      ctx.fillRect(x1, padT, Math.max(2 * dpr, x2 - x1), plotH);
    });

    ctx.font = `${10 * dpr}px system-ui, sans-serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const refs = [300, 500, 650, 800];
    refs.forEach(hz => {
      const y = yForPitch(hz);
      ctx.beginPath();
      ctx.setLineDash(hz === 650 ? [4 * dpr, 4 * dpr] : [2 * dpr, 4 * dpr]);
      ctx.strokeStyle = hz === 650 ? 'rgba(217, 59, 117, 0.5)' : (cssVar('--line') || '#DDD');
      ctx.lineWidth = 1 * dpr;
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = cssVar('--ink-soft') || '#777';
      ctx.fillText(String(hz), padL - 5 * dpr, y);
    });

    const peakRms = Math.max(0.02, analysis.peakRms);
    ctx.fillStyle = 'rgba(82, 115, 255, 0.35)';
    const tl = analysis.timeline;
    const barW = Math.max(1.5 * dpr, plotW / Math.max(1, tl.length));
    for (let i = 0; i < tl.length; i++) {
      const x = padL + (tl[i].t / dur) * plotW;
      const bh = (tl[i].rms / peakRms) * (plotH * 0.42);
      ctx.fillRect(x, padT + plotH - bh, barW * 0.75, bh);
    }

    ctx.beginPath();
    let penDown = false;
    ctx.strokeStyle = cssVar('--pink') || '#FF639B';
    ctx.lineWidth = 2.4 * dpr;
    ctx.lineJoin = 'round';
    for (let i = 0; i < tl.length; i++) {
      const pt = tl[i];
      if (pt.pitch > 0) {
        const x = padL + (pt.t / dur) * plotW;
        const y = yForPitch(pt.pitch);
        if (!penDown) {
          ctx.moveTo(x, y);
          penDown = true;
        } else {
          ctx.lineTo(x, y);
        }
      } else {
        penDown = false;
      }
    }
    ctx.stroke();

    ctx.fillStyle = cssVar('--ink-soft') || '#777';
    ctx.textAlign = 'left';
    ctx.fillText('0s', padL, h - 7 * dpr);
    ctx.textAlign = 'right';
    ctx.fillText(`${dur.toFixed(1)}s`, w - padR, h - 7 * dpr);

    if (typeof playheadSec === 'number' && playheadSec >= 0 && playheadSec <= dur) {
      const px = padL + (playheadSec / dur) * plotW;
      ctx.beginPath();
      ctx.moveTo(px, padT);
      ctx.lineTo(px, padT + plotH);
      ctx.strokeStyle = cssVar('--ink') || '#1F2235';
      ctx.lineWidth = 1.6 * dpr;
      ctx.stroke();
    }
  }

  timelineCanvas.addEventListener('click', (e) => {
    if (!currentAnalysis || !playbackEl.src) return;
    const rect = timelineCanvas.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    playbackEl.currentTime = frac * currentAnalysis.durationSec;
    drawTimeline(currentAnalysis, playbackEl.currentTime);
  });

  playbackEl.addEventListener('timeupdate', () => {
    if (currentAnalysis) drawTimeline(currentAnalysis, playbackEl.currentTime);
  });
  playbackEl.addEventListener('ended', () => {
    if (currentAnalysis) drawTimeline(currentAnalysis);
  });

  // ---------------- Feedback Calibration & Actions ----------------
  feedbackBtns.addEventListener('click', (e) => {
    const btn = e.target.closest('.fb-btn');
    if (!btn || !currentLogId) return;
    const cause = btn.dataset.cause;
    feedbackBtns.querySelectorAll('.fb-btn').forEach(b => b.classList.toggle('selected', b === btn));

    const list = loadHistory();
    const idx = list.findIndex(x => x.id === currentLogId);
    if (idx !== -1) {
      list[idx].confirmedCause = cause;
      saveHistory(list);
    }
  });

  downloadWavBtn.addEventListener('click', () => {
    const filename = `little-ear-cry-${Date.now()}.wav`;
    if (window.LittleEarAndroid && typeof window.LittleEarAndroid.saveWavBase64 === 'function' && currentSamples) {
      const wavBlob = DSP.encodeWavBlob(currentSamples, currentSampleRate || 44100);
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = String(reader.result || '');
        const b64 = res.includes(',') ? res.split(',')[1] : res;
        if (b64) window.LittleEarAndroid.saveWavBase64(b64, filename);
      };
      reader.readAsDataURL(wavBlob);
      return;
    }
    if (!currentWavUrl) return;
    const a = document.createElement('a');
    a.href = currentWavUrl;
    a.download = filename;
    a.click();
  });

  function resetToRecorder() {
    I18n.stopSpeaking();
    isSpeaking = false;
    resultsSection.classList.add('hidden');
    noDetectCard.classList.add('hidden');
    detectedWrap.classList.remove('hidden');
    currentAnalysis = null;
    currentClassification = null;
    statusText.textContent = L().statusTap;
    timerPill.textContent = '0.0s';
    livePitchPill.textContent = `${L().pitchPrefix} —`;
    signalPill.className = 'live-pill';
    signalPill.textContent = L().pillReady;
    drawIdleWave();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  newRecordingBtn.addEventListener('click', resetToRecorder);
  noDetectRetryBtn.addEventListener('click', resetToRecorder);

  telemetryToggle.addEventListener('click', () => {
    const open = telemetryBody.classList.toggle('hidden') === false;
    telemetryToggle.setAttribute('aria-expanded', String(open));
    telemetryToggle.querySelector('.chev').textContent = open ? '▴' : '▾';
  });

  window.addEventListener('resize', () => {
    if (!recording && !currentAnalysis) drawIdleWave();
    else if (currentAnalysis && !resultsSection.classList.contains('hidden')) {
      renderStaticWaveform(currentSamples);
      drawTimeline(currentAnalysis, playbackEl.paused ? undefined : playbackEl.currentTime);
    }
  });

  let savedLang = 'en';
  try { savedLang = localStorage.getItem(LANG_KEY) || 'en'; } catch (_) {}
  applyLanguage(savedLang);
  drawIdleWave();

  if (
    'serviceWorker' in navigator &&
    window.location &&
    window.location.protocol.startsWith('http') &&
    window.location.hostname !== 'appassets.androidplatform.net'
  ) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
})();
