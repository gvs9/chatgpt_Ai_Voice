(function (global) {
  "use strict";

  const mountedRoots = new WeakSet();

  function mountSmartVoiceApp(rootNode) {
    const root = rootNode || document;
    if (mountedRoots.has(root)) return;
    if (!root.querySelector("#phoneFrame")) return;
    mountedRoots.add(root);

    const E = global.SmartVoiceEngine;
    const $id = (id) => root.querySelector("#" + id);

    const dom = {
      istClock: $id("istClock"),
      osAudioBadge: $id("osAudioBadge"),

      btnToggleHistory: $id("btnToggleHistory"),
      btnCloseDrawer: $id("btnCloseDrawer"),
      btnNewChat: $id("btnNewChat"),
      phoneDrawer: $id("phoneDrawer"),
      chatScroll: $id("chatScroll"),

      asrModeSelect: $id("asrModeSelect"),
      demoSampleField: $id("demoSampleField"),
      demoSampleSelect: $id("demoSampleSelect"),
      audioRouteSelect: $id("audioRouteSelect"),
      ambientNoiseSelect: $id("ambientNoiseSelect"),
      btnResetProfile: $id("btnResetProfile"),

      nudgePill: $id("nudgePill"),
      btnNudgeTry: $id("btnNudgeTry"),
      btnNudgeDismiss: $id("btnNudgeDismiss"),
      nudgeTitle: $id("nudgeTitle"),
      nudgeSubtitle: $id("nudgeSubtitle"),

      reviewCard: $id("reviewCard"),
      btnPolishEnglish: $id("btnPolishEnglish"),
      autoSendCountdownBar: $id("autoSendCountdownBar"),
      autoSendRingText: $id("autoSendRingText"),
      btnPauseCountdown: $id("btnPauseCountdown"),
      graduationBanner: $id("graduationBanner"),
      btnGradEnable: $id("btnGradEnable"),
      btnGradDismiss: $id("btnGradDismiss"),
      reviewTranscriptBox: $id("reviewTranscriptBox"),
      suggestionsBar: $id("suggestionsBar"),
      suggestionsLabel: $id("suggestionsLabel"),
      suggestionChips: $id("suggestionChips"),
      btnReviewDiscard: $id("btnReviewDiscard"),
      btnSpeakMore: $id("btnSpeakMore"),
      btnReviewSend: $id("btnReviewSend"),
      chkAutoSend: $id("chkAutoSend"),
      chkCountdownRing: $id("chkCountdownRing"),

      recordingOverlay: $id("recordingOverlay"),
      micStatusToast: $id("micStatusToast"),
      noiseShieldBadge: $id("noiseShieldBadge"),
      streamModeBadge: $id("streamModeBadge"),
      liveCaptionBox: $id("liveCaptionBox"),
      recTimer: $id("recTimer"),
      waveform: $id("waveform"),
      slideCancelHint: $id("slideCancelHint"),
      lockedControls: $id("lockedControls"),
      btnLockCancel: $id("btnLockCancel"),
      btnLockDone: $id("btnLockDone"),
      lockIndicator: $id("lockIndicator"),

      composerInput: $id("composerInput"),
      btnTextSend: $id("btnTextSend"),
      btnVoicePill: $id("btnVoicePill"),
      btnTapLockQuick: $id("btnTapLockQuick"),
    };

  let state = E.loadState();
  let messages = [];
  let charDeltas = [];
  let prevComposerLen = 0;
  let backspaceTimestamps = [];
  let countdownInterval = null;
  let countdownRemainingMs = 0;

  const rec = {
    active: false,
    locked: false,
    cancelling: false,
    appendMode: false,
    startTimeMs: 0,
    startX: 0,
    startY: 0,
    movedDist: 0,
    timerInterval: null,
    streamInterval: null,
    waveInterval: null,
    committedText: "",
    liveText: "",
    interimText: "",
    forcedTokens: null,
    draftPrefix: "",
    effectiveDb: 68,
    recognition: null,
    audioRetryDone: false,
    langFallbackDone: false,
    mediaStream: null,
    audioCtx: null,
    analyser: null,
  };

  const review = {
    originalTranscript: "",
    currentTranscript: "",
    tokens: [],
    selectedTokenIndex: -1,
    editedByUser: false,
  };

  const tts = {
    activeMsgIndex: -1,
    speaking: false,
  };

  function init() {
    buildWaveformBars();
    bindEvents();
    syncUI();
    renderChatMessages();
    updateISTClock();
    setInterval(updateISTClock, 30000);
  }

  function buildWaveformBars() {
    dom.waveform.innerHTML = "";
    for (let i = 0; i < 22; i++) {
      const bar = document.createElement("span");
      bar.className = "wave-bar";
      bar.style.height = "5px";
      dom.waveform.appendChild(bar);
    }
  }

  function updateISTClock() {
    const now = new Date();
    const utc = now.getTime() + now.getTimezoneOffset() * 60000;
    const ist = new Date(utc + 5.5 * 3600000);
    const hh = String(ist.getHours()).padStart(2, "0");
    const mm = String(ist.getMinutes()).padStart(2, "0");
    dom.istClock.textContent = `${hh}:${mm} IST`;
  }

  function isCommuteWindowNow() {
    const now = new Date();
    const utc = now.getTime() + now.getTimezoneOffset() * 60000;
    const ist = new Date(utc + 5.5 * 3600000);
    const mins = ist.getHours() * 60 + ist.getMinutes();
    return (mins >= 450 && mins <= 630) || (mins >= 1050 && mins <= 1260);
  }

  function resetComposerTrackers(newVal) {
    dom.composerInput.value = newVal || "";
    prevComposerLen = dom.composerInput.value.length;
    charDeltas = [];
    backspaceTimestamps = [];
    autoResizeComposer();
    updateComposerButtons();
  }

  function vibrateHaptic(ms) {
    if (navigator && typeof navigator.vibrate === "function") {
      try { navigator.vibrate(ms); } catch (_e) {}
    }
  }

  function bindEvents() {
    dom.btnToggleHistory.addEventListener("click", () => dom.phoneDrawer.classList.toggle("hidden"));
    dom.btnCloseDrawer.addEventListener("click", () => dom.phoneDrawer.classList.add("hidden"));

    dom.btnNewChat.addEventListener("click", () => {
      stopTts();
      messages = [];
      resetComposerTrackers("");
      hideReviewCard();
      hideNudge();
      renderChatMessages();
    });

    root.querySelectorAll(".drawer-item").forEach((item) => {
      item.addEventListener("click", () => loadPresetScenario(item.dataset.preset));
    });

    dom.asrModeSelect.addEventListener("change", (ev) => {
      state.asrMode = ev.target.value;
      E.saveState(state);
      syncUI();
    });

    dom.demoSampleSelect.addEventListener("change", (ev) => {
      state.demoSample = ev.target.value;
      E.saveState(state);
    });

    dom.audioRouteSelect.addEventListener("change", (ev) => {
      state.audioRoute = ev.target.value;
      E.saveState(state);
      syncUI();
      const route = E.resolveAudioOutputRoute(state.audioRoute);
      if (route.isEarphone && isCommuteWindowNow()) {
        tryTriggerNudge("bluetooth_commute");
      }
    });

    dom.ambientNoiseSelect.addEventListener("change", (ev) => {
      state.ambientDb = Number(ev.target.value);
      E.saveState(state);
    });

    dom.btnResetProfile.addEventListener("click", () => {
      stopTts();
      state = E.resetStateStorage();
      messages = [];
      resetComposerTrackers("");
      hideReviewCard();
      hideNudge();
      dom.phoneDrawer.classList.add("hidden");
      renderChatMessages();
      syncUI();
    });

    dom.btnNudgeTry.addEventListener("click", () => {
      hideNudge();
      startRecording({ locked: true });
    });

    dom.btnNudgeDismiss.addEventListener("click", () => {
      state.nudgeDismissCount += 1;
      state.daysSinceLastNudge = 0;
      if (state.nudgeDismissCount >= 2) {
        state.nudgePermanentMute = true;
      }
      E.saveState(state);
      hideNudge();
    });

    dom.composerInput.addEventListener("input", () => {
      autoResizeComposer();
      updateComposerButtons();
      const now = Date.now();
      const curLen = dom.composerInput.value.length;
      const delta = Math.max(0, curLen - prevComposerLen);
      prevComposerLen = curLen;
      if (delta > 0) charDeltas.push({ ts: now, delta });
      charDeltas = charDeltas.filter((entry) => now - entry.ts <= 30000);
      const charsIn30s = charDeltas.reduce((sum, entry) => sum + entry.delta, 0);
      if (curLen >= 100 && charsIn30s >= 100) {
        tryTriggerNudge("long_typing");
      }
    });

    dom.composerInput.addEventListener("keydown", (ev) => {
      if (ev.key === "Backspace") {
        const now = Date.now();
        backspaceTimestamps.push(now);
        backspaceTimestamps = backspaceTimestamps.filter((t) => now - t <= 15000);
        if (backspaceTimestamps.length >= 6) {
          tryTriggerNudge("backspace_burst");
        }
      } else if (ev.key === "Enter" && !ev.shiftKey) {
        ev.preventDefault();
        sendTextPrompt();
      }
    });

    dom.btnTextSend.addEventListener("click", sendTextPrompt);

    dom.btnVoicePill.addEventListener("pointerdown", onMicPointerDown);
    window.addEventListener("pointermove", onMicPointerMove);
    window.addEventListener("pointerup", onMicPointerUp);
    window.addEventListener("pointercancel", onMicPointerUp);

    dom.btnTapLockQuick.addEventListener("click", () => {
      if (!rec.active) startRecording({ locked: true });
    });

    dom.btnLockCancel.addEventListener("click", cancelRecording);
    dom.btnLockDone.addEventListener("click", finishRecording);

    dom.btnReviewDiscard.addEventListener("click", hideReviewCard);

    dom.btnSpeakMore.addEventListener("click", () => {
      cancelAutoSendCountdown();
      review.currentTranscript = getReviewPlainText();
      dom.reviewCard.classList.add("hidden");
      startRecording({ locked: true, appendMode: true });
    });

    dom.btnPolishEnglish.addEventListener("click", () => {
      cancelAutoSendCountdown();
      const rawText = getReviewPlainText();
      const polished = E.polishHinglishToEnglish(rawText, state.demoSample);
      if (polished && polished !== rawText) {
        review.editedByUser = true;
        review.currentTranscript = polished;
        review.tokens = E.analyzeTranscriptTokens(polished, state.ambientDb, null);
        review.selectedTokenIndex = -1;
        renderReviewTokens();
        dom.suggestionsBar.classList.add("hidden");
      }
    });

    dom.btnPauseCountdown.addEventListener("click", () => {
      cancelAutoSendCountdown();
      dom.reviewTranscriptBox.focus();
    });

    dom.btnGradEnable.addEventListener("click", () => {
      state.autoSendHighConfidence = true;
      dom.chkAutoSend.checked = true;
      dom.graduationBanner.classList.add("hidden");
      E.saveState(state);
    });

    dom.btnGradDismiss.addEventListener("click", () => {
      state.graduationDismissed = true;
      dom.graduationBanner.classList.add("hidden");
      E.saveState(state);
    });

    dom.btnReviewSend.addEventListener("click", () => {
      cancelAutoSendCountdown();
      submitReviewedVoicePrompt();
    });

    dom.reviewTranscriptBox.addEventListener("input", () => {
      cancelAutoSendCountdown();
      review.editedByUser = true;
      review.currentTranscript = getReviewPlainText();
    });

    dom.chkAutoSend.addEventListener("change", (ev) => {
      state.autoSendHighConfidence = ev.target.checked;
      E.saveState(state);
    });

    dom.chkCountdownRing.addEventListener("change", (ev) => {
      state.autoSendCountdown = ev.target.checked;
      E.saveState(state);
      if (!ev.target.checked) cancelAutoSendCountdown();
    });
  }

  function loadPresetScenario(presetKey) {
    const preset = E.PRESET_SCENARIOS[presetKey];
    if (!preset) return;
    stopTts();
    state.demoSample = preset.sample;
    state.audioRoute = preset.route;
    state.ambientDb = preset.ambientDb;
    messages = preset.seedMessages.map((m) => ({ ...m }));
    resetComposerTrackers(preset.draftSeed || "");
    dom.phoneDrawer.classList.add("hidden");
    E.saveState(state);
    renderChatMessages();
    syncUI();

    const route = E.resolveAudioOutputRoute(state.audioRoute);
    if (route.isEarphone) {
      tryTriggerNudge("bluetooth_commute");
    }
  }

  function tryTriggerNudge(triggerType) {
    if (rec.active || !dom.reviewCard.classList.contains("hidden")) return;
    if (!E.isNudgeEligible(state)) return;

    const copyMap = {
      long_typing: {
        title: "Long prompt?",
        subtitle: "Hold mic to speak in English or Hinglish — noise filtered",
      },
      backspace_burst: {
        title: "Faster in Hinglish?",
        subtitle: "Hold mic to speak — auto-filters background noise",
      },
      bluetooth_commute: {
        title: "Earphones connected",
        subtitle: "Speak hands-free — private audio reply plays in earphones",
      },
    };
    const copy = copyMap[triggerType] || copyMap.long_typing;
    dom.nudgeTitle.textContent = copy.title;
    dom.nudgeSubtitle.textContent = copy.subtitle;
    dom.nudgePill.classList.remove("hidden");
  }

  function hideNudge() {
    dom.nudgePill.classList.add("hidden");
  }

  let toastTimer = null;

  function showMicStatus(message) {
    if (!dom.micStatusToast) return;
    clearTimeout(toastTimer);
    dom.micStatusToast.textContent = message;
    dom.micStatusToast.classList.remove("hidden");
    toastTimer = setTimeout(() => {
      dom.micStatusToast.classList.add("hidden");
    }, 6000);
  }

  function hideMicStatus() {
    if (!dom.micStatusToast) return;
    clearTimeout(toastTimer);
    dom.micStatusToast.classList.add("hidden");
  }

  function onMicPointerDown(ev) {
    if (rec.active) {
      if (rec.locked) {
        ev.preventDefault();
        finishRecording();
      }
      return;
    }
    ev.preventDefault();
    try { dom.btnVoicePill.setPointerCapture(ev.pointerId); } catch (_e) {}
    rec.startX = ev.clientX;
    rec.startY = ev.clientY;
    rec.movedDist = 0;
    startRecording({ locked: false });
  }

  function onMicPointerMove(ev) {
    if (!rec.active || rec.locked) return;
    const dx = ev.clientX - rec.startX;
    const dy = ev.clientY - rec.startY;
    rec.movedDist = Math.max(rec.movedDist, Math.hypot(dx, dy));

    if (dx < -65) {
      rec.cancelling = true;
      dom.recordingOverlay.classList.add("is-cancelling");
      dom.slideCancelHint.textContent = "Release to cancel";
    } else {
      rec.cancelling = false;
      dom.recordingOverlay.classList.remove("is-cancelling");
      dom.slideCancelHint.innerHTML = "&lsaquo;&lsaquo; Slide to cancel";
    }

    if (dy < -55) {
      lockRecording();
    } else if (dy < -20) {
      dom.lockIndicator.classList.add("is-lock-ready");
    } else {
      dom.lockIndicator.classList.remove("is-lock-ready");
    }
  }

  function lockRecording() {
    rec.locked = true;
    vibrateHaptic(12);
    dom.lockIndicator.classList.add("hidden");
    dom.slideCancelHint.classList.add("hidden");
    dom.lockedControls.classList.remove("hidden");
  }

  function onMicPointerUp() {
    if (!rec.active || rec.locked) return;
    if (rec.cancelling) {
      cancelRecording();
      return;
    }
    const heldMs = performance.now() - rec.startTimeMs;
    if (heldMs < 350 && rec.movedDist < 14) {
      // Quick click/tap enters hands-free locked mode so user can speak naturally
      lockRecording();
    } else {
      finishRecording();
    }
  }

  function startRecording(opts) {
    stopTts();
    hideNudge();
    hideMicStatus();

    rec.active = true;
    rec.locked = Boolean(opts.locked);
    rec.cancelling = false;
    rec.appendMode = Boolean(opts.appendMode);
    rec.startTimeMs = performance.now();
    rec.committedText = "";
    rec.liveText = "";
    rec.interimText = "";
    rec.forcedTokens = null;
    rec.audioRetryDone = false;
    rec.langFallbackDone = false;
    rec.draftPrefix = rec.appendMode
      ? review.currentTranscript.trim()
      : dom.composerInput.value.trim();

    rec.effectiveDb = state.ambientDb;
    const noiseActive = E.evaluateNoiseShield(rec.effectiveDb, 76);

    vibrateHaptic(18);
    dom.btnVoicePill.classList.add("is-recording");
    dom.recordingOverlay.classList.remove("hidden", "is-cancelling");
    dom.noiseShieldBadge.classList.toggle("hidden", !noiseActive);
    dom.lockIndicator.classList.toggle("hidden", rec.locked);
    dom.lockIndicator.classList.remove("is-lock-ready");
    dom.slideCancelHint.classList.toggle("hidden", rec.locked);
    dom.slideCancelHint.innerHTML = "&lsaquo;&lsaquo; Slide to cancel";
    dom.lockedControls.classList.toggle("hidden", !rec.locked);

    updateLiveCaptionDisplay();
    startTimer();
    startWaveformAnimation();

    if (state.asrMode === "live") {
      startLiveMicCapture("en-IN");
    } else {
      startDemoStreaming();
    }
  }

  function startTimer() {
    clearInterval(rec.timerInterval);
    dom.recTimer.textContent = "0:00";
    rec.timerInterval = setInterval(() => {
      const secs = Math.floor((performance.now() - rec.startTimeMs) / 1000);
      const m = Math.floor(secs / 60);
      const s = String(secs % 60).padStart(2, "0");
      dom.recTimer.textContent = `${m}:${s}`;
    }, 250);
  }

  function startWaveformAnimation() {
    clearInterval(rec.waveInterval);
    const bars = dom.waveform.querySelectorAll(".wave-bar");
    rec.waveInterval = setInterval(() => {
      if (rec.analyser) {
        const data = new Uint8Array(rec.analyser.frequencyBinCount);
        rec.analyser.getByteFrequencyData(data);
        let energy = 0;
        bars.forEach((bar, i) => {
          const val = data[i * 2] || 10;
          energy += val;
          bar.style.height = Math.max(4, Math.min(22, Math.round((val / 255) * 22))) + "px";
        });
        const avgDb = Math.round(38 + (energy / (bars.length * 255)) * 45);
        rec.effectiveDb = Math.max(state.ambientDb, avgDb);
        if (E.evaluateNoiseShield(state.ambientDb, avgDb + 16)) {
          dom.noiseShieldBadge.classList.remove("hidden");
        }
      } else {
        bars.forEach((bar, i) => {
          const h = 5 + Math.round(Math.abs(Math.sin(Date.now() / 130 + i * 0.7)) * 16);
          bar.style.height = h + "px";
        });
      }
    }, 85);
  }

  function resolveDemoSpokenText(sample, draftPrefix, isAppendMode) {
    const sourceText = isAppendMode && sample.appendText ? sample.appendText : sample.text;
    if (!isAppendMode && draftPrefix && sourceText.toLowerCase().startsWith(draftPrefix.toLowerCase())) {
      const remaining = sourceText.slice(draftPrefix.length).trim();
      if (remaining) return remaining;
    }
    return sourceText;
  }

  function startDemoStreaming() {
    clearInterval(rec.streamInterval);
    const sample = E.DEMO_UTTERANCES[state.demoSample] || E.DEMO_UTTERANCES.sprint;
    rec.forcedTokens = sample.forcedTokens;
    dom.streamModeBadge.textContent = "en-IN / Hinglish";

    const wordsToStream = resolveDemoSpokenText(sample, rec.draftPrefix, rec.appendMode).split(" ");
    let idx = 0;
    const streamed = [];
    rec.streamInterval = setInterval(() => {
      if (idx < wordsToStream.length) {
        streamed.push(wordsToStream[idx]);
        rec.liveText = streamed.join(" ");
        updateLiveCaptionDisplay();
        idx += 1;
      } else {
        clearInterval(rec.streamInterval);
      }
    }, 210);
  }

  function releaseVisualizerHandles() {
    if (rec.mediaStream) {
      rec.mediaStream.getTracks().forEach((t) => t.stop());
      rec.mediaStream = null;
    }
    if (rec.audioCtx) {
      try { rec.audioCtx.close(); } catch (_e) {}
      rec.audioCtx = null;
      rec.analyser = null;
    }
  }

  async function attachAudioVisualizer() {
    if (!rec.active || rec.mediaStream || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true },
      });
      if (!rec.active) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      rec.mediaStream = stream;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        rec.audioCtx = new AudioCtx();
        const source = rec.audioCtx.createMediaStreamSource(rec.mediaStream);
        const highPass = rec.audioCtx.createBiquadFilter();
        highPass.type = "highpass";
        highPass.frequency.value = 85;
        const compressor = rec.audioCtx.createDynamicsCompressor();
        compressor.threshold.value = -28;
        compressor.ratio.value = 6;
        rec.analyser = rec.audioCtx.createAnalyser();
        rec.analyser.fftSize = 64;
        source.connect(highPass);
        highPass.connect(compressor);
        compressor.connect(rec.analyser);
      }
    } catch (_err) {
      // Waveform animation continues cleanly even if getUserMedia is unavailable
    }
  }

  function startLiveMicCapture(langCode) {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      cancelRecording();
      showMicStatus("Live Speech Recognition requires Chrome or Edge. Or switch Speech Input to Demo in the top-left menu.");
      return;
    }

    const activeLang = langCode || "en-IN";
    dom.streamModeBadge.textContent = `Listening (${activeLang})...`;

    try {
      const recognition = new SpeechRec();
      recognition.lang = activeLang;
      recognition.interimResults = true;
      recognition.continuous = true;

      recognition.onstart = () => {
        if (!rec.active || rec.recognition !== recognition) return;
        dom.streamModeBadge.textContent = `Live Mic (${activeLang})`;
        attachAudioVisualizer();
      };

      recognition.onresult = (event) => {
        if (!rec.active || rec.recognition !== recognition) return;
        let finalSeg = "";
        let interimSeg = "";
        for (let i = 0; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalSeg += transcript + " ";
          else interimSeg += transcript;
        }
        rec.liveText = finalSeg.trim();
        rec.interimText = interimSeg.trim();
        updateLiveCaptionDisplay();
      };

      recognition.onerror = (ev) => {
        if (!rec.active || rec.recognition !== recognition) return;
        const err = ev && ev.error ? ev.error : "unknown";
        if (err === "no-speech" || err === "aborted") {
          return;
        }
        if (err === "language-not-supported" && !rec.langFallbackDone) {
          rec.langFallbackDone = true;
          startLiveMicCapture("en-US");
          return;
        }
        if (err === "audio-capture" && !rec.audioRetryDone) {
          rec.audioRetryDone = true;
          releaseVisualizerHandles();
          setTimeout(() => {
            if (rec.active) startLiveMicCapture(activeLang);
          }, 120);
          return;
        }

        cancelRecording();
        if (err === "not-allowed" || err === "service-not-allowed") {
          showMicStatus("Microphone permission blocked. Allow mic access in your browser address bar and try again.");
        } else if (err === "network") {
          showMicStatus("Browser speech service unreachable (check internet connection) or switch Speech Input to Demo in the menu.");
        } else {
          showMicStatus("Could not capture audio (" + err + "). Check your mic input device and try again.");
        }
      };

      recognition.onend = () => {
        if (rec.active && rec.recognition === recognition && state.asrMode === "live") {
          // Commit speech recognized so far and seamlessly resume continuous listening
          const chunk = [rec.committedText, rec.liveText].filter(Boolean).join(" ").trim();
          rec.committedText = chunk;
          rec.liveText = "";
          rec.interimText = "";
          try {
            recognition.start();
          } catch (_e) {}
        }
      };

      recognition.start();
      rec.recognition = recognition;
    } catch (_err) {
      cancelRecording();
      showMicStatus("Failed to start microphone speech recognition. Check browser permissions or open http://localhost:8080/.");
    }
  }

  function updateLiveCaptionDisplay() {
    const spoken = [rec.committedText, rec.liveText, rec.interimText].filter(Boolean).join(" ").trim();
    const combined = [rec.draftPrefix, spoken].filter(Boolean).join(" ").trim();
    if (!combined) {
      dom.liveCaptionBox.innerHTML = '<span class="caption-placeholder">Listening... speak now, then tap Done</span>';
    } else {
      dom.liveCaptionBox.textContent = combined;
      dom.liveCaptionBox.scrollTop = dom.liveCaptionBox.scrollHeight;
    }
  }

  function cleanupAudioHandles() {
    clearInterval(rec.timerInterval);
    clearInterval(rec.streamInterval);
    clearInterval(rec.waveInterval);

    rec.active = false;
    rec.locked = false;

    if (rec.recognition) {
      try { rec.recognition.stop(); } catch (_e) {}
      rec.recognition = null;
    }
    releaseVisualizerHandles();

    dom.btnVoicePill.classList.remove("is-recording");
    dom.recordingOverlay.classList.add("hidden");
    dom.lockIndicator.classList.add("hidden");
  }

  function cancelRecording() {
    vibrateHaptic(10);
    cleanupAudioHandles();
  }

  function finishRecording() {
    let spoken = [rec.committedText, rec.liveText, rec.interimText].filter(Boolean).join(" ").trim();
    let forced = null;

    if (state.asrMode === "demo") {
      const sample = E.DEMO_UTTERANCES[state.demoSample] || E.DEMO_UTTERANCES.sprint;
      forced = rec.forcedTokens || sample.forcedTokens;
      if (!spoken) {
        spoken = resolveDemoSpokenText(sample, rec.draftPrefix, rec.appendMode);
      }
    }

    const ambientDb = rec.effectiveDb;
    cleanupAudioHandles();

    if (!spoken) {
      showMicStatus("No speech detected. Tap the mic, speak clearly, then tap Done.");
      return;
    }

    const fullTranscript = [rec.draftPrefix, spoken].filter(Boolean).join(" ").trim();
    const tokens = E.analyzeTranscriptTokens(fullTranscript, ambientDb, forced);
    const hasLowConfidence = tokens.some((t) => t.lowConfidence);

    review.originalTranscript = fullTranscript;
    review.currentTranscript = fullTranscript;
    review.tokens = tokens;
    review.selectedTokenIndex = -1;
    review.editedByUser = false;

    const shouldAutoSend =
      state.autoSendHighConfidence &&
      !hasLowConfidence &&
      state.voicePromptsCompleted >= 5;

    if (shouldAutoSend) {
      submitReviewedVoicePrompt();
    } else {
      showReviewCard(hasLowConfidence);
    }
  }

  function cancelAutoSendCountdown() {
    clearInterval(countdownInterval);
    countdownInterval = null;
    dom.autoSendCountdownBar.classList.add("hidden");
  }

  function startAutoSendCountdown() {
    cancelAutoSendCountdown();
    countdownRemainingMs = 2500;
    dom.autoSendRingText.textContent = "2.5s";
    dom.autoSendCountdownBar.classList.remove("hidden");
    countdownInterval = setInterval(() => {
      countdownRemainingMs -= 100;
      if (countdownRemainingMs <= 0) {
        cancelAutoSendCountdown();
        submitReviewedVoicePrompt();
      } else {
        dom.autoSendRingText.textContent = (countdownRemainingMs / 1000).toFixed(1) + "s";
      }
    }, 100);
  }

  function showReviewCard(hasLowConfidence) {
    dom.chkAutoSend.checked = Boolean(state.autoSendHighConfidence);
    dom.chkCountdownRing.checked = Boolean(state.autoSendCountdown);
    renderReviewTokens();
    dom.suggestionsBar.classList.add("hidden");

    const showGraduation =
      state.consecutiveUnedited >= 5 &&
      !state.autoSendHighConfidence &&
      !state.graduationDismissed;
    dom.graduationBanner.classList.toggle("hidden", !showGraduation);
    dom.reviewCard.classList.remove("hidden");

    if (state.autoSendCountdown && !hasLowConfidence) {
      startAutoSendCountdown();
    } else {
      cancelAutoSendCountdown();
    }
  }

  function hideReviewCard() {
    cancelAutoSendCountdown();
    dom.reviewCard.classList.add("hidden");
    dom.suggestionsBar.classList.add("hidden");
    dom.graduationBanner.classList.add("hidden");
  }

  function renderReviewTokens() {
    dom.reviewTranscriptBox.innerHTML = "";
    review.tokens.forEach((tok, idx) => {
      if (idx > 0) dom.reviewTranscriptBox.appendChild(document.createTextNode(" "));
      if (tok.lowConfidence && tok.alternatives.length > 0) {
        const span = document.createElement("span");
        span.className = "amber-token" + (idx === review.selectedTokenIndex ? " active-token" : "");
        span.textContent = tok.word;
        span.title = "Tap for phonetic alternatives";
        span.addEventListener("click", (ev) => {
          ev.stopPropagation();
          selectAmberToken(idx);
        });
        dom.reviewTranscriptBox.appendChild(span);
      } else {
        dom.reviewTranscriptBox.appendChild(document.createTextNode(tok.word));
      }
    });
  }

  function selectAmberToken(idx) {
    cancelAutoSendCountdown();
    const tok = review.tokens[idx];
    if (!tok) return;
    review.selectedTokenIndex = idx;
    renderReviewTokens();

    dom.suggestionsLabel.textContent = `Replace "${tok.word}":`;
    dom.suggestionChips.innerHTML = "";
    tok.alternatives.forEach((alt) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip-alt";
      chip.textContent = alt;
      chip.addEventListener("click", () => {
        tok.word = alt;
        tok.lowConfidence = false;
        tok.confidence = 0.96;
        review.selectedTokenIndex = -1;
        review.editedByUser = true;
        review.currentTranscript = review.tokens.map((t) => t.word).join(" ");
        renderReviewTokens();
        dom.suggestionsBar.classList.add("hidden");
      });
      dom.suggestionChips.appendChild(chip);
    });
    dom.suggestionsBar.classList.remove("hidden");
  }

  function getReviewPlainText() {
    return (dom.reviewTranscriptBox.textContent || "").replace(/\s+/g, " ").trim();
  }

  function submitReviewedVoicePrompt() {
    const finalText = dom.reviewCard.classList.contains("hidden")
      ? review.currentTranscript
      : getReviewPlainText();
    if (!finalText) return;

    const wasEdited = review.editedByUser || finalText !== review.originalTranscript;
    if (wasEdited) {
      state.consecutiveUnedited = 0;
    } else {
      state.consecutiveUnedited += 1;
    }

    vibrateHaptic(22);
    hideReviewCard();
    resetComposerTrackers("");

    state.voiceCount14d += 1;
    state.voicePromptsCompleted += 1;
    E.saveState(state);

    const routeInfo = E.resolveAudioOutputRoute(state.audioRoute);
    processTurn(finalText, "voice", routeInfo);
  }

  function sendTextPrompt() {
    const text = dom.composerInput.value.trim();
    if (!text) return;
    hideNudge();
    resetComposerTrackers("");
    const routeInfo = E.resolveAudioOutputRoute(state.audioRoute);
    processTurn(text, "text", routeInfo);
  }

  function processTurn(promptText, source, routeInfo) {
    messages.push({ role: "user", source: source, text: promptText });

    const replyText = E.generateAssistantReply(promptText);
    const assistantMsg = {
      role: "assistant",
      text: replyText,
      isVoiceTurn: source === "voice",
      routeInfo: routeInfo,
      showFeedback: source === "voice" && state.voicePromptsCompleted <= 3,
      feedbackChoice: null,
      feedbackReason: null,
    };
    messages.push(assistantMsg);

    const msgIdx = messages.length - 1;
    renderChatMessages();

    if (source === "voice" && routeInfo.isEarphone) {
      speakText(replyText, msgIdx);
    }
  }

  function speakText(text, msgIdx) {
    stopTts();
    if (!("speechSynthesis" in window)) return;

    const utter = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const enInVoice =
      voices.find((v) => /en-IN/i.test(v.lang)) ||
      voices.find((v) => /india/i.test(v.name)) ||
      voices.find((v) => /^en/i.test(v.lang));
    if (enInVoice) utter.voice = enInVoice;
    utter.lang = "en-IN";
    utter.rate = state.ttsRate || 1.25;

    tts.activeMsgIndex = msgIdx;
    tts.speaking = true;

    utter.onend = () => {
      tts.speaking = false;
      tts.activeMsgIndex = -1;
      renderChatMessages();
    };
    utter.onerror = () => {
      tts.speaking = false;
      tts.activeMsgIndex = -1;
      renderChatMessages();
    };

    window.speechSynthesis.speak(utter);
    renderChatMessages();
  }

  function stopTts() {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    tts.speaking = false;
    tts.activeMsgIndex = -1;
  }

  function renderChatMessages() {
    dom.chatScroll.innerHTML = "";
    if (messages.length === 0) {
      const welcome = document.createElement("div");
      welcome.className = "empty-welcome";
      welcome.innerHTML =
        '<div class="logo-circle">GPT</div>' +
        "<h2>How can I help you today?</h2>" +
        "<p>Type a message or hold the mic to speak in English or Hinglish. Slide up to lock hands-free.</p>";
      dom.chatScroll.appendChild(welcome);
      return;
    }

    messages.forEach((msg, idx) => {
      const row = document.createElement("div");
      row.className = "msg-row " + msg.role;

      if (msg.role === "assistant" && msg.isVoiceTurn) {
        const pillRow = document.createElement("div");
        pillRow.className = "output-pill-row";

        const isPlayingThis = tts.speaking && tts.activeMsgIndex === idx;
        const pill = document.createElement("button");
        pill.type = "button";
        pill.className =
          "output-pill" +
          (msg.routeInfo.isEarphone ? " is-earphones" : "") +
          (isPlayingThis ? " is-speaking" : "");

        if (msg.routeInfo.isEarphone) {
          pill.textContent = isPlayingThis
            ? `Earphones: Playing audio ${state.ttsRate}x · Pause`
            : `Earphones: Audio ready ${state.ttsRate}x · Play`;
        } else {
          pill.textContent = isPlayingThis
            ? "Speaker: Playing · Tap Mute"
            : "Speaker: Silent reply · Tap Listen";
        }

        pill.addEventListener("click", () => {
          if (isPlayingThis) {
            stopTts();
            renderChatMessages();
          } else {
            speakText(msg.text, idx);
          }
        });
        pillRow.appendChild(pill);

        const speedBtn = document.createElement("button");
        speedBtn.type = "button";
        speedBtn.className = "speed-chip";
        speedBtn.textContent = `${state.ttsRate}x`;
        speedBtn.title = "Change playback speed";
        speedBtn.addEventListener("click", () => {
          const rates = [1.0, 1.25, 1.5];
          state.ttsRate = rates[(rates.indexOf(state.ttsRate) + 1) % rates.length];
          E.saveState(state);
          if (isPlayingThis) speakText(msg.text, idx);
          else renderChatMessages();
        });
        pillRow.appendChild(speedBtn);
        row.appendChild(pillRow);
      }

      const bubble = document.createElement("div");
      bubble.className = "msg-bubble";
      bubble.textContent = msg.text;
      row.appendChild(bubble);

      if (msg.role === "user") {
        const meta = document.createElement("div");
        meta.className = "msg-meta-tag";
        meta.textContent = msg.source === "voice" ? "Voice note" : "Typed";
        row.appendChild(meta);
      }

      if (msg.role === "assistant" && msg.showFeedback) {
        row.appendChild(buildFeedbackCard(msg));
      }

      dom.chatScroll.appendChild(row);
    });

    dom.chatScroll.scrollTop = dom.chatScroll.scrollHeight;
  }

  function buildFeedbackCard(msg) {
    const card = document.createElement("div");
    card.className = "feedback-card";

    const top = document.createElement("div");
    top.className = "feedback-top";
    top.innerHTML = "<span>Caught your voice clearly?</span>";

    const actions = document.createElement("div");
    actions.className = "feedback-actions";

    const yesBtn = document.createElement("button");
    yesBtn.type = "button";
    yesBtn.className = "fb-btn" + (msg.feedbackChoice === "yes" ? " selected" : "");
    yesBtn.textContent = "Yes";
    yesBtn.addEventListener("click", () => {
      msg.feedbackChoice = "yes";
      msg.feedbackReason = null;
      renderChatMessages();
    });

    const noBtn = document.createElement("button");
    noBtn.type = "button";
    noBtn.className = "fb-btn" + (msg.feedbackChoice === "no" ? " selected" : "");
    noBtn.textContent = "No";
    noBtn.addEventListener("click", () => {
      msg.feedbackChoice = "no";
      renderChatMessages();
    });

    actions.appendChild(yesBtn);
    actions.appendChild(noBtn);
    top.appendChild(actions);
    card.appendChild(top);

    if (msg.feedbackChoice === "no") {
      const reasons = document.createElement("div");
      reasons.className = "reason-row";
      ["accent", "noise", "slow"].forEach((tag) => {
        const rBtn = document.createElement("button");
        rBtn.type = "button";
        rBtn.className = "reason-chip";
        rBtn.textContent = msg.feedbackReason === tag ? `${tag} (noted)` : tag;
        rBtn.addEventListener("click", () => {
          msg.feedbackReason = tag;
          renderChatMessages();
        });
        reasons.appendChild(rBtn);
      });
      card.appendChild(reasons);
    }

    return card;
  }

  function autoResizeComposer() {
    dom.composerInput.style.height = "auto";
    dom.composerInput.style.height = Math.min(92, dom.composerInput.scrollHeight) + "px";
  }

  function updateComposerButtons() {
    const hasText = dom.composerInput.value.trim().length > 0;
    dom.btnTextSend.classList.toggle("hidden", !hasText);
  }

  function syncUI() {
    const route = E.resolveAudioOutputRoute(state.audioRoute);
    dom.osAudioBadge.textContent = route.label;
    dom.osAudioBadge.classList.toggle("is-earphone", route.isEarphone);

    dom.asrModeSelect.value = state.asrMode;
    dom.demoSampleField.classList.toggle("hidden", state.asrMode === "live");
    dom.demoSampleSelect.value = state.demoSample;
    dom.audioRouteSelect.value = state.audioRoute;
    dom.ambientNoiseSelect.value = String(state.ambientDb);
    updateComposerButtons();
  }

    init();
  }

  global.mountSmartVoiceApp = mountSmartVoiceApp;

  if (typeof document !== "undefined" && document.getElementById("phoneFrame")) {
    mountSmartVoiceApp(document);
  }
})(window);
