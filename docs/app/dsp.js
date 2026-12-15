// Lightweight Real-Time Audio FX + Polyphonic Music DSP Engine (Android / Android Go / Tablet / Desktop Browser)
(function (global) {
  "use strict";

  const SR = 44100;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function defaultFx() {
    return {
      speed: 1.0,
      preservePitch: false,
      pitchSemitones: 0.0,
      reverse: false,
      eq60: 0, eq250: 0, eq1k: 0, eq4k: 0, eq12k: 0,
      bassBoost: 0, trebleBoost: 0,
      highPassHz: 20, lowPassHz: 20000,
      reverbPct: 0, reverbRoom: "Hall",
      echoDecayPct: 0, echoDelayMs: 250,
      enable8D: false, rate8DHz: 0.15,
      enableChorus: false,
      enableFlanger: false, flangerDepth: 4.0,
      enablePhaser: false, phaserSpeed: 0.5,
      enableVibrato: false, vibratoFreq: 5.0, vibratoDepth: 0.5,
      chiptuneMode: "Off",
      enableTremolo: false, tremoloFreq: 8.0, tremoloDepth: 0.6,
      freqShiftHz: 0,
      gainDb: 0,
      compressorMode: "Off",
      denoiseDb: 0,
      distortionPct: 0,
      stereoWidthPct: 100,
      fadeInSec: 0,
      fadeOutSec: 0,
      normalizeLoudness: false,
      vocalRemover: false
    };
  }

  function cloneFx(fx) {
    return Object.assign({}, fx);
  }

  const PRESETS = {
    "Default (Flat)": defaultFx(),
    "Slowed + Reverb": Object.assign(defaultFx(), { speed: 0.85, reverbPct: 45, reverbRoom: "Hall", lowPassHz: 11000 }),
    "Nightcore": Object.assign(defaultFx(), { speed: 1.28, trebleBoost: 2.5, bassBoost: 1.5 }),
    "8-Bit Chiptune (NES)": Object.assign(defaultFx(), { chiptuneMode: "NES / 8-Bit", distortionPct: 12 }),
    "8D Spatial": Object.assign(defaultFx(), { enable8D: true, rate8DHz: 0.18, reverbPct: 28, stereoWidthPct: 135 }),
    "Bass Boosted": Object.assign(defaultFx(), { bassBoost: 10, eq60: 7, eq250: 3, compressorMode: "Light", gainDb: -2 }),
    "Lo-Fi Radio": Object.assign(defaultFx(), { highPassHz: 320, lowPassHz: 3800, distortionPct: 24, eq1k: 3, stereoWidthPct: 65 }),
    "Underwater": Object.assign(defaultFx(), { lowPassHz: 850, reverbPct: 55, reverbRoom: "Cathedral", enableChorus: true })
  };

  class StereoBiquad {
    constructor() {
      this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0;
      this.reset();
    }
    reset() {
      this.x1L = this.x2L = this.y1L = this.y2L = 0;
      this.x1R = this.x2R = this.y1R = this.y2R = 0;
    }
    setLowPass(freq, sr) {
      const w0 = 2 * Math.PI * clamp(freq, 40, sr * 0.45) / sr;
      const cosW = Math.cos(w0), alpha = Math.sin(w0) / 1.4142;
      const a0 = 1 + alpha;
      this.b0 = (1 - cosW) / 2 / a0; this.b1 = (1 - cosW) / a0; this.b2 = this.b0;
      this.a1 = (-2 * cosW) / a0; this.a2 = (1 - alpha) / a0;
    }
    setHighPass(freq, sr) {
      const w0 = 2 * Math.PI * clamp(freq, 20, sr * 0.45) / sr;
      const cosW = Math.cos(w0), alpha = Math.sin(w0) / 1.4142;
      const a0 = 1 + alpha;
      this.b0 = (1 + cosW) / 2 / a0; this.b1 = -(1 + cosW) / a0; this.b2 = this.b0;
      this.a1 = (-2 * cosW) / a0; this.a2 = (1 - alpha) / a0;
    }
    setPeaking(freq, q, gainDb, sr) {
      const A = Math.pow(10, clamp(gainDb, -18, 18) / 40);
      const w0 = 2 * Math.PI * clamp(freq, 20, sr * 0.45) / sr;
      const cosW = Math.cos(w0), alpha = Math.sin(w0) / (2 * q);
      const a0 = 1 + alpha / A;
      this.b0 = (1 + alpha * A) / a0; this.b1 = (-2 * cosW) / a0; this.b2 = (1 - alpha * A) / a0;
      this.a1 = (-2 * cosW) / a0; this.a2 = (1 - alpha / A) / a0;
    }
    setLowShelf(freq, q, gainDb, sr) {
      const A = Math.pow(10, clamp(gainDb, -18, 18) / 40);
      const w0 = 2 * Math.PI * clamp(freq, 20, sr * 0.45) / sr;
      const cosW = Math.cos(w0), sinW = Math.sin(w0);
      const alpha = sinW / (2 * q), two = 2 * Math.sqrt(A) * alpha;
      const a0 = (A + 1) + (A - 1) * cosW + two;
      this.b0 = A * ((A + 1) - (A - 1) * cosW + two) / a0;
      this.b1 = 2 * A * ((A - 1) - (A + 1) * cosW) / a0;
      this.b2 = A * ((A + 1) - (A - 1) * cosW - two) / a0;
      this.a1 = -2 * ((A - 1) + (A + 1) * cosW) / a0;
      this.a2 = ((A + 1) + (A - 1) * cosW - two) / a0;
    }
    setHighShelf(freq, q, gainDb, sr) {
      const A = Math.pow(10, clamp(gainDb, -18, 18) / 40);
      const w0 = 2 * Math.PI * clamp(freq, 20, sr * 0.45) / sr;
      const cosW = Math.cos(w0), sinW = Math.sin(w0);
      const alpha = sinW / (2 * q), two = 2 * Math.sqrt(A) * alpha;
      const a0 = (A + 1) - (A - 1) * cosW + two;
      this.b0 = A * ((A + 1) + (A - 1) * cosW + two) / a0;
      this.b1 = -2 * A * ((A - 1) + (A + 1) * cosW) / a0;
      this.b2 = A * ((A + 1) + (A - 1) * cosW - two) / a0;
      this.a1 = 2 * ((A - 1) - (A + 1) * cosW) / a0;
      this.a2 = ((A + 1) - (A - 1) * cosW - two) / a0;
    }
    processSample(xL, xR) {
      const yL = this.b0 * xL + this.b1 * this.x1L + this.b2 * this.x2L - this.a1 * this.y1L - this.a2 * this.y2L;
      this.x2L = this.x1L; this.x1L = xL; this.y2L = this.y1L; this.y1L = yL;
      const yR = this.b0 * xR + this.b1 * this.x1R + this.b2 * this.x2R - this.a1 * this.y1R - this.a2 * this.y2R;
      this.x2R = this.x1R; this.x1R = xR; this.y2R = this.y1R; this.y1R = yR;
      return [yL, yR];
    }
  }

  class AudioFxDsp {
    constructor(sampleRate = SR) {
      this.sr = sampleRate;
      this.pcmL = new Float32Array(0);
      this.pcmR = new Float32Array(0);
      this.playhead = 0;
      this.state = {
        globalFx: defaultFx(),
        sections: [],
        keepUntouchedClean: false,
        bypassFx: false,
        loop: false,
        masterVolume: 0.9,
        rangeStartSec: 0,
        rangeEndSec: 0,
        restrictToRange: false
      };
      this.bHp = new StereoBiquad();
      this.bLp = new StereoBiquad();
      this.b60 = new StereoBiquad();
      this.b250 = new StereoBiquad();
      this.b1k = new StereoBiquad();
      this.b4k = new StereoBiquad();
      this.b12k = new StereoBiquad();
      this.bBass = new StereoBiquad();
      this.bTreb = new StereoBiquad();
      this.modL = new Float32Array(4096);
      this.modR = new Float32Array(4096);
      this.modPos = 0;
      this.echoL = new Float32Array(sampleRate * 2 + 4096);
      this.echoR = new Float32Array(sampleRate * 2 + 4096);
      this.echoPos = 0;
      this.combL = [new Float32Array(1557), new Float32Array(1617), new Float32Array(1491), new Float32Array(1422)];
      this.combR = [new Float32Array(1580), new Float32Array(1640), new Float32Array(1514), new Float32Array(1445)];
      this.cIdxL = [0, 0, 0, 0];
      this.cIdxR = [0, 0, 0, 0];
      this.cLpL = [0, 0, 0, 0];
      this.cLpR = [0, 0, 0, 0];
      this.apL = [new Float32Array(556), new Float32Array(441)];
      this.apR = [new Float32Array(579), new Float32Array(464)];
      this.apIL = [0, 0];
      this.apIR = [0, 0];
      this.phaserStateL = new Float32Array(4);
      this.phaserStateR = new Float32Array(4);
      this.pan8D = 0;
      this.chorusPh = 0;
      this.flangerPh = 0;
      this.phaserPh = 0;
      this.vibratoPh = 0;
      this.tremoloPh = 0;
      this.freqPh = 0;
      this.chipCnt = 0;
      this.chipL = 0;
      this.chipR = 0;
      this.compEnv = 0;
      this.gateEnv = 0;
      this.grainInit = false;
      this.grainLen = 2048;
      this.gPhA = 0; this.gPhB = 1024; this.gRdA = 0; this.gRdB = 0;
      this.smoothVol = 0.9;
      this.smoothGain = 1.0;
      this.smoothSpeed = 1.0;
      this.smoothInit = false;
      this.loopSecId = null;
      this.loopSecPass = 0;
      this.onEnded = null;
    }

    loadPcm(left, right) {
      this.pcmL = left;
      this.pcmR = right;
      this.playhead = 0;
      this.resetState();
    }

    resetState() {
      [this.bHp, this.bLp, this.b60, this.b250, this.b1k, this.b4k, this.b12k, this.bBass, this.bTreb].forEach((b) => b.reset());
      this.modL.fill(0); this.modR.fill(0);
      this.echoL.fill(0); this.echoR.fill(0);
      this.phaserStateL.fill(0); this.phaserStateR.fill(0);
      for (let c = 0; c < 4; c++) {
        this.combL[c].fill(0); this.combR[c].fill(0);
        this.cLpL[c] = 0; this.cLpR[c] = 0;
      }
      this.apL[0].fill(0); this.apL[1].fill(0);
      this.apR[0].fill(0); this.apR[1].fill(0);
      this.compEnv = 0; this.gateEnv = 0;
      this.grainInit = false;
      this.smoothInit = false;
      this.loopSecId = null;
      this.loopSecPass = 0;
    }

    readLinear(pos) {
      const n = this.pcmL.length;
      if (n === 0) return [0, 0];
      const i0 = clamp(pos | 0, 0, n - 1);
      const i1 = Math.min(n - 1, i0 + 1);
      const f = clamp(pos - i0, 0, 1);
      return [
        this.pcmL[i0] * (1 - f) + this.pcmL[i1] * f,
        this.pcmR[i0] * (1 - f) + this.pcmR[i1] * f
      ];
    }

    readGranular(basePos, dir, pitchMult) {
      const gl = this.grainLen;
      if (!this.grainInit) {
        this.grainInit = true;
        this.gPhA = 0; this.gPhB = gl / 2;
        this.gRdA = basePos; this.gRdB = basePos;
      }
      const rs = dir * pitchMult;
      this.gPhA += 1; this.gRdA += rs;
      if (this.gPhA >= gl) { this.gPhA -= gl; this.gRdA = basePos; }
      this.gPhB += 1; this.gRdB += rs;
      if (this.gPhB >= gl) { this.gPhB -= gl; this.gRdB = basePos; }
      const wA = 0.5 * (1 - Math.cos(2 * Math.PI * this.gPhA / gl));
      const wB = 0.5 * (1 - Math.cos(2 * Math.PI * this.gPhB / gl));
      const [aL, aR] = this.readLinear(this.gRdA);
      const [bL, bR] = this.readLinear(this.gRdB);
      return [aL * wA + bL * wB, aR * wA + bR * wB];
    }

    readMod(ring, pos) {
      while (pos < 0) pos += 4096;
      const i0 = (pos | 0) & 4095;
      const i1 = (i0 + 1) & 4095;
      const f = pos - Math.floor(pos);
      return ring[i0] * (1 - f) + ring[i1] * f;
    }

    runAp(buf, idxArr, slot, input) {
      const i = idxArr[slot];
      const b = buf[i];
      const o = -input + b;
      buf[i] = input + b * 0.5;
      idxArr[slot] = (i + 1) % buf.length;
      return o;
    }

    processBlock(outL, outR, frames) {
      const n = this.pcmL.length;
      if (n === 0) {
        outL.fill(0); outR.fill(0);
        return false;
      }
      const st = this.state;
      const sr = this.sr;
      const totalDur = n / sr;
      const rStart = st.restrictToRange ? clamp(st.rangeStartSec, 0, totalDur) : 0;
      const rEnd = st.restrictToRange && st.rangeEndSec > rStart + 0.05 ? clamp(st.rangeEndSec, rStart, totalDur) : totalDur;
      const minSamp = rStart * sr;
      const maxSamp = Math.max(minSamp + 1, rEnd * sr);

      let curSec = this.playhead / sr;
      let fx = st.globalFx;
      let muted = false;

      if (!st.bypassFx && !st.restrictToRange && st.sections.length > 0) {
        const sec = st.sections.find((s) => curSec >= s.startSec && curSec < s.endSec);
        if (sec) {
          if (sec.action === "cut") {
            this.playhead = Math.min(maxSamp, sec.endSec * sr + 1);
            this.grainInit = false;
            curSec = this.playhead / sr;
          } else if (sec.action === "mute") {
            muted = true;
          } else if (sec.action === "fx") {
            fx = sec.fx;
          } else if (st.keepUntouchedClean) {
            fx = PRESETS["Default (Flat)"];
          }
        } else if (st.keepUntouchedClean) {
          fx = PRESETS["Default (Flat)"];
        }
      } else if (st.bypassFx) {
        fx = PRESETS["Default (Flat)"];
      }

      const speed = st.bypassFx ? 1.0 : clamp(fx.speed, 0.25, 3.0);
      const pitchSemi = st.bypassFx ? 0.0 : clamp(fx.pitchSemitones, -12, 12);
      const rev = !st.bypassFx && fx.reverse;
      const usePitch = !st.bypassFx && (fx.preservePitch || Math.abs(pitchSemi) >= 0.05);
      if (!usePitch) this.grainInit = false;
      const pitchMult = Math.pow(2, pitchSemi / 12) * (fx.preservePitch ? 1 : speed);

      if (!st.bypassFx) {
        if (fx.highPassHz > 20.5) this.bHp.setHighPass(fx.highPassHz, sr); else this.bHp.reset();
        if (fx.lowPassHz < 19999) this.bLp.setLowPass(fx.lowPassHz, sr); else this.bLp.reset();
        if (Math.abs(fx.eq60) > 0.05) this.b60.setPeaking(60, 1.2, fx.eq60, sr); else this.b60.reset();
        if (Math.abs(fx.eq250) > 0.05) this.b250.setPeaking(250, 1.2, fx.eq250, sr); else this.b250.reset();
        if (Math.abs(fx.eq1k) > 0.05) this.b1k.setPeaking(1000, 1.2, fx.eq1k, sr); else this.b1k.reset();
        if (Math.abs(fx.eq4k) > 0.05) this.b4k.setPeaking(4000, 1.2, fx.eq4k, sr); else this.b4k.reset();
        if (Math.abs(fx.eq12k) > 0.05) this.b12k.setPeaking(12000, 1.2, fx.eq12k, sr); else this.b12k.reset();
        if (Math.abs(fx.bassBoost) > 0.05) this.bBass.setLowShelf(100, 0.7, fx.bassBoost, sr); else this.bBass.reset();
        if (Math.abs(fx.trebleBoost) > 0.05) this.bTreb.setHighShelf(8000, 0.7, fx.trebleBoost, sr); else this.bTreb.reset();
      }

      const dir = rev ? -1 : 1;
      const mVol = clamp(st.masterVolume, 0, 1.5);
      let gLin = st.bypassFx ? 1 : Math.pow(10, clamp(fx.gainDb, -24, 24) / 20);
      if (!st.bypassFx && fx.normalizeLoudness) gLin *= 1.25;

      if (!this.smoothInit) {
        this.smoothVol = mVol;
        this.smoothGain = gLin;
        this.smoothSpeed = speed;
        this.smoothInit = true;
      }

      for (let i = 0; i < frames; i++) {
        this.smoothVol += 0.004 * (mVol - this.smoothVol);
        this.smoothGain += 0.004 * (gLin - this.smoothGain);
        this.smoothSpeed += 0.002 * (speed - this.smoothSpeed);
        const step = this.smoothSpeed * dir;

        let pos = this.playhead;
        if (!st.bypassFx && !st.restrictToRange && st.sections.length > 0) {
          const pSec = pos / sr;
          const lSec = st.sections.find((s) => s.action === "loop2" && pSec >= s.startSec && pSec <= s.endSec + 0.03);
          if (lSec && pSec >= lSec.endSec) {
            if (this.loopSecId !== lSec.id) {
              this.loopSecId = lSec.id;
              this.loopSecPass = 1;
              this.playhead = lSec.startSec * sr;
              pos = this.playhead;
            } else if (this.loopSecPass === 1) {
              this.loopSecPass = 2;
            }
          }
        }

        if ((!rev && pos >= maxSamp) || (rev && pos <= minSamp)) {
          if (st.loop) {
            this.playhead = rev ? maxSamp - 1 : minSamp;
            pos = this.playhead;
            this.grainInit = false;
            this.loopSecId = null;
            this.loopSecPass = 0;
          } else {
            for (let k = i; k < frames; k++) { outL[k] = 0; outR[k] = 0; }
            if (this.onEnded) this.onEnded();
            return true;
          }
        }

        this.playhead += step;

        let sL = 0, sR = 0;
        if (!muted) {
          [sL, sR] = usePitch ? this.readGranular(pos, dir, pitchMult) : this.readLinear(pos);
        }

        if (!st.bypassFx && !muted) {
          if (fx.denoiseDb > 0.5) {
            const pk = Math.max(Math.abs(sL), Math.abs(sR));
            this.gateEnv = pk > this.gateEnv ? this.gateEnv + 0.08 * (pk - this.gateEnv) : this.gateEnv + 0.004 * (pk - this.gateEnv);
            const thr = 0.002 + (clamp(fx.denoiseDb, 0, 30) / 30) * 0.045;
            if (this.gateEnv < thr) {
              const att = clamp(this.gateEnv / Math.max(1e-5, thr), 0.05, 1.0);
              sL *= att; sR *= att;
            }
          }

          if (fx.highPassHz > 20.5) [sL, sR] = this.bHp.processSample(sL, sR);
          if (fx.lowPassHz < 19999) [sL, sR] = this.bLp.processSample(sL, sR);
          if (Math.abs(fx.eq60) > 0.05) [sL, sR] = this.b60.processSample(sL, sR);
          if (Math.abs(fx.eq250) > 0.05) [sL, sR] = this.b250.processSample(sL, sR);
          if (Math.abs(fx.eq1k) > 0.05) [sL, sR] = this.b1k.processSample(sL, sR);
          if (Math.abs(fx.eq4k) > 0.05) [sL, sR] = this.b4k.processSample(sL, sR);
          if (Math.abs(fx.eq12k) > 0.05) [sL, sR] = this.b12k.processSample(sL, sR);
          if (Math.abs(fx.bassBoost) > 0.05) [sL, sR] = this.bBass.processSample(sL, sR);
          if (Math.abs(fx.trebleBoost) > 0.05) [sL, sR] = this.bTreb.processSample(sL, sR);

          if (fx.vocalRemover) {
            const d = sL - sR;
            sL = d; sR = -d;
          } else if (Math.abs(fx.stereoWidthPct - 100) > 1) {
            const w = clamp(fx.stereoWidthPct / 100, 0, 2.5);
            const mid = 0.5 * (sL + sR), side = 0.5 * (sL - sR) * w;
            sL = mid + side; sR = mid - side;
          }

          if (fx.enable8D) {
            const pan = Math.sin(2 * Math.PI * this.pan8D);
            this.pan8D = (this.pan8D + clamp(fx.rate8DHz, 0.05, 2) / sr) % 1;
            const ang = (pan + 1) * Math.PI * 0.25;
            sL *= Math.cos(ang) * 1.414;
            sR *= Math.sin(ang) * 1.414;
          }

          this.modL[this.modPos] = sL;
          this.modR[this.modPos] = sR;

          if (fx.enableChorus) {
            const dL = 520 + 200 * Math.sin(2 * Math.PI * this.chorusPh);
            const dR = 590 + 200 * Math.cos(2 * Math.PI * this.chorusPh);
            this.chorusPh = (this.chorusPh + 0.85 / sr) % 1;
            sL = sL * 0.78 + this.readMod(this.modL, this.modPos - dL) * 0.45;
            sR = sR * 0.78 + this.readMod(this.modR, this.modPos - dR) * 0.45;
          }
          if (fx.enableFlanger) {
            const d = 40 + clamp(fx.flangerDepth, 1, 10) * 18 * (0.5 + 0.5 * Math.sin(2 * Math.PI * this.flangerPh));
            this.flangerPh = (this.flangerPh + 0.5 / sr) % 1;
            sL = (sL + this.readMod(this.modL, this.modPos - d) * 0.65) * 0.75;
            sR = (sR + this.readMod(this.modR, this.modPos - d) * 0.65) * 0.75;
          }
          if (fx.enableVibrato) {
            const d = 20 + clamp(fx.vibratoDepth, 0.05, 1) * 75 * (0.5 + 0.5 * Math.sin(2 * Math.PI * this.vibratoPh));
            this.vibratoPh = (this.vibratoPh + clamp(fx.vibratoFreq, 0.5, 14) / sr) % 1;
            sL = this.readMod(this.modL, this.modPos - d);
            sR = this.readMod(this.modR, this.modPos - d);
          }

          this.modPos = (this.modPos + 1) & 4095;

          if (fx.enablePhaser) {
            const a = 0.2 + 0.6 * (0.5 + 0.5 * Math.sin(2 * Math.PI * this.phaserPh));
            this.phaserPh = (this.phaserPh + clamp(fx.phaserSpeed, 0.1, 2) / sr) % 1;
            let pL = sL, pR = sR;
            for (let g = 0; g < 4; g++) {
              const apL = -a * pL + this.phaserStateL[g]; this.phaserStateL[g] = pL + a * apL; pL = apL;
              const apR = -a * pR + this.phaserStateR[g]; this.phaserStateR[g] = pR + a * apR; pR = apR;
            }
            sL = (sL + pL * 0.7) * 0.75;
            sR = (sR + pR * 0.7) * 0.75;
          }

          if (fx.enableTremolo) {
            const mod = 1 - clamp(fx.tremoloDepth, 0.05, 1) * 0.5 * (1 - Math.sin(2 * Math.PI * this.tremoloPh));
            this.tremoloPh = (this.tremoloPh + clamp(fx.tremoloFreq, 0.5, 30) / sr) % 1;
            sL *= mod; sR *= mod;
          }

          if (Math.abs(fx.freqShiftHz) > 0.5) {
            const ring = Math.cos(2 * Math.PI * this.freqPh);
            this.freqPh = (this.freqPh + clamp(fx.freqShiftHz, -500, 500) / sr) % 1;
            sL = sL * 0.45 + (sL * ring) * 0.75;
            sR = sR * 0.45 + (sR * ring) * 0.75;
          }

          if (fx.distortionPct > 0.5) {
            const pct = clamp(fx.distortionPct, 1, 100);
            const bits = clamp(Math.round(12 - (pct / 100) * 9), 3, 12);
            const lv = Math.pow(2, bits - 1);
            const drv = 1 + (pct / 100) * 2.5;
            sL = Math.tanh((Math.round(sL * lv) / lv) * drv);
            sR = Math.tanh((Math.round(sR * lv) / lv) * drv);
          }

          if (fx.chiptuneMode !== "Off") {
            let cBits = 16, cHold = 1, mono = false;
            if (fx.chiptuneMode === "NES / 8-Bit") { cBits = 5; cHold = 6; }
            else if (fx.chiptuneMode === "Game Boy") { cBits = 4; cHold = 8; mono = true; }
            else if (fx.chiptuneMode === "SNES / 16-Bit") { cBits = 8; cHold = 3; }
            else if (fx.chiptuneMode === "Atari / 4-Bit") { cBits = 3; cHold = 12; mono = true; }
            else if (fx.chiptuneMode === "GBA Lo-Fi") { cBits = 6; cHold = 7; }
            if (this.chipCnt % cHold === 0) {
              const lv = Math.pow(2, cBits - 1);
              this.chipL = Math.round(sL * lv) / lv;
              this.chipR = Math.round(sR * lv) / lv;
            }
            this.chipCnt++;
            sL = this.chipL; sR = this.chipR;
            if (mono) { const m = 0.5 * (sL + sR); sL = m; sR = m; }
          }

          if (fx.reverbPct > 0.5) {
            const intensity = clamp(fx.reverbPct / 100, 0.05, 1);
            const fb = fx.reverbRoom === "Small" ? 0.72 : fx.reverbRoom === "Medium" ? 0.80 : fx.reverbRoom === "Cathedral" ? 0.91 : 0.85;
            const wet = intensity * 0.42, dry = 1 - intensity * 0.18;
            const monoIn = (sL + sR) * 0.35;
            let sumL = 0, sumR = 0;
            for (let c = 0; c < 4; c++) {
              const yL = this.combL[c][this.cIdxL[c]];
              this.cLpL[c] = yL * 0.65 + this.cLpL[c] * 0.35;
              this.combL[c][this.cIdxL[c]] = monoIn + this.cLpL[c] * fb;
              this.cIdxL[c] = (this.cIdxL[c] + 1) % this.combL[c].length;
              sumL += yL;

              const yR = this.combR[c][this.cIdxR[c]];
              this.cLpR[c] = yR * 0.65 + this.cLpR[c] * 0.35;
              this.combR[c][this.cIdxR[c]] = monoIn + this.cLpR[c] * fb;
              this.cIdxR[c] = (this.cIdxR[c] + 1) % this.combR[c].length;
              sumR += yR;
            }
            sumL = this.runAp(this.apL[0], this.apIL, 0, sumL);
            sumL = this.runAp(this.apL[1], this.apIL, 1, sumL);
            sumR = this.runAp(this.apR[0], this.apIR, 0, sumR);
            sumR = this.runAp(this.apR[1], this.apIR, 1, sumR);
            sL = sL * dry + sumL * wet;
            sR = sR * dry + sumR * wet;
          }

          if (fx.echoDecayPct > 0.5) {
            const dSamp = clamp(((fx.echoDelayMs / 1000) * sr) | 0, 100, sr * 2);
            const rPos = (this.echoPos - dSamp + this.echoL.length) % this.echoL.length;
            const dec = clamp(fx.echoDecayPct / 100, 0.05, 0.85);
            const eL = this.echoL[rPos], eR = this.echoR[rPos];
            this.echoL[this.echoPos] = sL + eL * dec;
            this.echoR[this.echoPos] = sR + eR * dec;
            this.echoPos = (this.echoPos + 1) % this.echoL.length;
            sL = sL * 0.85 + eL * 0.55;
            sR = sR * 0.85 + eR * 0.55;
          }

          if (fx.compressorMode !== "Off") {
            let thr = 0.10, ratio = 4, mk = 1.5;
            if (fx.compressorMode === "Light") { thr = 0.16; ratio = 2.5; mk = 1.25; }
            else if (fx.compressorMode === "Heavy") { thr = 0.05; ratio = 8; mk = 1.85; }
            const pk = Math.max(Math.abs(sL), Math.abs(sR));
            this.compEnv = pk > this.compEnv ? this.compEnv + 0.02 * (pk - this.compEnv) : this.compEnv + 0.001 * (pk - this.compEnv);
            let g = 1;
            if (this.compEnv > thr && this.compEnv > 1e-6) {
              g = Math.pow(this.compEnv / thr, 1 / ratio) * thr / this.compEnv;
            }
            sL *= g * mk; sR *= g * mk;
          }

          sL *= this.smoothGain;
          sR *= this.smoothGain;

          if (fx.fadeInSec > 0.05) {
            const el = (pos - minSamp) / sr;
            if (el < fx.fadeInSec) {
              const fIn = clamp(el / fx.fadeInSec, 0, 1);
              sL *= fIn; sR *= fIn;
            }
          }
          if (fx.fadeOutSec > 0.05) {
            const rem = (maxSamp - pos) / sr;
            if (rem < fx.fadeOutSec) {
              const fOut = clamp(rem / fx.fadeOutSec, 0, 1);
              sL *= fOut; sR *= fOut;
            }
          }
        }

        sL *= this.smoothVol;
        sR *= this.smoothVol;
        outL[i] = Number.isFinite(sL) ? Math.tanh(sL) : 0;
        outR[i] = Number.isFinite(sR) ? Math.tanh(sR) : 0;
      }
      return false;
    }
  }

  function encodeWav16(left, right, sampleRate = SR) {
    const numSamples = left.length;
    const buf = new ArrayBuffer(44 + numSamples * 4);
    const view = new DataView(buf);
    function writeStr(off, s) { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); }
    writeStr(0, "RIFF");
    view.setUint32(4, 36 + numSamples * 4, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 2, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 4, true);
    view.setUint16(32, 4, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, numSamples * 4, true);

    let off = 44;
    for (let i = 0; i < numSamples; i++) {
      const l = clamp(left[i], -1, 1);
      const r = clamp(right[i], -1, 1);
      view.setInt16(off, Math.round(l * 32767), true);
      view.setInt16(off + 2, Math.round(r * 32767), true);
      off += 4;
    }
    return new Blob([buf], { type: "audio/wav" });
  }

  // Lightweight Real-Time Music Studio Synth + Drum Sequencer
  const DRUM_NAMES = ["Kick", "Snare", "Clap", "Hat C", "Hat O", "Tom L", "Tom H", "Rim", "Cowbell", "Crash", "Perc 1", "808"];

  function createMusicTemplate(name) {
    const emptySteps = () => Array.from({ length: 12 }, () => new Array(16).fill(0));
    const pats = [emptySteps(), emptySteps(), emptySteps(), emptySteps()];
    const trackNotes = [[], [], [], []];

    if (name === "Trap 808 Bounce") {
      [0, 6, 10].forEach((s) => pats[0][0][s] = 0.95);
      [4, 12].forEach((s) => pats[0][1][s] = 0.9);
      [4, 12].forEach((s) => pats[0][2][s] = 0.7);
      for (let s = 0; s < 16; s++) pats[0][3][s] = s % 2 === 0 ? 0.7 : 0.45;
      pats[0][3][11] = 0.85; pats[0][3][15] = 0.85;
      [0, 3, 6, 10, 14].forEach((s) => pats[0][11][s] = 0.9);
      trackNotes[0] = [
        { step: 0, dur: 3.5, midi: 60, vel: 0.8 },
        { step: 0, dur: 3.5, midi: 63, vel: 0.8 },
        { step: 0, dur: 3.5, midi: 67, vel: 0.8 },
        { step: 8, dur: 3.5, midi: 58, vel: 0.8 },
        { step: 8, dur: 3.5, midi: 62, vel: 0.8 },
        { step: 8, dur: 3.5, midi: 65, vel: 0.8 }
      ];
      return { name, bpm: 140, swing: 10, wave: "sawtooth", cutoff: 2600, res: 0.25, att: 0.01, rel: 0.22, drive: 0.2, rev: 0.25, dly: 0.3, pats, trackNotes };
    }
    if (name === "Chiptune Arcade") {
      [0, 4, 8, 12].forEach((s) => pats[0][0][s] = 0.9);
      [4, 12].forEach((s) => pats[0][1][s] = 0.85);
      [2, 6, 10, 14].forEach((s) => pats[0][3][s] = 0.75);
      const mel = [60, 64, 67, 72, 71, 67, 64, 67];
      mel.forEach((m, idx) => trackNotes[0].push({ step: idx * 2, dur: 1.5, midi: m, vel: 0.85 }));
      return { name, bpm: 132, swing: 0, wave: "square", cutoff: 6200, res: 0.15, att: 0.005, rel: 0.09, drive: 0.1, rev: 0.1, dly: 0.2, pats, trackNotes };
    }
    // Synthwave 80s Drive
    [0, 4, 8, 12].forEach((s) => pats[0][0][s] = 0.95);
    [4, 12].forEach((s) => pats[0][1][s] = 0.9);
    [2, 6, 10, 14].forEach((s) => pats[0][4][s] = 0.65);
    for (let s = 0; s < 16; s += 2) {
      const m = s < 8 ? 45 : s < 12 ? 41 : 43;
      trackNotes[0].push({ step: s, dur: 1.6, midi: m, vel: 0.88 });
      trackNotes[0].push({ step: s, dur: 1.6, midi: m + 12, vel: 0.6 });
    }
    trackNotes[0].push({ step: 0, dur: 4, midi: 69, vel: 0.75 }, { step: 4, dur: 4, midi: 72, vel: 0.75 }, { step: 8, dur: 4, midi: 76, vel: 0.8 });
    return { name, bpm: 116, swing: 0, wave: "sawtooth", cutoff: 3400, res: 0.25, att: 0.015, rel: 0.28, drive: 0.15, rev: 0.35, dly: 0.25, pats, trackNotes };
  }

  class MusicStudioDsp {
    constructor(sampleRate = SR) {
      this.sr = sampleRate;
      this.proj = createMusicTemplate("Synthwave 80s Drive");
      this.patIdx = 0;
      this.running = false;
      this.curStep = 0;
      this.voices = [];
      this.drums = [];
      this.fltL = 0; this.fltR = 0;
      this.dlyBuf = new Float32Array(sampleRate);
      this.dlyPos = 0;
    }

    triggerNote(midi, durSec = 0.35, vel = 0.85) {
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      this.voices.push({
        freq, phase: 0, age: 0, dur: durSec, vel,
        att: Math.max(0.004, this.proj.att),
        rel: Math.max(0.02, this.proj.rel)
      });
      if (this.voices.length > 32) this.voices.shift();
    }

    triggerDrum(lane, vel = 0.9) {
      this.drums.push({ lane, age: 0, dur: lane === 9 ? 0.55 : lane === 11 ? 0.45 : 0.22, vel, phase: 0 });
      if (this.drums.length > 24) this.drums.shift();
    }

    triggerStep(stepInt) {
      const s = stepInt & 15;
      const dPat = this.proj.pats[this.patIdx];
      for (let lane = 0; lane < 12; lane++) {
        if (dPat[lane][s] > 0.05) this.triggerDrum(lane, dPat[lane][s]);
      }
      const notes = this.proj.trackNotes[this.patIdx] || [];
      const stepSec = (60 / this.proj.bpm) / 4;
      for (const n of notes) {
        if (Math.floor(n.step) === s) {
          this.triggerNote(n.midi, Math.max(0.08, n.dur * stepSec), n.vel);
        }
      }
    }

    processBlock(outL, outR, frames) {
      const sr = this.sr;
      const stepSec = (60 / clamp(this.proj.bpm, 40, 240)) / 4;
      const stepPerSamp = 1 / (stepSec * sr);
      const rc = 1 / (2 * Math.PI * clamp(this.proj.cutoff, 120, 14000));
      const dt = 1 / sr;
      const alpha = dt / (rc + dt);

      for (let i = 0; i < frames; i++) {
        if (this.running) {
          const prevFloor = Math.floor(this.curStep);
          this.curStep += stepPerSamp;
          if (this.curStep >= 16) this.curStep -= 16;
          const nextFloor = Math.floor(this.curStep);
          if (nextFloor !== prevFloor) this.triggerStep(nextFloor);
        }

        let sL = 0, sR = 0;

        for (let v = this.voices.length - 1; v >= 0; v--) {
          const vc = this.voices[v];
          vc.age += dt;
          if (vc.age >= vc.dur + vc.rel) {
            this.voices.splice(v, 1);
            continue;
          }
          let env = 1;
          if (vc.age < vc.att) env = vc.age / vc.att;
          else if (vc.age > vc.dur) env = Math.max(0, 1 - (vc.age - vc.dur) / vc.rel);

          vc.phase = (vc.phase + vc.freq / sr) % 1;
          let osc = 0;
          if (this.proj.wave === "square") osc = vc.phase < 0.5 ? 0.8 : -0.8;
          else if (this.proj.wave === "triangle") osc = 4 * Math.abs(vc.phase - 0.5) - 1;
          else if (this.proj.wave === "sine") osc = Math.sin(2 * Math.PI * vc.phase);
          else osc = 2 * vc.phase - 1; // sawtooth

          const amp = osc * env * vc.vel * 0.22;
          sL += amp; sR += amp;
        }

        for (let d = this.drums.length - 1; d >= 0; d--) {
          const dm = this.drums[d];
          dm.age += dt;
          if (dm.age >= dm.dur) {
            this.drums.splice(d, 1);
            continue;
          }
          const env = Math.exp(-dm.age * (dm.lane === 11 ? 6 : 18));
          let sample = 0;
          if (dm.lane === 0 || dm.lane === 11 || dm.lane === 5 || dm.lane === 6) {
            const baseF = dm.lane === 11 ? 46 : dm.lane === 5 ? 95 : dm.lane === 6 ? 135 : 55;
            const f = baseF + (dm.lane === 0 ? 130 * Math.exp(-dm.age * 35) : 0);
            dm.phase += f / sr;
            sample = Math.sin(2 * Math.PI * dm.phase) * env * 0.6;
          } else if (dm.lane === 1 || dm.lane === 2) {
            dm.phase += 190 / sr;
            const tone = Math.sin(2 * Math.PI * dm.phase) * 0.35;
            const noise = (Math.random() * 2 - 1) * 0.65;
            sample = (tone + noise) * env * 0.5;
          } else {
            sample = (Math.random() * 2 - 1) * Math.exp(-dm.age * (dm.lane === 4 || dm.lane === 9 ? 10 : 42)) * 0.38;
          }
          sL += sample * dm.vel;
          sR += sample * dm.vel;
        }

        if (this.proj.drive > 0.01) {
          const g = 1 + this.proj.drive * 3;
          sL = Math.tanh(sL * g);
          sR = Math.tanh(sR * g);
        }

        this.fltL += alpha * (sL - this.fltL);
        this.fltR += alpha * (sR - this.fltR);
        sL = this.fltL; sR = this.fltR;

        if (this.proj.dly > 0.01) {
          const dSamps = Math.floor(stepSec * 3 * sr) % this.dlyBuf.length;
          const rPos = (this.dlyPos - dSamps + this.dlyBuf.length) % this.dlyBuf.length;
          const echo = this.dlyBuf[rPos];
          this.dlyBuf[this.dlyPos] = (sL + sR) * 0.5 + echo * 0.42;
          this.dlyPos = (this.dlyPos + 1) % this.dlyBuf.length;
          sL += echo * this.proj.dly * 0.55;
          sR += echo * this.proj.dly * 0.55;
        }

        outL[i] = Math.tanh(sL * 0.9);
        outR[i] = Math.tanh(sR * 0.9);
      }
    }
  }

  global.GAE_DSP = {
    SR,
    PRESETS,
    DRUM_NAMES,
    defaultFx,
    cloneFx,
    createMusicTemplate,
    AudioFxDsp,
    MusicStudioDsp,
    encodeWav16
  };
})(window);
