/**
 * Cross-browser Fullscreen API controller for Kazzar Idle / Hero Station.
 * Supports standard Fullscreen API, webkit, moz, and ms prefixes,
 * handles promise rejections gracefully, and binds F11 shortcut.
 */

export function isAppFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as unknown as {
    fullscreenElement?: Element | null;
    webkitFullscreenElement?: Element | null;
    mozFullScreenElement?: Element | null;
    msFullscreenElement?: Element | null;
  };
  return !!(
    doc.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.mozFullScreenElement ||
    doc.msFullscreenElement
  );
}

export function requestAppFullscreen(): Promise<void> | void {
  if (typeof document === 'undefined' || isAppFullscreen()) return;
  const el = document.documentElement as unknown as {
    requestFullscreen?: () => Promise<void>;
    webkitRequestFullscreen?: () => void;
    mozRequestFullScreen?: () => void;
    msRequestFullscreen?: () => void;
  };

  try {
    if (el.requestFullscreen) {
      return el.requestFullscreen().catch(() => {
        // Silently catch browsers that deny fullscreen in restricted iframes or without user gesture
      });
    } else if (el.webkitRequestFullscreen) {
      el.webkitRequestFullscreen();
    } else if (el.mozRequestFullScreen) {
      el.mozRequestFullScreen();
    } else if (el.msRequestFullscreen) {
      el.msRequestFullscreen();
    }
  } catch {
    // Graceful fallback
  }
}

export function exitAppFullscreen(): Promise<void> | void {
  if (typeof document === 'undefined' || !isAppFullscreen()) return;
  const doc = document as unknown as {
    exitFullscreen?: () => Promise<void>;
    webkitExitFullscreen?: () => void;
    mozCancelFullScreen?: () => void;
    msExitFullscreen?: () => void;
  };

  try {
    if (doc.exitFullscreen) {
      return doc.exitFullscreen().catch(() => {});
    } else if (doc.webkitExitFullscreen) {
      doc.webkitExitFullscreen();
    } else if (doc.mozCancelFullScreen) {
      doc.mozCancelFullScreen();
    } else if (doc.msExitFullscreen) {
      doc.msExitFullscreen();
    }
  } catch {
    // Graceful fallback
  }
}

export function toggleAppFullscreen(): void {
  if (isAppFullscreen()) {
    exitAppFullscreen();
  } else {
    requestAppFullscreen();
  }
}

export function setupFullscreenShortcuts(onStateChange?: (isFullscreen: boolean) => void): () => void {
  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'F11' || e.code === 'F11') {
      e.preventDefault();
      toggleAppFullscreen();
    }
  };

  const handleFsChange = () => {
    onStateChange?.(isAppFullscreen());
  };

  window.addEventListener('keydown', handleKeyDown);
  document.addEventListener('fullscreenchange', handleFsChange);
  document.addEventListener('webkitfullscreenchange', handleFsChange);
  document.addEventListener('mozfullscreenchange', handleFsChange);
  document.addEventListener('MSFullscreenChange', handleFsChange);

  // Initial call so UI syncs to initial state
  onStateChange?.(isAppFullscreen());

  return () => {
    window.removeEventListener('keydown', handleKeyDown);
    document.removeEventListener('fullscreenchange', handleFsChange);
    document.removeEventListener('webkitfullscreenchange', handleFsChange);
    document.removeEventListener('mozfullscreenchange', handleFsChange);
    document.removeEventListener('MSFullscreenChange', handleFsChange);
  };
}
