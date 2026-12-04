export interface InputCallbacks {
  onEscape: () => void;
  onReload: () => void;
  onToggleMute: () => void;
  onConfirm: () => void;
  onWeaponSlot?: (index: number) => void;
  onPointerActivate?: () => void;
  onZoom?: (deltaY: number) => void;
  onJump?: () => void;
  onToggleCrouch?: () => void;
  onInteract?: () => void;
  onGrenade?: () => void;
  onRotateMap?: (dir: -1 | 1) => void;
}

export class InputManager {
  public readonly keys: Record<string, boolean> = {};
  public readonly mouse = { x: 0, y: 0, down: false };

  private canvas: HTMLCanvasElement;
  private callbacks: InputCallbacks;

  constructor(canvas: HTMLCanvasElement, callbacks: InputCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.bind();
  }

  public clearInputs(): void {
    for (const k of Object.keys(this.keys)) {
      this.keys[k] = false;
    }
    this.mouse.down = false;
  }

  public getMoveVector(): { x: number; y: number; sprinting: boolean } {
    const mx =
      (this.keys['d'] || this.keys['arrowright'] ? 1 : 0) -
      (this.keys['a'] || this.keys['arrowleft'] ? 1 : 0);
    const my =
      (this.keys['s'] || this.keys['arrowdown'] ? 1 : 0) -
      (this.keys['w'] || this.keys['arrowup'] ? 1 : 0);
    return {
      x: mx,
      y: my,
      sprinting: Boolean(this.keys['shift']),
    };
  }

  private bind(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.canvas.addEventListener('mousemove', this.handleMouseMove);
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.canvas.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    this.canvas.removeEventListener('wheel', this.handleWheel);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase();
    this.keys[k] = true;

    if (k === 'escape') {
      e.preventDefault();
      this.callbacks.onEscape();
      return;
    }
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
    } else if (k === 'm') {
      this.callbacks.onToggleMute();
    } else if (k === 'enter') {
      this.callbacks.onConfirm();
    } else if (k === '1' || k === '2' || k === '3') {
      this.callbacks.onWeaponSlot?.(Number(k) - 1);
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.key.toLowerCase()] = false;
  };

  private handleBlur = (): void => {
    this.clearInputs();
  };

  private handleMouseMove = (e: MouseEvent): void => {
    this.mouse.x = e.clientX;
    this.mouse.y = e.clientY;
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (e.button !== 0) return;
    this.mouse.x = e.clientX;
    this.mouse.y = e.clientY;
    this.mouse.down = true;
    this.callbacks.onPointerActivate?.();
  };

  private handleMouseUp = (): void => {
    this.mouse.down = false;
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
