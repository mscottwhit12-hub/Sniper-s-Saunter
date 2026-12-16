# Animation lessons (Animate the rigged mesh)

Hurdles hit while animating edited4, and how each was cleared. "User-confirmed" means the user saw the problem or approved the fix.

## User-confirmed

1. **Neck stood up like a column in the hesitate.** (User: "yes fix all", then "make all the positions in the hesitate look correct, especially in neck.")
   Cause: the hand-keyed neck raises lifted each neck bone on its own, so the neck went vertical with the head over the chest.
   Fix: `tools/hesitate.py` scales neck raises by `HES_NK_RAISE` (0.35). `tools/clipsolve.py even_neck()` gives all 3 neck bones the same pitch change and keeps the head joint's height. Note the sign: use `Rx(-a)`, because `Rx(a)` lowers the elevation.
   Avoid: never key neck bones on their own. Check the neck slopes forward with the head ahead of the chest, against the video.

2. **Haunch and back creased or folded during the walk and hesitate.** (User: "yes fix all".)
   Cause: auto weights spread each spine or tail vertex across many chain bones, so the top-4 cut left jagged blends.
   Fix: `RG_CHAINS` in `rigAuto` collapses chain weight onto the 2 bones either side of the weighted centre, before the top-4 cut. Folded faces at the worst frame went from 9 to 2.
   Avoid: run the folded-triangle scan (`foldScan`) on the worst frame after any change to weights or poses.

3. **Shoulders could not rotate out for the chin-rest.** (User asked "the shoulders don't have the ability to rotate out like this, is that true?")
   Cause: Humerus limits in `web/joints.json` capped elbow-out and reach-forward.
   Fix: widened the limits to min [-100,-40,-60], max [90.5,40,60]. Elbow out is z− on Humerus_L (mirrored on _R), and forearms angle inward with Forearm_L y+.
   Avoid: check `joints.json` limits before blaming the rig. Elbow out is z−, not z+; the first try with z+ pulled the arms in.

## Technical gotchas (found and fixed while working)

- In three.js r147, `SkinnedMesh.boneTransform(i, target)` needs `target` pre-filled with the vertex's bind position (`fromBufferAttribute`). Without it, ground clamps fly off.
- Inline `let` variables in `index.html` can't be read from Playwright `page.evaluate`. Use the hooks: `sniperRig()`, `sniperRGM()`, `sniperW()`, `sniperPoses`.
- For tail bones, x− is down. To lay a tail on the floor, pitch it down first, flatten it with x+ on Tail_04, then yaw.
- Yaw on the spine of a body rolled onto its side bends it vertically. Curl a lying cat with x, and roll the Hips z.
- Keep `web/joints.json` compact (one-line JSON) when re-dumping it.
- Pushes need the repo attached to the session with push access; a 403 means it isn't.
