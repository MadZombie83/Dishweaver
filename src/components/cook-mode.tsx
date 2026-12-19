"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, ExternalLink, Timer, X } from "lucide-react";
import { LocalCookbook, native } from "@/lib/local-store";
import { clock, stepTimer } from "@/lib/timer";

export function CookMode({ steps, ingredients, sourceUrl, onExit, onFinish }: { steps: string[]; ingredients: string[]; sourceUrl?: string; onExit: () => void; onFinish: () => void }) {
  const [step, setStep] = useState(0);
  const [timer, setTimer] = useState<{ endsAt: number; label: string } | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [finished, setFinished] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  // The screen must stay lit while hands are busy; this is released on exit or close.
  useEffect(() => {
    if (!native) return;
    void LocalCookbook.setAwake({ on: true }).catch(() => {});
    return () => { void LocalCookbook.setAwake({ on: false }).catch(() => {}); };
  }, []);
  useEffect(() => () => { void audio.current?.close().catch(() => {}); audio.current = null; }, []);
  useEffect(() => {
    if (!timer) return;
    const tick = () => {
      const left = timer.endsAt - Date.now();
      setRemaining(Math.max(0, left));
      if (left <= 0) { setTimer(null); setFinished(true); playAlarm(); }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [timer]);

  /** Playback is only allowed after a tap, so the context is opened and unlocked when the timer starts. */
  function unlockAudio() {
    try {
      if (!audio.current || audio.current.state === "closed") audio.current = new AudioContext();
      const context = audio.current;
      void context.resume();
      const silent = context.createBuffer(1, 1, context.sampleRate);
      const source = context.createBufferSource();
      source.buffer = silent;
      source.connect(context.destination);
      source.start(0);
    } catch { audio.current = null; }
  }
  function playAlarm() {
    const context = audio.current;
    try {
      if (context && context.state !== "closed") {
        void context.resume();
        const gain = context.createGain();
        gain.gain.value = 0.18;
        gain.connect(context.destination);
        for (let index = 0; index < 3; index++) {
          const tone = context.createOscillator();
          tone.type = "sine";
          tone.frequency.value = 880;
          tone.connect(gain);
          tone.start(context.currentTime + 0.05 + index * 0.55);
          tone.stop(context.currentTime + 0.05 + index * 0.55 + 0.3);
        }
      }
    } catch { /* A silent device still shows that the timer finished. */ }
    try { navigator.vibrate?.([220, 120, 220, 120, 420]); } catch { /* Vibration is optional. */ }
  }

  const last = step >= steps.length - 1;
  const duration = stepTimer(steps[step] || "");
  return <div className="cook-mode">
    <div className="cook-head">
      <p className="eyebrow">Step {step + 1} of {steps.length}</p>
      <div className="cook-head-actions">
        {sourceUrl && <a className="text-button cook-source" href={sourceUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />Original post</a>}
        <button className="text-button" type="button" onClick={onExit}><X size={16} />Exit cook mode</button>
      </div>
    </div>
    <div className="cook-progress" aria-hidden="true"><span style={{ width: `${((step + 1) / steps.length) * 100}%` }} /></div>
    <p className="cook-step" aria-live="polite">{steps[step]}</p>
    <div className="cook-timer">
      {timer ? <><span className="cook-timer-clock" role="timer">{clock(remaining)}</span><span className="cook-timer-note">{timer.label} timer</span><button className="text-button" type="button" onClick={() => setTimer(null)}>Stop timer</button></>
        : finished ? <><span className="cook-timer-done" role="status">Timer finished</span><button className="secondary-button" type="button" onClick={() => setFinished(false)}>Dismiss</button></>
        : duration ? <button className="secondary-button" type="button" onClick={() => { unlockAudio(); setFinished(false); setRemaining(duration.ms); setTimer({ endsAt: Date.now() + duration.ms, label: duration.label }); }}><Timer size={16} />Start {duration.label} timer</button>
        : null}
    </div>
    <details className="cook-ingredients"><summary>Ingredients</summary><ul className="ingredient-list">{ingredients.map((line, index) => <li key={index}><span>{line}</span></li>)}</ul></details>
    <div className="cook-actions">
      <button className="secondary-button" type="button" disabled={step === 0} onClick={() => setStep(value => Math.max(0, value - 1))}><ChevronLeft size={18} />Back</button>
      {last ? <button className="primary-button" type="button" onClick={onFinish}><Check size={18} />Finish</button> : <button className="primary-button" type="button" onClick={() => setStep(value => Math.min(steps.length - 1, value + 1))}>Next step<ChevronRight size={18} /></button>}
    </div>
  </div>;
}
