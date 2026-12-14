/**
 * Renders dual-depth cold moonlight dust motes, rising candle embers,
 * and subtle dark shadow wisps using pre-baked soft radial bokeh sprites.
 */
function createSprite(r, g, b) {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const sctx = c.getContext('2d');
  const grad = sctx.createRadialGradient(8, 8, 0, 8, 8, 8);
  grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 1)`);
  grad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, 0.42)`);
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 16, 16);
  return c;
}

export function createParticleSystem(canvas) {
  const ctx = canvas.getContext('2d', { alpha: true });
  let width = 0;
  let height = 0;
  let speedScale = 1;
  let reducedQuality = false;
  const pointer = { x: 0.5, y: 0.5, active: false };
  const particles = [];
  const bursts = [];

  const sprites = {
    dust: createSprite(196, 214, 236),
    ember: createSprite(242, 178, 92),
    wisp: createSprite(156, 112, 210),
  };

  function spawnParticle(kind) {
    if (kind === 'ember') {
      return {
        kind,
        x: 0.61 + Math.random() * 0.07,
        y: 0.36 + Math.random() * 0.14,
        vx: (Math.random() - 0.5) * 0.014,
        vy: -(0.016 + Math.random() * 0.022),
        size: 5 + Math.random() * 6,
        alpha: 0.32 + Math.random() * 0.44,
        phase: Math.random() * Math.PI * 2,
      };
    }
    if (kind === 'wisp') {
      return {
        kind,
        x: 0.22 + Math.random() * 0.16,
        y: 0.56 + Math.random() * 0.2,
        vx: 0.008 + Math.random() * 0.012,
        vy: -(0.006 + Math.random() * 0.01),
        size: 7 + Math.random() * 8,
        alpha: 0.22 + Math.random() * 0.26,
        phase: Math.random() * Math.PI * 2,
      };
    }
    return {
      kind: 'dust',
      x: Math.random() * 0.85,
      y: Math.random(),
      vx: 0.006 + Math.random() * 0.01,
      vy: 0.004 + Math.random() * 0.009,
      size: 4 + Math.random() * 6,
      alpha: 0.14 + Math.random() * 0.24,
      phase: Math.random() * Math.PI * 2,
    };
  }

  function populate() {
    const mobile = width < 768;
    const dustCount = reducedQuality ? 6 : (mobile ? 8 : 12);
    const emberCount = reducedQuality ? 3 : (mobile ? 4 : 6);
    const wispCount = reducedQuality ? 2 : (mobile ? 3 : 4);
    const total = dustCount + emberCount + wispCount;

    if (particles.length !== total) {
      particles.length = 0;
      for (let i = 0; i < dustCount; i += 1) particles.push(spawnParticle('dust'));
      for (let i = 0; i < emberCount; i += 1) particles.push(spawnParticle('ember'));
      for (let i = 0; i < wispCount; i += 1) particles.push(spawnParticle('wisp'));
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, Math.floor(rect.width));
    height = Math.max(1, Math.floor(rect.height));
    canvas.width = width;
    canvas.height = height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    populate();
  }

  function setPointer(nx, ny, active) {
    pointer.x = nx;
    pointer.y = ny;
    pointer.active = active;
  }

  function setCalm(factor) {
    speedScale = Math.max(0.2, Math.min(1, factor));
  }

  function setReducedQuality(enabled) {
    if (reducedQuality === Boolean(enabled)) return;
    reducedQuality = Boolean(enabled);
    resize();
  }

  function burst(nx, ny, count = 6) {
    if (reducedQuality) return;
    for (let i = 0; i < count; i += 1) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const spd = 0.04 + Math.random() * 0.04;
      bursts.push({
        x: nx, y: ny,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 5 + Math.random() * 4,
        life: 0.65, maxLife: 0.65,
      });
    }
  }

  function updateAndDraw(dt, elapsedSec) {
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);
    const stepDt = dt * speedScale;

    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      p.x += p.vx * stepDt;
      p.y += p.vy * stepDt + Math.sin(elapsedSec * 1.1 + p.phase) * 0.0025 * stepDt;

      if (pointer.active) {
        const dx = p.x - pointer.x;
        const dy = p.y - pointer.y;
        const distSq = dx * dx + dy * dy;
        if (distSq > 0.0001 && distSq < 0.03) {
          const push = (0.03 - distSq) * 0.25 * stepDt;
          p.x += dx * push;
          p.y += dy * push;
        }
      }

      if (p.kind === 'ember' && (p.y < 0.06 || p.x < 0.56 || p.x > 0.86)) {
        Object.assign(p, spawnParticle('ember'));
      } else if (p.kind === 'wisp' && (p.y < 0.36 || p.x > 0.52)) {
        Object.assign(p, spawnParticle('wisp'));
      } else if (p.kind === 'dust' && (p.x > 0.92 || p.y > 1.04)) {
        Object.assign(p, spawnParticle('dust'), { x: Math.random() * 0.5, y: -0.02 });
      }

      const twinkle = 0.65 + 0.35 * Math.sin(elapsedSec * 2.2 + p.phase);
      ctx.globalAlpha = p.alpha * twinkle;
      const half = p.size * 0.5;
      ctx.drawImage(sprites[p.kind], p.x * width - half, p.y * height - half, p.size, p.size);
    }

    for (let i = bursts.length - 1; i >= 0; i -= 1) {
      const b = bursts[i];
      b.life -= dt;
      if (b.life <= 0) { bursts.splice(i, 1); continue; }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      ctx.globalAlpha = (b.life / b.maxLife) * 0.72;
      const half = b.size * 0.5;
      ctx.drawImage(sprites.ember, b.x * width - half, b.y * height - half, b.size, b.size);
    }
    ctx.globalAlpha = 1;
  }

  resize();

  return { resize, setPointer, setCalm, setReducedQuality, burst, updateAndDraw };
}
