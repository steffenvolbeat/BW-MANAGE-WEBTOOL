"use client";

import { Component, memo, Suspense, useCallback, useEffect, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Environment, Lightformer, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import CustomAvatarModel from "./CustomAvatarModel";
import styles from "./AvatarScene.module.css";
import type { SpeechPlayback } from "@/lib/avatar/lipSync";

export type AvatarEmotion = "neutral" | "happy" | "thinking" | "greeting";
export type AvatarVariant = "ava" | "noah" | "mira";

const MODELS: Record<AvatarVariant, string> = {
  ava: "/avatars/ava.glb",
  noah: "/avatars/noah.glb",
  mira: "/avatars/mira.glb",
};

function PortraitPlaceholder({ loading = false, onRetry, language = "de" }: { loading?: boolean; onRetry?: () => void; language?: "de" | "en" }) {
  const german = language === "de";
  return (
    <div role="status" className={styles.placeholder}>
      <div>
        <div aria-hidden="true" className={styles.monogram}>A</div>
        <p className={styles.title}>{loading ? (german ? "Das Portrait wird vorbereitet …" : "Preparing your portrait …") : (german ? "Dein Gespräch ist weiterhin bereit." : "Your conversation is still ready.")}</p>
        {!loading && <p className={styles.description}>{german ? "Das 3D-Portrait konnte nicht geladen werden. Du kannst weiter schreiben oder das Portrait erneut laden." : "The 3D portrait could not be loaded. You can keep chatting or try loading the portrait again."}</p>}
        {onRetry && <button type="button" onClick={onRetry} className={styles.retry}>{german ? "Portrait erneut laden" : "Reload portrait"}</button>}
      </div>
    </div>
  );
}

export class AvatarErrorBoundary extends Component<{ children: ReactNode; onRetry?: () => void; language?: "de" | "en" }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(error: Error) { console.warn("[AVA] Portrait konnte nicht geladen werden:", error.message); }
  render() {
    return this.state.hasError
      ? <PortraitPlaceholder language={this.props.language} onRetry={() => { this.setState({ hasError: false }); this.props.onRetry?.(); }} />
      : this.props.children;
  }
}

function subscribeActivity(callback: () => void) {
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener("change", callback);
  document.addEventListener("visibilitychange", callback);
  return () => { media.removeEventListener("change", callback); document.removeEventListener("visibilitychange", callback); };
}
function readActivity() { return !document.hidden && !window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
function readVisibility() { return !document.hidden; }

function supportsWebGL2() {
  if (typeof document === "undefined") return false;
  try {
    const context = document.createElement("canvas").getContext("webgl2");
    if (!context) return false;
    context.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch { return false; }
}

function ContextEvents({ onChange }: { onChange: (lost: boolean) => void }) {
  const { gl } = useThree();
  useEffect(() => {
    const canvas = gl.domElement;
    const lost = (event: Event) => { event.preventDefault(); onChange(true); };
    const restored = () => onChange(false);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
    };
  }, [gl, onChange]);
  return null;
}

// Keep the softbox children stable: Environment captures its cubemap again whenever
// children change. Audio amplitude updates must only update the avatar, not the studio.
const StudioLighting = memo(function StudioLighting() {
  return <>
    <ambientLight intensity={0.35} />
    <hemisphereLight args={["#e5ebff", "#292438", 0.65]} />
    <directionalLight position={[-2, 3, 4]} intensity={2.5} color="#fff1e5" />
    <directionalLight position={[3, 2, 1]} intensity={0.85} color="#cadfff" />
    <directionalLight position={[0, 3, -2]} intensity={2.2} color="#b7d9ea" />
    <Environment resolution={128} frames={1}>
      <Lightformer form="rect" intensity={2.5} position={[-3, 3, 4]} scale={[3, 5, 1]} target={[0, 1, 0]} />
      <Lightformer form="rect" intensity={1.4} color="#c3d9ff" position={[3, 2, 2]} scale={[2, 4, 1]} target={[0, 1, 0]} />
      <Lightformer form="rect" intensity={2} color="#d8cfff" position={[0, 3, -3]} scale={[3, 3, 1]} target={[0, 1, 0]} />
    </Environment>
  </>;
});

interface AvatarSceneProps {
  isSpeaking: boolean;
  emotion?: AvatarEmotion;
  speechPlayback?: RefObject<SpeechPlayback | null>;
  className?: string;
  avatarUrl?: string;
  customGlbUrl?: string;
  avatarVariant?: AvatarVariant;
  language?: "de" | "en";
}

export default function AvatarScene({ isSpeaking, emotion = "neutral", speechPlayback, className = "", avatarUrl, customGlbUrl, avatarVariant = "ava", language = "de" }: AvatarSceneProps) {
  const [generation, setGeneration] = useState(0);
  const [supports3D] = useState(supportsWebGL2);
  const [readyUrl, setReadyUrl] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [lightingGeneration, setLightingGeneration] = useState(0);
  const animate = useSyncExternalStore(subscribeActivity, readActivity, () => false);
  const visible = useSyncExternalStore(subscribeActivity, readVisibility, () => true);
  const url = customGlbUrl || avatarUrl || MODELS[avatarVariant];
  const modelUrl = generation && !url.startsWith("blob:") ? `${url}${url.includes("?") ? "&" : "?"}portraitRetry=${generation}` : url;
  const handleLoaded = useCallback(() => setReadyUrl(modelUrl), [modelUrl]);
  const handleContextChange = useCallback((lost: boolean) => {
    setContextLost(lost);
    if (!lost) setLightingGeneration(value => value + 1);
  }, []);
  const retry = () => {
    useGLTF.clear(modelUrl);
    setContextLost(false);
    setGeneration(n => n + 1);
  };

  return (
    <div className={className} role="group" aria-label={`${avatarVariant === "noah" ? "Noah" : avatarVariant === "mira" ? "Mira" : "AVA"}, ${language === "de" ? "animiertes 3D-Portrait" : "animated 3D portrait"}`} style={{ position: "relative", height: "100%", minHeight: 260, isolation: "isolate" }}>
      <div aria-hidden="true" style={{ position: "absolute", inset: "12% 8% 0", zIndex: -1, borderRadius: "50%", background: "radial-gradient(ellipse at 50% 45%, #6a8c9940 0%, #7f78ab18 45%, transparent 72%)", pointerEvents: "none" }} />
      {!supports3D ? <PortraitPlaceholder language={language} /> : <AvatarErrorBoundary key={`${url}-${generation}`} onRetry={retry} language={language}>
        {(readyUrl !== modelUrl || contextLost) && <div style={{ position: "absolute", inset: 0, zIndex: 2, background: contextLost ? "#10192ae6" : "transparent", pointerEvents: contextLost ? "auto" : "none" }}><PortraitPlaceholder language={language} loading={!contextLost} onRetry={contextLost ? retry : undefined} /></div>}
        <Canvas key={generation} dpr={[1, 1.5]} frameloop={visible && (animate || isSpeaking) ? "always" : "demand"}
          camera={{ position: [0, 1.55, 2.2], fov: 30, near: 0.01, far: 40 }}
          gl={{ alpha: true, antialias: true, powerPreference: "low-power", toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
          fallback={<PortraitPlaceholder language={language} />} style={{ background: "transparent", touchAction: "pan-y", opacity: readyUrl === modelUrl ? 1 : 0, transition: "opacity .45s ease" }}>
          <ContextEvents onChange={handleContextChange} />
          <StudioLighting key={lightingGeneration} />
          <Suspense fallback={null}>
            <CustomAvatarModel key={modelUrl} url={modelUrl} isSpeaking={isSpeaking} emotion={emotion} speechPlayback={speechPlayback} animate={animate} onLoaded={handleLoaded} />
          </Suspense>
        </Canvas>
      </AvatarErrorBoundary>}
    </div>
  );
}
