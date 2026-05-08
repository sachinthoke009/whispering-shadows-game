/* ════════════════════════════════════════════════════════════
   WHISPERING SHADOWS — Interactive Background System
   Fully mouse-reactive, click-responsive, living canvas
   ════════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  // ═══════ CONFIG ═══════
  const CFG = {
    WISP_COUNT: 90,
    NEBULA_RADIUS: 280,
    NEBULA_STRENGTH: 0.04,
    CLICK_RIPPLE_MAX: 12,
    CONNECTION_DIST: 140,
    CONNECTION_OPACITY: 0.045,
    MOUSE_ATTRACT_RADIUS: 200,
    MOUSE_ATTRACT_FORCE: 0.012,
    MOUSE_REPEL_FORCE: 0.03,
    SPARKLE_BURST_COUNT: 18,
    AMBIENT_PULSE_SPEED: 0.0008,
    WISP_SPEED_RANGE: [0.15, 0.5],
    WISP_SIZE_RANGE: [1, 4],
  };

  // ═══════ STATE ═══════
  const mouse = { x: -9999, y: -9999, prevX: -9999, prevY: -9999, speed: 0, down: false, active: false };
  const ripples = [];
  const bursts = [];
  const wisps = [];
  let nebulaPulse = 0;
  let canvasW = 0, canvasH = 0;
  let interactionMode = 'attract'; // 'attract' or 'repel' (toggle on right-click)

  // ═══════ PALETTE ═══════
  const PALETTE = [
    { r: 138, g: 92, b: 245 },  // purple
    { r: 196, g: 54, b: 74 },   // crimson
    { r: 74, g: 196, b: 176 },  // teal
    { r: 212, g: 168, b: 67 },  // gold
    { r: 168, g: 130, b: 255 }, // lavender
    { r: 255, g: 255, b: 255 }, // white highlight
    { r: 100, g: 180, b: 255 }, // ice-blue
  ];

  function pickColor() {
    return PALETTE[~~(Math.random() * PALETTE.length)];
  }

  function lerp(a, b, t) { return a + (b - a) * t; }
  function dist(x1, y1, x2, y2) { return Math.hypot(x2 - x1, y2 - y1); }
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

  // ═══════ WISP CLASS ═══════
  class Wisp {
    constructor() {
      this.reset(true);
    }
    reset(initial = false) {
      this.x = initial ? Math.random() * canvasW : (Math.random() > 0.5 ? -20 : canvasW + 20);
      this.y = Math.random() * canvasH;
      if (initial) this.x = Math.random() * canvasW;
      const col = pickColor();
      this.r = col.r; this.g = col.g; this.b = col.b;
      this.baseSize = CFG.WISP_SIZE_RANGE[0] + Math.random() * (CFG.WISP_SIZE_RANGE[1] - CFG.WISP_SIZE_RANGE[0]);
      this.size = this.baseSize;
      this.speed = CFG.WISP_SPEED_RANGE[0] + Math.random() * (CFG.WISP_SPEED_RANGE[1] - CFG.WISP_SPEED_RANGE[0]);
      const angle = Math.random() * Math.PI * 2;
      this.vx = Math.cos(angle) * this.speed;
      this.vy = Math.sin(angle) * this.speed;
      this.baseOpacity = 0.05 + Math.random() * 0.2;
      this.opacity = this.baseOpacity;
      this.pulsePhase = Math.random() * Math.PI * 2;
      this.pulseSpeed = 0.008 + Math.random() * 0.015;
      this.trail = [];
      this.maxTrail = 4 + ~~(Math.random() * 6);
      this.magnetized = false;
      this.fleeing = false;
      this.life = 1;
    }
    update() {
      // Pulsing glow
      this.pulsePhase += this.pulseSpeed;
      const pulse = Math.sin(this.pulsePhase) * 0.5 + 0.5;
      this.size = this.baseSize * (0.8 + pulse * 0.5);
      this.opacity = this.baseOpacity * (0.6 + pulse * 0.5);

      // Mouse interaction
      const dx = mouse.x - this.x;
      const dy = mouse.y - this.y;
      const d = Math.hypot(dx, dy);
      this.magnetized = false;
      this.fleeing = false;

      if (mouse.active && d < CFG.MOUSE_ATTRACT_RADIUS && d > 1) {
        const nx = dx / d;
        const ny = dy / d;
        const falloff = 1 - (d / CFG.MOUSE_ATTRACT_RADIUS);
        const force = falloff * falloff;

        if (mouse.down || interactionMode === 'repel') {
          // Repel when holding mouse down
          this.vx -= nx * CFG.MOUSE_REPEL_FORCE * force * 2;
          this.vy -= ny * CFG.MOUSE_REPEL_FORCE * force * 2;
          this.fleeing = true;
          this.opacity = Math.min(0.6, this.opacity + force * 0.3);
          this.size = this.baseSize * (1.2 + force * 1.5);
        } else {
          // Attract gently
          this.vx += nx * CFG.MOUSE_ATTRACT_FORCE * force;
          this.vy += ny * CFG.MOUSE_ATTRACT_FORCE * force;
          this.magnetized = true;
          this.opacity = Math.min(0.5, this.opacity + force * 0.15);
          this.size = this.baseSize * (1 + force * 0.8);
        }
      }

      // Apply velocity with damping
      this.vx *= 0.992;
      this.vy *= 0.992;

      // Speed cap
      const v = Math.hypot(this.vx, this.vy);
      if (v > 3) {
        this.vx = (this.vx / v) * 3;
        this.vy = (this.vy / v) * 3;
      }

      // Slow drift restoration
      if (v < 0.08) {
        const angle = Math.random() * Math.PI * 2;
        this.vx += Math.cos(angle) * 0.02;
        this.vy += Math.sin(angle) * 0.02;
      }

      // Trail
      this.trail.push({ x: this.x, y: this.y });
      if (this.trail.length > this.maxTrail) this.trail.shift();

      this.x += this.vx;
      this.y += this.vy;

      // Wrap around edges
      const margin = 50;
      if (this.x < -margin) this.x = canvasW + margin * 0.5;
      if (this.x > canvasW + margin) this.x = -margin * 0.5;
      if (this.y < -margin) this.y = canvasH + margin * 0.5;
      if (this.y > canvasH + margin) this.y = -margin * 0.5;
    }
    draw(ctx) {
      // Trail
      if (this.trail.length > 1) {
        ctx.beginPath();
        ctx.moveTo(this.trail[0].x, this.trail[0].y);
        for (let i = 1; i < this.trail.length; i++) {
          ctx.lineTo(this.trail[i].x, this.trail[i].y);
        }
        ctx.strokeStyle = `rgba(${this.r},${this.g},${this.b},${this.opacity * 0.15})`;
        ctx.lineWidth = this.size * 0.4;
        ctx.stroke();
      }

      // Outer glow
      const glowSize = this.size * (this.magnetized ? 8 : this.fleeing ? 12 : 5);
      const glowGrad = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, glowSize);
      glowGrad.addColorStop(0, `rgba(${this.r},${this.g},${this.b},${this.opacity * 0.12})`);
      glowGrad.addColorStop(0.5, `rgba(${this.r},${this.g},${this.b},${this.opacity * 0.03})`);
      glowGrad.addColorStop(1, `rgba(${this.r},${this.g},${this.b},0)`);
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(this.x, this.y, glowSize, 0, Math.PI * 2);
      ctx.fill();

      // Core
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${this.r},${this.g},${this.b},${this.opacity})`;
      ctx.fill();

      // Hot center
      if (this.size > 1.5) {
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size * 0.4, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${this.opacity * 0.4})`;
        ctx.fill();
      }
    }
  }

  // ═══════ CLICK RIPPLE CLASS ═══════
  class Ripple {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.radius = 0;
      this.maxRadius = 120 + Math.random() * 100;
      this.life = 1;
      this.speed = 2.5 + Math.random() * 2;
      const col = pickColor();
      this.r = col.r; this.g = col.g; this.b = col.b;
    }
    update() {
      this.radius += this.speed;
      this.life = Math.max(0, 1 - this.radius / this.maxRadius);
    }
    draw(ctx) {
      if (this.life <= 0) return;
      const alpha = this.life * 0.2;
      // Outer ring
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${this.r},${this.g},${this.b},${alpha})`;
      ctx.lineWidth = 1.5 * this.life;
      ctx.stroke();
      // Inner softer ring
      if (this.radius > 20) {
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius * 0.6, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${this.r},${this.g},${this.b},${alpha * 0.4})`;
        ctx.lineWidth = 1 * this.life;
        ctx.stroke();
      }
    }
    isDead() { return this.life <= 0; }
  }

  // ═══════ BURST PARTICLE CLASS (click sparks) ═══════
  class BurstParticle {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.5 + Math.random() * 4;
      this.vx = Math.cos(angle) * speed;
      this.vy = Math.sin(angle) * speed;
      this.life = 1;
      this.decay = 0.015 + Math.random() * 0.02;
      this.size = 0.8 + Math.random() * 2.5;
      const col = pickColor();
      this.r = col.r; this.g = col.g; this.b = col.b;
      this.gravity = 0.008 + Math.random() * 0.01;
    }
    update() {
      this.x += this.vx;
      this.y += this.vy;
      this.vy += this.gravity;
      this.vx *= 0.98;
      this.vy *= 0.98;
      this.life -= this.decay;
    }
    draw(ctx) {
      if (this.life <= 0) return;
      const alpha = this.life * 0.6;
      // Glow
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size * 3, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${this.r},${this.g},${this.b},${alpha * 0.08})`;
      ctx.fill();
      // Core
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size * this.life, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${this.r},${this.g},${this.b},${alpha})`;
      ctx.fill();
    }
    isDead() { return this.life <= 0; }
  }

  // ═══════ NEBULA RENDERER ═══════
  function drawNebula(ctx) {
    if (!mouse.active) return;
    nebulaPulse += CFG.AMBIENT_PULSE_SPEED;
    const breathe = Math.sin(nebulaPulse) * 0.3 + 0.7;
    const radius = CFG.NEBULA_RADIUS * breathe + mouse.speed * 2;
    const intensity = CFG.NEBULA_STRENGTH * breathe;

    // Multi-layered nebula glow following cursor
    const layers = [
      { r: 138, g: 92, b: 245, size: radius * 1.2, alpha: intensity * 0.5 },     // purple
      { r: 196, g: 54, b: 74, size: radius * 0.9, alpha: intensity * 0.35 },      // crimson
      { r: 74, g: 196, b: 176, size: radius * 0.6, alpha: intensity * 0.25 },     // teal
    ];

    for (const layer of layers) {
      const grad = ctx.createRadialGradient(mouse.x, mouse.y, 0, mouse.x, mouse.y, layer.size);
      grad.addColorStop(0, `rgba(${layer.r},${layer.g},${layer.b},${layer.alpha})`);
      grad.addColorStop(0.4, `rgba(${layer.r},${layer.g},${layer.b},${layer.alpha * 0.3})`);
      grad.addColorStop(1, `rgba(${layer.r},${layer.g},${layer.b},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(mouse.x, mouse.y, layer.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ═══════ CONNECTION LINES ═══════
  function drawConnections(ctx) {
    for (let i = 0; i < wisps.length; i++) {
      const a = wisps[i];
      // Connect to nearby wisps
      for (let j = i + 1; j < wisps.length; j++) {
        const b = wisps[j];
        const d = dist(a.x, a.y, b.x, b.y);
        if (d < CFG.CONNECTION_DIST) {
          const alpha = (1 - d / CFG.CONNECTION_DIST) * CFG.CONNECTION_OPACITY;
          const cr = ~~lerp(a.r, b.r, 0.5);
          const cg = ~~lerp(a.g, b.g, 0.5);
          const cb = ~~lerp(a.b, b.b, 0.5);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = `rgba(${cr},${cg},${cb},${alpha})`;
          ctx.lineWidth = 0.5;
          ctx.stroke();
        }
      }
      // Connect to mouse if close
      if (mouse.active) {
        const dm = dist(a.x, a.y, mouse.x, mouse.y);
        if (dm < CFG.MOUSE_ATTRACT_RADIUS * 0.8) {
          const alpha = (1 - dm / (CFG.MOUSE_ATTRACT_RADIUS * 0.8)) * 0.08;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(mouse.x, mouse.y);
          ctx.strokeStyle = `rgba(${a.r},${a.g},${a.b},${alpha})`;
          ctx.lineWidth = 0.4;
          ctx.stroke();
        }
      }
    }
  }

  // ═══════ MOUSE SPEED TRAIL (velocity glow) ═══════
  function drawSpeedTrail(ctx) {
    if (!mouse.active || mouse.speed < 2) return;
    const intensity = clamp(mouse.speed / 30, 0, 1);
    const trailLen = 30 * intensity;
    const dx = mouse.x - mouse.prevX;
    const dy = mouse.y - mouse.prevY;
    const angle = Math.atan2(dy, dx);
    const startX = mouse.x - Math.cos(angle) * trailLen;
    const startY = mouse.y - Math.sin(angle) * trailLen;

    const grad = ctx.createLinearGradient(startX, startY, mouse.x, mouse.y);
    grad.addColorStop(0, `rgba(168,130,255,0)`);
    grad.addColorStop(1, `rgba(168,130,255,${intensity * 0.15})`);

    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(mouse.x, mouse.y);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2 + intensity * 4;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // ═══════ MAIN INIT ═══════
  function init() {
    const particleCanvas = document.getElementById('particles');
    const sparkleCanvas = document.getElementById('sparkles');
    if (!particleCanvas || !sparkleCanvas) return;

    const pCtx = particleCanvas.getContext('2d');
    const sCtx = sparkleCanvas.getContext('2d');

    function resize() {
      canvasW = window.innerWidth;
      canvasH = window.innerHeight;
      particleCanvas.width = canvasW;
      particleCanvas.height = canvasH;
      sparkleCanvas.width = canvasW;
      sparkleCanvas.height = canvasH;
    }
    resize();
    window.addEventListener('resize', resize);

    // Spawn wisps
    for (let i = 0; i < CFG.WISP_COUNT; i++) {
      wisps.push(new Wisp());
    }

    // ── Mouse tracking ──
    document.addEventListener('mousemove', e => {
      mouse.prevX = mouse.x;
      mouse.prevY = mouse.y;
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      mouse.speed = dist(mouse.prevX, mouse.prevY, mouse.x, mouse.y);
      mouse.active = true;
    });

    document.addEventListener('mouseleave', () => {
      mouse.active = false;
      mouse.down = false;
    });

    document.addEventListener('mousedown', (e) => {
      if (e.button === 0) { // Left click
        mouse.down = true;
        spawnClickEffect(e.clientX, e.clientY);
      }
    });

    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        mouse.down = false;
      }
    });

    // Right-click toggles attract/repel mode (prevent context menu)
    document.addEventListener('contextmenu', (e) => {
      // Only intercept on canvases, not on buttons/inputs
      if (e.target === particleCanvas || e.target === sparkleCanvas || e.target.tagName === 'HTML' || e.target.tagName === 'BODY') {
        e.preventDefault();
        interactionMode = interactionMode === 'attract' ? 'repel' : 'attract';
        showModeIndicator();
      }
    });

    // Touch support
    document.addEventListener('touchmove', e => {
      const t = e.touches[0];
      if (!t) return;
      mouse.prevX = mouse.x;
      mouse.prevY = mouse.y;
      mouse.x = t.clientX;
      mouse.y = t.clientY;
      mouse.speed = dist(mouse.prevX, mouse.prevY, mouse.x, mouse.y);
      mouse.active = true;
    }, { passive: true });

    document.addEventListener('touchstart', e => {
      const t = e.touches[0];
      if (t) {
        mouse.x = t.clientX;
        mouse.y = t.clientY;
        mouse.active = true;
        spawnClickEffect(t.clientX, t.clientY);
      }
    }, { passive: true });

    document.addEventListener('touchend', () => {
      mouse.active = false;
    });

    // ── ANIMATION LOOP ──
    (function frame() {
      // Clear both canvases
      pCtx.clearRect(0, 0, canvasW, canvasH);
      sCtx.clearRect(0, 0, canvasW, canvasH);

      // Layer 1 (particles canvas): Nebula + connections + wisps
      drawNebula(pCtx);
      drawConnections(pCtx);

      for (const w of wisps) {
        w.update();
        w.draw(pCtx);
      }

      // Layer 2 (sparkles canvas): Ripples + bursts + speed trail
      // Ripples
      for (let i = ripples.length - 1; i >= 0; i--) {
        ripples[i].update();
        ripples[i].draw(sCtx);
        if (ripples[i].isDead()) ripples.splice(i, 1);
      }

      // Burst particles
      for (let i = bursts.length - 1; i >= 0; i--) {
        bursts[i].update();
        bursts[i].draw(sCtx);
        if (bursts[i].isDead()) bursts.splice(i, 1);
      }

      // Speed trail
      drawSpeedTrail(sCtx);

      requestAnimationFrame(frame);
    })();
  }

  // ═══════ CLICK EFFECT ═══════
  function spawnClickEffect(x, y) {
    // Ripples
    for (let i = 0; i < 2; i++) {
      if (ripples.length < CFG.CLICK_RIPPLE_MAX) {
        const r = new Ripple(x + (Math.random() - 0.5) * 10, y + (Math.random() - 0.5) * 10);
        r.speed *= (1 + i * 0.3);
        ripples.push(r);
      }
    }

    // Burst sparks
    for (let i = 0; i < CFG.SPARKLE_BURST_COUNT; i++) {
      bursts.push(new BurstParticle(x, y));
    }

    // Push nearby wisps away dramatically
    for (const w of wisps) {
      const d = dist(w.x, w.y, x, y);
      if (d < 200 && d > 1) {
        const nx = (w.x - x) / d;
        const ny = (w.y - y) / d;
        const force = (1 - d / 200) * 2.5;
        w.vx += nx * force;
        w.vy += ny * force;
        w.opacity = Math.min(0.8, w.opacity + force * 0.2);
      }
    }
  }

  // ═══════ MODE INDICATOR ═══════
  function showModeIndicator() {
    let indicator = document.getElementById('bg-mode-indicator');
    if (!indicator) {
      indicator = document.createElement('div');
      indicator.id = 'bg-mode-indicator';
      indicator.style.cssText = `
        position:fixed;bottom:20px;left:50%;transform:translateX(-50%) translateY(20px);
        z-index:9999;font-family:'Inter',sans-serif;font-size:0.65rem;
        letter-spacing:0.2em;text-transform:uppercase;color:rgba(168,130,255,0.9);
        background:rgba(8,8,20,0.85);backdrop-filter:blur(12px);
        border:1px solid rgba(138,92,245,0.2);border-radius:999px;
        padding:0.45rem 1.2rem;pointer-events:none;
        transition:opacity 0.4s ease, transform 0.4s cubic-bezier(.16,1,.3,1);
        opacity:0;
      `;
      document.body.appendChild(indicator);
    }
    indicator.textContent = interactionMode === 'attract'
      ? '✦ Attract Mode — wisps follow your cursor'
      : '✧ Repel Mode — wisps flee from your cursor';

    // Animate in
    requestAnimationFrame(() => {
      indicator.style.opacity = '1';
      indicator.style.transform = 'translateX(-50%) translateY(0)';
    });

    // Animate out after 2s
    clearTimeout(indicator._hideTimer);
    indicator._hideTimer = setTimeout(() => {
      indicator.style.opacity = '0';
      indicator.style.transform = 'translateX(-50%) translateY(20px)';
    }, 2000);
  }

  // ═══════ BOOT ═══════
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
