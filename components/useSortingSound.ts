"use client";

import { useRef } from "react";

export function useSortingSound(maxValue: number) {
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastTimeRef = useRef(0);

  const init = () => {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioContext();
    }
  };

  const play = (value: number) => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;

    const now = ctx.currentTime;
    if (now - lastTimeRef.current < 0.005) return;
    lastTimeRef.current = now;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    const freq = 200 + (value / maxValue) * 1000;
    osc.frequency.value = freq;
    osc.type = "sine";

    gain.gain.value = 0.05;

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(now + 0.02);
  };

  const stop = () => {
    audioCtxRef.current?.close();
    audioCtxRef.current = null;
  };

  return { init, play, stop };
}
