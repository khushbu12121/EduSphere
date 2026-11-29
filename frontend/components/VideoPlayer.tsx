'use client';
import { useEffect, useRef, useState } from 'react';
import { useApi } from '@/lib/hooks';
import { Button, Query } from './ui';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Player for the MOCK streaming provider: validates the signed playback link, then simulates playback. */
export function VideoPlayer({ url, start, onPosition }: { url: string; start: number; onPosition?: (seconds: number) => void }) {
  const manifest = useApi(url.replace('/api/v1', ''));
  const [position, setPosition] = useState(start);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const saved = useRef(start);
  const duration = (manifest.data as any)?.durationSeconds ?? 0;

  useEffect(() => {
    if (!playing || !duration) return;
    const timer = setInterval(() => setPosition((p) => Math.min(duration, p + speed)), 1000);
    return () => clearInterval(timer);
  }, [playing, speed, duration]);
  useEffect(() => {
    if (duration && position >= duration) setPlaying(false);
    if (position - saved.current >= 30 || (!playing && position > saved.current)) { saved.current = position; onPosition?.(position); }
  }, [position, playing, duration, onPosition]);

  return (
    <Query query={manifest}>{(m: any) => (
      <div className="overflow-hidden rounded-xl bg-slate-950 text-white">
        <div className="grid aspect-video place-items-center p-6 text-center">
          <div><p className="text-xs uppercase tracking-widest text-amber-300">Mock streaming provider · no real video</p><p className="mt-2 text-xl font-bold">{m.title}</p>
            <button type="button" onClick={() => { if (!playing && position >= m.durationSeconds) setPosition(0); setPlaying(!playing); }} aria-label={playing ? 'Pause' : position >= m.durationSeconds ? 'Replay' : 'Play'} className="mt-4 h-16 w-16 rounded-full bg-white/15 text-2xl hover:bg-white/25">{playing ? '❚❚' : position >= m.durationSeconds ? '↻' : '▶'}</button></div>
        </div>
        <div className="flex items-center gap-3 border-t border-white/10 p-3 text-xs">
          <span>{clock(position)}</span>
          <progress aria-label="Playback position" className="h-1.5 flex-1 accent-brand-500" value={position} max={m.durationSeconds} />
          <span>{clock(m.durationSeconds)}</span>
          <Button variant="secondary" className="!px-2 !py-1" onClick={() => setSpeed(speed === 1 ? 30 : 1)}>{speed}×</Button>
        </div>
      </div>
    )}</Query>
  );
}
