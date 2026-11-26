"use client";

import { useEffect, useRef, useState } from "react";

interface Star {
  x: number;
  y: number;
  r: number;
  alpha: number;
  speed: number;
  phase: number;
  gold: boolean;
}

const STATIC_MOBILE_STARS = [
  { top: "8%", left: "14%", size: 2, gold: true },
  { top: "16%", left: "78%", size: 2, gold: false },
  { top: "24%", left: "42%", size: 1.5, gold: false },
  { top: "33%", left: "88%", size: 2, gold: true },
  { top: "45%", left: "12%", size: 1.5, gold: false },
  { top: "56%", left: "68%", size: 2, gold: false },
  { top: "67%", left: "26%", size: 2, gold: true },
  { top: "78%", left: "82%", size: 1.5, gold: false },
  { top: "86%", left: "49%", size: 2, gold: false },
  { top: "92%", left: "18%", size: 1.5, gold: true },
];

export function StarlightBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [useStaticFallback, setUseStaticFallback] = useState(true);

  useEffect(() => {
    const isNarrow = window.innerWidth < 768;
    const isCoarsePointer = window.matchMedia?.("(pointer: coarse)").matches;
    const prefersReducedMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (isNarrow || isCoarsePointer || prefersReducedMotion) {
      setUseStaticFallback(true);
      return;
    }

    setUseStaticFallback(false);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let lastFrameTime = 0;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();

    const onResize = () => {
      if (window.innerWidth !== width) {
        resize();
      }
    };
    window.addEventListener("resize", onResize);

    const starCount = Math.min(90, Math.floor((width * height) / 16000));
    const stars: Star[] = Array.from({ length: starCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: Math.random() * 1.4 + 0.35,
      alpha: Math.random() * 0.55 + 0.15,
      speed: Math.random() * 0.14 + 0.04,
      phase: Math.random() * Math.PI * 2,
      gold: Math.random() < 0.28,
    }));

    const draw = (time: number) => {
      animId = requestAnimationFrame(draw);
      if (document.hidden) return;
      // Throttle to ~30fps for low CPU/GPU overhead
      if (time - lastFrameTime < 33) return;
      lastFrameTime = time;

      ctx.clearRect(0, 0, width, height);

      for (const s of stars) {
        s.y -= s.speed;
        if (s.y < -4) {
          s.y = height + 4;
          s.x = Math.random() * width;
        }
        const twinkle =
          s.alpha * (0.65 + 0.35 * Math.sin(time * 0.0018 + s.phase));
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = s.gold
          ? `rgba(212, 175, 55, ${twinkle})`
          : `rgba(226, 232, 240, ${twinkle})`;
        ctx.fill();
      }
    };

    animId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", onResize);
    };
  }, [useStaticFallback]);

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {/* Zero-blur pure radial-gradient ambient glows (safe on iOS Safari WebKit) */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 65% 40% at 50% 0%, rgba(212, 175, 55, 0.11) 0%, rgba(148, 163, 184, 0.04) 45%, transparent 72%)",
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle 380px at 90% 95%, rgba(148, 163, 184, 0.07) 0%, transparent 70%)",
        }}
      />

      {useStaticFallback ? (
        <div className="absolute inset-0 opacity-70">
          {STATIC_MOBILE_STARS.map((star, idx) => (
            <span
              key={idx}
              className="absolute rounded-full"
              style={{
                top: star.top,
                left: star.left,
                width: `${star.size}px`,
                height: `${star.size}px`,
                backgroundColor: star.gold
                  ? "rgba(212, 175, 55, 0.65)"
                  : "rgba(226, 232, 240, 0.55)",
              }}
            />
          ))}
        </div>
      ) : (
        <canvas ref={canvasRef} className="absolute inset-0 opacity-85" />
      )}
    </div>
  );
}
