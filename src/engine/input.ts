export interface InputCallbacks {
  onEscape: () => void;
  onReload: () => void;
  onToggleMute: () => void;
  onConfirm: () => void;
  onWeaponSlot?: (index: number) => void;
  onWeaponCycle?: () => void;
  onPointerActivate?: () => void;
  onZoom?: (deltaY: number) => void;
  onJump?: () => void;
  onTogglePerspective?: () => void;
  onToggleCrouch?: () => void;
  onInteract?: () => void;
  onGrenade?: () => void;
  onRotateMap?: (dir: -1 | 1) => void;
  onToggleScope?: () => void;
  onToggleFlashlight?: () => void;
  onToggleBackpack?: () => void;
}

export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0
  );
}

export class InputManager {
  public readonly keys: Record<string, boolean> = {};
  public readonly mouse = { x: 0, y: 0, down: false };

  public mouseDeltaX = 0;
  public mouseDeltaY = 0;
  private lastClientX = 0;
  private lastClientY = 0;
  private hasLastClientPos = false;
  private firstPersonMode = false;
  private backpackOpen = false;

  private canvas: HTMLCanvasElement;
  private callbacks: InputCallbacks;

  // Touch twin-stick state (left movement stick, right aim/fire pad)
  private movePointerId: number | null = null;
  private moveOrigin = { x: 0, y: 0 };
  private moveStick = { x: 0, y: 0, active: false, sprinting: false };

  private aimPointerId: number | null = null;
  private aimOrigin = { x: 0, y: 0 };
  private aimStick = { x: 0, y: 0, active: false };

  private fireBtnPointerId: number | null = null;
  private fireBtnOrigin = { x: 0, y: 0 };
  private fireLastPos = { x: 0, y: 0 };
  private fireDrag = { x: 0, y: 0, down: false };

  private lookPointerId: number | null = null;
  private lastLookPos = { x: 0, y: 0 };
  private touchLookDeltaX = 0;
  private touchLookDeltaY = 0;

  private moveAreaEl: HTMLElement | null;
  private moveZoneEl: HTMLElement | null;
  private moveKnobEl: HTMLElement | null;
  private lookZoneEl: HTMLElement | null;
  private aimPadEl: HTMLElement | null;
  private aimKnobEl: HTMLElement | null;
  private fireBtnEl: HTMLElement | null;

  private boundButtons: Array<{ el: HTMLElement; handler: (e: Event) => void }> = [];
  private lastInputWasTouch = isTouchDevice();
  private lastTouchTs = 0;

  constructor(canvas: HTMLCanvasElement, callbacks: InputCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.moveAreaEl = document.getElementById('mobile-controls-left');
    this.moveZoneEl = document.getElementById('touch-move-zone');
    this.moveKnobEl = document.getElementById('touch-move-knob');
    this.lookZoneEl = document.getElementById('mobile-look-zone');
    this.aimPadEl = document.getElementById('touch-aim-pad');
    this.aimKnobEl = document.getElementById('touch-aim-knob');
    this.fireBtnEl = document.getElementById('btn-touch-fire');

    if (isTouchDevice()) {
      document.body.classList.add('is-touch');
    }

    this.bind();
    this.bindTouchControls();
  }

  public clearInputs(): void {
    for (const k of Object.keys(this.keys)) {
      this.keys[k] = false;
    }
    this.mouse.down = false;
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    this.touchLookDeltaX = 0;
    this.touchLookDeltaY = 0;
    this.lookPointerId = null;
    this.hasLastClientPos = false;
    this.resetMoveStick();
    this.resetAimStick();
    this.resetFireBtn();
  }

  public consumeMouseDelta(): { dx: number; dy: number } {
    const dx = this.mouseDeltaX;
    const dy = this.mouseDeltaY;
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    return { dx, dy };
  }

  public consumeTouchLookDelta(): { dx: number; dy: number } {
    const dx = this.touchLookDeltaX;
    const dy = this.touchLookDeltaY;
    this.touchLookDeltaX = 0;
    this.touchLookDeltaY = 0;
    return { dx, dy };
  }

  public getNormalizedMousePos(): { nx: number; ny: number } {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width || window.innerWidth);
    const h = Math.max(1, rect.height || window.innerHeight);
    return {
      nx: ((this.mouse.x - rect.left) / w) * 2 - 1,
      ny: ((this.mouse.y - rect.top) / h) * 2 - 1,
    };
  }

  public setBackpackOpen(open: boolean): void {
    this.backpackOpen = open;
    if (open) {
      this.clearInputs();
    }
  }

  public setFirstPersonMode(enabled: boolean): void {
    this.firstPersonMode = enabled;
    if (enabled && !this.backpackOpen) {
      document.body.classList.add('is-first-person');
      this.requestPointerLock();
    } else {
      document.body.classList.remove('is-first-person');
      this.exitPointerLock();
    }
  }

  public requestPointerLock(): void {
    if (document.pointerLockElement !== this.canvas) {
      try {
        const p = this.canvas.requestPointerLock?.();
        if (p && typeof (p as Promise<void>).catch === 'function') {
          (p as Promise<void>).catch(() => {});
        }
      } catch {
        // Ignore iframe / permission errors
      }
    }
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement === this.canvas) {
      try {
        document.exitPointerLock?.();
      } catch {
        // Ignore
      }
    }
  }

  public isPointerLocked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  public getMoveVector(firstPerson = false): { x: number; y: number; sprinting: boolean } {
    const kbX =
      (this.keys['d'] || (!firstPerson && this.keys['arrowright']) ? 1 : 0) -
      (this.keys['a'] || (!firstPerson && this.keys['arrowleft']) ? 1 : 0);
    const kbY =
      (this.keys['s'] || (!firstPerson && this.keys['arrowdown']) ? 1 : 0) -
      (this.keys['w'] || (!firstPerson && this.keys['arrowup']) ? 1 : 0);

    if (this.moveStick.active && (Math.abs(this.moveStick.x) > 0.01 || Math.abs(this.moveStick.y) > 0.01)) {
      return {
        x: this.moveStick.x,
        y: this.moveStick.y,
        sprinting: this.moveStick.sprinting || Boolean(this.keys['shift']),
      };
    }

    return {
      x: kbX,
      y: kbY,
      sprinting: Boolean(this.keys['shift']),
    };
  }

  public getAimInput(): { active: boolean; dragging: boolean; down: boolean; x: number; y: number } {
    if (this.aimStick.active) {
      const mag = Math.hypot(this.aimStick.x, this.aimStick.y);
      return {
        active: true,
        dragging: mag > 0.14,
        down: this.fireDrag.down,
        x: this.aimStick.x,
        y: this.aimStick.y,
      };
    }
    const fireDragMag = Math.hypot(this.fireDrag.x, this.fireDrag.y);
    if (this.fireDrag.down && fireDragMag > 0.18) {
      return {
        active: true,
        dragging: true,
        down: true,
        x: this.fireDrag.x,
        y: this.fireDrag.y,
      };
    }
    return {
      active: false,
      dragging: false,
      down: this.fireDrag.down,
      x: 0,
      y: 0,
    };
  }

  public isFiring(): boolean {
    return this.mouse.down || this.fireDrag.down;
  }

  public isTouchAimMode(): boolean {
    return this.aimStick.active || this.moveStick.active || this.fireDrag.down || this.lastInputWasTouch;
  }

  public hasMouseMoved(): boolean {
    return this.mouse.x !== 0 || this.mouse.y !== 0;
  }

  private bind(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('mousemove', this.handleMouseMove);
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
  }

  private bindTouchControls(): void {
    const moveTarget = this.moveAreaEl ?? this.moveZoneEl;
    if (moveTarget) {
      moveTarget.addEventListener('pointerdown', this.handleMovePointerDown);
      moveTarget.addEventListener('pointermove', this.handleMovePointerMove);
      moveTarget.addEventListener('pointerup', this.handleMovePointerEnd);
      moveTarget.addEventListener('pointercancel', this.handleMovePointerEnd);
    }
    if (this.lookZoneEl) {
      this.lookZoneEl.addEventListener('pointerdown', this.handleLookPointerDown);
      this.lookZoneEl.addEventListener('pointermove', this.handleLookPointerMove);
      this.lookZoneEl.addEventListener('pointerup', this.handleLookPointerEnd);
      this.lookZoneEl.addEventListener('pointercancel', this.handleLookPointerEnd);
    }
    if (this.aimPadEl) {
      this.aimPadEl.addEventListener('pointerdown', this.handleAimPointerDown);
      this.aimPadEl.addEventListener('pointermove', this.handleAimPointerMove);
      this.aimPadEl.addEventListener('pointerup', this.handleAimPointerEnd);
      this.aimPadEl.addEventListener('pointercancel', this.handleAimPointerEnd);
    }
    if (this.fireBtnEl) {
      this.fireBtnEl.addEventListener('pointerdown', this.handleFireBtnPointerDown);
      this.fireBtnEl.addEventListener('pointermove', this.handleFireBtnPointerMove);
      this.fireBtnEl.addEventListener('pointerup', this.handleFireBtnPointerEnd);
      this.fireBtnEl.addEventListener('pointercancel', this.handleFireBtnPointerEnd);
    }

    const wireBtn = (id: string, action: () => void) => {
      const el = document.getElementById(id);
      if (!el) return;
      const handler = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        this.lastInputWasTouch = true;
        this.lastTouchTs = performance.now();
        this.callbacks.onPointerActivate?.();
        action();
      };
      el.addEventListener('pointerdown', handler);
      this.boundButtons.push({ el, handler });
    };

    wireBtn('btn-touch-jump', () => this.callbacks.onJump?.());
    wireBtn('btn-touch-crouch', () => this.callbacks.onToggleCrouch?.());
    wireBtn('btn-touch-interact', () => this.callbacks.onInteract?.());
    wireBtn('btn-touch-grenade', () => this.callbacks.onGrenade?.());
    wireBtn('btn-touch-reload', () => this.callbacks.onReload());
    wireBtn('btn-touch-weapon', () => this.callbacks.onWeaponCycle?.());
    wireBtn('btn-touch-perspective', () => this.callbacks.onTogglePerspective?.());
    wireBtn('btn-touch-scope', () => this.callbacks.onToggleScope?.());
    wireBtn('btn-touch-rot-left', () => this.callbacks.onRotateMap?.(-1));
    wireBtn('btn-touch-rot-right', () => this.callbacks.onRotateMap?.(1));
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);

    const moveTarget = this.moveAreaEl ?? this.moveZoneEl;
    if (moveTarget) {
      moveTarget.removeEventListener('pointerdown', this.handleMovePointerDown);
      moveTarget.removeEventListener('pointermove', this.handleMovePointerMove);
      moveTarget.removeEventListener('pointerup', this.handleMovePointerEnd);
      moveTarget.removeEventListener('pointercancel', this.handleMovePointerEnd);
    }
    if (this.lookZoneEl) {
      this.lookZoneEl.removeEventListener('pointerdown', this.handleLookPointerDown);
      this.lookZoneEl.removeEventListener('pointermove', this.handleLookPointerMove);
      this.lookZoneEl.removeEventListener('pointerup', this.handleLookPointerEnd);
      this.lookZoneEl.removeEventListener('pointercancel', this.handleLookPointerEnd);
    }
    if (this.aimPadEl) {
      this.aimPadEl.removeEventListener('pointerdown', this.handleAimPointerDown);
      this.aimPadEl.removeEventListener('pointermove', this.handleAimPointerMove);
      this.aimPadEl.removeEventListener('pointerup', this.handleAimPointerEnd);
      this.aimPadEl.removeEventListener('pointercancel', this.handleAimPointerEnd);
    }
    if (this.fireBtnEl) {
      this.fireBtnEl.removeEventListener('pointerdown', this.handleFireBtnPointerDown);
      this.fireBtnEl.removeEventListener('pointermove', this.handleFireBtnPointerMove);
      this.fireBtnEl.removeEventListener('pointerup', this.handleFireBtnPointerEnd);
      this.fireBtnEl.removeEventListener('pointercancel', this.handleFireBtnPointerEnd);
    }
    for (const { el, handler } of this.boundButtons) {
      el.removeEventListener('pointerdown', handler);
    }
    this.boundButtons = [];
  }

  private handleMovePointerDown = (e: PointerEvent): void => {
    const captureEl = this.moveAreaEl ?? this.moveZoneEl;
    if (this.movePointerId !== null || !this.moveZoneEl || !captureEl) return;
    e.preventDefault();
    this.lastInputWasTouch = true;
    this.lastTouchTs = performance.now();
    this.callbacks.onPointerActivate?.();
    this.movePointerId = e.pointerId;
    captureEl.setPointerCapture?.(e.pointerId);

    const half = (this.moveZoneEl.offsetWidth || 108) * 0.5;
    const minX = half + 8;
    const maxX = Math.max(minX, Math.min(window.innerWidth * 0.38, 175) - half);
    const minY = Math.min(window.innerHeight - half - 8, Math.max(150, window.innerHeight * 0.52) + half);
    const maxY = Math.max(minY, window.innerHeight - half - 8);
    const cx = Math.max(minX, Math.min(maxX, e.clientX));
    const cy = Math.max(minY, Math.min(maxY, e.clientY));

    this.moveOrigin = { x: cx, y: cy };
    this.moveZoneEl.style.left = `${(cx - half).toFixed(1)}px`;
    this.moveZoneEl.style.top = `${(cy - half).toFixed(1)}px`;
    this.moveZoneEl.style.bottom = 'auto';
    this.moveZoneEl.classList.add('is-floating', 'is-active');

    this.moveStick.active = true;
    this.updateMoveStick(e.clientX, e.clientY);
  };

  private handleMovePointerMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.movePointerId) return;
    e.preventDefault();
    this.updateMoveStick(e.clientX, e.clientY);
  };

  private handleMovePointerEnd = (e: PointerEvent): void => {
    if (e.pointerId !== this.movePointerId) return;
    e.preventDefault();
    this.resetMoveStick();
  };

  private updateMoveStick(clientX: number, clientY: number): void {
    const maxR = 46;
    const dx = clientX - this.moveOrigin.x;
    const dy = clientY - this.moveOrigin.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxR, dist);
    const nx = dist > 0.001 ? (dx / dist) * (clamped / maxR) : 0;
    const ny = dist > 0.001 ? (dy / dist) * (clamped / maxR) : 0;
    const mag = clamped / maxR;

    if (mag < 0.14) {
      this.moveStick.x = 0;
      this.moveStick.y = 0;
      this.moveStick.sprinting = false;
    } else {
      this.moveStick.x = nx;
      this.moveStick.y = ny;
      this.moveStick.sprinting = mag > 0.84;
    }

    if (this.moveKnobEl) {
      const kx = dist > 0.001 ? (dx / dist) * clamped : 0;
      const ky = dist > 0.001 ? (dy / dist) * clamped : 0;
      this.moveKnobEl.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
    }
  }

  private resetMoveStick(): void {
    this.movePointerId = null;
    this.moveStick = { x: 0, y: 0, active: false, sprinting: false };
    if (this.moveZoneEl) {
      this.moveZoneEl.classList.remove('is-active', 'is-floating');
      this.moveZoneEl.style.left = '';
      this.moveZoneEl.style.top = '';
      this.moveZoneEl.style.bottom = '';
    }
    if (this.moveKnobEl) {
      this.moveKnobEl.style.transform = 'translate(0px, 0px)';
    }
  }

  private handleAimPointerDown = (e: PointerEvent): void => {
    if (this.aimPointerId !== null || !this.aimPadEl) return;
    e.preventDefault();
    e.stopPropagation();
    this.lastInputWasTouch = true;
    this.lastTouchTs = performance.now();
    this.callbacks.onPointerActivate?.();
    this.aimPointerId = e.pointerId;
    this.aimPadEl.setPointerCapture?.(e.pointerId);
    const rect = this.aimPadEl.getBoundingClientRect();
    this.aimOrigin = {
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
    };
    this.aimStick.active = true;
    this.aimPadEl.classList.add('is-active');
    this.updateAimStick(e.clientX, e.clientY);
  };

  private handleAimPointerMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.aimPointerId) return;
    e.preventDefault();
    this.updateAimStick(e.clientX, e.clientY);
  };

  private handleAimPointerEnd = (e: PointerEvent): void => {
    if (e.pointerId !== this.aimPointerId) return;
    e.preventDefault();
    this.resetAimStick();
  };

  private updateAimStick(clientX: number, clientY: number): void {
    const maxR = 40;
    const dx = clientX - this.aimOrigin.x;
    const dy = clientY - this.aimOrigin.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxR, dist);
    this.aimStick.x = dist > 0.001 ? (dx / dist) * (clamped / maxR) : 0;
    this.aimStick.y = dist > 0.001 ? (dy / dist) * (clamped / maxR) : 0;

    if (this.aimKnobEl) {
      const kx = dist > 0.001 ? (dx / dist) * clamped : 0;
      const ky = dist > 0.001 ? (dy / dist) * clamped : 0;
      this.aimKnobEl.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
    }
  }

  private resetAimStick(): void {
    this.aimPointerId = null;
    this.aimStick = { x: 0, y: 0, active: false };
    this.aimPadEl?.classList.remove('is-active');
    if (this.aimKnobEl) {
      this.aimKnobEl.style.transform = 'translate(0px, 0px)';
    }
  }

  private handleLookPointerDown = (e: PointerEvent): void => {
    if (!this.firstPersonMode || this.lookPointerId !== null || !this.lookZoneEl) return;
    e.preventDefault();
    this.lastInputWasTouch = true;
    this.lastTouchTs = performance.now();
    this.callbacks.onPointerActivate?.();
    this.lookPointerId = e.pointerId;
    this.lookZoneEl.setPointerCapture?.(e.pointerId);
    this.lastLookPos = { x: e.clientX, y: e.clientY };
  };

  private handleLookPointerMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.lookPointerId) return;
    e.preventDefault();
    this.touchLookDeltaX += e.clientX - this.lastLookPos.x;
    this.touchLookDeltaY += e.clientY - this.lastLookPos.y;
    this.lastLookPos = { x: e.clientX, y: e.clientY };
  };

  private handleLookPointerEnd = (e: PointerEvent): void => {
    if (e.pointerId !== this.lookPointerId) return;
    e.preventDefault();
    this.lookPointerId = null;
  };

  private handleFireBtnPointerDown = (e: PointerEvent): void => {
    if (this.fireBtnPointerId !== null || !this.fireBtnEl) return;
    e.preventDefault();
    e.stopPropagation();
    this.lastInputWasTouch = true;
    this.lastTouchTs = performance.now();
    this.callbacks.onPointerActivate?.();
    this.fireBtnPointerId = e.pointerId;
    this.fireBtnEl.setPointerCapture?.(e.pointerId);
    this.fireBtnOrigin = { x: e.clientX, y: e.clientY };
    this.fireLastPos = { x: e.clientX, y: e.clientY };
    this.fireDrag = { x: 0, y: 0, down: true };
    this.fireBtnEl.classList.add('is-firing');
  };

  private handleFireBtnPointerMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.fireBtnPointerId) return;
    e.preventDefault();
    if (this.firstPersonMode) {
      this.touchLookDeltaX += e.clientX - this.fireLastPos.x;
      this.touchLookDeltaY += e.clientY - this.fireLastPos.y;
      this.fireLastPos = { x: e.clientX, y: e.clientY };
      return;
    }
    const maxR = 44;
    const dx = e.clientX - this.fireBtnOrigin.x;
    const dy = e.clientY - this.fireBtnOrigin.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxR, dist);
    this.fireDrag.x = dist > 0.001 ? (dx / dist) * (clamped / maxR) : 0;
    this.fireDrag.y = dist > 0.001 ? (dy / dist) * (clamped / maxR) : 0;
  };

  private handleFireBtnPointerEnd = (e: PointerEvent): void => {
    if (e.pointerId !== this.fireBtnPointerId) return;
    e.preventDefault();
    this.resetFireBtn();
  };

  private resetFireBtn(): void {
    this.fireBtnPointerId = null;
    this.fireDrag = { x: 0, y: 0, down: false };
    this.fireBtnEl?.classList.remove('is-firing');
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.callbacks.onPointerActivate?.();
    const k = e.key.toLowerCase();

    if (k === 'tab' || e.code === 'Tab') {
      e.preventDefault();
      this.callbacks.onToggleBackpack?.();
      return;
    }

    if (k === 'escape') {
      e.preventDefault();
      this.callbacks.onEscape();
      return;
    }

    if (k === 'm') {
      this.callbacks.onToggleMute();
      return;
    }

    if (this.backpackOpen) {
      return;
    }

    this.keys[k] = true;

    if (k === ' ') {
      e.preventDefault();
      this.callbacks.onJump?.();
    } else if (k === 'c') {
      this.callbacks.onToggleCrouch?.();
    } else if (k === 'f') {
      this.callbacks.onInteract?.();
    } else if (k === 'g') {
      this.callbacks.onGrenade?.();
    } else if (k === 'q') {
      this.callbacks.onRotateMap?.(-1);
    } else if (k === 'e') {
      this.callbacks.onRotateMap?.(1);
    } else if (k === 'r') {
      this.callbacks.onReload();
    } else if (k === 'l') {
      this.callbacks.onToggleFlashlight?.();
    } else if (k === 'enter') {
      this.callbacks.onConfirm();
    } else if (k === '1' || k === '2' || k === '3' || k === '4') {
      this.callbacks.onWeaponSlot?.(Number(k) - 1);
    } else if (k === '0' || e.code === 'Digit0' || e.code === 'Numpad0') {
      e.preventDefault();
      this.callbacks.onTogglePerspective?.();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.key.toLowerCase()] = false;
  };

  private handleBlur = (): void => {
    this.clearInputs();
    this.hasLastClientPos = false;
  };

  private handlePointerLockChange = (): void => {
    const isLocked = document.pointerLockElement === this.canvas;
    if (isLocked) {
      document.body.classList.add('has-pointer-lock');
    } else {
      document.body.classList.remove('has-pointer-lock');
      this.hasLastClientPos = false;
    }
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (performance.now() - this.lastTouchTs < 700) return;
    this.lastInputWasTouch = false;
    this.mouse.x = e.clientX;
    this.mouse.y = e.clientY;

    if (document.pointerLockElement === this.canvas) {
      this.mouseDeltaX += e.movementX || 0;
      this.mouseDeltaY += e.movementY || 0;
    } else {
      if (e.movementX !== undefined && (e.movementX !== 0 || e.movementY !== 0)) {
        this.mouseDeltaX += e.movementX;
        this.mouseDeltaY += e.movementY;
      } else if (this.hasLastClientPos) {
        this.mouseDeltaX += e.clientX - this.lastClientX;
        this.mouseDeltaY += e.clientY - this.lastClientY;
      }
      this.lastClientX = e.clientX;
      this.lastClientY = e.clientY;
      this.hasLastClientPos = true;
    }
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.backpackOpen) return;
    if (performance.now() - this.lastTouchTs < 700) return;
    if (e.button === 2) {
      e.preventDefault();
      this.lastInputWasTouch = false;
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.callbacks.onPointerActivate?.();
      this.callbacks.onToggleScope?.();
      return;
    }
    if (e.button !== 0) return;
    this.lastInputWasTouch = false;
    this.mouse.x = e.clientX;
    this.mouse.y = e.clientY;
    this.mouse.down = true;
    this.callbacks.onPointerActivate?.();
    if (this.firstPersonMode && document.pointerLockElement !== this.canvas) {
      this.requestPointerLock();
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouse.down = false;
    }
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleWheel = (e: WheelEvent): void => {
    if (!this.callbacks.onZoom) return;
    e.preventDefault();
    this.callbacks.onZoom(e.deltaY);
  };
}
