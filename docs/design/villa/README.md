# Villa source (task 9.36)

- `villa.blend`: built in code in Blender 5.2 by Claude Code. Collection `Villa` is the export; collection
  `Dog` is a style reference for the coded dog of task 9.40 (not exported).
- Export: glTF binary, selection = collection `Villa`, apply modifiers, +Y up, meshopt compression on,
  Draco off, extras on. Meshes are joined per material (14 meshes, so 14 draw calls).
- Result 24 Nov 2026: 351 KB, 17,740 triangles, 14 meshes, 16 anchor empties. Budget (9.36): 3 MB,
  60,000 triangles, 40 draw calls.
- Anchors (Blender Z up, exported Y up): `gate`, `path_0..6` (gate to villa door, with a branch to the
  pergola), `bench_0..2` under the pergola, `bench_3` by the pool, `pet_0..2`, `villa_door`.
