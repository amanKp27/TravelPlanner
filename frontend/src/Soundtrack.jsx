import {createContext, useContext, useEffect, useRef, useState} from "react";
import {Music2, Volume2, VolumeX} from "lucide-react";

const Scene = createContext(null);
const Playback = createContext(null);

export function DestinationMusic({active, id, label}) {
  const select = useContext(Scene);
  useEffect(() => {
    if (active) select({id, label});
  }, [active, id, label, select]);
  return null;
}

// One audio graph per listening session, independent of route and account changes.
export function Soundtrack({children}) {
  const [scene, select] = useState({id:"amalfi", label:"Positano, Italy"});
  const [enabled, setEnabled] = useState(false);
  const [failed, setFailed] = useState(false);
  const context = useRef(null);
  const tracks = useRef(new Map());
  const current = useRef(null);
  const offsets = useRef(new Map());

  function toggle() {
    setFailed(false);
    if (enabled) {
      setEnabled(false);
      return;
    }
    try {
      context.current ??= new AudioContext();
      context.current.resume().catch(() => {
        setFailed(true);
        setEnabled(false);
      });
      setEnabled(true);
    } catch {
      setFailed(true);
    }
  }

  useEffect(() => () => { context.current?.close(); }, []);
  useEffect(() => {
    const ctx = context.current;
    if (!ctx) return;
    const controller = new AbortController();
    const {signal} = controller;
    function fadeOut(duration) {
      const previous = current.current;
      if (!previous) return;
      const now = ctx.currentTime;
      const volume = previous.gain.gain;
      const level = volume.value;
      volume.cancelScheduledValues(now);
      volume.setValueAtTime(level, now);
      volume.linearRampToValueAtTime(0, now + duration);
      previous.source.stop(now + duration);
      offsets.current.set(previous.id, (now - previous.started) % previous.source.buffer.duration);
      current.current = null;
    }
    async function play() {
      if (!enabled) return fadeOut(0.12);
      if (current.current?.id === scene.id) return;
      let buffer = tracks.current.get(scene.id);
      if (!buffer) {
        const res = await fetch("/music/" + scene.id + ".mp3", {signal});
        if (!res.ok) throw new Error("Music unavailable");
        buffer = await ctx.decodeAudioData(await res.arrayBuffer());
        if (signal.aborted) return;
        tracks.current.set(scene.id, buffer);
      }
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain).connect(ctx.destination);
      const now = ctx.currentTime;
      const duration = current.current ? 1.2 : 0.35;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.38, now + duration);
      const offset = offsets.current.get(scene.id) ?? 0;
      source.start(now, offset);
      fadeOut(duration);
      current.current = {id:scene.id, source, gain, started:now-offset};
    }
    play().catch(() => {
      if (signal.aborted) return;
      setFailed(true);
      setEnabled(false);
    });
    return () => controller.abort();
  }, [enabled, scene.id]);

  return <Scene.Provider value={select}>
    <Playback.Provider value={{enabled, failed, toggle, label:scene.label}}>
      {children}
    </Playback.Provider>
  </Scene.Provider>;
}

export function MusicButton() {
  const {enabled, failed, toggle, label} = useContext(Playback);
  const Icon = failed ? VolumeX : enabled ? Volume2 : Music2;
  const title = (failed ? "Music unavailable. Retry" : enabled ? "Turn off music" : "Play music") + " · " + label;
  return <button type="button" className="icon-btn music-toggle" title={title}
    aria-label={title} aria-pressed={enabled} onClick={toggle}><Icon size={19}/></button>;
}
