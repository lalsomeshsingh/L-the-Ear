/**
 * Little Ear — Bilingual Localization & Voice Readout (i18n.js)
 * Supports English ('en') and Odia ('or') with simple, caregiver-friendly wording
 * tailored for rural families and community health workers.
 */
(function (global) {
  'use strict';

  const STRINGS = {
    en: {
      brandTitle: 'Little Ear',
      brandSub: 'Trained on 702 real infant cries + offline YIN/LPC DSP',
      tabAnalyze: 'Analyze',
      tabHistory: 'History',
      ageLabel: 'Baby age',
      ageOptions: { newborn: '0–1 mo', '1_3m': '1–3 mo', '3_6m': '3–6 mo', '6plus': '6+ mo' },
      contextLabel: 'Optional context',
      contextHint: '(refines guess)',
      contextOptions: {
        hungry_window: '🍼 2.5h+ since feed',
        tired_window: '🌙 Past wake window',
        post_feed_gas: '💨 Squirming / post-feed',
        sudden_event: '⚡ Sudden startle'
      },
      listenHeading: 'Listen to a cry',
      listenSub: 'Record 6–15 seconds near your baby, or drop an audio clip. Runs 100% locally in your browser.',
      autoStop: 'Auto-stop 12s',
      ariaStartRec: 'Start recording',
      ariaStopRec: 'Stop recording',
      statusTap: 'Tap mic to start listening',
      statusListening: 'Listening to cry…',
      statusProcessing: 'Processing DSP features…',
      statusTryAgain: 'Tap mic to try again',
      statusAnalyzed: (dur, bouts) => `Analyzed ${dur.toFixed(1)}s (${bouts} cry bouts)`,
      statusDecoding: (name) => `Decoding ${name}…`,
      pillReady: 'Ready',
      pillDetecting: 'Detecting…',
      pillQuietPause: 'Quiet / pause',
      pillHighPeak: 'High-pitch peak',
      pillClearCry: 'Clear cry signal',
      pillLowPitch: 'Low pitch',
      pillUnvoiced: 'Unvoiced / noise',
      pillTooQuietShort: 'Too quiet / short',
      pillClearSignal: 'Clear signal',
      pitchPrefix: 'Pitch:',
      medianF0Prefix: 'Median F0:',
      uploadBtn: 'Upload audio file',
      demoLabel: 'Test DSP demo:',
      demoNames: { hunger: '🍼 Hunger', pain: '🩹 Pain', tired: '🌙 Tired', gas: '💨 Gas' },
      errMicUnavailable: 'Microphone recording is unavailable in this browser context. Try opening via localhost/HTTPS or upload an audio file instead.',
      errMicDenied: 'Microphone permission was denied or no microphone was found. You can still upload an audio file or run a test demo below.',
      errDecode: 'Could not decode that audio file. Please try a WAV, MP3, M4A, OGG, or WebM recording.',
      errLowSignal: 'Not enough voiced cry signal was detected. Try recording closer to your baby for 6–15 seconds, or upload a clearer clip.',
      noDetectTitle: 'No baby cry detected',
      noDetectRetry: '↻ Try again',
      noDetectReasons: {
        too_quiet: 'Only silence or very faint sound was heard. Hold the mic closer to your baby (0.5–1m) and record for 6–15 seconds.',
        non_cry_speech: 'Low-pitched adult speech or talking was heard — no baby cry was detected.',
        too_short: 'The recording was too short. Please record at least 4–12 seconds of crying.',
        no_cry: 'Background noise (fan, traffic, or tapping) was heard, but no baby cry pattern was detected.'
      },
      noiseBadge: (db) => db >= 1 ? `🧹 Noise filtered (-${db} dB)` : '🧹 Noise filtered',
      playFiltered: '🧹 Cry-isolated',
      playRaw: '🎙️ Original',
      btnSaveWav: '⬇ Save WAV',
      btnNewRec: '↻ Record new',
      btnSpeak: '🔊 Read aloud',
      btnStopSpeak: '⏹ Stop audio',
      ttsNoVoice: 'No Odia or speech voice was found on this device. You can read the suggestions below.',
      feedbackPrompt: 'Did something help? Log outcome to calibrate locally:',
      sourceLabels: { mic: 'Mic', demoPrefix: 'Sample' },
      fbLabels: {
        hunger: '🍼 Fed',
        tired: '🌙 Slept',
        gas: '💨 Burped/Gas',
        pain: '🩹 Discomfort',
        attention: '🤲 Comforted'
      },
      timelineTitle: 'Cry bouts & pitch contour',
      legendBout: 'Cry bout',
      legendPitch: 'F0 (Hz)',
      timelineCaption: 'Shaded bands mark VAD-detected cry bouts; curve shows YIN fundamental pitch (dashed line = 650 Hz hyperphonation threshold).',
      checklistTitle: (shortName) => `Suggested checks for ${shortName.toLowerCase()}`,
      redFlagsStrong: 'Red flags:',
      redFlagsBody: 'Seek medical care promptly for fever (≥ 38°C / 100.4°F in newborns), inconsolable high-pitched crying, breathing difficulty, lethargy, or poor feeding.',
      telemetryToggle: 'Inspect acoustic telemetry (14 VAD-gated features)',
      telemetryFootnote: 'Extracted via 210–3400 Hz cry bandpass + adaptive spectral noise subtraction, hysteresis VAD, YIN pitch estimator (220–1150 Hz), 12 kHz downsampled LPC formants, and 26-band MFCCs — scored by a Logistic Regression + Balanced Extra-Trees ensemble trained on 702 Donate-a-Cry recordings combined with bioacoustic priors. Not a medical diagnostic tool.',
      historyHeading: 'Local Cry Log & Calibration',
      clearLogBtn: 'Clear log',
      historyEmpty: 'No recordings logged yet. Analyze a cry or run a test demo to see it here.',
      calActive: (n, shift) => `Personalized from ${n} confirmed cries (baseline F0 offset: ${shift}). Stored locally only.`,
      calPending: (n) => `Stored privately on this device (${n}/3 confirmed outcomes toward personal F0 calibration).`,
      confirmedPrefix: 'Confirmed:',
      unconfirmed: 'Unconfirmed',
      footerStrong: 'Not a medical device.',
      footerBody: 'Acoustic patterns overlap across causes; always rely on caregiver judgment and pediatric advice. Zero data leaves your browser.',
      calChip: 'Personal pitch calibration active',
      audioOnlyBanner: (icon, label, pct, boosts) => `Audio-only top match: ${icon} ${label} (${pct}%). Context applied: ${boosts}.`,
      snrBoutsBadge: (snr, bouts) => `SNR ${snr} dB · ${bouts} bouts`,
      confidence: {
        high: 'Clear acoustic pattern',
        moderate: 'Moderate match',
        blended: 'Blended signals',
        lowSpeech: 'Low pitch — may be speech',
        lowNoisy: 'Noisy recording',
        lowShort: 'Short sample'
      },
      headlines: {
        speech: (p) => `Low-pitched sound detected — if this is an infant cry, it leans ${p}.`,
        high: (p) => `Likely ${p}.`,
        mod: (p) => `Leaning toward ${p}.`,
        mixed: (p1, p2) => `Mixed signals — could be ${p1} or ${p2}.`
      },
      contextBoostNames: {
        hungry_window: '2.5+ hrs since last feed -> Hunger',
        tired_window: 'Past wake window -> Tired',
        post_feed_gas: 'Post-feed squirming -> Gas',
        sudden_event: 'Sudden startle/bump -> Discomfort'
      },
      categories: {
        hunger: {
          label: 'Hungry',
          short: 'Hunger',
          phrase: 'hungry',
          checklist: [
            'Look for rooting, lip-smacking, or sucking on hands/fingers.',
            'Offer breast or bottle; pace feeding if baby gulps quickly.',
            'If fed very recently, consider a growth-spurt cluster feed or burp break.'
          ]
        },
        tired: {
          label: 'Tired / sleepy',
          short: 'Sleepy',
          phrase: 'tired and ready for sleep',
          checklist: [
            'Dim lights, lower noise, and reduce visual stimulation.',
            'Use rhythmic shushing, gentle swaying, or swaddling (if age-appropriate).',
            'Watch for eye-rubbing, yawning, or zoning out.'
          ]
        },
        pain: {
          label: 'Discomfort or pain',
          short: 'Pain / distress',
          phrase: 'in physical pain or acute discomfort',
          checklist: [
            'Check diaper, tight clothing tags, hair tourniquets on fingers/toes, and skin temperature.',
            'Inspect for sudden startle, ear tugging, or fever.',
            'If intense high-pitched crying continues or seems unusual, contact a pediatrician.'
          ]
        },
        gas: {
          label: 'Gas or tummy ache',
          short: 'Gas / colic',
          phrase: 'dealing with gas or tummy discomfort',
          checklist: [
            'Try gentle bicycle legs or clockwise tummy massage.',
            'Hold upright against your shoulder and gently pat/rub the back to burp.',
            'Watch for knee-pulling, back-arching, or clenched fists.'
          ]
        },
        attention: {
          label: 'Needs comfort / fussy',
          short: 'Comfort',
          phrase: 'fussy and wanting to be held or comforted',
          checklist: [
            'Try skin-to-skin holding, slow walking, or calm talking/singing.',
            'Change scenery or check if baby is too warm or too cool.',
            'Notice if crying eases quickly as soon as picked up.'
          ]
        }
      },
      evidence: {
        highPitch: (hz) => `High baseline pitch (${hz} Hz)`,
        hungerPitch: (hz) => `Typical hunger pitch range (${hz} Hz)`,
        tiredPitch: (hz) => `Lower sleepy pitch (${hz} Hz)`,
        modPitch: (hz) => `Moderate fussing pitch (${hz} Hz)`,
        hyper: (pct) => `Hyperphonated peaks (${pct}% > 650 Hz)`,
        arch: () => 'Arched rise-fall pitch melody',
        descSlope: (s) => `Descending wail contour (${s} Hz/s)`,
        tenseFlat: () => 'Sustained tense high pitch',
        sharpOnset: () => 'Sudden sharp cry onset',
        burstOnset: () => 'Abrupt burst onset',
        gradualOnset: () => 'Gradual, drawn-out onset',
        choppyBouts: (bouts, dur) => `Choppy staccato bursts (${bouts} bouts, ${dur}s avg)`,
        rhythmicBouts: (dur) => `Rhythmic cry cycles (${dur}s per bout)`,
        longPain: (max) => `Prolonged intense cry (${max}s max)`,
        longTired: (dur) => `Long drawn-out wails (${dur}s avg)`,
        intermittent: () => 'Intermittent fussing with pauses',
        clearHnr: (hnr) => `Clear harmonic tone (HNR ${hnr} dB)`,
        strainedPain: (hnr) => `Strained/dysphonic voice (HNR ${hnr} dB)`,
        strainedGas: (hnr) => `Strained vocal texture (HNR ${hnr} dB)`,
        jitterPain: (j) => `High pitch instability (jitter ${j}%)`,
        jitterGas: () => 'Irregular strained vocal cycles',
        brightSpec: (hz) => `Bright harsh spectrum (${hz} Hz)`,
        warmSpec: () => 'Softer, warmer spectral tone',
        gruntNoise: () => 'Higher breath/grunt noise texture',
        upperTension: () => 'Strong upper-band vocal tension',
        highF1: (hz) => `Tense raised F1 formant (${hz} Hz)`,
        openSpread: () => 'Open relaxed vocal-tract spacing',
        mfccDyn: () => 'Rapidly shifting cepstral timbre',
        balancedFallback: () => 'Balanced acoustic profile across pitch, tone, and rhythm'
      },
      telemetryLabels: [
        'Median pitch (F0)',
        'Pitch range (10–90%)',
        'Hyperphonation (>650Hz)',
        'Arch / Slope contour',
        'Cry bouts / Rate',
        'Mean bout length',
        'Onset sharpness',
        'Duty cycle (crying %)',
        'Harmonic-to-Noise (HNR)',
        'Jitter / Shimmer',
        'LPC Formants (F1 / F2)',
        'Spectral centroid',
        'Spectral flatness',
        'MFCC roughness / dyn'
      ]
    },

    or: {
      brandTitle: 'ଲିଟିଲ୍ ଇଅର୍',
      brandSub: '୭୦୨ଟି ଅସଲି ଶିଶୁ କାନ୍ଦରୁ ଶିଖିଥିବା ଅଫଲାଇନ୍ ମଡେଲ୍',
      tabAnalyze: 'ଯାଞ୍ଚ କରନ୍ତୁ',
      tabHistory: 'ପୁରୁଣା ତାଲିକା',
      ageLabel: 'ଶିଶୁର ବୟସ',
      ageOptions: { newborn: '୦–୧ ମାସ', '1_3m': '୧–୩ ମାସ', '3_6m': '୩–୬ ମାସ', '6plus': '୬+ ମାସ' },
      contextLabel: 'ଅତିରିକ୍ତ ସୂଚନା',
      contextHint: '(ସଠିକ୍ ଅନୁମାନ ପାଇଁ ବାଛନ୍ତୁ)',
      contextOptions: {
        hungry_window: '🍼 ୨.୫ ଘଣ୍ଟାରୁ ଅଧିକ ହେଲା ଖାଇନାହିଁ',
        tired_window: '🌙 ବହୁତ ସମୟ ହେଲା ଶୋଇନାହିଁ',
        post_feed_gas: '💨 ଖାଇବା ପରେ ପେଟ ମୋଡ଼ୁଛି',
        sudden_event: '⚡ ହଠାତ୍ ଚମକି ପଡ଼ିଲା / ଆଘାତ'
      },
      listenHeading: 'ଶିଶୁର କାନ୍ଦ ଶୁଣନ୍ତୁ',
      listenSub: 'ଶିଶୁ ପାଖରେ ୬–୧୫ ସେକେଣ୍ଡ ରେକର୍ଡ କରନ୍ତୁ, କିମ୍ବା ଅଡିଓ ଫାଇଲ୍ ଦିଅନ୍ତୁ। ଏହା ବିନା ଇଣ୍ଟରନେଟରେ ଆପଣଙ୍କ ଫୋନ୍ ଭିତରେ କାମ କରେ।',
      autoStop: '୧୨ ସେ. ରେ ଆପେ ବନ୍ଦ',
      ariaStartRec: 'ରେକର୍ଡିଂ ଆରମ୍ଭ କରନ୍ତୁ',
      ariaStopRec: 'ରେକର୍ଡିଂ ବନ୍ଦ କରନ୍ତୁ',
      statusTap: 'ଶୁଣିବା ପାଇଁ ମାଇକ୍ ବଟନ୍ ଦବାନ୍ତୁ',
      statusListening: 'ଶିଶୁର କାନ୍ଦ ଶୁଣୁଛି…',
      statusProcessing: 'କାନ୍ଦର ଶବ୍ଦ ପରୀକ୍ଷା ହେଉଛି…',
      statusTryAgain: 'ପୁଣିଥରେ ମାଇକ୍ ଦବାନ୍ତୁ',
      statusAnalyzed: (dur, bouts) => `${dur.toFixed(1)} ସେକେଣ୍ଡ ପରୀକ୍ଷା ହେଲା (${bouts} ଥର କାନ୍ଦ)`,
      statusDecoding: (name) => `${name} ଫାଇଲ୍ ଖୋଲୁଛି…`,
      pillReady: 'ପ୍ରସ୍ତୁତ',
      pillDetecting: 'ଶବ୍ଦ ଖୋଜୁଛି…',
      pillQuietPause: 'ଶାନ୍ତ / ବିରତି',
      pillHighPeak: 'ତୀବ୍ର ଉଚ୍ଚ ସ୍ୱର',
      pillClearCry: 'ସ୍ପଷ୍ଟ କାନ୍ଦ ଶବ୍ଦ',
      pillLowPitch: 'ନିମ୍ନ ସ୍ୱର',
      pillUnvoiced: 'ଅସ୍ପଷ୍ଟ ଶବ୍ଦ',
      pillTooQuietShort: 'ବହୁତ ଧୀମା / ଛୋଟ',
      pillClearSignal: 'ସ୍ପଷ୍ଟ ଶବ୍ଦ',
      pitchPrefix: 'ସ୍ୱର:',
      medianF0Prefix: 'ମୁଖ୍ୟ ସ୍ୱର:',
      uploadBtn: 'ଅଡିଓ ଫାଇଲ୍ ବାଛନ୍ତୁ',
      demoLabel: 'ନମୁନା ପରୀକ୍ଷା:',
      demoNames: { hunger: '🍼 ଭୋକ', pain: '🩹 କଷ୍ଟ', tired: '🌙 ନିଦ', gas: '💨 ଗ୍ୟାସ୍' },
      errMicUnavailable: 'ଏହି ବ୍ରାଉଜରରେ ମାଇକ୍ କାମ କରୁନାହିଁ। ଦୟାକରି ଅଡିଓ ଫାଇଲ୍ ଅପଲୋଡ୍ କରନ୍ତୁ କିମ୍ବା ତଳ ନମୁନା ପରୀକ୍ଷା କରନ୍ତୁ।',
      errMicDenied: 'ମାଇକ୍ ଅନୁମତି ମିଳିଲା ନାହିଁ। ଆପଣ ଅଡିଓ ଫାଇଲ୍ ବାଛି ପାରିବେ କିମ୍ବା ନମୁନା ପରୀକ୍ଷା କରିପାରିବେ।',
      errDecode: 'ଏହି ଅଡିଓ ଫାଇଲ୍ ଖୋଲିପାରିଲା ନାହିଁ। ଦୟାକରି WAV, MP3, M4A, OGG ବା WebM ଫାଇଲ୍ ଦିଅନ୍ତୁ।',
      errLowSignal: 'ସ୍ପଷ୍ଟ କାନ୍ଦ ଶବ୍ଦ ଶୁଣାଗଲା ନାହିଁ। ଶିଶୁ ପାଖରେ ୬–୧୫ ସେକେଣ୍ଡ ରେକର୍ଡ କରନ୍ତୁ କିମ୍ବା ସ୍ପଷ୍ଟ ଅଡିଓ ଦିଅନ୍ତୁ।',
      noDetectTitle: 'କୌଣସି ଶିଶୁ କାନ୍ଦ ମିଳିଲା ନାହିଁ',
      noDetectRetry: '↻ ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ',
      noDetectReasons: {
        too_quiet: 'କେବଳ ଶାନ୍ତ ପରିବେଶ ବା ବହୁତ ଧୀମା ଶବ୍ଦ ଶୁଣାଗଲା। ଶିଶୁ ପାଖରେ ଫୋନ୍ ଧରି ୬–୧୫ ସେକେଣ୍ଡ ରେକର୍ଡ କରନ୍ତୁ।',
        non_cry_speech: 'ବଡ଼ ଲୋକଙ୍କ କଥା କିମ୍ବା ନିମ୍ନ ସ୍ୱର ଶୁଣାଗଲା — କୌଣସି ଶିଶୁ କାନ୍ଦ ମିଳିଲା ନାହିଁ।',
        too_short: 'ରେକର୍ଡିଂ ବହୁତ ଛୋଟ ଥିଲା। ଦୟାକରି ୪–୧୨ ସେକେଣ୍ଡ ପର୍ଯ୍ୟନ୍ତ ରେକର୍ଡ କରନ୍ତୁ।',
        no_cry: 'ବାହାର ଶବ୍ଦ (ପଙ୍ଖା, ଗାଡ଼ି ବା ଠକ୍ ଠକ୍) ଶୁଣାଗଲା, କିନ୍ତୁ କୌଣସି ଶିଶୁ କାନ୍ଦ ମିଳିଲା ନାହିଁ।'
      },
      noiseBadge: (db) => db >= 1 ? `🧹 ବାହାର ଶବ୍ଦ କମାଗଲା (-${db} dB)` : '🧹 ବାହାର ଶବ୍ଦ କମାଗଲା',
      playFiltered: '🧹 ଶୁଦ୍ଧ କାନ୍ଦ ସ୍ୱର',
      playRaw: '🎙️ ମୂଳ ଅଡିଓ',
      btnSaveWav: '⬇ ଅଡିଓ ସେଭ୍',
      btnNewRec: '↻ ପୁଣି ରେକର୍ଡ',
      btnSpeak: '🔊 ଶୁଣନ୍ତୁ',
      btnStopSpeak: '⏹ ବନ୍ଦ କରନ୍ତୁ',
      ttsNoVoice: 'ଏହି ଫୋନରେ ଓଡ଼ିଆ ଭଏସ୍ ଇନଷ୍ଟଲ୍ ନାହିଁ — ଦୟାକରି ତଳେ ଲେଖାଯାଇଥିବା ପରାମର୍ଶ ପଢ଼ନ୍ତୁ।',
      feedbackPrompt: 'କଣ କଲେ ଶିଶୁ ଶାନ୍ତ ହେଲା? ଟିପି ରଖନ୍ତୁ:',
      sourceLabels: { mic: 'ମାଇକ୍', demoPrefix: 'ନମୁନା' },
      fbLabels: {
        hunger: '🍼 କ୍ଷୀର/ଖାଦ୍ୟ',
        tired: '🌙 ଶୋଇଲା',
        gas: '💨 ଢେକୁର/ଗ୍ୟାସ୍',
        pain: '🩹 କଷ୍ଟ ଥିଲା',
        attention: '🤲 କୋଳ କଲେ'
      },
      timelineTitle: 'କାନ୍ଦର ଗତି ଓ ସ୍ୱର ଚିତ୍ର',
      legendBout: 'କାନ୍ଦ ସମୟ',
      legendPitch: 'ସ୍ୱର (Hz)',
      timelineCaption: 'ନୀଳ ରଙ୍ଗ ଶିଶୁ କାନ୍ଦିଥିବା ସମୟ ଦେଖାଉଛି; ଗୋଲାପୀ ରେଖା ସ୍ୱରର ଉଚ୍ଚତା ଦେଖାଉଛି (୬୫୦ Hz ଉପରେ ତୀବ୍ର କଷ୍ଟର ଲକ୍ଷଣ)।',
      checklistTitle: (shortName) => `${shortName} ପାଇଁ କଣ କରିବେ`,
      redFlagsStrong: 'ଜରୁରୀ ସତର୍କତା:',
      redFlagsBody: 'ଯଦି ଶିଶୁକୁ ଜ୍ୱର (୩୮°C / ୧୦୦.୪°F ରୁ ଅଧିକ), ଅସହ୍ୟ କାନ୍ଦ ବନ୍ଦ ନହେବା, ନିଶ୍ୱାସ ନେବାରେ କଷ୍ଟ, ଅତ୍ୟଧିକ ନିସ୍ତେଜ ଲାଗିବା କିମ୍ବା କ୍ଷୀର ନପିଇବା ଦେଖାଯାଏ, ତୁରନ୍ତ ଡାକ୍ତର କିମ୍ବା ନିକଟସ୍ଥ ସ୍ୱାସ୍ଥ୍ୟକେନ୍ଦ୍ରକୁ ଯାଆନ୍ତୁ।',
      telemetryToggle: 'ବିସ୍ତୃତ ଶବ୍ଦ ତଥ୍ୟ ଦେଖନ୍ତୁ (୧୪ଟି ବୈଜ୍ଞାନିକ ମାପ)',
      telemetryFootnote: 'ଏହା ୭୦୨ଟି ଅସଲି ଶିଶୁ କାନ୍ଦ (Donate-a-Cry) ତଥ୍ୟରୁ ପ୍ରଶିକ୍ଷିତ ମେସିନ୍ ଲର୍ଣ୍ଣିଂ ମଡେଲ୍ ଓ ୨୧୦–୩୪୦୦ Hz କାନ୍ଦ ଫିଲ୍ଟର, ବାହାର ଶବ୍ଦ ନିବାରଣ, YIN ସ୍ୱର, MFCC ଦ୍ୱାରା ଫୋନ୍ ଭିତରେ ହିଁ ଗଣନା କରେ। ଏହା କେବଳ ସହାୟକ ଅନୁମାନ, ଡାକ୍ତରୀ ପରୀକ୍ଷା ନୁହେଁ।',
      historyHeading: 'ପୁରୁଣା କାନ୍ଦ ତାଲିକା',
      clearLogBtn: 'ତାଲିକା ସଫା କରନ୍ତୁ',
      historyEmpty: 'ଏପର୍ଯ୍ୟନ୍ତ କୌଣସି କାନ୍ଦ ରେକର୍ଡ ହୋଇନାହିଁ। ପରୀକ୍ଷା କଲେ ଏଠାରେ ଦେଖାଯିବ।',
      calActive: (n, shift) => `${n}ଟି ନିଶ୍ଚିତ ତଥ୍ୟରୁ ଶିଶୁର ସ୍ୱର ଅନୁସାରେ ସଜଡ଼ାଯାଇଛି (${shift})। ତଥ୍ୟ କେବଳ ଏହି ଫୋନରେ ଅଛି।`,
      calPending: (n) => `ତଥ୍ୟ କେବଳ ଏହି ଫୋନରେ ସୁରକ୍ଷିତ ଅଛି (${n}/୩ ଟି ଉତ୍ତର ଦେଲେ ଆପଣଙ୍କ ଶିଶୁ ଅନୁସାରେ ସଠିକ୍ ହେବ)।`,
      confirmedPrefix: 'ନିଶ୍ଚିତ କାରଣ:',
      unconfirmed: 'ଟିପା ହୋଇନାହିଁ',
      footerStrong: 'ଏହା ଡାକ୍ତରୀ ଯନ୍ତ୍ର ନୁହେଁ।',
      footerBody: 'ଶବ୍ଦରୁ କେବଳ ଏକ ଅନୁମାନ ମିଳେ; ସବୁବେଳେ ମା’-ବାପାଙ୍କ ନଜର ଓ ଡାକ୍ତରଙ୍କ ପରାମର୍ଶକୁ ଗୁରୁତ୍ୱ ଦିଅନ୍ତୁ। କୌଣସି ତଥ୍ୟ ବାହାରକୁ ଯାଏ ନାହିଁ।',
      calChip: 'ଆପଣଙ୍କ ଶିଶୁ ଅନୁସାରେ ସ୍ୱର ସଜଡ଼ା ସକ୍ରିୟ',
      audioOnlyBanner: (icon, label, pct, boosts) => `କେବଳ ଶବ୍ଦରୁ ଅନୁମାନ: ${icon} ${label} (${pct}%)। ଅତିରିକ୍ତ ସୂଚନା ଯୋଡ଼ାଗଲା: ${boosts}।`,
      snrBoutsBadge: (snr, bouts) => `ସ୍ପଷ୍ଟତା ${snr} dB · ${bouts} ଥର କାନ୍ଦ`,
      confidence: {
        high: 'ସ୍ପଷ୍ଟ ଲକ୍ଷଣ',
        moderate: 'ମଧ୍ୟମ ସମାନତା',
        blended: 'ମିଶ୍ରିତ ଲକ୍ଷଣ',
        lowSpeech: 'ନିମ୍ନ ସ୍ୱର — କଥା ହୋଇପାରେ',
        lowNoisy: 'ବାହାର ଶବ୍ଦ ବେଶୀ ଅଛି',
        lowShort: 'ଛୋଟ ରେକର୍ଡିଂ'
      },
      headlines: {
        speech: (p) => `ନିମ୍ନ ସ୍ୱର ଶୁଣାଗଲା — ଯଦି ଏହା ଶିଶୁର କାନ୍ଦ, ତେବେ ${p}।`,
        high: (p) => `ଶିଶୁ ସମ୍ଭବତଃ ${p}।`,
        mod: (p) => `ଅନୁମାନ ହେଉଛି ଶିଶୁ ${p}।`,
        mixed: (p1, p2) => `ମିଶ୍ରିତ ଲକ୍ଷଣ — ଶିଶୁ ${p1} କିମ୍ବା ${p2} ହୋଇପାରେ।`
      },
      contextBoostNames: {
        hungry_window: '୨.୫ ଘଣ୍ଟାରୁ ଅଧିକ ଭୋକ -> ଭୋକ',
        tired_window: 'ବହୁତ ସମୟ ଅନିଦ୍ରା -> ନିଦ',
        post_feed_gas: 'ଖାଇବା ପରେ ପେଟ ମୋଡ଼ିବା -> ଗ୍ୟାସ୍',
        sudden_event: 'ହଠାତ୍ ଚମକିବା/ଆଘାତ -> କଷ୍ଟ'
      },
      categories: {
        hunger: {
          label: 'ଭୋକ ଲାଗିଛି',
          short: 'ଭୋକ',
          phrase: 'ଭୋକିଲା ଅଛି',
          checklist: [
            'ଶିଶୁ ହାତ ପାଟିରେ ପୂରାଉଛି କିମ୍ବା ଓଠ ଚାଟୁଛି କି ଦେଖନ୍ତୁ।',
            'ଶିଶୁକୁ ମା’ କ୍ଷୀର କିମ୍ବା ବୋତଲ କ୍ଷୀର ଧୀରେ ଧୀରେ ପିଆନ୍ତୁ।',
            'ଯଦି ଅଳ୍ପ ସମୟ ଆଗରୁ ଖାଇଛି, ତେବେ ଢେକୁର ତୋଳାଇ ପୁଣି ଦେଖିପାରନ୍ତି।'
          ]
        },
        tired: {
          label: 'ନିଦ ଲାଗିଛି / ଥକିଯାଇଛି',
          short: 'ନିଦ',
          phrase: 'ଶୋଇବାକୁ ଚାହୁଁଛି',
          checklist: [
            'ଘରର ଆଲୁଅ ଓ ପାଟିଶବ୍ଦ କମ୍ କରି ଶାନ୍ତ ପରିବେଶ ରଖନ୍ତୁ।',
            'ଶିଶୁକୁ କୋଳରେ ଧୀରେ ଝୁଲାନ୍ତୁ, ପିଠି ଥାପୁଡ଼ାନ୍ତୁ କିମ୍ବା ଶାନ୍ତ ଗୀତ ଶୁଣାନ୍ତୁ।',
            'ଶିଶୁ ଆଖି ମଳୁଛି କିମ୍ବା ହାଇ ମାରୁଛି କି ଧ୍ୟାନ ଦିଅନ୍ତୁ।'
          ]
        },
        pain: {
          label: 'ଶାରୀରିକ କଷ୍ଟ ବା ଯନ୍ତ୍ରଣା',
          short: 'କଷ୍ଟ',
          phrase: 'କୌଣସି କଷ୍ଟ ବା ଯନ୍ତ୍ରଣା ଅନୁଭବ କରୁଛି',
          checklist: [
            'ଡାଏପର ଓଦା ଅଛି କି, କପଡ଼ା ଟାଇଟ୍ ଅଛି କି, କିମ୍ବା ହାତ-ଗୋଡ଼ ଆଙ୍ଗୁଠିରେ ଚୁଟି/ସୂତା ଗୁଡ଼ାଇ ହୋଇଛି କି ଦେଖନ୍ତୁ।',
            'ଶିଶୁର ଦେହ ଗରମ (ଜ୍ୱର) ଅଛି କି କିମ୍ବା କାନ ଟାଣୁଛି କି ଯାଞ୍ଚ କରନ୍ତୁ।',
            'ଯଦି ଲଗାତାର ତୀବ୍ର କାନ୍ଦ ବନ୍ଦ ନହୁଏ, ତୁରନ୍ତ ଡାକ୍ତର କିମ୍ବା ଆଶା/ଅଙ୍ଗନବାଡ଼ି ଦିଦିଙ୍କ ପରାମର୍ଶ ନିଅନ୍ତୁ।'
          ]
        },
        gas: {
          label: 'ଗ୍ୟାସ୍ ବା ପେଟ ବ୍ୟଥା',
          short: 'ଗ୍ୟାସ୍',
          phrase: 'ପେଟରେ ଗ୍ୟାସ୍ ବା ମୋଡ଼ିହେବା କଷ୍ଟ ହେଉଛି',
          checklist: [
            'ଶିଶୁକୁ ଚିତ୍ କରି ଶୁଆଇ ଗୋଡ଼ ଦୁଇଟିକୁ ଧୀରେ ସାଇକେଲ ଚଲାଇବା ପରି ଘୂରାନ୍ତୁ ଓ ପେଟରେ ହାଲୁକା ମାଲିସ୍ କରନ୍ତୁ।',
            'ଶିଶୁକୁ କାନ୍ଧରେ ସିଧା ଧରି ପିଠିକୁ ଧୀରେ ଥାପୁଡ଼ାଇ ଢେକୁର ତୋଳାନ୍ତୁ।',
            'ଶିଶୁ ଗୋଡ଼ ପେଟ ଆଡ଼କୁ ଟାଣୁଛି କିମ୍ବା ମୁଠା ବାନ୍ଧୁଛି କି ଦେଖନ୍ତୁ।'
          ]
        },
        attention: {
          label: 'ଆଦର / କୋଳ ଦରକାର',
          short: 'ଆଦର',
          phrase: 'ଚିଡ଼ଚିଡ଼ା ହୋଇଛି ଏବଂ କୋଳ ବା ଆଶ୍ୱାସନା ଚାହୁଁଛି',
          checklist: [
            'ଶିଶୁକୁ ଛାତିରେ ଲଗାଇ ଧରନ୍ତୁ, ଧୀରେ ଚାଲନ୍ତୁ କିମ୍ବା ଶାନ୍ତ ସ୍ୱରରେ କଥା ହୁଅନ୍ତୁ।',
            'ଶିଶୁକୁ ବେଶୀ ଗରମ କିମ୍ବା ଥଣ୍ଡା ଲାଗୁଛି କି ଦେଖନ୍ତୁ।',
            'କୋଳକୁ ନେବା ମାତ୍ରେ କାନ୍ଦ କମୁଛି କି ଧ୍ୟାନ ଦିଅନ୍ତୁ।'
          ]
        }
      },
      evidence: {
        highPitch: (hz) => `ଉଚ୍ଚ ସ୍ୱର (${hz} Hz)`,
        hungerPitch: (hz) => `ଭୋକ କାନ୍ଦର ସ୍ୱର (${hz} Hz)`,
        tiredPitch: (hz) => `ନିଦୁଆ ନିମ୍ନ ସ୍ୱର (${hz} Hz)`,
        modPitch: (hz) => `ସାଧାରଣ ଚିଡ଼ଚିଡ଼ା ସ୍ୱର (${hz} Hz)`,
        hyper: (pct) => `ଅତି ତୀବ୍ର ସ୍ୱର (${pct}% > 650 Hz)`,
        arch: () => 'ଉଠୁଥିବା-ପଡ଼ୁଥିବା ତାଳମୟ କାନ୍ଦ',
        descSlope: (s) => `ତଳକୁ ଖସୁଥିବା ଥକ୍କା ସ୍ୱର (${s} Hz/s)`,
        tenseFlat: () => 'ଲଗାତାର ଟାଣ ଉଚ୍ଚ ସ୍ୱର',
        sharpOnset: () => 'ହଠାତ୍ ଜୋରରେ ଆରମ୍ଭ',
        burstOnset: () => 'ଝଟକା ଦେଇ କାନ୍ଦ ଆରମ୍ଭ',
        gradualOnset: () => 'ଧୀରେ ଧୀରେ ଲମ୍ବା କାନ୍ଦ',
        choppyBouts: (bouts, dur) => `ଖଣ୍ଡ ଖଣ୍ଡ ହୋଇ କାନ୍ଦ (${bouts} ଥର, ହାରାହାରି ${dur} ସେ.)`,
        rhythmicBouts: (dur) => `ତାଳବଦ୍ଧ କାନ୍ଦ (${dur} ସେ. ପ୍ରତିଥର)`,
        longPain: (max) => `ଲମ୍ବା ସମୟ ଜୋର କାନ୍ଦ (${max} ସେ. ପର୍ଯ୍ୟନ୍ତ)`,
        longTired: (dur) => `ଲମ୍ବା ଟାଣି ହୋଇଥିବା କାନ୍ଦ (${dur} ସେ.)`,
        intermittent: () => 'ଅଟକି ଅଟକି ହାଲୁକା କାନ୍ଦ',
        clearHnr: (hnr) => `ସ୍ପଷ୍ଟ ସୁରିଲା ସ୍ୱର (HNR ${hnr} dB)`,
        strainedPain: (hnr) => `ଚିପା / କଷ୍ଟଦାୟକ ସ୍ୱର (HNR ${hnr} dB)`,
        strainedGas: (hnr) => `ପେଟ ଚାପ ଥିବା ସ୍ୱର (HNR ${hnr} dB)`,
        jitterPain: (j) => `ସ୍ୱରରେ ଅସ୍ଥିରତା (${j}%)`,
        jitterGas: () => 'ଅସମାନ ଚାପଯୁକ୍ତ ସ୍ୱର',
        brightSpec: (hz) => `ତୀକ୍ଷ୍ଣ କର୍କଶ ଶବ୍ଦ (${hz} Hz)`,
        warmSpec: () => 'ନରମ ଓ କୋମଳ ସ୍ୱର',
        gruntNoise: () => 'ଶ୍ୱାସ / ପେଟ ଚାପର ଶବ୍ଦ',
        upperTension: () => 'ତୀବ୍ର ଗଳା ଚାପ',
        highF1: (hz) => `ଟାଣ କଣ୍ଠନଳୀ ସ୍ୱର (F1 ${hz} Hz)`,
        openSpread: () => 'ଢିଲା ଓ ଥକ୍କା ସ୍ୱର ପଥ',
        mfccDyn: () => 'ଶୀଘ୍ର ବଦଳୁଥିବା ସ୍ୱର ରୂପ',
        balancedFallback: () => 'ସ୍ୱର, ତାଳ ଓ ଶବ୍ଦର ମିଳିତ ଲକ୍ଷଣ'
      },
      telemetryLabels: [
        'ମୁଖ୍ୟ ସ୍ୱର (F0)',
        'ସ୍ୱର ପରିସର (୧୦–୯୦%)',
        'ଅତି ତୀବ୍ର ସ୍ୱର (>650Hz)',
        'ସ୍ୱର ଗତି (Arch / Slope)',
        'କାନ୍ଦ ସଂଖ୍ୟା / ହାର',
        'ହାରାହାରି କାନ୍ଦ ସମୟ',
        'ଆରମ୍ଭ ତୀବ୍ରତା',
        'କାନ୍ଦ ସମୟ ଭାଗ (%)',
        'ସ୍ୱର ସ୍ପଷ୍ଟତା (HNR)',
        'କମ୍ପନ (Jitter / Shimmer)',
        'ଫର୍ମାଣ୍ଟ (F1 / F2)',
        'ଶବ୍ଦ କେନ୍ଦ୍ର (Centroid)',
        'ଶବ୍ଦ ସମତଳତା',
        'MFCC ଗଠନ / ପରିବର୍ତ୍ତନ'
      ]
    }
  };

  function getLangPack(lang) {
    return STRINGS[lang === 'or' ? 'or' : 'en'];
  }

  /**
   * Read the analysis headline and suggested checks aloud.
   * Uses native Android TextToSpeech bridge inside APK when present, else Web Speech API.
   */
  function speakText(text, lang, onEnd, onNoVoice) {
    if (global.LittleEarAndroid && typeof global.LittleEarAndroid.speak === 'function') {
      global.__littleEarTtsDone = () => { if (onEnd) onEnd(); };
      const ok = global.LittleEarAndroid.speak(text, lang === 'or' ? 'or' : 'en');
      if (ok) return true;
      if (onNoVoice) onNoVoice();
      return false;
    }

    if (!('speechSynthesis' in window)) {
      if (onNoVoice) onNoVoice();
      return false;
    }

    const synth = window.speechSynthesis;
    synth.cancel();

    const voices = synth.getVoices ? synth.getVoices() : [];
    const targetPrefix = lang === 'or' ? 'or' : 'en';
    const matchVoice = voices.find(v => v.lang && v.lang.toLowerCase().startsWith(targetPrefix));

    if (lang === 'or' && voices.length > 0 && !matchVoice) {
      if (onNoVoice) onNoVoice();
      return false;
    }

    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === 'or' ? 'or-IN' : 'en-IN';
    if (matchVoice) utter.voice = matchVoice;
    utter.rate = 0.94;
    utter.pitch = 1.0;
    utter.onend = () => { if (onEnd) onEnd(); };
    utter.onerror = () => { if (onEnd) onEnd(); };
    synth.speak(utter);
    return true;
  }

  function stopSpeaking() {
    if (global.LittleEarAndroid && typeof global.LittleEarAndroid.stopSpeak === 'function') {
      global.LittleEarAndroid.stopSpeak();
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  global.LittleEarI18n = {
    STRINGS,
    getLangPack,
    speakText,
    stopSpeaking
  };
})(window);
