import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { WeaponId } from '../types/weapons';
import { buildWeaponMesh } from './sceneBuilders';

/**
 * Dedicated 3D rotating showcase renderer for the Arsenal menu.
 * Shares geometry directly via buildWeaponMesh and illuminates with studio RoomEnvironment.
 */
export class WeaponShowcaseRenderer {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmremGenerator: THREE.PMREMGenerator | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;

  private weaponRoot: THREE.Group;
  private ringGroup: THREE.Group;
  private currentWeaponId: WeaponId | null = null;

  private visible = false;
  private rafId = 0;
  private lastTs = 0;
  private lastWidth = 0;
  private lastHeight = 0;
  private resizeRafId = 0;
  private yaw = -0.55;
  private pitch = 0.18;
  private dragging = false;
  private dragPointerId: number | null = null;
  private lastDragX = 0;
  private lastDragY = 0;
  private resizeObserver: ResizeObserver | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1.35, 0.1, 30);
    this.updateCameraFraming();

    this.weaponRoot = new THREE.Group();
    this.scene.add(this.weaponRoot);

    this.ringGroup = this.buildTurntableRings();
    this.ringGroup.position.y = -0.34;
    this.scene.add(this.ringGroup);

    this.setupLighting();

    try {
      const renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.28;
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

    this.setWeapon('pistola_k9');
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xe6edf5, 0x1a2016, 0.72);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffebc8, 2.0);
    key.position.set(2.4, 3.1, 2.8);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x7cb6ff, 1.45);
    rim.position.set(-2.6, 1.5, -2.4);
    this.scene.add(rim);

    const underGlow = new THREE.PointLight(0xe0bb4e, 0.8, 4.5, 2);
    underGlow.position.set(0, -0.55, 0.65);
    this.scene.add(underGlow);
  }

  private buildTurntableRings(): THREE.Group {
    const g = new THREE.Group();
    const outer = new THREE.Mesh(
      new THREE.RingGeometry(0.56, 0.578, 64),
      new THREE.MeshBasicMaterial({
        color: 0xe0bb4e,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
      }),
    );
    outer.rotation.x = -Math.PI / 2;
    g.add(outer);

    const inner = new THREE.Mesh(
      new THREE.RingGeometry(0.36, 0.37, 48),
      new THREE.MeshBasicMaterial({
        color: 0xe8e2cc,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
      }),
    );
    inner.rotation.x = -Math.PI / 2;
    g.add(inner);

    return g;
  }

  private updateCameraFraming(): void {
    const halfH = 0.46;
    const halfW = 0.72;
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const tanHalf = Math.tan(vFovRad / 2);
    const distV = halfH / tanHalf;
    const distH = halfW / (tanHalf * Math.max(0.55, this.camera.aspect));
    const dist = Math.max(distV, distH) * 1.15;
    this.camera.position.set(0, dist * 0.14, dist);
    this.camera.lookAt(0, -0.02, 0);
  }

  public setWeapon(weaponId: WeaponId): void {
    if (this.currentWeaponId === weaponId) return;
    this.currentWeaponId = weaponId;

    while (this.weaponRoot.children.length > 0) {
      const child = this.weaponRoot.children[0];
      this.weaponRoot.remove(child);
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

    const mesh = buildWeaponMesh(weaponId, 1, false);
    const box = new THREE.Box3().setFromObject(mesh);
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);

    // Center the weapon around its geometric midpoint and normalize display scale
    mesh.position.sub(center);
    const maxDim = Math.max(size.x, size.y, size.z, 0.1);
    const targetSpan =
      weaponId === 'pistola_k9' ? 0.85 : weaponId === 'sniper_tatica' ? 1.32 : 1.18;
    const normScale = targetSpan / maxDim;

    const holder = new THREE.Group();
    holder.scale.setScalar(normScale);
    holder.add(mesh);
    this.weaponRoot.add(holder);

    this.updateCameraFraming();
    this.yaw = -0.58;
    this.pitch = 0.16;

    if (this.visible) {
      this.renderOnce();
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

    const width = Math.min(1024, Math.round(rawW));
    const height = Math.min(640, Math.round(rawH));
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
      if (!this.visible) return;
      const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
      this.lastTs = ts;

      if (!this.dragging) {
        this.yaw += dt * 0.78;
        this.pitch += (0.16 - this.pitch) * Math.min(1, dt * 4);
      }

      this.weaponRoot.rotation.set(this.pitch, this.yaw, -0.08);
      this.weaponRoot.position.y = Math.sin(ts * 0.0022) * 0.024 + 0.02;
      this.ringGroup.rotation.y = -this.yaw * 0.35;

      this.renderOnce();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private renderOnce(): void {
    if (!this.renderer) return;
    this.renderer.render(this.scene, this.camera);
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.dragging = true;
    this.dragPointerId = e.pointerId;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
    this.canvas.setPointerCapture?.(e.pointerId);
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.dragging || e.pointerId !== this.dragPointerId) return;
    const dx = e.clientX - this.lastDragX;
    const dy = e.clientY - this.lastDragY;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
    this.yaw += dx * 0.012;
    this.pitch = Math.max(-0.55, Math.min(0.65, this.pitch + dy * 0.008));
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.dragPointerId) return;
    this.dragging = false;
    this.dragPointerId = null;
  };

  public destroy(): void {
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
