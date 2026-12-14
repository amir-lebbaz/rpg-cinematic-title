/**
 * Manages BGM playback plus procedural Web Audio cold wind, dark cathedral sub-drone,
 * and subtle interactive resonance on tap/click.
 */
export function createAudioController(bgmUrl) {
  const audio = new Audio(bgmUrl);
  audio.loop = true;
  audio.preload = 'auto';
  audio.volume = 0;

  let ctx = null;
  let bedGain = null;
  let windSource = null;
  let windLfo = null;
  let droneOsc1 = null;
  let droneOsc2 = null;
  let targetVolume = 0.72;
  let isMuted = false;
  let isStarted = false;
  let isDisposed = false;
  let wasPlayingBeforeHide = false;
  let fadeRaf = 0;

  const BED_RATIO = 0.12;

  function startSoundscape() {
    if (ctx || isDisposed) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      ctx = new AudioCtx();
      bedGain = ctx.createGain();
      bedGain.gain.value = 0;
      bedGain.connect(ctx.destination);

      const len = ctx.sampleRate * 3;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < len; i += 1) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 2.2;
      }

      windSource = ctx.createBufferSource();
      windSource.buffer = buffer;
      windSource.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 310;
      filter.Q.value = 1.4;

      windLfo = ctx.createOscillator();
      windLfo.frequency.value = 0.11;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 130;
      windLfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      windSource.connect(filter);
      filter.connect(bedGain);

      const droneFilter = ctx.createBiquadFilter();
      droneFilter.type = 'lowpass';
      droneFilter.frequency.value = 180;
      const droneGain = ctx.createGain();
      droneGain.gain.value = 0.22;

      droneOsc1 = ctx.createOscillator();
      droneOsc1.type = 'sine';
      droneOsc1.frequency.value = 65.41;

      droneOsc2 = ctx.createOscillator();
      droneOsc2.type = 'triangle';
      droneOsc2.frequency.value = 98.0;

      droneOsc1.connect(droneFilter);
      droneOsc2.connect(droneFilter);
      droneFilter.connect(droneGain);
      droneGain.connect(bedGain);

      windSource.start();
      windLfo.start();
      droneOsc1.start();
      droneOsc2.start();
    } catch {
      ctx = null;
    }
  }

  function triggerPulseSound() {
    if (isDisposed || isMuted || !ctx || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(98, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.75);

      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.09 * targetVolume, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);

      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.9);
    } catch {}
  }

  function applyImmediateVolume(vol) {
    const effective = Math.max(0, Math.min(1, isMuted ? 0 : vol));
    audio.volume = effective;
    if (bedGain && ctx) {
      bedGain.gain.setTargetAtTime(effective * BED_RATIO, ctx.currentTime, 0.08);
    }
  }

  function cancelFade() {
    if (fadeRaf) {
      cancelAnimationFrame(fadeRaf);
      fadeRaf = 0;
    }
  }

  function fadeVolume(from, to, durationMs, onComplete) {
    cancelFade();
    const startTime = performance.now();
    const step = (now) => {
      if (isDisposed) return;
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      applyImmediateVolume(from + (to - from) * eased);
      if (t < 1) {
        fadeRaf = requestAnimationFrame(step);
      } else {
        fadeRaf = 0;
        if (onComplete) onComplete();
      }
    };
    fadeRaf = requestAnimationFrame(step);
  }

  async function playAudio() {
    if (isDisposed) return false;
    startSoundscape();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    try {
      if (!isStarted) {
        audio.volume = 0;
        await audio.play();
        isStarted = true;
        fadeVolume(0, targetVolume, 2800);
      } else if (audio.paused) {
        const current = audio.volume;
        await audio.play();
        fadeVolume(current, targetVolume, 1200);
      }
      return true;
    } catch {
      return false;
    }
  }

  function setMuted(muted) {
    isMuted = Boolean(muted);
    audio.muted = isMuted;
    if (!fadeRaf) applyImmediateVolume(targetVolume);
  }

  function setVolume(vol) {
    targetVolume = Math.max(0, Math.min(1, Number(vol) || 0));
    if (!fadeRaf && isStarted) applyImmediateVolume(targetVolume);
  }

  function setSuspended(hidden) {
    if (isDisposed) return;
    if (hidden) {
      wasPlayingBeforeHide = isStarted && !audio.paused;
      if (wasPlayingBeforeHide) {
        cancelFade();
        audio.pause();
      }
      if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
    } else {
      if (ctx && ctx.state === 'suspended' && wasPlayingBeforeHide) {
        ctx.resume().catch(() => {});
      }
      if (wasPlayingBeforeHide) {
        wasPlayingBeforeHide = false;
        audio.play().catch(() => {});
      }
    }
  }

  function fadeOut(durationMs = 2000) {
    return new Promise((resolve) => {
      if (isDisposed || !isStarted || audio.paused) {
        resolve();
        return;
      }
      fadeVolume(audio.volume, 0, durationMs, () => {
        audio.pause();
        if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
        resolve();
      });
    });
  }

  function dispose() {
    isDisposed = true;
    cancelFade();
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    [windSource, windLfo, droneOsc1, droneOsc2].forEach((node) => {
      if (node) {
        try { node.stop(); } catch {}
      }
    });
    if (ctx) {
      ctx.close().catch(() => {});
      ctx = null;
    }
  }

  return { playAudio, setMuted, setVolume, setSuspended, triggerPulseSound, fadeOut, dispose };
}
