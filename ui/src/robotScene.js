import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

export class RobotScene {
  constructor(container, onLoaded) {
    this.container = container;
    this.onLoaded = onLoaded;

    this.uniforms = {
      uTime: { value: 0 },
      uGlow: { value: 0 },
      uMouth: { value: 0 },
      uPulse: { value: 0 },
      uHeadTilt: { value: 0 },
      uAnger: { value: 0 },
      uGlowColor: { value: new THREE.Color(0x00e5ff) }
    };

    this.targetTelemetry = {
      chestCharge: 0,
      mouthOpen: 0,
      notePulse: 0,
      headTilt: 0,
      anger: 0
    };

    this.smoothState = {
      chestCharge: 0,
      mouthOpen: 0,
      notePulse: 0,
      headTilt: 0,
      anger: 0
    };

    this.clock = new THREE.Clock();
    this.robotGroup = new THREE.Group();
    this.defaultCamPos = new THREE.Vector3(0, 0.16, 2.38);
    this.defaultTarget = new THREE.Vector3(0, 0.04, 0);

    this._initRenderer();
    this._initLights();
    this._initPedestal();
    this._loadModel();
    this._bindResize();
    this._animate();
  }

  _initRenderer() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(33, w / h, 0.1, 20);
    this.camera.position.copy(this.defaultCamPos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 1.55;
    this.controls.maxDistance = 3.2;
    this.controls.minPolarAngle = Math.PI * 0.30;
    this.controls.maxPolarAngle = Math.PI * 0.62;
    this.controls.minAzimuthAngle = -Math.PI * 0.42;
    this.controls.maxAzimuthAngle = Math.PI * 0.42;
    this.controls.target.copy(this.defaultTarget);
    this.controls.update();

    this.renderer.domElement.addEventListener('dblclick', () => {
      this.camera.position.copy(this.defaultCamPos);
      this.controls.target.copy(this.defaultTarget);
      this.controls.update();
    });

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.72, 0.42, 0.86);
    this.composer.addPass(this.bloomPass);
  }

  _initLights() {
    const hemi = new THREE.HemisphereLight(0x88a4c8, 0x161820, 0.75);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xeaf2ff, 1.55);
    keyLight.position.set(1.8, 2.4, 2.6);
    this.scene.add(keyLight);

    const rimLeft = new THREE.DirectionalLight(0x4b77a8, 0.95);
    rimLeft.position.set(-2.2, 1.1, -1.6);
    this.scene.add(rimLeft);

    const rimRight = new THREE.DirectionalLight(0x63768f, 0.65);
    rimRight.position.set(2.0, 0.4, -1.5);
    this.scene.add(rimRight);

    // Real dynamic light radiating from Tiny Titan's chest reactor
    this.chestPointLight = new THREE.PointLight(0x00e5ff, 0, 1.65, 1.8);
    this.chestPointLight.position.set(0, -0.075, 0.31);
    this.robotGroup.add(this.chestPointLight);

    this.scene.add(this.robotGroup);
  }

  _initPedestal() {
    const baseGeo = new THREE.CylinderGeometry(0.68, 0.76, 0.055, 64);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x11141a,
      metalness: 0.82,
      roughness: 0.34
    });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.set(0, -0.68, 0);
    this.scene.add(base);

    const ringGeo = new THREE.TorusGeometry(0.66, 0.008, 12, 72);
    this.ringMat = new THREE.MeshStandardMaterial({
      color: 0x0b161c,
      emissive: new THREE.Color(0x00e5ff),
      emissiveIntensity: 0,
      metalness: 0.5,
      roughness: 0.25
    });
    const ring = new THREE.Mesh(ringGeo, this.ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, -0.652, 0);
    this.scene.add(ring);
  }

  _loadModel() {
    const loader = new GLTFLoader();
    loader.load(
      './tiny-titan.glb',
      (gltf) => {
        const model = gltf.scene;
        model.traverse((obj) => {
          if (obj.isMesh && obj.material) {
            this._injectRobotShader(obj.material);
            obj.material.needsUpdate = true;
          }
        });

        this.robotGroup.add(model);
        if (this.onLoaded) this.onLoaded();
      },
      undefined,
      (err) => {
        console.error('Error loading tiny-titan.glb:', err);
        if (this.onLoaded) this.onLoaded(err);
      }
    );
  }

  _injectRobotShader(material) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.uniforms.uTime;
      shader.uniforms.uGlow = this.uniforms.uGlow;
      shader.uniforms.uMouth = this.uniforms.uMouth;
      shader.uniforms.uPulse = this.uniforms.uPulse;
      shader.uniforms.uHeadTilt = this.uniforms.uHeadTilt;
      shader.uniforms.uAnger = this.uniforms.uAnger;
      shader.uniforms.uGlowColor = this.uniforms.uGlowColor;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          uniform float uGlow;
          uniform float uMouth;
          uniform float uPulse;
          uniform float uHeadTilt;
          uniform float uAnger;
          varying vec3 vLocalPos;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vLocalPos = position;

          // Subtle idle breathing across upper body
          float breathe = sin(uTime * 1.8) * 0.0055 * smoothstep(-0.30, 0.15, position.y);
          transformed.y += breathe;

          // Lower jaw / mouth opening synced to synth envelope
          float mouthX = exp(-(position.x * position.x) / (2.0 * 0.082 * 0.082));
          float mouthY = smoothstep(0.070, 0.115, position.y) * (1.0 - smoothstep(0.165, 0.215, position.y));
          float mouthZ = smoothstep(0.135, 0.215, position.z);
          float mouthMask = mouthX * mouthY * mouthZ;
          transformed.y -= mouthMask * uMouth * 0.028;
          transformed.z += mouthMask * uMouth * 0.011;

          // Pitch-driven angry expression (serious when uAnger = 0, fierce V-brow, snarl & glare as notes rise)
          float innerBrow =
            smoothstep(0.125, 0.030, abs(position.x)) *
            smoothstep(0.285, 0.330, position.y) *
            (1.0 - smoothstep(0.375, 0.420, position.y)) *
            smoothstep(0.175, 0.230, position.z);
          transformed.y -= innerBrow * uAnger * 0.072;
          transformed.z += innerBrow * uAnger * 0.028;

          float outerBrow =
            smoothstep(0.125, 0.165, abs(position.x)) *
            smoothstep(0.245, 0.200, abs(position.x)) *
            smoothstep(0.295, 0.340, position.y) *
            (1.0 - smoothstep(0.385, 0.430, position.y)) *
            smoothstep(0.165, 0.220, position.z);
          transformed.y += outerBrow * uAnger * 0.036;

          float lowerEyeSquint =
            smoothstep(0.045, 0.075, abs(position.x)) *
            smoothstep(0.205, 0.170, abs(position.x)) *
            smoothstep(0.215, 0.245, position.y) *
            (1.0 - smoothstep(0.265, 0.290, position.y)) *
            smoothstep(0.185, 0.230, position.z);
          transformed.y += lowerEyeSquint * uAnger * 0.024;

          float mouthFrown =
            smoothstep(0.060, 0.095, abs(position.x)) *
            smoothstep(0.160, 0.125, abs(position.x)) *
            smoothstep(0.095, 0.130, position.y) *
            (1.0 - smoothstep(0.170, 0.205, position.y)) *
            smoothstep(0.165, 0.210, position.z);
          transformed.y -= mouthFrown * uAnger * 0.024;

          float upperLipSnarl =
            smoothstep(0.060, 0.018, abs(position.x)) *
            smoothstep(0.145, 0.172, position.y) *
            (1.0 - smoothstep(0.195, 0.222, position.y)) *
            smoothstep(0.175, 0.220, position.z);
          transformed.y += upperLipSnarl * uAnger * 0.012;
          transformed.z += upperLipSnarl * uAnger * 0.008;

          // Head nod + musical pitch tilt + fierce forward lean anchored at neck (y ~ 0.07)
          float headMask = smoothstep(0.055, 0.145, position.y);
          if (headMask > 0.001) {
            vec3 pHead = transformed - vec3(0.0, 0.07, 0.0);
            float nod = uPulse * 0.095 + uAnger * 0.145 + uGlow * 0.025 * sin(uTime * 4.5);
            float cn = cos(nod);
            float sn = sin(nod);
            float ny = pHead.y * cn - pHead.z * sn;
            float nz = pHead.y * sn + pHead.z * cn;
            pHead.y = ny;
            pHead.z = nz;

            float tilt = uHeadTilt * 0.085;
            float ct = cos(tilt);
            float st = sin(tilt);
            float tx = pHead.x * ct - pHead.y * st;
            float ty = pHead.x * st + pHead.y * ct;
            pHead.x = tx;
            pHead.y = ty;
            pHead.x += sin(uTime * 34.0) * 0.0045 * uAnger * uGlow;

            transformed = mix(transformed, pHead + vec3(0.0, 0.07, 0.0), headMask);
          }

          // Micro energy pulse on chest core
          float chestGeo = smoothstep(0.135, 0.04, abs(position.x))
                         * smoothstep(-0.205, -0.10, position.y)
                         * (1.0 - smoothstep(-0.02, 0.04, position.y))
                         * smoothstep(0.13, 0.20, position.z);
          transformed.z += chestGeo * (uPulse * 0.008 + uGlow * 0.0035 * sin(uTime * 8.0));`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uGlow;
          uniform float uPulse;
          uniform float uAnger;
          uniform vec3 uGlowColor;
          varying vec3 vLocalPos;`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          float chestBox =
            smoothstep(0.145, 0.095, abs(vLocalPos.x)) *
            smoothstep(-0.215, -0.165, vLocalPos.y) *
            (1.0 - smoothstep(0.005, 0.045, vLocalPos.y)) *
            smoothstep(0.115, 0.165, vLocalPos.z);

          float cyanDiff = diffuseColor.b - diffuseColor.r;
          float greenDiff = diffuseColor.g - diffuseColor.r;
          float cyanKey = smoothstep(0.05, 0.22, cyanDiff) *
                          smoothstep(0.04, 0.18, greenDiff) *
                          smoothstep(0.12, 0.36, diffuseColor.b);
          float chestMask = clamp(chestBox * cyanKey, 0.0, 1.0);

          vec3 unlitCore = vec3(0.014, 0.020, 0.028);
          vec3 litCore = mix(unlitCore, max(diffuseColor.rgb, uGlowColor * 0.78), smoothstep(0.0, 0.65, uGlow));
          diffuseColor.rgb = mix(diffuseColor.rgb, litCore, chestMask);

          float eyeRegion =
            smoothstep(0.038, 0.048, abs(vLocalPos.x)) *
            smoothstep(0.222, 0.208, abs(vLocalPos.x)) *
            smoothstep(0.218, 0.230, vLocalPos.y) *
            (1.0 - smoothstep(0.380, 0.394, vLocalPos.y)) *
            smoothstep(0.185, 0.200, vLocalPos.z) *
            (1.0 - smoothstep(0.288, 0.302, vLocalPos.z));

          float eyeMinC = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
          float eyeMaxC = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
          float eyeChroma = eyeMaxC - eyeMinC;
          float skinReject = 1.0 - smoothstep(0.055, 0.095, diffuseColor.r - diffuseColor.b);
          float eyeWhiteKey = smoothstep(0.24, 0.34, eyeMinC) * (1.0 - smoothstep(0.08, 0.14, eyeChroma)) * skinReject;
          float eyeMask = clamp(eyeRegion * eyeWhiteKey, 0.0, 1.0);

          float angryLidY = mix(0.415, 0.246 + (abs(vLocalPos.x) - 0.050) * 0.68, uAnger);
          float topCut = smoothstep(angryLidY - 0.006, angryLidY + 0.006, vLocalPos.y);
          float angryBotY = mix(0.210, 0.244 + (abs(vLocalPos.x) - 0.050) * 0.14, uAnger);
          float botCut = (1.0 - smoothstep(angryBotY - 0.006, angryBotY + 0.006, vLocalPos.y)) * smoothstep(0.05, 0.35, uAnger);
          float angryLidCut = clamp(max(topCut, botCut), 0.0, 1.0);
          float visibleEyeMask = eyeMask * (1.0 - angryLidCut);
          float browLidOverlay = eyeMask * angryLidCut * smoothstep(0.02, 0.18, uAnger);

          vec3 unlitEye = vec3(0.020, 0.024, 0.032);
          vec3 litEye = mix(unlitEye, vec3(0.97, 0.99, 1.0), smoothstep(0.0, 0.65, uGlow));
          diffuseColor.rgb = mix(diffuseColor.rgb, litEye, visibleEyeMask);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.014, 0.018), browLidOverlay);`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          float energyCurve = pow(clamp(uGlow, 0.0, 1.0), 1.35);
          float hotspot = smoothstep(0.65, 1.0, uGlow);
          vec3 coreGlowCol = mix(uGlowColor, vec3(0.70, 0.98, 1.0), hotspot * 0.55);
          float emissiveAmp = energyCurve * 3.5 + uPulse * 0.85 * uGlow;
          totalEmissiveRadiance += coreGlowCol * emissiveAmp * chestMask;

          vec3 eyeGlowCol = vec3(0.98, 0.99, 1.0);
          float eyeEmissiveAmp = energyCurve * (0.95 + uAnger * 0.35) + uPulse * 0.18 * uGlow;
          totalEmissiveRadiance += eyeGlowCol * eyeEmissiveAmp * visibleEyeMask;`
        );
    };
  }

  setTelemetry(data) {
    if (!data) return;
    if (typeof data.chestCharge === 'number') this.targetTelemetry.chestCharge = data.chestCharge;
    if (typeof data.mouthOpen === 'number') this.targetTelemetry.mouthOpen = data.mouthOpen;
    if (typeof data.notePulse === 'number') this.targetTelemetry.notePulse = data.notePulse;
    if (typeof data.headTilt === 'number') this.targetTelemetry.headTilt = data.headTilt;
    if (typeof data.anger === 'number') this.targetTelemetry.anger = data.anger;
  }

  _bindResize() {
    const handleResize = () => {
      const w = Math.max(1, this.container.clientWidth);
      const h = Math.max(1, this.container.clientHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
      this.bloomPass.setSize(w, h);
    };

    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(handleResize);
      this._ro.observe(this.container);
    } else {
      window.addEventListener('resize', handleResize);
    }
  }

  _animate() {
    requestAnimationFrame(() => this._animate());

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;
    const lerpRate = 1 - Math.exp(-24 * dt);

    this.smoothState.chestCharge += (this.targetTelemetry.chestCharge - this.smoothState.chestCharge) * lerpRate;
    this.smoothState.mouthOpen += (this.targetTelemetry.mouthOpen - this.smoothState.mouthOpen) * lerpRate;
    this.smoothState.notePulse += (this.targetTelemetry.notePulse - this.smoothState.notePulse) * lerpRate;
    this.smoothState.headTilt += (this.targetTelemetry.headTilt - this.smoothState.headTilt) * lerpRate;
    this.smoothState.anger += (this.targetTelemetry.anger - this.smoothState.anger) * lerpRate;

    const glow = this.smoothState.chestCharge < 0.002 ? 0 : this.smoothState.chestCharge;

    this.uniforms.uTime.value = t;
    this.uniforms.uGlow.value = glow;
    this.uniforms.uMouth.value = this.smoothState.mouthOpen;
    this.uniforms.uPulse.value = this.smoothState.notePulse;
    this.uniforms.uHeadTilt.value = this.smoothState.headTilt;
    this.uniforms.uAnger.value = this.smoothState.anger;

    // Physical lighting & pedestal reaction
    this.chestPointLight.intensity = glow * 3.8 + this.smoothState.notePulse * glow * 1.1;
    this.ringMat.emissiveIntensity = glow * 2.2;

    // Gentle living hover / groove motion on the entire robot
    this.robotGroup.position.y = Math.sin(t * 1.65) * 0.012 + this.smoothState.notePulse * 0.01;
    this.robotGroup.rotation.y = Math.sin(t * 0.85) * 0.035 + this.smoothState.headTilt * 0.06;

    this.controls.update();
    this.composer.render();
  }
}

