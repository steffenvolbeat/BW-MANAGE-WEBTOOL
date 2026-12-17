/** Deterministic joint animation for AVA's articulated portrait rig.
 * Angles are radians relative to the rig's neutral pose. Left/right refer to
 * the viewer's screen; positive rotation is clockwise on a Canvas 2D rig.
 */
export type GestureState = "idle" | "greeting" | "listening" | "thinking" | "speaking";
export type GestureName = "rest" | "wave" | "present" | "openHands" | "nod" | "chinRest";
export type GestureSide = "left" | "right";

export interface MotionPhonemeCue {
  phoneme: string;
  startSeconds: number;
  endSeconds: number;
}

export interface GestureCue {
  type: Exclude<GestureName, "rest">;
  startSeconds: number;
  durationSeconds: number;
  side?: GestureSide;
  intensity?: number;
}

export interface ArmMotion {
  upperArm: number;
  forearm: number;
  wrist: number;
  /** 0 = relaxed/closed, 1 = open palm. */
  palmOpen: number;
}

export interface GestureMotion {
  head: { rotation: number; nod: number; turn: number };
  torso: { rotation: number; breath: number };
  shoulders: { left: number; right: number };
  leftArm: ArmMotion;
  rightArm: ArmMotion;
  /** Normalized, deliberately small eye/hair offsets. Blink is 0..1. */
  gaze: { x: number; y: number };
  blink: number;
  hair: { x: number; y: number };
  gesture: GestureName;
  strength: number;
}

export interface GestureMotionInput {
  state: GestureState;
  /** Absolute elapsed time for breathing, gaze and blinking. */
  elapsedSeconds: number;
  /** Reset to zero when the interaction state changes. Defaults to elapsedSeconds. */
  stateElapsedSeconds?: number;
  /** The audio element's real currentTime, including pause/seek behavior. */
  speechAudioTime?: number;
  phonemes?: readonly MotionPhonemeCue[];
  /** Compute once with buildSpeechGesturePlan for long utterances. */
  speechPlan?: readonly GestureCue[];
  reducedMotion?: boolean;
  /** Optional deliberate action. Times use the current state's clock. */
  gestureCue?: GestureCue;
}

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
const time = (value: number | undefined) => Number.isFinite(value) ? Math.max(0, value!) : 0;
const smooth = (value: number) => { const x = clamp(value); return x * x * (3 - 2 * x); };
const mix = (a: number, b: number, weight: number) => a + (b - a) * weight;

function restPose(): GestureMotion {
  return {
    head: { rotation: 0, nod: 0, turn: 0 }, torso: { rotation: 0, breath: 0 },
    shoulders: { left: 0, right: 0 },
    leftArm: { upperArm: 0, forearm: 0, wrist: 0, palmOpen: 0.2 },
    rightArm: { upperArm: 0, forearm: 0, wrist: 0, palmOpen: 0.2 },
    gaze: { x: 0, y: 0 }, blink: 0, hair: { x: 0, y: 0 }, gesture: "rest", strength: 0,
  };
}

/** A compact gesture envelope with a proper approach, hold and return to rest. */
function envelope(position: number, duration: number): number {
  if (position <= 0 || position >= duration) return 0;
  const edge = Math.min(0.9, duration * 0.3);
  return smooth(position / edge) * smooth((duration - position) / edge);
}

function isVoiced(cue: MotionPhonemeCue): boolean {
  // IPA stress/length marks are Unicode modifier letters, but not spoken sounds.
  return /[\p{L}\p{N}]/u.test(cue.phoneme.replace(/[ˈˌːˑ͜͡_^$#|\s]/gu, ""));
}
function isPause(cue: MotionPhonemeCue): boolean { return /^[\s_^$.,!?;:#|]+$/u.test(cue.phoneme); }

/** One dominant gesture at a time, anchored to real phrase pauses and a slow cadence.
 * Stress/length markers are not treated as pauses. Planning contains no text-keyword
 * interpretation, randomness or wall-clock dependency.
 */
export function buildSpeechGesturePlan(phonemes: readonly MotionPhonemeCue[]): GestureCue[] {
  const cues = phonemes.filter(cue => cue && typeof cue.phoneme === "string"
    && Number.isFinite(cue.startSeconds) && cue.startSeconds >= 0
    && Number.isFinite(cue.endSeconds) && cue.endSeconds > cue.startSeconds)
    .slice().sort((a, b) => a.startSeconds - b.startSeconds);
  const voiced = cues.filter(isVoiced);
  if (!voiced.length) return [];
  const start = voiced[0].startSeconds;
  const end = voiced[voiced.length - 1].endSeconds;
  const hasVoiceNear = (position: number) => voiced.some(cue => cue.endSeconds >= position && cue.startSeconds <= position + 0.4);
  const phraseStarts = cues.filter(cue => isPause(cue) && cue.endSeconds - cue.startSeconds >= 0.18)
    .map(cue => cue.endSeconds + 0.18)
    .filter(position => position > start + 0.8 && position < end - 0.5 && hasVoiceNear(position));
  const candidates = [start + 0.18, ...phraseStarts];
  for (let position = start + 5; position < end - 0.7; position += 5) {
    if (hasVoiceNear(position) && !phraseStarts.some(phrase => Math.abs(phrase - position) < 1.1)) candidates.push(position);
  }
  candidates.sort((a, b) => a - b);
  const result: GestureCue[] = [];
  for (const position of candidates) {
    if (result.length && position - result[result.length - 1].startSeconds < 3.25) continue;
    const index = result.length;
    const type = index % 4 === 3 ? "nod" : index % 4 === 2 ? "openHands" : "present";
    result.push({ type, startSeconds: position, durationSeconds: type === "nod" ? 1.5 : 2.55,
      side: index % 2 ? "left" : "right", intensity: type === "nod" ? 0.55 : 0.72 });
  }
  return result;
}

function applyCue(pose: GestureMotion, cue: GestureCue, position: number): boolean {
  if (!Number.isFinite(cue.startSeconds) || !Number.isFinite(cue.durationSeconds) || cue.durationSeconds <= 0) return false;
  const elapsed = position - cue.startSeconds;
  const phase = elapsed / cue.durationSeconds;
  const amount = envelope(elapsed, cue.durationSeconds) * clamp(cue.intensity ?? 1);
  if (amount <= 0) return false;
  pose.gesture = cue.type;
  pose.strength = amount;
  const side = cue.side ?? "right";
  const sign = side === "left" ? 1 : -1;
  const arm = side === "left" ? pose.leftArm : pose.rightArm;
  if (cue.type === "wave") {
    // Fold the forearm first; lift the upper arm only after the hand is close.
    // On the return path the upper arm lowers before the elbow unfolds.
    const lift = smooth((elapsed - 0.7) / 0.5) * smooth((cue.durationSeconds - elapsed - 0.7) / 0.5) * clamp(cue.intensity ?? 1);
    arm.upperArm = sign * 0.55 * lift;
    arm.forearm = sign * 2.4 * amount;
    arm.wrist = Math.sin(phase * Math.PI * 6) * 0.32 * amount;
    arm.palmOpen = mix(0.2, 1, amount);
    pose.shoulders[side] = sign * 0.05 * amount;
    pose.head.rotation += -sign * 0.045 * amount;
    pose.torso.rotation += -sign * 0.018 * amount;
  } else if (cue.type === "present") {
    arm.upperArm = sign * 0.1 * amount;
    // Raise the forearm outward/upward while the elbow stays close to the body.
    arm.forearm = sign * 3.05 * amount;
    arm.wrist = sign * 0.18 * amount;
    arm.palmOpen = mix(0.2, 0.95, amount);
    pose.shoulders[side] = sign * 0.025 * amount;
    pose.torso.rotation += -sign * 0.024 * amount;
    pose.head.rotation += sign * 0.018 * amount;
  } else if (cue.type === "openHands") {
    pose.leftArm.upperArm = 0.1 * amount; pose.rightArm.upperArm = -0.1 * amount;
    pose.leftArm.forearm = 3.05 * amount; pose.rightArm.forearm = -3.05 * amount;
    pose.leftArm.wrist = 0.12 * amount; pose.rightArm.wrist = -0.12 * amount;
    pose.leftArm.palmOpen = pose.rightArm.palmOpen = mix(0.2, 0.95, amount);
    pose.head.nod += Math.sin(phase * Math.PI) * 0.04 * amount;
  } else if (cue.type === "nod") {
    pose.head.nod += Math.sin(phase * Math.PI) * 0.12 * amount;
    pose.head.rotation += sign * 0.015 * amount;
  } else if (cue.type === "chinRest") {
    arm.upperArm = sign * 0.12 * amount;
    arm.forearm = -sign * 3.6 * amount;
    arm.wrist = -sign * 0.16 * amount;
    arm.palmOpen = mix(0.2, 0.35, amount);
    pose.head.rotation += sign * 0.04 * amount;
    pose.head.nod += 0.035 * amount;
  }
  return true;
}

function idleMotion(pose: GestureMotion, elapsed: number) {
  // Breathing/head micro-motion is independent of the deliberate arm gesture plan.
  pose.torso.breath = Math.sin(elapsed * Math.PI * 2 / 5.8) * 0.0035;
  pose.head.rotation = Math.sin(elapsed * 0.37) * 0.008;
  pose.head.nod = Math.sin(elapsed * 0.29) * 0.006;
  const gazePoints = [[0, 0], [0.06, -0.025], [-0.035, 0.015], [0.025, 0.01]] as const;
  const interval = elapsed / 4.4;
  const index = Math.floor(interval);
  const from = gazePoints[index % gazePoints.length], to = gazePoints[(index + 1) % gazePoints.length];
  const weight = smooth((interval % 1 - 0.72) / 0.28);
  pose.gaze.x = mix(from[0], to[0], weight); pose.gaze.y = mix(from[1], to[1], weight);
  pose.head.turn = pose.gaze.x * 0.4;
  const blinkTime = elapsed % 5.3 - 3.7;
  pose.blink = blinkTime > 0 && blinkTime < 0.22 ? Math.sin(blinkTime / 0.22 * Math.PI) : 0;
}

export function sampleGestureMotion(input: GestureMotionInput): GestureMotion {
  const pose = restPose();
  if (input.reducedMotion) return pose;
  const elapsed = time(input.elapsedSeconds);
  const stateTime = time(input.stateElapsedSeconds ?? elapsed);
  idleMotion(pose, elapsed);
  const intentional = input.gestureCue && applyCue(pose, input.gestureCue, stateTime);
  if (!intentional) {
    if (input.state === "greeting") {
      applyCue(pose, { type: "wave", startSeconds: 0.15, durationSeconds: 3, side: "right", intensity: 0.9 }, stateTime);
    } else if (input.state === "listening") {
      pose.head.rotation -= 0.045; pose.head.turn *= 0.2;
      pose.gaze.x *= 0.25; pose.gaze.y = -0.025;
      applyCue(pose, { type: "nod", startSeconds: 0.85, durationSeconds: 1.4, intensity: 0.4 }, stateTime % 7.8);
    } else if (input.state === "thinking") {
      // A single considered pose that rises, holds, then relaxes; it does not loop.
      applyCue(pose, { type: "chinRest", startSeconds: 0.15, durationSeconds: 5.5, side: "right", intensity: 0.75 }, stateTime);
    } else if (input.state === "speaking") {
      const audioTime = time(input.speechAudioTime ?? stateTime);
      const plan = input.speechPlan ?? (input.phonemes ? buildSpeechGesturePlan(input.phonemes) : undefined);
      if (plan) {
        const cue = plan.find(event => audioTime > event.startSeconds && audioTime < event.startSeconds + event.durationSeconds);
        if (cue) applyCue(pose, cue, audioTime);
      } else {
        // Voices without phoneme metadata still receive sparse, bounded gestures.
        const cycle = Math.floor(audioTime / 5.2);
        applyCue(pose, { type: "present", startSeconds: cycle * 5.2 + 0.35, durationSeconds: 2.4, side: cycle % 2 ? "left" : "right", intensity: 0.55 }, audioTime);
      }
    }
  }
  for (const arm of [pose.leftArm, pose.rightArm]) {
    arm.forearm = clamp(arm.forearm, -2.85, 2.85);
  }
  pose.hair.x = -pose.head.rotation * 0.08;
  pose.hair.y = pose.torso.breath * 0.25;
  return pose;
}

/** Smoothly transition between sampled states without keeping hidden animation state. */
export function blendGestureMotion(from: GestureMotion, to: GestureMotion, weight: number): GestureMotion {
  const x = smooth(weight);
  const arm = (a: ArmMotion, b: ArmMotion): ArmMotion => ({ upperArm: mix(a.upperArm, b.upperArm, x), forearm: mix(a.forearm, b.forearm, x), wrist: mix(a.wrist, b.wrist, x), palmOpen: mix(a.palmOpen, b.palmOpen, x) });
  return {
    head: { rotation: mix(from.head.rotation, to.head.rotation, x), nod: mix(from.head.nod, to.head.nod, x), turn: mix(from.head.turn, to.head.turn, x) },
    torso: { rotation: mix(from.torso.rotation, to.torso.rotation, x), breath: mix(from.torso.breath, to.torso.breath, x) },
    shoulders: { left: mix(from.shoulders.left, to.shoulders.left, x), right: mix(from.shoulders.right, to.shoulders.right, x) },
    leftArm: arm(from.leftArm, to.leftArm), rightArm: arm(from.rightArm, to.rightArm),
    gaze: { x: mix(from.gaze.x, to.gaze.x, x), y: mix(from.gaze.y, to.gaze.y, x) }, blink: mix(from.blink, to.blink, x),
    hair: { x: mix(from.hair.x, to.hair.x, x), y: mix(from.hair.y, to.hair.y, x) },
    gesture: x < 0.5 ? from.gesture : to.gesture, strength: mix(from.strength, to.strength, x),
  };
}
