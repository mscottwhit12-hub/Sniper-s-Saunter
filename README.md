# Sniper's Saunter

**Sniper in the forest**: send a low-poly cat named Sniper around a forest glade with a stream, a stone bridge and
glyph stones. Point and click only (mouse or touch). The game is in `web/`.
Every push to `main` zips `web/` into `game.zip` on the latest GitHub release, which Wispwood serves.
To run it locally: `cd web && python3 -m http.server`.

# Archived: Sniper on the island

The earlier game, in `archive/island/`. Its last hosted version is release `build-96`.

# Archived: Sniper Viewer and mesh editor

No longer hosted. The files are in `archive/viewer/`, and the last hosted version is release `build-92`
(also branch `archive/sniper-viewer`). To host it again, move `archive/viewer/` back to `web/` and restore
the workflow from that branch.

## Run it

Serve `archive/viewer/` over HTTP and open `index.html` (for example `cd archive/viewer && python3 -m http.server`). Everything it needs,
three.js included, is in `archive/viewer/`.

- **Animate**: the rigged cat from the rigging stage, playing the walk and the box hesitation. Orbit, side / front /
  top views, solid / wire / skeleton display, reference images behind the model.
- **Mesh edit**: the model stage's raw mesh. Left-drag orbits, right-drag pans, the wheel zooms. Click a vertex or edge, then the
  arrow keys move it 1 mm (5 mm with Shift) along the view's left/right and up/down. Mirror left/right is on by
  default. X deletes the selected vertex or edge (the faces around it always merge, never a hole); R moves one end of the selected
  edge to another vertex of the faces beside it. The mesh shows unpainted: gray solid, or see-through wire. Knife: Ctrl+click a vertex or edge, click bend points inside the face, finish on an edge or vertex of that
  face to split it (mirrored too). B toggles a smooth brush (radius and intensity sliders; smooths while the left
  button is held, volume-preserving Taubin smoothing, mirrored). Ctrl+Z undoes, Esc cancels / deselects. Edits are kept in the browser as a log of
  moves and cuts keyed by ring and point (e.g. `ring:ear_front#2`; new vertices are `n1`, `n2`, ...); **Copy edits**
  gives the log as JSON; **Download OBJ / mesh JSON** export the edited mesh to hand to other models. The Animate tab
  is not affected by mesh edits.

## Data flow (run by hand)

`python3 tools/build_viewer_data.py [rig_dir] [out_dir] [--force]` reads the rigging stage's
`skeleton_contract.json` + `sniper_rigged.glb` and the model stage's `mesh.json`, re-solves the clips onto the rig
(`tools/clipsolve.py`) and writes `archive/viewer/{clips.json, rig.json, mesh.json}`. Clips re-solve when the contract
`version` changes; the mesh reloads when `glb_hash` changes.

The clips themselves are authored in `tools/` (`walk.py`, `hesitate.py`, `skeleton2.py`) and write to `data/`.

## Credits

- Skeleton reference and in-game skeleton view: **"Feline Skeleton Dec"** by **westerly**
  (https://sketchfab.com/3d-models/feline-skeleton-dec-a5d0bb8f55dc4f49b103cd20d65e0b17),
  licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/). Changes: split into bones, decimated,
  scaled to Sniper, skull re-posed level and the tail laid along Sniper's rig (`tools/import_skeleton.py`,
  `tools/build_bones.py`). Sniper's rig joints and fur are fitted to it (`tools/skeleton.py`).
