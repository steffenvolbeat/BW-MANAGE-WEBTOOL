# AVA illustrated articulated character

The newly generated head and body artwork follow the user's supplied comic
reference: dark voluminous hair, warm inked shading, teardrop earrings and
tattoo sleeves. The original reference is not copied into the public bundle.
Generation used the built-in image tool; exact prompts are recorded in
`generation-prompts.json`.

`head-source.png` and `body-atlas.png` retain transparent backgrounds. The body
atlas contains a torso and two separate arms. `src/lib/avatar/comicRig.ts`
registers the shoulder, elbow, wrist and neck pivots. Canvas applies separate
joint transforms to upper arms, forearms, hands, torso and head. Gestures are
articulated two-dimensional illustration, not a fully modeled 3D person.

`src/lib/avatar/gestureMotion.ts` provides greeting, listening, thinking,
speaking and resting states. It schedules deliberate gestures with approach,
hold and return phases. Speech gestures follow the actual audio position and
phrase pauses; they do not claim to infer the meaning of arbitrary text.
Reduced-motion settings disable body motion and blinking while preserving
phoneme-based mouth shapes.

`face/` holds locally prepared facial targets from the same illustrated head.
The neutral head is drawn once, then only the mouth/eye regions are overlaid,
preserving the original transparent hair edges. Facial model sources, hashes
and MIT notices are recorded in `face/manifest.json` and `face/LICENSE.md`.
No hosted avatar service, API key or runtime model download is required.

The local Piper speech setup remains documented in
`scripts/avatars/LOCAL-SPEECH.md`. Speech and mouth shapes share the audio
element's playback clock; stopping speech returns the mouth to neutral.
