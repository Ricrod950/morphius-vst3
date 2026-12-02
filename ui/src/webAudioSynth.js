export const DEFAULT_PARAMS = {
  monoLegato: true,
  portamento: 2.5,
  mode: 0,
  bendRange: 3,
  pitchWheel: 0,
  modWheel: 0,
  cutoff: 3200,
  resonance: 0.28,
  subDrive: 0.40,
  release: 0.28,
  outputGain: 0.78,
  presetIndex: 0
};

export const PRESETS = [
  { name: 'Titan Sub Bass', monoLegato: true, portamento: 2.2, mode: 0, bendRange: 3, cutoff: 820, resonance: 0.34, subDrive: 0.65, release: 0.22, outputGain: 0.84 },
  { name: 'Morphius Lead', monoLegato: true, portamento: 3.2, mode: 1, bendRange: 3, cutoff: 4600, resonance: 0.32, subDrive: 0.42, release: 0.34, outputGain: 0.78 },
  { name: 'Cyber Acid', monoLegato: true, portamento: 1.8, mode: 1, bendRange: 2, cutoff: 1950, resonance: 0.74, subDrive: 0.58, release: 0.19, outputGain: 0.78 },
  { name: 'Dark Glide', monoLegato: true, portamento: 6.4, mode: 0, bendRange: 7, cutoff: 1250, resonance: 0.22, subDrive: 0.48, release: 0.62, outputGain: 0.80 },
  { name: 'Neon Brass', monoLegato: false, portamento: 0.8, mode: 1, bendRange: 2, cutoff: 6800, resonance: 0.18, subDrive: 0.35, release: 0.42, outputGain: 0.76 },
  { name: 'Deep 808', monoLegato: true, portamento: 3.8, mode: 0, bendRange: 12, cutoff: 420, resonance: 0.16, subDrive: 0.78, release: 0.55, outputGain: 0.86 }
];

function midiToHz(note) {
  return 440 * Math.pow(2, (note - 69) / 12);
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function midiToName(note) {
  const n = Math.round(note);
  return `${NOTE_NAMES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;
}

function makeDriveCurve(amount) {
  const n = 512;
  const curve = new Float32Array(n);
  const k = 1 + amount * 14;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

export class WebAudioSynth {
  constructor(params) {
    this.params = { ...params };
    this.ctx = null;
    this.masterGain = null;
    this.analyser = null;
    this.analyserData = null;
    this.heldStack = [];
    this.polyVoices = new Map();
    this.monoVoice = null;
    this.lastMonoFreq = null;

    this.chestCharge = 0;
    this.notePulse = 0;
    this.mouthOpen = 0;
    this.headTilt = 0;
    this.anger = 0;
    this.avgVelocity = 0.8;
  }

  _ensureCtx() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.params.outputGain * 0.55;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyserData = new Float32Array(this.analyser.fftSize);

      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  setParam(id, value) {
    this.params[id] = value;
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    if (id === 'outputGain' && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(value * 0.55, now, 0.015);
    }
    if (id === 'monoLegato' && !value && this.monoVoice) {
      this._releaseVoice(this.monoVoice, 0.05);
      this.monoVoice = null;
    }
    if (id === 'monoLegato' && value && this.polyVoices.size > 0) {
      for (const v of this.polyVoices.values()) {
        this._releaseVoice(v, 0.05);
      }
      this.polyVoices.clear();
    }

    const voices = this.monoVoice ? [this.monoVoice] : Array.from(this.polyVoices.values());
    for (const v of voices) {
      this._applyLiveParams(v, now);
    }
  }

  _computeTargetHz(note) {
    const bendSemis = this.params.pitchWheel * this.params.bendRange;
    return midiToHz(note + bendSemis);
  }

  _getVoiceCurrentHz(voice, now) {
    if (!voice) return 440;
    if (now >= voice.glideEndTime || voice.glideEndTime <= voice.glideStartTime) {
      return voice.glideTargetHz;
    }
    const frac = Math.max(0, Math.min(1, (now - voice.glideStartTime) / (voice.glideEndTime - voice.glideStartTime)));
    const start = Math.max(20, voice.glideStartHz);
    const target = Math.max(20, voice.glideTargetHz);
    return start * Math.pow(target / start, frac);
  }

  _applyLiveParams(v, now) {
    const targetHz = this._computeTargetHz(v.note);
    v.osc1.frequency.setTargetAtTime(targetHz, now, 0.012);
    v.osc2.frequency.setTargetAtTime(targetHz * (this.params.mode === 1 ? 1.0055 : 1.0), now, 0.012);
    v.subOsc.frequency.setTargetAtTime(targetHz * 0.5, now, 0.012);
    v.glideStartHz = targetHz;
    v.glideTargetHz = targetHz;
    v.glideStartTime = now;
    v.glideEndTime = now;

    v.osc2Gain.gain.setTargetAtTime(this.params.mode === 1 ? 0.42 : 0.0, now, 0.02);
    v.subGain.gain.setTargetAtTime(0.15 + this.params.subDrive * 0.52, now, 0.02);
    v.lfoGain.gain.setTargetAtTime(this.params.modWheel * targetHz * 0.032, now, 0.02);

    const modFilterLift = this.params.modWheel * 2200;
    v.filter.frequency.setTargetAtTime(Math.min(18000, this.params.cutoff + modFilterLift), now, 0.015);
    v.filter.Q.setTargetAtTime(0.5 + this.params.resonance * 18.0, now, 0.015);
    v.shaper.curve = makeDriveCurve(this.params.subDrive + (this.params.mode === 1 ? 0.25 : 0.0));
  }

  _createVoice(note, velocity, startHz = null) {
    const now = this.ctx.currentTime;
    const targetHz = this._computeTargetHz(note);
    const glideTime = Math.max(0.004, Math.pow(this.params.portamento / 10, 1.5) * 0.55);
    const shouldGlide = Boolean(
      startHz &&
      startHz > 15 &&
      this.params.portamento > 0.05 &&
      Math.abs(startHz - targetHz) > 0.05
    );
    const initHz = shouldGlide ? startHz : targetHz;
    const detune2 = this.params.mode === 1 ? 1.0055 : 1.0;

    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = Math.max(20, initHz);
    osc1.frequency.setValueAtTime(Math.max(20, initHz), now);

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.value = Math.max(20, initHz * detune2);
    osc2.frequency.setValueAtTime(Math.max(20, initHz * detune2), now);

    const subOsc = this.ctx.createOscillator();
    subOsc.type = 'square';
    subOsc.frequency.value = Math.max(20, initHz * 0.5);
    subOsc.frequency.setValueAtTime(Math.max(20, initHz * 0.5), now);

    if (shouldGlide) {
      osc1.frequency.exponentialRampToValueAtTime(Math.max(20, targetHz), now + glideTime);
      osc2.frequency.exponentialRampToValueAtTime(Math.max(20, targetHz * detune2), now + glideTime);
      subOsc.frequency.exponentialRampToValueAtTime(Math.max(20, targetHz * 0.5), now + glideTime);
    }

    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 5.6;
    lfo.frequency.setValueAtTime(5.6, now);

    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = this.params.modWheel * targetHz * 0.032;
    lfoGain.gain.setValueAtTime(this.params.modWheel * targetHz * 0.032, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc1.frequency);
    lfoGain.connect(osc2.frequency);
    lfoGain.connect(subOsc.frequency);

    const osc1Gain = this.ctx.createGain();
    osc1Gain.gain.value = 0.55;
    const osc2Gain = this.ctx.createGain();
    osc2Gain.gain.value = this.params.mode === 1 ? 0.42 : 0.0;
    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.15 + this.params.subDrive * 0.52;

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = makeDriveCurve(this.params.subDrive + (this.params.mode === 1 ? 0.25 : 0.0));
    shaper.oversample = '2x';

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const peakCutoff = Math.min(18000, this.params.cutoff * (1.25 + velocity * 0.85) + this.params.modWheel * 2200);
    filter.frequency.value = peakCutoff;
    filter.frequency.setValueAtTime(peakCutoff, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, Math.min(18000, this.params.cutoff + this.params.modWheel * 2200)), now + 0.18);
    filter.Q.value = 0.5 + this.params.resonance * 18.0;
    filter.Q.setValueAtTime(0.5 + this.params.resonance * 18.0, now);

    const vca = this.ctx.createGain();
    vca.gain.value = 0.0001;
    vca.gain.setValueAtTime(0.0001, now);
    vca.gain.linearRampToValueAtTime(0.35 + velocity * 0.55, now + 0.007);

    osc1.connect(osc1Gain);
    osc2.connect(osc2Gain);
    subOsc.connect(subGain);

    osc1Gain.connect(shaper);
    osc2Gain.connect(shaper);
    subGain.connect(shaper);
    shaper.connect(filter);
    filter.connect(vca);
    vca.connect(this.masterGain);

    osc1.start(now);
    osc2.start(now);
    subOsc.start(now);
    lfo.start(now);

    return {
      note,
      velocity,
      osc1,
      osc2,
      subOsc,
      lfo,
      lfoGain,
      osc2Gain,
      subGain,
      shaper,
      filter,
      vca,
      released: false,
      glideStartHz: initHz,
      glideTargetHz: targetHz,
      glideStartTime: now,
      glideEndTime: shouldGlide ? now + glideTime : now
    };
  }

  _glideMonoVoice(voice, note, velocity, isLegato) {
    const now = this.ctx.currentTime;
    const curHz = this._getVoiceCurrentHz(voice, now);
    const targetHz = this._computeTargetHz(note);
    const glideTime = Math.max(0.004, Math.pow(this.params.portamento / 10, 1.5) * 0.55);
    const shouldGlide = this.params.portamento > 0.05 && Math.abs(curHz - targetHz) > 0.05;
    const detune2 = this.params.mode === 1 ? 1.0055 : 1.0;

    voice.note = note;
    voice.velocity = velocity;

    for (const [osc, mult] of [[voice.osc1, 1], [voice.osc2, detune2], [voice.subOsc, 0.5]]) {
      osc.frequency.cancelScheduledValues(now);
      if (shouldGlide) {
        osc.frequency.setValueAtTime(Math.max(20, curHz * mult), now);
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, targetHz * mult), now + glideTime);
      } else {
        const f = Math.max(20, targetHz * mult);
        osc.frequency.value = f;
        osc.frequency.setValueAtTime(f, now);
      }
    }

    voice.glideStartHz = shouldGlide ? curHz : targetHz;
    voice.glideTargetHz = targetHz;
    voice.glideStartTime = now;
    voice.glideEndTime = shouldGlide ? now + glideTime : now;
    voice.lfoGain.gain.setTargetAtTime(this.params.modWheel * targetHz * 0.032, now, 0.02);

    if (!isLegato) {
      voice.vca.gain.cancelScheduledValues(now);
      voice.vca.gain.setValueAtTime(Math.max(0.0001, voice.vca.gain.value), now);
      voice.vca.gain.linearRampToValueAtTime(0.35 + velocity * 0.55, now + 0.008);
    }
  }

  _releaseVoice(voice, customRel = null) {
    if (!voice || voice.released || !this.ctx) return;
    voice.released = true;
    const now = this.ctx.currentTime;
    const rel = Math.max(0.02, customRel ?? this.params.release);
    voice.vca.gain.cancelScheduledValues(now);
    voice.vca.gain.setValueAtTime(Math.max(0.0001, voice.vca.gain.value), now);
    voice.vca.gain.exponentialRampToValueAtTime(0.0001, now + rel);

    const stopAt = now + rel + 0.03;
    voice.osc1.stop(stopAt);
    voice.osc2.stop(stopAt);
    voice.subOsc.stop(stopAt);
    voice.lfo.stop(stopAt);
  }

  noteOn(note, velocity = 0.85) {
    this._ensureCtx();

    // Update chest light gradual climb and note pulse
    this.avgVelocity = velocity;
    this.chestCharge = Math.min(1.0, this.chestCharge + 0.14 + 0.14 * velocity);
    this.notePulse = 1.0;

    if (!this.heldStack.some((n) => n.note === note)) {
      this.heldStack.push({ note, velocity });
    }

    if (this.params.monoLegato) {
      const hadActive = this.monoVoice !== null && !this.monoVoice.released;
      if (hadActive) {
        this._glideMonoVoice(this.monoVoice, note, velocity, true);
      } else {
        this.monoVoice = this._createVoice(note, velocity, this.lastMonoFreq);
      }
      this.lastMonoFreq = this._computeTargetHz(note);
    } else {
      if (this.polyVoices.has(note)) {
        this._releaseVoice(this.polyVoices.get(note), 0.02);
      }
      this.polyVoices.set(note, this._createVoice(note, velocity));
    }
  }

  noteOff(note) {
    this.heldStack = this.heldStack.filter((n) => n.note !== note);

    if (this.params.monoLegato) {
      if (this.heldStack.length > 0) {
        const prev = this.heldStack[this.heldStack.length - 1];
        if (this.monoVoice && !this.monoVoice.released) {
          this._glideMonoVoice(this.monoVoice, prev.note, prev.velocity, true);
          this.lastMonoFreq = this._computeTargetHz(prev.note);
        }
      } else if (this.monoVoice) {
        this._releaseVoice(this.monoVoice);
        this.monoVoice = null;
      }
    } else {
      const v = this.polyVoices.get(note);
      if (v) {
        this._releaseVoice(v);
        this.polyVoices.delete(note);
      }
    }
  }

  stepTelemetry(dt) {
    const activeCount = this.heldStack.length;
    if (activeCount > 0) {
      // Gradual climb while notes are held
      this.chestCharge = Math.min(1.0, this.chestCharge + (0.28 + 0.22 * this.avgVelocity) * dt);
    } else {
      // Smooth fade down to completely OFF when inactive
      this.chestCharge *= Math.exp(-dt / 0.65);
      if (this.chestCharge < 0.002) this.chestCharge = 0;
    }

    this.notePulse *= Math.exp(-dt / 0.16);
    if (this.notePulse < 0.002) this.notePulse = 0;

    let rms = 0;
    if (this.analyser && this.analyserData) {
      this.analyser.getFloatTimeDomainData(this.analyserData);
      let sum = 0;
      for (let i = 0; i < this.analyserData.length; i++) {
        sum += this.analyserData[i] * this.analyserData[i];
      }
      rms = Math.sqrt(sum / this.analyserData.length);
    }

    const targetMouth = Math.min(1.0, rms * 4.2 + (activeCount > 0 ? 0.18 : 0) + this.notePulse * 0.35);
    const mouthRate = targetMouth > this.mouthOpen ? 24 : 10;
    this.mouthOpen += (targetMouth - this.mouthOpen) * (1 - Math.exp(-mouthRate * dt));
    if (this.mouthOpen < 0.002) this.mouthOpen = 0;

    const activeNote = activeCount > 0 ? this.heldStack[activeCount - 1].note : 60;
    const targetTilt = Math.max(-1, Math.min(1, this.params.pitchWheel * 0.65 + (activeCount > 0 ? (activeNote - 60) / 24 : 0)));
    this.headTilt += (targetTilt - this.headTilt) * (1 - Math.exp(-12 * dt));

    const pitchedNote = activeNote + this.params.pitchWheel * this.params.bendRange;
    const targetAnger = activeCount > 0 ? Math.max(0, Math.min(1, (pitchedNote - 50) / 14)) : 0;
    const angerRate = targetAnger > this.anger ? 16 : 6.5;
    this.anger += (targetAnger - this.anger) * (1 - Math.exp(-angerRate * dt));
    if (this.anger < 0.002) this.anger = 0;

    return {
      chestCharge: this.chestCharge,
      mouthOpen: this.mouthOpen,
      notePulse: this.notePulse,
      headTilt: this.headTilt,
      anger: this.anger,
      pitchWheel: this.params.pitchWheel,
      modWheel: this.params.modWheel,
      activeNotes: activeCount,
      activeNoteName: activeCount > 0 ? midiToName(activeNote) : null
    };
  }
}

