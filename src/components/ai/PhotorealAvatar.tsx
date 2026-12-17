"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import Image from "next/image";
import { sampleVisemes, type SpeechPlayback, type Viseme } from "@/lib/avatar/lipSync";
import styles from "./PhotorealAvatar.module.css";

interface FrameManifest {
  ready: boolean;
  width: number;
  height: number;
  poses: Partial<Record<Viseme, string>>;
  blink?: string;
  eyesRegion?: { x: number; y: number; width: number; height: number };
}
interface Frames { manifest: FrameManifest; images: Partial<Record<Viseme | "blink", HTMLImageElement>> }
const ROOT = "/avatars/ava-real-frames/";
const REQUIRED_POSES: Viseme[] = ["sil", "PP", "FF", "TH", "DD", "kk", "CH", "SS", "nn", "RR", "aa", "E", "I", "O", "U"];
export type PortraitAnimationStatus = "loading" | "ready" | "unavailable";

export default function PhotorealAvatar({ isSpeaking, speechPlayback, language, onAnimationStatusChange }: {
  isSpeaking: boolean;
  speechPlayback: RefObject<SpeechPlayback | null>;
  language: "de" | "en";
  onAnimationStatusChange?: (status: PortraitAnimationStatus) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [frames, setFrames] = useState<Frames | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    let active = true;
    const loadImage = async (file: string) => {
      if (!/^[a-zA-Z0-9_-]+\.(webp|jpg|png)$/.test(file)) throw new Error("Invalid local portrait frame");
      const image = new window.Image();
      image.src = ROOT + file;
      await image.decode();
      return image;
    };
    void (async () => {
      const response = await fetch(ROOT + "manifest.json", { signal: abort.signal, cache: "no-store" });
      if (!response.ok) throw new Error("Portrait animation unavailable");
      const manifest = await response.json() as FrameManifest;
      if (manifest.ready !== true || !Number.isInteger(manifest.width) || !Number.isInteger(manifest.height) || manifest.width < 1 || manifest.height < 1 || manifest.width > 4096 || manifest.height > 4096 || REQUIRED_POSES.some(name => !manifest.poses?.[name])) throw new Error("Incomplete portrait animation");
      const entries = await Promise.all(Object.entries(manifest.poses).map(async ([name, file]) => [name, await loadImage(file)] as const));
      if (manifest.blink) entries.push(["blink", await loadImage(manifest.blink)]);
      if (entries.some(([, image]) => image.naturalWidth !== manifest.width || image.naturalHeight !== manifest.height)) throw new Error("Portrait frame sizes differ");
      if (!active) return;
      setFrames({ manifest, images: Object.fromEntries(entries) });
      onAnimationStatusChange?.("ready");
    })().catch(() => { if (active) onAnimationStatusChange?.("unavailable"); });
    return () => { active = false; abort.abort(); };
  }, [onAnimationStatusChange]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !frames) return;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return;
    const { manifest, images } = frames;
    const width = Math.min(manifest.width, 1080), height = Math.round(width * manifest.height / manifest.width);
    canvas.width = width; canvas.height = height;
    let animation = 0, lastPaint = -Infinity, lastSignature = "", blinkAt = performance.now() + 2800;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const draw = (time: number) => {
      if (!document.hidden && time - lastPaint >= 1000 / 30) {
        lastPaint = time;
        const playback = isSpeaking ? speechPlayback.current : null;
        const weights = playback ? sampleVisemes(playback.phonemes, playback.currentTime()) : { sil: 1 };
        if (time > blinkAt + 180) blinkAt = time + 2600 + Math.random() * 2600;
        const blink = !reduced.matches && time >= blinkAt ? Math.max(0, Math.sin((time - blinkAt) / 180 * Math.PI)) : 0;
        const signature = JSON.stringify(weights) + Math.round(blink * 100);
        if (signature !== lastSignature) {
          lastSignature = signature;
          context.globalAlpha = 1;
          const visible = Object.entries(weights).filter(([, weight]) => weight && weight > 0);
          let accumulated = 0;
          for (const [name, weight] of visible) {
            const image = images[name as Viseme] ?? images.sil!;
            accumulated += weight!;
            context.globalAlpha = weight! / accumulated;
            context.drawImage(image, 0, 0, width, height);
          }
          if (blink && images.blink && manifest.eyesRegion) {
            const region = manifest.eyesRegion;
            const sx = region.x * manifest.width, sy = region.y * manifest.height;
            const sw = region.width * manifest.width, sh = region.height * manifest.height;
            context.globalAlpha = blink;
            context.drawImage(images.blink, sx, sy, sw, sh, region.x * width, region.y * height, region.width * width, region.height * height);
          }
          context.globalAlpha = 1;
        }
      }
      animation = requestAnimationFrame(draw);
    };
    animation = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animation);
  }, [frames, isSpeaking, speechPlayback]);

  return <div style={{ position: "absolute", inset: 0 }} role="img" aria-label={language === "de" ? "AVA, neu entworfenes fotorealistisches Portrait einer fiktiven erwachsenen Person" : "AVA, an original photorealistic portrait of a fictional adult"}>
    <Image src="/avatars/ava-real.jpg" alt="" fill sizes="(max-width: 780px) 100vw, 50vw" priority className={styles.portrait} />
    {frames && <canvas ref={canvasRef} aria-hidden="true" className={styles.portrait} />}
  </div>;
}
