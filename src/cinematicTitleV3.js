import { createAudioController } from './cinematicAudio.js';
import { createInputController } from './cinematicInput.js';
import { createParticleSystem } from './cinematicParticles.js';
import { createSfxController } from './cinematicSfx.js';

function joinUrl(base, rel) {
  const cleanBase = (base || '.').replace(/\/+$/, '');
  return `${cleanBase}/${rel.replace(/^\/+/, '')}`;
}

function makeImg(src, className, decodePromises) {
  const img = document.createElement('img');
  img.className = className;
  img.src = src;
  img.alt = '';
  img.decoding = 'async';
  img.draggable = false;
  const decoded = typeof img.decode === 'function'
    ? img.decode().catch(() => {})
    : new Promise((res) => { img.onload = res; img.onerror = res; });
  decodePromises.push(decoded);
  return img;
}

function makeEl(cls) {
  const d = document.createElement('div');
  d.className = cls;
  return d;
}

export function mountCinematicTitle(container, options = {}) {
  if (!container) throw new Error('mountCinematicTitle requires a valid DOM container');

  const assetsBaseUrl = options.assetsBaseUrl ?? './assets';
  const bgmUrl = options.bgmUrl ?? joinUrl(assetsBaseUrl, 'audio/bgm.mp3');
  const autoplayOnFirstGesture = options.autoplayOnFirstGesture ?? true;

  const root = makeEl('ct3-root'), camera = makeEl('ct3-camera'), stage = makeEl('ct3-stage'), dolly = makeEl('ct3-dolly');
  stage.appendChild(dolly);
  camera.appendChild(stage);

  const decodePromises = [];
  const mainPlane = makeEl('ct3-layer');
  const bgImg = makeImg(joinUrl(assetsBaseUrl, 'layers_v3/v3_bg.webp'), 'ct3-bg-img', decodePromises);
  const watcherImg = makeImg(joinUrl(assetsBaseUrl, 'layers_v3/v3_watcher.webp'), 'ct3-watcher', decodePromises);

  const basin = makeEl('ct3-basin');
  const mapImg = makeImg(joinUrl(assetsBaseUrl, 'layers_v3/v3_map.webp'), 'ct3-map-img', decodePromises);
  const ringsImg = makeImg(joinUrl(assetsBaseUrl, 'layers_v3/v3_rings.webp'), 'ct3-rings-img', decodePromises);
  const shockwave = makeEl('ct3-shockwave');
  basin.append(
    mapImg, makeEl('ct3-map-mist'), makeEl('ct3-map-light'), makeEl('ct3-basin-shadow'),
    makeEl('ct3-rim-reflect'), makeEl('ct3-army-pulse'), makeEl('ct3-rift'), makeEl('ct3-volcano'),
    ringsImg, shockwave,
  );

  const frags = [1, 2, 3, 4, 5].map((n) => {
    const wrap = makeEl(`ct3-frag-wrap ct3-frag-${n}`);
    wrap.append(makeEl('ct3-frag-shadow'), makeImg(joinUrl(assetsBaseUrl, `layers_v3/v3_frag${n}.webp`), 'ct3-frag-body', decodePromises));
    return wrap;
  });

  const ravenWrap = makeEl('ct3-raven-wrap');
  ravenWrap.append(
    makeEl('ct3-raven-shadow'),
    makeImg(joinUrl(assetsBaseUrl, 'layers_v3/v3_raven_idle.webp'), 'ct3-raven-img ct3-raven-idle', decodePromises),
    makeImg(joinUrl(assetsBaseUrl, 'layers_v3/v3_raven_flap.webp'), 'ct3-raven-img ct3-raven-flap', decodePromises),
  );

  const beams = makeEl('ct3-beams');
  beams.appendChild(makeImg(joinUrl(assetsBaseUrl, 'layers_v3/v3_beams.webp'), 'ct3-beams-img', decodePromises));

  mainPlane.append(
    bgImg, makeEl('ct3-floor-reflect'), makeEl('ct3-floor-mist'), watcherImg, basin,
    ...frags, ravenWrap, beams, makeEl('ct3-flare'), makeEl('ct3-candles-glow'), makeEl('ct3-map-aura'),
  );

  const lightPlane = makeEl('ct3-layer ct3-moonlight');
  const fgPlane = makeEl('ct3-layer ct3-fg-plane');
  fgPlane.appendChild(makeImg(joinUrl(assetsBaseUrl, 'layers_v3/v3_fg_subtle.webp'), 'ct3-bg-img', decodePromises));
  dolly.append(mainPlane, lightPlane, fgPlane);

  const canvas = document.createElement('canvas');
  canvas.className = 'ct3-particles';
  camera.append(canvas, makeEl('ct3-darkness'), makeEl('ct3-storm-flash'));
  root.append(camera, makeEl('ct3-curtain'));
  container.appendChild(root);

  const audio = createAudioController(bgmUrl);
  const sfx = createSfxController(assetsBaseUrl);
  const particles = createParticleSystem(canvas);
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) particles.setReducedQuality(true);

  let rafId = 0, lastTime = performance.now(), mounted = true, audioUnlocked = false;
  let lowFpsFrames = 0, lowPowerLocked = Boolean(reducedMotion), lastDraw = 0, flapTimeout = 0;
  let hapticsEnabled = !reducedMotion;

  function triggerHaptic(ms = 12) {
    if (hapticsEnabled && navigator.vibrate) navigator.vibrate(ms);
  }

  function spawnTouchRipple(nx, ny) {
    if (reducedMotion) return;
    const r = makeEl('ct3-touch-ripple');
    r.style.left = `${(nx * 100).toFixed(2)}%`;
    r.style.top = `${(ny * 100).toFixed(2)}%`;
    root.appendChild(r);
    setTimeout(() => r.remove(), 620);
    particles.burst(nx, ny, 6);
  }

  const flapInterval = reducedMotion ? 0 : setInterval(() => {
    if (!mounted || document.hidden) return;
    ravenWrap.classList.add('ct3-flapping');
    flapTimeout = setTimeout(() => {
      if (mounted) ravenWrap.classList.remove('ct3-flapping');
    }, 420);
  }, 14000);

  function fireShockwave() {
    shockwave.classList.remove('ct3-rippling');
    beams.classList.remove('ct3-surging');
    void shockwave.offsetWidth;
    shockwave.classList.add('ct3-rippling');
    beams.classList.add('ct3-surging');
  }

  const input = createInputController(
    root,
    () => {
      fireShockwave();
      if (autoplayOnFirstGesture && !audioUnlocked && mounted) {
        audioUnlocked = true;
        audio.playAudio();
        sfx.start();
      } else if (audioUnlocked && mounted) {
        sfx.playMapPulse();
      }
    },
    (nx, ny, active) => particles.setPointer(nx, ny, active),
    (nx, ny) => spawnTouchRipple(nx, ny),
  );

  function onVisibilityChange() {
    const hidden = document.hidden;
    audio.setSuspended(hidden);
    sfx.setSuspended(hidden);
    if (hidden && rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    } else if (!hidden && !rafId && mounted) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  let prevPosX = 0, prevPosY = 0;

  function tick(now) {
    if (!mounted || document.hidden) {
      rafId = 0;
      return;
    }
    const rawDt = (now - lastTime) / 1000;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    lastTime = now;
    const sec = now * 0.001;

    if (!lowPowerLocked && rawDt > 0.025) {
      lowFpsFrames += 1;
      if (lowFpsFrames >= 45) {
        lowPowerLocked = true;
        particles.setReducedQuality(true);
      }
    } else if (lowFpsFrames > 0) {
      lowFpsFrames -= 1;
    }

    const pos = input.step(dt, sec);
    const motionSpeed = Math.hypot(pos.x - prevPosX, pos.y - prevPosY) / Math.max(0.008, dt);
    prevPosX = pos.x;
    prevPosY = pos.y;
    sfx.updateRingMotion(motionSpeed * 0.45);

    mainPlane.style.transform = `translate3d(${(-pos.x * 1.1).toFixed(2)}%, ${(-pos.y * 1.1).toFixed(2)}%, 0) scale(1.06)`;
    lightPlane.style.transform = `translate3d(${(-pos.x * 2.2).toFixed(2)}%, ${(-pos.y * 2.2).toFixed(2)}%, 0) scale(1.06)`;
    fgPlane.style.transform = `translate3d(${(-pos.x * 2.8).toFixed(2)}%, ${(-pos.y * 2.8).toFixed(2)}%, 0) scale(1.06)`;

    if (now - lastDraw >= 42) {
      particles.updateAndDraw(Math.max(dt, (now - lastDraw) / 1000), sec);
      lastDraw = now;
    }
    rafId = requestAnimationFrame(tick);
  }

  window.addEventListener('resize', particles.resize, { passive: true });
  document.addEventListener('visibilitychange', onVisibilityChange);

  const ready = Promise.all(decodePromises).then(() => {
    if (!mounted) return;
    requestAnimationFrame(() => { if (mounted) root.classList.add('ct3-ready'); });
  });
  rafId = requestAnimationFrame(tick);

  return {
    ready,
    playUiHover: () => sfx.playUiHover(),
    playUiSelect: () => { triggerHaptic(14); sfx.playUiSelect(); },
    setHapticsEnabled: (enabled) => { hapticsEnabled = Boolean(enabled) && !reducedMotion; },
    setGyroEnabled: (enabled) => input.setGyroEnabled(enabled),
    setShowcaseMode: (active) => root.classList.toggle('ct3-showcase', Boolean(active)),
    setFocusState(state) {
      if (!mounted) return;
      const scale = state === 'hover' ? '1.015' : (state === 'starting' ? '1.035' : '1');
      const calm = state === 'hover' ? 0.45 : (state === 'starting' ? 0.25 : 1);
      root.style.setProperty('--ct-focus-scale', scale);
      particles.setCalm(calm);
      if (state === 'hover') sfx.playUiHover();
      if (state === 'starting') { triggerHaptic(14); sfx.playUiSelect(); }
    },
    playAudio: () => { sfx.start(); return audio.playAudio(); },
    setMuted: (m) => { audio.setMuted(m); sfx.setMuted(m); },
    setVolume: (v) => { audio.setVolume(v); sfx.setVolume(v); },
    triggerExitTransition() {
      root.classList.add('ct3-exiting');
      triggerHaptic(18);
      fireShockwave();
      sfx.playStartSwell();
      sfx.fadeOut(2000);
      return Promise.all([audio.fadeOut(2000), new Promise((r) => setTimeout(r, 2000))]);
    },
    unmount() {
      if (!mounted) return;
      mounted = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (flapInterval) clearInterval(flapInterval);
      if (flapTimeout) clearTimeout(flapTimeout);
      rafId = 0;
      input.dispose();
      window.removeEventListener('resize', particles.resize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      audio.dispose();
      sfx.dispose();
      root.remove();
    },
  };
}
