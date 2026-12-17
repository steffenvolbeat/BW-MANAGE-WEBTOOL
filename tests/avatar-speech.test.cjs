const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');

function compile(file) {
  return ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true },
  }).outputText;
}
const speechCode = compile('src/lib/avatar/speechSynthesis.ts');
const routeCode = compile('src/app/api/ai/avatar/tts/route.ts');

function result() {
  const audio = Buffer.alloc(44 + 3200);
  audio.write('RIFF'); audio.writeUInt32LE(audio.length - 8, 4); audio.write('WAVE', 8);
  audio.write('fmt ', 12); audio.writeUInt32LE(16, 16); audio.writeUInt16LE(1, 20);
  audio.writeUInt16LE(1, 22); audio.writeUInt32LE(16000, 24); audio.writeUInt32LE(32000, 28);
  audio.writeUInt16LE(2, 32); audio.writeUInt16LE(16, 34); audio.write('data', 36); audio.writeUInt32LE(3200, 40);
  return { provider: 'piper', sync: 'provider-visemes', audioBase64: audio.toString('base64'), mimeType: 'audio/wav', voice: 'test-local', sampleRate: 16000, durationSeconds: 0.1,
    phonemes: [{ phoneme: 'p', startSeconds: 0, endSeconds: 0.05, numSamples: 800 }, { phoneme: 'a', startSeconds: 0.05, endSeconds: 0.1, numSamples: 800 }], visemes: [] };
}

function setup({ available = true, behavior } = {}) {
  const calls = [];
  const module = { exports: {} };
  const spawn = (command, args, options) => {
    const child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.stdin = new EventEmitter();
    const record = { command, args, options, killed: [], input: null, child }; calls.push(record);
    child.kill = signal => { record.killed.push(signal); return true; };
    child.stdin.end = input => {
      record.input = JSON.parse(input);
      queueMicrotask(() => behavior ? behavior(child, record) : (child.stdout.write(JSON.stringify(result())), child.emit('close', 0)));
    };
    return child;
  };
  vm.runInNewContext(speechCode, { module, exports: module.exports, require(id) {
    if (id === 'node:child_process') return { spawn };
    if (id === 'node:fs') return { existsSync: () => available };
    if (id === 'node:path') return path;
    throw new Error('Unexpected dependency: ' + id);
  }, Buffer, setTimeout, clearTimeout, process: { cwd: () => '/project', platform: 'linux', env: {} } });
  return { ...module.exports, calls };
}
const input = { text: 'Hallo, AVA.', language: 'de', format: 'visemes' };

test('speech input validation rejects malformed text, oversized text, languages and formats', () => {
  const q = setup();
  for (const body of [null, [], { text: 8 }, { text: '' }, { text: 'x'.repeat(4001) }, { text: 'x\u0000' }, { text: 'a', language: 'fr' }, { text: 'a', format: 'other' }]) {
    assert.throws(() => q.parseAvatarSpeechInput(body), q.SpeechInputError);
  }
  const parsed = q.parseAvatarSpeechInput({ text: '  Hallo\nAVA  ' });
  assert.equal(parsed.text, 'Hallo\nAVA'); assert.equal(parsed.language, 'de'); assert.equal(parsed.format, 'audio');
  assert.equal(q.parseAvatarSpeechInput({ text: 'x'.repeat(4000) }).text.length, 4000);
});
test('phoneme verification rejects timing drift, gaps, wrong sample counts and malformed audio', () => {
  const q = setup(); assert.equal(q.validateLocalSpeechResult(result()).phonemes.length, 2);
  for (const change of [r => r.phonemes[1].startSeconds += 0.01, r => r.phonemes[1].numSamples--, r => r.durationSeconds = 1, r => r.audioBase64 = 'invalid', r => r.phonemes = []]) {
    const candidate = result(); change(candidate); assert.throws(() => q.validateLocalSpeechResult(candidate), q.LocalSpeechUnavailableError);
  }
});
test('local synthesis uses a fixed executable and stdin, never a shell or remote provider', async () => {
  const q = setup(); const message = 'Hallo $(touch /tmp/not-executed) <voice>!';
  const speech = await q.synthesizeAvatarSpeech({ ...input, text: message });
  assert.equal(speech.provider, 'piper'); assert.equal(speech.sync, 'provider-visemes');
  assert.equal(q.calls.length, 1); assert.equal(q.calls[0].command, '/project/.cache/ava/venv/bin/python');
  assert.equal(q.calls[0].args.length, 1); assert.equal(q.calls[0].args[0], '/project/scripts/avatars/local_tts.py');
  assert.equal(q.calls[0].options.shell, false); assert.equal(q.calls[0].input.text, message); assert.equal(q.calls[0].killed.length, 0);
});
test('missing local runtime fails without spawning a process', async () => {
  const q = setup({ available: false }); await assert.rejects(q.synthesizeAvatarSpeech(input), q.LocalSpeechUnavailableError); assert.equal(q.calls.length, 0);
});
test('pre-aborted requests do not start synthesis', async () => {
  const q = setup(); const controller = new AbortController(); controller.abort();
  await assert.rejects(q.synthesizeAvatarSpeech(input, { signal: controller.signal }), { name: 'AbortError' }); assert.equal(q.calls.length, 0);
});
test('abort kills only the owned synthesis process and rejects late output', async () => {
  const q = setup({ behavior: () => {} }); const controller = new AbortController();
  const pending = q.synthesizeAvatarSpeech(input, { signal: controller.signal }); controller.abort();
  await assert.rejects(pending, { name: 'AbortError' }); assert.deepEqual(q.calls[0].killed, ['SIGKILL']);
  q.calls[0].child.stdout.write(JSON.stringify(result())); q.calls[0].child.emit('close', 0);
});
test('timeout terminates hung local inference', async () => {
  const q = setup({ behavior: () => {} }); await assert.rejects(q.synthesizeAvatarSpeech(input, { timeoutMs: 10 }), q.LocalSpeechUnavailableError);
  assert.deepEqual(q.calls[0].killed, ['SIGKILL']);
});
test('malformed process output cannot be exposed as synchronized speech', async () => {
  const q = setup({ behavior: child => { child.stdout.write('{broken'); child.emit('close', 0); } });
  await assert.rejects(q.synthesizeAvatarSpeech(input), q.LocalSpeechUnavailableError);
});
test('concurrency is bounded and capacity is returned after cancellation', async () => {
  const q = setup({ behavior: () => {} }), a = new AbortController(), b = new AbortController();
  const first = q.synthesizeAvatarSpeech(input, { signal: a.signal }); const second = q.synthesizeAvatarSpeech(input, { signal: b.signal });
  await assert.rejects(q.synthesizeAvatarSpeech(input), q.LocalSpeechUnavailableError); assert.equal(q.calls.length, 2);
  a.abort(); b.abort(); await Promise.allSettled([first, second]);
  const c = new AbortController(); const third = q.synthesizeAvatarSpeech(input, { signal: c.signal }); assert.equal(q.calls.length, 3); c.abort(); await assert.rejects(third);
});

function routeSetup({ guardError, limited, synthesize } = {}) {
  const q = setup(); const module = { exports: {} }, calls = [];
  vm.runInNewContext(routeCode, { module, exports: module.exports, Buffer, Uint8Array, Response, require(id) {
    if (id === 'next/server') return { NextResponse: { json: (data, init) => Response.json(data, init) } };
    if (id === '@/lib/security/guard') return { requireActiveUser: async () => { if (guardError) throw guardError; }, handleGuardError: () => Response.json({ error: 'Unauthorized' }, { status: 401 }) };
    if (id === '@/lib/security/rateLimit') return { enforceRateLimit: () => limited ? new Response(null, { status: 429 }) : null };
    if (id === '@/lib/avatar/speechSynthesis') return { ...q, synthesizeAvatarSpeech: async (body, opts) => { calls.push({ body, opts }); return synthesize ? synthesize(body, opts) : result(); } };
    throw new Error(id);
  } });
  return { POST: module.exports.POST, calls };
}
const request = body => new Request('http://localhost/api/ai/avatar/tts', { method: 'POST', body: JSON.stringify(body) });
test('TTS route preserves authentication and rate limiting before inference', async () => {
  for (const [options, expected] of [[{ guardError: new Error('unauthorized') }, 401], [{ limited: true }, 429]]) {
    const q = routeSetup(options); assert.equal((await q.POST(request(input))).status, expected); assert.equal(q.calls.length, 0);
  }
});
test('TTS route returns synchronized JSON when explicitly requested and binary WAV for existing clients', async () => {
  const q = routeSetup(); const json = await q.POST(request(input)); assert.equal(json.status, 200); assert.equal(json.headers.get('Cache-Control'), 'no-store');
  assert.equal((await json.json()).sync, 'provider-visemes');
  const binary = await q.POST(request({ text: 'Hello' })); assert.equal(binary.headers.get('Content-Type'), 'audio/wav'); assert.equal((await binary.arrayBuffer()).byteLength, 3244);
});
test('TTS failures return an explicit unsynchronized fallback without exposing process errors', async () => {
  const q = routeSetup({ synthesize: () => { throw new Error('/private/path/local-error'); } });
  const response = await q.POST(request(input)); const value = await response.json();
  assert.equal(value.sync, 'unavailable'); assert.equal(value.provider, 'browser'); assert.equal(value.useBrowserTTS, true);
  assert.equal(JSON.stringify(value).includes('/private/path'), false);
});
test('invalid requests never start inference', async () => {
  const q = routeSetup(); assert.equal((await q.POST(request({ text: 12 }))).status, 400); assert.equal(q.calls.length, 0);
});
