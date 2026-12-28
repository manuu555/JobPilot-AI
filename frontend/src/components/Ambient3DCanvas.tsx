import React, { useEffect, useRef } from 'react';

interface Node3D {
  x: number;
  y: number;
  z: number;
  size: number;
}

interface GlowOrb {
  bx: number;
  by: number;
  radius: number;
  speedX: number;
  speedY: number;
  phase: number;
  depth: number;
  hueIndex: number;
}

/**
 * High-satisfaction 120-FPS realtime 3D spatial engine:
 * - Fluid optical pointer refraction aura gliding beneath frosted glass cards
 * - Interactive 3D perspective lattice with proximity illumination around the cursor
 * - Multi-depth drifting atmospheric orbs refracting behind translucent panels
 */
export function Ambient3DCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    // Pointer tracking with inertia + velocity energy boost
    let targetPx = 0;
    let targetPy = 0;
    let curPx = 0;
    let curPy = 0;
    let targetX = width * 0.5;
    let targetY = height * 0.4;
    let auraX = width * 0.5;
    let auraY = height * 0.4;
    let velocityEnergy = 0;
    let hasMoved = false;

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      hasMoved = true;
      const dx = e.clientX - targetX;
      const dy = e.clientY - targetY;
      const speed = Math.min(1, Math.hypot(dx, dy) / 70);
      velocityEnergy = Math.min(1, Math.max(velocityEnergy, speed * 0.9));
      targetX = e.clientX;
      targetY = e.clientY;
      targetPx = (e.clientX / Math.max(1, width) - 0.5) * 2;
      targetPy = (e.clientY / Math.max(1, height) - 0.5) * 2;
    };

    const orbs: GlowOrb[] = [
      { bx: 0.15, by: 0.20, radius: 240, speedX: 0.00032, speedY: 0.00024, phase: 0.2, depth: 56, hueIndex: 0 },
      { bx: 0.84, by: 0.22, radius: 260, speedX: 0.00025, speedY: 0.00034, phase: 1.8, depth: 68, hueIndex: 1 },
      { bx: 0.62, by: 0.74, radius: 225, speedX: 0.00028, speedY: 0.00021, phase: 3.4, depth: 44, hueIndex: 2 },
      { bx: 0.26, by: 0.82, radius: 205, speedX: 0.00020, speedY: 0.00028, phase: 4.9, depth: 60, hueIndex: 0 },
    ];

    const nodes: Node3D[] = Array.from({ length: 44 }, (_, idx) => {
      const angle = idx * 2.39996;
      const spread = 0.22 + ((idx % 13) / 13) * 0.72;
      return {
        x: Math.cos(angle) * spread,
        y: Math.sin(angle) * spread,
        z: ((idx % 11) - 5) * 0.20,
        size: 1.5 + (idx % 3) * 0.85,
      };
    });

    let rafId = 0;
    const start = performance.now();

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      if (document.hidden || !ctx) return;

      const t = now - start;
      curPx += (targetPx - curPx) * 0.085;
      curPy += (targetPy - curPy) * 0.085;
      auraX += (targetX - auraX) * 0.14;
      auraY += (targetY - auraY) * 0.14;
      velocityEnergy *= 0.94;

      ctx.clearRect(0, 0, width, height);

      // 1. Drifting 3D depth spheres responding to cursor parallax
      const orbColors = [
        ['rgba(59, 130, 246, 0.21)', 'rgba(147, 197, 253, 0.0)'],
        ['rgba(244, 162, 132, 0.20)', 'rgba(253, 213, 196, 0.0)'],
        ['rgba(45, 212, 191, 0.17)', 'rgba(153, 246, 228, 0.0)'],
      ];

      for (const orb of orbs) {
        const cx =
          orb.bx * width +
          Math.sin(t * orb.speedX + orb.phase) * 64 -
          curPx * orb.depth;
        const cy =
          orb.by * height +
          Math.cos(t * orb.speedY + orb.phase) * 48 -
          curPy * orb.depth;
        const [c0, c1] = orbColors[orb.hueIndex % orbColors.length];
        const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, orb.radius);
        grad.addColorStop(0, c0);
        grad.addColorStop(1, c1);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, orb.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Fluid optical cursor caustic aura gliding under frosted cards
      if (hasMoved) {
        const auraR = 230 + velocityEnergy * 95;
        const a0 = `rgba(59, 130, 246, ${(0.16 + velocityEnergy * 0.12).toFixed(3)})`;
        const a1 = `rgba(99, 102, 241, ${(0.07 + velocityEnergy * 0.05).toFixed(3)})`;
        const auraGrad = ctx.createRadialGradient(auraX, auraY, 8, auraX, auraY, auraR);
        auraGrad.addColorStop(0, a0);
        auraGrad.addColorStop(0.45, a1);
        auraGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = auraGrad;
        ctx.beginPath();
        ctx.arc(auraX, auraY, auraR, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Realtime rotating 3D perspective lattice with proximity cursor illumination
      const rotY = t * 0.00014 + curPx * 0.34;
      const rotX = curPy * 0.24 + Math.sin(t * 0.0001) * 0.09;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      const scaleBase = Math.min(width, height) * 0.60;
      const projected: Array<{ sx: number; sy: number; depth: number; r: number; nearCursor: number }> = [];

      for (const n of nodes) {
        const x1 = n.x * cosY - n.z * sinY;
        const z1 = n.x * sinY + n.z * cosY;
        const y2 = n.y * cosX - z1 * sinX;
        const z2 = n.y * sinX + z1 * cosX;

        const persp = 1.95 / (2.25 + z2);
        const sx = width * 0.5 + x1 * scaleBase * persp;
        const sy = height * 0.5 + y2 * scaleBase * persp;
        const distToCursor = hasMoved ? Math.hypot(sx - auraX, sy - auraY) : 9999;
        const nearCursor = Math.max(0, 1 - distToCursor / 260);
        projected.push({
          sx,
          sy,
          depth: persp,
          r: Math.max(1.0, n.size * persp + nearCursor * 1.4),
          nearCursor,
        });
      }

      // Connecting crystalline threads (brighten smoothly near pointer)
      const maxDist = Math.min(width, height) * 0.18;
      for (let i = 0; i < projected.length; i++) {
        const a = projected[i];
        for (let j = i + 1; j < projected.length; j++) {
          const b = projected[j];
          const dist = Math.hypot(a.sx - b.sx, a.sy - b.sy);
          if (dist < maxDist) {
            const proximity = Math.max(a.nearCursor, b.nearCursor);
            const alpha = (1 - dist / maxDist) * (0.12 + proximity * 0.28);
            ctx.lineWidth = 0.75 + proximity * 0.85;
            ctx.strokeStyle = `rgba(37, 99, 235, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(a.sx, a.sy);
            ctx.lineTo(b.sx, b.sy);
            ctx.stroke();
          }
        }
      }

      // Depth-shaded vertices with subtle cursor glow boost
      for (const p of projected) {
        const alpha = Math.min(0.88, Math.max(0.16, p.depth * 0.34 + p.nearCursor * 0.45));
        ctx.fillStyle = `rgba(37, 99, 235, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10"
    />
  );
}
