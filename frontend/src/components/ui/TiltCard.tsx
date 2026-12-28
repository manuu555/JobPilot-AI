import React, { useCallback, useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

interface TiltCardProps extends React.HTMLAttributes<HTMLDivElement> {
  maxTilt?: number;
  glare?: boolean;
  lift?: number;
}

/**
 * Spring-interpolated 120 FPS 3D spatial tilt container with preserve-3d depth planes
 * and cursor-tracked caustic light refraction. Zero React re-renders during motion.
 */
export function TiltCard({
  children,
  className,
  maxTilt = 7,
  glare = true,
  lift = 4,
  style,
  ...props
}: TiltCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const glareRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const stateRef = useRef({
    rx: 0,
    ry: 0,
    ty: 0,
    gx: 50,
    gy: 50,
    op: 0,
    trx: 0,
    try: 0,
    tty: 0,
    tgx: 50,
    tgy: 50,
    top: 0,
    active: false,
  });

  const tick = useCallback(() => {
    const el = cardRef.current;
    const s = stateRef.current;
    if (!el) {
      rafRef.current = null;
      return;
    }

    s.rx += (s.trx - s.rx) * 0.18;
    s.ry += (s.try - s.ry) * 0.18;
    s.ty += (s.tty - s.ty) * 0.18;
    s.gx += (s.tgx - s.gx) * 0.22;
    s.gy += (s.tgy - s.gy) * 0.22;
    s.op += (s.top - s.op) * 0.18;

    el.style.transform = `perspective(1100px) rotateX(${s.rx.toFixed(2)}deg) rotateY(${s.ry.toFixed(2)}deg) translate3d(0, ${s.ty.toFixed(2)}px, 0)`;

    if (glare && glareRef.current) {
      glareRef.current.style.opacity = s.op.toFixed(3);
      glareRef.current.style.background = `radial-gradient(360px circle at ${s.gx.toFixed(1)}% ${s.gy.toFixed(1)}%, rgba(255, 255, 255, 0.34), rgba(94, 234, 212, 0.14) 38%, transparent 68%)`;
    }

    const done =
      !s.active &&
      Math.abs(s.rx) < 0.03 &&
      Math.abs(s.ry) < 0.03 &&
      Math.abs(s.ty) < 0.05 &&
      s.op < 0.01;

    if (done) {
      el.style.transform = '';
      if (glareRef.current) glareRef.current.style.opacity = '0';
      rafRef.current = null;
    } else {
      rafRef.current = requestAnimationFrame(tick);
    }
  }, [glare]);

  const ensureLoop = useCallback(() => {
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(tick);
    }
  }, [tick]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const el = cardRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
      const s = stateRef.current;
      s.active = true;
      s.try = (px - 0.5) * maxTilt * 2;
      s.trx = (0.5 - py) * maxTilt * 2;
      s.tty = -lift;
      s.tgx = px * 100;
      s.tgy = py * 100;
      s.top = 0.78;
      ensureLoop();
    },
    [maxTilt, lift, ensureLoop]
  );

  const handleLeave = useCallback(() => {
    const s = stateRef.current;
    s.active = false;
    s.trx = 0;
    s.try = 0;
    s.tty = 0;
    s.top = 0;
    ensureLoop();
  }, [ensureLoop]);

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={{ transformStyle: 'preserve-3d', willChange: 'transform', ...style }}
      className={cn('relative', className)}
      {...props}
    >
      {glare && (
        <div
          ref={glareRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0"
          style={{ transform: 'translateZ(1px)' }}
        />
      )}
      {children}
    </div>
  );
}
