import * as THREE from 'three';
import { getItemDef, type BackpackItemId } from '../data/items';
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
  HazardZone,
  Particle,
  Pickup,
  PlayerState,
  WeatherKind,
  WorldData,
} from '../types/game';
import { DEFAULT_SETTINGS, type GameSettings } from '../types/settings';
import type { WeaponId } from '../types/weapons';
import type { EnemyInstance } from '../types/enemies';
import {
  buildCharacterRig,
  buildWeaponMesh,
  buildWorldScene,
  syncBaseStationRigs,
  syncEnemyRigs,
  syncFaunaRigs,
  syncObjectiveRigs,
  syncRigEquipment,
  WORLD_SCALE,
  type BuiltWorldScene,
  type CharacterRig,
} from './sceneBuilders';
import {
  createOvercastEnvTexture,
  createSkyDomeTexture,
  createTextureLibrary,
  createWeatherSprites,
  type TextureLibrary,
  type WeatherSpriteSet,
} from './textures';
import { updateOcclusionFade } from './assetSpawner';
import { isTouchDevice } from './input';
import { getGroundWorldZ } from './terrain';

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
  hazards?: HazardZone[];
  flashlightOn?: boolean;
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
  sniperScoped?: boolean;
}

const MAX_BULLETS = 180;
const MAX_GRENADES = 24;
const MAX_PARTICLES = 500;
const MAX_BLOOD = 80;
const MAX_HAZARDS = 12;
const MAX_SNIPER_LASERS = 8;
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

  // Tactical night flashlight + pooled combat telegraphs & ground hazards
  private flashlight: THREE.SpotLight;
  private hazardPool: Array<{
    group: THREE.Group;
    fillMat: THREE.MeshBasicMaterial;
    ringMat: THREE.MeshBasicMaterial;
    pillarMesh: THREE.Mesh;
    pillarMat: THREE.MeshBasicMaterial;
  }> = [];
  private hazardFillGeo: THREE.CircleGeometry;
  private hazardRingGeo: THREE.RingGeometry;
  private hazardPillarGeo: THREE.CylinderGeometry;
  private sniperLaserGeo: THREE.PlaneGeometry;
  private sniperLaserPool: THREE.Mesh[] = [];
  private chargeTelegraphMesh: THREE.Mesh;

  // Dynamic pickup templates
  private dynamicAmmoGeo: THREE.BoxGeometry;
  private dynamicAmmoMat: THREE.MeshStandardMaterial;
  private dynamicMedGeo: THREE.BoxGeometry;
  private dynamicMedMat: THREE.MeshStandardMaterial;
  private dynamicItemGeo: THREE.BoxGeometry;
  private dynamicItemMats = new Map<string, THREE.MeshStandardMaterial>();
  private dynamicWeaponCaseGeo: THREE.BoxGeometry;
  private dynamicWeaponCaseMat: THREE.MeshStandardMaterial;
  private dynamicWeaponAccentGeo: THREE.BoxGeometry;
  private dynamicWeaponAccentMat: THREE.MeshStandardMaterial;

  // Procedural sky dome with layered clouds
  private skyDome: THREE.Mesh;
  private skyDomeMat: THREE.MeshBasicMaterial;
  private skyTexCache = new Map<string, THREE.CanvasTexture>();

  // 3D atmospheric weather particles
  private weatherSprites: WeatherSpriteSet;
  private weatherPoints: THREE.Points;
  private weatherPositions: Float32Array;
  private weatherMat: THREE.PointsMaterial;
  private weatherPointsRound: THREE.Points;
  private weatherRoundPositions: Float32Array;
  private weatherRoundMat: THREE.PointsMaterial;
  private lastWeatherTime = 0;

  // Reusable scratch objects (zero per-frame allocations)
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -16 * WORLD_SCALE);
  private groundAimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -2 * WORLD_SCALE);
  private dynAimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private aimHit = new THREE.Vector3();
  private headRaySphere = new THREE.Sphere();
  private headRayHit = new THREE.Vector3();
  private activePickupIds = new Set<number>();
  private camGroundY = 0;
  private lastAnimSec = 0;
  private currentEyeOffset = 1.62;

  // 1st-person viewmodel (arms + active weapon attached to camera)
  private fpWeaponRoot: THREE.Group;
  private fpWeaponHolder: THREE.Group;
  private fpWeaponMeshes: Record<WeaponId, THREE.Group>;
  private fpGloveMat: THREE.MeshStandardMaterial;
  private fpActiveWeaponId: WeaponId | null = null;
  private fpMuzzleFlash: THREE.Mesh;
  private fpRecoilOffset = 0;
  private fpLastMuzzleActive = false;
  private currentFpsFov = 75;
  private currentScopeZoomMul = 1;

  public width = window.innerWidth;
  public height = window.innerHeight;
  private isSoftwareGl: boolean;
  private isMobile: boolean;
  private lastQuality: GameSettings['quality'] = DEFAULT_SETTINGS.quality;
  private lastScale: GameSettings['resolutionScale'] = DEFAULT_SETTINGS.resolutionScale;
  private lastShadows: boolean = DEFAULT_SETTINGS.shadows;
  private lastBloom: boolean = DEFAULT_SETTINGS.bloom;
  private lastDynamicLights: boolean = DEFAULT_SETTINGS.dynamicLights;
  private lastFoliageDetail: boolean = DEFAULT_SETTINGS.foliageDetail;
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

    // Procedural Cloud Sky Dome (visible when looking up in 1st person and angled views)
    const skyGeo = new THREE.SphereGeometry(185, 32, 20);
    this.skyDomeMat = new THREE.MeshBasicMaterial({
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    this.skyDome = new THREE.Mesh(skyGeo, this.skyDomeMat);
    this.skyDome.renderOrder = -10;
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);

    // Narrow-FOV isometric 3D perspective camera (works cleanly with SSAOPass & FogExp2)
    this.camera = new THREE.PerspectiveCamera(26, Math.max(1, this.width) / Math.max(1, this.height), 6, 220);
    this.scene.add(this.camera);

    // 1st-person viewmodel rig attached to camera (bottom-right tactical posture)
    this.fpWeaponRoot = new THREE.Group();
    this.fpWeaponRoot.position.set(0.24, -0.22, -0.44);
    this.fpWeaponRoot.visible = false;
    this.camera.add(this.fpWeaponRoot);

    const fpSleeveMat = new THREE.MeshStandardMaterial({
      color: 0x3b4738,
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.3,
    });
    const fpGloveMat = new THREE.MeshStandardMaterial({
      color: 0x202221,
      roughness: 0.78,
      metalness: 0.1,
      envMapIntensity: 0.35,
    });
    this.fpGloveMat = fpGloveMat;

    const rightForearm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.36), fpSleeveMat);
    rightForearm.position.set(0.06, -0.095, 0.22);
    rightForearm.rotation.set(0.24, 0.16, 0);
    rightForearm.frustumCulled = false;

    const rightHand = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.072, 0.1), fpGloveMat);
    rightHand.position.set(0.0, -0.04, 0.01);
    rightHand.frustumCulled = false;

    const leftForearm = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.082, 0.38), fpSleeveMat);
    leftForearm.position.set(-0.22, -0.11, 0.06);
    leftForearm.rotation.set(0.22, -0.58, 0.18);
    leftForearm.frustumCulled = false;

    const leftHand = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.068, 0.095), fpGloveMat);
    leftHand.position.set(-0.02, -0.025, -0.16);
    leftHand.frustumCulled = false;

    this.fpWeaponRoot.add(rightForearm, rightHand, leftForearm, leftHand);

    this.fpWeaponHolder = new THREE.Group();
    this.fpWeaponHolder.rotation.y = Math.PI / 2 + 0.035;
    this.fpWeaponHolder.scale.setScalar(0.5);
    this.fpWeaponRoot.add(this.fpWeaponHolder);

    const weaponIds: WeaponId[] = ['pistola_k9', 'escopeta_tatica', 'rifle_assalto', 'sniper_tatica'];
    const fpMeshes = {} as Record<WeaponId, THREE.Group>;
    for (const wid of weaponIds) {
      const wg = buildWeaponMesh(wid, 1, false);
      wg.traverse((child) => {
        child.frustumCulled = false;
        if ((child as THREE.Mesh).isMesh) {
          child.castShadow = false;
          child.receiveShadow = false;
        }
      });
      wg.visible = wid === 'pistola_k9';
      this.fpWeaponHolder.add(wg);
      fpMeshes[wid] = wg;
    }
    this.fpWeaponMeshes = fpMeshes;

    this.fpMuzzleFlash = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 6),
      new THREE.MeshBasicMaterial({
        color: 0xffe48a,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
    );
    this.fpMuzzleFlash.scale.set(1.8, 0.85, 0.85);
    this.fpMuzzleFlash.position.set(WEAPONS.pistola_k9.muzzleOffsetX * 0.72, 0.035, 0);
    this.fpMuzzleFlash.visible = false;
    this.fpMuzzleFlash.frustumCulled = false;
    this.fpWeaponHolder.add(this.fpMuzzleFlash);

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

    // Player 3D articulated rig (fully articulated joints for walking, knee bending, crouching, and recoil)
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
    this.grenadePool.castShadow = false;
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

    const bloodGeo = new THREE.PlaneGeometry(2.4, 2.4);
    bloodGeo.rotateX(-Math.PI / 2);
    const bloodMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.texLib.bloodSplatter,
      transparent: true,
      alphaTest: 0.04,
      roughness: 0.22,
      metalness: 0.08,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.bloodPool = new THREE.InstancedMesh(bloodGeo, bloodMat, MAX_BLOOD);
    this.bloodPool.count = 0;
    this.bloodPool.receiveShadow = true;
    this.bloodPool.frustumCulled = false;
    this.scene.add(this.bloodPool);

    // Night tactical flashlight (zero-shadow SpotLight for crisp 60 FPS darkness contrast)
    this.flashlight = new THREE.SpotLight(0xfff3d8, 0, 34, 0.44, 0.5, 1.4);
    this.flashlight.castShadow = false;
    this.scene.add(this.flashlight);
    this.scene.add(this.flashlight.target);

    // Pooled hazard discs (mortar warnings & toxic acid pools)
    this.hazardFillGeo = new THREE.CircleGeometry(1, 24);
    this.hazardFillGeo.rotateX(-Math.PI / 2);
    this.hazardRingGeo = new THREE.RingGeometry(0.84, 1.0, 28);
    this.hazardRingGeo.rotateX(-Math.PI / 2);
    this.hazardPillarGeo = new THREE.CylinderGeometry(0.18, 0.36, 1.8, 16, 1, true);
    for (let i = 0; i < MAX_HAZARDS; i++) {
      const grp = new THREE.Group();
      const fillMat = new THREE.MeshBasicMaterial({
        color: 0xff4a28,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      });
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xff7040,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const pillarMat = new THREE.MeshBasicMaterial({
        color: 0xff5522,
        transparent: true,
        opacity: 0.36,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const fillMesh = new THREE.Mesh(this.hazardFillGeo, fillMat);
      const ringMesh = new THREE.Mesh(this.hazardRingGeo, ringMat);
      ringMesh.position.y = 0.015;
      const pillarMesh = new THREE.Mesh(this.hazardPillarGeo, pillarMat);
      pillarMesh.position.y = 0.9;
      grp.add(fillMesh, ringMesh, pillarMesh);
      grp.visible = false;
      this.scene.add(grp);
      this.hazardPool.push({ group: grp, fillMat, ringMat, pillarMesh, pillarMat });
    }

    // Pooled sniper laser lock telegraphs
    this.sniperLaserGeo = new THREE.PlaneGeometry(1, 0.055);
    this.sniperLaserGeo.translate(0.5, 0, 0);
    this.sniperLaserGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_SNIPER_LASERS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff2238,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sniperLaserGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.sniperLaserPool.push(mesh);
    }

    // Boss Alfa rush telegraph strip
    const chargeGeo = new THREE.PlaneGeometry(22, 1.65);
    chargeGeo.translate(11, 0, 0);
    chargeGeo.rotateX(-Math.PI / 2);
    this.chargeTelegraphMesh = new THREE.Mesh(
      chargeGeo,
      new THREE.MeshBasicMaterial({
        color: 0xff3b28,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.chargeTelegraphMesh.visible = false;
    this.scene.add(this.chargeTelegraphMesh);

    // Dynamic pickup templates (for enemy ammo drops & field weapon crates)
    this.dynamicAmmoGeo = new THREE.BoxGeometry(0.62, 0.38, 0.42);
    this.dynamicAmmoMat = new THREE.MeshStandardMaterial({ color: 0x5c6d42, roughness: 0.72, metalness: 0.25, envMapIntensity: 0.4 });
    this.dynamicMedGeo = new THREE.BoxGeometry(0.56, 0.36, 0.56);
    this.dynamicMedMat = new THREE.MeshStandardMaterial({ color: 0x8e9288, roughness: 0.82, metalness: 0.05, envMapIntensity: 0.35 });
    this.dynamicItemGeo = new THREE.BoxGeometry(0.48, 0.3, 0.48);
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

    // 3D Precipitation / Dust Points with crisp crystalline & round sprites
    this.weatherSprites = createWeatherSprites();
    this.weatherPositions = new Float32Array(WEATHER_COUNT * 3);
    this.weatherRoundPositions = new Float32Array(WEATHER_COUNT * 3);
    for (let i = 0; i < WEATHER_COUNT; i++) {
      this.weatherPositions[i * 3] = (Math.random() - 0.5) * 48;
      this.weatherPositions[i * 3 + 1] = Math.random() * 20;
      this.weatherPositions[i * 3 + 2] = (Math.random() - 0.5) * 48;

      this.weatherRoundPositions[i * 3] = (Math.random() - 0.5) * 48;
      this.weatherRoundPositions[i * 3 + 1] = Math.random() * 20;
      this.weatherRoundPositions[i * 3 + 2] = (Math.random() - 0.5) * 48;
    }
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.BufferAttribute(this.weatherPositions, 3));
    this.weatherMat = new THREE.PointsMaterial({
      color: 0xc2d0d6,
      map: this.weatherSprites.snowRound,
      size: 0.22,
      transparent: true,
      opacity: 0.7,
      alphaTest: 0.02,
      depthWrite: false,
    });
    this.weatherPoints = new THREE.Points(wGeo, this.weatherMat);
    this.weatherPoints.frustumCulled = false;
    this.scene.add(this.weatherPoints);

    const wRoundGeo = new THREE.BufferGeometry();
    wRoundGeo.setAttribute('position', new THREE.BufferAttribute(this.weatherRoundPositions, 3));
    this.weatherRoundMat = new THREE.PointsMaterial({
      color: 0xf6fbff,
      map: this.weatherSprites.snowRound,
      size: 0.30,
      transparent: true,
      opacity: 0.85,
      alphaTest: 0.02,
      depthWrite: false,
    });
    this.weatherPointsRound = new THREE.Points(wRoundGeo, this.weatherRoundMat);
    this.weatherPointsRound.frustumCulled = false;
    this.weatherPointsRound.visible = false;
    this.scene.add(this.weatherPointsRound);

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
    this.lastBloom = settings.bloom;
    this.lastDynamicLights = settings.dynamicLights;
    this.lastFoliageDetail = settings.foliageDetail;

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

    const prevShadowsEnabled = this.renderer.shadowMap.enabled;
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
      this.bloomPass.enabled = settings.bloom;
    }

    if (!prevShadowsEnabled && this.renderer.shadowMap.enabled && this.builtWorld) {
      this.prewarmSceneShaders(this.builtWorld);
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
    sniperScoped = false,
  ): void {
    const sx = shake > 0.01 ? (Math.random() - 0.5) * shake * WORLD_SCALE * 1.4 : 0;
    const sz = shake > 0.01 ? (Math.random() - 0.5) * shake * WORLD_SCALE * 1.4 : 0;
    const tx = cameraX * WORLD_SCALE + sx;
    const tz = cameraY * WORLD_SCALE + sz;
    const targetGroundY = this.activeWorld
      ? getGroundWorldZ(this.activeWorld, cameraX, cameraY) * WORLD_SCALE
      : 0;

    if (this.firstPerson) {
      const targetFov = sniperScoped ? 25 : 75;
      if (Math.abs(this.currentFpsFov - targetFov) < 0.08) {
        this.currentFpsFov = targetFov;
      } else {
        this.currentFpsFov += (targetFov - this.currentFpsFov) * 0.28;
      }
      this.currentScopeZoomMul += (1 - this.currentScopeZoomMul) * 0.28;

      if (Math.abs(this.camera.fov - this.currentFpsFov) > 0.02 || this.camera.near !== 0.08) {
        this.camera.fov = this.currentFpsFov;
        this.camera.near = 0.08;
        this.camera.far = 220;
        this.camera.updateProjectionMatrix();
      }

      const pAng = playerState ? playerState.ang : 0;
      const pGroundY =
        this.activeWorld && playerState
          ? getGroundWorldZ(this.activeWorld, playerState.x, playerState.y) * WORLD_SCALE
          : 0;
      this.camGroundY = pGroundY;
      const jumpY = playerState ? (playerState.jumpZ ?? 0) * WORLD_SCALE : 0;
      const targetEyeOffset = playerState && playerState.crouching ? 1.04 : 1.62;
      this.currentEyeOffset += (targetEyeOffset - this.currentEyeOffset) * 0.22;
      const eyeHeight = pGroundY + this.currentEyeOffset + jumpY;

      this.camera.position.set(tx, eyeHeight, tz);

      const lookDist = 20;
      const cosPitch = Math.cos(firstPersonPitch);
      const sinPitch = Math.sin(firstPersonPitch);
      const lookX = tx + Math.cos(pAng) * cosPitch * lookDist;
      const lookY = eyeHeight + sinPitch * lookDist;
      const lookZ = tz + Math.sin(pAng) * cosPitch * lookDist;

      this.camera.lookAt(lookX, lookY, lookZ);
    } else {
      this.currentFpsFov = 75;
      const targetMul = sniperScoped ? 1.52 : 1.0;
      if (Math.abs(this.currentScopeZoomMul - targetMul) < 0.002) {
        this.currentScopeZoomMul = targetMul;
      } else {
        this.currentScopeZoomMul += (targetMul - this.currentScopeZoomMul) * 0.24;
      }

      if (this.camera.fov !== 26 || this.camera.near !== 6.0) {
        this.camera.fov = 26;
        this.camera.near = 6.0;
        this.camera.far = 220;
        this.camera.updateProjectionMatrix();
      }

      const supportBoost =
        playerState && Math.abs(playerState.jumpVz) < 8 && (playerState.jumpZ ?? 0) > 6
          ? (playerState.jumpZ ?? 0) * WORLD_SCALE * 0.65
          : 0;
      const desiredGroundY = targetGroundY + supportBoost;
      if (Math.abs(desiredGroundY - this.camGroundY) > 6) {
        this.camGroundY = desiredGroundY;
      } else {
        this.camGroundY += (desiredGroundY - this.camGroundY) * 0.14;
      }

      const baseAngle = Math.PI / 4 + cameraAngle;
      const radius = Math.hypot(31, 31);
      const camOffX = Math.cos(baseAngle) * radius;
      const camOffZ = Math.sin(baseAngle) * radius;

      this.camera.position.set(tx + camOffX, this.camGroundY + 37, tz + camOffZ);
      this.camera.lookAt(tx, this.camGroundY + 0.5, tz);
    }

    const effectiveZoom = this.firstPerson ? 1 : zoom * this.currentScopeZoomMul;
    if (Math.abs(this.camera.zoom - effectiveZoom) > 0.0005) {
      this.camera.zoom = effectiveZoom;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();

    // Keep sky dome centered on camera horizontally so horizon & clouds wrap seamlessly
    this.skyDome.position.set(tx, this.camGroundY, tz);

    // Keep shadow frustum locked cleanly around camera view for crisp long shadows
    this.sunLight.position.set(tx + 34, this.camGroundY + 24, tz - 19);
    this.sunLight.target.position.set(tx, this.camGroundY, tz);
    this.sunLight.target.updateMatrixWorld();
  }

  public screenToWorldAim(
    sx: number,
    sy: number,
    groundPlane = false,
    refZ = 0,
  ): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const w = rect.width || this.width;
    const h = rect.height || this.height;
    this.ndc.set(((sx - rect.left) / w) * 2 - 1, -(((sy - rect.top) / h) * 2 - 1));
    this.raycaster.setFromCamera(this.ndc, this.camera);

    if (this.activeWorld?.hasRelief) {
      const heightOff = groundPlane ? 2 : 16;
      this.dynAimPlane.constant = -(refZ + heightOff) * WORLD_SCALE;
      if (this.raycaster.ray.intersectPlane(this.dynAimPlane, this.aimHit)) {
        let wx = this.aimHit.x / WORLD_SCALE;
        let wy = this.aimHit.z / WORLD_SCALE;
        for (let iter = 0; iter < 3; iter++) {
          const gH = getGroundWorldZ(this.activeWorld, wx, wy);
          this.dynAimPlane.constant = -(gH + heightOff) * WORLD_SCALE;
          if (!this.raycaster.ray.intersectPlane(this.dynAimPlane, this.aimHit)) break;
          wx = this.aimHit.x / WORLD_SCALE;
          wy = this.aimHit.z / WORLD_SCALE;
        }
        return { x: wx, y: wy };
      }
      return { x: 0, y: 0 };
    }

    const plane = groundPlane ? this.groundAimPlane : this.aimPlane;
    if (this.raycaster.ray.intersectPlane(plane, this.aimHit)) {
      return {
        x: this.aimHit.x / WORLD_SCALE,
        y: this.aimHit.z / WORLD_SCALE,
      };
    }
    return { x: 0, y: 0 };
  }

  public getThirdPersonHeadTarget(
    sx: number,
    sy: number,
    enemies: EnemyInstance[],
    world: WorldData,
  ): { enemyId: number; x: number; y: number; dist: number } | null {
    if (this.firstPerson) return null;
    const rect = this.canvas.getBoundingClientRect();
    const w = rect.width || this.width;
    const h = rect.height || this.height;
    this.ndc.set(((sx - rect.left) / w) * 2 - 1, -(((sy - rect.top) / h) * 2 - 1));
    this.raycaster.setFromCamera(this.ndc, this.camera);

    let best: { enemyId: number; x: number; y: number; dist: number } | null = null;
    let bestCamDist = Infinity;

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.hp <= 0) continue;
      const gY = getGroundWorldZ(world, e.x, e.y) * WORLD_SCALE;
      const headY = gY + 1.46 * e.sc;
      const headRad = Math.max(0.32, 0.36 * e.sc);
      this.headRaySphere.center.set(e.x * WORLD_SCALE, headY, e.y * WORLD_SCALE);
      this.headRaySphere.radius = headRad;

      if (this.raycaster.ray.intersectSphere(this.headRaySphere, this.headRayHit)) {
        const camDist = this.headRayHit.distanceToSquared(this.camera.position);
        if (camDist < bestCamDist) {
          bestCamDist = camDist;
          best = {
            enemyId: e.id,
            x: e.x,
            y: e.y,
            dist: camDist,
          };
        }
      }
    }

    return best;
  }

  private applyAtmosphere(weather: WeatherKind, layoutType = 'perimeter', isNight = false): void {
    const key = `${layoutType}:${weather}:${isNight ? 'night' : 'day'}`;
    if (this.activeAtmosphereKey === key) return;
    this.activeAtmosphereKey = key;

    let skyTex = this.skyTexCache.get(key);
    if (!skyTex) {
      skyTex = createSkyDomeTexture(weather, layoutType, isNight);
      this.skyTexCache.set(key, skyTex);
    }
    this.skyDomeMat.map = skyTex;
    this.skyDomeMat.needsUpdate = true;

    if (isNight) {
      // Sector 05 Night Mode: deep midnight fog, dim moonlight directional key, tactical flashlight visibility
      this.fog.color.setHex(0x0b1218);
      this.fog.density = 0.0052;
      (this.scene.background as THREE.Color).setHex(0x0b1218);
      this.hemiLight.color.setHex(0x263852);
      this.hemiLight.groundColor.setHex(0x10141c);
      this.hemiLight.intensity = 0.34;
      this.sunLight.color.setHex(0x82a8d8);
      this.sunLight.intensity = 0.62;
      this.weatherMat.map =
        weather === 'snow' ? this.weatherSprites.snowCrystal : this.weatherSprites.rainStreak;
      this.weatherMat.color.setHex(0x829eb0);
      this.weatherMat.size = weather === 'heavy_rain' ? 0.52 : 0.42;
      this.weatherMat.opacity = weather === 'drizzle' || weather === 'heavy_rain' ? 0.5 : 0.25;
    } else if (layoutType === 'canyon_coast') {
      // Sunset scarlet canyon & oasis warmth
      this.fog.color.setHex(0x6b4b39);
      this.fog.density = 0.0033;
      (this.scene.background as THREE.Color).setHex(0x6b4b39);
      this.hemiLight.color.setHex(0xffe2be);
      this.hemiLight.groundColor.setHex(0x6b4632);
      this.hemiLight.intensity = 1.48;
      this.sunLight.color.setHex(0xffdfb0);
      this.sunLight.intensity = 4.15;
      this.weatherMat.map = this.weatherSprites.snowRound;
      this.weatherMat.color.setHex(0xe5b982);
      this.weatherMat.size = 0.22;
      this.weatherMat.opacity = 0.42;
    } else if (layoutType === 'hydro_plant' || weather === 'snow') {
      // Crisp arctic hydro-dam twilight/frost atmosphere
      this.fog.color.setHex(0x526b80);
      this.fog.density = 0.0040;
      (this.scene.background as THREE.Color).setHex(0x526b80);
      this.hemiLight.color.setHex(0xe2f2ff);
      this.hemiLight.groundColor.setHex(0x7c8e9e);
      this.hemiLight.intensity = 1.55;
      this.sunLight.color.setHex(0xf4faff);
      this.sunLight.intensity = 3.45;
      this.weatherMat.map = this.weatherSprites.snowCrystal;
      this.weatherMat.color.setHex(0xf2f8ff);
      this.weatherMat.size = 0.42;
      this.weatherMat.opacity = 0.92;
      this.weatherRoundMat.map = this.weatherSprites.snowRound;
      this.weatherRoundMat.color.setHex(0xf6fbff);
      this.weatherRoundMat.size = 0.30;
      this.weatherRoundMat.opacity = 0.85;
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
      this.weatherMat.map = this.weatherSprites.rainStreak;
      this.weatherMat.color.setHex(0xa8c2cc);
      this.weatherMat.size = 0.55;
      this.weatherMat.opacity = 0.72;
    } else if (layoutType === 'urban_harbor') {
      // Twilight Atlantic coastal harbor mist & drizzle
      this.fog.color.setHex(0x22333b);
      this.fog.density = 0.0039;
      (this.scene.background as THREE.Color).setHex(0x22333b);
      this.hemiLight.color.setHex(0x9cc4d4);
      this.hemiLight.groundColor.setHex(0x2d3b3e);
      this.hemiLight.intensity = 1.28;
      this.sunLight.color.setHex(0xdceef6);
      this.sunLight.intensity = 3.15;
      this.weatherMat.map = this.weatherSprites.rainStreak;
      this.weatherMat.color.setHex(0x9ec0cc);
      this.weatherMat.size = 0.44;
      this.weatherMat.opacity = 0.56;
    } else if (weather === 'drizzle') {
      this.fog.color.setHex(0x34444c);
      this.fog.density = 0.0040;
      (this.scene.background as THREE.Color).setHex(0x34444c);
      this.hemiLight.color.setHex(0xa6c2d0);
      this.hemiLight.groundColor.setHex(0x4c463a);
      this.hemiLight.intensity = 1.25;
      this.sunLight.color.setHex(0xf0eae0);
      this.sunLight.intensity = 3.2;
      this.weatherMat.map = this.weatherSprites.rainStreak;
      this.weatherMat.color.setHex(0xb0c6ce);
      this.weatherMat.size = 0.42;
      this.weatherMat.opacity = 0.54;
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
      this.weatherMat.map = this.weatherSprites.snowRound;
      this.weatherMat.color.setHex(0xd6cfad);
      this.weatherMat.size = 0.18;
      this.weatherMat.opacity = 0.35;
    }
    this.weatherMat.needsUpdate = true;
    this.weatherRoundMat.needsUpdate = true;
  }

  private prewarmSceneShaders(built: BuiltWorldScene): void {
    if (this.isSoftwareGl) return;

    const restores: Array<() => void> = [];
    this.dummy.position.set(0, -999, 0);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.set(0.0001, 0.0001, 0.0001);
    this.dummy.updateMatrix();

    const pools = [this.bulletPool, this.grenadePool, this.particlePool, this.bloodPool];
    for (const pool of pools) {
      if (pool.count === 0) {
        const prevCount = pool.count;
        pool.setMatrixAt(0, this.dummy.matrix);
        pool.count = 1;
        pool.instanceMatrix.needsUpdate = true;
        restores.push(() => {
          pool.count = prevCount;
        });
      }
    }

    const candidates: Array<THREE.Object3D | undefined> = [
      this.extractBeaconBeam,
      this.extractArrow,
      this.aimLaser,
      this.aimTargetRing,
      this.chargeTelegraphMesh,
      this.sniperLaserPool[0],
      this.hazardPool[0]?.group,
      this.hazardPool[0]?.pillarMesh,
      this.playerRig.muzzleFlash,
      this.fpWeaponRoot,
      this.fpMuzzleFlash,
      built.extractionProgressRing,
      built.barrels[0]?.wreckGroup,
      built.vehicles[0]?.wreckGroup,
    ];
    const firstEnemyRig = built.enemyRigs.values().next().value;
    if (firstEnemyRig?.hpBarBg) candidates.push(firstEnemyRig.hpBarBg);
    if (firstEnemyRig?.hpBarFill) candidates.push(firstEnemyRig.hpBarFill);

    for (const obj of candidates) {
      if (obj && !obj.visible) {
        obj.visible = true;
        restores.push(() => {
          obj.visible = false;
        });
      }
    }

    for (const bRig of built.buildings) {
      if (!bRig.roofGroup.visible) {
        bRig.roofGroup.visible = true;
        restores.push(() => {
          bRig.roofGroup.visible = false;
        });
      }
    }

    try {
      this.renderer.compile(this.scene, this.camera);
    } finally {
      for (let i = restores.length - 1; i >= 0; i--) {
        restores[i]();
      }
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
    this.camGroundY = getGroundWorldZ(world, world.config.spawn.x, world.config.spawn.y) * WORLD_SCALE;
    this.applyAtmosphere(world.weather, world.config.layoutType, Boolean(world.config.isNight));
    this.prewarmSceneShaders(built);
    return built;
  }

  private getItemPickupMaterial(itemId?: BackpackItemId): THREE.MeshStandardMaterial {
    const key = itemId ?? 'bandagem';
    const existing = this.dynamicItemMats.get(key);
    if (existing) return existing;
    const def = getItemDef(key);
    const mat = new THREE.MeshStandardMaterial({
      color: def.accentColor,
      emissive: def.accentColor,
      emissiveIntensity: 0.25,
      roughness: 0.55,
      metalness: 0.2,
      envMapIntensity: 0.45,
    });
    this.dynamicItemMats.set(key, mat);
    return mat;
  }

  private syncPickups(built: BuiltWorldScene, pickups: Pickup[], timeSec: number, world: WorldData): void {
    this.activePickupIds.clear();
    for (const k of pickups) {
      this.activePickupIds.add(k.id);
      const baseY = getGroundWorldZ(world, k.x, k.y) * WORLD_SCALE;
      let mesh = built.pickupMeshes.get(k.id);
      if (!mesh) {
        mesh = new THREE.Group();
        if (k.kind === 'weapon') {
          const gunCase = new THREE.Mesh(this.dynamicWeaponCaseGeo, this.dynamicWeaponCaseMat);
          gunCase.castShadow = true;
          const stripe = new THREE.Mesh(this.dynamicWeaponAccentGeo, this.dynamicWeaponAccentMat);
          stripe.position.y = 0.2;
          mesh.add(gunCase, stripe);
        } else if (k.kind === 'item') {
          const itemMat = this.getItemPickupMaterial(k.itemId);
          const box = new THREE.Mesh(this.dynamicItemGeo, itemMat);
          box.castShadow = true;
          mesh.add(box);
        } else {
          const box = new THREE.Mesh(
            k.kind === 'ammo' ? this.dynamicAmmoGeo : this.dynamicMedGeo,
            k.kind === 'ammo' ? this.dynamicAmmoMat : this.dynamicMedMat,
          );
          box.castShadow = true;
          mesh.add(box);
        }
        mesh.position.set(k.x * WORLD_SCALE, baseY + 0.35, k.y * WORLD_SCALE);
        built.root.add(mesh);
        built.pickupMeshes.set(k.id, mesh);
      }
      mesh.position.y = baseY + (k.kind === 'weapon' ? 0.42 : 0.34) + Math.sin(timeSec * 3.2 + k.id) * 0.08;
      mesh.rotation.y = timeSec * (k.kind === 'weapon' ? 1.45 : 1.15) + k.id;
    }

    for (const [id, mesh] of built.pickupMeshes.entries()) {
      if (!this.activePickupIds.has(id)) {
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
      hazards = [],
      flashlightOn = true,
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
      settings.shadows !== this.lastShadows ||
      settings.bloom !== this.lastBloom ||
      settings.dynamicLights !== this.lastDynamicLights ||
      settings.foliageDetail !== this.lastFoliageDetail
    ) {
      this.resize(settings);
    }

    const built = this.ensureWorldBuilt(world);
    this.applyAtmosphere(world.weather, world.config.layoutType, Boolean(world.config.isNight));
    this.updateCamera(
      cameraX,
      cameraY,
      zoom,
      shake,
      cameraAngle,
      player,
      params.firstPersonPitch ?? 0,
      Boolean(params.sniperScoped),
    );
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

    // 3. Flickering campfires & sodium streetlamps (strictly capped to 3 closest PointLights for high FPS)
    const focusX = cameraX * WORLD_SCALE;
    const focusZ = cameraY * WORLD_SCALE;
    const maxLightDistSq = 28 * 28;
    const topLights: Array<THREE.PointLight | null> = [null, null, null];
    const topDists = [Infinity, Infinity, Infinity];
    const topInts = [0, 0, 0];

    const considerDynamicLight = (light: THREE.PointLight, wx: number, wz: number, targetIntensity: number) => {
      light.intensity = 0;
      if (!settings.dynamicLights) return;
      const dx = wx - focusX;
      const dz = wz - focusZ;
      const distSq = dx * dx + dz * dz;
      if (distSq > maxLightDistSq) return;
      if (distSq < topDists[0]) {
        topDists[2] = topDists[1]; topLights[2] = topLights[1]; topInts[2] = topInts[1];
        topDists[1] = topDists[0]; topLights[1] = topLights[0]; topInts[1] = topInts[0];
        topDists[0] = distSq; topLights[0] = light; topInts[0] = targetIntensity;
      } else if (distSq < topDists[1]) {
        topDists[2] = topDists[1]; topLights[2] = topLights[1]; topInts[2] = topInts[1];
        topDists[1] = distSq; topLights[1] = light; topInts[1] = targetIntensity;
      } else if (distSq < topDists[2]) {
        topDists[2] = distSq; topLights[2] = light; topInts[2] = targetIntensity;
      }
    };

    for (const fRig of built.fires) {
      const flick =
        0.84 +
        Math.sin(timeSec * 14 + fRig.data.x) * 0.14 +
        Math.cos(timeSec * 23 + fRig.data.y) * 0.08;
      considerDynamicLight(fRig.light, fRig.data.x * WORLD_SCALE, fRig.data.y * WORLD_SCALE, 9.5 * flick);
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
      const pPos = pLight.light.parent?.position;
      considerDynamicLight(
        pLight.light,
        pPos ? pPos.x : focusX,
        pPos ? pPos.z : focusZ,
        6.2 + Math.sin(timeSec * 24 + pLight.seed) * 0.35,
      );
    }
    for (let k = 0; k < 3; k++) {
      const tl = topLights[k];
      if (tl) tl.intensity = topInts[k];
    }

    // 4. Undergrowth toggle, gentle tree canopy wind sway, flowing outdoor water ripples & optional debug bounds
    built.tufts.visible = settings.foliageDetail;
    built.fenceDebugGroup.visible = this.debugFenceColliders;
    const windStrength = world.weather === 'heavy_rain' ? 0.045 : 0.018;
    if (settings.foliageDetail && !this.isMobile && settings.quality !== 'low') {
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

    // 5. Extraction pad glow, beacon pillar & player direction arrow (suppressed inside Base Segura Hub)
    const pul = 0.5 + 0.5 * Math.sin(timeSec * 3.4);
    const pGroundY = getGroundWorldZ(world, player.x, player.y) * WORLD_SCALE;
    if (world.config.isBaseHub) {
      built.extractionProgressRing.visible = false;
      this.extractBeaconBeam.visible = false;
      this.extractArrow.visible = false;
    } else if (sectorCleared) {
      built.extractionRingMat.color.setHex(0x7fc27a);
      built.extractionRingMat.emissive.setHex(0x56c252);
      built.extractionRingMat.emissiveIntensity = 1.2 + pul * 0.9;
      for (const bm of built.extractionBeacons) {
        bm.color.setHex(0x90f088);
        bm.emissive.setHex(0x6ae062);
        bm.emissiveIntensity = 2.0 + pul * 1.2;
      }
      this.extractBeaconBeam.visible = true;
      const exGroundY =
        getGroundWorldZ(world, world.config.extraction.x, world.config.extraction.y) * WORLD_SCALE;
      this.extractBeaconBeam.position.set(
        world.config.extraction.x * WORLD_SCALE,
        exGroundY + 8,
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

    if (!world.config.isBaseHub && sectorCleared && state === 'PLAYING') {
      const dx = world.config.extraction.x - player.x;
      const dy = world.config.extraction.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d > 220) {
        const ang = Math.atan2(dy, dx);
        this.extractArrow.visible = true;
        this.extractArrow.position.set(
          (player.x + Math.cos(ang) * 44) * WORLD_SCALE,
          pGroundY + 1.35 + (player.jumpZ ?? 0) * WORLD_SCALE,
          (player.y + Math.sin(ang) * 44) * WORLD_SCALE,
        );
        this.extractArrow.rotation.y = -ang;
      } else {
        this.extractArrow.visible = false;
      }
    } else {
      this.extractArrow.visible = false;
    }

    // 6. Pickups, Objectives, Base Stations, Enemies, Fauna & Player Rig
    this.syncPickups(built, world.pickups, timeSec, world);
    syncObjectiveRigs(built, world.objectives, timeSec);
    if (world.baseStations?.length) {
      syncBaseStationRigs(built, world.baseStations, player.x, player.y, timeSec);
    }
    syncEnemyRigs(built, world.enemies, this.camera.quaternion, timeSec, world);
    syncFaunaRigs(built, world.fauna, this.camera.quaternion, timeSec, world);

    // Night tactical flashlight + hazards + sniper lasers + boss charge corridor
    if (Boolean(world.config.isNight) && flashlightOn && state !== 'INTRO') {
      const flY =
        pGroundY + (player.jumpZ ?? 0) * WORLD_SCALE + (player.crouching ? 0.95 : 1.55);
      const pitch = this.firstPerson ? params.firstPersonPitch ?? 0 : -0.1;
      const cosP = Math.cos(pitch);
      this.flashlight.position.set(player.x * WORLD_SCALE, flY, player.y * WORLD_SCALE);
      this.flashlight.target.position.set(
        player.x * WORLD_SCALE + Math.cos(player.ang) * cosP * 12,
        flY + Math.sin(pitch) * 12,
        player.y * WORLD_SCALE + Math.sin(player.ang) * cosP * 12,
      );
      this.flashlight.target.updateMatrixWorld();
      this.flashlight.intensity = 34;
    } else {
      this.flashlight.intensity = 0;
    }

    for (let i = 0; i < MAX_HAZARDS; i++) {
      const slot = this.hazardPool[i];
      if (i < hazards.length) {
        const hz = hazards[i];
        const hy = getGroundWorldZ(world, hz.x, hz.y) * WORLD_SCALE + (world.hasRelief ? 0.14 : 0.06);
        slot.group.visible = true;
        slot.group.position.set(hz.x * WORLD_SCALE, hy, hz.y * WORLD_SCALE);
        slot.group.scale.setScalar(Math.max(0.5, hz.radius * WORLD_SCALE));
        if (hz.kind === 'mortar') {
          const prog = 1 - Math.max(0, Math.min(1, hz.timer / Math.max(0.05, hz.maxTimer)));
          slot.fillMat.color.setHex(0xff3b20);
          slot.fillMat.opacity = 0.22 + prog * 0.36;
          slot.ringMat.color.setHex(0xffa436);
          slot.ringMat.opacity = 0.78 + Math.sin(timeSec * 16) * 0.22;
          slot.pillarMesh.visible = true;
          slot.pillarMat.color.setHex(prog > 0.72 ? 0xffdd55 : 0xff4a22);
          slot.pillarMat.opacity = 0.22 + prog * 0.42;
        } else {
          const fade = Math.min(1, hz.timer * 1.4);
          slot.fillMat.color.setHex(0x62e62c);
          slot.fillMat.opacity = (0.26 + Math.sin(timeSec * 6 + hz.id) * 0.07) * fade;
          slot.ringMat.color.setHex(0x9eff52);
          slot.ringMat.opacity = 0.78 * fade;
          slot.pillarMesh.visible = false;
        }
      } else {
        slot.group.visible = false;
      }
    }

    let laserIdx = 0;
    for (let i = 0; i < world.enemies.length && laserIdx < MAX_SNIPER_LASERS; i++) {
      const e = world.enemies[i];
      if ((e.snipeLockTimer ?? 0) <= 0) continue;
      const beam = this.sniperLaserPool[laserIdx++];
      const eY = getGroundWorldZ(world, e.x, e.y) * WORLD_SCALE + 1.15 * e.sc;
      const dist = Math.min(28, Math.max(6, Math.hypot(player.x - e.x, player.y - e.y) * WORLD_SCALE + 2));
      beam.visible = true;
      beam.position.set(e.x * WORLD_SCALE, eY, e.y * WORLD_SCALE);
      beam.rotation.y = -e.ang;
      beam.scale.set(dist, 1, 1);
      (beam.material as THREE.MeshBasicMaterial).opacity =
        0.55 + Math.abs(Math.sin(timeSec * 18)) * 0.4;
    }
    for (let i = laserIdx; i < MAX_SNIPER_LASERS; i++) {
      this.sniperLaserPool[i].visible = false;
    }

    let showCharge = false;
    for (let i = 0; i < world.enemies.length; i++) {
      const e = world.enemies[i];
      if ((e.telegraphTimer ?? 0) > 0 && e.telegraphAng !== undefined) {
        showCharge = true;
        const eY = getGroundWorldZ(world, e.x, e.y) * WORLD_SCALE + 0.07;
        this.chargeTelegraphMesh.position.set(e.x * WORLD_SCALE, eY, e.y * WORLD_SCALE);
        this.chargeTelegraphMesh.rotation.y = -e.telegraphAng;
        (this.chargeTelegraphMesh.material as THREE.MeshBasicMaterial).opacity =
          0.26 + Math.abs(Math.sin(timeSec * 20)) * 0.28;
        break;
      }
    }
    this.chargeTelegraphMesh.visible = showCharge;

    const activeId: WeaponId =
      player.inventory.weapons[player.inventory.activeWeaponIndex]?.defId ?? 'pistola_k9';

    // Sync 1st-person glove appearance when gloves are equipped
    const gloveId = player.inventory.equipment.gloves;
    if (gloveId === 'luvas_assalto') {
      this.fpGloveMat.color.setHex(0x1c2026);
      this.fpGloveMat.metalness = 0.6;
      this.fpGloveMat.roughness = 0.4;
    } else if (gloveId === 'luvas_taticas') {
      this.fpGloveMat.color.setHex(0x36483a);
      this.fpGloveMat.metalness = 0.25;
      this.fpGloveMat.roughness = 0.65;
    } else {
      this.fpGloveMat.color.setHex(0x202221);
      this.fpGloveMat.metalness = 0.1;
      this.fpGloveMat.roughness = 0.78;
    }

    const animDt =
      this.lastAnimSec > 0 ? Math.min(0.05, Math.max(0.001, timeSec - this.lastAnimSec)) : 0.016;
    this.lastAnimSec = timeSec;

    const showPlayer = state !== 'INTRO';
    this.playerRig.root.visible = showPlayer && !this.firstPerson;
    if (this.playerRig.root.visible) {
      const jumpY = (player.jumpZ ?? 0) * WORLD_SCALE;
      const airborne = jumpY > 0.08;
      syncRigEquipment(this.playerRig, player.inventory.equipment, activeId);
      this.playerRig.root.position.set(player.x * WORLD_SCALE, pGroundY + jumpY, player.y * WORLD_SCALE);
      this.playerRig.root.rotation.y = -player.ang;

      const st =
        this.playerRig.animState ??
        (this.playerRig.animState = { crouch: 0, fDot: 1, sDot: 0, moveBlend: 0 });
      const blendSpeed = Math.min(1, animDt * 14);
      const targetCrouch = player.crouching ? 1 : 0;
      const targetMove = player.moving && !airborne ? 1 : 0;
      const targetFDot = player.moving ? (player.moveForwardDot ?? 1) : st.fDot;
      const targetSDot = player.moving ? (player.moveStrafeDot ?? 0) : 0;

      st.crouch += (targetCrouch - st.crouch) * Math.min(1, animDt * 12);
      st.moveBlend += (targetMove - st.moveBlend) * blendSpeed;
      st.fDot += (targetFDot - st.fDot) * blendSpeed;
      st.sDot += (targetSDot - st.sDot) * blendSpeed;

      const c = st.crouch;
      const m = st.moveBlend;
      const dirSign = st.fDot >= -0.05 ? 1 : -1;
      const ph = player.phase;

      this.playerRig.torso.rotation.y = 0;
      this.playerRig.torso.rotation.x = 0;
      this.playerRig.torso.scale.set(1, 1, 1);

      // Standing vs kneeling tactical crouch pose without squashing the upper body
      const hipY = 0.62 - 0.20 * c;
      this.playerRig.leftLeg.position.y = hipY;
      this.playerRig.rightLeg.position.y = hipY;

      // Directional stride: forward walks forward, backpedal reverses swing cleanly, strafe opens legs laterally
      const fwdSwing = Math.sin(ph) * (0.56 * st.fDot) * m;
      const strafeRoll = Math.sin(ph) * (0.28 * st.sDot) * m;
      const leftLift = Math.max(0, Math.cos(ph * dirSign));
      const rightLift = Math.max(0, -Math.cos(ph * dirSign));

      const standHipL = airborne ? 0.34 : fwdSwing;
      const standHipR = airborne ? -0.26 : -fwdSwing;
      const standKneeL = airborne ? -0.68 : -0.14 - leftLift * 0.56 * m;
      const standKneeR = airborne ? -0.45 : -0.14 - rightLift * 0.56 * m;

      // Tactical kneeling crouch stance: front leg bent upright (thigh forward, shin vertical), rear leg tucked down
      const crouchStep = Math.sin(ph) * 0.30 * st.fDot * m;
      const crouchHipL = 1.14 + crouchStep;
      const crouchHipR = 0.10 - crouchStep * 0.85;
      const crouchKneeL = -1.16 - Math.max(0, Math.cos(ph)) * 0.22 * m;
      const crouchKneeR = -1.42 + Math.max(0, -Math.cos(ph)) * 0.22 * m;

      this.playerRig.leftLeg.rotation.z = standHipL + (crouchHipL - standHipL) * c;
      this.playerRig.rightLeg.rotation.z = standHipR + (crouchHipR - standHipR) * c;
      this.playerRig.leftKnee.rotation.z = standKneeL + (crouchKneeL - standKneeL) * c;
      this.playerRig.rightKnee.rotation.z = standKneeR + (crouchKneeR - standKneeR) * c;

      const lateralSplay = strafeRoll * (1 - c * 0.65);
      this.playerRig.leftLeg.rotation.x = lateralSplay;
      this.playerRig.rightLeg.rotation.x = -lateralSplay;

      const bob = airborne ? 0 : Math.abs(Math.sin(ph)) * 0.045 * m * (1 - c * 0.45);
      this.playerRig.torso.position.y = hipY + 0.02 + bob;
      this.playerRig.torso.rotation.z = -0.06 * m * st.fDot * (1 - c) - 0.18 * c;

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
        const kick = player.muzzleFlash > 0 ? (activeId === 'escopeta_tatica' || activeId === 'sniper_tatica' ? 0.22 : 0.1) : 0;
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
          const baseScale =
            activeId === 'escopeta_tatica' || activeId === 'sniper_tatica'
              ? 1.35
              : activeId === 'rifle_assalto'
                ? 1.05
                : 0.85;
          this.playerRig.muzzleFlash.scale.setScalar(baseScale + Math.random() * 0.42);
        }
      }
      if (this.playerRig.muzzleLight) {
        this.playerRig.muzzleLight.intensity =
          hasFlash && settings.dynamicLights
            ? activeId === 'escopeta_tatica' || activeId === 'sniper_tatica'
              ? 9.5
              : 7.5
            : 0;
      }
    }

    this.updateFirstPersonViewmodel(player, activeId, state, timeSec, Boolean(params.sniperScoped));

    if (!this.firstPerson && showPlayer && state === 'PLAYING' && aimPreview?.active) {
      this.aimLaser.visible = true;
      this.aimLaser.position.set(player.x * WORLD_SCALE, pGroundY + 0.18, player.y * WORLD_SCALE);
      this.aimLaser.rotation.y = -player.ang;
      this.aimLaser.scale.set(Math.max(1, aimPreview.length * WORLD_SCALE), 1, 1);
      const laserMat = this.aimLaser.material as THREE.MeshBasicMaterial;
      if (aimPreview.targetX !== undefined && aimPreview.targetY !== undefined) {
        laserMat.color.setHex(0xcf5a3e);
        laserMat.opacity = 0.52;
        this.aimTargetRing.visible = true;
        const targetGroundY = getGroundWorldZ(world, aimPreview.targetX, aimPreview.targetY) * WORLD_SCALE;
        this.aimTargetRing.position.set(
          aimPreview.targetX * WORLD_SCALE,
          targetGroundY + 0.14,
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
      const horizSpd = Math.hypot(b.vx, b.vy);
      const ang = Math.atan2(b.vy, b.vx);
      const pitchAng = b.vz !== undefined ? Math.atan2(b.vz, Math.max(1e-4, horizSpd)) : 0;
      const by = b.z !== undefined ? Math.max(0.06, b.z * WORLD_SCALE) : 0.88;
      this.dummy.position.set(b.x * WORLD_SCALE, by, b.y * WORLD_SCALE);
      this.dummy.rotation.set(0, -ang, pitchAng, 'YZX');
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

    // 9. Instanced Blood Decals (organic arterial splatter planes)
    const blCount = Math.min(MAX_BLOOD, blood.length);
    for (let i = 0; i < blCount; i++) {
      const bl = blood[i];
      const blY = getGroundWorldZ(world, bl.x, bl.y) * WORLD_SCALE + 0.032;
      this.dummy.position.set(bl.x * WORLD_SCALE, blY, bl.y * WORLD_SCALE);
      this.dummy.rotation.set(0, bl.rot, 0);
      this.dummy.scale.set(bl.r * WORLD_SCALE * 1.1, 1, bl.r * WORLD_SCALE * 1.1);
      this.dummy.updateMatrix();
      this.bloodPool.setMatrixAt(i, this.dummy.matrix);
    }
    this.bloodPool.count = blCount;
    if (blCount > 0) {
      this.bloodPool.instanceMatrix.needsUpdate = true;
    }

    // 10. Sky cloud drift & 3D Atmospheric Precipitation / Dust
    this.skyDome.rotation.y = timeSec * 0.004;

    const isSnow = world.weather === 'snow' || world.config.layoutType === 'hydro_plant';
    const showWeather =
      settings.particles &&
      (world.weather !== 'normal' || isSnow || settings.quality !== 'low');
    this.weatherPoints.visible = showWeather;
    this.weatherPointsRound.visible = showWeather && isSnow;

    if (showWeather) {
      const wdt = this.lastWeatherTime > 0 ? Math.min(0.05, Math.max(0.001, timeSec - this.lastWeatherTime)) : 0.016;
      this.lastWeatherTime = timeSec;
      const cx = cameraX * WORLD_SCALE;
      const cz = cameraY * WORLD_SCALE;
      this.weatherPoints.position.set(cx, this.camGroundY, cz);
      this.weatherPointsRound.position.set(cx, this.camGroundY, cz);

      const fallSpeed =
        world.weather === 'heavy_rain'
          ? 24
          : world.weather === 'drizzle'
            ? 15
            : isSnow
              ? 2.6
              : 0.45;
      const driftX =
        world.weather === 'heavy_rain'
          ? -3.5
          : world.weather === 'drizzle'
            ? -1.6
            : isSnow
              ? Math.sin(timeSec * 1.1) * 1.0
              : Math.cos(timeSec * 0.6) * 0.5;
      const baseCount =
        world.weather === 'heavy_rain'
          ? WEATHER_COUNT
          : isSnow
            ? 340
            : world.weather === 'drizzle'
              ? 420
              : 140;
      const activeCount = this.isMobile ? Math.round(baseCount * 0.45) : baseCount;
      this.weatherPoints.geometry.setDrawRange(0, activeCount);

      for (let i = 0; i < activeCount; i++) {
        const idx = i * 3;
        const swayX = isSnow ? driftX + Math.sin(timeSec * 1.5 + i * 0.73) * 0.72 : driftX;
        const swayZ = isSnow ? Math.cos(timeSec * 1.25 + i * 0.51) * 0.55 : 0;
        const speedMul = isSnow ? 0.76 + (i % 5) * 0.11 : 1;
        this.weatherPositions[idx] += swayX * wdt;
        this.weatherPositions[idx + 1] -= fallSpeed * speedMul * wdt;
        this.weatherPositions[idx + 2] += swayZ * wdt;
        if (this.weatherPositions[idx + 1] < 0) {
          this.weatherPositions[idx] = (Math.random() - 0.5) * 48;
          this.weatherPositions[idx + 1] = 18 + Math.random() * 4;
          this.weatherPositions[idx + 2] = (Math.random() - 0.5) * 48;
        }
      }
      (this.weatherPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

      if (isSnow) {
        const roundCount = this.isMobile ? 160 : 380;
        this.weatherPointsRound.geometry.setDrawRange(0, roundCount);
        for (let i = 0; i < roundCount; i++) {
          const idx = i * 3;
          const swayX = driftX + Math.cos(timeSec * 1.35 + i * 0.61) * 0.85;
          const swayZ = Math.sin(timeSec * 1.15 + i * 0.89) * 0.65;
          const speedMul = 0.68 + (i % 6) * 0.10;
          this.weatherRoundPositions[idx] += swayX * wdt;
          this.weatherRoundPositions[idx + 1] -= fallSpeed * speedMul * wdt;
          this.weatherRoundPositions[idx + 2] += swayZ * wdt;
          if (this.weatherRoundPositions[idx + 1] < 0) {
            this.weatherRoundPositions[idx] = (Math.random() - 0.5) * 48;
            this.weatherRoundPositions[idx + 1] = 18 + Math.random() * 4;
            this.weatherRoundPositions[idx + 2] = (Math.random() - 0.5) * 48;
          }
        }
        (this.weatherPointsRound.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
    }

    // 11. Lightweight hurt flash vignette
    if (this.hurtEl) {
      this.hurtEl.style.opacity = hurtTimer > 0 ? String(Math.min(0.65, hurtTimer * 1.1)) : '0';
    }

    // 12. Render scene (EffectComposer only when bloom is enabled on GPU, direct render otherwise for max FPS)
    if (this.composer && !this.isSoftwareGl && settings.bloom) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private updateFirstPersonViewmodel(
    player: PlayerState,
    activeId: WeaponId,
    state: GameState,
    timeSec: number,
    sniperScoped = false,
  ): void {
    const visible = this.firstPerson && state === 'PLAYING' && !sniperScoped;
    this.fpWeaponRoot.visible = visible;
    if (!visible) {
      this.fpMuzzleFlash.visible = false;
      this.fpRecoilOffset = 0;
      this.fpLastMuzzleActive = false;
      return;
    }

    if (this.fpActiveWeaponId !== activeId) {
      for (const [wid, grp] of Object.entries(this.fpWeaponMeshes)) {
        grp.visible = wid === activeId;
      }
      this.fpActiveWeaponId = activeId;
      const wDef = WEAPONS[activeId];
      this.fpMuzzleFlash.position.set(wDef.muzzleOffsetX * 0.72, 0.035, 0);
    }

    const hasFlash = player.muzzleFlash > 0;
    if (hasFlash && !this.fpLastMuzzleActive) {
      this.fpRecoilOffset =
        activeId === 'sniper_tatica'
          ? 0.14
          : activeId === 'escopeta_tatica'
            ? 0.12
            : activeId === 'rifle_assalto'
              ? 0.055
              : 0.065;
    }
    this.fpLastMuzzleActive = hasFlash;
    this.fpRecoilOffset *= 0.76;

    const bobAmp = player.moving ? (player.sprinting ? 0.022 : player.crouching ? 0.006 : 0.013) : 0.0025;
    const bobX = player.moving
      ? Math.cos(player.phase * 0.5) * bobAmp
      : Math.sin(timeSec * 1.6) * 0.002;
    const bobY = player.moving
      ? Math.abs(Math.sin(player.phase)) * -bobAmp * 1.15
      : Math.cos(timeSec * 2.1) * 0.0025;

    const swapDrop =
      player.swapTimer > 0 && player.swapDuration > 0
        ? Math.sin((player.swapTimer / player.swapDuration) * Math.PI) * -0.18
        : 0;
    const reloadTilt =
      player.reloadTimer > 0 && player.reloadDuration > 0
        ? Math.sin((player.reloadTimer / player.reloadDuration) * Math.PI) * 0.45
        : 0;
    const sprintRoll = player.moving && player.sprinting ? -0.16 : 0;
    const crouchShiftY = player.crouching ? -0.025 : 0;

    this.fpWeaponRoot.position.set(
      0.24 + bobX,
      -0.22 + bobY + swapDrop + crouchShiftY - reloadTilt * 0.16,
      -0.44 + this.fpRecoilOffset,
    );
    this.fpWeaponRoot.rotation.set(
      this.fpRecoilOffset * 1.45 - reloadTilt * 0.65,
      reloadTilt * 0.35,
      sprintRoll + reloadTilt * 0.45,
    );

    this.fpMuzzleFlash.visible = hasFlash;
    if (hasFlash) {
      const fScale =
        activeId === 'sniper_tatica' || activeId === 'escopeta_tatica'
          ? 1.45
          : activeId === 'rifle_assalto'
            ? 1.1
            : 0.9;
      this.fpMuzzleFlash.scale.set(
        (1.65 + Math.random() * 0.5) * fScale,
        (0.8 + Math.random() * 0.3) * fScale,
        (0.8 + Math.random() * 0.3) * fScale,
      );
    }
  }

  public destroy(): void {
    delete (window as unknown as { __kazzarSetDebugFences?: (enabled: boolean) => void })
      .__kazzarSetDebugFences;
    this.scene.remove(this.playerRig.root);
    this.playerRig.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else m.material?.dispose();
      }
    });
    if (this.builtWorld) {
      this.scene.remove(this.builtWorld.root);
      this.builtWorld.dispose();
      this.builtWorld = null;
    }
    this.fpWeaponRoot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) {
          m.material.forEach((mat) => mat.dispose());
        } else {
          m.material?.dispose();
        }
      }
    });
    this.skyDome.geometry.dispose();
    this.skyDomeMat.dispose();
    for (const tex of this.skyTexCache.values()) {
      tex.dispose();
    }
    this.skyTexCache.clear();
    this.weatherPoints.geometry.dispose();
    this.weatherMat.dispose();
    this.weatherPointsRound.geometry.dispose();
    this.weatherRoundMat.dispose();
    this.weatherSprites.dispose();
    this.hazardFillGeo.dispose();
    this.hazardRingGeo.dispose();
    for (const h of this.hazardPool) {
      h.fillMat.dispose();
      h.ringMat.dispose();
    }
    this.sniperLaserGeo.dispose();
    for (const beam of this.sniperLaserPool) {
      (beam.material as THREE.Material).dispose();
    }
    this.chargeTelegraphMesh.geometry.dispose();
    (this.chargeTelegraphMesh.material as THREE.Material).dispose();
    this.dynamicItemGeo.dispose();
    for (const mat of this.dynamicItemMats.values()) {
      mat.dispose();
    }
    this.dynamicItemMats.clear();
    this.texLib.dispose();
    this.envRenderTarget.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
