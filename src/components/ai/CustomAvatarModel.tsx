"use client";

import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import * as THREE from "three";
import type { AvatarEmotion } from "./AvatarScene";
import { createBlobAvatarResourceTracker, disposeAvatarSource } from "@/lib/avatar/blobAvatarResources";
import { arkitSpeechWeights, nativeViseme, normalizeMorphName, sampleVisemes, speechMorphNames, type SpeechPlayback, type Viseme } from "@/lib/avatar/lipSync";

export interface CustomAvatarModelProps {
  url: string;
  isSpeaking: boolean;
  emotion: AvatarEmotion;
  speechPlayback?: RefObject<SpeechPlayback | null>;
  animate?: boolean;
  onLoaded?: () => void;
}

type FaceChannel = { mesh: THREE.Mesh; index: number; kind: "blink" | "smile" | "brow" | "native" | "arkit"; name: string; viseme?: Viseme };
const nameKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
const blobAvatarResources = createBlobAvatarResourceTracker(disposeAvatarSource, url => useGLTF.clear(url));

export default function CustomAvatarModel(props: CustomAvatarModelProps) {
  // This shell commits even while GLTF loading suspends, so abandoned imports also expire.
  useLayoutEffect(() => blobAvatarResources.retainUrl(props.url), [props.url]);
  return <Suspense fallback={null}><LoadedAvatarModel {...props} /></Suspense>;
}

/** A shared portrait frame with the original skeleton and PBR materials intact. */
function LoadedAvatarModel({ url, isSpeaking, emotion, speechPlayback, animate = true, onLoaded }: CustomAvatarModelProps) {
  const { scene, animations } = useGLTF(url, false, true);
  useLayoutEffect(() => blobAvatarResources.retainSource(url, scene), [url, scene]);
  const { camera, size, invalidate } = useThree();
  const portrait = useMemo(() => {
    const model = clone(scene);
    const materials: THREE.Material[] = [];
    const meshes: THREE.Mesh[] = [];
    let head: THREE.Bone | undefined;
    let jaw: THREE.Bone | undefined;
    const arms: THREE.Bone[] = [];
    model.traverse(object => {
      if (object instanceof THREE.Bone) {
        const name = nameKey(object.name).replace(/^mixamorig/, "");
        if (name === "head") head = object;
        if (name === "jaw" || name === "lowerjaw") jaw = object;
        if (/^(left|right)(upper)?arm$/.test(name)) arms.push(object);
      }
      if (!(object instanceof THREE.Mesh)) return;
      meshes.push(object);
      const copy = (material: THREE.Material) => { const result = material.clone(); materials.push(result); return result; };
      object.material = Array.isArray(object.material) ? object.material.map(copy) : copy(object.material);
      object.frustumCulled = false;
    });
    model.updateMatrixWorld(true);
    // Give static humanoid exports a relaxed portrait pose, independent of bone axes.
    if (!animations.some(animation => /idle|breathing/i.test(animation.name))) {
      for (const arm of arms) {
        const forearm = arm.children.find(child => child instanceof THREE.Bone);
        if (!forearm || !arm.parent) continue;
        const start = arm.getWorldPosition(new THREE.Vector3());
        const direction = forearm.getWorldPosition(new THREE.Vector3()).sub(start).normalize();
        const desired = new THREE.Vector3(nameKey(arm.name).includes("left") ? 0.15 : -0.15, -1, 0.08).normalize();
        const parentRotation = arm.parent.getWorldQuaternion(new THREE.Quaternion());
        const offset = parentRotation.clone().invert()
          .multiply(new THREE.Quaternion().setFromUnitVectors(direction, desired))
          .multiply(parentRotation);
        arm.quaternion.premultiply(offset);
        model.updateMatrixWorld(true);
      }
    }
    const bounds = new THREE.Box3().setFromObject(model, true);
    const height = bounds.max.y - bounds.min.y;
    if (!Number.isFinite(height) || height < 0.00001) throw new Error("Die GLB-Datei enthält kein darstellbares Modell.");
    const scale = 2 / height;
    const center = bounds.getCenter(new THREE.Vector3());
    const root = new THREE.Group();
    root.scale.setScalar(scale);
    root.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    root.add(model);
    root.updateMatrixWorld(true);
    const headPosition = head?.getWorldPosition(new THREE.Vector3());
    const faceChannels: FaceChannel[] = [];
    for (const mesh of meshes) {
      const dictionary = mesh.morphTargetDictionary;
      if (!dictionary || !mesh.morphTargetInfluences) continue;
      const entries = Object.entries(dictionary);
      const hasNativeVisemes = entries.some(([name]) => { const found = nativeViseme(name); return found && found !== "sil"; });
      for (const [name, index] of entries) {
        const key = nameKey(name);
        const viseme = nativeViseme(name);
        if (viseme) faceChannels.push({ mesh, index, kind: "native", name: key, viseme });
        else if (/^(eyeblink(left|right|l|r)?|blink(l|r|left|right)?|[lr]eyecloseh)$/.test(key)) faceChannels.push({ mesh, index, kind: "blink", name: key });
        else if (/^(mouthsmile(left|right)?|smile|[lr]smilecloseh)$/.test(key)) faceChannels.push({ mesh, index, kind: "smile", name: key });
        else if (/^(browinnerup|browraise(l|r))$/.test(key)) faceChannels.push({ mesh, index, kind: "brow", name: key });
        else if (!hasNativeVisemes && speechMorphNames.has(key)) faceChannels.push({ mesh, index, kind: "arkit", name: key });
      }
    }
    return { root, model, meshes, materials, head, jaw, headRest: head?.quaternion.clone(), jawRest: jaw?.quaternion.clone(), faceChannels, headY: headPosition?.y ?? 1.77 };
  }, [scene, animations]);

  useEffect(() => { onLoaded?.(); }, [portrait, onLoaded]);

  useEffect(() => {
    const perspective = camera as THREE.PerspectiveCamera;
    const portraitHeight = Math.max(0.86, (2 - portrait.headY) * 3.4);
    const frameHeight = portraitHeight * Math.max(1, 0.7 / (size.width / size.height));
    const distance = frameHeight / (2 * Math.tan(THREE.MathUtils.degToRad(perspective.fov / 2)));
    const targetY = 2 - portraitHeight * 0.4;
    camera.position.set(0, targetY, distance);
    camera.lookAt(0, targetY, 0);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size.width, size.height, portrait, invalidate]);

  const idle = useMemo(() => animations.find(animation => /idle|breathing/i.test(animation.name)), [animations]);
  const mixer = useMemo(() => idle ? new THREE.AnimationMixer(portrait.model) : null, [idle, portrait]);
  useEffect(() => {
    if (!mixer || !idle) return;
    mixer.clipAction(idle).reset().play();
    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(portrait.model);
    };
  }, [mixer, idle, portrait]);
  useEffect(() => () => {
    portrait.materials.forEach(material => material.dispose());
    portrait.meshes.forEach(mesh => { if (mesh instanceof THREE.SkinnedMesh) mesh.skeleton.dispose(); });
  }, [portrait]);
  useEffect(() => { invalidate(); }, [isSpeaking, emotion, invalidate]);

  const motion = useRef({ elapsed: 0, nextBlink: 2.8, blinkStart: -1, amplitude: 0 });
  const rotations = useMemo(() => ({ parent: new THREE.Quaternion(), delta: new THREE.Quaternion(), local: new THREE.Quaternion(), euler: new THREE.Euler(), jaw: new THREE.Quaternion(), axis: new THREE.Vector3(1, 0, 0) }), []);
  // eslint-disable-next-line react-hooks/immutability -- R3F updates this instance's cloned Three.js rig outside React rendering.
  useFrame((state, frameDelta) => {
    const delta = Math.min(frameDelta, 0.05);
    const motionState = motion.current;
    motionState.elapsed += delta;
    const time = motionState.elapsed;
    if (animate) mixer?.update(delta);
    if (animate && time >= motionState.nextBlink) {
      motionState.blinkStart = time;
      motionState.nextBlink = time + 3 + Math.random() * 3;
    }
    const blinkAge = time - motionState.blinkStart;
    const blink = animate && motionState.blinkStart >= 0 && blinkAge < 0.19 ? Math.sin(blinkAge / 0.19 * Math.PI) : 0;
    const playback = speechPlayback?.current;
    const visemes = isSpeaking && playback ? sampleVisemes(playback.phonemes, playback.currentTime()) : { sil: 1 };
    const speechWeights = arkitSpeechWeights(visemes);
    const smile = (emotion === "happy" || emotion === "greeting" ? 0.16 : 0.035) * (isSpeaking ? 0.35 : 1);
    for (const { mesh, index, kind, name, viseme } of portrait.faceChannels) {
      const weights = mesh.morphTargetInfluences!;
      const speechChannel = kind === "native" || kind === "arkit";
      const target = kind === "native" ? (visemes[viseme!] ?? 0) * 0.9
        : kind === "arkit" ? (speechWeights[name] ?? 0)
        : kind === "blink" ? blink : kind === "smile" ? smile
        : (emotion === "greeting" ? 0.1 : emotion === "thinking" ? 0.08 : 0);
      // eslint-disable-next-line react-hooks/immutability -- These are cloned GPU morph weights, not React props or cached source data.
      weights[index] = speechChannel || !animate ? target : THREE.MathUtils.damp(weights[index], target, kind === "blink" ? 45 : 14, delta);
    }
    if (portrait.head && portrait.headRest && !mixer) {
      portrait.head.parent?.getWorldQuaternion(rotations.parent);
      rotations.euler.set(animate ? Math.sin(time * 0.55) * 0.012 : 0, animate ? Math.sin(time * 0.35) * 0.025 + state.pointer.x * 0.025 : 0, animate ? Math.sin(time * 0.4) * 0.008 : 0);
      rotations.delta.setFromEuler(rotations.euler);
      rotations.local.copy(rotations.parent).invert().multiply(rotations.delta).multiply(rotations.parent);
      portrait.head.quaternion.copy(rotations.local).multiply(portrait.headRest);
    }
    if (portrait.jaw && portrait.jawRest && !portrait.faceChannels.some(channel => channel.kind === "native" || channel.kind === "arkit")) {
      rotations.jaw.setFromAxisAngle(rotations.axis, (speechWeights[normalizeMorphName("jawOpen")] ?? 0) * 0.16);
      portrait.jaw.quaternion.copy(portrait.jawRest).multiply(rotations.jaw);
    }
  });

  return <primitive object={portrait.root} dispose={null} />;
}
