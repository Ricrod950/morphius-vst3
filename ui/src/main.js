import './style.css';
import { SynthBridge } from './bridge.js';
import { initControls } from './controls.js';
import { RobotScene } from './robotScene.js';

const bridge = new SynthBridge();
const { pitchWheelUI, modWheelUI } = initControls(bridge);

const viewport = document.getElementById('robot-viewport');
const loadingOverlay = document.getElementById('loading-overlay');
const energyFill = document.getElementById('energy-fill');
const energyPct = document.getElementById('energy-pct');
const midiStatus = document.getElementById('midi-status');
const midiLabel = document.getElementById('midi-label');

const robotScene = new RobotScene(viewport, () => {
  loadingOverlay.classList.add('is-hidden');
});

bridge.onTelemetry((telemetry) => {
  robotScene.setTelemetry(telemetry);

  const charge = Math.max(0, Math.min(1, telemetry.chestCharge || 0));
  document.documentElement.style.setProperty('--glow-level', charge.toFixed(3));
  energyFill.style.width = `${Math.round(charge * 100)}%`;
  energyPct.textContent = `${Math.round(charge * 100)}%`;

  const isActive = (telemetry.activeNotes || 0) > 0 || charge > 0.02;
  midiStatus.classList.toggle('is-active', isActive);
  midiLabel.textContent = (telemetry.activeNotes || 0) > 0
    ? (telemetry.activeNoteName || 'PLAYING')
    : charge > 0.02
      ? 'GLOW'
      : 'IDLE';

  if (typeof telemetry.pitchWheel === 'number') {
    pitchWheelUI.setValue(telemetry.pitchWheel);
  }
  if (typeof telemetry.modWheel === 'number') {
    modWheelUI.setValue(telemetry.modWheel);
  }
});

