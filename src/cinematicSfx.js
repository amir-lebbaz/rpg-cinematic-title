/**
 * Loads and plays real spatialized Mixkit SFX (no AI/synthetic audio)
 * using Web Audio API StereoPannerNode positioned to match scene elements.
 */
export function createSfxController(baseUrl) {
  const sfxBase = `${(baseUrl || './assets').replace(/\/+$/, '')}/audio/sfx`;
  const buffers = new Map();
  let ctx = null, masterGain = null, windSrc = null, fireSrc = null;
  let ringSrc = null, ringGain = null;
  let chainTimer = 0, ravenTimer = 0, worldTimer = 0;
  let isMuted = false, targetVol = 0.72, started = false, disposed = false;

  const FILES = [
    'hall_wind', 'candle_fire', 'metal_chain', 'arcane_map',
    'ui_hover', 'ui_click', 'start_cinematic',
    'raven_distant', 'ring_mechanism', 'distant_world',
  ];

  async function preloadAll() {
    if (!ctx || disposed) return;
    await Promise.all(FILES.map(async (name) => {
      try {
        const res = await fetch(`${sfxBase}/${name}.mp3`);
        if (!res.ok) return;
        const arr = await res.arrayBuffer();
        if (!disposed) buffers.set(name, await ctx.decodeAudioData(arr));
      } catch {}
    }));
  }

  function playBuffer(name, { loop = false, gain = 0.2, pan = 0, rate = 1 } = {}) {
    const buf = buffers.get(name);
    if (!ctx || !masterGain || !buf || disposed) return null;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = loop;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;

    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      src.connect(g);
      g.connect(p);
      p.connect(masterGain);
    } else {
      src.connect(g);
      g.connect(masterGain);
    }
    src.start(0);
    return { src, gainNode: g };
  }

  function scheduleRandom(fn, minMs, maxMs, setTimer) {
    if (disposed) return;
    const delay = minMs + Math.random() * (maxMs - minMs);
    setTimer(setTimeout(() => {
      if (!disposed && started && !document.hidden) fn();
      scheduleRandom(fn, minMs, maxMs, setTimer);
    }, delay));
  }

  async function start() {
    if (disposed || started) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    started = true;
    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = isMuted ? 0 : targetVol;
    masterGain.connect(ctx.destination);

    await preloadAll();
    if (disposed) return;
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {});

    windSrc = playBuffer('hall_wind', { loop: true, gain: 0.14, pan: 0 })?.src;
    fireSrc = playBuffer('candle_fire', { loop: true, gain: 0.10, pan: -0.55 })?.src;
    const ring = playBuffer('ring_mechanism', { loop: true, gain: 0.018, pan: -0.18, rate: 0.72 });
    if (ring) { ringSrc = ring.src; ringGain = ring.gainNode; }

    scheduleRandom(() => playBuffer('metal_chain', { gain: 0.07, pan: -0.35 }), 18000, 32000, (t) => { chainTimer = t; });
    scheduleRandom(() => playBuffer('raven_distant', { gain: 0.055, pan: 0.14, rate: 0.92 + Math.random() * 0.12 }), 20000, 36000, (t) => { ravenTimer = t; });
    scheduleRandom(() => playBuffer('distant_world', { gain: 0.045, pan: -0.18 }), 25000, 42000, (t) => { worldTimer = t; });
  }

  function updateRingMotion(motionSpeed) {
    if (!ctx || !ringGain || !ringSrc || disposed || !started) return;
    const norm = Math.min(1, Math.max(0, motionSpeed));
    ringGain.gain.setTargetAtTime(0.016 + norm * 0.036, ctx.currentTime, 0.12);
    ringSrc.playbackRate.setTargetAtTime(0.72 + norm * 0.28, ctx.currentTime, 0.12);
  }

  function setVolume(v) {
    targetVol = Math.max(0, Math.min(1, Number(v) || 0));
    if (masterGain && ctx) masterGain.gain.setTargetAtTime(isMuted ? 0 : targetVol, ctx.currentTime, 0.08);
  }

  function setMuted(m) {
    isMuted = Boolean(m);
    if (masterGain && ctx) masterGain.gain.setTargetAtTime(isMuted ? 0 : targetVol, ctx.currentTime, 0.06);
  }

  function setSuspended(hidden) {
    if (!ctx || disposed) return;
    if (hidden && ctx.state === 'running') ctx.suspend().catch(() => {});
    else if (!hidden && started && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function fadeOut(ms = 2000) {
    if (masterGain && ctx) masterGain.gain.setTargetAtTime(0, ctx.currentTime, ms / 3000);
  }

  function dispose() {
    disposed = true;
    [chainTimer, ravenTimer, worldTimer].forEach((t) => { if (t) clearTimeout(t); });
    [windSrc, fireSrc, ringSrc].forEach((s) => { if (s) try { s.stop(); } catch {} });
    if (ctx) ctx.close().catch(() => {});
  }

  return {
    start,
    updateRingMotion,
    playMapPulse: () => playBuffer('arcane_map', { gain: 0.12, pan: -0.18 }),
    playUiHover: () => playBuffer('ui_hover', { gain: 0.18, pan: 0.25 }),
    playUiSelect: () => playBuffer('ui_click', { gain: 0.24, pan: 0.25 }),
    playStartSwell: () => playBuffer('start_cinematic', { gain: 0.42, pan: 0 }),
    setVolume,
    setMuted,
    setSuspended,
    fadeOut,
    dispose,
  };
}
