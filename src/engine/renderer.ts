import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { WEAPONS } from '../data/weapons';
import type {
  BloodDecal,
  Bullet,
  GameState,
  Grenade,
  Particle,
  Pickup,
  PlayerState,
  WeatherKind,
  WorldData,
} from '../types/game';
import { DEFAULT_SETTINGS, type GameSettings } from '../types/settings';
import type { WeaponId } from '../types/weapons';
import {
  buildCharacterRig,
  buildWorldScene,
  syncEnemyRigs,
  syncFaunaRigs,
  WORLD_SCALE,
  type BuiltWorldScene,
  type CharacterRig,
} from './sceneBuilders';
import { createOvercastEnvTexture, createTextureLibrary, type TextureLibrary } from './textures';
import { updateOcclusionFade } from './assetSpawner';
import { isTouchDevice } from './input';

export interface AimPreviewState {
  active: boolean;
  length: number;
  targetX?: number;
  targetY?: number;
}

export interface RenderFrameParams {
  state: GameState;
  world: WorldData;
  player: PlayerState;
  bullets: Bullet[];
  grenades?: Grenade[];
  particles: Particle[];
  blood: BloodDecal[];
  cameraX: number;
  cameraY: number;
  cameraAngle?: number;
  shake: number;
  hurtTimer: number;
  sectorCleared: boolean;
  extractionTimer: number;
  timeSec: number;
  zoom: number;
  settings: GameSettings;
  aimPreview?: AimPreviewState;
  firstPersonPitch?: number;
}

const MAX_BULLETS = 180;
const MAX_GRENADES = 24;
const MAX_PARTICLES = 500;
const MAX_BLOOD = 80;
const WEATHER_COUNT = 900;





function probeSoftwareWebGL(): boolean {
  try {
    const testCanvas = document.createElement('canvas');
    const gl =
      (testCanvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (testCanvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return true;
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    let isSw = false;
    if (debugInfo) {
      const rendererName = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '');
      isSw = /SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(rendererName);
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return isSw;
  } catch {
    return false;
  }
}

export class IsometricRenderer {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private envRenderTarget: THREE.WebGLRenderTarget;
  private texLib: TextureLibrary;

  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private fog: THREE.FogExp2;

  private builtWorld: BuiltWorldScene | null = null;
  private activeWorld: WorldData | null = null;
  private activeAtmosphereKey: string | null = null;

  private playerRig: CharacterRig;
  private extractArrow: THREE.Mesh;
  private extractBeaconBeam: THREE.Mesh;
  private aimLaser: THREE.Mesh;
  private aimTargetRing: THREE.Mesh;
  private hurtEl: HTMLElement | null;

  // Dynamic object pools (InstancedMesh)
  private bulletPool: THREE.InstancedMesh;
  private grenadePool: THREE.InstancedMesh;
  private particlePool: THREE.InstancedMesh;
  private bloodPool: THREE.InstancedMesh;

  // Dynamic pickup templates
  private dynamicAmmoGeo: THREE.BoxGeometry;
  private dynamicAmmoMat: THREE.MeshStandardMaterial;
  private dynamicMedGeo: THREE.BoxGeometry;
  private dynamicMedMat: THREE.MeshStandardMaterial;
  private dynamicWeaponCaseGeo: THREE.BoxGeometry;
  private dynamicWeaponCaseMat: THREE.MeshStandardMaterial;
  private dynamicWeaponAccentGeo: THREE.BoxGeometry;
  private dynamicWeaponAccentMat: THREE.MeshStandardMaterial;

  // 3D atmospheric weather particles
  private weatherPoints: THREE.Points;
  private weatherPositions: Float32Array;
  private weatherMat: THREE.PointsMaterial;
  private lastWeatherTime = 0;

  // Reusable scratch objects (zero per-frame allocations)
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -16 * WORLD_SCALE);
  private groundAimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -2 * WORLD_SCALE);
  private aimHit = new THREE.Vector3();

  public width = window.innerWidth;
  public height = window.innerHeight;
  private isSoftwareGl: boolean;
  private isMobile: boolean;
  private lastQuality: GameSettings['quality'] = DEFAULT_SETTINGS.quality;
  private lastScale: GameSettings['resolutionScale'] = DEFAULT_SETTINGS.resolutionScale;
  private lastShadows: boolean = DEFAULT_SETTINGS.shadows;
  private debugFenceColliders = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.isSoftwareGl = probeSoftwareWebGL();
    this.isMobile = isTouchDevice();
    this.hurtEl = document.getElementById('hurt-flash');

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isSoftwareGl && !this.isMobile,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.52;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = this.isMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(0x3e525d, 0.0038);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(0x3e525d);

    // Narrow-FOV isometric 3D perspective camera (works cleanly with SSAOPass & FogExp2)
    this.camera = new THREE.PerspectiveCamera(26, Math.max(1, this.width) / Math.max(1, this.height), 6, 220);

    // Moody post-apocalyptic overcast sky environment reflections (bright daylight overcast)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const skyEnvTex = createOvercastEnvTexture();
    this.envRenderTarget = pmrem.fromEquirectangular(skyEnvTex);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 1.05;
    skyEnvTex.dispose();
    pmrem.dispose();

    const maxAniso = this.isSoftwareGl
      ? 1
      : Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.texLib = createTextureLibrary(maxAniso);

    // Lighting: Cool overcast sky hemisphere + angled warm/cloudy directional sunlight with long shadows
    this.hemiLight = new THREE.HemisphereLight(0xc2daf2, 0x6e5c46, 1.35);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5e1, 3.8);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 115;
    const d = 38;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Player 3D articulated rig
    this.playerRig = buildCharacterRig({
      scale: 1.0,
      palette: {
        skin: [204, 174, 148],
        top: [108, 128, 102],
        legs: [52, 60, 48],
        hat: [76, 90, 70],
      },
      hasWeapon: true,
      isPlayer: true,
      isTank: false,
    });
    this.scene.add(this.playerRig.root);

    // Extraction beacon beam & floating directional arrow
    const beamGeo = new THREE.CylinderGeometry(0.45, 0.85, 16, 12, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x7fc27a,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.extractBeaconBeam = new THREE.Mesh(beamGeo, beamMat);
    this.extractBeaconBeam.visible = false;
    this.scene.add(this.extractBeaconBeam);

    const arrowGeo = new THREE.ConeGeometry(0.28, 0.72, 4);
    arrowGeo.rotateZ(-Math.PI / 2);
    this.extractArrow = new THREE.Mesh(
      arrowGeo,
      new THREE.MeshBasicMaterial({ color: 0x8ef086, transparent: true, opacity: 0.9 }),
    );
    this.extractArrow.visible = false;
    this.scene.add(this.extractArrow);

    // Mobile twin-stick aim laser sight & target lock ring
    const aimLaserGeo = new THREE.PlaneGeometry(1, 0.14);
    aimLaserGeo.translate(0.5, 0, 0);
    aimLaserGeo.rotateX(-Math.PI / 2);
    this.aimLaser = new THREE.Mesh(
      aimLaserGeo,
      new THREE.MeshBasicMaterial({
        color: 0xe0bb4e,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
    );
    this.aimLaser.visible = false;
    this.scene.add(this.aimLaser);

    const aimRingGeo = new THREE.RingGeometry(0.55, 0.75, 24);
    aimRingGeo.rotateX(-Math.PI / 2);
    this.aimTargetRing = new THREE.Mesh(
      aimRingGeo,
      new THREE.MeshBasicMaterial({
        color: 0xcf5a3e,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.aimTargetRing.visible = false;
    this.scene.add(this.aimTargetRing);

    // Pooled InstancedMeshes for bullets, particles & blood decals
    const bulletGeo = new THREE.BoxGeometry(0.55, 0.09, 0.09);
    const bulletMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.bulletPool = new THREE.InstancedMesh(bulletGeo, bulletMat, MAX_BULLETS);
    this.bulletPool.count = 0;
    this.bulletPool.frustumCulled = false;
    for (let i = 0; i < MAX_BULLETS; i++) {
      this.bulletPool.setColorAt(i, this.tmpColor.setHex(0xffd886));
    }
    if (this.bulletPool.instanceColor) this.bulletPool.instanceColor.needsUpdate = true;
    this.scene.add(this.bulletPool);

    const grenGeo = new THREE.SphereGeometry(0.18, 10, 8);
    const grenMat = new THREE.MeshStandardMaterial({
      color: 0x45583a,
      roughness: 0.55,
      metalness: 0.35,
    });
    this.grenadePool = new THREE.InstancedMesh(grenGeo, grenMat, MAX_GRENADES);
    this.grenadePool.count = 0;
    this.grenadePool.castShadow = true;
    this.grenadePool.frustumCulled = false;
    this.scene.add(this.grenadePool);

    const ptGeo = new THREE.IcosahedronGeometry(1, 0);
    const ptMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particlePool = new THREE.InstancedMesh(ptGeo, ptMat, MAX_PARTICLES);
    this.particlePool.count = 0;
    this.particlePool.frustumCulled = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particlePool.setColorAt(i, this.tmpColor.setHex(0x888888));
    }
    if (this.particlePool.instanceColor) this.particlePool.instanceColor.needsUpdate = true;
    this.scene.add(this.particlePool);

    const bloodGeo = new THREE.CircleGeometry(1, 10);
    bloodGeo.rotateX(-Math.PI / 2);
    const bloodMat = new THREE.MeshStandardMaterial({
      color: 0x52110e,
      roughness: 0.35,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.bloodPool = new THREE.InstancedMesh(bloodGeo, bloodMat, MAX_BLOOD);
    this.bloodPool.count = 0;
    this.bloodPool.receiveShadow = true;
    this.bloodPool.frustumCulled = false;
    this.scene.add(this.bloodPool);

    // Dynamic pickup templates (for enemy ammo drops & field weapon crates)
    this.dynamicAmmoGeo = new THREE.BoxGeometry(0.62, 0.38, 0.42);
    this.dynamicAmmoMat = new THREE.MeshStandardMaterial({ color: 0x5c6d42, roughness: 0.72, metalness: 0.25, envMapIntensity: 0.4 });
    this.dynamicMedGeo = new THREE.BoxGeometry(0.56, 0.36, 0.56);
    this.dynamicMedMat = new THREE.MeshStandardMaterial({ color: 0x8e9288, roughness: 0.82, metalness: 0.05, envMapIntensity: 0.35 });
    this.dynamicWeaponCaseGeo = new THREE.BoxGeometry(1.15, 0.32, 0.54);
    this.dynamicWeaponCaseMat = new THREE.MeshStandardMaterial({ color: 0x262c28, roughness: 0.52, metalness: 0.58, envMapIntensity: 0.5 });
    this.dynamicWeaponAccentGeo = new THREE.BoxGeometry(0.95, 0.08, 0.14);
    this.dynamicWeaponAccentMat = new THREE.MeshStandardMaterial({
      color: 0xe0bb4e,
      emissive: 0xc2982c,
      emissiveIntensity: 1.05,
      roughness: 0.35,
      metalness: 0.4,
    });

    // 3D Precipitation / Dust Points
    this.weatherPositions = new Float32Array(WEATHER_COUNT * 3);
    for (let i = 0; i < WEATHER_COUNT; i++) {
      this.weatherPositions[i * 3] = (Math.random() - 0.5) * 48;
      this.weatherPositions[i * 3 + 1] = Math.random() * 20;
      this.weatherPositions[i * 3 + 2] = (Math.random() - 0.5) * 48;
    }
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.BufferAttribute(this.weatherPositions, 3));
    this.weatherMat = new THREE.PointsMaterial({
      color: 0xc2d0d6,
      size: 0.16,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.weatherPoints = new THREE.Points(wGeo, this.weatherMat);
    this.weatherPoints.frustumCulled = false;
    this.scene.add(this.weatherPoints);

    // Post-processing composer (Desktop GPU only; Mobile & Software WebGL render directly for high FPS)
    if (!this.isSoftwareGl && !this.isMobile) {
      this.composer = new EffectComposer(this.renderer);
      const renderPass = new RenderPass(this.scene, this.camera);
      this.composer.addPass(renderPass);

      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(this.width, this.height),
        0.32,
        0.5,
        0.88,
      );
      this.composer.addPass(this.bloomPass);

      const outputPass = new OutputPass();
      this.composer.addPass(outputPass);
    }

    (
      window as unknown as { __kazzarSetDebugFences?: (enabled: boolean) => void }
    ).__kazzarSetDebugFences = (enabled: boolean) => {
      this.setDebugFenceColliders(Boolean(enabled));
    };

    this.resize(DEFAULT_SETTINGS);
  }

  public setDebugFenceColliders(enabled: boolean): void {
    this.debugFenceColliders = enabled;
    if (this.builtWorld) {
      this.builtWorld.fenceDebugGroup.visible = enabled;
    }
  }

  public isSoftwareWebGL(): boolean {
    return this.isSoftwareGl;
  }

  public afterFrame(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function' && gl.SYNC_GPU_COMMANDS_COMPLETE !== undefined) {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (!sync) {
          cb();
          return;
        }
        const status = gl.clientWaitSync(sync, 0, 0);
        if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
          gl.deleteSync(sync);
          cb();
        } else if (status === gl.WAIT_FAILED) {
          gl.deleteSync(sync);
          setTimeout(cb, 80);
        } else {
          setTimeout(poll, 4);
        }
      };
      setTimeout(poll, 0);
      return;
    }
    setTimeout(cb, 80);
  }

  public resize(settings: GameSettings = DEFAULT_SETTINGS): void {
    this.lastQuality = settings.quality;
    this.lastScale = settings.resolutionScale;
    this.lastShadows = settings.shadows;

    const maxDpr = this.isSoftwareGl
      ? 1
      : this.isMobile
        ? 1.25
        : settings.quality === 'low'
          ? 1
          : settings.quality === 'medium'
            ? 1.5
            : 2;
    const dpr = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, maxDpr) * settings.resolutionScale;

    this.width = Math.max(1, window.innerWidth);
    this.height = Math.max(1, window.innerHeight);

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && settings.shadows;

    const wantShadowSize = this.isMobile
      ? settings.quality === 'low'
        ? 512
        : 1024
      : settings.quality === 'high'
        ? 2048
        : 1024;
    if (this.sunLight.shadow.mapSize.x !== wantShadowSize) {
      this.sunLight.shadow.mapSize.set(wantShadowSize, wantShadowSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }

    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();

    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(this.width, this.height);
    }

    if (this.bloomPass) {
      this.bloomPass.enabled = settings.quality !== 'low';
    }
  }

  public firstPerson = false;

  public updateCamera(
    cameraX: number,
    cameraY: number,
    zoom: number,
    shake = 0,
    cameraAngle = 0,
    playerState?: PlayerState,
    firstPersonPitch = 0,
  ): void {
    const sx = shake > 0.01 ? (Math.random() - 0.5) * shake * WORLD_SCALE * 1.4 : 0;
    const sz = shake > 0.01 ? (Math.random() - 0.5) * shake * WORLD_SCALE * 1.4 : 0;
    const tx = cameraX * WORLD_SCALE + sx;
    const tz = cameraY * WORLD_SCALE + sz;

    if (this.firstPerson) {
      if (this.camera.fov !== 75 || this.camera.near !== 0.08) {
        this.camera.fov = 75;
        this.camera.near = 0.08;
        this.camera.far = 220;
        this.camera.updateProjectionMatrix();
      }

      const pAng = playerState ? playerState.ang : 0;
      const jumpY = playerState ? (playerState.jumpZ ?? 0) * WORLD_SCALE : 0;
      const eyeHeight = (playerState && playerState.crouching ? 0.95 : 1.62) + jumpY;

      this.camera.position.set(tx, eyeHeight, tz);

      const lookDist = 20;
      const cosPitch = Math.cos(firstPersonPitch);
      const sinPitch = Math.sin(firstPersonPitch);
      const lookX = tx + Math.cos(pAng) * cosPitch * lookDist;
      const lookY = eyeHeight + sinPitch * lookDist;
      const lookZ = tz + Math.sin(pAng) * cosPitch * lookDist;

      this.camera.lookAt(lookX, lookY, lookZ);
    } else {
      if (this.camera.fov !== 26 || this.camera.near !== 6.0) {
        this.camera.fov = 26;
        this.camera.near = 6.0;
        this.camera.far = 220;
        this.camera.updateProjectionMatrix();
      }

      const baseAngle = Math.PI / 4 + cameraAngle;
      const radius = Math.hypot(31, 31);
      const camOffX = Math.cos(baseAngle) * radius;
      const camOffZ = Math.sin(baseAngle) * radius;

      this.camera.position.set(tx + camOffX, 37, tz + camOffZ);
      this.camera.lookAt(tx, 0.5, tz);
    }

    if (Math.abs(this.camera.zoom - zoom) > 0.0005) {
      this.camera.zoom = zoom;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();

    // Keep shadow frustum locked cleanly around camera view for crisp long shadows
    this.sunLight.position.set(tx + 34, 24, tz - 19);
    this.sunLight.target.position.set(tx, 0, tz);
    this.sunLight.target.updateMatrixWorld();
  }

  public screenToWorldAim(sx: number, sy: number, groundPlane = false): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const w = rect.width || this.width;
    const h = rect.height || this.height;
    this.ndc.set(((sx - rect.left) / w) * 2 - 1, -(((sy - rect.top) / h) * 2 - 1));
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const plane = groundPlane ? this.groundAimPlane : this.aimPlane;
    if (this.raycaster.ray.intersectPlane(plane, this.aimHit)) {
      return {
        x: this.aimHit.x / WORLD_SCALE,
        y: this.aimHit.z / WORLD_SCALE,
      };
    }
    return { x: 0, y: 0 };
  }

  private applyAtmosphere(weather: WeatherKind, layoutType = 'perimeter'): void {
    const key = `${layoutType}:${weather}`;
    if (this.activeAtmosphereKey === key) return;
    this.activeAtmosphereKey = key;

    if (layoutType === 'hydro_plant' || weather === 'snow') {
      // Crisp arctic hydro-dam twilight/frost atmosphere
      this.fog.color.setHex(0x526b80);
      this.fog.density = 0.0040;
      (this.scene.background as THREE.Color).setHex(0x526b80);
      this.hemiLight.color.setHex(0xe2f2ff);
      this.hemiLight.groundColor.setHex(0x7c8e9e);
      this.hemiLight.intensity = 1.55;
      this.sunLight.color.setHex(0xf4faff);
      this.sunLight.intensity = 3.45;
      this.weatherMat.color.setHex(0xf2f8ff);
      this.weatherMat.size = 0.25;
      this.weatherMat.opacity = 0.84;
    } else if (layoutType === 'industrial' || weather === 'heavy_rain') {
      // Stormy, oil-stained charcoal industrial complex
      this.fog.color.setHex(0x222b30);
      this.fog.density = 0.0050;
      (this.scene.background as THREE.Color).setHex(0x222b30);
      this.hemiLight.color.setHex(0x829ba8);
      this.hemiLight.groundColor.setHex(0x2b2e2a);
      this.hemiLight.intensity = 1.06;
      this.sunLight.color.setHex(0xd2dcd8);
      this.sunLight.intensity = 2.65;
      this.weatherMat.color.setHex(0x9cb4be);
      this.weatherMat.size = 0.14;
      this.weatherMat.opacity = 0.68;
    } else if (weather === 'drizzle') {
      this.fog.color.setHex(0x34444c);
      this.fog.density = 0.0040;
      (this.scene.background as THREE.Color).setHex(0x34444c);
      this.hemiLight.color.setHex(0xa6c2d0);
      this.hemiLight.groundColor.setHex(0x4c463a);
      this.hemiLight.intensity = 1.25;
      this.sunLight.color.setHex(0xf0eae0);
      this.sunLight.intensity = 3.2;
      this.weatherMat.color.setHex(0xa8bcc4);
      this.weatherMat.size = 0.12;
      this.weatherMat.opacity = 0.48;
    } else {
      // Warm late-afternoon rural quarantine sector
      this.fog.color.setHex(0x465b64);
      this.fog.density = 0.0036;
      (this.scene.background as THREE.Color).setHex(0x465b64);
      this.hemiLight.color.setHex(0xcce2f6);
      this.hemiLight.groundColor.setHex(0x786246);
      this.hemiLight.intensity = 1.42;
      this.sunLight.color.setHex(0xfff1d2);
      this.sunLight.intensity = 4.0;
      this.weatherMat.color.setHex(0xd6cfad);
      this.weatherMat.size = 0.11;
      this.weatherMat.opacity = 0.25;
    }
  }

  private ensureWorldBuilt(world: WorldData): BuiltWorldScene {
    if (this.builtWorld && this.activeWorld === world) {
      return this.builtWorld;
    }
    if (this.builtWorld) {
      this.scene.remove(this.builtWorld.root);
      this.builtWorld.dispose();
      this.builtWorld = null;
    }

    const maxAniso = this.isSoftwareGl
      ? 1
      : Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const built = buildWorldScene(world, this.texLib, maxAniso, this.isSoftwareGl, this.isMobile);
    built.fenceDebugGroup.visible = this.debugFenceColliders;
    this.scene.add(built.root);
    this.builtWorld = built;
    this.activeWorld = world;
    this.applyAtmosphere(world.weather, world.config.layoutType);
    return built;
  }

  private syncPickups(built: BuiltWorldScene, pickups: Pickup[], timeSec: number): void {
    const activeIds = new Set<number>();
    for (const k of pickups) {
      activeIds.add(k.id);
      let mesh = built.pickupMeshes.get(k.id);
      if (!mesh) {
        mesh = new THREE.Group();
        if (k.kind === 'weapon') {
          const gunCase = new THREE.Mesh(this.dynamicWeaponCaseGeo, this.dynamicWeaponCaseMat);
          gunCase.castShadow = true;
          const stripe = new THREE.Mesh(this.dynamicWeaponAccentGeo, this.dynamicWeaponAccentMat);
          stripe.position.y = 0.2;
          mesh.add(gunCase, stripe);
        } else {
          const box = new THREE.Mesh(
            k.kind === 'ammo' ? this.dynamicAmmoGeo : this.dynamicMedGeo,
            k.kind === 'ammo' ? this.dynamicAmmoMat : this.dynamicMedMat,
          );
          box.castShadow = true;
          mesh.add(box);
        }
        mesh.position.set(k.x * WORLD_SCALE, 0.35, k.y * WORLD_SCALE);
        built.root.add(mesh);
        built.pickupMeshes.set(k.id, mesh);
      }
      mesh.position.y = (k.kind === 'weapon' ? 0.42 : 0.34) + Math.sin(timeSec * 3.2 + k.id) * 0.08;
      mesh.rotation.y = timeSec * (k.kind === 'weapon' ? 1.45 : 1.15) + k.id;
    }

    for (const [id, mesh] of built.pickupMeshes.entries()) {
      if (!activeIds.has(id)) {
        built.root.remove(mesh);
        built.pickupMeshes.delete(id);
      }
    }
  }

  public render(params: RenderFrameParams): void {
    const {
      state,
      world,
      player,
      bullets,
      grenades = [],
      particles,
      blood,
      cameraX,
      cameraY,
      cameraAngle = 0,
      shake,
      hurtTimer,
      sectorCleared,
      extractionTimer,
      timeSec,
      zoom,
      settings,
      aimPreview,
    } = params;

    if (
      settings.quality !== this.lastQuality ||
      settings.resolutionScale !== this.lastScale ||
      settings.shadows !== this.lastShadows
    ) {
      this.resize(settings);
    }

    const built = this.ensureWorldBuilt(world);
    this.applyAtmosphere(world.weather, world.config.layoutType);
    this.updateCamera(cameraX, cameraY, zoom, shake, cameraAngle, player, params.firstPersonPitch ?? 0);
    updateOcclusionFade(player.x, player.y);

    // 1. Building roof transparency cutaway when entering interiors
    for (const bRig of built.buildings) {
      const alpha = bRig.data.roofAlpha;
      const showRoof = alpha > 0.04;
      bRig.roofGroup.visible = showRoof;
      if (showRoof) {
        for (const m of bRig.roofMaterials) {
          m.opacity = alpha;
        }
      }
      const frontOpacity = 0.45 + 0.55 * alpha;
      for (const m of bRig.frontMaterials) {
        m.opacity = frontOpacity;
      }
    }

    // 2. Destructible vehicles & barrels
    for (const vRig of built.vehicles) {
      const wrecked = vRig.data.destroyed;
      vRig.intactGroup.visible = !wrecked;
      vRig.wreckGroup.visible = wrecked;
      if (wrecked) {
        const pulse = 1.6 + Math.sin(timeSec * 10 + vRig.data.x) * 0.8;
        (vRig.emberMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = pulse;
      }
    }
    for (const bRig of built.barrels) {
      bRig.intactGroup.visible = !bRig.data.destroyed;
      bRig.wreckGroup.visible = bRig.data.destroyed;
    }

    // 3. Flickering campfires & sodium streetlamps
    for (const fRig of built.fires) {
      const flick =
        0.84 +
        Math.sin(timeSec * 14 + fRig.data.x) * 0.14 +
        Math.cos(timeSec * 23 + fRig.data.y) * 0.08;
      fRig.light.intensity = 9.5 * flick;
      for (let i = 0; i < fRig.flames.length; i++) {
        const fl = fRig.flames[i];
        fl.scale.set(
          0.9 + Math.sin(timeSec * 12 + i) * 0.16,
          0.85 + flick * 0.25,
          0.9 + Math.cos(timeSec * 11 + i) * 0.16,
        );
      }
    }
    for (const pLight of built.poleLights) {
      pLight.light.intensity = 6.2 + Math.sin(timeSec * 24 + pLight.seed) * 0.35;
    }

    // 4. Gentle tree canopy wind sway, flowing outdoor water ripples & optional debug bounds
    built.fenceDebugGroup.visible = this.debugFenceColliders;
    const windStrength = world.weather === 'heavy_rain' ? 0.045 : 0.018;
    if (!this.isMobile && settings.quality !== 'low') {
      for (const t of built.trees) {
        t.canopyGroup.rotation.z = Math.sin(timeSec * 1.45 + t.seed) * windStrength;
        t.canopyGroup.rotation.x = Math.cos(timeSec * 1.15 + t.seed * 0.7) * windStrength * 0.7;
      }
    }
    this.texLib.waterNormal.offset.x = (timeSec * 0.038) % 1;
    this.texLib.waterNormal.offset.y = (timeSec * 0.014) % 1;
    built.waterUniforms.uTime.value = timeSec;
    built.waterUniforms.uRainIntensity.value =
      world.weather === 'heavy_rain' ? 1.0 : world.weather === 'drizzle' ? 0.48 : 0.0;
    built.waterUniforms.uSnowAmount.value = world.weather === 'snow' ? 1.0 : 0.0;

    // Gentle floating boat bobbing on creek water
    for (const fp of built.floatingProps) {
      fp.group.position.y = fp.baseY + Math.sin(timeSec * 1.9 + fp.seed) * 0.045;
      fp.group.rotation.z = Math.sin(timeSec * 1.4 + fp.seed) * 0.045;
      fp.group.rotation.x = Math.cos(timeSec * 1.6 + fp.seed) * 0.03;
    }

    // 5. Extraction pad glow, beacon pillar & player direction arrow
    const pul = 0.5 + 0.5 * Math.sin(timeSec * 3.4);
    if (sectorCleared) {
      built.extractionRingMat.color.setHex(0x7fc27a);
      built.extractionRingMat.emissive.setHex(0x56c252);
      built.extractionRingMat.emissiveIntensity = 1.2 + pul * 0.9;
      for (const bm of built.extractionBeacons) {
        bm.color.setHex(0x90f088);
        bm.emissive.setHex(0x6ae062);
        bm.emissiveIntensity = 2.0 + pul * 1.2;
      }
      this.extractBeaconBeam.visible = true;
      this.extractBeaconBeam.position.set(
        world.config.extraction.x * WORLD_SCALE,
        8,
        world.config.extraction.y * WORLD_SCALE,
      );
      (this.extractBeaconBeam.material as THREE.MeshBasicMaterial).opacity = 0.18 + pul * 0.12;

      if (extractionTimer > 0) {
        const pct = Math.min(1, extractionTimer / world.config.extractionDuration);
        built.extractionProgressRing.visible = true;
        built.extractionProgressRing.scale.setScalar(0.35 + pct * 0.65);
      } else {
        built.extractionProgressRing.visible = false;
      }
    } else {
      built.extractionRingMat.color.setHex(0x7a8072);
      built.extractionRingMat.emissive.setHex(0x2a3828);
      built.extractionRingMat.emissiveIntensity = 0.45;
      built.extractionProgressRing.visible = false;
      this.extractBeaconBeam.visible = false;
    }

    if (sectorCleared && state === 'PLAYING') {
      const dx = world.config.extraction.x - player.x;
      const dy = world.config.extraction.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d > 220) {
        const ang = Math.atan2(dy, dx);
        this.extractArrow.visible = true;
        this.extractArrow.position.set(
          (player.x + Math.cos(ang) * 44) * WORLD_SCALE,
          1.35,
          (player.y + Math.sin(ang) * 44) * WORLD_SCALE,
        );
        this.extractArrow.rotation.y = -ang;
      } else {
        this.extractArrow.visible = false;
      }
    } else {
      this.extractArrow.visible = false;
    }

    // 6. Pickups, Enemies, Fauna & Player Rig
    this.syncPickups(built, world.pickups, timeSec);
    syncEnemyRigs(built, world.enemies, this.camera.quaternion, timeSec);
    syncFaunaRigs(built, world.fauna, this.camera.quaternion, timeSec);

    const showPlayer = state !== 'INTRO';
    this.playerRig.root.visible = showPlayer && !this.firstPerson;
    if (this.playerRig.root.visible) {
      const jumpY = (player.jumpZ ?? 0) * WORLD_SCALE;
      const crouchFactor = player.crouching ? 0.72 : 1.0;
      this.playerRig.root.position.set(player.x * WORLD_SCALE, jumpY, player.y * WORLD_SCALE);
      this.playerRig.root.rotation.y = -player.ang;
      this.playerRig.torso.rotation.y = 0;
      this.playerRig.torso.scale.set(1, crouchFactor, 1);

      const stride = player.moving && jumpY < 0.05 ? Math.sin(player.phase) * 0.62 : 0;
      this.playerRig.leftLeg.rotation.z = stride;
      this.playerRig.rightLeg.rotation.z = -stride;
      this.playerRig.torso.position.y =
        (player.crouching ? 0.42 : 0.64) +
        (player.moving && jumpY < 0.05 ? Math.abs(Math.sin(player.phase)) * 0.06 : 0);

      const activeId: WeaponId =
        player.inventory.weapons[player.inventory.activeWeaponIndex]?.defId ?? 'pistola_k9';
      if (this.playerRig.weaponGroups && this.playerRig.activeWeaponId !== activeId) {
        for (const [wid, grp] of Object.entries(this.playerRig.weaponGroups)) {
          grp.visible = wid === activeId;
        }
        this.playerRig.activeWeaponId = activeId;
        const wDef = WEAPONS[activeId];
        if (this.playerRig.muzzleFlash) {
          this.playerRig.muzzleFlash.position.x = wDef.muzzleOffsetX;
        }
        if (this.playerRig.muzzleLight) {
          this.playerRig.muzzleLight.position.x = wDef.muzzleOffsetX + 0.06;
        }
      }

      if (this.playerRig.weaponPivot) {
        const kick = player.muzzleFlash > 0 ? (activeId === 'escopeta_tatica' ? 0.22 : 0.1) : 0;
        const swapTilt =
          player.swapTimer > 0 && player.swapDuration > 0
            ? Math.sin((player.swapTimer / player.swapDuration) * Math.PI) * -0.55
            : 0;
        const reloadTilt =
          player.reloadTimer > 0 && player.reloadDuration > 0
            ? Math.sin((player.reloadTimer / player.reloadDuration) * Math.PI) * -0.45
            : 0;
        this.playerRig.weaponPivot.position.x = 0.34 - kick * 0.24;
        this.playerRig.weaponPivot.rotation.z = kick + swapTilt + reloadTilt;
      }

      const hasFlash = player.muzzleFlash > 0;
      if (this.playerRig.muzzleFlash) {
        this.playerRig.muzzleFlash.visible = hasFlash;
        if (hasFlash) {
          const baseScale = activeId === 'escopeta_tatica' ? 1.35 : activeId === 'rifle_assalto' ? 1.05 : 0.85;
          this.playerRig.muzzleFlash.scale.setScalar(baseScale + Math.random() * 0.42);
        }
      }
      if (this.playerRig.muzzleLight) {
        this.playerRig.muzzleLight.intensity = hasFlash ? (activeId === 'escopeta_tatica' ? 9.5 : 7.5) : 0;
      }
    }

    if (showPlayer && state === 'PLAYING' && aimPreview?.active) {
      this.aimLaser.visible = true;
      this.aimLaser.position.set(player.x * WORLD_SCALE, 0.18, player.y * WORLD_SCALE);
      this.aimLaser.rotation.y = -player.ang;
      this.aimLaser.scale.set(Math.max(1, aimPreview.length * WORLD_SCALE), 1, 1);
      const laserMat = this.aimLaser.material as THREE.MeshBasicMaterial;
      if (aimPreview.targetX !== undefined && aimPreview.targetY !== undefined) {
        laserMat.color.setHex(0xcf5a3e);
        laserMat.opacity = 0.52;
        this.aimTargetRing.visible = true;
        this.aimTargetRing.position.set(
          aimPreview.targetX * WORLD_SCALE,
          0.14,
          aimPreview.targetY * WORLD_SCALE,
        );
        const pulse = 0.92 + Math.sin(timeSec * 12) * 0.1;
        this.aimTargetRing.scale.setScalar(pulse);
      } else {
        laserMat.color.setHex(0xe0bb4e);
        laserMat.opacity = 0.36;
        this.aimTargetRing.visible = false;
      }
    } else {
      this.aimLaser.visible = false;
      this.aimTargetRing.visible = false;
    }

    // 7. Instanced Bullets & Grenades
    const bCount = Math.min(MAX_BULLETS, bullets.length);
    for (let i = 0; i < bCount; i++) {
      const b = bullets[i];
      const ang = Math.atan2(b.vy, b.vx);
      this.dummy.position.set(b.x * WORLD_SCALE, 0.88, b.y * WORLD_SCALE);
      this.dummy.rotation.set(0, -ang, 0);
      this.dummy.scale.set(b.fromEnemy ? 1.1 : 1.5, 1, 1);
      this.dummy.updateMatrix();
      this.bulletPool.setMatrixAt(i, this.dummy.matrix);
      this.tmpColor.set(b.color);
      this.bulletPool.setColorAt(i, this.tmpColor);
    }
    this.bulletPool.count = bCount;
    if (bCount > 0) {
      this.bulletPool.instanceMatrix.needsUpdate = true;
      if (this.bulletPool.instanceColor) this.bulletPool.instanceColor.needsUpdate = true;
    }

    const gCount = Math.min(MAX_GRENADES, grenades.length);
    for (let i = 0; i < gCount; i++) {
      const g = grenades[i];
      this.dummy.position.set(g.x * WORLD_SCALE, Math.max(0.12, g.z * WORLD_SCALE), g.y * WORLD_SCALE);
      this.dummy.rotation.set(timeSec * 8 + g.id, timeSec * 6, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.grenadePool.setMatrixAt(i, this.dummy.matrix);
    }
    this.grenadePool.count = gCount;
    if (gCount > 0) {
      this.grenadePool.instanceMatrix.needsUpdate = true;
    }

    // 8. Instanced Particles
    if (settings.particles) {
      const pCount = Math.min(MAX_PARTICLES, particles.length);
      for (let i = 0; i < pCount; i++) {
        const pt = particles[i];
        const fade = Math.max(0.15, Math.min(1, pt.life / pt.maxLife));
        this.dummy.position.set(
          pt.x * WORLD_SCALE,
          Math.max(0.06, pt.z * WORLD_SCALE),
          pt.y * WORLD_SCALE,
        );
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(pt.size * WORLD_SCALE * fade);
        this.dummy.updateMatrix();
        this.particlePool.setMatrixAt(i, this.dummy.matrix);
        this.tmpColor.set(pt.color);
        this.particlePool.setColorAt(i, this.tmpColor);
      }
      this.particlePool.count = pCount;
      if (pCount > 0) {
        this.particlePool.instanceMatrix.needsUpdate = true;
        if (this.particlePool.instanceColor) this.particlePool.instanceColor.needsUpdate = true;
      }
    } else {
      this.particlePool.count = 0;
    }

    // 9. Instanced Blood Decals
    const blCount = Math.min(MAX_BLOOD, blood.length);
    for (let i = 0; i < blCount; i++) {
      const bl = blood[i];
      this.dummy.position.set(bl.x * WORLD_SCALE, 0.028, bl.y * WORLD_SCALE);
      this.dummy.rotation.set(0, bl.rot, 0);
      this.dummy.scale.set(bl.r * WORLD_SCALE * 1.15, 1, bl.r * WORLD_SCALE * 0.9);
      this.dummy.updateMatrix();
      this.bloodPool.setMatrixAt(i, this.dummy.matrix);
    }
    this.bloodPool.count = blCount;
    if (blCount > 0) {
      this.bloodPool.instanceMatrix.needsUpdate = true;
    }

    // 10. 3D Atmospheric Precipitation / Dust
    const showWeather =
      settings.particles &&
      (world.weather !== 'normal' || settings.quality !== 'low');
    this.weatherPoints.visible = showWeather;
    if (showWeather) {
      const wdt = this.lastWeatherTime > 0 ? Math.min(0.05, Math.max(0.001, timeSec - this.lastWeatherTime)) : 0.016;
      this.lastWeatherTime = timeSec;
      const cx = cameraX * WORLD_SCALE;
      const cz = cameraY * WORLD_SCALE;
      this.weatherPoints.position.set(cx, 0, cz);

      const fallSpeed =
        world.weather === 'heavy_rain'
          ? 24
          : world.weather === 'drizzle'
            ? 15
            : world.weather === 'snow'
              ? 2.8
              : 0.45;
      const driftX =
        world.weather === 'heavy_rain'
          ? -3.5
          : world.weather === 'drizzle'
            ? -1.6
            : world.weather === 'snow'
              ? Math.sin(timeSec * 1.2) * 1.1
              : Math.cos(timeSec * 0.6) * 0.5;
      const baseCount =
        world.weather === 'heavy_rain'
          ? WEATHER_COUNT
          : world.weather === 'snow'
            ? 650
            : world.weather === 'drizzle'
              ? 420
              : 140;
      const activeCount = this.isMobile ? Math.round(baseCount * 0.4) : baseCount;

      for (let i = 0; i < activeCount; i++) {
        const idx = i * 3;
        this.weatherPositions[idx] += driftX * wdt;
        this.weatherPositions[idx + 1] -= fallSpeed * wdt;
        if (this.weatherPositions[idx + 1] < 0) {
          this.weatherPositions[idx] = (Math.random() - 0.5) * 48;
          this.weatherPositions[idx + 1] = 18 + Math.random() * 4;
          this.weatherPositions[idx + 2] = (Math.random() - 0.5) * 48;
        }
      }
      (this.weatherPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // 11. Lightweight hurt flash vignette
    if (this.hurtEl) {
      this.hurtEl.style.opacity = hurtTimer > 0 ? String(Math.min(0.65, hurtTimer * 1.1)) : '0';
    }

    // 12. Render scene (EffectComposer on GPU, direct render on software WebGL)
    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public destroy(): void {
    delete (window as unknown as { __kazzarSetDebugFences?: (enabled: boolean) => void })
      .__kazzarSetDebugFences;
    if (this.builtWorld) {
      this.scene.remove(this.builtWorld.root);
      this.builtWorld.dispose();
      this.builtWorld = null;
    }
    this.texLib.dispose();
    this.envRenderTarget.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
