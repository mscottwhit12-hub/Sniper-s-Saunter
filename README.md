# Sniper — anatomical cat rig + procedural locomotion lab (Unity 6, URP, Web)

Everything is generated at runtime from code: the mesh, the skeleton, the skin weights,
the test meadow and every animation. There are no imported models or animation clips.

## Run it

1. Unity Hub → New project → **Unity 6.1 or newer** (needed for WebGPU) → **Universal 3D** template.
2. Copy the `Assets/Sniper` folder from this package into the project's `Assets/`.
3. Menu **Sniper → Create Demo Scene**, then press **Play**.
4. For the browser build: menu **Sniper → Configure Web Build (WebGPU + WebGL 2 fallback)**,
   then **File → Build Profiles → Web → Switch Platform → Build**. Serve the output folder
   over HTTPS (or `localhost`); WebGPU needs a recent Chrome or Edge, others fall back to WebGL 2.

## Controls

| Input | Action |
|---|---|
| WASD / arrows | move (camera relative) |
| Shift | gallop |
| 1 / 2 / 3 | default gait: walk / trot / gallop |
| Space | jump — aims at the ledge in front (up to 1.3 m), otherwise a hop |
| R | roll on the ground |
| M | cycle mood |
| T | slow motion 0.25x |
| K | skeleton overlay |
| drag / wheel | orbit / zoom |

The left panel has the animation picker (walk, trot, gallop, scared walk, excited walk,
sad walk, scared run, happy run, high jump, drop landing, roll), mood and gait pickers,
skeleton overlay, joint labels, paw contact markers, anatomy turntable, bind-pose view,
and a live **planted paw drift** readout (should sit near 0 mm while walking).

## What's in it

| File | Role |
|---|---|
| `Runtime/CatAnatomy.cs` | joint table (metres) and the anatomical SDF volumes |
| `Runtime/CatBuilder.cs` | SDF → Surface Nets mesh, Taubin relax, skin weights, coat colours, ears, eyes, skeleton |
| `Runtime/CatMotor.cs` | all locomotion: gait clock, paw planting, IK, spine, head, scapulae, tail, ears, jump, fall, roll |
| `Runtime/DemoWorld.cs` | meadow, uneven patch, ruin ledges, `HeightAt` ground probe |
| `Runtime/FollowCam.cs`, `SniperDemo.cs`, `InputShim.cs`, `MeshKit.cs` | camera, UI/bootstrap, input (new or old Input System), mesh helpers |
| `Shaders/` | URP vertex-colour lit shader with shadows; overlay shader for the skeleton |
| `Editor/SniperSetup.cs` | scene creation + Web graphics API setup |

### Anatomy (rest pose, metres; cat faces +Z)
Withers 0.26, hips 0.20, nose-to-tail-base 0.49, tail 0.27.
Front limb: scapula 7 cm, humerus 9.3 cm, radius/ulna 9.1 cm, metacarpus 2.8 cm; elbow points
back and sits at the bottom of the ribcage. Hind limb: femur 9 cm, tibia 9.3 cm, metatarsus
5.5 cm; stifle points forward, hock 6.5 cm off the ground. Digitigrade: only toe pads touch.
Bones: pelvis, 4 spine + neck (5 segments pelvis→neck), head, 2 ears, 2×(scapula, humerus,
forearm, carpus, paw), 2×(femur, tibia, tarsus, paw), 8 tail = 35 bones.

### Motion model (Stray-style)
- Gait blends continuously by speed: lateral-sequence walk → diagonal trot → rotary gallop
  (leg phase offsets, duty factor and cadence all interpolate), mood changes stride, step
  height, cadence, posture, tail and ears.
- Paws are planted at fixed world points during stance (zero sliding by construction) and
  swing to a predicted landing point probed against the ground. Emergency re-steps keep
  turning-in-place clean.
- Turning is sequential: head yaw leads, chest follows, hips trail along the path arc; the
  spine bends laterally between them and leans into fast turns.
- Spine flexes and stretches from the fore/hind paw span (arch when hind paws gather,
  extend when forepaws reach), with real bone-length stretch in the gallop.
- Head is stabilised in world space; the neck absorbs body bob and pitch.
- Scapulae glide up the ribcage and rotate with the humerus while a forepaw bears weight.
- Tail is a damped spring chain (stiff base, whippy tip) with ground collision; ears have
  per-ear springs, mood poses and random twitches.
- Jump: crouch (with butt wiggle before big jumps), ballistic launch solved to land on the
  ledge, head locked on the landing spot, forepaws touch first and absorb, hind paws follow,
  tail whips.

## Verified vs not verified
- Not compiled or run in Unity (no editor available where this was written). Expect to fix
  small compile errors on first import; the code was reviewed by hand.
- The mesh generator was ported to Python and rendered offline (`docs/sniper-mesh-preview.png`).
- The gait timing was checked with a sagittal reach simulation (`docs/gait_reach_check.py`):
  all 8 locomotion styles keep every planted paw within leg reach (0 mm IK clamp) at steady speed.

## Credits

- Skeleton reference and in-game skeleton view: **"Feline Skeleton Dec"** by **westerly**
  (https://sketchfab.com/3d-models/feline-skeleton-dec-a5d0bb8f55dc4f49b103cd20d65e0b17),
  licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/). Changes: split into bones, decimated,
  scaled to Sniper, skull re-posed level and the tail laid along Sniper's rig (`tools/import_skeleton.py`,
  `tools/build_bones.py`). Sniper's rig joints and fur are fitted to it (`tools/skeleton.py`).
