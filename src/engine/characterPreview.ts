import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { WeaponId } from '../types/weapons';
import type { EquipmentState } from '../types/inventory';
import { buildCharacterRig, syncRigEquipment, type CharacterRig } from './sceneBuilders';

/**
% Dedicated 3D rotating operator showcase renderer for the Backpack overlay.
% Displays the operator with live equipped gear and active weapon.
 */
export class OperatorShowcaseRenderer {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmremGenerator: THREE.PMREMGenerator | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;

  private operatorRoot: THREE.Group;
  private operatorRig: CharacterRig | null = null;
  private ringGroup: THREE.Group;

  private visible = false;
  private destroyed = false;
  private rafId = 0;
  private lastTs = 0;
  private lastWidth = 0;
  private lastHeight = 0;
  private resizeRafId = 0;
  private yaw = 0.45;
  private dragging = false;
  private dragPointerId: number | null = null;
  private lastDragX = 0;
  private resizeObserver: ResizeObserver | null = null;

  private currentEquipment: EquipmentState = {};
  private currentWeaponId: WeaponId = 'pistola_k9';

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 1.0, 0.1, 30);
    this.updateCameraFraming();

    this.operatorRoot = new THREE.Group();
    this.scene.add(this.operatorRoot);

    this.ringGroup = this.buildTurntableRings();
    this.ringGroup.position.y = 0.01;
    this.scene.add(this.ringGroup);

    this.setupLighting();
    this.rebuildOperator();

    try {
      const renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.2;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer = renderer;

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new RoomEnvironment();
      this.envRT = pmrem.fromScene(envScene, 0.04);
      this.scene.environment = this.envRT.texture;
      envScene.dispose();
      this.pmremGenerator = pmrem;
    } catch {
      this.renderer = null;
    }

    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.visible) return;
        cancelAnimationFrame(this.resizeRafId);
        this.resizeRafId = requestAnimationFrame(() => this.resize());
      });
      this.resizeObserver.observe(canvas.parentElement);
    }

    canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xe8f2ff, 0x242820, 0.85);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff4e0, 2.2);
    key.position.set(2.2, 3.4, 2.6);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x7cc2ff, 1.35);
    rim.position.set(-2.4, 2.0, -2.2);
    this.scene.add(rim);

    const underGlow = new THREE.PointLight(0x7fc27a, 0.9, 4.0, 2);
    underGlow.position.set(0, 0.2, 0.8);
    this.scene.add(underGlow);
  }

  private buildTurntableRings(): THREE.Group {
    const g = new THREE.Group();
    const outer = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 0.74, 64),
      new THREE.MeshBasicMaterial({
        color: 0x7fc27a,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
      }),
    );
    outer.rotation.x = -Math.PI / 2;
    g.add(outer);

    const inner = new THREE.Mesh(
      new THREE.RingGeometry(0.48, 0.49, 48),
      new THREE.MeshBasicMaterial({
        color: 0xe8e2cc,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
      }),
    );
    inner.rotation.x = -Math.PI / 2;
    g.add(inner);

    return g;
  }

  private updateCameraFraming(): void {
    const aspect = Math.max(0.55, this.camera.aspect || 1);
    const halfFovRad = THREE.MathUtils.degToRad(this.camera.fov * 0.5);
    const halfHeightNeeded = 1.18;
    const halfWidthNeeded = 0.68;
    const distV = halfHeightNeeded / Math.tan(halfFovRad);
    const distH = halfWidthNeeded / (Math.tan(halfFovRad) * aspect);
    const dist = Math.max(3.65, distV, distH);
    this.camera.position.set(0, 1.06, dist);
    this.camera.lookAt(0, 0.98, 0);
  }

  private clearOperatorRoot(): void {
    while (this.operatorRoot.children.length > 0) {
      const child = this.operatorRoot.children[0];
      this.operatorRoot.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material?.dispose();
          }
        }
      });
    }
  }

  private rebuildOperator(): void {
    this.clearOperatorRoot();

    const rig = buildCharacterRig({
      scale: 1.15,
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

    syncRigEquipment(rig, this.currentEquipment, this.currentWeaponId);
    this.operatorRoot.add(rig.root);
    this.operatorRig = rig;
  }

  public updateState(equipment: EquipmentState, weaponId: WeaponId): void {
    let changed = false;
    if (this.currentWeaponId !== weaponId) {
      this.currentWeaponId = weaponId;
      changed = true;
    }
    const eqStringPrev = JSON.stringify(this.currentEquipment);
    const eqStringNext = JSON.stringify(equipment);
    if (eqStringPrev !== eqStringNext) {
      this.currentEquipment = { ...equipment };
      changed = true;
    }

    if (changed && this.operatorRig) {
      syncRigEquipment(this.operatorRig, this.currentEquipment, this.currentWeaponId);
      if (this.visible) this.renderOnce();
    }
  }

  public setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    if (visible) {
      this.lastTs = performance.now();
      requestAnimationFrame(() => {
        if (!this.visible) return;
        this.resize();
        this.startLoop();
      });
    } else {
      cancelAnimationFrame(this.rafId);
      cancelAnimationFrame(this.resizeRafId);
      this.rafId = 0;
      this.resizeRafId = 0;
    }
  }

  public resize(): void {
    if (!this.renderer || !this.visible) return;
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rawW = parent.clientWidth;
    const rawH = parent.clientHeight;
    if (rawW < 16 || rawH < 16) return;

    const width = Math.min(640, Math.round(rawW));
    const height = Math.min(850, Math.round(rawH));
    if (width === this.lastWidth && height === this.lastHeight) return;

    this.lastWidth = width;
    this.lastHeight = height;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.updateCameraFraming();
    this.camera.updateProjectionMatrix();
    this.renderOnce();
  }

  private startLoop(): void {
    cancelAnimationFrame(this.rafId);
    const tick = (ts: number) => {
      if (!this.visible || this.destroyed) return;
      const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
      this.lastTs = ts;

      if (!this.dragging) {
        this.yaw += dt * 0.45;
      }

      this.operatorRoot.rotation.y = this.yaw;
      this.ringGroup.rotation.y = -this.yaw * 0.4;

      this.renderOnce();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private renderOnce(): void {
    if (!this.renderer || this.destroyed) return;
    this.renderer.render(this.scene, this.camera);
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.dragging = true;
    this.dragPointerId = e.pointerId;
    this.lastDragX = e.clientX;
    this.canvas.setPointerCapture?.(e.pointerId);
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.dragging || e.pointerId !== this.dragPointerId) return;
    const dx = e.clientX - this.lastDragX;
    this.lastDragX = e.clientX;
    this.yaw += dx * 0.015;
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.dragPointerId) return;
    this.dragging = false;
    this.dragPointerId = null;
  };

  public destroy(): void {
    this.destroyed = true;
    this.visible = false;
    cancelAnimationFrame(this.rafId);
    cancelAnimationFrame(this.resizeRafId);
    this.resizeObserver?.disconnect();
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.envRT?.dispose();
    this.pmremGenerator?.dispose();
    this.renderer?.dispose();
    this.renderer = null;
  }
}
