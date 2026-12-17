const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../src/lib/avatar/lipSync.ts'), 'utf8');
const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 } }).outputText;
const moduleObject = { exports: {} };
vm.runInNewContext(output, { exports: moduleObject.exports, module: moduleObject });
const { phonemeToViseme, sampleVisemes, validPhonemes, nativeViseme, arkitSpeechWeights } = moduleObject.exports;
test('German IPA produces distinct closed, labiodental, rounded and open mouth shapes', () => {
  for (const [phoneme, expected] of [['m','PP'],['b','PP'],['f','FF'],['ʁ','RR'],['ʏ','U'],['øː','O'],['ɛ','E'],['a','aa'],['ʃ','CH'],['_','sil']]) assert.equal(phonemeToViseme(phoneme), expected);
});
test('audio-clock sampling has no accumulated animation-clock drift, including seeks', () => {
  const cues = [{phoneme:'m',startSeconds:0,endSeconds:.2},{phoneme:'a',startSeconds:.2,endSeconds:.5},{phoneme:'f',startSeconds:.7,endSeconds:1}];
  for (const [time, expected] of [[.1,'PP'],[.3,'aa'],[.6,'sil'],[.8,'FF'],[.1,'PP'],[1,'sil'],[-1,'sil']]) assert.equal(sampleVisemes(cues,time)[expected], 1);
});
test('coarticulation is bounded near a boundary and does not interpolate through silence', () => {
  const cues = [{phoneme:'a',startSeconds:0,endSeconds:.2},{phoneme:'u',startSeconds:.2,endSeconds:.4}];
  const weights = sampleVisemes(cues,.19);
  assert.ok(weights.aa > 0 && weights.aa < 1); assert.ok(weights.U > 0 && weights.U < 1); assert.ok(Math.abs(weights.aa + weights.U - 1) < 1e-8);
  cues[1].startSeconds=.3; assert.equal(sampleVisemes(cues,.19).aa, 1);
});
test('model durations assigned to stress, vowel length and IPA combining marks do not close the lips', () => {
  const cues = [{phoneme:'ˈ',startSeconds:0,endSeconds:.1},{phoneme:'o',startSeconds:.1,endSeconds:.2},{phoneme:'ː',startSeconds:.2,endSeconds:.3},{phoneme:'c',startSeconds:.3,endSeconds:.4},{phoneme:'̧',startSeconds:.4,endSeconds:.5}];
  assert.equal(sampleVisemes(cues,.02).O,1); assert.equal(sampleVisemes(cues,.22).O,1);
  assert.equal(sampleVisemes(cues,.32).SS,1); assert.equal(sampleVisemes(cues,.42).SS,1);
});
test('malformed, overlapping, nonfinite and oversized audio timelines are rejected', () => {
  assert.ok(validPhonemes([{phoneme:'a',startSeconds:0,endSeconds:.2}]));
  for (const cues of [[{phoneme:'a',startSeconds:NaN,endSeconds:.2}],[{phoneme:'a',startSeconds:.3,endSeconds:.2}],[{phoneme:'a',startSeconds:0,endSeconds:1},{phoneme:'b',startSeconds:.5,endSeconds:2}],Array(20001).fill({phoneme:'a',startSeconds:0,endSeconds:0})]) assert.equal(validPhonemes(cues), false);
});
test('native GLB and Oculus shape names resolve; ARKit has a closed bilabial and rounded U', () => {
  assert.equal(nativeViseme('viseme_PP'), 'PP'); assert.equal(nativeViseme('oh'), 'O'); assert.equal(nativeViseme('ih'), 'I'); assert.equal(nativeViseme('jawOpen'), undefined);
  const closed = arkitSpeechWeights({PP:1}), rounded = arkitSpeechWeights({U:1});
  assert.equal(closed.jawopen, undefined); assert.ok(closed.mouthclose > .5); assert.ok(rounded.mouthpucker > .5);
});
