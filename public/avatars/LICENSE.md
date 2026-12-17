# Avatar model attribution and licensing

The original **Ember**, **Nova** and **Kai** models are by [VTubeMe](https://vtubeme.com).
They are licensed under [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
This license applies specifically to `ava.glb`, `noah.glb`, `mira.glb` and
their corresponding `ava.webp`, `noah.webp`, `mira.webp` previews.
It permits sharing and adaptation, including commercial use, subject to attribution,
a link to the license, and an indication of changes. The linked license and its
[legal code](https://creativecommons.org/licenses/by/4.0/legalcode) govern these files.

| Local model and preview | Original model | Creator's source and license statement |
| --- | --- | --- |
| `ava.glb`, `ava.webp` | Ember | <https://vtubeme.com/free-vrm-avatars/ember> |
| `noah.glb`, `noah.webp` | Nova | <https://vtubeme.com/free-vrm-avatars/nova> |
| `mira.glb`, `mira.webp` | Kai | <https://vtubeme.com/free-vrm-avatars/kai> |

Changes for BW Manage: renamed the local presentation; deduplicated and repacked
binary data; represented zero morph regions with glTF sparse accessors; compressed
geometry losslessly with EXT_meshopt_compression; recompressed opaque color
textures at their original resolution. Normal maps, other data textures and
textures with transparent pixels preserve the original pixel values. Geometry,
rigs, skinning and facial morph values are unchanged. Preview images are cropped,
resized and encoded as WebP. The application supplies portrait posing, framing,
lighting and facial animation at runtime.

These are shared licensed models, not exclusive characters commissioned for BW
Manage. VTubeMe has not endorsed BW Manage or these modifications.

The application's avatar settings display the creator credit. Preserve this
attribution, the source links and the CC BY 4.0 license link when redistributing
the assets. Original and optimized SHA-256 hashes, byte sizes and the retrieval
date are recorded in [sources.json](sources.json).

To rebuild from the original downloaded files and preview PNGs, run:

```sh
node scripts/avatars/build-assets.cjs /path/to/source-files
```

The script verifies every decoded geometry/morph accessor byte for byte and
verifies that normal/data/transparent texture pixels remain unchanged.

## Original AVA portrait

The `ava-real-source.png`, `ava-real.jpg`, `ava-real.webp` and
`ava-real-prompt.txt` files were created for this project on 18 November 2026
using the built-in image generation tool. The subject is a newly designed
fictional adult; no photograph of an identified real person was supplied.
These files are separate from the VTubeMe assets above. The complete generation
prompt is preserved in `ava-real-prompt.txt`.

The `ava-real-frames/` directory contains locally prepared neural expression
frames derived from this portrait. Its generator and model provenance are
recorded in that directory's manifest and accompanying documentation. These
frames are precomputed animation targets, not recorded or continuously
generated video of a real person.
