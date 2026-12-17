const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const file = path.join(__dirname, '../src/lib/avatar/gestureMotion.ts');
const moduleUnderTest = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2021, module: ts.ModuleKind.CommonJS },
}).outputText, { module: moduleUnderTest, exports: moduleUnderTest.exports });
const { sampleGestureMotion: sample, buildSpeechGesturePlan: plan, blendGestureMotion: blend } = moduleUnderTest.exports;
const cue = (phoneme, startSeconds, endSeconds) => ({ phoneme, startSeconds, endSeconds });
const phonemes = [cue('m', 0, 1), cue('a', 1, 4), cue('.', 4, 4.6), cue('o', 4.6, 9.4), cue(' ', 9.4, 12), cue('a', 12, 14.6), cue('ˈ', 14.6, 15), cue('u', 15, 19)];
const states = ['idle', 'greeting', 'listening', 'thinking', 'speaking'];
function allNumbers(value) {
  return Object.values(value).flatMap(item => typeof item === 'number' ? [item] : item && typeof item === 'object' ? allNumbers(item) : []);
}

test('idle leaves both articulated arms at rest rather than moving them continuously', () => {
  for (let t = 0; t < 40; t += 0.37) {
    const pose = sample({ state: 'idle', elapsedSeconds: t });
    for (const arm of [pose.leftArm, pose.rightArm]) {
      assert.equal(arm.upperArm, 0); assert.equal(arm.forearm, 0); assert.equal(arm.wrist, 0);
    }
    assert.equal(pose.gesture, 'rest');
  }
});

test('greeting raises the right shoulder/upper arm/elbow and waves at the wrist, then returns to rest', () => {
  const start = sample({ state: 'greeting', elapsedSeconds: 10, stateElapsedSeconds: 0 });
  const raised = sample({ state: 'greeting', elapsedSeconds: 11, stateElapsedSeconds: 1 });
  const after = sample({ state: 'greeting', elapsedSeconds: 14, stateElapsedSeconds: 4 });
  assert.equal(start.rightArm.upperArm, 0); assert.equal(raised.gesture, 'wave');
  assert.ok(raised.rightArm.upperArm < -0.05); assert.ok(Math.cos(raised.rightArm.upperArm + raised.rightArm.forearm) < -0.5, 'the forearm must raise the waving hand above its elbow');
  assert.ok(Math.abs(raised.shoulders.right) > 0.02); assert.ok(raised.rightArm.palmOpen > 0.8);
  assert.equal(raised.leftArm.upperArm, 0); assert.equal(after.rightArm.upperArm, 0); assert.equal(after.rightArm.wrist, 0);
  const other = sample({ state: 'greeting', elapsedSeconds: 11.4, stateElapsedSeconds: 1.4 });
  assert.ok(Math.abs(raised.rightArm.wrist - other.rightArm.wrist) > 0.15);
});

test('speaking gestures use phrase pauses and stay separated with one dominant event', () => {
  const before = JSON.stringify(phonemes), events = plan(phonemes);
  assert.equal(JSON.stringify(phonemes), before);
  assert.ok(events.some(event => Math.abs(event.startSeconds - 4.78) < 1e-8));
  assert.ok(events.some(event => Math.abs(event.startSeconds - 12.18) < 1e-8));
  assert.equal(events.some(event => event.startSeconds > 9.4 && event.startSeconds < 12), false);
  for (let i = 1; i < events.length; i++) {
    assert.ok(events[i].startSeconds - events[i - 1].startSeconds >= 3.25);
    assert.ok(events[i].startSeconds >= events[i - 1].startSeconds + events[i - 1].durationSeconds);
  }
});

test('silence and stress marks never become false speaking phrase gestures', () => {
  assert.equal(plan([cue(' ', 0, 3), cue('ˈ', 3, 3.3), cue('$', 3.3, 5)]).length, 0);
  const events = plan([cue('a', 0, 7), cue('ˈ', 7, 7.8), cue('o', 7.8, 12)]);
  assert.equal(events.some(event => Math.abs(event.startSeconds - 7.98) < 1e-8), false);
});

test('real audio position drives the arms, so pause and seek have deterministic poses', () => {
  const events = plan(phonemes);
  const first = sample({ state: 'speaking', elapsedSeconds: 9, speechAudioTime: 5.6, speechPlan: events });
  const paused = sample({ state: 'speaking', elapsedSeconds: 90, speechAudioTime: 5.6, speechPlan: events });
  assert.deepEqual(first.leftArm, paused.leftArm); assert.deepEqual(first.rightArm, paused.rightArm);
  const gap = sample({ state: 'speaking', elapsedSeconds: 20, speechAudioTime: 11.5, speechPlan: events });
  assert.equal(gap.gesture, 'rest'); assert.equal(gap.leftArm.upperArm, 0); assert.equal(gap.rightArm.upperArm, 0);
});

test('automatic phoneme planning and an explicitly precomputed plan agree', () => {
  const input = { state: 'speaking', elapsedSeconds: 4, speechAudioTime: 6 };
  assert.deepEqual(sample({ ...input, phonemes }), sample({ ...input, speechPlan: plan(phonemes) }));
});

test('listening acknowledges with a small nod while keeping hands relaxed', () => {
  const pose = sample({ state: 'listening', elapsedSeconds: 1.55, stateElapsedSeconds: 1.55 });
  assert.equal(pose.gesture, 'nod'); assert.ok(pose.head.nod > 0.025); assert.ok(pose.head.rotation < 0);
  assert.equal(pose.leftArm.upperArm, 0); assert.equal(pose.rightArm.forearm, 0);
});

test('thinking bends the elbow toward the chin and later relaxes instead of looping', () => {
  const thinking = sample({ state: 'thinking', elapsedSeconds: 2, stateElapsedSeconds: 2 });
  const relaxed = sample({ state: 'thinking', elapsedSeconds: 8, stateElapsedSeconds: 8 });
  assert.equal(thinking.gesture, 'chinRest'); assert.ok(thinking.rightArm.forearm > 1.5);
  assert.ok(Math.abs(thinking.rightArm.forearm) > Math.abs(thinking.rightArm.upperArm) * 10);
  assert.equal(relaxed.rightArm.forearm, 0); assert.equal(relaxed.gesture, 'rest');
});

test('reduced motion produces a stationary neutral pose in every state', () => {
  const neutral = sample({ state: 'idle', elapsedSeconds: 0, reducedMotion: true });
  for (const state of states) {
    assert.deepEqual(sample({ state, elapsedSeconds: 100, stateElapsedSeconds: 1.5, speechAudioTime: 6, phonemes, reducedMotion: true }), neutral);
  }
  assert.equal(neutral.blink, 0); assert.equal(neutral.torso.breath, 0);
});

test('explicit gesture cues temporarily take precedence without keyword matching', () => {
  const pose = sample({ state: 'thinking', elapsedSeconds: 1, stateElapsedSeconds: 1, gestureCue: { type: 'present', startSeconds: 0, durationSeconds: 2.5, side: 'left', intensity: 0.9 } });
  assert.equal(pose.gesture, 'present'); assert.ok(pose.leftArm.forearm > 1.5); assert.ok(Math.cos(pose.leftArm.upperArm + pose.leftArm.forearm) < 0, 'the presenting hand points upward'); assert.equal(pose.rightArm.forearm, 0);
});

test('state transition blending has exact endpoints and never mutates either input', () => {
  const from = sample({ state: 'idle', elapsedSeconds: 0 });
  const to = sample({ state: 'greeting', elapsedSeconds: 1 });
  const snapshot = JSON.stringify([from, to]);
  assert.deepEqual(blend(from, to, 0), from); assert.deepEqual(blend(from, to, 1), to);
  const halfway = blend(from, to, 0.5);
  assert.ok(halfway.rightArm.upperArm < from.rightArm.upperArm && halfway.rightArm.upperArm > to.rightArm.upperArm);
  assert.equal(JSON.stringify([from, to]), snapshot);
});

test('all interaction states replay deterministically with bounded and continuous joint angles', () => {
  for (const state of states) {
    let previous;
    for (let frame = 0; frame < 20 * 60; frame++) {
      const t = frame / 60, input = { state, elapsedSeconds: t, stateElapsedSeconds: t, speechAudioTime: t, phonemes };
      const pose = sample(input);
      assert.deepEqual(pose, sample(input));
      assert.ok(allNumbers(pose).every(Number.isFinite));
      for (const arm of [pose.leftArm, pose.rightArm]) {
        assert.ok(Math.abs(arm.upperArm) <= 1.4); assert.ok(Math.abs(arm.forearm) <= 2.85); assert.ok(Math.abs(arm.wrist) <= 0.33);
        assert.ok(arm.palmOpen >= 0 && arm.palmOpen <= 1);
      }
      assert.ok(pose.blink >= 0 && pose.blink <= 1);
      if (previous) {
        for (const side of ['leftArm', 'rightArm']) {
          for (const joint of ['upperArm', 'forearm', 'wrist']) assert.ok(Math.abs(pose[side][joint] - previous[side][joint]) < 0.1);
        }
      }
      previous = pose;
    }
  }
});

test('invalid clock samples and malformed plan entries do not introduce NaN or throw', () => {
  const pose = sample({ state: 'speaking', elapsedSeconds: NaN, stateElapsedSeconds: -10, speechAudioTime: Infinity, speechPlan: [{ type: 'wave', startSeconds: NaN, durationSeconds: -1 }] });
  assert.ok(allNumbers(pose).every(Number.isFinite));
  assert.equal(plan([cue('a', NaN, 1), cue('a', 3, 2), cue(' ', 0, 1)]).length, 0);
});
