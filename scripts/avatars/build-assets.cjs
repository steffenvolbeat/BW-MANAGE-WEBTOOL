/* Rebuild AVA's licensed assets without changing any geometry or morph values.
 * Usage: node scripts/avatars/build-assets.cjs /path/to/downloaded-source-files
 * Input: ember.glb/nova.glb/kai.glb and vtubeme-{ember,nova,kai}.png.
 * Uses sharp and meshoptimizer already present in the lockfile; no downloads.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { MeshoptEncoder, MeshoptDecoder } = require('meshoptimizer');

const inputDirectory = path.resolve(process.argv[2] || '/tmp/ava-asset-research');
const outputDirectory = path.resolve(__dirname, '../../public/avatars');
const dimensions = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const componentBytes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const definitions = [
  { original: 'ember', local: 'ava', label: 'AVA' },
  { original: 'nova', local: 'noah', label: 'Noah' },
  { original: 'kai', local: 'mira', label: 'Mira' },
];
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function readGlb(bytes) {
  assert.equal(bytes.readUInt32LE(0), 0x46546c67);
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  const length = bytes.readUInt32LE(12);
  assert.equal(bytes.readUInt32LE(16), 0x4e4f534a);
  assert.equal(bytes.readUInt32LE(24 + length), 0x004e4942);
  return { json: JSON.parse(bytes.subarray(20, 20 + length)), binary: bytes.subarray(28 + length) };
}

function writeGlb(json, binary) {
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 32)]);
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + text.length + binary.length, 8);
  header.writeUInt32LE(text.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  const binaryHeader = Buffer.alloc(8);
  binaryHeader.writeUInt32LE(binary.length, 0);
  binaryHeader.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, text, binaryHeader, binary]);
}

function viewBytes(json, binary, index) {
  const view = json.bufferViews[index];
  const compressed = view.extensions?.EXT_meshopt_compression;
  if (!compressed) return binary.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
  const result = Buffer.alloc(compressed.count * compressed.byteStride);
  MeshoptDecoder.decodeGltfBuffer(result, compressed.count, compressed.byteStride,
    binary.subarray(compressed.byteOffset, compressed.byteOffset + compressed.byteLength),
    compressed.mode, compressed.filter);
  return result;
}

function accessorBytes(json, binary, accessor) {
  const width = dimensions[accessor.type] * componentBytes[accessor.componentType];
  const result = Buffer.alloc(accessor.count * width);
  if (accessor.bufferView !== undefined) {
    const view = json.bufferViews[accessor.bufferView];
    const bytes = viewBytes(json, binary, accessor.bufferView);
    const stride = view.byteStride || width;
    const offset = accessor.byteOffset || 0;
    for (let i = 0; i < accessor.count; i++) bytes.copy(result, i * width, offset + i * stride, offset + i * stride + width);
  }
  if (accessor.sparse) {
    const sparse = accessor.sparse;
    const indices = viewBytes(json, binary, sparse.indices.bufferView);
    const values = viewBytes(json, binary, sparse.values.bufferView);
    const length = componentBytes[sparse.indices.componentType];
    for (let i = 0; i < sparse.count; i++) {
      const offset = (sparse.indices.byteOffset || 0) + i * length;
      const index = length === 1 ? indices.readUInt8(offset) : length === 2 ? indices.readUInt16LE(offset) : indices.readUInt32LE(offset);
      const start = (sparse.values.byteOffset || 0) + i * width;
      values.copy(result, index * width, start, start + width);
    }
  }
  return result;
}

function bufferBuilder(json) {
  const chunks = [], deduplication = new Map();
  let offset = 0;
  return {
    add(bytes, target) {
      const key = sha256(bytes) + ':' + (target || '');
      if (deduplication.has(key)) return deduplication.get(key);
      const index = json.bufferViews.length;
      json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(target ? { target } : {}) });
      const padding = (4 - bytes.length % 4) % 4;
      chunks.push(bytes, Buffer.alloc(padding));
      offset += bytes.length + padding;
      deduplication.set(key, index);
      return index;
    },
    binary() { return Buffer.concat(chunks); },
  };
}

function compressedGeometry(json, binary) {
  const imageViews = new Set(json.images.map(image => image.bufferView));
  const strides = new Map();
  for (const accessor of json.accessors) {
    const stride = dimensions[accessor.type] * componentBytes[accessor.componentType];
    if (accessor.bufferView !== undefined) strides.set(accessor.bufferView, stride);
    if (accessor.sparse) strides.set(accessor.sparse.values.bufferView, stride);
  }
  const chunks = [];
  let offset = 0, fallbackOffset = 0;
  function append(bytes) {
    const result = offset, padding = (4 - bytes.length % 4) % 4;
    chunks.push(bytes, Buffer.alloc(padding));
    offset += bytes.length + padding;
    return result;
  }
  for (let i = 0; i < json.bufferViews.length; i++) {
    const view = json.bufferViews[i];
    const bytes = binary.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
    const stride = strides.get(i);
    if (imageViews.has(i) || !stride || stride % 4 !== 0 || stride > 256) {
      view.byteOffset = append(bytes);
      continue;
    }
    assert.equal(bytes.length % stride, 0);
    const encoded = MeshoptEncoder.encodeGltfBuffer(bytes, bytes.length / stride, stride, 'ATTRIBUTES');
    const decoded = Buffer.alloc(bytes.length);
    MeshoptDecoder.decodeGltfBuffer(decoded, bytes.length / stride, stride, encoded, 'ATTRIBUTES');
    assert.ok(decoded.equals(bytes), 'Meshopt compression must preserve every byte');
    view.buffer = 1;
    view.byteOffset = fallbackOffset;
    fallbackOffset += bytes.length + (4 - bytes.length % 4) % 4;
    view.extensions = { EXT_meshopt_compression: {
      buffer: 0, byteOffset: append(encoded), byteLength: encoded.length,
      byteStride: stride, count: bytes.length / stride, mode: 'ATTRIBUTES',
    } };
  }
  json.buffers = [
    { byteLength: offset },
    { byteLength: fallbackOffset, extensions: { EXT_meshopt_compression: { fallback: true } } },
  ];
  json.extensionsUsed = [...new Set([...(json.extensionsUsed || []), 'EXT_meshopt_compression'])];
  json.extensionsRequired = [...new Set([...(json.extensionsRequired || []), 'EXT_meshopt_compression'])];
  return Buffer.concat(chunks);
}

async function build(definition) {
  const original = fs.readFileSync(path.join(inputDirectory, definition.original + '.glb'));
  const { json: source, binary } = readGlb(original);
  const result = structuredClone(source);
  result.bufferViews = [];
  const builder = bufferBuilder(result);
  const morphAccessors = new Set(source.meshes.flatMap(mesh => mesh.primitives.flatMap(primitive => (primitive.targets || []).flatMap(target => Object.values(target)))));
  for (let i = 0; i < source.accessors.length; i++) {
    const originalAccessor = source.accessors[i], accessor = result.accessors[i];
    const bytes = accessorBytes(source, binary, originalAccessor);
    delete accessor.byteOffset; delete accessor.bufferView; delete accessor.sparse;
    if (morphAccessors.has(i) && accessor.componentType === 5126 && accessor.type === 'VEC3') {
      const indices = [];
      for (let j = 0; j < accessor.count; j++) {
        // Preserve negative zero and subnormal values as well as normal nonzero floats.
        if (bytes.readUInt32LE(j * 12) || bytes.readUInt32LE(j * 12 + 4) || bytes.readUInt32LE(j * 12 + 8)) indices.push(j);
      }
      if (indices.length === 0) continue;
      const indexWidth = accessor.count <= 256 ? 1 : accessor.count <= 65536 ? 2 : 4;
      if (indices.length * (12 + indexWidth) + 32 < bytes.length) {
        const indexBytes = Buffer.alloc(indices.length * indexWidth), values = Buffer.alloc(indices.length * 12);
        for (let j = 0; j < indices.length; j++) {
          indexBytes.writeUIntLE(indices[j], j * indexWidth, indexWidth);
          bytes.copy(values, j * 12, indices[j] * 12, indices[j] * 12 + 12);
        }
        accessor.sparse = { count: indices.length,
          indices: { bufferView: builder.add(indexBytes), componentType: indexWidth === 1 ? 5121 : indexWidth === 2 ? 5123 : 5125 },
          values: { bufferView: builder.add(values) } };
        continue;
      }
    }
    accessor.bufferView = builder.add(bytes, source.bufferViews[originalAccessor.bufferView]?.target);
  }
  const dataImages = new Set();
  for (const material of source.materials) {
    for (const texture of [material.normalTexture, material.occlusionTexture, material.pbrMetallicRoughness?.metallicRoughnessTexture]) {
      if (texture) dataImages.add(source.textures[texture.index].source);
    }
  }
  const textures = [];
  for (let i = 0; i < source.images.length; i++) {
    const image = source.images[i], view = source.bufferViews[image.bufferView];
    const bytes = binary.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
    const metadata = await sharp(bytes).metadata();
    const opaque = !metadata.hasAlpha || (await sharp(bytes).stats()).isOpaque;
    const preservePixels = dataImages.has(i) || !opaque;
    let optimized = preservePixels
      ? await sharp(bytes).png({ compressionLevel: 9 }).toBuffer()
      : await sharp(bytes).removeAlpha().jpeg({ quality: 92, mozjpeg: true, chromaSubsampling: '4:4:4' }).toBuffer();
    let mimeType = preservePixels ? 'image/png' : 'image/jpeg';
    if (optimized.length >= bytes.length) { optimized = bytes; mimeType = image.mimeType; }
    if (preservePixels) assert.ok((await sharp(bytes).raw().toBuffer()).equals(await sharp(optimized).raw().toBuffer()), 'Normal/data/alpha texture pixels must be unchanged');
    result.images[i].bufferView = builder.add(optimized);
    result.images[i].mimeType = mimeType;
    textures.push({ image: i, width: metadata.width, height: metadata.height, sourceBytes: bytes.length, bytes: optimized.length, preservePixels });
  }
  result.asset.copyright = `${definition.original[0].toUpperCase() + definition.original.slice(1)} by VTubeMe, https://vtubeme.com, CC BY 4.0, https://creativecommons.org/licenses/by/4.0/. Modified for BW Manage: local name; lossless geometry repacking, sparse accessors and Meshopt compression; opaque color textures recompressed without resizing. Normal, data and transparent textures retain original pixels. Runtime portrait posing and lighting.`;
  const compressed = compressedGeometry(result, builder.binary());
  const bytes = writeGlb(result, compressed);
  const final = readGlb(bytes);
  for (let i = 0; i < source.accessors.length; i++) {
    assert.ok(accessorBytes(source, binary, source.accessors[i]).equals(accessorBytes(final.json, final.binary, final.json.accessors[i])), `${definition.local} accessor ${i} changed`);
  }
  for (const key of ['nodes', 'skins', 'meshes', 'animations', 'scenes']) assert.deepEqual(source[key], result[key], key + ' must remain unchanged');
  fs.writeFileSync(path.join(outputDirectory, definition.local + '.glb'), bytes);
  const previewSource = fs.readFileSync(path.join(inputDirectory, 'vtubeme-' + definition.original + '.png'));
  const preview = await sharp(previewSource).extract({ left: 355, top: 30, width: 250, height: 277 }).resize(304, 336).webp({ quality: 90, alphaQuality: 100 }).toBuffer();
  fs.writeFileSync(path.join(outputDirectory, definition.local + '.webp'), preview);
  console.log(`${definition.local}: ${original.length} → ${bytes.length} bytes; ${source.accessors.length} accessors verified byte-identical`);
  return {
    id: definition.local, name: definition.label, originalName: definition.original,
    creator: 'VTubeMe', sourcePage: `https://vtubeme.com/free-vrm-avatars/${definition.original}`,
    sourceGlb: `https://vtubeme.com/media/free/${definition.original}/model.glb`,
    license: 'CC-BY-4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sourceBytes: original.length, sourceSha256: sha256(original),
    file: definition.local + '.glb', bytes: bytes.length, sha256: sha256(bytes),
    preview: definition.local + '.webp', previewBytes: preview.length, previewSha256: sha256(preview),
    previewSourceSha256: sha256(previewSource), verifiedAccessors: source.accessors.length,
    textures,
  };
}

async function main() {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  fs.mkdirSync(outputDirectory, { recursive: true });
  const assets = [];
  for (const definition of definitions) assets.push(await build(definition));
  fs.writeFileSync(path.join(outputDirectory, 'sources.json'), JSON.stringify({
    retrieved: '2026-11-18', attribution: 'Ember, Nova and Kai by VTubeMe (https://vtubeme.com), licensed CC BY 4.0. Modified for BW Manage; see LICENSE.md.',
    toolVersions: {
      sharp: require('sharp/package.json').version,
      meshoptimizer: JSON.parse(fs.readFileSync(path.join(path.dirname(require.resolve('meshoptimizer')), 'package.json'), 'utf8')).version,
    },
    rebuild: 'node scripts/avatars/build-assets.cjs /path/to/source-files', assets,
  }, null, 2) + '\n');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
