# Villa source (task 9.36)

- `villa.blend`: built in code in Blender 5.2 by Claude Code. Collection `Villa` is the export; collection
  `Dog` is a style reference for the coded dog of task 9.40 (not exported).
- Export: glTF binary, selection = collection `Villa`, apply modifiers, +Y up, meshopt compression on,
  Draco off, extras on. Meshes are joined per material (14 meshes, so 14 draw calls).
- v2 (24 Nov 2026, interior): hollow ground floor with reception (marble desk, walnut slats, pendants),
  waiting lounge, corridor, three exam rooms with wall screens, and the Rule Room: a cabinet of 20 drawers
  R01-R20, one per rule of the interaction table (our own idea, instead of a body-scan pod that would copy
  an existing clinic). Roof and upper floor are separate meshes `cutaway_roof` and `cutaway_upper` so the
  app can lift them away. Result: 836 KB, 48,968 triangles, 23 meshes, 42 anchors (adds room_* and
  rule_01..rule_20 at the drawer fronts).
- v1: 351 KB, 17,740 triangles, 14 meshes, 16 anchor empties. Budget (9.36): 3 MB,
  60,000 triangles, 40 draw calls.
- Anchors (Blender Z up, exported Y up): `gate`, `path_0..6` (gate to villa door, with a branch to the
  pergola), `bench_0..2` under the pergola, `bench_3` by the pool, `pet_0..2`, `villa_door`.
