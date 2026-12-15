(function () {
  "use strict";

  const DSP = window.GAE_DSP;
  const $ = (id) => document.getElementById(id);

  let audioCtx = null;
  let scriptNode = null;
  let mode = "none"; // "fx" | "music" | "none"
  let isPlaying = false;
  let isPaused = false;
  let bypassFx = false;

  const fxDsp = new DSP.AudioFxDsp(DSP.SR);
  const musicDsp = new DSP.MusicStudioDsp(DSP.SR);

  let mediaDuration = 0;
  let wavePeaks = [];
  let selStart = 0;
  let selEnd = 0;
  let sections = [];
  let activeSectionId = null;
  let selectionHistory = [];
  let savedGlobalFx = DSP.cloneFx(DSP.PRESETS["Default (Flat)"]);

  function setStatus(msg) {
    $("statusText").textContent = msg;
  }

  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    const m = Math.floor(sec / 60);
    const s = sec - m * 60;
    return String(m).padStart(2, "0") + ":" + s.toFixed(2).padStart(5, "0");
  }

  function ensureAudioCtx() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC({ sampleRate: DSP.SR });
      fxDsp.sr = audioCtx.sampleRate;
      musicDsp.sr = audioCtx.sampleRate;
      scriptNode = audioCtx.createScriptProcessor(1024, 0, 2);
      scriptNode.onaudioprocess = (ev) => {
        const outL = ev.outputBuffer.getChannelData(0);
        const outR = ev.outputBuffer.getChannelData(1);
        if (!isPlaying) {
          outL.fill(0); outR.fill(0);
          return;
        }
        if (mode === "fx") {
          fxDsp.processBlock(outL, outR, outL.length);
        } else if (mode === "music") {
          musicDsp.processBlock(outL, outR, outL.length);
        } else {
          outL.fill(0); outR.fill(0);
        }
      };
      scriptNode.connect(audioCtx.destination);
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
  }

  function setPlaybackActive(active) {
    if (window.AndroidBridge && typeof window.AndroidBridge.setPlaybackActive === "function") {
      window.AndroidBridge.setPlaybackActive(!!active);
    }
    if ("mediaSession" in navigator) {
      navigator.mediaSession.playbackState = active ? "playing" : "paused";
      if (active && !navigator.mediaSession.metadata) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: $("exportNameInput").value || "Generic Audio Editor",
          artist: "GAE Studio"
        });
        navigator.mediaSession.setActionHandler("play", () => {
          if (!isPlaying && fxDsp.pcmL.length > 0) { ensureAudioCtx(); isPlaying = true; isPaused = false; setPlaybackActive(true); }
        });
        navigator.mediaSession.setActionHandler("pause", () => {
          if (isPlaying) { isPlaying = false; isPaused = true; setPlaybackActive(false); }
        });
        navigator.mediaSession.setActionHandler("stop", () => {
          isPlaying = false; isPaused = false; setPlaybackActive(false);
        });
      }
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (isPlaying && audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  });

  fxDsp.onEnded = () => {
    isPlaying = false;
    isPaused = false;
    setPlaybackActive(false);
    fxDsp.playhead = 0;
    drawWaveform();
    updateTimeReadout();
    setStatus("Playback finished");
  };

  // --- Tabs ---
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-pane").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      $(btn.dataset.tab).classList.add("active");
      if (btn.dataset.tab === "audioTab") drawWaveform();
      if (btn.dataset.tab === "musicTab") drawPianoRoll();
    });
  });

  // --- Presets & FX UI Binding ---
  const presetSel = $("presetSelect");
  Object.keys(DSP.PRESETS).forEach((name) => {
    const opt = document.createElement("option");
    opt.value = name; opt.textContent = name;
    presetSel.appendChild(opt);
  });

  function readFxUi() {
    return {
      speed: parseFloat($("fx_speed").value),
      preservePitch: $("fx_preservePitch").checked,
      pitchSemitones: parseFloat($("fx_pitch").value),
      reverse: $("fx_reverse").checked,
      eq60: parseFloat($("fx_eq60").value),
      eq250: parseFloat($("fx_eq250").value),
      eq1k: parseFloat($("fx_eq1k").value),
      eq4k: parseFloat($("fx_eq4k").value),
      eq12k: parseFloat($("fx_eq12k").value),
      bassBoost: parseFloat($("fx_bass").value),
      trebleBoost: parseFloat($("fx_treble").value),
      highPassHz: parseFloat($("fx_hp").value),
      lowPassHz: parseFloat($("fx_lp").value),
      reverbPct: parseFloat($("fx_rev").value),
      reverbRoom: $("fx_room").value,
      echoDecayPct: parseFloat($("fx_echo").value),
      echoDelayMs: parseFloat($("fx_echoMs").value),
      enable8D: $("fx_8d").checked,
      rate8DHz: parseFloat($("fx_8dHz").value),
      enableChorus: $("fx_chorus").checked,
      enableFlanger: $("fx_flanger").checked,
      flangerDepth: 4.0,
      enablePhaser: $("fx_phaser").checked,
      phaserSpeed: 0.5,
      enableVibrato: $("fx_vibrato").checked,
      vibratoFreq: 5.0,
      vibratoDepth: 0.5,
      chiptuneMode: $("fx_chip").value,
      enableTremolo: $("fx_tremolo").checked,
      tremoloFreq: 8.0,
      tremoloDepth: 0.6,
      freqShiftHz: parseFloat($("fx_freqShift").value),
      gainDb: parseFloat($("fx_gain").value),
      compressorMode: $("fx_comp").value,
      denoiseDb: parseFloat($("fx_denoise").value),
      distortionPct: parseFloat($("fx_dist").value),
      stereoWidthPct: parseFloat($("fx_width").value),
      fadeInSec: parseFloat($("fx_fadeIn").value),
      fadeOutSec: parseFloat($("fx_fadeOut").value),
      normalizeLoudness: $("fx_norm").checked,
      vocalRemover: $("fx_vocal").checked
    };
  }

  function writeFxUi(fx) {
    $("fx_speed").value = fx.speed;
    $("fx_preservePitch").checked = fx.preservePitch;
    $("fx_pitch").value = fx.pitchSemitones;
    $("fx_reverse").checked = fx.reverse;
    $("fx_eq60").value = fx.eq60;
    $("fx_eq250").value = fx.eq250;
    $("fx_eq1k").value = fx.eq1k;
    $("fx_eq4k").value = fx.eq4k;
    $("fx_eq12k").value = fx.eq12k;
    $("fx_bass").value = fx.bassBoost;
    $("fx_treble").value = fx.trebleBoost;
    $("fx_hp").value = fx.highPassHz;
    $("fx_lp").value = fx.lowPassHz;
    $("fx_rev").value = fx.reverbPct;
    $("fx_room").value = fx.reverbRoom;
    $("fx_echo").value = fx.echoDecayPct;
    $("fx_echoMs").value = fx.echoDelayMs;
    $("fx_8d").checked = fx.enable8D;
    $("fx_8dHz").value = fx.rate8DHz;
    $("fx_chorus").checked = fx.enableChorus;
    $("fx_flanger").checked = fx.enableFlanger;
    $("fx_phaser").checked = fx.enablePhaser;
    $("fx_vibrato").checked = fx.enableVibrato;
    $("fx_chip").value = fx.chiptuneMode;
    $("fx_tremolo").checked = fx.enableTremolo;
    $("fx_freqShift").value = fx.freqShiftHz;
    $("fx_gain").value = fx.gainDb;
    $("fx_comp").value = fx.compressorMode;
    $("fx_denoise").value = fx.denoiseDb;
    $("fx_dist").value = fx.distortionPct;
    $("fx_width").value = fx.stereoWidthPct;
    $("fx_fadeIn").value = fx.fadeInSec;
    $("fx_fadeOut").value = fx.fadeOutSec;
    $("fx_norm").checked = fx.normalizeLoudness;
    $("fx_vocal").checked = fx.vocalRemover;
    updateFxReadouts();
  }

  function updateFxReadouts() {
    $("val_speed").textContent = parseFloat($("fx_speed").value).toFixed(2) + "x";
    $("val_pitch").textContent = parseFloat($("fx_pitch").value).toFixed(1) + " st";
    const g = parseFloat($("fx_gain").value);
    $("val_gain").textContent = (g >= 0 ? "+" : "") + g.toFixed(1) + " dB";
    $("val_dist").textContent = $("fx_dist").value + "%";
    $("val_width").textContent = $("fx_width").value + "%";
    $("val_denoise").textContent = $("fx_denoise").value + " dB";
    $("val_fadeIn").textContent = parseFloat($("fx_fadeIn").value).toFixed(1) + " s";
    $("val_fadeOut").textContent = parseFloat($("fx_fadeOut").value).toFixed(1) + " s";
    $("val_eq60").textContent = parseFloat($("fx_eq60").value).toFixed(1) + " dB";
    $("val_eq250").textContent = parseFloat($("fx_eq250").value).toFixed(1) + " dB";
    $("val_eq1k").textContent = parseFloat($("fx_eq1k").value).toFixed(1) + " dB";
    $("val_eq4k").textContent = parseFloat($("fx_eq4k").value).toFixed(1) + " dB";
    $("val_eq12k").textContent = parseFloat($("fx_eq12k").value).toFixed(1) + " dB";
    $("val_bass").textContent = "+" + parseFloat($("fx_bass").value).toFixed(1) + " dB";
    const tb = parseFloat($("fx_treble").value);
    $("val_treble").textContent = (tb >= 0 ? "+" : "") + tb.toFixed(1) + " dB";
    const hp = parseFloat($("fx_hp").value);
    $("val_hp").textContent = hp <= 21 ? "Off" : hp + " Hz";
    const lp = parseFloat($("fx_lp").value);
    $("val_lp").textContent = lp >= 19999 ? "Off" : lp + " Hz";
    $("val_rev").textContent = $("fx_rev").value + "%";
    $("val_echo").textContent = $("fx_echo").value + "%";
    $("val_echoMs").textContent = $("fx_echoMs").value + "ms";
    $("val_8dHz").textContent = parseFloat($("fx_8dHz").value).toFixed(2) + "Hz";
    $("val_freqShift").textContent = $("fx_freqShift").value + " Hz";
    $("volVal").textContent = Math.round(parseFloat($("volSlider").value) * 100) + "%";
  }

  function isEditingFxSec() {
    if (!activeSectionId) return false;
    const sec = sections.find((s) => s.id === activeSectionId);
    return sec && sec.action === "fx";
  }

  function pushLiveFxState() {
    updateFxReadouts();
    if (isPlaying && bypassFx) {
      bypassFx = false;
      setStatus("Playing live FX");
    }
    const uiFx = readFxUi();
    if (isEditingFxSec()) {
      const sec = sections.find((s) => s.id === activeSectionId);
      if (sec) sec.fx = uiFx;
    } else {
      savedGlobalFx = uiFx;
    }

    fxDsp.state = {
      globalFx: DSP.cloneFx(savedGlobalFx),
      sections: sections.map((s) => ({ ...s, fx: DSP.cloneFx(s.fx) })),
      keepUntouchedClean: $("keepUntouchedCleanCheck").checked,
      bypassFx,
      loop: $("loopCheck").checked,
      masterVolume: parseFloat($("volSlider").value),
      rangeStartSec: selStart,
      rangeEndSec: selEnd,
      restrictToRange: false
    };
  }

  document.querySelectorAll("#audioTab input, #audioTab select").forEach((el) => {
    if (el.id === "audioFileInput" || el.id === "presetSelect" || el.id === "exportNameInput") return;
    el.addEventListener("input", pushLiveFxState);
    el.addEventListener("change", pushLiveFxState);
  });

  presetSel.addEventListener("change", () => {
    const p = DSP.PRESETS[presetSel.value];
    if (p) {
      writeFxUi(p);
      pushLiveFxState();
    }
  });

  $("resetFxBtn").addEventListener("click", () => {
    presetSel.value = "Default (Flat)";
    writeFxUi(DSP.PRESETS["Default (Flat)"]);
    pushLiveFxState();
  });

  document.querySelectorAll(".speed-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      $("fx_speed").value = btn.dataset.speed;
      pushLiveFxState();
    });
  });

  // --- Audio Loading & Demo Loop ---
  function loadDecodedBuffer(left, right, sr, label) {
    fxDsp.sr = sr;
    fxDsp.loadPcm(left, right);
    mediaDuration = left.length / sr;
    selStart = 0;
    selEnd = mediaDuration;
    sections = [];
    activeSectionId = null;
    selectionHistory = [];

    // Downsample waveform peaks to 240 bars (lightweight for Android Go)
    const bars = 240;
    wavePeaks = new Float32Array(bars);
    const step = Math.max(1, Math.floor(left.length / bars));
    for (let b = 0; b < bars; b++) {
      let mx = 0;
      const start = b * step;
      const end = Math.min(left.length, start + step);
      for (let i = start; i < end; i += 4) {
        const v = Math.max(Math.abs(left[i]), Math.abs(right[i]));
        if (v > mx) mx = v;
      }
      wavePeaks[b] = mx;
    }

    $("mediaInfoText").textContent = `${label} | ${sr} Hz | ${fmtTime(mediaDuration)}`;
    refreshSectionsUi();
    drawWaveform();
    updateTimeReadout();
    pushLiveFxState();
    setStatus("Loaded: " + label);
  }

  $("audioFileInput").addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      setStatus("Decoding " + file.name + "...");
      ensureAudioCtx();
      const arr = await file.arrayBuffer();
      const decoded = await audioCtx.decodeAudioData(arr);
      const L = decoded.getChannelData(0);
      const R = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : L;
      const base = file.name.replace(/\.[^.]+$/, "");
      $("exportNameInput").value = base + "_edited";
      loadDecodedBuffer(new Float32Array(L), new Float32Array(R), decoded.sampleRate, file.name);
    } catch (err) {
      setStatus("Decode error: " + (err.message || err));
    }
  });

  $("loadDemoBtn").addEventListener("click", () => {
    ensureAudioCtx();
    const sr = audioCtx.sampleRate;
    const dur = 8.0;
    const len = Math.floor(sr * dur);
    const L = new Float32Array(len);
    const R = new Float32Array(len);
    const notes = [220, 261.63, 329.63, 392, 220, 293.66, 349.23, 440];
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const idx = Math.floor(t * 2) % notes.length;
      const f = notes[idx];
      const beat = (t * 2) % 1;
      const env = Math.exp(-beat * 3.5);
      const kick = Math.sin(2 * Math.PI * (50 + 110 * Math.exp(-beat * 28)) * beat) * Math.exp(-beat * 12) * 0.45;
      const s = ((2 * ((t * f) % 1) - 1) * 0.25 + Math.sin(2 * Math.PI * f * 0.5 * t) * 0.2) * env + kick;
      L[i] = Math.tanh(s);
      R[i] = Math.tanh(s * 0.96);
    }
    $("exportNameInput").value = "demo_loop_edited";
    loadDecodedBuffer(L, R, sr, "Demo Synth Loop");
  });

  // --- Waveform Canvas & Touch Drag ---
  const waveCanvas = $("waveCanvas");
  let waveDrag = "none";

  function drawWaveform() {
    const rect = waveCanvas.parentElement.getBoundingClientRect();
    const w = Math.max(200, Math.floor(rect.width));
    const h = 112;
    if (waveCanvas.width !== w) waveCanvas.width = w;
    if (waveCanvas.height !== h) waveCanvas.height = h;
    const ctx = waveCanvas.getContext("2d");
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = "#3a3a40";
    ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();

    if (mediaDuration <= 0 || wavePeaks.length === 0) return;

    const sX = (selStart / mediaDuration) * w;
    const eX = (selEnd / mediaDuration) * w;

    // Selection shading
    ctx.fillStyle = "rgba(212, 136, 42, 0.12)";
    ctx.fillRect(sX, 0, Math.max(2, eX - sX), h);

    // Sections overlay
    sections.forEach((sec) => {
      const x1 = (sec.startSec / mediaDuration) * w;
      const x2 = (sec.endSec / mediaDuration) * w;
      ctx.fillStyle = sec.action === "cut" ? "rgba(220,60,60,0.28)" :
                      sec.action === "mute" ? "rgba(120,120,130,0.32)" :
                      sec.action === "loop2" ? "rgba(80,170,220,0.25)" :
                      "rgba(212,136,42,0.28)";
      ctx.fillRect(x1, 0, Math.max(2, x2 - x1), 16);
    });

    // Peak bars
    const bw = w / wavePeaks.length;
    for (let i = 0; i < wavePeaks.length; i++) {
      const x = i * bw;
      const bh = Math.max(2, wavePeaks[i] * (h - 14));
      const inSel = x >= sX && x <= eX;
      ctx.fillStyle = inSel ? "#d4882a" : "#666670";
      ctx.fillRect(x, (h - bh) / 2, Math.max(1, bw - 1), bh);
    }

    // Trim handles
    ctx.fillStyle = "#e2993d";
    ctx.fillRect(sX - 1, 0, 3, h);
    ctx.fillRect(eX - 1, 0, 3, h);

    // Playhead
    const pSec = fxDsp.playhead / fxDsp.sr;
    const pX = (pSec / mediaDuration) * w;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(pX, 0); ctx.lineTo(pX, h); ctx.stroke();
    ctx.lineWidth = 1;
  }

  function pointerToSec(clientX) {
    const r = waveCanvas.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - r.left) / Math.max(1, r.width))) * mediaDuration;
  }

  waveCanvas.addEventListener("pointerdown", (e) => {
    if (mediaDuration <= 0) return;
    const r = waveCanvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const sX = (selStart / mediaDuration) * r.width;
    const eX = (selEnd / mediaDuration) * r.width;
    if (Math.abs(x - sX) <= 18) waveDrag = "start";
    else if (Math.abs(x - eX) <= 18) waveDrag = "end";
    else {
      waveDrag = "seek";
      fxDsp.playhead = pointerToSec(e.clientX) * fxDsp.sr;
      drawWaveform();
      updateTimeReadout();
    }
    waveCanvas.setPointerCapture(e.pointerId);
  });

  waveCanvas.addEventListener("pointermove", (e) => {
    if (waveDrag === "none" || mediaDuration <= 0) return;
    const t = pointerToSec(e.clientX);
    if (waveDrag === "start") selStart = Math.min(t, Math.max(0, selEnd - 0.1));
    else if (waveDrag === "end") selEnd = Math.max(t, Math.min(mediaDuration, selStart + 0.1));
    else if (waveDrag === "seek") {
      fxDsp.playhead = t * fxDsp.sr;
      updateTimeReadout();
    }
    drawWaveform();
  });

  waveCanvas.addEventListener("pointerup", () => {
    if (waveDrag === "start" || waveDrag === "end") {
      selectionHistory.unshift({ startSec: selStart, endSec: selEnd });
      if (selectionHistory.length > 20) selectionHistory.pop();
      refreshSectionsUi();
      pushLiveFxState();
    }
    waveDrag = "none";
  });

  // --- Transport ---
  $("playOrigBtn").addEventListener("click", () => {
    if (fxDsp.pcmL.length === 0) return;
    ensureAudioCtx();
    bypassFx = true;
    mode = "fx";
    isPlaying = true;
    isPaused = false;
    setPlaybackActive(true);
    pushLiveFxState();
    setStatus("Playing Original");
  });

  $("playFxBtn").addEventListener("click", () => {
    if (fxDsp.pcmL.length === 0) return;
    ensureAudioCtx();
    bypassFx = false;
    mode = "fx";
    isPlaying = true;
    isPaused = false;
    setPlaybackActive(true);
    pushLiveFxState();
    setStatus("Playing live FX");
  });

  $("pauseBtn").addEventListener("click", () => {
    if (isPlaying) { isPlaying = false; isPaused = true; setPlaybackActive(false); setStatus("Paused"); }
    else if (isPaused) { ensureAudioCtx(); isPlaying = true; isPaused = false; setPlaybackActive(true); setStatus("Resumed"); }
  });

  $("stopBtn").addEventListener("click", () => {
    isPlaying = false;
    isPaused = false;
    setPlaybackActive(false);
    if (mode === "fx") fxDsp.playhead = 0;
    drawWaveform();
    updateTimeReadout();
    setStatus("Stopped");
  });

  function updateTimeReadout() {
    const cur = fxDsp.pcmL.length ? fxDsp.playhead / fxDsp.sr : 0;
    $("timeReadout").textContent = `${fmtTime(cur)} / ${fmtTime(mediaDuration)}`;
  }

  // --- Sections & History ---
  function addSection(action) {
    if (mediaDuration <= 0.1 || selEnd - selStart < 0.05) return;
    if (!isEditingFxSec()) savedGlobalFx = readFxUi();
    const id = Date.now() + Math.random();
    const sec = { id, startSec: selStart, endSec: selEnd, action, fx: DSP.cloneFx(savedGlobalFx) };
    sections.push(sec);
    sections.sort((a, b) => a.startSec - b.startSec);
    activeSectionId = action === "fx" ? id : null;
    if (action !== "fx") writeFxUi(savedGlobalFx);
    refreshSectionsUi();
    pushLiveFxState();
    drawWaveform();
  }

  $("addSecFxBtn").addEventListener("click", () => addSection("fx"));
  $("addSecMuteBtn").addEventListener("click", () => addSection("mute"));
  $("addSecCutBtn").addEventListener("click", () => addSection("cut"));
  $("addSecLoopBtn").addEventListener("click", () => addSection("loop2"));
  $("wholeTrackBtn").addEventListener("click", () => {
    if (isEditingFxSec()) writeFxUi(savedGlobalFx);
    activeSectionId = null;
    refreshSectionsUi();
    pushLiveFxState();
  });
  $("clearSecBtn").addEventListener("click", () => {
    if (isEditingFxSec()) writeFxUi(savedGlobalFx);
    sections = [];
    activeSectionId = null;
    refreshSectionsUi();
    pushLiveFxState();
    drawWaveform();
  });

  function refreshSectionsUi() {
    $("wholeTrackBtn").style.display = activeSectionId ? "inline-block" : "none";
    $("sectionModeBadge").textContent = activeSectionId ? "Editing Section" : "Whole Track";

    const sBox = $("sectionsList");
    sBox.innerHTML = "";
    if (sections.length === 0) {
      sBox.innerHTML = `<div class="mono" style="padding:4px;">No saved sections.</div>`;
    } else {
      sections.forEach((sec) => {
        const div = document.createElement("div");
        div.className = "list-item" + (sec.id === activeSectionId ? " active" : "");
        div.innerHTML = `<span>${sec.action.toUpperCase()} ${fmtTime(sec.startSec)}-${fmtTime(sec.endSec)}</span><span>Tap to edit</span>`;
        div.addEventListener("click", () => {
          if (!isEditingFxSec() && sec.action === "fx") savedGlobalFx = readFxUi();
          activeSectionId = sec.id;
          selStart = sec.startSec; selEnd = sec.endSec;
          if (sec.action === "fx") writeFxUi(sec.fx);
          else writeFxUi(savedGlobalFx);
          refreshSectionsUi();
          drawWaveform();
          pushLiveFxState();
        });
        sBox.appendChild(div);
      });
    }

    const hBox = $("historyList");
    hBox.innerHTML = "";
    if (selectionHistory.length === 0) {
      hBox.innerHTML = `<div class="mono" style="padding:4px;">Drag handles above to save selections here.</div>`;
    } else {
      selectionHistory.forEach((h) => {
        const div = document.createElement("div");
        div.className = "list-item";
        div.textContent = `Range ${fmtTime(h.startSec)} - ${fmtTime(h.endSec)}`;
        div.addEventListener("click", () => {
          if (isEditingFxSec()) writeFxUi(savedGlobalFx);
          activeSectionId = null;
          selStart = h.startSec; selEnd = h.endSec;
          refreshSectionsUi();
          drawWaveform();
          pushLiveFxState();
        });
        hBox.appendChild(div);
      });
    }
  }

  // --- Offline WAV Export (Browser + Native Android Bridge) ---
  function saveBlobOrBridge(blob, fileName) {
    if (window.AndroidBridge && typeof window.AndroidBridge.saveWavFile === "function") {
      const reader = new FileReader();
      reader.onloadend = () => {
        const b64 = String(reader.result || "").split(",")[1] || "";
        window.AndroidBridge.saveWavFile(fileName, b64);
        setStatus("Saved to Downloads/" + fileName);
      };
      reader.readAsDataURL(blob);
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    setStatus("Downloaded " + fileName);
  }

  function exportEditedWav() {
    if (fxDsp.pcmL.length === 0) { setStatus("Load audio first"); return; }
    setStatus("Rendering WAV...");
    const offDsp = new DSP.AudioFxDsp(fxDsp.sr);
    offDsp.loadPcm(fxDsp.pcmL, fxDsp.pcmR);
    offDsp.state = {
      globalFx: DSP.cloneFx(savedGlobalFx),
      sections: sections.map((s) => ({ ...s, fx: DSP.cloneFx(s.fx) })),
      keepUntouchedClean: $("keepUntouchedCleanCheck").checked,
      bypassFx: false,
      loop: false,
      masterVolume: parseFloat($("volSlider").value),
      rangeStartSec: selStart,
      rangeEndSec: selEnd,
      restrictToRange: false
    };
    const speed = Math.max(0.25, offDsp.state.globalFx.speed || 1);
    const maxOutFrames = Math.ceil((fxDsp.pcmL.length / speed) * 1.35) + fxDsp.sr;
    const chunksL = [], chunksR = [];
    let ended = false;
    offDsp.onEnded = () => { ended = true; };
    const bL = new Float32Array(1024), bR = new Float32Array(1024);
    let total = 0;
    while (!ended && total < maxOutFrames) {
      offDsp.processBlock(bL, bR, 1024);
      chunksL.push(new Float32Array(bL));
      chunksR.push(new Float32Array(bR));
      total += 1024;
    }
    const outL = new Float32Array(total), outR = new Float32Array(total);
    let off = 0;
    for (let i = 0; i < chunksL.length; i++) {
      outL.set(chunksL[i], off); outR.set(chunksR[i], off);
      off += chunksL[i].length;
    }
    const wav = DSP.encodeWav16(outL, outR, offDsp.sr);
    const name = ($("exportNameInput").value.trim() || "edited_audio") + ".wav";
    saveBlobOrBridge(wav, name);
  }

  $("exportWavBtn").addEventListener("click", exportEditedWav);
  $("quickExportBtn").addEventListener("click", exportEditedWav);

  // --- Music Studio UI ---
  const pianoCanvas = $("pianoCanvas");
  const MIN_MIDI = 48, MAX_MIDI = 76;

  function syncMusicControlsFromProject() {
    const p = musicDsp.proj;
    $("mBpm").value = p.bpm; $("mBpmVal").textContent = p.bpm;
    $("mWave").value = p.wave;
    $("mCutoff").value = p.cutoff; $("mCutoffVal").textContent = p.cutoff + "Hz";
    $("mDrive").value = p.drive; $("mDriveVal").textContent = Math.round(p.drive * 100) + "%";
    $("mDelay").value = p.dly; $("mDelayVal").textContent = Math.round(p.dly * 100) + "%";
    $("mAtt").value = p.att; $("mAttVal").textContent = Math.round(p.att * 1000) + "ms";
    $("mRel").value = p.rel; $("mRelVal").textContent = Math.round(p.rel * 1000) + "ms";
    buildDrumGrid();
    drawPianoRoll();
  }

  function buildDrumGrid() {
    const c = $("drumGridContainer");
    c.innerHTML = "";
    const pat = musicDsp.proj.pats[musicDsp.patIdx];
    const curS = musicDsp.running ? Math.floor(musicDsp.curStep) : -1;
    for (let r = 0; r < 12; r++) {
      const row = document.createElement("div");
      row.className = "drum-row";
      const lbl = document.createElement("div");
      lbl.className = "drum-lbl";
      lbl.textContent = DSP.DRUM_NAMES[r];
      lbl.addEventListener("click", () => { ensureAudioCtx(); mode = "music"; isPlaying = true; musicDsp.triggerDrum(r, 0.9); });
      row.appendChild(lbl);
      for (let s = 0; s < 16; s++) {
        const cell = document.createElement("div");
        cell.className = "step-cell" + (Math.floor(s / 4) % 2 === 1 ? " beat-alt" : "") + (pat[r][s] > 0.05 ? " on" : "") + (s === curS ? " playhead" : "");
        cell.dataset.r = r; cell.dataset.s = s;
        cell.addEventListener("click", () => {
          pat[r][s] = pat[r][s] > 0.05 ? 0 : 0.9;
          cell.classList.toggle("on", pat[r][s] > 0.05);
          if (pat[r][s] > 0.05) {
            ensureAudioCtx(); mode = "music"; isPlaying = true; musicDsp.triggerDrum(r, 0.9);
          }
        });
        row.appendChild(cell);
      }
      c.appendChild(row);
    }
  }

  function drawPianoRoll() {
    const w = pianoCanvas.width, h = pianoCanvas.height;
    const ctx = pianoCanvas.getContext("2d");
    ctx.clearRect(0, 0, w, h);
    const rows = MAX_MIDI - MIN_MIDI + 1;
    const rowH = h / rows, colW = w / 16;
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = r % 2 === 0 ? "#1a1a1d" : "#151518";
      ctx.fillRect(0, r * rowH, w, rowH);
    }
    ctx.strokeStyle = "#2d2d33";
    for (let s = 0; s <= 16; s++) {
      ctx.beginPath(); ctx.moveTo(s * colW, 0); ctx.lineTo(s * colW, h); ctx.stroke();
    }
    const notes = musicDsp.proj.trackNotes[musicDsp.patIdx] || [];
    notes.forEach((n) => {
      if (n.midi < MIN_MIDI || n.midi > MAX_MIDI) return;
      const r = MAX_MIDI - n.midi;
      ctx.fillStyle = "#d4882a";
      ctx.fillRect(n.step * colW + 1, r * rowH + 1, Math.max(8, n.dur * colW - 2), rowH - 2);
    });
    if (musicDsp.running) {
      const px = (musicDsp.curStep / 16) * w;
      ctx.strokeStyle = "#ffffff";
      ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke();
    }
  }

  pianoCanvas.addEventListener("pointerdown", (e) => {
    const r = pianoCanvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / Math.max(1, r.width)) * pianoCanvas.width;
    const y = ((e.clientY - r.top) / Math.max(1, r.height)) * pianoCanvas.height;
    const step = Math.max(0, Math.min(15, Math.floor((x / pianoCanvas.width) * 16)));
    const rows = MAX_MIDI - MIN_MIDI + 1;
    const midi = Math.max(MIN_MIDI, Math.min(MAX_MIDI, MAX_MIDI - Math.floor((y / pianoCanvas.height) * rows)));
    const notes = musicDsp.proj.trackNotes[musicDsp.patIdx];
    const idx = notes.findIndex((n) => n.midi === midi && step >= n.step && step < n.step + n.dur);
    if (idx >= 0) {
      notes.splice(idx, 1);
    } else {
      notes.push({ step, dur: 1.5, midi, vel: 0.85 });
      ensureAudioCtx();
      mode = "music"; isPlaying = true;
      musicDsp.triggerNote(midi, 0.3, 0.85);
    }
    drawPianoRoll();
  });

  $("mPlayBtn").addEventListener("click", () => {
    ensureAudioCtx();
    mode = "music";
    isPlaying = true;
    setPlaybackActive(true);
    musicDsp.curStep = 0;
    musicDsp.running = true;
    musicDsp.triggerStep(0);
    setStatus("Music Studio playing live");
  });
  $("mStopBtn").addEventListener("click", () => {
    musicDsp.running = false;
    isPlaying = false;
    setPlaybackActive(false);
    drawPianoRoll();
    buildDrumGrid();
    setStatus("Stopped");
  });
  $("mLoadTemplateBtn").addEventListener("click", () => {
    musicDsp.proj = DSP.createMusicTemplate($("mTemplateSelect").value);
    syncMusicControlsFromProject();
    setStatus("Loaded template: " + $("mTemplateSelect").value);
  });
  document.querySelectorAll(".pat-btn").forEach((b) => {
    b.addEventListener("click", () => {
      document.querySelectorAll(".pat-btn").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      musicDsp.patIdx = parseInt(b.dataset.pat, 10) || 0;
      buildDrumGrid();
      drawPianoRoll();
    });
  });
  ["mBpm", "mWave", "mCutoff", "mDrive", "mDelay", "mAtt", "mRel"].forEach((id) => {
    $(id).addEventListener("input", () => {
      const p = musicDsp.proj;
      p.bpm = parseFloat($("mBpm").value); $("mBpmVal").textContent = p.bpm;
      p.wave = $("mWave").value;
      p.cutoff = parseFloat($("mCutoff").value); $("mCutoffVal").textContent = p.cutoff + "Hz";
      p.drive = parseFloat($("mDrive").value); $("mDriveVal").textContent = Math.round(p.drive * 100) + "%";
      p.dly = parseFloat($("mDelay").value); $("mDelayVal").textContent = Math.round(p.dly * 100) + "%";
      p.att = parseFloat($("mAtt").value); $("mAttVal").textContent = Math.round(p.att * 1000) + "ms";
      p.rel = parseFloat($("mRel").value); $("mRelVal").textContent = Math.round(p.rel * 1000) + "ms";
    });
  });
  $("mClearNotesBtn").addEventListener("click", () => { musicDsp.proj.trackNotes[musicDsp.patIdx] = []; drawPianoRoll(); });
  $("mClearDrumsBtn").addEventListener("click", () => {
    musicDsp.proj.pats[musicDsp.patIdx].forEach((row) => row.fill(0));
    buildDrumGrid();
  });
  $("mExportWavBtn").addEventListener("click", () => {
    const off = new DSP.MusicStudioDsp(DSP.SR);
    off.proj = JSON.parse(JSON.stringify(musicDsp.proj));
    off.patIdx = musicDsp.patIdx;
    off.running = true;
    off.curStep = 0;
    off.triggerStep(0);
    const barSec = (60 / off.proj.bpm) * 4;
    const total = Math.ceil((barSec + 0.5) * DSP.SR);
    const outL = new Float32Array(total), outR = new Float32Array(total);
    const bL = new Float32Array(1024), bR = new Float32Array(1024);
    for (let pos = 0; pos < total; pos += 1024) {
      const n = Math.min(1024, total - pos);
      off.processBlock(bL, bR, n);
      outL.set(bL.subarray(0, n), pos);
      outR.set(bR.subarray(0, n), pos);
    }
    saveBlobOrBridge(DSP.encodeWav16(outL, outR, DSP.SR), `music_p${musicDsp.patIdx + 1}.wav`);
  });

  // --- Link Downloader (1800+ supported sites) ---
  const COBALT_ENDPOINTS = [
    "https://api.cobalt.tools/",
    "https://cobalt-api.kwiatekmiki.com/",
    "https://cobalt.api.timelessnesses.me/"
  ];

  $("dlPasteBtn").addEventListener("click", async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (txt) $("dlUrlInput").value = txt.trim();
    } catch {
      $("dlStatusText").textContent = "Tap the URL box and paste manually.";
    }
  });

  $("dlGoBtn").addEventListener("click", async () => {
    const rawUrl = $("dlUrlInput").value.trim();
    if (!rawUrl) { $("dlStatusText").textContent = "Paste a URL first."; return; }
    const fmt = $("dlFormatSelect").value;
    const qual = $("dlQualitySelect").value;
    const customApi = $("dlApiInput").value.trim();
    const resRow = $("dlResultRow");
    resRow.style.display = "none";

    // Direct media link passthrough
    if (/\.(mp4|mp3|wav|m4a|ogg|webm|flac)(\?|$)/i.test(rawUrl)) {
      const fname = rawUrl.split("/").pop().split("?")[0] || (fmt === "audio" ? "audio.mp3" : "video.mp4");
      triggerMobileDownload(rawUrl, fname);
      return;
    }

    const endpoints = customApi ? [customApi, ...COBALT_ENDPOINTS] : COBALT_ENDPOINTS;
    $("dlStatusText").textContent = "Resolving download link...";
    setStatus("Resolving link...");

    const payload = {
      url: rawUrl,
      videoQuality: qual,
      audioFormat: "mp3",
      downloadMode: fmt === "audio" ? "audio" : "auto"
    };

    for (const ep of endpoints) {
      try {
        const resp = await fetch(ep, {
          method: "POST",
          headers: { "Accept": "application/json", "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        if (!resp.ok) continue;
        const data = await resp.json();
        const dlUrl = data && (data.url || (Array.isArray(data.picker) && data.picker[0] && data.picker[0].url));
        if (dlUrl) {
          const fname = (data.filename || ("gae_download." + (fmt === "audio" ? "mp3" : "mp4")));
          triggerMobileDownload(dlUrl, fname);
          return;
        }
      } catch {
        // try next endpoint
      }
    }

    $("dlStatusText").textContent = "Could not resolve via public APIs (try entering a custom Cobalt/yt-dlp API URL or use the Windows app).";
    setStatus("Download resolve failed");
  });

  function triggerMobileDownload(url, fileName) {
    $("dlStatusText").textContent = "Ready: " + fileName;
    const a = $("dlDirectLink");
    a.href = url;
    a.download = fileName;
    $("dlResultRow").style.display = "flex";
    if (window.AndroidBridge && typeof window.AndroidBridge.downloadUrlToDownloads === "function") {
      window.AndroidBridge.downloadUrlToDownloads(url, fileName);
      setStatus("Downloading to Downloads/GenericAudioEditor/" + fileName);
    } else {
      window.open(url, "_blank", "noopener");
      setStatus("Opened download link");
    }
  }

  $("copyTermuxBtn").addEventListener("click", async () => {
    const cmd = $("termuxCmdInput").value;
    try {
      await navigator.clipboard.writeText(cmd);
      $("copyTermuxBtn").textContent = "Copied";
      setTimeout(() => { $("copyTermuxBtn").textContent = "Copy Command"; }, 1800);
    } catch {
      $("termuxCmdInput").select();
    }
  });

  // --- Preferences & PWA ---
  $("themeSelect").addEventListener("change", (e) => {
    document.body.className = e.target.value === "dark" ? "" : "theme-" + e.target.value;
    localStorage.setItem("gae_theme", e.target.value);
  });
  $("radiusSlider").addEventListener("input", (e) => {
    document.documentElement.style.setProperty("--radius", e.target.value + "px");
    $("radiusVal").textContent = e.target.value + "px";
  });
  const savedTheme = localStorage.getItem("gae_theme");
  if (savedTheme) {
    $("themeSelect").value = savedTheme;
    document.body.className = savedTheme === "dark" ? "" : "theme-" + savedTheme;
  }

  let deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    $("installPwaBtn").style.display = "inline-block";
  });
  $("installPwaBtn").addEventListener("click", async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    $("installPwaBtn").style.display = "none";
  });

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  // UI animation loop (lightweight 20fps for Android Go battery/CPU)
  setInterval(() => {
    if (!isPlaying) return;
    if (mode === "fx") { drawWaveform(); updateTimeReadout(); }
    else if (mode === "music") { drawPianoRoll(); }
  }, 55);

  window.addEventListener("resize", () => { drawWaveform(); });
  $("deviceBadge").textContent = window.AndroidBridge ? "Android APK" : (window.innerWidth >= 768 ? "Tablet Web" : "Mobile Web");

  updateFxReadouts();
  refreshSectionsUi();
  syncMusicControlsFromProject();
})();
