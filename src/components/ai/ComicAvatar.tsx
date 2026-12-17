"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import Image from "next/image";
import { sampleVisemes, type SpeechPlayback, type Viseme } from "@/lib/avatar/lipSync";
import { buildSpeechGesturePlan, sampleGestureMotion, blendGestureMotion, type ArmMotion, type GestureMotion, type GestureState } from "@/lib/avatar/gestureMotion";
import { COMIC_RIG as RIG, type ArmRegistration, type Point, type SpriteRect } from "@/lib/avatar/comicRig";
import type { PortraitAnimationStatus } from "./PhotorealAvatar";
import styles from "./ComicAvatar.module.css";

interface Region { x: number; y: number; width: number; height: number }
interface FaceManifest {
  ready: boolean;
  width: number; height: number;
  poses: Partial<Record<Viseme, string>>;
  blink?: string; mouthRegion: Region; eyesRegion: Region;
}
interface RigAssets {
  atlas: HTMLImageElement; head: HTMLImageElement;
  manifest: FaceManifest | null;
  faces: Partial<Record<Viseme | "blink", HTMLImageElement>>;
}
const ROOT = "/avatars/ava-comic/";
const VISEMES: Viseme[] = ["sil", "PP", "FF", "TH", "DD", "kk", "CH", "SS", "nn", "RR", "aa", "E", "I", "O", "U"];

function validRegion(region: Region | undefined) {
  return region && [region.x, region.y, region.width, region.height].every(Number.isFinite)
    && region.x >= 0 && region.y >= 0 && region.width > 0 && region.height > 0
    && region.x + region.width <= 1 && region.y + region.height <= 1;
}
function drawSprite(context: CanvasRenderingContext2D, atlas: HTMLImageElement, source: SpriteRect, pivot: Point, scale: number) {
  context.drawImage(atlas, source.x, source.y, source.width, source.height,
    (source.x - pivot.x) * scale, (source.y - pivot.y) * scale, source.width * scale, source.height * scale);
}
function drawArm(context: CanvasRenderingContext2D, atlas: HTMLImageElement, rig: ArmRegistration, motion: ArmMotion, shoulder: number, foreground: boolean) {
  const scale = RIG.armScale;
  context.save();
  context.translate(rig.attachment.x, rig.attachment.y + shoulder * 18);
  context.rotate(motion.upperArm + shoulder);
  if (!foreground) {
    context.save(); context.beginPath();
    context.rect((rig.upper.x - rig.shoulder.x) * scale, (rig.upper.y - rig.shoulder.y) * scale, rig.upper.width * scale, (rig.elbow.y - rig.upper.y) * scale);
    context.ellipse((rig.elbow.x - rig.shoulder.x) * scale, (rig.elbow.y - rig.shoulder.y) * scale, 60 * scale, 60 * scale, 0, 0, Math.PI * 2);
    context.clip(); drawSprite(context, atlas, rig.upper, rig.shoulder, scale); context.restore();
  }
  context.translate((rig.elbow.x - rig.shoulder.x) * scale, (rig.elbow.y - rig.shoulder.y) * scale);
  if (foreground) {
    // A round overlap keeps the elbow connected when the forearm bends.
    context.save(); context.beginPath(); context.ellipse(0, 0, 58 * scale, 58 * scale, 0, 0, Math.PI * 2); context.clip();
    drawSprite(context, atlas, { x: rig.elbow.x - 64, y: rig.elbow.y - 64, width: 128, height: 128 }, rig.elbow, scale);
    context.restore();
  }
  context.rotate(motion.forearm);
  if (foreground) {
    context.save(); context.beginPath();
    context.rect((rig.forearm.x - rig.elbow.x) * scale, 0, rig.forearm.width * scale, (rig.forearm.y + rig.forearm.height - rig.elbow.y) * scale);
    context.ellipse(0, 0, 58 * scale, 58 * scale, 0, 0, Math.PI * 2);
    context.clip(); drawSprite(context, atlas, rig.forearm, rig.elbow, scale); context.restore();
  }
  context.translate((rig.wrist.x - rig.elbow.x) * scale, (rig.wrist.y - rig.elbow.y) * scale);
  context.rotate(motion.wrist);
  if (foreground) drawSprite(context, atlas, rig.hand, rig.wrist, scale);
  context.restore();
}
function drawHead(context: CanvasRenderingContext2D, assets: RigAssets, motion: GestureMotion, playback: SpeechPlayback | null) {
  const head = assets.faces.sil ?? assets.head;
  const width = head.naturalWidth, height = head.naturalHeight;
  context.save();
  context.translate(RIG.headPosition.x + motion.head.turn * 5, RIG.headPosition.y + motion.head.nod * 12);
  context.rotate(motion.head.rotation);
  context.scale(RIG.headScale * (1 - Math.abs(motion.head.turn) * .025), RIG.headScale * (1 - motion.head.nod * .025));
  context.translate(-RIG.headPivot.x, -RIG.headPivot.y);
  // The neck meets the torso at its collarbone; long hair remains in front.
  context.beginPath(); context.moveTo(0, 0); context.lineTo(width, 0); context.lineTo(width, height);
  context.lineTo(width * .73, height); context.lineTo(width * .73, height * .855);
  context.lineTo(width * .42, height * .855); context.lineTo(width * .42, height); context.lineTo(0, height); context.closePath(); context.clip();
  context.drawImage(head, 0, 0);
  const manifest = assets.manifest;
  if (manifest) {
    const weights = playback ? sampleVisemes(playback.phonemes, playback.currentTime()) : { sil: 1 };
    const mouth = manifest.mouthRegion;
    context.save(); context.beginPath(); context.rect(mouth.x * width, mouth.y * height, mouth.width * width, mouth.height * height); context.clip();
    let total = 0;
    for (const [name, weight] of Object.entries(weights)) {
      if (!weight) continue;
      total += weight; context.globalAlpha = weight / total;
      context.drawImage(assets.faces[name as Viseme] ?? head, 0, 0);
    }
    context.restore();
    if (motion.blink && assets.faces.blink) {
      const eyes = manifest.eyesRegion;
      context.save(); context.beginPath(); context.rect(eyes.x * width, eyes.y * height, eyes.width * width, eyes.height * height); context.clip();
      context.globalAlpha = motion.blink; context.drawImage(assets.faces.blink, 0, 0); context.restore();
    }
  }
  context.restore();
}

export default function ComicAvatar({ state, speechPlayback, language, greetingKey, onAnimationStatusChange }: {
  state: GestureState;
  speechPlayback: RefObject<SpeechPlayback | null>;
  language: "de" | "en";
  greetingKey?: number;
  onAnimationStatusChange?: (status: PortraitAnimationStatus) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({ state, greetingKey });
  const [assets, setAssets] = useState<RigAssets | null>(null);
  useEffect(() => { stateRef.current = { state, greetingKey }; }, [state, greetingKey]);
  useEffect(() => {
    const abort = new AbortController(); let active = true;
    const image = async (file: string) => { const result = new window.Image(); result.src = ROOT + file; await result.decode(); return result; };
    void (async () => {
      const [atlas, head] = await Promise.all([image("body-atlas.png"), image("head-source.png")]);
      if (atlas.naturalWidth !== 1254 || atlas.naturalHeight !== 1254 || head.naturalWidth !== 1254 || head.naturalHeight !== 1254) throw new Error("Comic rig registration differs");
      let manifest: FaceManifest | null = null;
      let faces: RigAssets["faces"] = {};
      try {
        const response = await fetch(ROOT + "face/manifest.json", { signal: abort.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Face animation unavailable");
        const candidate = await response.json() as FaceManifest;
        if (!candidate.ready || candidate.width !== head.naturalWidth || candidate.height !== head.naturalHeight
          || !validRegion(candidate.mouthRegion) || !validRegion(candidate.eyesRegion)
          || VISEMES.some(name => !/^[a-zA-Z0-9_-]+\.webp$/.test(candidate.poses?.[name] ?? ""))) throw new Error("Invalid comic face registration");
        const pairs = await Promise.all(VISEMES.map(async name => [name, await image("face/" + candidate.poses[name]!)] as const));
        if (candidate.blink && /^[a-zA-Z0-9_-]+\.webp$/.test(candidate.blink)) faces.blink = await image("face/" + candidate.blink);
        faces = { ...faces, ...Object.fromEntries(pairs) };
        if (Object.values(faces).some(frame => frame.naturalWidth !== candidate.width || frame.naturalHeight !== candidate.height)) throw new Error("Comic face sizes differ");
        manifest = candidate;
      } catch { /* Body gestures remain available if facial frames are missing. */ }
      if (!active) return;
      setAssets({ atlas, head, manifest, faces });
      onAnimationStatusChange?.(manifest ? "ready" : "unavailable");
    })().catch(() => { if (active) onAnimationStatusChange?.("unavailable"); });
    return () => { active = false; abort.abort(); };
  }, [onAnimationStatusChange]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !assets) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    canvas.width = RIG.width; canvas.height = RIG.height;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const born = performance.now(); let changedAt = born, lastPaint = -Infinity, animation = 0;
    let previousState = stateRef.current.state, previousKey = stateRef.current.greetingKey;
    let current = sampleGestureMotion({ state: previousState, elapsedSeconds: 0 });
    let from = current, previousPhonemes: SpeechPlayback["phonemes"] | undefined;
    let speechPlan = buildSpeechGesturePlan([]);
    const draw = (now: number) => {
      if (!document.hidden && now - lastPaint >= 1000 / 30) {
        lastPaint = now;
        const input = stateRef.current;
        if (input.state !== previousState || input.greetingKey !== previousKey) {
          from = current; changedAt = now; previousState = input.state; previousKey = input.greetingKey;
        }
        const playback = input.state === "speaking" ? speechPlayback.current : null;
        if (playback?.phonemes !== previousPhonemes) {
          previousPhonemes = playback?.phonemes;
          speechPlan = buildSpeechGesturePlan(playback?.phonemes ?? []);
        }
        const target = sampleGestureMotion({ state: input.state, elapsedSeconds: (now - born) / 1000,
          stateElapsedSeconds: (now - changedAt) / 1000, speechAudioTime: playback?.currentTime(),
          speechPlan: playback ? speechPlan : undefined, reducedMotion: reduced.matches });
        current = reduced.matches ? target : blendGestureMotion(from, target, Math.min(1, (now - changedAt) / 350));
        canvas.dataset.avatarState = input.state; canvas.dataset.avatarGesture = current.gesture;
        context.clearRect(0, 0, RIG.width, RIG.height);
        context.save(); context.translate(RIG.originOffset, 0); context.translate(RIG.torsoPivot.x, RIG.torsoPivot.y); context.rotate(current.torso.rotation);
        context.scale(1, 1 + current.torso.breath); context.translate(-RIG.torsoPivot.x, -RIG.torsoPivot.y);
        drawArm(context, assets.atlas, RIG.left, current.leftArm, current.shoulders.left, false);
        drawArm(context, assets.atlas, RIG.right, current.rightArm, current.shoulders.right, false);
        context.drawImage(assets.atlas, RIG.torso.x, RIG.torso.y, RIG.torso.width, RIG.torso.height,
          RIG.torsoPosition.x, RIG.torsoPosition.y, RIG.torso.width * RIG.torsoScale, RIG.torso.height * RIG.torsoScale);
        drawHead(context, assets, current, playback);
        drawArm(context, assets.atlas, RIG.left, current.leftArm, current.shoulders.left, true);
        drawArm(context, assets.atlas, RIG.right, current.rightArm, current.shoulders.right, true);
        context.restore();
      }
      animation = requestAnimationFrame(draw);
    };
    animation = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animation);
  }, [assets, speechPlayback]);

  return <div className={styles.root} role="img" aria-label={language === "de" ? "AVA, illustrierter Avatar mit beweglichen Armen, Händen und Gesicht" : "AVA, illustrated avatar with articulated arms, hands and face"}>
    {!assets && <Image src={ROOT + "head-source.png"} alt="" fill sizes="50vw" className={styles.fallback} />}
    <canvas ref={canvasRef} data-avatar-state={state} aria-hidden="true" className={styles.canvas} />
  </div>;
}
