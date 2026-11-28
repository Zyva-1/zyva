'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, createChart, createSeriesMarkers, type IChartApi, type ISeriesMarkersPluginApi, type UTCTimestamp } from 'lightweight-charts';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { Skeleton } from '@/components/ui/bits';

const TFS = ['1m', '5m', '15m', '1h', '4h', '1d'] as const;
const STEP: Record<(typeof TFS)[number], number> = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };
const UP = '#26a69a', DOWN = '#ef5350';

/** Quiet periods have no trades, so the data source skips them and candles bunch up unevenly. Fill each gap with a flat candle at the last price (what DexScreener does), and run to the present. */
function fillGaps(raw: any[], step: number) {
  if (!raw.length) return [];
  const out: any[] = [];
  const nowBucket = Math.floor(Date.now() / 1000 / step) * step;
  const end = Math.max(raw[raw.length - 1].time, Math.min(nowBucket, raw[raw.length - 1].time + step * 60));
  let i = 0, prev = raw[0].close;
  for (let t = raw[0].time; t <= end && out.length < 1500; t += step) {
    while (i < raw.length && raw[i].time < t) i++;
    if (i < raw.length && raw[i].time === t) { out.push(raw[i]); prev = raw[i].close; }
    else out.push({ time: t, open: prev, high: prev, low: prev, close: prev, volume: 0 });
  }
  return out;
}

export function PriceChart({ mint = '', perp, compact, header }: { mint?: string; perp?: string; compact?: boolean; header?: React.ReactNode }) {
  const [tf, setTf] = useState<(typeof TFS)[number]>('5m');
  const el = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<any>(null);
  const volRef = useRef<any>(null);
  const markersRef = useRef<ISeriesMarkersPluginApi<UTCTimestamp> | null>(null);
  const tape = useQuery({ queryKey: ['tape', mint], queryFn: () => api<{ items: any[] }>(`/tokens/${mint}/trades`), refetchInterval: 10_000, retry: false, enabled: !perp && !!mint });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['candles', perp ?? mint, tf], queryFn: () => api<{ candles: any[] }>(perp ? `/perps/candles?coin=${encodeURIComponent(perp)}&tf=${tf}` : `/tokens/${mint}/candles?tf=${tf}`),
    refetchInterval: tf === '1m' ? 15_000 : 45_000,
    retry: 3, retryDelay: (n) => Math.min(1000 * 2 ** n, 6000),   // brief upstream hiccups heal on their own
    placeholderData: (prev) => prev,                              // keep the old chart on screen while switching/refreshing
  });

  useEffect(() => {
    if (!el.current) return;
    const chart = createChart(el.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: '#8892a8', fontSize: 12 },
      grid: { vertLines: { color: 'rgba(120,135,170,.07)' }, horzLines: { color: 'rgba(120,135,170,.09)' } },
      crosshair: { mode: CrosshairMode.Normal },
      timeScale: { timeVisible: true, secondsVisible: false, borderColor: '#252e44', rightOffset: 6, barSpacing: 9, minBarSpacing: 2, fixLeftEdge: false },
      rightPriceScale: { borderColor: '#252e44', scaleMargins: { top: 0.08, bottom: 0.24 } },
    });
    seriesRef.current = chart.addSeries(CandlestickSeries, {
      upColor: UP, downColor: DOWN, borderVisible: false, wickUpColor: UP, wickDownColor: DOWN,
      priceFormat: { type: 'custom', minMove: 0.00000001, formatter: (v: number) => (v >= 1000 ? v.toLocaleString('en-US', { maximumFractionDigits: 0 }) : v >= 1 ? v.toFixed(2) : v >= 0.01 ? v.toFixed(4) : v.toPrecision(3)) },
    });
    volRef.current = chart.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, priceScaleId: 'vol', lastValueVisible: false, priceLineVisible: false });
    chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    chartRef.current = chart;
    markersRef.current = createSeriesMarkers(seriesRef.current, []);
    return () => { chart.remove(); chartRef.current = null; };
  }, []);

  const candles = useMemo(() => fillGaps(data?.candles ?? [], STEP[tf]), [data, tf]);
  useEffect(() => {
    if (!candles.length || !seriesRef.current) return;
    seriesRef.current.setData(candles.map((c) => ({ ...c, time: c.time as UTCTimestamp })));
    volRef.current?.setData(candles.map((c) => ({ time: c.time as UTCTimestamp, value: c.volume ?? 0, color: c.close >= c.open ? 'rgba(38,166,154,.45)' : 'rgba(239,83,80,.45)' })));
    // show the most recent ~100 candles at a readable size (scroll left for older ones) instead of squeezing the whole history in
    const show = () => { const n = candles.length; chartRef.current?.timeScale().setVisibleLogicalRange({ from: Math.max(-1, n - 100), to: n + 5 }); };
    show();
    const t = setTimeout(show, 120); // after the container has its final width
    return () => clearTimeout(t);
  }, [candles]);

  // Zyva trades on this token, drawn as arrows on the candle they happened in.
  useEffect(() => {
    const c = candles; if (!c?.length || !markersRef.current) return;
    const first = c[0].time, step = c.length > 1 ? c[1].time - c[0].time : 300;
    const ms = (tape.data?.items ?? []).filter((t) => t.block_time).map((t) => {
      const sec = Math.floor(new Date(t.block_time).getTime() / 1000); const bucket = first + Math.floor((sec - first) / step) * step;
      return { time: bucket as UTCTimestamp, buy: t.side === 'buy', handle: t.handle };
    }).filter((t) => t.time >= first).sort((a, b) => a.time - b.time);
    markersRef.current.setMarkers(ms.map((t) => ({ time: t.time, position: t.buy ? 'belowBar' as const : 'aboveBar' as const, shape: t.buy ? 'arrowUp' as const : 'arrowDown' as const, color: t.buy ? '#22c55e' : '#ef4444', text: '' })));
  }, [candles, tape.data]);

  return (
    <div className="card p-3">
      {header}
      <div className="mb-2 flex gap-1">
        {TFS.map((x) => <button key={x} onClick={() => setTf(x)} className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${tf === x ? 'bg-brand text-bg font-semibold' : 'bg-panel2 text-muted'}`}>{x}</button>)}
      </div>
      {isLoading && <Skeleton className={compact ? 'h-[300px]' : 'h-[340px] lg:h-[calc(100vh-360px)]'} />}
      {error && !data && <div className="py-16 text-center text-sm text-muted">Chart unavailable right now. <button className="underline" onClick={() => refetch()}>Try again</button></div>}
      {!error && !isLoading && data && data.candles.length === 0 && <p className="py-16 text-center text-sm text-muted">No trades in this timeframe yet. Try a longer one.</p>}
      <div ref={el} className={isLoading || (error && !data) ? 'hidden' : compact ? 'h-[300px] w-full' : 'h-[340px] w-full lg:h-[calc(100vh-360px)] lg:min-h-[420px]'} />
    </div>
  );
}
