/* Subtle falling snow overlay (<snow-fall>)
 * Zero-dependency, non-interactive HTML5 <canvas> snowfall effect that
 * respects prefers-reduced-motion and pauses when the tab is hidden. */

"use strict";

(function () {
  const COLORS = ["#ffffff", "#fce7f3"];
  const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

  function randomBetween(min, max) {
    return min + Math.random() * (max - min);
  }

  function targetParticleCount(width) {
    return width < 640 ? 22 : 40;
  }

  class SnowfallOverlay {
    constructor(host) {
      this.host = host;
      this.canvas = document.createElement("canvas");
      this.canvas.className = "snowfall-canvas";
      this.canvas.setAttribute("aria-hidden", "true");
      this.canvas.style.cssText =
        "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;display:block;";

      this.ctx = this.canvas.getContext("2d");
      this.flakes = [];
      this.rafId = null;
      this.lastTime = 0;
      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this.reducedMotionQuery = window.matchMedia
        ? window.matchMedia(REDUCED_MOTION_QUERY)
        : null;

      this._onResize = this._handleResize.bind(this);
      this._onVisibilityChange = this._handleVisibilityChange.bind(this);
      this._onMotionChange = this._handleMotionChange.bind(this);
      this._tick = this._loop.bind(this);
    }

    mount() {
      if (!this.ctx) return;
      this.host.appendChild(this.canvas);
      this._updateSize();
      this._syncParticleCount(true);

      window.addEventListener("resize", this._onResize, { passive: true });
      document.addEventListener("visibilitychange", this._onVisibilityChange);
      if (this.reducedMotionQuery) {
        if (this.reducedMotionQuery.addEventListener) {
          this.reducedMotionQuery.addEventListener("change", this._onMotionChange);
        } else if (this.reducedMotionQuery.addListener) {
          this.reducedMotionQuery.addListener(this._onMotionChange);
        }
      }

      this._handleMotionChange();
    }

    destroy() {
      this._stop();
      window.removeEventListener("resize", this._onResize);
      document.removeEventListener("visibilitychange", this._onVisibilityChange);
      if (this.reducedMotionQuery) {
        if (this.reducedMotionQuery.removeEventListener) {
          this.reducedMotionQuery.removeEventListener("change", this._onMotionChange);
        } else if (this.reducedMotionQuery.removeListener) {
          this.reducedMotionQuery.removeListener(this._onMotionChange);
        }
      }
      if (this.canvas.parentNode) {
        this.canvas.parentNode.removeChild(this.canvas);
      }
    }

    _isReducedMotion() {
      return Boolean(this.reducedMotionQuery && this.reducedMotionQuery.matches);
    }

    _createFlake(randomY) {
      // Depth t in [0, 1]: 0 = distant/small/slow/faint, 1 = closer/larger/faster/clearer
      const t = Math.random();
      const diameter = 1.5 + t * 2.0; // 1.5px to 3.5px
      const duration = 22 - t * 12; // 22s to 10s full-height descent
      const opacity = Math.min(0.45, Math.max(0.15, 0.15 + t * 0.28 + randomBetween(-0.02, 0.02)));

      return {
        x: Math.random() * this.width,
        y: randomY ? Math.random() * this.height : -diameter,
        radius: diameter / 2,
        speedY: Math.max(this.height, 400) / duration,
        opacity,
        color: COLORS[Math.random() < 0.65 ? 0 : 1],
        driftAmp: 8 + t * 16,
        driftFreq: randomBetween(0.35, 0.75),
        phase: Math.random() * Math.PI * 2,
        elapsed: randomBetween(0, 20),
      };
    }

    _updateSize() {
      this.width = window.innerWidth || document.documentElement.clientWidth || 1024;
      this.height = window.innerHeight || document.documentElement.clientHeight || 768;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    _syncParticleCount(initial) {
      const target = targetParticleCount(this.width);
      while (this.flakes.length < target) {
        this.flakes.push(this._createFlake(initial));
      }
      if (this.flakes.length > target) {
        this.flakes.length = target;
      }
    }

    _handleResize() {
      const prevHeight = this.height || 1;
      this._updateSize();
      const heightRatio = this.height / prevHeight;
      for (const flake of this.flakes) {
        flake.speedY *= heightRatio;
        if (flake.x > this.width) flake.x = Math.random() * this.width;
      }
      this._syncParticleCount(false);
    }

    _handleVisibilityChange() {
      if (document.hidden) {
        this._stop();
      } else if (!this._isReducedMotion()) {
        this._start();
      }
    }

    _handleMotionChange() {
      if (this._isReducedMotion()) {
        this._stop();
        this.canvas.style.display = "none";
        this.ctx.clearRect(0, 0, this.width, this.height);
      } else {
        this.canvas.style.display = "block";
        if (!document.hidden) {
          this._start();
        }
      }
    }

    _start() {
      if (this.rafId !== null) return;
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this._tick);
    }

    _stop() {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    _loop(now) {
      this.rafId = requestAnimationFrame(this._tick);
      const dt = Math.min((now - this.lastTime) / 1000, 0.05);
      this.lastTime = now;

      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.width, this.height);

      for (let i = 0; i < this.flakes.length; i++) {
        const flake = this.flakes[i];
        flake.elapsed += dt;
        flake.y += flake.speedY * dt;

        const driftX =
          Math.sin(flake.elapsed * flake.driftFreq + flake.phase) * flake.driftAmp;
        let drawX = flake.x + driftX;

        if (drawX < -flake.radius * 2) drawX += this.width + flake.radius * 4;
        if (drawX > this.width + flake.radius * 2) drawX -= this.width + flake.radius * 4;

        if (flake.y - flake.radius > this.height) {
          this.flakes[i] = this._createFlake(false);
          continue;
        }

        ctx.globalAlpha = flake.opacity;
        ctx.fillStyle = flake.color;
        ctx.beginPath();
        ctx.arc(drawX, flake.y, flake.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalAlpha = 1;
    }
  }

  if (typeof customElements !== "undefined" && !customElements.get("snow-fall")) {
    class SnowFallElement extends HTMLElement {
      connectedCallback() {
        if (this._overlay) return;
        this._overlay = new SnowfallOverlay(this);
        this._overlay.mount();
      }

      disconnectedCallback() {
        if (!this._overlay) return;
        this._overlay.destroy();
        this._overlay = null;
      }
    }
    customElements.define("snow-fall", SnowFallElement);
  }

  if (typeof window !== "undefined") {
    window.Snowfall = SnowfallOverlay;
  }
})();
