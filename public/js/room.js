// Interactive Atmospheric Virtual Room — dynamic lighting, Canvas particles, SVG character states.

const STATE_INFO = {
  idle: {
    label: "Observing",
    detail: "Quietly observing the room and ready to think with you."
  },
  listening: {
    label: "Listening",
    detail: "Attentively listening to your voice and words."
  },
  thinking: {
    label: "Thinking",
    detail: "Weighing patterns, context, and memory before answering."
  },
  speaking: {
    label: "Speaking",
    detail: "Sharing a response with you in real time."
  },
  reading: {
    label: "Reading",
    detail: "Reviewing notes and exploring an idea in the room."
  },
  resting: {
    label: "Resting",
    detail: "Taking a calm, quiet pause in low light."
  }
};

export class VirtualRoom {
  constructor({ stageEl, canvasEl, stateNameEl, stateDetailEl, bubbleEl, eyesGroupEl }) {
    this.stageEl = stageEl;
    this.canvas = canvasEl;
    this.ctx = canvasEl.getContext("2d");
    this.stateNameEl = stateNameEl;
    this.stateDetailEl = stateDetailEl;
    this.bubbleEl = bubbleEl;
    this.eyesGroupEl = eyesGroupEl;

    this.state = "idle";
    this.rainActive = false;
    this.particles = [];
    this.raindrops = [];
    this.bubbleTimer = null;
    this.rafId = null;

    this.initParticles();
    this.bindEvents();
    this.startLoop();
    this.startBlinkLoop();
  }

  setTheme(mode) {
    let resolved = mode;
    if (mode === "auto") {
      const hour = new Date().getHours();
      if (hour >= 5 && hour < 8) resolved = "dawn";
      else if (hour >= 8 && hour < 17) resolved = "day";
      else if (hour >= 17 && hour < 20) resolved = "dusk";
      else resolved = "midnight";
    }
    document.documentElement.setAttribute("data-theme", resolved);
    return resolved;
  }

  setPersona(personaId) {
    document.documentElement.setAttribute("data-persona", personaId || "calm");
  }

  setState(nextState, customLabel = null, customDetail = null) {
    if (!STATE_INFO[nextState]) return;
    this.state = nextState;
    this.stageEl.setAttribute("data-state", nextState);
    this.stateNameEl.textContent = customLabel || STATE_INFO[nextState].label;
    this.stateDetailEl.textContent = customDetail || STATE_INFO[nextState].detail;

    document.querySelectorAll(".state-chip").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.state === nextState);
    });
  }

  setRain(active) {
    this.rainActive = Boolean(active);
  }

  showBubble(text, durationMs = 5500) {
    if (!this.bubbleEl) return;
    const clean = String(text || "").trim();
    if (!clean) {
      this.bubbleEl.classList.remove("show");
      return;
    }
    this.bubbleEl.textContent = clean.length > 140 ? clean.slice(0, 140) + "…" : clean;
    this.bubbleEl.classList.add("show");
    clearTimeout(this.bubbleTimer);
    if (durationMs > 0) {
      this.bubbleTimer = setTimeout(() => {
        this.bubbleEl.classList.remove("show");
      }, durationMs);
    }
  }

  initParticles() {
    this.resizeCanvas();
    this.particles = Array.from({ length: 34 }, () => ({
      x: Math.random() * this.canvas.width,
      y: Math.random() * this.canvas.height,
      r: 0.8 + Math.random() * 2.1,
      vx: (Math.random() - 0.5) * 0.25,
      vy: -0.12 - Math.random() * 0.28,
      alpha: 0.15 + Math.random() * 0.5
    }));
    this.raindrops = Array.from({ length: 48 }, () => ({
      x: Math.random() * this.canvas.width,
      y: Math.random() * this.canvas.height,
      len: 10 + Math.random() * 14,
      speed: 4.5 + Math.random() * 4
    }));
  }

  resizeCanvas() {
    const rect = this.stageEl.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  }

  bindEvents() {
    window.addEventListener("resize", () => this.resizeCanvas());

    // Subtle eye tracking toward pointer on desktop
    this.stageEl.addEventListener("mousemove", (e) => {
      if (this.state === "resting") return;
      const rect = this.stageEl.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 4.2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2.4;
      const pupils = this.eyesGroupEl?.querySelectorAll(".pupil");
      if (!pupils) return;
      pupils[0].setAttribute("cx", String(118 + nx));
      pupils[0].setAttribute("cy", String(112 + ny));
      pupils[1].setAttribute("cx", String(162 + nx));
      pupils[1].setAttribute("cy", String(112 + ny));
    });

    this.stageEl.addEventListener("mouseleave", () => {
      const pupils = this.eyesGroupEl?.querySelectorAll(".pupil");
      if (!pupils) return;
      pupils[0].setAttribute("cx", "118");
      pupils[0].setAttribute("cy", "112");
      pupils[1].setAttribute("cx", "162");
      pupils[1].setAttribute("cy", "112");
    });
  }

  startBlinkLoop() {
    const scheduleBlink = () => {
      const delay = 2600 + Math.random() * 3800;
      setTimeout(() => {
        if (this.state !== "resting" && this.eyesGroupEl) {
          this.eyesGroupEl.classList.add("blink");
          setTimeout(() => this.eyesGroupEl.classList.remove("blink"), 140);
        }
        scheduleBlink();
      }, delay);
    };
    scheduleBlink();
  }

  startLoop() {
    const draw = () => {
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;
      ctx.clearRect(0, 0, w, h);

      const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#7fd4ff";

      // Ambient floating dust motes / bioluminescent particles
      for (const p of this.particles) {
        const speedBoost = this.state === "thinking" ? 1.9 : this.state === "resting" ? 0.45 : 1;
        p.x += p.vx * speedBoost;
        p.y += p.vy * speedBoost;
        if (p.y < -10) {
          p.y = h + 10;
          p.x = Math.random() * w;
        }
        if (p.x < -10) p.x = w + 10;
        if (p.x > w + 10) p.x = -10;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.globalAlpha = p.alpha;
        ctx.fill();
      }

      // Soft rain streaks when Soft Rain soundscape is active
      if (this.rainActive) {
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1;
        ctx.globalAlpha = 0.24;
        ctx.beginPath();
        for (const r of this.raindrops) {
          r.y += r.speed;
          r.x -= 0.7;
          if (r.y > h) {
            r.y = -r.len;
            r.x = Math.random() * w;
          }
          ctx.moveTo(r.x, r.y);
          ctx.lineTo(r.x - 2, r.y + r.len);
        }
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
      this.rafId = requestAnimationFrame(draw);
    };
    this.rafId = requestAnimationFrame(draw);
  }
}
