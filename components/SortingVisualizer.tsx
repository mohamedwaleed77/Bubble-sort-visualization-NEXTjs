"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from 'react';

// Audio context for generating tones
let audioContext: AudioContext | null = null;

const initAudio = () => {
  if (!audioContext) {
    audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
  }
  return audioContext;
};

const playTone = (frequency: number, duration: number = 0.08, volume: number = 0.15) => {
  const ctx = initAudio();
  const oscillator = ctx.createOscillator();
  const gainNode = ctx.createGain();
  
  oscillator.connect(gainNode);
  gainNode.connect(ctx.destination);
  
  oscillator.frequency.value = frequency;
  oscillator.type = 'square'; 
  
  gainNode.gain.setValueAtTime(0, ctx.currentTime);
  gainNode.gain.linearRampToValueAtTime(volume, ctx.currentTime + 0.005);
  gainNode.gain.setValueAtTime(volume, ctx.currentTime + duration - 0.01);
  gainNode.gain.linearRampToValueAtTime(0, ctx.currentTime + duration);
  
  oscillator.start(ctx.currentTime);
  oscillator.stop(ctx.currentTime + duration);
};

export default function SortingVisualizer() {
  const [n, setN] = useState(15000); 
  // Initialized to a safe value within the 50% limit
  const [updateAfterSwaps, setUpdateAfterSwaps] = useState(500);
  const [data, setData] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<'idle' | 'computing' | 'finished'>('idle');
  const [soundEnabled, setSoundEnabled] = useState(true);
  
  // Terminal State
  const [logs, setLogs] = useState<{msg: string, time: string}[]>([]);
  const terminalEndRef = useRef<HTMLDivElement>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [finalDataReceived, setFinalDataReceived] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastPlayedIndexRef = useRef<number>(-1);

  // Dynamic Maximum Logic
  const maxAllowableSwaps = useMemo(() => Math.floor(n * 0.9), [n]);

  // Clamp the swap value if N decreases below the current swap setting
  useEffect(() => {
    if (updateAfterSwaps > maxAllowableSwaps) {
      setUpdateAfterSwaps(Math.max(1, maxAllowableSwaps));
    }
  }, [n, maxAllowableSwaps, updateAfterSwaps]);

  const addLog = useCallback((message: string) => {
    const timestamp = new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setLogs(prev => [...prev, { msg: message, time: timestamp }]);
  }, []);

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      addLog(`ARRAY_MAGNITUDE: ${n.toLocaleString()}`);
    }, 100);
    return () => clearTimeout(timeout);
  }, [n, addLog]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      addLog(`UPDATE_AFTER_SWAPS: ${updateAfterSwaps.toLocaleString()}`);
    }, 100);
    return () => clearTimeout(timeout);
  }, [updateAfterSwaps, addLog]);

  // Canvas Drawing logic
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || data.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const barWidth = canvas.width / data.length;

    let sortedIndex = -1;
    for (let i = data.length - 1; i >= 0; i--) {
      if (data[i] === i + 1) {
        sortedIndex = i;
      } else {
        break;
      }
    }

    for (let i = 0; i < data.length; i++) {
      const val = data[i];
      const height = (val / n) * canvas.height;
      const hue = (val / n) * 300; 
      ctx.fillStyle = `hsl(${hue}, 80%, 55%)`;
      ctx.fillRect(i * barWidth, canvas.height - height, barWidth + 1, height);
    }

    if (soundEnabled && loading && sortedIndex >= 0 && sortedIndex < data.length - 1) {
      const activeIndex = sortedIndex + 1;
      if (activeIndex !== lastPlayedIndexRef.current) {
        const frequency = 200 + (data[activeIndex] / n) * 300;
        playTone(frequency, 0.05, 0.12);
        lastPlayedIndexRef.current = activeIndex;
      }
    }
  }, [data, n, soundEnabled, loading]);

  useEffect(() => {
    if (finalDataReceived) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setStatus('finished');
          setLoading(false);
          setFinalDataReceived(false);
          lastPlayedIndexRef.current = -1;
          addLog("STATUS: SORTING_COMPLETED");
          
          if (soundEnabled) {
            setTimeout(() => playTone(523.25, 0.15, 0.18), 0);
            setTimeout(() => playTone(659.25, 0.15, 0.18), 120);
            setTimeout(() => playTone(783.99, 0.25, 0.18), 240);
          }
        });
      });
    }
  }, [finalDataReceived, soundEnabled, addLog]);

  useEffect(() => {
    randomize(true);
  }, [n]);

  const randomize = (silent = false) => {
    const newData = Array.from({ length: n }, (_, i) => i + 1)
      .sort(() => Math.random() - 0.5);
    setData(newData);
    setStatus('idle');
    if (!silent) addLog("EVENT: RANDOMIZE_CLICKED");
  };

  const stopSort = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setLoading(false);
    setStatus('idle');
    setFinalDataReceived(false);
    lastPlayedIndexRef.current = -1;
    addLog("EVENT: STOP_CLICKED");
    randomize(true);
  };

  const startServerSort = async () => {
    if (data.length === 0) return;
    if (loading) {
      stopSort();
      return;
    }

    setLoading(true);
    setStatus('computing');
    setFinalDataReceived(false);
    lastPlayedIndexRef.current = -1;
    addLog("EVENT: RENDER_SORT_CLICKED");
    addLog("STATUS: SORTING_STARTED...");

    abortControllerRef.current = new AbortController();

    try {
      const response = await fetch('/api/sort', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data, updateAfterSwaps }),
        signal: abortControllerRef.current.signal,
      });

      if (!response.body) return;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const jsonStr = line.replace('data: ', '').trim();
            if (!jsonStr) continue;
            try {
              const parsed = JSON.parse(jsonStr);
              if (parsed.done || parsed.isFinal) {
                setFinalDataReceived(true);
              } else if (parsed.currentData) {
                setData(parsed.currentData);
              }
            } catch (err) {
              console.error("Parse error:", err);
            }
          }
        }
      }
      if (status === 'computing') setFinalDataReceived(true);
    } catch (error: any) {
      if (error.name !== 'AbortError') console.error("Streaming Error:", error);
      setStatus('idle');
      setLoading(false);
    } finally {
      abortControllerRef.current = null;
    }
  };

  return (
    <div className="flex flex-col items-center gap-8 w-full max-w-5xl font-mono p-4">
      <style jsx global>{`
        .hacker-scroll::-webkit-scrollbar { width: 4px; }
        .hacker-scroll::-webkit-scrollbar-track { background: #09090b; }
        .hacker-scroll::-webkit-scrollbar-thumb { 
          background: #22c55e; 
          box-shadow: 0 0 10px #22c55e;
          border-radius: 10px;
        }
        .hacker-scroll { scrollbar-width: thin; scrollbar-color: #22c55e #09090b; }
      `}</style>

      <div className="relative w-full aspect-video bg-black border-2 border-zinc-800 rounded-2xl overflow-hidden shadow-[0_0_50px_rgba(0,0,0,0.3)]">
        <canvas ref={canvasRef} width={1200} height={600} className="w-full h-full object-cover" />
        {status === 'finished' && (
          <div className="absolute top-6 right-6 bg-green-500 text-black px-6 py-2 rounded-full font-black text-sm animate-bounce shadow-xl">
            COMPUTATION COMPLETE
          </div>
        )}
        <button
          onClick={() => { if (!soundEnabled) initAudio(); setSoundEnabled(!soundEnabled); }}
          className="absolute top-6 left-6 bg-zinc-900/90 hover:bg-zinc-800/90 border border-white/10 text-white px-4 py-2 rounded-full font-bold text-xs transition-all backdrop-blur-sm"
        >
          {soundEnabled ? 'SOUND ON' : 'SOUND OFF'}
        </button>
      </div>

      <div className="w-full bg-zinc-900/80 border border-white/5 backdrop-blur-md p-8 rounded-3xl grid grid-cols-1 md:grid-cols-2 gap-10">
        <div className="space-y-6 flex flex-col justify-center">
          
          {/* Array Magnitude Slider */}
          <div className="space-y-4">
            <div className="flex justify-between items-end">
              <span className="text-zinc-500 text-xs font-bold uppercase tracking-wider">Array Magnitude</span>
              <span className="text-blue-400 text-xl font-bold">{n.toLocaleString()}</span>
            </div>
            <input 
              type="range" min="4000" max="20000" step="1000" value={n} disabled={loading}
              onChange={(e) => setN(Number(e.target.value))}
              className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-blue-500 disabled:opacity-30"
            />
          </div>

          {/* Dynamic Update After Swaps Slider */}
          <div className="space-y-4">
            <div className="flex justify-between items-end">
              <span className="text-zinc-500 text-xs font-bold uppercase tracking-wider">Update After Swaps</span>
              <div className="text-right">
                <span className="text-green-400 text-xl font-bold block">{updateAfterSwaps.toLocaleString()}</span>
                <span className="text-[10px] text-zinc-600 font-bold uppercase tracking-tighter">MAX (90%): {maxAllowableSwaps.toLocaleString()}</span>
              </div>
            </div>
            <input 
              type="range" 
              min="1" 
              max={maxAllowableSwaps} 
              step="1" 
              value={updateAfterSwaps} 
              disabled={loading}
              onChange={(e) => setUpdateAfterSwaps(Number(e.target.value))}
              className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-green-500 disabled:opacity-30"
            />
          </div>
          <p className="text-[10px] text-zinc-600 uppercase italic">* Bubble Sort complexity: O(n²)</p>
        </div>

        <div className="flex flex-col gap-4">
          <div className="hacker-scroll h-44 w-full bg-black border border-green-900/30 rounded-xl font-mono shadow-inner relative">
            <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.1)_50%)] bg-[length:100%_4px] z-10" />
            <div className="sticky top-0 z-20 bg-black px-4 pt-4">
              <div className="text-green-900 text-[0.9rem] mb-2 border-b border-green-900/20 pb-1 flex justify-between uppercase tracking-widest">
                <span>Console_Output</span>
                <span className="animate-pulse">Live</span>
              </div>
            </div>
            <div className="relative z-0 px-4 pb-4 overflow-y-auto h-[calc(11rem-3rem)]">
              {logs.map((log, i) => (
                <div key={i} className="mb-1 flex gap-2 text-[11px] leading-tight">
                  <span className="text-green-900 shrink-0">[{log.time}]</span>
                  <span className="text-green-500 drop-shadow-[0_0_2px_rgba(34,197,94,0.4)]">
                    {log.msg}
                  </span>
                </div>
              ))}
              <div ref={terminalEndRef} />
            </div>
          </div>

          <div className="flex gap-4">
            <button 
              onClick={() => randomize()} disabled={loading}
              className="flex-1 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-white py-4 rounded-xl font-bold transition-all transform active:scale-95 border border-white/5"
            >
              RANDOMIZE
            </button>
            <button 
              onClick={startServerSort} disabled={data.length === 0}
              className={`flex-1 ${loading ? 'bg-red-600 hover:bg-red-500' : 'bg-blue-600 hover:bg-blue-500'} disabled:bg-zinc-800 text-white py-4 rounded-xl font-bold transition-all shadow-lg transform active:scale-95`}
            >
              {loading ? "STOP & RANDOMIZE" : "RENDER SORT"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}