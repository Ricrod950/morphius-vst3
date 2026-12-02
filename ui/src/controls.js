const SVG_NS = 'http://www.w3.org/2000/svg';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function createRotaryKnob({
  mount,
  min,
  max,
  defaultVal,
  log = false,
  compact = false,
  showNumbers = false,
  onChange
}) {
  if (compact) mount.classList.add('is-compact');

  const size = compact ? 66 : 78;
  const cx = size / 2;
  const cy = size / 2;
  const rInner = compact ? 22 : 25;
  const rOuter = compact ? 26 : 30;
  const rMajor = compact ? 28 : 32;

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'knob-svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);

  const totalTicks = 21;
  for (let i = 0; i < totalTicks; i++) {
    const frac = i / (totalTicks - 1);
    const deg = -135 + frac * 270;
    const rad = ((deg - 90) * Math.PI) / 180;
    const isMajor = i === 0 || i === 10 || i === totalTicks - 1;
    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('x1', (cx + Math.cos(rad) * rInner).toFixed(2));
    line.setAttribute('y1', (cy + Math.sin(rad) * rInner).toFixed(2));
    line.setAttribute('x2', (cx + Math.cos(rad) * (isMajor ? rMajor : rOuter)).toFixed(2));
    line.setAttribute('y2', (cy + Math.sin(rad) * (isMajor ? rMajor : rOuter)).toFixed(2));
    line.setAttribute('stroke', isMajor ? '#e4eaf2' : '#9ca6b8');
    line.setAttribute('stroke-width', isMajor ? '1.8' : '1.15');
    line.setAttribute('stroke-linecap', 'round');
    svg.appendChild(line);
  }

  if (showNumbers) {
    const labels = [
      { text: '0', x: cx - 18, y: size - 4 },
      { text: '5', x: cx, y: 8 },
      { text: '10', x: cx + 18, y: size - 4 }
    ];
    for (const lbl of labels) {
      const t = document.createElementNS(SVG_NS, 'text');
      t.setAttribute('x', lbl.x);
      t.setAttribute('y', lbl.y);
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('fill', '#dce2ec');
      t.setAttribute('font-size', '9');
      t.setAttribute('font-weight', '700');
      t.textContent = lbl.text;
      svg.appendChild(t);
    }
  }

  const capOuter = document.createElement('div');
  capOuter.className = 'knob-cap-outer';
  const capSilver = document.createElement('div');
  capSilver.className = 'knob-cap-silver';
  const pointer = document.createElement('div');
  pointer.className = 'knob-pointer';
  capSilver.appendChild(pointer);
  capOuter.appendChild(capSilver);
  mount.appendChild(svg);
  mount.appendChild(capOuter);

  const toNorm = (val) => {
    const v = clamp(val, min, max);
    if (log) {
      return Math.log(v / min) / Math.log(max / min);
    }
    return (v - min) / (max - min);
  };

  const fromNorm = (norm) => {
    const n = clamp(norm, 0, 1);
    if (log) {
      return min * Math.pow(max / min, n);
    }
    return min + n * (max - min);
  };

  let currentNorm = toNorm(defaultVal);

  const render = () => {
    const deg = -135 + currentNorm * 270;
    capSilver.style.transform = `rotate(${deg.toFixed(1)}deg)`;
  };
  render();

  let dragStartY = 0;
  let dragStartNorm = 0;
  let dragging = false;

  mount.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    dragging = true;
    dragStartY = e.clientY;
    dragStartNorm = currentNorm;
    mount.setPointerCapture(e.pointerId);
  });

  mount.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const sensitivity = e.shiftKey ? 420 : 150;
    const delta = (dragStartY - e.clientY) / sensitivity;
    currentNorm = clamp(dragStartNorm + delta, 0, 1);
    render();
    onChange(fromNorm(currentNorm));
  });

  const endDrag = () => {
    dragging = false;
  };
  mount.addEventListener('pointerup', endDrag);
  mount.addEventListener('pointercancel', endDrag);

  mount.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const step = (e.deltaY < 0 ? 1 : -1) * 0.03;
      currentNorm = clamp(currentNorm + step, 0, 1);
      render();
      onChange(fromNorm(currentNorm));
    },
    { passive: false }
  );

  mount.addEventListener('dblclick', () => {
    currentNorm = toNorm(defaultVal);
    render();
    onChange(defaultVal);
  });

  return {
    setValue(val) {
      currentNorm = toNorm(val);
      render();
    }
  };
}

function setupWheel({ element, notch, bipolar, onChange }) {
  let value = 0;
  let dragging = false;

  const render = (v) => {
    const normTop = bipolar ? 0.5 - v * 0.42 : 0.9 - v * 0.8;
    notch.style.top = `${(normTop * 100).toFixed(1)}%`;
    element.setAttribute('aria-valuenow', v.toFixed(2));
  };
  render(0);

  const updateFromClientY = (clientY) => {
    const rect = element.getBoundingClientRect();
    const frac = clamp((clientY - rect.top) / rect.height, 0, 1);
    value = bipolar ? clamp((0.5 - frac) * 2.25, -1, 1) : clamp(1 - frac, 0, 1);
    render(value);
    onChange(value);
  };

  element.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    dragging = true;
    element.setPointerCapture(e.pointerId);
    updateFromClientY(e.clientY);
  });

  element.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    updateFromClientY(e.clientY);
  });

  const finish = () => {
    if (!dragging) return;
    dragging = false;
    if (bipolar) {
      value = 0;
      render(0);
      onChange(0);
    }
  };
  element.addEventListener('pointerup', finish);
  element.addEventListener('pointercancel', finish);

  return {
    setValue(v) {
      if (!dragging) {
        value = v;
        render(v);
      }
    }
  };
}

function buildMiniKeyboard(container, bridge) {
  const startMidi = 48; // C3
  const endMidi = 72; // C5
  const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const keyElements = new Map();
  const activeNotes = new Set();

  const whites = [];
  for (let m = startMidi; m <= endMidi; m++) {
    const semi = m % 12;
    const isBlack = [1, 3, 6, 8, 10].includes(semi);
    if (!isBlack) whites.push(m);
  }

  whites.forEach((midi) => {
    const key = document.createElement('div');
    key.className = 'key-white';
    key.dataset.midi = String(midi);
    const oct = Math.floor(midi / 12) - 1;
    key.textContent = midi % 12 === 0 ? `C${oct}` : '';
    container.appendChild(key);
    keyElements.set(midi, key);
  });

  // Position black keys cleanly between white keys
  const whiteCount = whites.length;
  for (let m = startMidi; m <= endMidi; m++) {
    const semi = m % 12;
    if (![1, 3, 6, 8, 10].includes(semi)) continue;
    const leftWhiteIdx = whites.findIndex((w) => w === m - 1);
    const key = document.createElement('div');
    key.className = 'key-black';
    key.dataset.midi = String(m);
    const widthPct = (100 / whiteCount) * 0.64;
    const leftPct = ((leftWhiteIdx + 1) / whiteCount) * 100 - widthPct / 2;
    key.style.width = `${widthPct.toFixed(2)}%`;
    key.style.left = `${leftPct.toFixed(2)}%`;
    key.title = `${noteNames[semi]}${Math.floor(m / 12) - 1}`;
    container.appendChild(key);
    keyElements.set(m, key);
  }

  const pressNote = (midi) => {
    if (activeNotes.has(midi)) return;
    activeNotes.add(midi);
    const el = keyElements.get(midi);
    if (el) el.classList.add('is-pressed');
    bridge.noteOn(midi, 0.86);
  };

  const releaseNote = (midi) => {
    if (!activeNotes.has(midi)) return;
    activeNotes.delete(midi);
    const el = keyElements.get(midi);
    if (el) el.classList.remove('is-pressed');
    bridge.noteOff(midi);
  };

  let pointerDown = false;
  let pointerNote = null;
  const heldKeyCodes = new Map();

  const isMidiHeldByKeyboard = (midi) => {
    for (const m of heldKeyCodes.values()) {
      if (m === midi) return true;
    }
    return false;
  };

  const releaseIfUnused = (midi) => {
    if (pointerNote === midi || isMidiHeldByKeyboard(midi)) return;
    releaseNote(midi);
  };

  const getMidiFromPoint = (x, y) => {
    const el = document.elementFromPoint(x, y);
    if (el && el.dataset && el.dataset.midi) {
      return Number(el.dataset.midi);
    }
    return null;
  };

  container.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (document.activeElement && document.activeElement !== document.body) {
      document.activeElement.blur();
    }
    pointerDown = true;
    container.setPointerCapture(e.pointerId);
    const keyEl = e.target?.closest?.('[data-midi]');
    const m = keyEl ? Number(keyEl.dataset.midi) : getMidiFromPoint(e.clientX, e.clientY);
    if (m !== null) {
      pointerNote = m;
      pressNote(m);
    }
  });

  container.addEventListener('pointermove', (e) => {
    if (!pointerDown) return;
    const m = getMidiFromPoint(e.clientX, e.clientY);
    if (m !== pointerNote) {
      const prev = pointerNote;
      pointerNote = m;
      if (prev !== null) releaseIfUnused(prev);
      if (m !== null) pressNote(m);
    }
  });

  const endPointer = () => {
    if (!pointerDown) return;
    pointerDown = false;
    const prev = pointerNote;
    pointerNote = null;
    if (prev !== null) releaseIfUnused(prev);
  };
  container.addEventListener('pointerup', endPointer);
  container.addEventListener('pointercancel', endPointer);

  // Computer keyboard mapping (C3..E4)
  const keyMap = {
    KeyA: 48,
    KeyW: 49,
    KeyS: 50,
    KeyE: 51,
    KeyD: 52,
    KeyF: 53,
    KeyT: 54,
    KeyG: 55,
    KeyY: 56,
    KeyH: 57,
    KeyU: 58,
    KeyJ: 59,
    KeyK: 60,
    KeyO: 61,
    KeyL: 62,
    KeyP: 63,
    Semicolon: 64
  };

  const releaseAllNotes = () => {
    pointerDown = false;
    pointerNote = null;
    heldKeyCodes.clear();
    for (const m of Array.from(activeNotes)) {
      releaseNote(m);
    }
  };

  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    const midi = keyMap[e.code];
    if (midi !== undefined) {
      if (document.activeElement && document.activeElement !== document.body) {
        document.activeElement.blur();
      }
      e.preventDefault();
      heldKeyCodes.set(e.code, midi);
      pressNote(midi);
    }
  });

  window.addEventListener('keyup', (e) => {
    const midi = heldKeyCodes.get(e.code) ?? keyMap[e.code];
    if (heldKeyCodes.has(e.code)) {
      heldKeyCodes.delete(e.code);
    }
    if (midi !== undefined) {
      releaseIfUnused(midi);
    }
  });

  window.addEventListener('blur', releaseAllNotes);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAllNotes();
  });
}

function formatCutoff(hz) {
  return hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : `${Math.round(hz)} Hz`;
}

function formatRelease(sec) {
  return sec >= 1 ? `${sec.toFixed(2)} s` : `${Math.round(sec * 1000)} ms`;
}

export function initControls(bridge) {
  const monoBtn = document.getElementById('mono-btn');
  const modeSwitch = document.getElementById('mode-switch');
  const modeN = document.getElementById('mode-n');
  const modeS = document.getElementById('mode-s');
  const bendLcd = document.getElementById('bend-lcd');
  const bendUp = document.getElementById('bend-up');
  const bendDown = document.getElementById('bend-down');
  const presetSelect = document.getElementById('preset-select');

  const valCutoff = document.getElementById('val-cutoff');
  const valReso = document.getElementById('val-resonance');
  const valSubDrive = document.getElementById('val-subDrive');
  const valRelease = document.getElementById('val-release');
  const valOutput = document.getElementById('val-outputGain');

  const knobs = {};

  knobs.portamento = createRotaryKnob({
    mount: document.getElementById('knob-portamento'),
    min: 0,
    max: 10,
    defaultVal: bridge.params.portamento,
    showNumbers: true,
    onChange: (v) => bridge.setParam('portamento', Number(v.toFixed(2)))
  });

  knobs.cutoff = createRotaryKnob({
    mount: document.getElementById('knob-cutoff'),
    min: 60,
    max: 18000,
    defaultVal: bridge.params.cutoff,
    log: true,
    compact: true,
    onChange: (v) => {
      valCutoff.textContent = formatCutoff(v);
      bridge.setParam('cutoff', Math.round(v));
    }
  });

  knobs.resonance = createRotaryKnob({
    mount: document.getElementById('knob-resonance'),
    min: 0,
    max: 0.92,
    defaultVal: bridge.params.resonance,
    compact: true,
    onChange: (v) => {
      valReso.textContent = `${Math.round((v / 0.92) * 100)}%`;
      bridge.setParam('resonance', Number(v.toFixed(3)));
    }
  });

  knobs.subDrive = createRotaryKnob({
    mount: document.getElementById('knob-subDrive'),
    min: 0,
    max: 1,
    defaultVal: bridge.params.subDrive,
    compact: true,
    onChange: (v) => {
      valSubDrive.textContent = `${Math.round(v * 100)}%`;
      bridge.setParam('subDrive', Number(v.toFixed(3)));
    }
  });

  knobs.release = createRotaryKnob({
    mount: document.getElementById('knob-release'),
    min: 0.02,
    max: 1.8,
    defaultVal: bridge.params.release,
    log: true,
    compact: true,
    onChange: (v) => {
      valRelease.textContent = formatRelease(v);
      bridge.setParam('release', Number(v.toFixed(3)));
    }
  });

  knobs.outputGain = createRotaryKnob({
    mount: document.getElementById('knob-outputGain'),
    min: 0,
    max: 1,
    defaultVal: bridge.params.outputGain,
    compact: true,
    onChange: (v) => {
      valOutput.textContent = `${Math.round(v * 100)}%`;
      bridge.setParam('outputGain', Number(v.toFixed(3)));
    }
  });

  const pitchWheelUI = setupWheel({
    element: document.getElementById('wheel-pitch'),
    notch: document.getElementById('notch-pitch'),
    bipolar: true,
    onChange: (v) => bridge.setParam('pitchWheel', Number(v.toFixed(3)))
  });

  const modWheelUI = setupWheel({
    element: document.getElementById('wheel-mod'),
    notch: document.getElementById('notch-mod'),
    bipolar: false,
    onChange: (v) => bridge.setParam('modWheel', Number(v.toFixed(3)))
  });

  monoBtn.addEventListener('click', () => {
    const next = !bridge.params.monoLegato;
    bridge.setParam('monoLegato', next);
    syncUI(bridge.params);
    monoBtn.blur();
  });

  modeSwitch.addEventListener('click', () => {
    const next = bridge.params.mode === 1 ? 0 : 1;
    bridge.setParam('mode', next);
    syncUI(bridge.params);
    modeSwitch.blur();
  });

  bendUp.addEventListener('click', () => {
    const next = clamp((bridge.params.bendRange || 3) + 1, 1, 24);
    bridge.setParam('bendRange', next);
    syncUI(bridge.params);
    bendUp.blur();
  });

  bendDown.addEventListener('click', () => {
    const next = clamp((bridge.params.bendRange || 3) - 1, 1, 24);
    bridge.setParam('bendRange', next);
    syncUI(bridge.params);
    bendDown.blur();
  });

  presetSelect.addEventListener('change', (e) => {
    bridge.setPreset(Number(e.target.value));
    presetSelect.blur();
  });

  function syncUI(p) {
    monoBtn.classList.toggle('is-on', Boolean(p.monoLegato));
    monoBtn.setAttribute('aria-pressed', String(Boolean(p.monoLegato)));

    const isS = Number(p.mode) === 1;
    modeSwitch.setAttribute('aria-checked', String(isS));
    modeN.classList.toggle('is-active', !isS);
    modeS.classList.toggle('is-active', isS);

    bendLcd.textContent = String(Math.round(p.bendRange));
    presetSelect.value = String(Math.round(p.presetIndex || 0));

    knobs.portamento.setValue(p.portamento);
    knobs.cutoff.setValue(p.cutoff);
    knobs.resonance.setValue(p.resonance);
    knobs.subDrive.setValue(p.subDrive);
    knobs.release.setValue(p.release);
    knobs.outputGain.setValue(p.outputGain);

    valCutoff.textContent = formatCutoff(p.cutoff);
    valReso.textContent = `${Math.round((p.resonance / 0.92) * 100)}%`;
    valSubDrive.textContent = `${Math.round(p.subDrive * 100)}%`;
    valRelease.textContent = formatRelease(p.release);
    valOutput.textContent = `${Math.round(p.outputGain * 100)}%`;

    pitchWheelUI.setValue(p.pitchWheel || 0);
    modWheelUI.setValue(p.modWheel || 0);
  }

  bridge.onParamUpdate((params) => syncUI(params));
  syncUI(bridge.params);
  buildMiniKeyboard(document.getElementById('mini-keyboard'), bridge);

  return { pitchWheelUI, modWheelUI };
}

