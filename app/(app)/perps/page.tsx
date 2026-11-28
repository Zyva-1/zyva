'use client';
import { DEMO } from '@/lib/client/demo';
import { PerpsApp } from '@/components/perps/PerpsApp';

export default function PerpsPage() {
  if (DEMO) return <div className="card mx-auto max-w-md p-6 text-center"><h1 className="text-xl font-bold">Perps</h1><p className="mt-2 text-sm text-muted">Perps trading is not available in demo mode.</p></div>;
  return <PerpsApp />;
}
