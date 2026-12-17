import * as THREE from "three";

interface SourceLease<T> {
  source: T;
  references: number;
  timer: ReturnType<typeof setTimeout> | null;
}

/** Keep uploaded sources alive across shared users, StrictMode and brief canvas remounts. */
export function createBlobAvatarResourceTracker<T extends object>(
  disposeSource: (source: T) => void,
  clearLoaderCache: (url: string) => void,
  releaseDelay = 500,
) {
  const sources = new Map<string, Map<T, SourceLease<T>>>();
  const urlOwners = new Map<string, { references: number; timer: ReturnType<typeof setTimeout> | null }>();
  const clearIfUnused = (url: string) => {
    if (!sources.has(url) && !urlOwners.has(url)) clearLoaderCache(url);
  };

  function retainUrl(url: string): () => void {
    if (!url.startsWith("blob:")) return () => {};
    let owner = urlOwners.get(url);
    if (!owner) {
      owner = { references: 0, timer: null };
      urlOwners.set(url, owner);
    }
    if (owner.timer !== null) clearTimeout(owner.timer);
    owner.timer = null;
    owner.references += 1;
    const activeOwner = owner;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      activeOwner.references -= 1;
      if (activeOwner.references !== 0) return;
      activeOwner.timer = setTimeout(() => {
        activeOwner.timer = null;
        if (activeOwner.references !== 0) return;
        urlOwners.delete(url);
        // Includes pending/rejected loads whose model never committed under Suspense.
        clearIfUnused(url);
      }, releaseDelay);
    };
  }

  function retainSource(url: string, source: T): () => void {
    // The bundled gallery deliberately stays in useGLTF's cache.
    if (!url.startsWith("blob:")) return () => {};
    let urlSources = sources.get(url);
    if (!urlSources) {
      urlSources = new Map();
      sources.set(url, urlSources);
    }
    let lease = urlSources.get(source);
    if (!lease) {
      lease = { source, references: 0, timer: null };
      urlSources.set(source, lease);
    }
    if (lease.timer !== null) clearTimeout(lease.timer);
    lease.timer = null;
    lease.references += 1;

    const activeLease = lease;
    const activeSources = urlSources;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      activeLease.references -= 1;
      if (activeLease.references !== 0) return;
      activeLease.timer = setTimeout(() => {
        activeLease.timer = null;
        if (activeLease.references !== 0) return;
        activeSources.delete(source);
        // A retry may already have loaded a different scene for the same blob URL.
        // Do not evict that newer cache entry while any generation is retained.
        if (activeSources.size === 0) sources.delete(url);
        try {
          disposeSource(activeLease.source);
        } finally {
          clearIfUnused(url);
        }
      }, releaseDelay);
    };
  }

  return { retainUrl, retainSource };
}

/** Dispose owned GLTF GPU resources once, without modifying shared CPU/image data. */
export function disposeAvatarSource(scene: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const skeletons = new Set<THREE.Skeleton>();
  scene.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    geometries.add(object.geometry);
    const meshMaterials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of meshMaterials) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
    }
    if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton);
  });
  geometries.forEach(geometry => geometry.dispose());
  materials.forEach(material => material.dispose());
  textures.forEach(texture => texture.dispose());
  skeletons.forEach(skeleton => skeleton.dispose());
  // ImageBitmap.close() is intentionally avoided: textures can share the same image.
  // Clearing the loader entry releases CPU data naturally once render references end.
}
