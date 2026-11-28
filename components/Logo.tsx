/* eslint-disable @next/next/no-img-element */
/** The Zyva wordmark (periwinkle on transparent). Height-driven so it scales cleanly. */
export function Logo({ height = 28, className = '' }: { height?: number; className?: string }) {
  return <img src="/logo.png" alt="Zyva" height={height} style={{ height, width: 'auto' }} className={className} />;
}
