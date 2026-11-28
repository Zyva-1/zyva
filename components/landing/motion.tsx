'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Fades and slides its content in the first time it scrolls into view. Children can also use the `.in` class to start their own animations. */
export function Reveal({ children, className = '', delay = 0, from = 'up', as: Tag = 'div' }: { children: ReactNode; className?: string; delay?: number; from?: 'up' | 'left' | 'right'; as?: 'div' | 'section' | 'li' }) {
  const ref = useRef<HTMLElement | null>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setOn(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setOn(true); io.disconnect(); } }, { threshold: 0.18, rootMargin: '0px 0px -8% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const cls = from === 'left' ? 'lp-reveal-l' : from === 'right' ? 'lp-reveal-r' : 'lp-reveal';
  const T = Tag as any;
  return <T ref={ref} style={{ ['--d' as any]: `${delay}ms` }} className={`${cls} ${on ? 'in' : ''} ${className}`}>{children}</T>;
}

/** Counts up to a number once it is on screen. */
export function CountUp({ to, decimals = 0, suffix = '', prefix = '', duration = 1600 }: { to: number; decimals?: number; suffix?: string; prefix?: string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [v, setV] = useState(0);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce || typeof IntersectionObserver === 'undefined') { setV(to); return; }
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return; io.disconnect();
      const t0 = performance.now();
      const step = (t: number) => { const p = Math.min(1, (t - t0) / duration); setV(to * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, [to, duration]);
  return <span ref={ref} className="num">{prefix}{v.toFixed(decimals)}{suffix}</span>;
}

/** Top bar that turns into frosted glass after the page starts scrolling. */
export function StickyNav({ children }: { children: ReactNode }) {
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    const f = () => setSolid(window.scrollY > 16);
    f(); window.addEventListener('scroll', f, { passive: true });
    return () => window.removeEventListener('scroll', f);
  }, []);
  return <header className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${solid ? 'border-b border-white/[.07] bg-bg/70 backdrop-blur-xl' : 'border-b border-transparent'}`}>{children}</header>;
}

/** A soft light that follows the pointer over the hero. */
export function PointerGlow({ className = '' }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.parentElement; const g = ref.current; if (!el || !g) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const m = (e: PointerEvent) => { const r = el.getBoundingClientRect(); g.style.transform = `translate(${e.clientX - r.left - 260}px, ${e.clientY - r.top - 260}px)`; g.style.opacity = '1'; };
    const l = () => { g.style.opacity = '0'; };
    el.addEventListener('pointermove', m); el.addEventListener('pointerleave', l);
    return () => { el.removeEventListener('pointermove', m); el.removeEventListener('pointerleave', l); };
  }, []);
  return <div ref={ref} aria-hidden className={`pointer-events-none absolute left-0 top-0 h-[520px] w-[520px] rounded-full opacity-0 transition-opacity duration-500 ${className}`} style={{ background: 'radial-gradient(circle, rgba(120,150,255,.22), transparent 62%)', willChange: 'transform' }} />;
}

/** Tilts a block slightly toward the pointer: used on the hero product shot. */
export function Tilt({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || window.matchMedia?.('(pointer: coarse)').matches) return;
    const m = (e: PointerEvent) => { const r = el.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; el.style.transform = `perspective(1400px) rotateY(${x * 5}deg) rotateX(${-y * 4}deg)`; };
    const l = () => { el.style.transform = 'perspective(1400px) rotateY(0) rotateX(0)'; };
    el.addEventListener('pointermove', m); el.addEventListener('pointerleave', l);
    return () => { el.removeEventListener('pointermove', m); el.removeEventListener('pointerleave', l); };
  }, []);
  return <div ref={ref} className={`transition-transform duration-300 ease-out ${className}`} style={{ transformStyle: 'preserve-3d' }}>{children}</div>;
}
