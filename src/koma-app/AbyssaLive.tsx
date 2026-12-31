import { useEffect, useRef, useState } from "react";
import { useUiMotion } from "../shared/ui/motion/UiMotionProvider";
import portrait from "../assets/characters/portraits/abyssa.png";
import "./abyssa-live.css";

type Performance = {
  setState(name: string): void;
  trigger(name: string): void;
  pause(): void;
  destroy(): void;
};

export function AbyssaLive({seal = false, thinking = false, tier = 0}: {seal?: boolean; thinking?: boolean; tier?: number}) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<Performance | null>(null);
  const [ready, setReady] = useState(false);
  const {reduced} = useUiMotion();
  const pose = seal ? "abyss" : thinking ? "sleepy" : tier ? "star_eyes" : "idle";
  useEffect(() => {
    const root = document.querySelector<HTMLMetaElement>('meta[name="abyssa-live"]')?.content;
    if (!root || reduced || !host.current || !window.WebGL2RenderingContext) return;
    const base = new URL(root, document.baseURI);
    const element = host.current;
    const mount = document.createElement("div");
    element.appendChild(mount);
    let disposed = false;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      player.current?.pause();
      player.current?.destroy();
      player.current = null;
      mount.remove();
      setReady(false);
    };
    async function load() {
      const runtime = new URL("runtime/player.js", base).href;
      const motion = new URL("abyssa/motion/abyssa-live.js", base).href;
      const [sdk, performance] = await Promise.all([import(/* @vite-ignore */ runtime), import(/* @vite-ignore */ motion)]);
      if (disposed) return;
      const instance: Performance = await sdk.mountPerformance(mount, {
        work: new URL("abyssa/koma-work.json", base), performance, errorPolicy: "pause",
        maxDpr: 1.5, onError: dispose,
      });
      if (disposed) return instance.destroy();
      player.current = instance;
      setReady(true);
    }
    void load().catch(dispose);
    return dispose;
  }, [reduced]);
  useEffect(() => {
    if (ready) player.current?.setState(pose);
  }, [ready, pose]);

  return <div className="abyssa-live" data-pose={ready ? pose : "still"}>
    {!ready && <img src={portrait} alt="艾比希斯"/>}
    <div ref={host} className="abyssa-live__stage" aria-hidden="true"/>
    {ready && !seal && <button type="button" aria-label="轻触艾比希斯的发梢"
      onClick={() => player.current?.trigger(tier ? "pat_head" : "poke_horn")}/>}
  </div>;
}
