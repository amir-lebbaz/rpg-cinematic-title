/**
 * Handles desktop pointer, mobile touch-drag, auto-calibrated gyroscope (±22°),
 * iOS 13+ silent permission request, and figure-8 autonomous camera drift fallback.
 */
export function createInputController(root, onFirstGesture, onMapPointer, onTouchTap) {
  const target = { x: 0, y: 0 };
  const current = { x: 0, y: 0 };

  let hasGyro = false;
  let gyroEnabled = false;
  let gyroAllowed = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let gyroPermissionAsked = false;
  let calibBeta = null;
  let calibGamma = null;
  let touchDragging = false;
  let dragStart = { x: 0, y: 0 };

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function updateMapCoords(clientX, clientY, active) {
    const rect = root.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    const overMap = active && nx >= 0.28 && nx <= 0.76 && ny >= 0.48 && ny <= 0.88;

    root.style.setProperty('--ct-aura-x', `${(nx * 100).toFixed(2)}%`);
    root.style.setProperty('--ct-aura-y', `${(ny * 100).toFixed(2)}%`);
    root.style.setProperty('--ct-aura-alpha', overMap ? '0.95' : '0');
    onMapPointer(nx, ny, active);
  }

  function onDeviceOrientation(e) {
    if (!gyroAllowed || e.gamma == null || e.beta == null) return;
    hasGyro = true;
    if (calibBeta === null || calibGamma === null) {
      calibBeta = e.beta;
      calibGamma = e.gamma;
    }
    const dGamma = clamp(e.gamma - calibGamma, -18, 18);
    const dBeta = clamp(e.beta - calibBeta, -18, 18);
    target.x = (dGamma / 18) * 0.55;
    target.y = (dBeta / 18) * 0.55;
  }

  function bindGyro() {
    if (gyroEnabled) return;
    gyroEnabled = true;
    window.addEventListener('deviceorientation', onDeviceOrientation, { passive: true });
  }

  function requestGyroPermissionSilently() {
    if (gyroPermissionAsked) return;
    gyroPermissionAsked = true;
    const DOE = window.DeviceOrientationEvent;
    if (DOE && typeof DOE.requestPermission === 'function') {
      DOE.requestPermission()
        .then((res) => {
          if (res === 'granted') bindGyro();
        })
        .catch(() => {});
    } else if (DOE) {
      bindGyro();
    }
  }

  function onPointerMove(e) {
    const rect = root.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    if (e.pointerType === 'touch') {
      if (touchDragging && !hasGyro) {
        const dx = clamp((e.clientX - dragStart.x) / (rect.width * 0.45), -0.65, 0.65);
        const dy = clamp((e.clientY - dragStart.y) / (rect.height * 0.45), -0.65, 0.65);
        target.x = dx;
        target.y = dy;
      }
      return;
    }

    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    target.x = clamp(nx, -1, 1);
    target.y = clamp(ny, -1, 1);
    updateMapCoords(e.clientX, e.clientY, true);
  }

  function onPointerDown(e) {
    onFirstGesture();
    requestGyroPermissionSilently();
    if (e.pointerType === 'touch') {
      touchDragging = true;
      dragStart = { x: e.clientX, y: e.clientY };
      const rect = root.getBoundingClientRect();
      if (rect.width && rect.height && onTouchTap) {
        onTouchTap((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height);
      }
      return;
    }
    updateMapCoords(e.clientX, e.clientY, true);
  }

  function onPointerUp(e) {
    if (e.pointerType === 'touch') {
      touchDragging = false;
      if (!hasGyro) {
        target.x = 0;
        target.y = 0;
      }
    }
  }

  function onPointerLeave() {
    touchDragging = false;
    if (!hasGyro) {
      target.x = 0;
      target.y = 0;
    }
    onMapPointer(0.35, 0.5, false);
    root.style.setProperty('--ct-aura-alpha', '0');
  }

  function step(dt, sec) {
    const driftX = hasGyro ? 0 : Math.sin(sec * 0.42) * 0.16;
    const driftY = hasGyro ? 0 : Math.sin(sec * 0.84) * 0.09;
    const tx = clamp(target.x + driftX, -1, 1);
    const ty = clamp(target.y + driftY, -1, 1);

    const lerp = 1 - Math.pow(1 - 0.05, dt * 60);
    current.x += (tx - current.x) * lerp;
    current.y += (ty - current.y) * lerp;
    return current;
  }

  root.addEventListener('pointermove', onPointerMove, { passive: true });
  root.addEventListener('pointerdown', onPointerDown, { passive: true });
  root.addEventListener('pointerup', onPointerUp, { passive: true });
  root.addEventListener('pointercancel', onPointerUp, { passive: true });
  root.addEventListener('pointerleave', onPointerLeave, { passive: true });

  if (window.DeviceOrientationEvent && typeof window.DeviceOrientationEvent.requestPermission !== 'function') {
    bindGyro();
  }

  function dispose() {
    root.removeEventListener('pointermove', onPointerMove);
    root.removeEventListener('pointerdown', onPointerDown);
    root.removeEventListener('pointerup', onPointerUp);
    root.removeEventListener('pointercancel', onPointerUp);
    root.removeEventListener('pointerleave', onPointerLeave);
    if (gyroEnabled) {
      window.removeEventListener('deviceorientation', onDeviceOrientation);
    }
  }

  function setGyroEnabled(enabled) {
    gyroAllowed = Boolean(enabled);
    if (!gyroAllowed) {
      target.x = 0;
      target.y = 0;
    }
  }

  return { step, setGyroEnabled, dispose };
}
