const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const root = path.resolve(__dirname, "..");
const ts = require(path.join(root,'node_modules/typescript'));
const THREE = require(path.join(root,'node_modules/three'));
const file = path.join(root,'src/lib/avatar/blobAvatarResources.ts');
function setup() {
 const timers = new Map(); let nextTimer = 0;
 const module = { exports: {} };
 const compiled = ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021}}).outputText;
 vm.runInNewContext(compiled,{module,exports:module.exports,require:(id)=>{assert.equal(id,'three');return THREE;},setTimeout:(fn)=>{const id=++nextTimer;timers.set(id,fn);return id;},clearTimeout:(id)=>timers.delete(id)});
 const disposed=[],cleared=[];
 const retain=module.exports.createBlobAvatarResourceTracker(source=>disposed.push(source),url=>cleared.push(url));
 return {...module.exports,retain:retain.retainSource,retainUrl:retain.retainUrl,disposed,cleared,timers,flush(){for(const [id,fn] of [...timers]){if(timers.delete(id)) fn();}}};
}
test('bundled gallery sources stay cached and are never scheduled for disposal',()=>{
 const q=setup(); const scene={}; q.retain('/avatars/ava.glb',scene)(); q.flush();
 assert.equal(q.timers.size,0);assert.equal(q.disposed.length,0);assert.equal(q.cleared.length,0);
});
test('shared clones release their source only after the final idempotent release',()=>{
 const q=setup(),scene={}; const a=q.retain('blob:one',scene),b=q.retain('blob:one',scene);
 a();a();q.flush();assert.equal(q.disposed.length,0);b();assert.equal(q.timers.size,1);q.flush();
 assert.deepEqual(q.disposed,[scene]);assert.deepEqual(q.cleared,['blob:one']);b();q.flush();assert.equal(q.disposed.length,1);
});
test('StrictMode and brief same-source remount cancel pending disposal',()=>{
 const q=setup(),scene={};q.retain('blob:one',scene)();const release=q.retain('blob:one',scene);q.flush();
 assert.equal(q.disposed.length,0);assert.equal(q.cleared.length,0);release();q.flush();assert.deepEqual(q.disposed,[scene]);
});
test('retry generations dispose old source without evicting the active newer loader entry',()=>{
 const q=setup(),oldScene={},newScene={};q.retain('blob:one',oldScene)();const release=q.retain('blob:one',newScene);q.flush();
 assert.deepEqual(q.disposed,[oldScene]);assert.equal(q.cleared.length,0);release();q.flush();
 assert.deepEqual(q.disposed,[oldScene,newScene]);assert.deepEqual(q.cleared,['blob:one']);
});
test('inactive retry generations retain cache until their individual grace periods finish',()=>{
 const q=setup(),oldScene={},newScene={};q.retain('blob:one',oldScene)();q.retain('blob:one',newScene)();
 const [firstId,firstTimer]=[...q.timers][0];q.timers.delete(firstId);firstTimer();
 assert.deepEqual(q.disposed,[oldScene]);assert.equal(q.cleared.length,0);q.flush();assert.deepEqual(q.cleared,['blob:one']);
});
test('releasing one import does not evict other active imported URLs',()=>{
 const q=setup(),a={},b={};q.retain('blob:a',a)();const release=q.retain('blob:b',b);q.flush();
 assert.deepEqual(q.disposed,[a]);assert.deepEqual(q.cleared,['blob:a']);release();q.flush();assert.deepEqual(q.cleared,['blob:a','blob:b']);
});
test('source GPU resources shared by meshes dispose once and shared image data stays open',()=>{
 const q=setup(),scene=new THREE.Group(),geometry=new THREE.BoxGeometry(),texture=new THREE.Texture();
 let closed=0;texture.image={close(){closed++;}};
 const material=new THREE.MeshStandardMaterial({map:texture,normalMap:texture});
 const first=new THREE.Mesh(geometry,material),second=new THREE.Mesh(geometry,[material,material]);scene.add(first,second);
 const counts={geometry:0,material:0,texture:0};for(const [object,key] of [[geometry,'geometry'],[material,'material'],[texture,'texture']])object.addEventListener('dispose',()=>counts[key]++);
 q.disposeAvatarSource(scene);
 assert.deepEqual(counts,{geometry:1,material:1,texture:1});assert.equal(closed,0);assert.equal(first.geometry,geometry);assert.equal(first.material.map.image,texture.image);
});

test('abandoned pending or rejected imports evict their cache without any committed source',()=>{
 const q=setup();q.retainUrl('blob:pending')();q.flush();assert.deepEqual(q.cleared,['blob:pending']);assert.equal(q.disposed.length,0);
});
test('active loading shell protects a newer retry cache while the previous source expires',()=>{
 const q=setup(),source={};const releaseOwner=q.retainUrl('blob:retry');q.retain('blob:retry',source)();q.flush();
 assert.deepEqual(q.disposed,[source]);assert.equal(q.cleared.length,0);releaseOwner();q.flush();assert.deepEqual(q.cleared,['blob:retry']);
});
test('StrictMode loading shell remount cancels eviction until its last release',()=>{
 const q=setup();q.retainUrl('blob:pending')();const release=q.retainUrl('blob:pending');q.flush();assert.equal(q.cleared.length,0);release();q.flush();assert.deepEqual(q.cleared,['blob:pending']);
});
test('cache is evicted exactly once after both URL and source grace periods end',()=>{
 const q=setup(),scene={};const releaseSource=q.retain('blob:one',scene),releaseUrl=q.retainUrl('blob:one');releaseUrl();releaseSource();q.flush();assert.deepEqual(q.cleared,['blob:one']);assert.deepEqual(q.disposed,[scene]);
});
