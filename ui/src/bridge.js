import { DEFAULT_PARAMS, PRESETS, WebAudioSynth } from './webAudioSynth.js';

export class SynthBridge {
  constructor() {
    this.isJuce = Boolean(window.__JUCE__ && window.__JUCE__.backend);
    this.params = { ...DEFAULT_PARAMS };
    this.listeners = {
      telemetry: [],
      paramUpdate: []
    };

    this.webSynth = this.isJuce ? null : new WebAudioSynth(this.params);

    if (this.isJuce) {
      this._initJuceBridge();
    } else {
      this._initWebMidi();
      this._startWebTelemetryLoop();
    }
  }

  _initJuceBridge() {
    const backend = window.__JUCE__.backend;

    backend.addEventListener('telemetry', (data) => {
      for (const cb of this.listeners.telemetry) cb(data);
    });

    backend.addEventListener('paramUpdate', (data) => {
      if (data && typeof data === 'object') {
        Object.assign(this.params, data);
        for (const cb of this.listeners.paramUpdate) cb(this.params);
      }
    });

    this._callNative('requestState', []);
  }

  _callNative(name, args) {
    if (!this.isJuce) return;
    try {
      const fn = window.__JUCE__.backend.getNativeFunction
        ? window.__JUCE__.backend.getNativeFunction(name)
        : null;
      if (fn) {
        fn(...args);
      } else {
        window.__JUCE__.backend.emitEvent(name, args);
      }
    } catch (e) {
      console.warn('JUCE native call warning:', name, e);
    }
  }

  _initWebMidi() {
    if (!navigator.requestMIDIAccess) return;
    navigator
      .requestMIDIAccess()
      .then((access) => {
        for (const input of access.inputs.values()) {
          input.onmidimessage = (msg) => this._handleRawMidi(msg.data);
        }
        access.onstatechange = () => {
          for (const input of access.inputs.values()) {
            input.onmidimessage = (msg) => this._handleRawMidi(msg.data);
          }
        };
      })
      .catch(() => {});
  }

  _handleRawMidi(data) {
    if (!data || data.length < 2) return;
    const status = data[0] & 0xf0;
    const d1 = data[1];
    const d2 = data[2] ?? 0;

    if (status === 0x90 && d2 > 0) {
      this.webSynth.noteOn(d1, d2 / 127);
    } else if (status === 0x80 || (status === 0x90 && d2 === 0)) {
      this.webSynth.noteOff(d1);
    } else if (status === 0xe0 && data.length >= 3) {
      const val14 = (d2 << 7) | d1;
      const norm = (val14 - 8192) / 8192;
      this.setParam('pitchWheel', norm);
    } else if (status === 0xb0 && d1 === 1) {
      this.setParam('modWheel', d2 / 127);
    }
  }

  _startWebTelemetryLoop() {
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const telemetry = this.webSynth.stepTelemetry(dt);
      for (const cb of this.listeners.telemetry) cb(telemetry);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  onTelemetry(cb) {
    this.listeners.telemetry.push(cb);
  }

  onParamUpdate(cb) {
    this.listeners.paramUpdate.push(cb);
  }

  setParam(id, value) {
    this.params[id] = value;
    if (this.isJuce) {
      this._callNative('setParam', [id, typeof value === 'boolean' ? (value ? 1 : 0) : value]);
    } else if (this.webSynth) {
      this.webSynth.setParam(id, value);
    }
  }

  setPreset(index) {
    const idx = Math.max(0, Math.min(PRESETS.length - 1, Number(index) || 0));
    const preset = PRESETS[idx];
    this.params.presetIndex = idx;

    if (this.isJuce) {
      this._callNative('setPreset', [idx]);
    } else if (this.webSynth) {
      for (const [k, v] of Object.entries(preset)) {
        if (k !== 'name') {
          this.params[k] = v;
          this.webSynth.setParam(k, v);
        }
      }
      for (const cb of this.listeners.paramUpdate) cb(this.params);
    }
  }

  noteOn(note, velocity = 0.85) {
    if (this.isJuce) {
      this._callNative('noteEvent', [1, note, velocity]);
    } else if (this.webSynth) {
      this.webSynth.noteOn(note, velocity);
    }
  }

  noteOff(note) {
    if (this.isJuce) {
      this._callNative('noteEvent', [0, note, 0]);
    } else if (this.webSynth) {
      this.webSynth.noteOff(note);
    }
  }
}

