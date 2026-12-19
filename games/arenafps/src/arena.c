/* The arenas. The layout (rooms, corridors, open halls, doors, roofs, stairs, jump pads, spawns, items) is data: tools/make-levels.mjs
 * writes levels/<name>.cwscene, bakes its CSG shapes with the engine's cwcsg tool into levels/<name>_<root>.cwcsg, and writes
 * levels/<name>.lvl for what the game places itself. Here the baked meshes become the level's drawn meshes (one per surface
 * kind, with the dressing of that kind) and Box3D mesh shapes (collision, shots and the navmesh read the same triangles); the
 * outer shell and what hangs on it stay boxes. Each arena has its own palette, materials and mood. */
#include <time.h>

#include "cartwheel/csg.h"
#include "cartwheel/profile.h"
#include "game.h"
#include "crowd.h"
#include "cartwheel/quality.h"

arena A;

const arena_info ARENA_INFO[ARENAS] = {
  { "FOUNDRY", "a core hall, side halls, a ring corridor and the roofs over it all" },
  { "COURTYARD", "four houses, streets, a plaza, bridges from roof to roof" },
  { "TERRACES", "a flooded pit, ledges, tunnels and the terrace above" },
  { "FARMLANDS", "open country: five command posts, ruined farms and lanes over low hills" },
  { "SKYVAULT", "twin observatories over a gorge, a high bridge and two hidden crossings" },
};

typedef struct palette {
  cw_color floor, wall, trim, accent, sky_top, sky_bottom;
  float sun, ambient;
  t3_vec3 sun_rot;
  cw_color sun_color;
} palette;

static palette PAL[ARENAS] = {
  { { 0.30f, 0.30f, 0.32f, 1 }, { 0.46f, 0.44f, 0.42f, 1 }, { 1.0f, 0.45f, 0.1f, 1 }, { 0.65f, 0.3f, 0.12f, 1 },
    { 0.2f, 0.34f, 0.6f, 1 }, { 0.45f, 0.5f, 0.6f, 1 }, 4.0f, 0.5f, { -0.9f, 0.6f, 0 }, { 1, 0.92f, 0.8f, 1 } },
  { { 0.42f, 0.38f, 0.32f, 1 }, { 0.62f, 0.5f, 0.38f, 1 }, { 0.1f, 0.8f, 0.9f, 1 }, { 0.3f, 0.45f, 0.35f, 1 },
    { 0.3f, 0.45f, 0.75f, 1 }, { 0.7f, 0.72f, 0.75f, 1 }, 4.5f, 0.55f, { -1.0f, -0.5f, 0 }, { 1, 0.95f, 0.85f, 1 } },
  { { 0.25f, 0.33f, 0.28f, 1 }, { 0.4f, 0.42f, 0.46f, 1 }, { 0.9f, 0.9f, 0.2f, 1 }, { 0.2f, 0.4f, 0.5f, 1 },
    { 0.12f, 0.15f, 0.3f, 1 }, { 0.4f, 0.3f, 0.35f, 1 }, 2.6f, 0.45f, { -0.55f, 0.9f, 0 }, { 1, 0.6f, 0.4f, 1 } },
  { { 0.32f, 0.33f, 0.24f, 1 }, { 0.55f, 0.52f, 0.47f, 1 }, { 0.95f, 0.75f, 0.2f, 1 }, { 0.4f, 0.42f, 0.38f, 1 },
    { 0.3f, 0.46f, 0.75f, 1 }, { 0.68f, 0.72f, 0.78f, 1 }, 4.5f, 0.55f, { -0.8f, 0.4f, 0 }, { 1, 0.95f, 0.86f, 1 } },
  { { .36f, .34f, .35f, 1 }, { .62f, .5f, .38f, 1 }, { .12f, .77f, .95f, 1 }, { .3f, .44f, .48f, 1 },
    { .32f, .55f, .92f, 1 }, { .75f, .78f, .85f, 1 }, 4, .55f, { -1, -.5f, 0 }, { 1, .95f, .85f, 1 } },
};

static cw_node mesh_box(t3_vec3 center, t3_vec3 size, cw_color c, t3_quat q, float rough, bool shadow) {
  cw_node n = cw_node_new("MeshInstance3D", "Box");
  cw_node_set(n, "primitive", cw_val_enum("BOX"));
  cw_node_set(n, "size", cw_val_vec3(size.x, size.y, size.z));
  cw_node_set(n, "color", cw_val_color(c.r, c.g, c.b, 1));
  cw_node_set(n, "roughness", cw_val_float(rough));
  cw_node_set(n, "cast_shadow", cw_val_bool(shadow));
  cw_node_set(n, "receive_shadow", cw_val_bool(true));
  cw_node3d_set_position(n, center);
  cw_node3d_set_quaternion(n, q);
  cw_node_add_child(A.root, n);
  return n;
}

static void body_box(t3_vec3 center, t3_vec3 size, t3_quat q) {
  cw_body3d_def bd = cw_body3d_default_def();
  bd.type = CW_BODY_STATIC;
  bd.position = center;
  bd.rotation = q;
  cw_body3d b = cw_body3d_create(A.world, &bd);
  cw_shape3d_def sd = cw_shape3d_default_def();
  cw_shape3d_box(b, &sd, v3(size.x / 2, size.y / 2, size.z / 2), cw_xform3_identity());
}

enum { K_FLOOR, K_WALL, K_ACCENT, K_METAL, K_CRATE, K_LEAF, K_CLAD, K_TRIM, K_GRATE, K_WINDOW, K_GIRDER, K_PILLAR, K_PAINT, K_LAMP, K_KINDS };
static float tune(const char *name, float def);
#define LAMP_REACH_VL (tune("reach_vl", 0.55f))
#define LAMP_REACH_LOW (tune("reach_low", 0.55f))
/* the glow behind each arena's windows (linear) and the colour of its practical lamps (sRGB) */
static const float WINDOW_GLOW[ARENAS][3] = { { .55f, 1.15f, 1.62f }, { 1.6f, 1.0f, 0.45f }, { 1.8f, 1.2f, 0.65f }, { 1.6f, 1.0f, 0.45f }, { .24f, .8f, 1 } };
static const float LAMP_RGB[ARENAS][3] = { { 1.0f, 0.66f, 0.34f }, { 1.0f, 0.7f, 0.35f }, { 1.0f, 0.75f, 0.45f }, { 1.0f, 0.7f, 0.35f }, { .24f, .8f, 1 } };
static mesh_build MB[K_KINDS];
static float TINT[K_KINDS][3];

/* each arena's materials per kind: texture set, metres a repeat, roughness and metalness factors (the maps carry the detail),
 * normal strength, and a tint (sRGB; the new sets carry their own colour, so most tints are white) */
typedef struct kmat { int tex; float uvm, rough, metal, normal; float tint[3]; } kmat;
static const kmat KMAT[ARENAS][K_KINDS] = {
  { /* FOUNDRY: slab floor, board-formed concrete shell, blue-grey steel cladding, tread plate deck, hazard trims, red girders */
    [K_FLOOR] = { TEX_SLAB, 4, .78f, 0, .82f, { .85f, .91f, .96f } },
    [K_WALL] = { TEX_FORMED, 4, 1, 0, 1, { 0.95f, 0.93f, 0.9f } },
    [K_ACCENT] = { TEX_TREAD, 2, 1, 0.75f, 1, { 1, 1, 1 } },
    [K_METAL] = { TEX_STEEL, 2, 0.9f, 0.85f, 1, { 0.75f, 0.76f, 0.8f } },
    [K_CRATE] = { TEX_WOOD, 4, 1, 0, 1, { 1, 0.9f, 0.75f } },
    [K_LEAF] = { TEX_GRASS, 4, 1, 0, 1, { 0.5f, 0.7f, 0.4f } },
    [K_CLAD] = { TEX_PANEL_STEEL, 4, 1, 0.1f, 1, { 1, 1, 1 } },
    [K_TRIM] = { TEX_HAZARD, 1, 1, 0.1f, 1, { 1, 1, 1 } },
    [K_GRATE] = { TEX_GRATE, 1, 1, 0.7f, 1, { 1, 1, 1 } },
    [K_WINDOW] = { TEX_WINDOWS, 3, 1, 0, 0.5f, { 0.12f, 0.12f, 0.13f } },
    [K_GIRDER] = { TEX_PANEL_RED, 4, 0.9f, 0.2f, 0.6f, { 1, 1, 1 } },
    [K_PILLAR] = { TEX_FORMED, 4, 1, 0, 1, { 0.85f, 0.85f, 0.85f } },
    [K_PAINT] = { TEX_PAINT, 1, 1, 0, 1, { 1, 1, 1 } },
    [K_LAMP] = { TEX_GLASS, 1, 1, 0, 0.3f, { 1, 1, 1 } },
  },
  { /* COURTYARD: sandstone tiles, ashlar shell, plaster houses, timber trims, slate roofs */
    [K_FLOOR] = { TEX_TILES_SAND, 4.35f, 1, 0, .74f, { 1, 1, 1 } },
    [K_WALL] = { TEX_BLOCKS, 3.2f, 1, 0, .78f, { 1, 1, 1 } },
    [K_ACCENT] = { TEX_TILES_SLATE, 4, 1, 0, 1, { 0.9f, 0.85f, 0.8f } },
    [K_METAL] = { TEX_STEEL, 2, 0.9f, 0.8f, 1, { 0.55f, 0.52f, 0.5f } },
    [K_CRATE] = { TEX_WOOD, 4, 1, 0, 1, { 1, 0.9f, 0.75f } },
    [K_LEAF] = { TEX_GRASS, 4, 1, 0, 1, { 0.45f, 0.7f, 0.35f } },
    [K_CLAD] = { TEX_PLASTER, 4, 1, 0, 1, { 1, 1, 1 } },
    [K_TRIM] = { TEX_WOOD, 2, 1, 0, 1, { 0.75f, 0.55f, 0.4f } },
    [K_GRATE] = { TEX_GRATE, 1, 1, 0.7f, 1, { 1, 1, 1 } },
    [K_WINDOW] = { TEX_WINDOWS, 2, 1, 0, 0.5f, { 0.12f, 0.12f, 0.13f } },
    [K_GIRDER] = { TEX_WOOD, 4, 1, 0, 1, { 0.6f, 0.45f, 0.35f } },
    [K_PILLAR] = { TEX_BLOCKS, 4, 1, 0, 1, { 0.95f, 0.95f, 0.95f } },
    [K_PAINT] = { TEX_PAINT, 1, 1, 0, 1, { 1, 1, 1 } },
    [K_LAMP] = { TEX_GLASS, 1, 1, 0, 0.3f, { 1, 1, 1 } },
  },
  { /* TERRACES: slate tiles, formed concrete, teal panels, hazard lips */
    [K_FLOOR] = { TEX_WET_SLATE, 5.6f, 1, 0, 1, { 1, 1, 1 } },
    [K_WALL] = { TEX_SLAB, 2.5f, 1, 0, 1, { 0.92f, 0.92f, 0.95f } }, /* at 4 m a repeat its pits blur into blocks at arm's length */
    [K_ACCENT] = { TEX_PANEL_TEAL, 4, 1, 0.1f, 1, { 1, 1, 1 } },
    [K_METAL] = { TEX_STEEL, 2, 0.9f, 0.85f, 1, { 0.42f, 0.44f, 0.47f } },
    [K_CRATE] = { TEX_WOOD, 4, 1, 0, 1, { 1, 0.9f, 0.75f } },
    [K_LEAF] = { TEX_GRASS, 4, 1, 0, 1, { 0.45f, 0.65f, 0.4f } },
    [K_CLAD] = { TEX_PANEL_TEAL, 4, 1, 0.1f, 1, { 1, 1, 1 } },
    [K_TRIM] = { TEX_HAZARD, 1, 1, 0.1f, 1, { 1, 1, 1 } },
    [K_GRATE] = { TEX_GRATE, 1, 1, 0.7f, 1, { 1, 1, 1 } },
    [K_WINDOW] = { TEX_WINDOWS, 3, 1, 0, 0.5f, { 0.12f, 0.12f, 0.13f } },
    [K_GIRDER] = { TEX_PANEL_STEEL, 4, 0.9f, 0.2f, 0.6f, { 1, 1, 1 } },
    [K_PILLAR] = { TEX_FORMED, 4, 1, 0, 1, { 0.85f, 0.85f, 0.85f } },
    [K_PAINT] = { TEX_PAINT, 1, 1, 0, 1, { 1, 1, 1 } },
    [K_LAMP] = { TEX_GLASS, 1, 1, 0, 0.3f, { 1, 1, 1 } },
  },
  { /* FARMLANDS (the Battle map): grass fields, churned dirt lanes, gravel at the posts, stone ruins and field walls,
     * cast concrete cover, painted capture rings (the ground is the level's own meshes: levels/battle_*.cwcsg) */
    [K_FLOOR] = { TEX_FIELD, 3.8f, 1, 0, .76f, { 1, 1, 1 } },
    [K_WALL] = { TEX_FIELDSTONE, 2.95f, 1, 0, .89f, { .96f, .95f, .93f } },
    [K_ACCENT] = { TEX_FORMED, 4, 1, 0, 1, { 0.9f, 0.9f, 0.88f } },
    [K_METAL] = { TEX_STEEL, 2, 0.9f, 0.85f, 1, { 0.5f, 0.5f, 0.52f } },
    [K_CRATE] = { TEX_WOOD, 4, 1, 0, 1, { 1, 0.9f, 0.75f } },
    [K_LEAF] = { TEX_GRASS, 4, 1, 0, 2, { 0.78f, 0.84f, 0.66f } },
    [K_CLAD] = { TEX_GNEISS, 3, 1, 0, .85f, { 1, 1, 1 } },
    [K_TRIM] = { TEX_PAINT, 1, 1, 0, 1, { 0.92f, 0.9f, 0.85f } },
    [K_GRATE] = { TEX_GRATE, 1, 1, 0.7f, 1, { 1, 1, 1 } },
    [K_WINDOW] = { TEX_WINDOWS, 2, 1, 0, 0.5f, { 0.12f, 0.12f, 0.13f } },
    [K_GIRDER] = { TEX_WOOD, 4, 1, 0, 1, { 0.6f, 0.45f, 0.35f } },
    [K_PILLAR] = { TEX_FIELDSTONE, 3.25f, 1, 0, .89f, { .81f, .81f, .74f } },
    [K_PAINT] = { TEX_PAINT, 1, 1, 0, 1, { 1, 1, 1 } },
    [K_LAMP] = { TEX_GLASS, 1, 1, 0, 0.3f, { 1, 1, 1 } },
  },
  { /* SKYVAULT: limestone, brass, basalt and the spring bed */
    [K_FLOOR] = { TEX_TILES_SAND, 4.35f, 1, 0, .74f, { 1, 1, 1 } },
    [K_WALL] = { TEX_BLOCKS, 3.2f, 1, 0, .78f, { 1, 1, 1 } },
    [K_ACCENT] = { TEX_TILES_SLATE, 4, 1, 0, 1, { 0.9f, 0.85f, 0.8f } },
    [K_METAL] = { TEX_STEEL, 2, 0.9f, 0.8f, 1, { 0.55f, 0.52f, 0.5f } },
    [K_CRATE] = { TEX_WOOD, 4, 1, 0, 1, { 1, 0.9f, 0.75f } },
    [K_LEAF] = { TEX_STREAM, 3.1f, .89f, 0, .83f, { .93f, .94f, .89f } },
    [K_CLAD] = { TEX_GNEISS, 3.7f, 1, 0, .84f, { .78f, .85f, .86f } },
    [K_TRIM] = { TEX_STEEL, 2, .7f, .6f, 1, { 0.75f, 0.55f, 0.4f } },
    [K_GRATE] = { TEX_GRATE, 1, 1, 0.7f, 1, { 1, 1, 1 } },
    [K_WINDOW] = { TEX_WINDOWS, 2, 1, 0, 0.5f, { 0.12f, 0.12f, 0.13f } },
    [K_GIRDER] = { TEX_WOOD, 4, 1, 0, 1, { 0.6f, 0.45f, 0.35f } },
    [K_PILLAR] = { TEX_BLOCKS, 4, 1, 0, 1, { 0.95f, 0.95f, 0.95f } },
    [K_PAINT] = { TEX_PAINT, 1, 1, 0, 1, { 1, 1, 1 } },
    [K_LAMP] = { TEX_GLASS, 1, 1, 0, 0.3f, { 1, 1, 1 } },
  },
};
static const kmat *KM; /* this arena's row */
static const t3_quat QI = { 0, 0, 0, 1 };
static cw_value val_vec4(float a, float b, float c, float d) { cw_value v = { CW_T_VEC4 }; v.v[0] = a, v.v[1] = b, v.v[2] = c, v.v[3] = d; return v; }
static void pickup_model(cw_node into, int kind);

static void grow(t3_vec3 lo, t3_vec3 hi) {
  if (lo.x < A.bounds_min.x) A.bounds_min.x = lo.x;
  if (lo.y < A.bounds_min.y) A.bounds_min.y = lo.y;
  if (lo.z < A.bounds_min.z) A.bounds_min.z = lo.z;
  if (hi.x > A.bounds_max.x) A.bounds_max.x = hi.x;
  if (hi.y > A.bounds_max.y) A.bounds_max.y = hi.y;
  if (hi.z > A.bounds_max.z) A.bounds_max.z = hi.z;
}

/* a block with its bottom at y0, x/z centre, size sx sy sz */
static void block(float x, float y0, float z, float sx, float sy, float sz, int kind) {
  t3_vec3 ctr = v3(x, y0 + sy / 2, z), sz3 = v3(sx, sy, sz);
  body_box(ctr, sz3, QI);
  mb_box(&MB[kind], ctr, QI, sz3, KM[kind].uvm, TINT[kind]);
  grow(v3(x - sx / 2, y0, z - sz / 2), v3(x + sx / 2, y0 + sy, z + sz / 2));
}

/* a glowing strip, drawn only */
static void strip(float x, float y, float z, float sx, float sy, float sz, cw_color c, float glow) {
  cw_node n = mesh_box(v3(x, y, z), v3(sx, sy, sz), c, QI, 0.4f, false);
  cw_node_set(n, "emissive", cw_val_color(c.r * glow, c.g * glow, c.b * glow, 1));
}

/* a ramp from (x, y0, z) rising `rise` over `len` metres along dir (0 +x, 1 -x, 2 +z, 3 -z), width w */
static void ramp(float x, float y0, float z, float len, float rise, float w, int dir, int kind) {
  float a = cw_atan2(rise, len), l = sqrtf(len * len + rise * rise), th = 0.4f; /* cw_atan2: libm differs by host, the collision must not */
  float sn, cs;
  cw_sincos(a * 0.5f, &sn, &cs);
  float ca, sa;
  cw_sincos(a, &sa, &ca);
  t3_quat q;
  t3_vec3 size, ctr;
  float mx = len * 0.5f, my = rise * 0.5f;
  switch (dir) {
    case 0: q = (t3_quat){ 0, 0, sn, cs }; size = v3(l, th, w); ctr = v3(x + mx + sa * th / 2, y0 + my - ca * th / 2, z); break;
    case 1: q = (t3_quat){ 0, 0, -sn, cs }; size = v3(l, th, w); ctr = v3(x - mx - sa * th / 2, y0 + my - ca * th / 2, z); break;
    case 2: q = (t3_quat){ -sn, 0, 0, cs }; size = v3(w, th, l); ctr = v3(x, y0 + my - ca * th / 2, z + mx + sa * th / 2); break;
    default: q = (t3_quat){ sn, 0, 0, cs }; size = v3(w, th, l); ctr = v3(x, y0 + my - ca * th / 2, z - mx - sa * th / 2); break;
  }
  body_box(ctr, size, q);
  int n = rise > 0.5f ? (int)ceilf(rise / 0.25f) : 0;
  if (!n) {
    mb_box(&MB[kind], ctr, q, size, KM[kind].uvm, TINT[kind]);
    return;
  }
  /* drawn as a flight of steps (the collision stays the smooth ramp: the line runs through the middle of each tread),
   * hazard nosings, and steel stringers along both sides */
  float tread = len / (float)n, riser = rise / (float)n;
  float ax = dir == 0 ? 1.f : dir == 1 ? -1.f : 0, az = dir == 2 ? 1.f : dir == 3 ? -1.f : 0;
  for (int i = 0; i < n; i++) {
    float d = ((float)i + 0.5f) * tread, top = ((float)i + 0.5f) * riser;
    t3_vec3 c = v3(x + ax * d, y0 + top * 0.5f, z + az * d);
    t3_vec3 sz = ax != 0 ? v3(tread, top, w) : v3(w, top, tread);
    mb_box(&MB[kind], c, QI, sz, KM[kind].uvm, TINT[kind]);
    float e = (float)i * tread + 0.04f; /* the nosing at the step's front edge */
    t3_vec3 nc = v3(x + ax * e, y0 + top - 0.02f, z + az * e);
    t3_vec3 ns = ax != 0 ? v3(0.09f, 0.05f, w + 0.01f) : v3(w + 0.01f, 0.05f, 0.09f);
    mb_box(&MB[K_TRIM], nc, QI, ns, KM[K_TRIM].uvm, TINT[K_TRIM]);
  }
  for (int sgn = -1; sgn <= 1; sgn += 2) {
    t3_vec3 off = ax != 0 ? v3(0, 0.12f, sgn * (w / 2 + 0.04f)) : v3(sgn * (w / 2 + 0.04f), 0.12f, 0);
    t3_vec3 ss = ax != 0 ? v3(l, 0.42f, 0.08f) : v3(0.08f, 0.42f, l);
    mb_box(&MB[K_METAL], v3add(ctr, off), q, ss, KM[K_METAL].uvm, TINT[K_METAL]);
  }
}


/* ── props: pieces of assets/models/props.glb (tools/blender/props.py), named "<prop>__<material>", merged into the level meshes ── */
typedef struct prop_piece { char prop[24]; int kind; float rgb[3]; float uv; t3_geometry *geo; } prop_piece;
static prop_piece PP[96];
static int npp;
static t3_gltf *PROPS;

static int kind_of_material(const char *m, float *uv) {
  *uv = 0.5f;
  if (!strcmp(m, "crate") || !strcmp(m, "crate_frame")) return K_CRATE;
  if (!strcmp(m, "hedge")) return K_LEAF;
  if (!strcmp(m, "concrete")) { *uv = 0.25f; return K_WALL; }
  if (!strcmp(m, "paint") || !strcmp(m, "barrel")) { *uv = 1.0f; return K_PAINT; }
  return K_METAL;
}

static void props_scan(t3_object *o) {
  if (o->type == T3_MESH && o->name && strstr(o->name, "__") && npp < (int)(sizeof PP / sizeof *PP)) {
    t3_mesh *me = (t3_mesh *)o;
    prop_piece *p = &PP[npp++];
    const char *sep = strstr(o->name, "__");
    size_t n = (size_t)(sep - o->name);
    if (n >= sizeof p->prop) n = sizeof p->prop - 1;
    memcpy(p->prop, o->name, n), p->prop[n] = 0;
    char matname[32];
    snprintf(matname, sizeof matname, "%s", sep + 2);
    char *dot = strchr(matname, '.');
    if (dot) *dot = 0;
    p->kind = kind_of_material(matname, &p->uv);
    t3_color c = me->materials[0]->color;
    p->rgb[0] = c.r, p->rgb[1] = c.g, p->rgb[2] = c.b;
    p->geo = me->geometry;
  }
  for (int i = 0; i < o->child_count; i++) props_scan(o->children[i]);
}

static void props_load(void) {
  if (PROPS) return;
  size_t len;
  void *glb = cw_asset_load("models/props.glb", &len);
  if (!glb) { cw_error("arenafps: models/props.glb missing"); return; }
  PROPS = t3_gltf_parse(glb, len, NULL, NULL);
  free(glb);
  if (PROPS) props_scan(PROPS->scene);
}

/* put a prop (visual only) at x, y0 (its base), z turned by yaw and scaled */
static void prop(const char *name, float x, float y0, float z, float yaw, float sx, float sy, float sz) {
  for (int i = 0; i < npp; i++) {
    prop_piece *p = &PP[i];
    if (strcmp(p->prop, name)) continue;
    const float *rgb = p->kind == K_WALL ? TINT[K_WALL] : p->kind == K_ACCENT ? TINT[K_ACCENT] : p->rgb;
    mb_add_geo(&MB[p->kind], p->geo, v3(x, y0, z), yaw, v3(sx, sy, sz), rgb, p->uv);
  }
}
/* the same, with a collision box (hx, hy, hz full size, standing on y0) so shots, movement and the navmesh agree */
/* the grounding check (tests/arenafps-grounding.mjs): every solid prop stands on something. arena_ground_check runs on the first
 * tick (the world answers rays once it has stepped): a ray down just off each corner of its footprint must find a surface
 * within 3 cm of its base; a prop can overhang an edge, so one corner is enough. ARENA_PROP_LIFT=1, the control, lifts the first by 0.5 m */
static struct { t3_vec3 p; float h; } STAND[256];
static int nstand;
void arena_ground_check(void) {
  A.prop_count = nstand, A.prop_floating = 0;
  for (int i = 0; i < nstand; i++) {
    bool stands = false;
    for (int k = 0; k < 4 && !stands; k++) {
      float h = STAND[i].h * 0.5f + 0.04f;
      t3_vec3 from = v3add(STAND[i].p, v3(k & 1 ? h : -h, 0.04f, k & 2 ? h : -h)), hit;
      stands = arena_ray(from, v3add(from, v3(0, -0.07f, 0)), &hit, NULL);
    }
    if (!stands) {
      A.prop_floating++;
      cw_error("arenafps: a %.1f m prop floats at %.2f %.2f %.2f", (double)STAND[i].h, (double)STAND[i].p.x, (double)STAND[i].p.y, (double)STAND[i].p.z);
    }
  }
}
static void foundry_console(float x, float y, float z, float yaw);
static void field_barrier(float x,float y,float z,float yaw);
static void field_crate(float x,float y,float z,float yaw,float s);
static void field_drum_paint(float x,float y,float z,float yaw);
static void solid_prop(const char *name, float x, float y0, float z, float yaw, float sx, float sy, float sz, float hx, float hy, float hz) {
  {
    static int lift = -1;
    if (lift < 0) lift = getenv("ARENA_PROP_LIFT") && atoi(getenv("ARENA_PROP_LIFT"));
    if (lift && nstand == 0) y0 += 0.5f;
    if (nstand < 256) STAND[nstand].p = v3(x, y0, z), STAND[nstand].h = hx < hz ? hx : hz, nstand++;
  }
  if (!strcmp(name,"console")) foundry_console(x,y0,z,yaw);
  else if (A.id==ARENA_BATTLE && !strcmp(name,"jersey")) field_barrier(x,y0,z,yaw);
  else if (A.id==ARENA_BATTLE && (!strcmp(name,"crate") || !strcmp(name,"crate_s"))) field_crate(x,y0,z,yaw,hx);
  else prop(name, x, y0, z, yaw, sx, sy, sz);
  if (A.id==ARENA_BATTLE && !strcmp(name,"barrel")) field_drum_paint(x,y0,z,yaw);
  float sn, cs;
  cw_sincos(yaw * 0.5f, &sn, &cs);
  t3_quat q = { 0, sn, 0, cs };
  body_box(v3(x, y0 + hy / 2, z), v3(hx, hy, hz), q);
  grow(v3(x - hx / 2, y0, z - hz / 2), v3(x + hx / 2, y0 + hy, z + hz / 2));
}

/* a plain visual box in a kind (trim, skirting, cornices): no collision */
static void trim(float x, float y0, float z, float sx, float sy, float sz, int kind, float yaw) {
  float sn, cs;
  cw_sincos(yaw * 0.5f, &sn, &cs);
  mb_box(&MB[kind], v3(x, y0 + sy / 2, z), (t3_quat){ 0, sn, 0, cs }, v3(sx, sy, sz), KM[kind].uvm, TINT[kind]);
}

/* an accent light: coloured, short range, cheap (no shadow) */
static cw_node accent_light(float x, float y, float z, float r, float g, float b, float energy, float range) {
  if (tune("accent", 1) < 0.5f) return (cw_node){ 0 }; /* ARENA_T_accent=0 (autopilot): measuring the lights' cost */
  cw_node l = cw_node_new("OmniLight3D", "Accent");
  cw_node_set(l, "color", cw_val_color(r, g, b, 1));
  cw_node_set(l, "energy", cw_val_float(energy));
  cw_node_set(l, "range", cw_val_float(range * tune("arange", 1)));
  /* Fog takes the first eight lights in tree order. Reserve it for the sun,
   * the four perimeter floods (15 m), the centre fill and Skyvault's
   * tunnel lights. Short-range fixtures still illuminate surfaces. */
  if (range < 15 && A.id != ARENA_SKYVAULT) cw_node_set(l, "fog_energy", cw_val_float(0));
  cw_node3d_set_position(l, v3(x, y, z));
  cw_node_add_child(A.root, l);
  return l;
}

/* a wall floodlight: bracket and hood from props, a glowing lens and a light; dir yaw faces into the arena */
static void floodlight(float x, float y, float z, float yaw, cw_color c, float energy) {
  prop("lamp", x, y, z, yaw, 1, 1, 1);
  float sn, cs;
  cw_sincos(yaw, &sn, &cs);
  float fx = -sn * 0.68f, fz = -cs * 0.68f; /* the lens sits 0.68 m out along the lamp's front */
  cw_node lens = mesh_box(v3(x + fx, y + 0.1f, z + fz), v3(0.36f, 0.18f, 0.02f), c, (t3_quat){ 0, sinf(yaw * 0.5f), 0, cosf(yaw * 0.5f) }, 0.3f, false);
  cw_node_set(lens, "emissive", cw_val_color(c.r * 8, c.g * 8, c.b * 8, 1));
  if (tune("flood", 1) > 0.5f) accent_light(x + fx * 1.5f, y - 0.2f, z + fz * 1.5f, c.r, c.g, c.b, energy, 15);
}

static void spawn_at(float x, float y, float z) {
  if (A.nspawns < MAX_SPAWNS) A.spawns[A.nspawns++] = v3(x, y, z);
}
static void item_at(int kind, float x, float y, float z) {
  if (A.nitems < MAX_ITEMS) A.items[A.nitems++] = (item){ .kind = kind, .pos = v3(x, y, z) };
}

/* the walls round the arena, half = half the side */
static void shell_walls(float half, float h, int wall, int floor, cw_color trim) {
  block(0, -1, 0, half * 2 + 2, 1, half * 2 + 2, floor);
  block(0, 0, -half - 0.5f, half * 2 + 2, h, 1, wall);
  block(0, 0, half + 0.5f, half * 2 + 2, h, 1, wall);
  block(-half - 0.5f, 0, 0, 1, h, half * 2, wall);
  block(half + 0.5f, 0, 0, 1, h, half * 2, wall);
  if (A.id == 2) return; /* Gallery windows and route signs have their own lighting. */
  strip(0, 2.2f, -half + 0.1f, half * 2 - 2, 0.08f, 0.05f, trim, 2.5f);
  strip(0, 2.2f, half - 0.1f, half * 2 - 2, 0.08f, 0.05f, trim, 2.5f);
  strip(-half + 0.1f, 2.2f, 0, 0.05f, 0.08f, half * 2 - 2, trim, 2.5f);
  strip(half - 0.1f, 2.2f, 0, 0.05f, 0.08f, half * 2 - 2, trim, 2.5f);
}


/* ── dressing: visual only (no collision), against the walls or above reach ── */

/* one wall's frame: w 0..3 (north, south, west, east); n = into the arena, t = along the wall, c = the inner face's centre */
typedef struct wall_frame { float yaw, nx, nz, tx, tz, cx, cz; } wall_frame;
static wall_frame wall_of(int w, float half) {
  const float PI = 3.14159265f;
  wall_frame f;
  f.yaw = w == 0 ? PI : w == 1 ? 0 : w == 2 ? -PI / 2 : PI / 2; /* the wall's face turned into the arena */
  float sn, cs;
  cw_sincos(f.yaw, &sn, &cs);
  f.nx = -sn, f.nz = -cs, f.tx = cs, f.tz = -sn;
  f.cx = -f.nx * half, f.cz = -f.nz * half;
  return f;
}
/* a box against a wall: s along it, out metres from the face (to its back), y0 up, length along, height, depth out */
static void on_wall(const wall_frame *f, float s, float out, float y0, float len, float hgt, float dep, int kind) {
  float o = out + dep / 2;
  trim(f->cx + f->tx * s + f->nx * o, y0, f->cz + f->tz * s + f->nz * o, len, hgt, dep, kind, f->yaw);
}

typedef struct wall_style {
  float y0;              /* where the walls' visible face starts (a terrace ring hides the foot) */
  int skirt;             /* skirting kind, -1 none */
  float clad_hi;         /* a cladding band up to here (0 none) */
  int pilaster_every;
  float win_lo, win_hi;  /* a window band (win_hi 0 none) */
  int cornice;
} wall_style;

static void wall_dress(float half, float h, const wall_style *st) {
  for (int w = 0; w < 4; w++) {
    wall_frame f = wall_of(w, half);
    if (st->clad_hi > 0) {
      on_wall(&f, 0, 0, st->y0, 2 * half, st->clad_hi - st->y0, 0.06f, K_CLAD);
      on_wall(&f, 0, 0, st->clad_hi - 0.06f, 2 * half, 0.14f, 0.14f, K_METAL); /* a cap rail on the cladding */
    }
    if (st->skirt >= 0) on_wall(&f, 0, 0, st->y0, 2 * half, 0.45f, 0.16f, st->skirt);
    on_wall(&f, 0, 0, h - 0.55f, 2 * half, 0.55f, 0.3f, st->cornice);
    on_wall(&f, 0, 0, h - 0.75f, 2 * half, 0.12f, 0.18f, st->cornice);
    float pe = (float)st->pilaster_every;
    for (float s = -half + pe * 0.5f; s < half; s += pe) {
      on_wall(&f, s, 0, st->y0, 0.8f, h - st->y0 - 0.55f, 0.32f, K_PILLAR);
      on_wall(&f, s, 0, st->y0, 1.0f, 0.6f, 0.4f, K_PILLAR); /* plinth */
      if (st->win_hi > 0 && s + pe < half) { /* a window between this pilaster and the next */
        float c = s + pe * 0.5f, ww = pe - 1.8f, wh = st->win_hi - st->win_lo;
        on_wall(&f, c, 0, st->win_lo - 0.12f, ww + 0.3f, wh + 0.24f, 0.08f, K_METAL);   /* frame */
        on_wall(&f, c, 0.03f, st->win_lo, ww, wh, 0.06f, K_WINDOW);                   /* the glazing, just proud of it */
        on_wall(&f, c, 0, st->win_lo - 0.2f, ww + 0.5f, 0.1f, 0.22f, K_METAL);       /* sill */
      }
    }
  }
}

/* lamps on the walls: a dark housing, a glowing lens and a short warm light each (clustered, no shadow) */
static void wall_lamps(float half, float y, float every, float offset, float energy, float range, int walls_mask) {
  const float *c = LAMP_RGB[A.id];
  for (int w = 0; w < 4; w++) {
    if (!(walls_mask & (1 << w))) continue;
    wall_frame f = wall_of(w, half);
    for (float s = -half + offset; s < half - 0.5f; s += every) {
      /* In the foundry and on the terraces each fitting sits on a 32 cm pilaster. */
      float back = (A.id == 0 || A.id == 2) ? .32f : 0;
      on_wall(&f, s, back, y, 0.6f, 0.26f, 0.22f, K_METAL);
      on_wall(&f, s, back + .22f, y + 0.04f, 0.5f, 0.12f, 0.04f, K_LAMP);
      on_wall(&f, s, back, y - 0.04f, 0.5f, 0.04f, 0.3f, K_LAMP);
      if (tune("walllamps", 1) > 0.5f) accent_light(f.cx + f.tx * s + f.nx * (.6f + back), y - 0.2f, f.cz + f.tz * s + f.nz * (.6f + back), c[0], c[1], c[2], energy, range);
    }
  }
}

/* a maintenance catwalk along a wall at deck height y: grating, edge channel, railings, brackets under it (all above reach) */
static void catwalk(float half, int w, float y, float depth, float from, float to) {
  wall_frame f = wall_of(w, half);
  float len = to - from, mid = (from + to) * 0.5f;
  on_wall(&f, mid, 0, y - 0.06f, len, 0.06f, depth, K_GRATE);
  on_wall(&f, mid, depth - 0.08f, y - 0.22f, len, 0.24f, 0.08f, K_METAL);      /* edge channel */
  on_wall(&f, mid, depth - 0.06f, y, len, 0.1f, 0.03f, K_METAL);                /* toe plate */
  on_wall(&f, mid, depth - 0.07f, y + 1.0f, len, 0.06f, 0.06f, K_METAL);        /* top rail */
  on_wall(&f, mid, depth - 0.06f, y + 0.5f, len, 0.04f, 0.04f, K_METAL);        /* mid rail */
  for (float s = from; s <= to + 0.01f; s += 2.0f) {
    on_wall(&f, s, depth - 0.07f, y, 0.06f, 1.0f, 0.06f, K_METAL);             /* posts */
    on_wall(&f, s, 0, y - 1.2f, 0.12f, 1.0f, 0.12f, K_GIRDER);                 /* bracket upright on the wall */
    on_wall(&f, s, 0, y - 0.28f, 0.12f, 0.22f, depth - 0.1f, K_GIRDER);        /* bracket arm */
  }
}

/* steel roof trusses over the whole arena: I-beams across x every 'every' metres, purlins along z; they throw a shadow lattice */
static void roof_girders(float half, float y, float every) {
  float span = 2 * half + 1;
  for (float z = -half + every * 0.5f; z < half; z += every) {
    trim(0, y, z, span, 0.08f, 0.4f, K_GIRDER, 0);
    trim(0, y + 0.08f, z, span, 0.74f, 0.1f, K_GIRDER, 0);
    trim(0, y + 0.82f, z, span, 0.08f, 0.4f, K_GIRDER, 0);
  }
  for (float x = -half + 2; x < half; x += 4) trim(x, y + 0.9f, 0, 0.14f, 0.22f, span, K_GIRDER, 0);
}

/* flat painted floor markings: a frame of hazard strips (half size, strip width) a hair above the floor at y */
static void floor_frame(float cx, float cz, float hx, float hz, float y, float wdt) {
  trim(cx, y, cz - hz, 2 * hx + wdt, 0.012f, wdt, K_TRIM, 0);
  trim(cx, y, cz + hz, 2 * hx + wdt, 0.012f, wdt, K_TRIM, 0);
  trim(cx - hx, y, cz, wdt, 0.012f, 2 * hz - wdt, K_TRIM, 0);
  trim(cx + hx, y, cz, wdt, 0.012f, 2 * hz - wdt, K_TRIM, 0);
}

static void pipe_runs(float half, float y, int walls_mask) {
  const float PI = 3.14159265f;
  for (int w = 0; w < 4; w++) {
    if (!(walls_mask & (1 << w))) continue;
    float yaw = w == 0 ? PI : w == 1 ? 0 : w == 2 ? -PI / 2 : PI / 2;
    float sn, cs;
    cw_sincos(yaw, &sn, &cs);
    float nx = -sn, nz = -cs, cx = -nx * half, cz = -nz * half, tx = cs, tz = -sn;
    /* From the Terraces deck the conduits are five metres overhead.
     * Four-metre runs halve the distant flange count and keep the
     * gallery steel in the same mesh, below the sector split limit. */
    float span = A.id == 2 ? 4 : 2;
    for (float s = -half + span*.5f; s < half; s += span)
      prop("pipe", cx + tx*s + nx*.4f, y, cz + tz*s + nz*.4f, yaw, span*.5f, 1, 1);
  }
}

static void vents(float half, float y, float every) {
  const float PI = 3.14159265f;
  for (int w = 0; w < 4; w++) {
    float yaw = w == 0 ? PI : w == 1 ? 0 : w == 2 ? -PI / 2 : PI / 2;
    float sn, cs;
    cw_sincos(yaw, &sn, &cs);
    float nx = -sn, nz = -cs, cx = -nx * half, cz = -nz * half, tx = cs, tz = -sn;
    for (float s = -half + every * 0.5f; s < half; s += every) prop("vent", cx + tx * s + nx * 0.02f, y, cz + tz * s + nz * 0.02f, yaw, 1, 1, 1);
  }
}

static void crate_stack(float x, float z, float yaw, float y0) {
  solid_prop("crate", x, y0, z, yaw, 1, 1, 1, 1.0f, 1.0f, 1.0f);
  float sy, cy; /* cw_sincos, not libm: these are collision shapes and every host must place them alike */
  cw_sincos(yaw, &sy, &cy);
  solid_prop("crate", x + 1.05f * cy, y0, z - 1.05f * sy, yaw + 0.1f, 1, 1, 1, 1.0f, 1.0f, 1.0f);
  solid_prop("crate_s", x + 0.3f * cy, y0 + 1.0f, z - 0.3f * sy, yaw + 0.5f, 1, 1, 1, 0.6f, 0.6f, 0.6f);
}
static void barrels(float x, float z, float y0) {
  solid_prop("barrel", x, y0, z, 0, 1, 1, 1, 0.6f, 0.9f, 0.6f);
  solid_prop("barrel", x + 0.65f, y0, z + 0.2f, 1.1f, 1, 1, 1, 0.6f, 0.9f, 0.6f);
  solid_prop("barrel", x + 0.3f, y0, z - 0.6f, 2.2f, 1, 1, 1, 0.6f, 0.9f, 0.6f);
}

/* ── the layout: levels/<name>.lvl and the baked CSG meshes (tools/make-levels.mjs writes both) ── */

static int kind_named(const char *s) {
  static const char *N[K_KINDS] = { "floor", "wall", "accent", "metal", "crate", "leaf", "clad", "trim", "grate", "window", "girder", "pillar", "paint", "lamp" };
  for (int k = 0; k < K_KINDS; k++)
    if (!strcmp(N[k], s)) return k;
  return K_WALL;
}
static int item_named(const char *s) {
  static const char *N[ITEM_KINDS] = { "health", "armor", "scatter", "rocket", "rail", "ammo" };
  for (int k = 0; k < ITEM_KINDS; k++)
    if (!strcmp(N[k], s)) return k;
  return ITEM_AMMO;
}

/* a baked CSG mesh: drawn in its kind's material (merged with that kind's other pieces) and a static Box3D mesh shape, so
 * shots, movement and the navmesh see exactly the drawn walls */
/* Farmlands' ground (levels/battle_grass, _dirt, _gravel: tools/battle-map.mjs) is a grid of 1.25 m from -140 m, each quad
 * split from its (i, j + 1) corner to its (i + 1, j); its heights are kept as the pieces load, so the ground past the field
 * wall answers arena_outside_ground on the very triangles that are drawn (the background battle stands on them) */
#define BG_N 225
#define BG_ORG (-140.0f)
#define BG_SP 1.25f
static float BG_H[BG_N * BG_N];
static bool bg_have;
enum { FIELD_GRASS = 1, FIELD_DIRT = 2, FIELD_GRAVEL = 4 };
static uint8_t field_surface[BG_N * BG_N];
static int field_cell(float x, float z) {
  int i = CW_CLAMP((int)lroundf((x-BG_ORG)/BG_SP), 0, BG_N-1);
  int j = CW_CLAMP((int)lroundf((z-BG_ORG)/BG_SP), 0, BG_N-1);
  return j*BG_N+i;
}
/* Count incident faces at each sample. Each interior point has six. */
static uint8_t field_turf[BG_N*BG_N], field_shingle[BG_N*BG_N];
static bool bg_grid(const char *file, const cw_csg_mesh *m) {
  if (A.id != ARENA_BATTLE || strncmp(file, "battle_", 7) || !(strstr(file, "grass") || strstr(file, "dirt") || strstr(file, "gravel"))) return false;
  int surface = strstr(file,"grass") ? FIELD_GRASS : strstr(file,"dirt") ? FIELD_DIRT : FIELD_GRAVEL;
  for (uint32_t v = 0; v < m->vertex_count; v++) {
    float gx = (m->positions[v * 3] - BG_ORG) / BG_SP, gz = (m->positions[v * 3 + 2] - BG_ORG) / BG_SP;
    int i = (int)lroundf(gx), j = (int)lroundf(gz);
    if (i < 0 || j < 0 || i >= BG_N || j >= BG_N || fabsf(gx - (float)i) > 0.01f || fabsf(gz - (float)j) > 0.01f) continue;
    field_surface[j * BG_N + i] |= surface;
    BG_H[j * BG_N + i] = m->positions[v * 3 + 1];
  }
  for (uint32_t t=0; t<m->index_count; t++) {
    const float *p = m->positions+3*m->indices[t];
    int k = field_cell(p[0],p[2]);
    if (surface == FIELD_GRASS) field_turf[k]++;
    if (surface == FIELD_GRAVEL) field_shingle[k]++;
  }
  bg_have = true;
  return true;
}
static float bg_height(float x, float z) {
  float gx = (x - BG_ORG) / BG_SP, gz = (z - BG_ORG) / BG_SP;
  int i = CW_CLAMP((int)floorf(gx), 0, BG_N - 2), j = CW_CLAMP((int)floorf(gz), 0, BG_N - 2);
  float u = gx - (float)i, v = gz - (float)j;
  float h00 = BG_H[j * BG_N + i], h10 = BG_H[j * BG_N + i + 1], h01 = BG_H[(j + 1) * BG_N + i], h11 = BG_H[(j + 1) * BG_N + i + 1];
  return u + v <= 1 ? h00 + u * (h10 - h00) + v * (h01 - h00) : h11 + (1 - u) * (h01 - h11) + (1 - v) * (h10 - h11);
}

/* Centre lines from the level generator. Distances are in metres, so the
 * tyres leave the same gauge on the diagonal links as on the long flanks. */
typedef struct { float x, z, dx, dz, length; } field_lane;
static field_lane field_lanes[16];
static int field_lane_count;
static void field_add_lane(float x, float z, float x1, float z1) {
  float dx = x1-x, dz = z1-z, len = sqrtf(dx*dx+dz*dz);
  if (len < 1 || field_lane_count >= (int)CW_ARRAY_LEN(field_lanes)) return;
  field_lanes[field_lane_count++] = (field_lane){x,z,dx/len,dz/len,len};
}

typedef struct { float along, end, nx, nz; } field_sample;
static float field_distance(float x, float z, field_sample *hit) {
  float nearest = 1000;
  for (int i=0; i<field_lane_count; i++) {
    const field_lane *l = &field_lanes[i];
    float u = x-l->x, v = z-l->z;
    float d = v*l->dx-u*l->dz;
    if (fabsf(d) >= nearest) continue;
    float s = u*l->dx+v*l->dz, edge = fminf(s,l->length-s);
    float distance = edge < 0 ? sqrtf(d*d+edge*edge) : fabsf(d);
    if (distance >= nearest) continue;
    nearest = distance;
    if (hit) {
      float side = d<0 ? -1 : 1;
      *hit = (field_sample){s,edge,-side*l->dz,side*l->dx};
    }
  }
  return nearest;
}

/* Bisect the hypotenuse of right triangles near the lanes. Each decision
 * depends on the edge midpoint, shared with the other triangle. The bands
 * shrink by more than the distance to the next midpoint so both neighbours
 * reach every split. Interpolate the original plane, UVs and lighting. */
enum { FIELD_SUB = 4, FIELD_ROW = (BG_N-1)*FIELD_SUB+1 };
/* Reuse coincident midpoints. Only one strip of grid squares is live. */
static int field_mid[FIELD_SUB+1][FIELD_ROW];
static void field_triangle(mesh_build *b, int a, int c, int tip, int depth) {
  static const float width[] = { 3.5f, 2.8f, 2.25f, 1.8f };
  float x = .5f*(b->pos[3*a]+b->pos[3*c]), z = .5f*(b->pos[3*a+2]+b->pos[3*c+2]);
  if (depth == (int)CW_ARRAY_LEN(width) || field_distance(x,z,NULL) > width[depth]) {
    mb_tri(b,a,c,tip);
    return;
  }
  int i = (int)lroundf((x-BG_ORG)*(FIELD_SUB/BG_SP));
  int row = (int)lroundf((z-BG_ORG)*(FIELD_SUB/BG_SP)) % (FIELD_SUB+1);
  int m = field_mid[row][i];
  if (!m) {
    float y = .5f*(b->pos[3*a+1]+b->pos[3*c+1]);
    float u = .5f*(b->uv[2*a]+b->uv[2*c]), v = .5f*(b->uv[2*a+1]+b->uv[2*c+1]);
    m = mb_vert(b,v3(x,y,z),v3(0,1,0),u,v);
    for (int j=0; j<3; j++) {
      b->nor[3*m+j] = .5f*(b->nor[3*a+j]+b->nor[3*c+j]);
      b->col[3*m+j] = .5f*(b->col[3*a+j]+b->col[3*c+j]);
    }
    field_mid[row][i] = m;
  }
  field_triangle(b,tip,a,m,depth+1);
  field_triangle(b,c,tip,m,depth+1);
}

static void field_wear(mesh_build *b, int k) {
  float x = b->pos[3*k], z = b->pos[3*k+2];
  field_sample hit = {0};
  float d = field_distance(x,z,&hit), s = hit.along, end = hit.end;
  if (d > 1.75f || end < 8) return;
  float patch = .5f+.28f*cw_sin(.81f*x+.38f*z)+.22f*cw_sin(2.4f*z-1.78f*x);
  float offset = d-.88f-.065f*cw_sin(.72f*s)-.04f*cw_sin(1.35f*s);
  float track = fabsf(offset);
  float rut = cw_clampf(1-track/(.34f+.16f*patch),0,1);
  float ridge = cw_clampf(1-fabsf(track-.44f)*5,0,1);
  float grass = cw_clampf(1-d*1.75f,0,1)*patch;
  float weight = cw_clampf((end-8)*.22f,0,1)*cw_clampf((1.75f-d)*3,0,1);
  /* Tip the two banks toward the wheel line. The sun catches opposite
   * sides as the road turns, without changing the driving surface. */
  float bank = -weight*offset*cw_clampf(1.9f-3.6f*track,0,1)*(1.02f+.58f*patch);
  float *n = b->nor+3*k;
  t3_vec3 normal = v3norm(v3(n[0]+hit.nx*bank,n[1],n[2]+hit.nz*bank));
  n[0]=normal.x; n[1]=normal.y; n[2]=normal.z;
  float *rgb = b->col+3*k;
  /* Dark, compressed wheel paths, pale spoil and a broken grassy crown. */
  float shade = 1+weight*(.69f*ridge-rut*(.54f+.23f*patch));
  rgb[0] *= shade-.13f*grass*weight;
  rgb[1] *= shade+1.54f*grass*weight;
  rgb[2] *= shade+.12f*grass*weight;
}

/* Share the same bands of straw and wet soil between the ground and
 * its foliage. Runoff collects in hollows below the adjacent slopes. */
static float field_dry(float x, float z) {
  float hollow = 0;
  if (fabsf(x)<=135 && fabsf(z)<=135)
    hollow = .25f*(bg_height(x-5,z)+bg_height(x+5,z)+bg_height(x,z-5)+bg_height(x,z+5))-bg_height(x,z);
  return cw_clampf(.48f+.22f*cw_sin(.25f*z+.18f*x+cw_sin(.34f*x))
                  +.18f*cw_sin(.52f*x-.19f*z)+.12f*cw_sin(.88f*z+.55f*x)
                  -.23f*cw_clampf(hollow,-.8f,.8f),0,1);
}

/* Use the same surface weights and moisture as the terrain mesh. Skip
 * platforms and props above the ground even when a wheel touches them. */
float arena_loose_soil(t3_vec3 at) {
  if (A.id!=ARENA_BATTLE || !bg_have || fabsf(at.y-bg_height(at.x,at.z))>.12f) return -1;
  int k=field_cell(at.x,at.z);
  float turf=field_surface[k]==FIELD_GRASS ? 1 : field_turf[k]/6.f;
  return (1-.57f*turf)*(.44f+.56f*field_dry(at.x,at.z));
}

/* Soil thins where the hillside cuts across a tilted rock bed. Use world
 * elevation for the beds so the same seam wraps around a spur. */
static float field_exposure(float x, float z, float y, float up) {
  if (up>.973f || fabsf(x)>105 || fabsf(z)>105) return 0;
  float bed=y-.082f*x+.047f*z+.28f*cw_sin(.53f*z-.28f*x);
  float band=.59f+.28f*cw_sin(2.9f*bed)+.16f*cw_sin(5.5f*bed+z*.4f);
  return cw_clampf((.973f-up)*12,0,1)*band;
}

/* A continuous surface for the field. The original three collision
 * meshes stay separate. Share render vertices, texture coordinates and
 * lighting across lanes, matching the diagonal used by bg_height. */
static void field_ground(void) {
  mesh_build *b = &MB[K_FLOOR];
  int base = b->nv;
  for (int j=0; j<BG_N; j++) for (int i=0; i<BG_N; i++) {
    int k = j*BG_N+i;
    float x = BG_ORG+i*BG_SP, z = BG_ORG+j*BG_SP;
    float dx = bg_height(x-BG_SP,z)-bg_height(x+BG_SP,z);
    float dz = bg_height(x,z-BG_SP)-bg_height(x,z+BG_SP);
    t3_vec3 n = v3norm(v3(dx,2*BG_SP,dz));
    float u = x/KM[K_FLOOR].uvm+.36f*cw_sin(.24f*z+.12f*x)+.12f*cw_sin(.44f*x);
    float v = z/KM[K_FLOOR].uvm+.29f*cw_sin(.22f*x-.13f*z)+.13f*cw_sin(.37f*z);
    int a = mb_vert(b,v3(x,BG_H[k],z),n,u,v);
    float turf = field_surface[k]==FIELD_GRASS ? 1 : field_turf[k]/6.f;
    float gravel = field_shingle[k]/6.f;
    float dirt = 1-turf-gravel;
    float dry = field_dry(x,z);
    float shade = .86f+.17f*cw_sin(.43f*z-.17f*x)+.14f*cw_sin(x+1.74f*z);
    shade *= 1-.22f*turf*cw_clampf((.53f-dry)*4,0,1);
    mb_color(b,a, shade*(turf*(.08f+.79f*dry)+.48f*dirt+.94f*gravel),
                  shade*(turf*(.69f+.23f*dry)+.26f*dirt+.82f*gravel),
                  shade*(turf*(.18f+.026f*dry)+.14f*dirt+.69f*gravel));
    float exposed = field_exposure(x,z,BG_H[k],n.y)*turf;
    float *c=b->col+3*a;
    c[0]+=exposed*(.48f*shade-c[0]);
    c[1]+=exposed*(.37f*shade-c[1]);
    c[2]+=exposed*(.29f*shade-c[2]);
  }
  memset(field_mid,0,sizeof field_mid);
  for (int j=1; j<BG_N; j++) {
    for (int r=1; r<=FIELD_SUB; r++)
      memset(field_mid[((j-1)*FIELD_SUB+r)%(FIELD_SUB+1)],0,sizeof field_mid[0]);
    for (int i=1; i<BG_N; i++) {
      int k = base+j*BG_N+i;
      field_triangle(b,k-1,k-BG_N,k-BG_N-1,0);
      field_triangle(b,k-BG_N,k-1,k,0);
    }
  }
  for (int k=base; k<b->nv; k++) field_wear(b,k);
}

static float sk_rnd(uint32_t *s);

/* Half-buried clusters of weathered stones. Share the gravel batch.
 * Sink each corner into its own triangle even on a convex ridge. */
static void ground_stone(float x, float z, float size, uint32_t *seed, float (*surface)(float,float)) {
  mesh_build *b = &MB[K_CLAD];
  float base = surface(x,z);
  float h = size * (.31f + .29f*sk_rnd(seed));
  float tint = .54f + .46f*sk_rnd(seed);
  int top = mb_vert(b, v3(x,base+h,z), v3(0,1,0), .5f,.5f);
  mb_color(b, top, tint, tint*.95f, tint*.86f);
  /* Low gravel uses one ring so the Farmlands stone batch still fits
   * in one upload. Sample the shoulder height even when omitted to keep
   * the positions of the remaining stones unchanged. */
  bool chip = A.id==ARENA_BATTLE && size<.115f;
  for (int i=0; i<5; i++) {
    float sn, cs;
    cw_sincos(1.256637f*i, &sn, &cs);
    float r = size*(.76f+sk_rnd(seed)*.44f);
    float u = x+sn*r, v = z+cs*r*.73f;
    t3_vec3 n = v3(.8f*sn,.6f,.8f*cs);
    int a = mb_vert(b, v3(u,surface(u,v)-(chip ? .009f : .05f),v), n, .5f+sn*r,.5f+cs*r);
    mb_color(b, a, .24f,.22f,.19f);
    float shoulder = .52f+.4f*sk_rnd(seed);
    if (chip) continue;
    int d = mb_vert(b, v3(x+sn*r*.68f,base+h*shoulder,z+cs*r*.51f), n, .5f+sn*r*.7f,.5f+cs*r*.7f);
    mb_color(b, d, tint*.82f,tint*.75f,tint*.68f);
  }
  for (int i=0; i<5; i++) {
    if (chip) {
      mb_tri(b,top+1+i,top+1+(i+1)%5,top);
      continue;
    }
    int a = top+1+i*2, d = top+1+((i+1)%5)*2;
    mb_quad(b,a,d,d+1,a+1);
    mb_tri(b,a+1,d+1,top);
  }
}

static void field_stone(float x, float z, float size, uint32_t *seed) {
  ground_stone(x,z,size,seed,bg_height);
}

/* Share the opaque ivy batch so distant slopes need no alpha sorting. */
static void field_blades(float x, float z, float height, uint32_t *seed, bool flowers) {
  mesh_build *b = &MB[K_LEAF];
  float dry = .78f*field_dry(x,z)+.22f*sk_rnd(seed), yaw = sk_rnd(seed)*6.2831853f;
  float wind = .22f+.23f*cw_sin(.43f*x+.85f*z);
  /* Two narrow fans, roots following the slope. Give adjacent blades
   * different inclinations so they overlap in profile. */
  for (int j=0; j<2; j++) {
    float sn, cs;
    cw_sincos(yaw+1.82f*j,&sn,&cs);
    float u = x+.072f*sn, v = z+.072f*cs;
    int last = -1;
    float w = .022f+.059f*height;
    /* Two splayed blades fill the rear fan. Spend the extra segments
     * on the tall front blades that stand clear of their neighbours. */
    int blades = j ? 2 : 3;
    for (int i=0; i<=blades; i++) {
      float t = (i-.5f*blades)*w;
      float px = u+t*cs, pz = v+t*sn;
      t3_vec3 root = v3(px,bg_height(px,pz)-.023f,pz);
      t3_vec3 n = v3(.32f*cs,.947f,.32f*sn);
      int a = mb_vert(b,root,n,.42f,.47f);
      mb_color(b,a,.18f,.3f,.13f);
      if (i) {
        float h = height*(.62f+sk_rnd(seed)*.82f);
        float bend = sk_rnd(seed)*.52f-.26f;
        float spread = j ? (i-1.5f)*1.07f : (i-2)*.52f;
        /* Lean the outside leaves lower and give each fan its own silhouette. */
        float rise = 1-.62f*fabsf(spread)+.32f*bend;
        t3_vec3 tip = v3add(root,v3((wind+cs*spread-sn*bend)*h,h*rise,(sn*spread+cs*bend)*h));
        int d = mb_vert(b,tip,n,.42f,.48f);
        float light = .94f+.82f*bend;
        mb_color(b,d,light*(.62f+dry*2.46f),light*(2.22f+dry*.27f),light*(.7f+dry*1.04f));
        if (!j && i==3 && h>.36f) {
          /* In tall clumps the wind catches a longer blade above the
           * neighbours. Keep its lower half upright, then roll the tip. */
          t3_vec3 mid = v3add(root,v3(.28f*(tip.x-px),.64f*h,.28f*(tip.z-pz)));
          int l = mb_vert(b,v3add(mid,v3(-.64f*w*cs,0,-.64f*w*sn)),n,.42f,.475f);
          int r = mb_vert(b,mid,n,.42f,.475f);
          mb_color(b,l,.51f+dry,1.28f,.43f);
          mb_color(b,r,.71f+dry,1.51f,.5f);
          mb_tri(b,last,a,l); mb_tri(b,last,l,a);
          mb_tri(b,l,a,r); mb_tri(b,l,r,a);
          mb_tri(b,l,r,d); mb_tri(b,l,d,r);
        } else {
          mb_tri(b,last,a,d);
          mb_tri(b,a,last,d);
        }
      }
      last = a;
    }
  }
  if (!flowers) return;
  /* Local drifts share one species. A cupped rim around a dark central
   * disc reads as a flower from above and in profile at eye height. */
  float bloom = cw_sin(x*.39f+z*.65f)+cw_sin(x*.7f-z*.33f);
  if (dry < .58f && fabsf(bloom) > 1.04f) {
    float h = height*1.42f+.085f, r = .037f+.032f*dry;
    t3_vec3 c = v3(x+wind*h,bg_height(x,z)+h,z);
    t3_vec3 up = v3(0,1,0);
    int heart = mb_vert(b,c,up,.42f,.48f);
    mb_color(b,heart,.48f,.13f,.04f);
    float y = bg_height(x,z)-.02f;
    /* A narrow three-sided stem keeps its width in profile, including
     * at the top where a triangle would taper away to nothing. */
    int stem = b->nv;
    for (int j=0; j<3; j++) {
      float sn, cs;
      cw_sincos(2.094395f*j+yaw,&sn,&cs);
      t3_vec3 n = v3(.6f*sn,.8f,.6f*cs);
      int base = mb_vert(b,v3(x+.011f*sn,y,z+.011f*cs),n,.42f,.47f);
      int top = mb_vert(b,v3add(c,v3(.007f*sn,0,.007f*cs)),n,.42f,.48f);
      mb_color(b,base,.22f,.47f,.12f);
      mb_color(b,top,1.09f,1.91f,.58f);
    }
    for (int j=0; j<3; j++) {
      int a = stem+2*j, d = stem+2*((j+1)%3);
      mb_quad(b,a,d,d+1,a+1);
    }
    int rim = b->nv;
    for (int j=0; j<10; j++) {
      float sn, cs;
      cw_sincos(.6283185f*j+yaw,&sn,&cs);
      float reach = r*(j%2 ? 1.08f : .63f);
      t3_vec3 p = v3add(c,v3(reach*sn,reach*(.31f+.43f*cs+.35f*(j%2)),reach*cs));
      int t = mb_vert(b,p,up,.42f,.48f);
      float tone = j%2 ? 1 : .61f;
      if (bloom>0) mb_color(b,t,12*tone,.55f*tone,.23f*tone);
      else mb_color(b,t,8*tone,5.1f*tone,6.6f*tone);
    }
    for (int j=0; j<10; j++) mb_tri(b,heart,rim+j,rim+(j+1)%10);
  }
}

static void field_tuft(float x, float z, float height, uint32_t *seed) {
  field_blades(x,z,height,seed,true);
}

/* Low dock leaves spread over damp verges. Each blade has a dark base,
 * an arched centre vein and a tip that clears the local terrain. */
static void field_dock(float x, float z, float h, uint32_t *seed) {
  mesh_build *b = &MB[K_LEAF];
  float y = bg_height(x,z), yaw = sk_rnd(seed)*6.283185f;
  for (int j=0; j<5; j++) {
    float sn, cs;
    cw_sincos(yaw+2.4f*j,&sn,&cs);
    float span = h*(1.12f-.12f*j)*(.82f+.38f*sk_rnd(seed));
    float tip = fmaxf(y+h*(.15f+.145f*j),bg_height(x+sn*span,z+cs*span)+.04f);
    float arch = h*(.14f+.17f*sk_rnd(seed));
    float w = h*(.073f+.06f*sk_rnd(seed));
    float curl = (sk_rnd(seed)-.5f)*h*.35f;
    float light = .52f+.083f*j;
    int a = b->nv;
    for (int i=0; i<6; i++) {
      float u = i==0 ? 0 : i==5 ? 1 : i<=2 ? .38f : .77f;
      float side = (i==0 || i==5 ? 0 : i%2 ? -1 : 1);
      float across = side*w*(u>.6f ? .69f : 1)+curl*u*u;
      float lift = 4*u*(1-u);
      t3_vec3 n = v3norm(v3(-sn*(1-u)+cs*side*.24f,.68f+u,-cs*(1-u)-sn*side*.24f));
      float py = y-.016f+u*(tip-y+.016f)+arch*lift+side*w*(u-.25f);
      int k = mb_vert(b,v3(x+span*sn*u+cs*across,py,z+span*cs*u-sn*across),n,.42f,.47f+.01f*u);
      float c = (.21f+u+.22f*lift)*light;
      mb_color(b,k,c*(.51f+.46f*u),1.69f*c,.65f*c);
    }
    for (int i=0; i<4; i++) {
      mb_tri(b,a+i,a+i+1,a+i+2);
      mb_tri(b,a+i+1,a+i,a+i+2);
    }
  }
}

/* Short broken lips running along the contour. Keep the back buried,
 * with the exposed edge only a handspan above the playable ground. */
static void field_flake(float x, float z, float nx, float nz, float span, uint32_t *seed) {
  mesh_build *b=&MB[K_CLAD];
  float tint=.49f+.36f*sk_rnd(seed), h=.066f+.106f*sk_rnd(seed);
  float skew=.45f*(sk_rnd(seed)-.5f);
  int first=b->nv;
  for (int i=0; i<5; i++) {
    float along=span*((i-2)*.25f+.13f*(sk_rnd(seed)-.5f));
    float depth=span*(.13f+.19f*sk_rnd(seed));
    float u=x-nz*along, v=z+nx*along;
    float rise=h*(.46f+.54f*sk_rnd(seed));
    /* A single buried point closes both faces at each end. */
    if (!i || i==4) {
      float y=bg_height(u,v)-.065f;
      int tip=mb_vert(b,v3(u,y,v),v3(0,1,0),along*.71f,-y*.61f);
      mb_color(b,tip,.28f,.24f,.18f);
      if (i==4) {
        mb_tri(b,tip-4,tip,tip-3);
        mb_tri(b,tip-2,tip,tip-1);
      }
      continue;
    }
    /* Split the edge normal at the fracture. The top catches the sky
     * and the broken face picks up the warm bounce from the soil. */
    for (int j=0; j<4; j++) {
      float d=depth*(j==0 ? -.83f : j==3 ? .72f : .51f)+skew*along;
      float px=u+nx*d,pz=v+nz*d;
      float py=bg_height(px,pz)+(j==0 || j==3 ? -.065f : rise);
      t3_vec3 n=j<2 ? v3(.28f*nx,.96f,.28f*nz) : v3(.8f*nx,.6f,.8f*nz);
      int a=mb_vert(b,v3(px,py,pz),n,along*.71f,(d-py)*.61f);
      float c=tint*(j==0 ? .67f : j==1 ? 1 : j==2 ? .72f : .14f);
      mb_color(b,a,c*1.18f,c*.95f,c*.69f);
    }
    if (i==1) {
      mb_tri(b,first,first+1,first+2);
      mb_tri(b,first,first+3,first+4);
    } else {
      int a=first+1+(i-2)*4;
      mb_quad(b,a,a+4,a+5,a+1);
      mb_quad(b,a+2,a+6,a+7,a+3);
    }
  }
}

/* Separate stream so the scatter never shifts the grass or roadside stones. */
static void field_scree(float x, float z, int k, uint32_t *seed) {
  float dx=BG_H[k-1]-BG_H[k+1], dz=BG_H[k-BG_N]-BG_H[k+BG_N];
  float slope2=dx*dx+dz*dz;
  if (slope2<.25f) return;
  t3_vec3 n=v3norm(v3(dx,2*BG_SP,dz));
  float exposed=field_exposure(x,z,BG_H[k],n.y);
  if (exposed<=.23f || sk_rnd(seed)>=.42f*exposed) return;
  float r=1/sqrtf(slope2), nx=dx*r,nz=dz*r;
  float width=.87f+2.1f*sk_rnd(seed);
  float phase=.81f*(sk_rnd(seed)-.5f);
  float ax=x-nz*phase, az=z+nx*phase;
  field_flake(ax,az,nx,nz,width,seed);
  float slip=width*(sk_rnd(seed)-.5f);
  if (sk_rnd(seed)<.68f)
    field_flake(ax+.41f*nx+slip*nz,az+.41f*nz-slip*nx,nx,nz,width*.61f,seed);
  float size=.094f+.12f*sk_rnd(seed);
  float u=ax+.81f*nx+slip*nz, v=az+.81f*nz-slip*nx;
  field_stone(u,v,size,seed);
  field_tuft(u+.32f*nz,v-.32f*nx,.27f,seed);
}

/* Broken ribbons of short grass survive between the wheels. Gravel
 * gathers in small fans on the shoulders. Keep the post circles clear
 * and reject samples in the crossing road at junctions. */
static void field_roadside(void) {
  uint32_t seed = 8327;
  for (int i=0; i<field_lane_count; i++) {
    const field_lane *l = &field_lanes[i];
    for (int side=-1; side<=1; side++) {
      for (float s=12; s<l->length-12; s+=.48f+sk_rnd(&seed)*1.3f) {
        float band = cw_sin(s*.64f+side*3.6f+i)+.48f*cw_sin(s*1.7f+i);
        if (band < (side ? -.6f : -.32f)) continue;
        float across = side*(1.56f+.56f*sk_rnd(&seed))+.21f*cw_sin(s*.81f);
        float x = l->x+s*l->dx-across*l->dz, z = l->z+s*l->dz+across*l->dx;
        field_sample hit = {0};
        float d = field_distance(x,z,&hit);
        if (hit.end<11 || d+.01f<fabsf(across) || (side && d<1.3f)) continue;
        bool gravel = sk_rnd(&seed)<(side ? .33f : .09f);
        int count = (gravel ? 2 : 6)+(int)(sk_rnd(&seed)*5);
        for (int j=0; j<count; j++) {
          float u = (sk_rnd(&seed)-.5f)*1.24f;
          float v = (sk_rnd(&seed)-.5f)*(side ? .55f : .32f);
          float px = x+u*l->dx-v*l->dz, pz = z+u*l->dz+v*l->dx;
          float size = (.52f+sk_rnd(&seed)*.7f)*(1-.68f*fabsf(u));
          if (gravel) field_stone(px,pz,size*.108f,&seed);
          else field_blades(px,pz,size*(side ? .27f : .19f),&seed,false);
        }
      }
    }
  }
}

static void field_grass(void) {
  field_roadside();
  uint32_t slate = 5119;
  uint32_t seed = 1951, blades = 7051;
  for (int j=1; j<BG_N-1; j++) for (int i=1; i<BG_N-1; i++) {
    int layers = field_surface[j*BG_N+i];
    if (!(layers & FIELD_GRASS)) continue;
    float x = BG_ORG+i*BG_SP, z = BG_ORG+j*BG_SP;
    if (fabsf(x)>106 || fabsf(z)>106) continue;
    float patch = cw_sin(.31f*x+.23f*z) + cw_sin(.54f*z-.43f*x) + cw_sin(.73f*z+.92f*x)*.4f;
    bool verge = layers != FIELD_GRASS;
    if (!verge) field_scree(x,z,j*BG_N+i,&slate);
    if (sk_rnd(&seed)<(verge ? .09f : .009f)) {
      float size = .13f + sk_rnd(&seed)*(verge ? .15f : .32f);
      field_stone(x,z,size,&seed);
      field_stone(x+1.35f*size,z+size*.7f,size*.47f,&seed);
    }
    if (sk_rnd(&seed) > (verge ? .92f : .36f+.17f*patch)) continue;
    float dry = field_dry(x,z);
    float h = (verge ? .1f : .17f) + sk_rnd(&seed)*.13f;
    h *= 1.33f+.19f*patch-.23f*dry;
    int count = verge || patch>1.2f ? 4 : 2;
    bool dock = dry < .46f && sk_rnd(&blades) < (verge ? .52f : .24f);
    if (dock) {
      float px = x+sk_rnd(&blades)*.88f-.44f, pz = z+sk_rnd(&blades)*.88f-.44f;
      field_dock(px,pz,h*1.14f,&blades);
    }
    for (int k=0; k<count; k++) {
      float u = x+(sk_rnd(&seed)-.5f)*1.35f, v = z+(sk_rnd(&seed)-.5f)*1.05f;
      /* Always consume the original scatter samples. Changes to foliage
       * must not rearrange the stones or the next patch of grass. */
      float height = h*(.75f+sk_rnd(&seed)*.62f);
      if (dock && k<2) continue;
      if (!verge && k && patch<-.3f) continue;
      field_tuft(u,v,height,&blades);
    }
  }
}

static void csg_piece(const char *file, int kind) {
  char path[96];
  snprintf(path, sizeof path, "levels/%s", file);
  size_t len = 0;
  void *bytes = cw_asset_load(path, &len);
  cw_csg_mesh m;
  if (!bytes || !cw_csg_mesh_decode(bytes, len, &m)) {
    cw_error("arenafps: %s missing or bad", path);
    free(bytes);
    return;
  }
  mesh_build *bld = &MB[kind];
  int start = bld->nv;
  if (!bg_grid(file, &m)) mb_csg(bld, &m, KM[kind].uvm, TINT[kind]);
  if (bg_have && KM[kind].tex == TEX_FIELDSTONE) {
    /* Damp and moss gather along the actual slope, including the field wall. */
    for (int i=start; i<bld->nv; i++) {
      float *p = bld->pos+3*i, *c = bld->col+3*i;
      float dirt = cw_clampf(1-(p[1]-bg_height(p[0],p[2]))*.84f,0,1);
      c[0] *= 1-.56f*dirt; c[1] *= 1-.37f*dirt; c[2] *= 1-.58f*dirt;
    }
  }
  if (A.nmeshes < (int)(sizeof A.meshes / sizeof *A.meshes) && m.index_count >= 3) {
    t3_vec3 *v = malloc(sizeof(t3_vec3) * m.vertex_count);
    for (uint32_t i = 0; i < m.vertex_count; i++) v[i] = v3(m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]);
    cw_mesh3d cm = cw_mesh3d_create(v, (int)m.vertex_count, (const int32_t *)m.indices, (int)(m.index_count / 3));
    free(v);
    A.meshes[A.nmeshes++] = cm;
    cw_body3d_def bd = cw_body3d_default_def();
    bd.type = CW_BODY_STATIC;
    cw_body3d b = cw_body3d_create(A.world, &bd);
    cw_shape3d_def sd = cw_shape3d_default_def();
    cw_shape3d_mesh(b, &sd, cm, v3(1, 1, 1));
    grow(v3(m.bounds[0], m.bounds[1], m.bounds[2]), v3(m.bounds[3], m.bounds[4], m.bounds[5]));
  }
  free(bytes);
}

/* One glaze per quadrant, repeated on both faces of street lintels.
 * The silhouette also identifies the house without relying on colour. */
static t3_vec3 house_glaze(float x,float z) {
  if (z<0) return x<0 ? v3(.62f,.116f,.034f) : v3(.055f,.145f,.48f);
  return x<0 ? v3(.045f,.325f,.168f) : v3(.31f,.067f,.29f);
}

/* Recess the glass and frame into the timber lining. Keep the underside
 * at the original 3.42 m clearance, even at the centre of a jump. */
static void courtyard_rosette(float x, float ceiling, float z) {
  enum { BRONZE, GLAZE, GLASS };
  static const struct { float radius, drop; int surface; } profile[] = {
    {0,.178f,BRONZE}, {.126f,.145f,BRONZE},
    {.313f,.109f,GLASS}, {.339f,.126f,BRONZE}, {.357f,.102f,BRONZE},
    {.487f,.075f,GLASS}, {.524f,.103f,BRONZE}, {.557f,.084f,BRONZE},
    {.731f,.069f,GLAZE}, {.765f,.082f,BRONZE}, {.792f,.024f,BRONZE}
  };
  t3_vec3 glaze = house_glaze(x,z);
  for (int i=0; i<16; ++i) {
    float a = i*.39269908f, b = a+.39269908f;
    float sn[2],cs[2],sm,cm;
    cw_sincos(a,&sn[0],&cs[0]);
    cw_sincos(b,&sn[1],&cs[1]);
    cw_sincos((a+b)*.5f,&sm,&cm);
    for (int k=1;k<(int)(sizeof profile/sizeof *profile);++k) {
      int surface = profile[k].surface;
      mesh_build *m = &MB[surface==GLASS ? K_LAMP : surface==GLAZE ? K_CLAD : K_METAL];
      float rise = profile[k-1].drop-profile[k].drop;
      t3_vec3 normal = v3norm(v3(sm*rise,profile[k-1].radius-profile[k].radius,cm*rise));
      int first = m->nv;
      for (int j=0;j<4;j++) {
        int row = k-(j==0 || j==3), edge = j>=2;
        float r = profile[row].radius;
        float dx = r*sn[edge], dz = r*cs[edge];
        int v = mb_vert(m,v3(x+dx,ceiling-profile[row].drop,z+dz),normal,dx,dz);
        if (surface==GLAZE) {
          float tone = ((i+edge)&1) ? .45f : 1;
          mb_color(m,v,glaze.x*tone,glaze.y*tone,glaze.z*tone);
        } else if (surface==BRONZE) mb_color(m,v,.49f,.24f,.082f);
        else mb_color(m,v,1,1,1);
      }
      if (k==1) mb_tri(m,first,first+2,first+1);
      else mb_quad(m,first,first+3,first+2,first+1);
    }
  }
  /* Narrow bronze strips follow the slope of the diffuser. */
  mesh_build *m = &MB[K_METAL];
  for (int i=0;i<8;i++) {
    float sn,cs;
    cw_sincos(i*.78539816f,&sn,&cs);
    int base = m->nv;
    for (int j=0;j<4;j++) {
      float r = j==1 || j==2 ? .505f : .105f, side = j<2 ? .012f : -.012f;
      t3_vec3 p = v3(x+r*sn+side*cs,ceiling-.184f+.18f*r,z+r*cs-side*sn);
      int v = mb_vert(m,p,v3(.177f*sn,-.984f,.177f*cs),r,side);
      mb_color(m,v,.28f,.16f,.059f);
    }
    mb_quad(m,base,base+1,base+2,base+3);
  }
}

/* a ceiling lamp: a steel housing, a glowing panel and a short light (a warmer, dimmer one in the spawn rooms) */
static void ceiling_lamp(float x, float y, float z, bool spawn) {
  const float *c = LAMP_RGB[A.id];
  static const float pump[3] = {.21f, .75f, 1};
  if (A.id == 2 && !spawn && fabsf(x) < 21 && fabsf(z) < 21) c = pump;
  if (A.id==1) courtyard_rosette(x,y,z);
  else {
    trim(x, y - 0.12f, z, 1.3f, 0.12f, 0.5f, K_METAL, 0);
    trim(x, y - 0.15f, z, 1.1f, 0.03f, 0.34f, K_LAMP, 0);
  }
  cw_node l = tune("ceil", 1) > 0.5f ? accent_light(x, y - 0.6f, z, c[0], c[1], c[2], spawn ? 13 : 17, spawn ? 8 : 10) : (cw_node){ 0 };
  if (cw_node_valid(l) && A.nlamps < MAX_LAMPS) A.lamps[A.nlamps] = l, A.lamp_range[A.nlamps++] = spawn ? 8 : 10;
}

/* A radial tile motif in the wall plane. The tangent crossed with
 * the vertical points away from the viewer, so wind clockwise. */
static void house_motif(wall_frame f, float x, float y, float depth,
                        float rx, float ry, int n, float inner, t3_vec3 rgb) {
  mesh_build *m = &MB[K_CLAD];
  int base = m->nv;
  for (int i=-1;i<n;i++) {
    float sn,cs;
    cw_sincos(i*6.2831853f/n,&sn,&cs);
    float k = i<0 ? 0 : (i&1) ? inner : 1;
    float u = x+k*sn*rx, v = y+k*cs*ry;
    t3_vec3 p = v3(f.cx+u*f.tx+depth*f.nx,v,f.cz+u*f.tz+depth*f.nz);
    int j = mb_vert(m,p,v3(f.nx,0,f.nz),.5f*u,.5f*v);
    mb_color(m,j,rgb.x,rgb.y,rgb.z);
  }
  for (int i=0;i<n;i++) mb_tri(m,base,base+1+i,base+1+(i+1)%n);
}

static void house_mark(float x,float h,float z,char axis) {
  t3_vec3 glaze = house_glaze(x,z), cream = v3(1.12f,1.07f,.87f);
  float y = h+.34f;
  for (int side=0;side<2;side++) {
    wall_frame f = wall_of((axis=='x'?2:0)+side,-.625f);
    f.cx += x;
    f.cz += z;
    on_wall(&f,0,-.105f,y-.285f,.57f,.57f,.122f,K_CLAD);
    mb_box(&MB[K_CLAD],v3(f.cx+.022f*f.nx,y,f.cz+.022f*f.nz),QI,
           axis=='x' ? v3(.016f,.515f,.515f) : v3(.515f,.515f,.016f),1, (float[]){glaze.x,glaze.y,glaze.z});
    if (z<0 && x<0) { /* sun */
      house_motif(f,0,y,.034f,.228f,.228f,20,.63f,cream);
      house_motif(f,0,y,.038f,.093f,.093f,12,1,glaze);
    } else if (z<0) { /* crescent */
      house_motif(f,0,y,.034f,.199f,.199f,20,1,cream);
      house_motif(f,.079f,y+.061f,.038f,.165f,.165f,20,1,glaze);
    } else if (x<0) { /* quatrefoil */
      for (int s=-1;s<=1;s+=2) {
        house_motif(f,.123f*s,y,.034f,.093f,.077f,10,1,cream);
        house_motif(f,0,y+.123f*s,.034f,.077f,.093f,10,1,cream);
      }
      house_motif(f,0,y,.038f,.065f,.065f,8,1,cream);
    } else { /* twin peaks */
      house_motif(f,-.064f,y-.027f,.034f,.181f,.205f,3,1,cream);
      house_motif(f,.115f,y-.054f,.038f,.137f,.15f,3,1,cream);
    }
  }
}

/* a doorway's frame on both faces: two jambs and a lintel (axis 'x': the wall runs along z) */
static void door_frame(float x, float z, float w, float h, char axis) {
  if (A.id == 0) {
    float yaw = axis == 'x' ? 1.5707963f : 0;
    trim(x, h+.14f, z, w+.53f, .21f, .82f, K_METAL, yaw);
    trim(x, h+.185f, z, w*.52f, .082f, .86f, K_LAMP, yaw);
    for (int side = -1; side <= 1; side += 2) {
      float off = side*(w/2+.235f);
      trim(x+(axis=='x'?0:off), 0, z+(axis=='x'?off:0), .174f, h+.14f, .76f, K_GIRDER, yaw);
    }
  }
  if (A.id == 1) {
    /* Mark exits to the streets. Keep the internal partitions plain. */
    float along = fabsf(axis=='x' ? x : z);
    if (along<7 || along>23) house_mark(x,h,z,axis);
    /* Projecting heads and paired corbels cast shadows onto both sides
     * of the doorway. Keep the original clearance below the lintel. */
    float yaw = axis == 'x' ? 1.5707963f : 0;
    trim(x, h+.14f, z, w+.71f, .19f, 1.09f, K_CLAD, yaw);
    trim(x, h+.33f, z, w+.85f, .10f, 1.25f, K_GIRDER, yaw);
    for (int sign = -1; sign <= 1; sign += 2) {
      float off = sign*(w*.5f+.19f);
      float px = x+(axis=='x'?0:off), pz = z+(axis=='x'?off:0);
      trim(px, h-.15f, pz, .32f, .29f, .99f, K_PILLAR, yaw);
      trim(px, 0, pz, .33f, .41f, .94f, K_ACCENT, yaw);
    }
  }
  const float T = 0.14f, D = 0.86f; /* trim width, depth across the wall (a 0.6 m wall plus a lip each side) */
  if (axis == 'x') {
    trim(x, 0, z - w / 2 - T / 2, D, h, T, K_TRIM, 0);
    trim(x, 0, z + w / 2 + T / 2, D, h, T, K_TRIM, 0);
    trim(x, h, z, D, T, w + 2 * T, K_TRIM, 0);
  } else {
    trim(x - w / 2 - T / 2, 0, z, T, h, D, K_TRIM, 0);
    trim(x + w / 2 + T / 2, 0, z, T, h, D, K_TRIM, 0);
    trim(x, h, z, w + 2 * T, T, D, K_TRIM, 0);
  }
}

/* a jump pad: a steel ring, a glowing disc, a light and a column of rising sparks; the launch velocity reaches the target
 * with an apex 1.4 m over the higher end (the same sum the fighters' gravity uses) */
static void pad_at(t3_vec3 p, t3_vec3 to) {
  if (A.npads >= MAX_PADS) return;
  pad *pd = &A.pads[A.npads++];
  pd->pos = p;
  const float G = 24.0f;
  float apex = CW_MAX(p.y, to.y) + 1.4f;
  float vy = sqrtf(2 * G * (apex - p.y));
  float t = vy / G + sqrtf(2 * (apex - to.y) / G);
  pd->vel = v3((to.x - p.x) / t, vy, (to.z - p.z) / t);
  pd->target = to;
  trim(p.x, p.y, p.z, 2.0f, 0.12f, 2.0f, K_METAL, 0.785f);
  const float *c = LAMP_RGB[A.id];
  /* a round emitter set in a dark collar on the steel base: a square at full emissive read as a flat white slab */
  cw_node collar = cw_node_new("MeshInstance3D", "PadCollar");
  cw_node_set(collar, "primitive", cw_val_enum("CYLINDER"));
  cw_node_set(collar, "size", cw_val_vec3(0.82f, 0.03f, 0));
  cw_node_set(collar, "color", cw_val_color(0.05f, 0.055f, 0.06f, 1));
  cw_node_set(collar, "roughness", cw_val_float(0.45));
  cw_node_set(collar, "metalness", cw_val_float(0.6));
  cw_node3d_set_position(collar, v3(p.x, p.y + 0.135f, p.z));
  cw_node_add_child(A.root, collar);
  cw_node disc = cw_node_new("MeshInstance3D", "PadGlow");
  cw_node_set(disc, "primitive", cw_val_enum("CYLINDER"));
  cw_node_set(disc, "size", cw_val_vec3(0.62f, 0.036f, 0));
  cw_node_set(disc, "color", cw_val_color(0.1f, 0.28f, 0.36f, 1));
  cw_node_set(disc, "emissive", cw_val_color(0.3f, 1.05f, 1.45f, 1));
  cw_node_set(disc, "cast_shadow", cw_val_bool(false));
  cw_node3d_set_position(disc, v3(p.x, p.y + 0.14f, p.z));
  cw_node_add_child(A.root, disc);
  if (tune("padl", 1) > 0.5f) accent_light(p.x, p.y + 0.8f, p.z, 0.4f, 0.8f, 1.0f, 18, 6);
  (void)c;
  cw_node ps = cw_node_new("GPUParticles3D", "PadLift");
  cw_node_set(ps, "amount", cw_val_int(24));
  cw_node_set(ps, "lifetime", cw_val_float(1.0));
  cw_node_set(ps, "emitting", cw_val_bool(true));
  cw_node_set(ps, "direction", cw_val_vec3(0, 1, 0));
  cw_node_set(ps, "spread", cw_val_float(6));
  cw_node_set(ps, "speed_min", cw_val_float(1.5));
  cw_node_set(ps, "speed_max", cw_val_float(3.0));
  cw_node_set(ps, "gravity", cw_val_vec3(0, 0, 0));
  cw_node_set(ps, "size", cw_val_float(0.05));
  cw_node_set(ps, "emission_shape", cw_val_enum("BOX"));
  cw_node_set(ps, "emission_extents", cw_val_vec3(0.6f, 0.02f, 0.6f)); /* the pad's flat face (the property was misnamed emission_box, which no node has: the lift rose from a 2 m cube, half sizes 1) */
  cw_node_set(ps, "color_ramp", cw_val_string("0 0.5 0.9 1 0, 0.2 0.5 0.9 1 1, 1 0.3 0.6 1 0"));
  cw_node_set(ps, "energy", cw_val_float(4));
  cw_node_set(ps, "draw_mode", cw_val_enum("BILLBOARD"));
  cw_node_set(ps, "blend", cw_val_enum("ADD"));
  cw_node3d_set_position(ps, v3(p.x, p.y + 0.15f, p.z));
  cw_node_add_child(A.root, ps);
  pd->node = disc;
}

/* a solid box of a kind (roof plant, kerbs): drawn and collided */
static void solid_box(int kind, float x, float y0, float z, float sx, float sy, float sz) { block(x, y0, z, sx, sy, sz, kind); }

/* railings along a bridge's two long sides (rect x0 z0 x1 z1, deck top y): posts, a top rail and a collision bar */
static void bridge_rails(float x0, float z0, float x1, float z1, float y) {
  bool along_x = (x1 - x0) > (z1 - z0);
  for (int s = 0; s < 2; s++) {
    float ex = along_x ? 0 : (s ? x1 - 0.06f : x0 + 0.06f), ez = along_x ? (s ? z1 - 0.06f : z0 + 0.06f) : 0;
    float len = along_x ? x1 - x0 : z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    float px = along_x ? cx : ex, pz = along_x ? ez : cz;
    trim(px, y + 1.0f, pz, along_x ? len : 0.07f, 0.07f, along_x ? 0.07f : len, K_METAL, 0);
    trim(px, y + 0.5f, pz, along_x ? len : 0.04f, 0.04f, along_x ? 0.04f : len, K_METAL, 0);
    for (float t = 0; t <= len + 0.01f; t += 2.0f) {
      float qx = along_x ? x0 + t : ex, qz = along_x ? ez : z0 + t;
      trim(qx, y, qz, 0.06f, 1.0f, 0.06f, K_METAL, 0);
    }
    body_box(v3(px, y + 0.5f, pz), v3(along_x ? len : 0.1f, 1.0f, along_x ? 0.1f : len), QI);
  }
}

/* All dimensions here are relative to the shell frames from battle-map.mjs.
 * The detailing is batched with static scenery. Leave the apertures clear. */
static void farm_piece(wall_frame f, float s, float y, float out, float w, float h, float d, int mat, const float tint[3]) {
  t3_vec3 c = v3(f.cx+s*f.tx+out*f.nx,y,f.cz+s*f.tz+out*f.nz);
  mb_box(&MB[mat],c,t3_quat_from_axis_angle(v3(0,1,0),f.yaw),v3(w,h,d),KM[mat].uvm,tint);
}

/* Flush paint on a vertical face. Use one textured
 * quad per stripe and shear it along the wall instead of rotating a box. */
static void cast_mark(wall_frame f, float out, float x, float y, float w, float h,
                      float shear, const float tint[3]) {
  mesh_build *m = &MB[K_PAINT];
  int a=m->nv;
  for (int i=0;i<4;i++) {
    float v = i<2 ? -.5f : .5f;
    float s = x+(i==0 || i==3 ? -.5f : .5f)*w+v*shear;
    t3_vec3 p = v3(f.cx+s*f.tx+out*f.nx,y+v*h,f.cz+s*f.tz+out*f.nz);
    int k=mb_vert(m,p,v3(f.nx,0,f.nz),s,y+v*h);
    mb_color(m,k,tint[0],tint[1],tint[2]);
  }
  mb_quad(m,a,a+1,a+2,a+3);
}

/* Build both sizes of field crate inside the physics cube. Recess the
 * planks behind the corner posts and leave the top rails at stack height. */
static void field_crate(float x,float y,float z,float yaw,float s) {
  const float rail[]={.69f,.46f,.27f}, seam[]={.14f,.09f,.05f};
  const float iron[]={.35f,.34f,.31f}, ink[]={.055f,.054f,.044f}, paper[]={1,.92f,.71f};
  const float ochre[]={1.06f,.47f,.06f}, teal[]={.08f,.37f,.36f};
  const float *stripe=s<.8f ? ochre : teal;
  t3_quat q=t3_quat_from_axis_angle(v3(0,1,0),yaw);
  mb_box(&MB[K_CRATE],v3(x,y+.5f*s,z),q,v3(.88f*s,.94f*s,.88f*s),1,seam);
  for (int i=0;i<4;i++) {
    wall_frame f={.cx=x,.cz=z,.yaw=yaw+i*1.57079633f};
    cw_sincos(f.yaw,&f.nx,&f.nz);
    f.tx=f.nz; f.tz=-f.nx;
    farm_piece(f,-.448f*s,y+.50f*s,.448f*s,.104f*s,s,.104f*s,K_CRATE,rail);
    for (int j=0;j<5;j++) {
      float c=.77f+.066f*((j*3+i)%5);
      const float pine[]={c,.79f*c,.56f*c};
      int first=MB[K_CRATE].nv;
      farm_piece(f,(j-2)*.158f*s,y+.5f*s,.441f*s,.153f*s,.84f*s,.036f*s,K_CRATE,pine);
      int lid=MB[K_CRATE].nv;
      if (!i) farm_piece(f,(j-2)*.158f*s,y+.974f*s,0,.153f*s,.038f*s,.8f*s,K_CRATE,pine);
      /* The wood tile contains five rows. Map each real board to
       * one row, grain lengthwise, including across the lid. */
      for (int k=first;k<MB[K_CRATE].nv;k++) {
        float *p=MB[K_CRATE].pos+3*k;
        float dx=p[0]-x, dz=p[2]-z;
        float along=k>=lid ? dx*f.nx+dz*f.nz : p[1]-y;
        MB[K_CRATE].uv[2*k]=along*.82f+.19f*j;
        MB[K_CRATE].uv[2*k+1]=.5f+(dx*f.tx+dz*f.tz)*1.266f/s;
      }
    }
    for (int j=0;j<2;j++) {
      float h=y+(.053f+.894f*j)*s;
      farm_piece(f,0,h,.447f*s,.792f*s,.106f*s,.102f*s,K_CRATE,rail);
      for (int side=-1;side<=1;side+=2) {
        cast_mark(f,.503f*s,side*.407f*s,h,.185f*s,.085f*s,0,iron);
        cast_mark(f,.506f*s,side*.355f*s,h,.028f*s,.028f*s,0,ink);
      }
    }
    t3_vec3 centre=v3(x+.475f*s*f.nx,y+.5f*s,z+.475f*s*f.nz);
    t3_quat brace=t3_quat_multiply(t3_quat_from_axis_angle(v3(0,1,0),f.yaw),
                                   t3_quat_from_axis_angle(v3(0,0,1),.78539816f));
    mb_box(&MB[K_CRATE],centre,brace,v3(1.016f*s,.112f*s,.042f*s),1.35f,rail);
    /* Paper manifest and a painted pair of slashes on opposite sides of the brace. */
    if (!(i%2)) {
      cast_mark(f,.464f*s,-.198f*s,y+.718f*s,.244f*s,.167f*s,0,paper);
      for (int j=0;j<4;j++)
        cast_mark(f,.467f*s,-.22f*s,y+(.671f+j*.032f)*s,(j==3?.154f:.117f)*s,(j==3?.024f:.012f)*s,0,ink);
    }
    for (int j=0;j<2;j++)
      cast_mark(f,.463f*s,(.14f+.097f*j)*s,y+.257f*s,.066f*s,.23f*s,.096f*s,stripe);
  }
}

/* A two-metre casting aligned with the long axis of its collision box.
 * Build each half up to the crown. Flat normals keep the mould breaks
 * crisp and the darker foot sinks into the road on uneven approaches. */
static void field_barrier(float x,float y,float z,float yaw) {
  static const float profile[][3]={
    {-.11f,.30f,.29f},{.12f,.30f,.55f},{.17f,.285f,.73f},
    {.50f,.15f,.93f},{.54f,.13f,1},{.77f,.13f,1},{.80f,.10f,1.14f}
  };
  const float tar[]={.045f,.045f,.038f}, amber[]={1.32f,.59f,.044f};
  const float rim[]={.44f,.39f,.32f}, glass[]={1.8f,1.57f,.89f};
  mesh_build *m=&MB[K_ACCENT];
  float phase=.13f*x+.09f*z;
  for (int face=0;face<2;face++) {
    wall_frame f={.cx=x,.cz=z,.yaw=yaw+face*3.14159265f};
    cw_sincos(f.yaw,&f.nx,&f.nz);
    f.tx=f.nz; f.tz=-f.nx;
    for (int j=1;j<(int)CW_ARRAY_LEN(profile);j++) {
      float dh=profile[j][0]-profile[j-1][0], dd=profile[j-1][1]-profile[j][1];
      t3_vec3 n=v3norm(v3(f.nx*dh,dd,f.nz*dh));
      int a=m->nv;
      for (int k=0;k<8;k++) {
        const float *row=profile[j-1+((k%4)>=2)];
        float h=row[0], side=(k%4==0 || k%4==3) ? -1 : 1;
        float s=k<4 ? side : 1, d=k<4 ? row[1] : side<0 ? row[1] : -row[1];
        t3_vec3 p=v3(x+s*f.tx+d*f.nx,y+h,z+s*f.tz+d*f.nz);
        int t=mb_vert(m,p,k<4 ? n : v3(f.tx,0,f.tz),phase+(k<4 ? s : -d)*.49f,.47f*h);
        float c=row[2];
        mb_color(m,t,c,c*.97f,c*.9f);
      }
      mb_quad(m,a,a+1,a+2,a+3);
      mb_quad(m,a+4,a+5,a+6,a+7);
    }
    for (int sign=-1;sign<=1;sign+=2) {
      float s=sign*.64f;
      cast_mark(f,.133f,s,y+.653f,.62f,.202f,0,tar);
      for (int j=-1;j<=1;j++)
        cast_mark(f,.136f,s+j*.171f,y+.653f,.093f,.192f,sign*.093f,amber);
      farm_piece(f,sign*.238f,y+.66f,.13f,.129f,.091f,.027f,K_METAL,rim);
      cast_mark(f,.146f,sign*.238f,y+.66f,.108f,.056f,0,glass);
    }
  }
  wall_frame f={.cx=x,.cz=z,.yaw=yaw};
  cw_sincos(yaw,&f.nx,&f.nz);
  f.tx=f.nz; f.tz=-f.nx;
  int a=m->nv;
  for (int k=0;k<4;k++) {
    float s=(k==0 || k==3) ? -1 : 1, d=k<2 ? .10f : -.10f;
    int t=mb_vert(m,v3(x+s*f.tx+d*f.nx,y+.8f,z+s*f.tz+d*f.nz),v3(0,1,0),phase+.49f*s,.49f*d);
    mb_color(m,t,1.14f,1.10f,1.03f);
  }
  mb_quad(m,a,a+1,a+2,a+3);
}

/* Keep the baked collision and nav shell. Cast joints, lifting sockets
 * and amber reflectors use the same frames as the level generator. */
static void field_cast(float x,float top,float z,float yaw,float len,float depth) {
  const float iron[]={.34f,.28f,.22f}, tar[]={.036f,.039f,.038f};
  const float ochre[]={.97f,.48f,.056f}, pale[]={.93f,.84f,.55f};
  wall_frame f={.cx=x,.cz=z,.yaw=yaw};
  cw_sincos(yaw,&f.nx,&f.nz);
  f.tx=f.nz; f.tz=-f.nx;
  float half=len*.5f, edge=depth*.5f;
  uint32_t seed=101u+(unsigned)field_cell(x,z)*367u;
  for (int side=-1;side<=1;side+=2) {
    float lift=side*len*.28f;
    farm_piece(f,lift,top+.008f,0,.32f,.025f,.155f,K_METAL,iron);
    for(int i=-1;i<=1;i+=2)
      farm_piece(f,lift+i*.087f,top+.054f,0,.032f,.095f,.035f,K_METAL,iron);
    farm_piece(f,lift,top+.104f,0,.207f,.032f,.035f,K_METAL,iron);
    farm_piece(f,side*(half-.105f),top-.085f,0,.22f,.18f,depth+.022f,K_METAL,iron);
  }
  for(int face=0;face<2;face++) {
    for(int side=-1;side<=1;side+=2) {
      float s=side*(half-.42f);
      cast_mark(f,edge+.005f,s,top-.28f,.43f,.45f,0,tar);
      for(int i=-1;i<=1;i+=2)
        cast_mark(f,edge+.009f,s,top-.28f+i*.10f,.16f,.19f,-side*i*.18f,ochre);
      cast_mark(f,edge+.017f,side*(half-.105f),top-.075f,.146f,.055f,0,pale);
      farm_piece(f,side*(half-.08f),top-.69f,edge,.15f,.86f,.048f,K_ACCENT,iron);
      /* Gravel gathers against the ends, with weeds on the sheltered side.
       * Use the height field under each plant even on the sloping lanes. */
      if (bg_have && sk_rnd(&seed)>.21f) {
        float cover=sk_rnd(&seed);
        for(int j=0;j<9;j++) {
          float along=s+sk_rnd(&seed)*1.28f-.64f;
          float out=edge+.09f+.46f*sk_rnd(&seed);
          float u=x+along*f.tx+out*f.nx, v=z+along*f.tz+out*f.nz;
          float size=.05f+.14f*sk_rnd(&seed);
          if (j%3==0) field_stone(u,v,size,&seed);
          else field_tuft(u,v,size+.19f*cover,&seed);
        }
      }
    }
    if (len>3) {
      cast_mark(f,edge+.005f,0,top-.59f,.026f,1.17f,0,tar);
      for(int i=-1;i<=1;i+=2)
        cast_mark(f,edge+.005f,i*(half*.5f-.29f),top-.12f,half-.85f,.058f,0,ochre);
    }
    f.yaw+=3.14159265f;
    f.nx=-f.nx; f.nz=-f.nz; f.tx=-f.tx; f.tz=-f.tz;
  }
}

static void field_socket(float x,float y,float z) {
  const float steel[]={.38f,.42f,.43f}, dark[]={.1f,.1f,.09f}, enamel[]={.94f,.39f,.032f};
  wall_frame f={.cx=x,.cz=z,.tx=1,.nz=1};
  farm_piece(f,0,y+.021f,0,.59f,.044f,.59f,K_METAL,steel);
  farm_piece(f,0,y+.095f,0,.34f,.12f,.34f,K_METAL,dark);
  farm_piece(f,0,y+.34f,0,.236f,.43f,.236f,K_METAL,steel);
  for(int i=-1;i<=1;i+=2) {
    farm_piece(f,0,y+.36f+i*.13f,0,.242f,.067f,.242f,K_PAINT,enamel);
    for(int j=-1;j<=1;j+=2) {
      farm_piece(f,i*.226f,y+.065f,j*.226f,.072f,.06f,.072f,K_METAL,dark);
      farm_piece(f,i*.226f,y+.103f,j*.226f,.042f,.025f,.042f,K_METAL,steel);
    }
  }
  for(int i=0;i<3;i++) {
    farm_piece(f,0,y+.58f+i*.415f,0,.179f,.062f,.179f,K_METAL,steel);
    farm_piece(f,0,y+.634f+i*.415f,0,.148f,.042f,.148f,K_PAINT,enamel);
  }
}

/* Climbing brambles in the damp corners. Overlapping dark and light
 * leaves follow the same stem, opening out as they reach the light. */
static void farm_bramble(wall_frame f, float s, float y, float height, uint32_t *seed) {
  mesh_build *m = &MB[K_LEAF];
  for (int i=0; i<7; i++) {
    float x = s+(i-3)*.132f, phase = sk_rnd(seed)*6.28f;
    float top = fabsf(height)*(.57f+.43f*sk_rnd(seed));
    for (int j=0; j<top/.115f; j++) {
      float a = j*.115f/top, bend = .14f*cw_sin(phase+a*5)+a*(.23f*cw_sin(phase+.3f)+.38f*cw_sin(4*a+s));
      float side = j%2 ? -1 : 1, r = (.11f+.085f*sk_rnd(seed))*(1-.39f*a);
      float light = (.32f+.65f*sk_rnd(seed))*(.6f+.65f*a);
      float reach = .09f+.095f*sk_rnd(seed);
      t3_vec3 n = v3norm(v3(f.nx+side*f.tx*.6f,.4f+.7f*sk_rnd(seed),f.nz+side*f.tz*.6f));
      int v = m->nv;
      for (int k=0; k<4; k++) {
        float u = k==0 ? 0 : k==2 ? 1 : .4f;
        float along = x+bend+r*(side*u+(k==1 ? -.72f : k==3 ? .72f : 0));
        float dy = y+(height<0 ? -top : top)*a-r*u*1.3f;
        float d = -.018f+reach*u+(k%2 ? .065f : 0);
        t3_vec3 p = v3(f.cx+along*f.tx+d*f.nx,dy,f.cz+along*f.tz+d*f.nz);
        int id = mb_vert(m,p,n,along,dy);
        float c = light*(.21f+u)*(height<0 ? 1.45f-.64f*a : 1);
        mb_color(m,id,(.48f+.41f*a)*c,1.21f*c,.39f*c);
      }
      mb_quad(m,v,v+1,v+2,v+3);
    }
  }
}

/* Spalled fieldstone. The chipped corners and sloping crown catch the
 * sun while a dark foot beds each piece in the wall or the soil. */
static void farm_block(wall_frame f, t3_vec3 p, float width, float depth, float height, uint32_t *seed) {
  static const float corner[8][2] = {
    {1,.64f},{.7f,1},{-.76f,1},{-1,.59f},{-1,-.76f},{-.62f,-1},{.67f,-1},{1,-.5f}
  };
  mesh_build *m=&MB[K_WALL];
  float tone=.8f+.36f*sk_rnd(seed), tilt=.5f*sk_rnd(seed)-.25f;
  float moss=sk_rnd(seed)>.72f ? .32f : 0;
  float u0=.39f+tilt, v0=.55f+.11f*(tone-1);
  int top=mb_vert(m,v3(p.x,p.y+height,p.z),v3(0,1,0),u0,v0+height*.33f);
  mb_color(m,top,tone*(1-moss),tone*.95f,tone*(.8f-moss));
  for (int j=0;j<8;j++) {
    float a=corner[j][0], b=corner[j][1], chip=.84f+.16f*sk_rnd(seed);
    float u=width*.5f*a*chip, v=depth*.5f*b*chip;
    float x=u*f.tx+v*f.nx, z=u*f.tz+v*f.nz;
    float rise=height*(.75f+tilt*a+.12f*sk_rnd(seed));
    for (int k=0;k<3;k++) {
      float scale=k==2 ? .84f : k==1 ? 1 : 1.03f;
      float dy=k==2 ? rise : k==1 ? rise*.55f : -.065f;
      t3_vec3 n=v3norm(v3(a*f.tx+b*f.nx,k==2 ? 1.55f : .17f,a*f.tz+b*f.nz));
      int i=mb_vert(m,v3(p.x+x*scale,p.y+dy,p.z+z*scale),n,u0+u*scale*.34f,v0+v*scale*.16f+dy*.33f);
      float c=tone*(k==0 ? .57f : k==1 ? .95f : 1);
      mb_color(m,i,c*(1-moss*.6f),c*.95f,c*(.82f-moss*.7f));
    }
  }
  for (int j=0;j<8;j++) {
    int a=top+1+j*3, b=top+1+((j+1)%8)*3;
    mb_quad(m,a,a+1,b+1,b);
    mb_quad(m,a+1,a+2,b+2,b+1);
    mb_tri(m,top,b+2,a+2);
  }
}

/* Read the actual broken CSG wall after the level has loaded its shapes.
 * Avoid putting a decorative course across a window or a low parapet. */
static void farm_crown(wall_frame f, float span, float y, float h, uint32_t seed) {
  float s=-span*.5f+.25f;
  while (s<span*.5f-.55f) {
    float w=.33f+.4f*sk_rnd(&seed);
    float along=s+.5f*w;
    s+=w+.018f;
    if (sk_rnd(&seed)<.22f) continue;
    t3_vec3 p=v3(f.cx+f.tx*along-.24f*f.nx,y+h+.3f,f.cz+f.tz*along-.24f*f.nz);
    t3_vec3 hit;
    if (!arena_ray(p,v3(p.x,y+2.35f,p.z),&hit,NULL)) continue;
    /* A centre hit alone can leave half a stone suspended over a
     * notch. Check both bearings at the same height. */
    t3_vec3 edge=v3(.43f*w*f.tx,0,.43f*w*f.tz);
    t3_vec3 base=v3(p.x,hit.y-.03f,p.z);
    if (!arena_ray(v3add(p,edge),v3add(base,edge),NULL,NULL) ||
        !arena_ray(v3sub(p,edge),v3sub(base,edge),NULL,NULL)) continue;
    float rise=.066f+.19f*sk_rnd(&seed);
    farm_block(f,hit,w,.51f,rise,&seed);
  }
}

/* Fallen stone fans out from the missing corner. */
static void farm_rubble(wall_frame f, float s, uint32_t seed) {
  for (int j=0;j<21;j++) {
    float t=sk_rnd(&seed), a=sk_rnd(&seed)*4.8f-.8f, sn, cs;
    cw_sincos(a,&sn,&cs);
    float along=s+sn*t*1.45f, out=.18f+cs*t*1.55f;
    float x=f.cx+along*f.tx+out*f.nx, z=f.cz+along*f.tz+out*f.nz;
    float size=(.25f+.34f*sk_rnd(&seed))*(1-.67f*t);
    wall_frame turn=f;
    cw_sincos(f.yaw+a,&turn.nx,&turn.nz);
    turn.tx=turn.nz; turn.tz=-turn.nx;
    farm_block(turn,v3(x,bg_height(x,z),z),size,size*.76f,size*.48f,&seed);
    if (j%4==0) field_tuft(x+.12f,z-.12f,.23f,&seed);
  }
}

static void farm_ruin(float x, float y, float z, float yaw, float w, float d, float h, int id) {
  const float oak[3] = { .44f,.34f,.28f }, iron[3] = { .19f,.16f,.13f }, stone[3] = { .85f,.74f,.59f };
  uint32_t seed = 9443u + id*17u;
  for (int i=0; i<4; i++) {
    bool end = i%2;
    wall_frame f = { .yaw = yaw+1.5707963f*i };
    cw_sincos(f.yaw,&f.nx,&f.nz);
    f.tx = f.nz; f.tz = -f.nx;
    float half = .5f*(end ? w : d);
    f.cx = x+half*f.nx; f.cz = z+half*f.nz;
    float win = end ? 0 : -.28f*w, r = end ? .7f : .65f;
    /* The missing corner takes the outer jamb with it. */
    bool broken = i==2;
    farm_crown(f,end ? d : w,y,h,seed+173u*i);
    if (end) {
      /* Drape the intact corner, away from the missing masonry. */
      uint32_t ivy=seed+397u;
      farm_bramble(f,i==1 ? -1.65f : 1.61f,y+h+.045f,-1.31f-.27f*(id%3),&ivy);
    }
    if (broken) farm_rubble(f,-w*.5f+.55f,seed+41u);
    farm_piece(f,win,y+.971f,-.244f,2*r+.25f,.158f,.78f,K_ACCENT,stone);
    if (end) farm_piece(f,win,y+2.242f,-.25f,2*r+.48f,.18f,.68f,K_CRATE,oak);
    for (int k=-1; k<=1; k+=2) {
      if (broken && k<0) continue;
      float jamb = win+k*(r+.052f);
      farm_piece(f,jamb,y+1.6f,-.25f,.1f,1.11f,.61f,K_CRATE,oak);
      if (!end) {
        float height = 1.76f+sk_rnd(&seed)*.81f;
        float door = w*.18f+k*.98f;
        farm_piece(f,door,y+height*.5f,-.25f,.151f,height,.65f,K_CRATE,oak);
        for (int j=0; j<2; j++) farm_piece(f,door,y+.33f+j*1.22f,.09f,.17f,.094f,.045f,K_METAL,iron);
      }
    }
    /* Folded shutters with iron straps and split, sun-bleached ends. */
    if (!broken) {
      int side = i==1 ? -1 : 1;
      float mid = win+side*(r+.46f);
      int boards = 3+(id+i)%2;
      for (int j=0; j<boards; j++) {
        float a = .46f+.31f*sk_rnd(&seed);
        float paint[3] = { .29f*a,.66f*a,.62f*a };
        if (id%2) { paint[0] = a; paint[1] = .36f*a; paint[2] = .23f*a; }
        float len = 1.07f-.14f*sk_rnd(&seed);
        farm_piece(f,mid+(j-1.5f)*.154f,y+1.61f,.037f,.148f,len,.083f,K_CRATE,paint);
      }
      for (int j=0; j<2; j++) farm_piece(f,mid-(4-boards)*.077f,y+1.29f+j*.64f,.092f,.14f*boards,.064f,.04f,K_METAL,iron);
    }
    if (i==3) {
      /* Joist ends in the surviving loft and the fascia along its broken edge. */
      for (int j=-2; j<=2; j++)
        farm_piece(f,j*(d-1.6f)/5,y+h-.75f,-1.57f,.174f,.179f,3.47f+.23f*sk_rnd(&seed),K_CRATE,oak);
      farm_piece(f,0,y+h-.85f,-3.23f,d-.94f,.31f,.115f,K_CRATE,oak);
    }
    float s = end ? -2.09f : -.42f;
    farm_bramble(f,s,y-.14f,end ? h : h*.56f,&seed);
    for (int j=0; j<9; j++) {
      float t = s+(sk_rnd(&seed)-.5f)*1.56f, out = .11f+.42f*sk_rnd(&seed);
      float u = f.cx+f.tx*t+f.nx*out, v = f.cz+f.tz*t+f.nz*out;
      float size = .11f+.19f*sk_rnd(&seed);
      field_stone(u,v,size,&seed);
      field_tuft(u,v,size*1.4f,&seed);
    }
  }
}

static void courtyard_vent(float x, float y, float z, float w, float h, float d);
static void foundry_cooler(float x, float y, float z, float w, float h, float d);

static bool load_layout(int id) {
  static const char *FILE[ARENAS] = { "foundry", "courtyard", "terraces", "battle", "skyvault" };
  char path[64];
  snprintf(path, sizeof path, "levels/%s.lvl", FILE[id]);
  size_t len = 0;
  char *text = cw_asset_load(path, &len);
  if (!text) { cw_error("arenafps: %s missing", path); return false; }
  char *buf = malloc(len + 1);
  memcpy(buf, text, len);
  buf[len] = 0;
  free(text);
  for (char *line = strtok(buf, "\n"); line; line = strtok(NULL, "\n")) {
    char a[48], b[48];
    float v[9];
    int n;
    if (line[0] == '#') continue;
    if (sscanf(line, "top %f", &v[0]) == 1) A.top = v[0];
    else if (sscanf(line, "csg %47s %47s", a, b) == 2) csg_piece(a, kind_named(b));
    else if (id == ARENA_BATTLE && sscanf(line, "lane %f %f %f %f", &v[0], &v[1], &v[2], &v[3]) == 4)
      field_add_lane(v[0],v[1],v[2],v[3]);
    else if (id == ARENA_BATTLE && sscanf(line, "post %*d %*s %f %f %f", &v[0], &v[1], &v[2]) == 3)
      field_socket(v[0],v[1]+.25f,v[2]);
    else if (id == ARENA_BATTLE && sscanf(line, "precast %f %f %f %f %f %f", &v[0], &v[1], &v[2], &v[3], &v[4], &v[5]) == 6)
      field_cast(v[0],v[1],v[2],v[3],v[4],v[5]);
    else if (id == ARENA_BATTLE && sscanf(line, "ruin %f %f %f %f %f %f %f %d", &v[0], &v[1], &v[2], &v[3], &v[4], &v[5], &v[6], &n) == 8)
      farm_ruin(v[0],v[1],v[2],v[3],v[4],v[5],v[6],n);
    else if (sscanf(line, "spawn %f %f %f", &v[0], &v[1], &v[2]) == 3) spawn_at(v[0], v[1], v[2]);
    else if (sscanf(line, "item %47s %f %f %f", a, &v[0], &v[1], &v[2]) == 4) item_at(item_named(a), v[0], v[1] + 0.5f, v[2]);
    else if (sscanf(line, "ramp %f %f %f %f %f %f %d", &v[0], &v[1], &v[2], &v[3], &v[4], &v[5], &n) == 7)
      ramp(v[0], v[1], v[2], v[3], v[4], v[5], n, K_FLOOR);
    else if (sscanf(line, "pad %f %f %f %f %f %f", &v[0], &v[1], &v[2], &v[3], &v[4], &v[5]) == 6) pad_at(v3(v[0], v[1], v[2]), v3(v[3], v[4], v[5]));
    else if (sscanf(line, "link %f %f %f %f %f %f %47s %d", &v[0], &v[1], &v[2], &v[3], &v[4], &v[5], a, &n) == 8) {
      if (A.nlinks < MAX_LINKS) {
        A.links[A.nlinks].s = v3(v[0], v[1], v[2]);
        A.links[A.nlinks].e = v3(v[3], v[4], v[5]);
        A.links[A.nlinks].tag = !strcmp(a, "jump") ? LINK_JUMP : !strcmp(a, "drop") ? LINK_DROP : LINK_PAD;
        A.links[A.nlinks].two = n != 0;
        A.nlinks++;
      }
    }
    else if (sscanf(line, "lamp %f %f %f %d", &v[0], &v[1], &v[2], &n) == 4) ceiling_lamp(v[0], v[1], v[2], n != 0);
    else if (sscanf(line, "column %f %f %f %f", &v[0], &v[1], &v[2], &v[3]) == 4) block(v[0], v[1], v[2], 0.9f, v[3], 0.9f, K_PILLAR);
    else if (sscanf(line, "doorframe %f %f %f %f %47s", &v[0], &v[1], &v[2], &v[3], a) == 5) door_frame(v[0], v[1], v[2], v[3], a[0]);
    else if (sscanf(line, "rail %f %f %f %f %f", &v[0], &v[1], &v[2], &v[3], &v[4]) == 5) bridge_rails(v[0], v[1], v[2], v[3], v[4]);
    else if (sscanf(line, "crates %f %f %f %f", &v[0], &v[1], &v[2], &v[3]) == 4) crate_stack(v[0], v[1], v[2], v[3]);
    else if (sscanf(line, "barrels %f %f %f", &v[0], &v[1], &v[2]) == 3) barrels(v[0], v[1], v[2]);
    else if (sscanf(line, "block %47s %f %f %f %f %f %f", a, &v[0], &v[1], &v[2], &v[3], &v[4], &v[5]) == 7) {
      if (!strcmp(a,"roofvent"))
        courtyard_vent(v[0],v[1],v[2],v[3],v[4],v[5]);
      else if (!strcmp(a,"cooler"))
        foundry_cooler(v[0],v[1],v[2],v[3],v[4],v[5]);
      else solid_box(kind_named(a), v[0], v[1], v[2], v[3], v[4], v[5]);
    }
    else if (sscanf(line, "prop %47s %f %f %f %f %d %f %f %f", a, &v[0], &v[1], &v[2], &v[3], &n, &v[4], &v[5], &v[6]) == 9) {
      if (n) solid_prop(a, v[0], v[1], v[2], v[3], 1, 1, 1, v[4], v[5], v[6]);
      else prop(a, v[0], v[1], v[2], v[3], 1, 1, 1);
    } else if (sscanf(line, "water %f %f %f %f %f", &v[0], &v[1], &v[2], &v[3], &v[4]) == 5) {
      A.water = cw_node_new("Water3D", "Pit");
      cw_node_set(A.water, "size", cw_val_vec2(v[3], v[4]));
      cw_node_set(A.water, "subdivisions", cw_val_int(64));
      cw_node_set(A.water, "color", cw_val_color(0.12f, 0.35f, 0.4f, 1));
      cw_node_set(A.water, "deep_color", cw_val_color(0.03f, 0.12f, 0.16f, 1));
      cw_node_set(A.water, "murk", cw_val_float(0.55));
      cw_node_set(A.water, "caustics", cw_val_float(0.18)); /* the default drew a white net of veins over the pit floor */
      cw_node_set(A.water, "caustic_size", cw_val_float(3.2));
      cw_node_set(A.water, "crest_foam", cw_val_float(0));
      cw_node_set(A.water, "shore_foam", cw_val_float(0.25));
      /* a flooded pit, not a sea: the default waves stood as a hill across it */
      cw_node_set(A.water, "wave0", val_vec4(20, 5, 0.06f, 0.5f));
      cw_node_set(A.water, "wave1", val_vec4(75, 3, 0.04f, 0.5f));
      cw_node_set(A.water, "wave2", val_vec4(-40, 1.6f, 0.02f, 0.4f));
      cw_node_set(A.water, "wave3", val_vec4(140, 0.9f, 0.01f, 0.3f));
      if (A.id == ARENA_SKYVAULT) {
        /* This spring is only 12 cm deep. Ocean shore foam covered
         * the entire channel and the longer waves exposed the bed. */
        cw_node_set(A.water, "shore_foam", cw_val_float(.026f));
        cw_node_set(A.water, "shallow_color", cw_val_color(.08f,.52f,.47f,1));
        cw_node_set(A.water, "see_through", cw_val_float(.74f));
        cw_node_set(A.water, "caustics", cw_val_float(.055f));
        cw_node_set(A.water, "wave0", val_vec4(86,2.1f,.025f,.28f));
        cw_node_set(A.water, "wave1", val_vec4(64,1.3f,.018f,.25f));
        cw_node_set(A.water, "wave2", val_vec4(108,.76f,.012f,.22f));
        cw_node_set(A.water, "wave3", val_vec4(38,.54f,.007f,.18f));
      }
      cw_node3d_set_position(A.water, v3(v[0], v[1], v[2]));
      cw_node_add_child(A.root, A.water);
    }
  }
  free(buf);
  return true;
}

/* the pickups' models (tools/blender/pickups.py), parsed once and shared; each item gets its own meshes over the shared geometry and materials */
static void pickup_meshes(t3_object *o, cw_node into) {
  if (o->type == T3_MESH) {
    t3_mesh *src = (t3_mesh *)o;
    t3_mesh *me = t3_mesh_new(src->geometry, src->materials[0]);
    me->base.cast_shadow = true;
    me->base.receive_shadow = false;
    cw_node n = cw_node_new("MeshInstance3D", "ItemPart");
    cw_node_add_child(into, n);
    cw_mesh3d_set_procedural(n, me);
    t3_release(me);
  }
  for (int i = 0; i < o->child_count; i++) pickup_meshes(o->children[i], into);
}
static void pickup_model(cw_node into, int kind) {
  static t3_gltf *GL[ITEM_KINDS];
  static const char *FILE_[ITEM_KINDS] = { "health", "armor", "scatter", "rocket", "rail", "ammo" };
  if (!GL[kind]) {
    char path[48];
    snprintf(path, sizeof path, "models/pk_%s.glb", FILE_[kind]);
    size_t len;
    void *glb = cw_asset_load(path, &len);
    GL[kind] = glb ? t3_gltf_parse(glb, len, NULL, NULL) : NULL;
    free(glb);
    if (!GL[kind]) { cw_error("arenafps: %s missing", path); return; }
  }
  pickup_meshes(GL[kind]->scene, into);
}

/* ── each arena's shell (the outer walls and what hangs on them, above the playing space) ── */

/* A service bay lies flush against a solid run of wall between door jambs.
 * Its steel kick plate wraps the base, with a separate raised rail and
 * upper cable tray. All of it batches into the shell's existing meshes. */
static void service_bay(wall_frame f, float a, float b, bool vent) {
  float s = (a+b)*.5f, len = b-a;
  on_wall(&f, s, -.012f, .008f, len, .84f, .054f, K_CLAD);
  on_wall(&f, s, .038f, .11f, len, .105f, .041f, K_METAL);
  on_wall(&f, s, .031f, .79f, len, .081f, .072f, K_GIRDER);
  on_wall(&f, s, -.011f, 3.10f, len, .20f, .16f, K_METAL);
  on_wall(&f, s, .14f, 3.16f, len, .086f, .058f, K_GIRDER);
  for (int j = -1; j <= 1; j += 2)
    on_wall(&f, s+j*(len*.5f-.16f), -.01f, .01f, .13f, 3.58f, .12f, K_METAL);
  if (vent) {
    on_wall(&f, s, -.008f, 1.76f, 1.88f, .96f, .064f, K_CLAD);
    on_wall(&f, s, .05f, 1.84f, 1.72f, .80f, .036f, K_GRATE);
    for (int j = 0; j < 5; j++)
      on_wall(&f, s, .079f, 1.93f+j*.145f, 1.70f, .045f, .066f, K_METAL);
    on_wall(&f, s, .049f, 2.69f, .68f, .048f, .033f, K_LAMP);
  }
}

static void foundry_halls(void) {
  for (int i = 0; i < 4; i++) {
    wall_frame inner = wall_of(i, 23);
    for (int s = -1; s <= 1; s += 2) {
      float mid = s*17.8f;
      service_bay(inner, mid-5.10f, mid-1.54f, s > 0);
      service_bay(inner, mid+1.54f, mid+5.10f, s < 0);
      wall_frame opposite = wall_of(i^1, -12.6f);
      service_bay(opposite, mid-5.10f, mid-1.95f, false);
      service_bay(opposite, mid+1.95f, mid+5.10f, false);
    }
    service_bay(inner, -4.44f, 4.44f, true);
    wall_frame ring = wall_of(i^1, -23.6f);
    service_bay(ring, -4.44f, 4.44f, false);
    service_bay(ring, -16.20f, -7.58f, true);
    service_bay(ring, 7.58f, 16.20f, true);
    if (i >= 2) continue;
    /* The north and south halls have two square columns each. */
    service_bay(wall_of(i^1, -12.6f), -7.65f, 7.65f, true);
    for (int sign = -1; sign <= 1; sign += 2) {
      float x = sign*4, z = i ? 17.8f : -17.8f;
      trim(x, .006f, z, 1.00f, .36f, 1.00f, K_METAL, 0);
      trim(x, .36f, z, .98f, .10f, .98f, K_GIRDER, 0);
      trim(x, 3.18f, z, 1.12f, .39f, 1.12f, K_METAL, 0);
      trim(x, 3.26f, z, .23f, .34f, 10.4f, K_GIRDER, 0);
      for (int k = -1; k <= 1; k += 2) {
        trim(x+k*.42f, .46f, z, .095f, 2.72f, .966f, K_CLAD, 0);
        trim(x, 2.13f, z+k*.452f, .22f, .76f, .036f, K_METAL, 0);
        trim(x, 2.21f, z+k*.477f, .089f, .60f, .032f, K_LAMP, 0);
      }
    }
  }
}

/* The north pier caps support a travelling hoist. Both rails stop inside
 * the caps. Use the existing paint, metal and hazard batches for the span. */
static const float CRANE_YELLOW[] = {.98f,.415f,.038f};
static void foundry_bridge(void) {
  for (int side=-1; side<=1; side+=2) {
    float z = -7 + side*.69f;
    mb_box(&MB[K_PAINT],v3(0,8.33f,z),QI,v3(12.02f,.62f,.22f),1,CRANE_YELLOW);
    for (int k=-1;k<=1;k+=2)
      trim(0,8.28f+k*.36f,z,12.04f,.1f,.43f,K_METAL,0);
    for (int i=-5;i<=5;i++) {
      mb_box(&MB[K_PAINT],v3(i,8.33f,z),QI,v3(.068f,.63f,.36f),1,CRANE_YELLOW);
    }
    for (int end=-1;end<=1;end+=2) {
      trim(end*5.48f,8.02f,z+side*.128f,.82f,.62f,.05f,K_TRIM,0);
      trim(end*5.72f,7.66f,z,.28f,.29f,.49f,K_METAL,0);
      trim(end*5.55f,7.7f,z,.10f,.21f,.32f,K_GIRDER,0);
    }
  }
  /* Recess the fixtures between the tracks to clear the moving bogies. */
  for (int i=-3;i<=3;i+=3) {
    trim(i,8.22f,-7,.052f,.26f,.12f,K_METAL,0);
    trim(i,8.14f,-7,.94f,.092f,.47f,K_METAL,0);
    trim(i,8.10f,-7,.80f,.046f,.32f,K_LAMP,0);
  }
  for (int i=-5;i<=5;i++) trim(i,8.46f,-7,.092f,.16f,1.18f,K_METAL,0);
  for (int i=0;i<10;i++) {
    t3_quat q=t3_quat_from_axis_angle(v3(0,1,0),i%2 ? .855f : -.855f);
    mb_box(&MB[K_METAL],v3(i-4.5f,8.54f,-7),q,v3(1.494f,.089f,.081f),1,TINT[K_METAL]);
  }
}

/* The two consoles occupy a .9 x 1.1 x .5 m solid on the raised deck.
 * Split the front into a recessed instrument bay and a service hatch.
 * Keep the visible controls below the top that players can stand on. */
static void foundry_console(float x, float y, float z, float yaw) {
  float sn, cs;
  cw_sincos(yaw,&sn,&cs);
  wall_frame f = { yaw, sn, cs, -cs, sn, x, z };
  trim(x,y,z,.90f,.096f,.50f,K_METAL,yaw);
  trim(x,y+.096f,z,.858f,.93f,.336f,K_CLAD,yaw);
  trim(x,y+1.026f,z,.90f,.074f,.50f,K_METAL,yaw);
  for (int side=-1;side<=1;side+=2) {
    on_wall(&f,side*.415f,0,y+.096f,.068f,.93f,.24f,K_GIRDER);
    on_wall(&f,side*.36f,-.24f,y+.096f,.072f,.93f,.135f,K_METAL);
  }
  on_wall(&f,0,-.218f,y+.21f,.68f,.65f,.076f,K_GRATE);
  for (int i=0;i<6;i++)
    on_wall(&f,0,-.24f,y+.26f+.095f*i,.62f,.042f,.04f,K_CLAD);
  on_wall(&f,0,.16f,y+.135f,.72f,.415f,.048f,K_METAL);
  on_wall(&f,0,.205f,y+.19f,.62f,.30f,.014f,K_CLAD);
  on_wall(&f,-.23f,.215f,y+.28f,.035f,.15f,.034f,K_METAL);
  on_wall(&f,0,.155f,y+.56f,.76f,.049f,.092f,K_TRIM);
  on_wall(&f,-.11f,.162f,y+.646f,.47f,.345f,.038f,K_METAL);
  static const float screen[] = {.014f,.036f,.046f};
  mb_box(&MB[K_PAINT],v3(x-.11f*f.tx+.208f*sn,y+.818f,z-.11f*f.tz+.208f*cs),
         t3_quat_from_axis_angle(v3(0,1,0),yaw),v3(.42f,.296f,.021f),1,screen);
  for (int i=0;i<4;i++) {
    float len=.118f+.052f*((i*3+1)%4);
    on_wall(&f,-.29f+len*.5f,.218f,y+.72f+.061f*i,len,.012f,.007f,K_LAMP);
  }
  for (int i=0;i<3;i++) {
    on_wall(&f,.24f,.163f,y+.65f+.12f*i,.17f,.092f,.058f,K_METAL);
    on_wall(&f,.24f,.217f,y+.673f+.12f*i,.092f,.046f,.023f,i==2 ? K_LAMP : K_GIRDER);
  }
}

/* Stencil the bay number onto a vertical plate in an existing batch. */
static void bay_number(wall_frame f, int bay, float center, mesh_build *m) {
  static const float chalk[] = {.96f,.89f,.71f};
  static const unsigned strokes[] = { 0x77, 0x24, 0x5d, 0x6d, 0x2e };
  for (int digit=0; digit<2; digit++) {
    unsigned mask = strokes[digit ? bay : 0];
    for (int k=0; k<7; k++) {
      if (!(mask & (1u<<k))) continue;
      /* Small gaps between strokes leave bridges in the stencil. */
      bool horizontal = k%3==0;
      float u=(digit ? .32f : -.32f)+(horizontal ? 0 : k%3==1 ? -.19f : .19f);
      if (digit && bay==1) u=.32f;
      float y=center+(horizontal ? (3-k)*.18f : k<3 ? .27f : -.27f);
      int v=m->nv;
      for (int j=0; j<4; j++) {
        float x=u+(j==0 || j==3 ? -1 : 1)*(horizontal ? .238f : .059f);
        float h=y+(j<2 ? -1 : 1)*(horizontal ? .063f : .191f);
        t3_vec3 p=v3(f.cx-f.tx*x,h,f.cz-f.tz*x);
        int a=mb_vert(m,p,v3(f.nx,0,f.nz),x,h);
        mb_color(m,a,chalk[0],chalk[1],chalk[2]);
      }
      mb_quad(m,v,v+1,v+2,v+3);
    }
  }
}

/* Clockwise bay numbers. The same mark faces the raised deck and
 * the side court, high enough to see over a player on the stairs. */
static void pier_stencil(wall_frame f, int bay) {
  mesh_build *m = &MB[K_PAINT];
  bay_number(f,bay,5.58f,m);
  for (int i=0;i<bay;i++) {
    float u=(i-.5f*(bay-1))*.28f;
    mb_box(m,v3(f.cx-f.tx*u,4.76f,f.cz-f.tz*u),
           t3_quat_from_axis_angle(v3(0,1,0),f.yaw),v3(.22f,.081f,.009f),1,CRANE_YELLOW);
  }
}

static void dress_foundry(const palette *p) {
  const float H = 28;
  foundry_halls();
  foundry_bridge();
  shell_walls(H, 9, K_WALL, K_FLOOR, p->trim);
  wall_style st = { .y0 = 0, .skirt = K_TRIM, .clad_hi = 3.4f, .pilaster_every = 7, .win_lo = 5.0f, .win_hi = 6.9f, .cornice = K_METAL };
  wall_dress(H, 9, &st);
  pipe_runs(H, 7.9f, 0xF);
  vents(H, 1.4f, 14);
  roof_girders(H, 9.0f, 8);
  wall_lamps(H, 2.6f, 7, 3.5f, 14, 8, 0xF);
  /* Suspended service rails over the covered perimeter. The gaps
   * between cross ties follow the spacing of the wall bays. */
  for (int i = 0; i < 4; i++) {
    wall_frame f = wall_of(i, H);
    for (int k = 0; k < 2; k++)
      on_wall(&f, 0, .76f + k*.24f, 3.27f, 53.5f, .15f, .14f, k ? K_METAL : K_GIRDER);
    for (int j = -7; j <= 7; j++) {
      on_wall(&f, j*3.5f, .45f, 3.20f, .096f, .07f, .92f, K_METAL);
      on_wall(&f, j*3.5f, 1.25f, 3.27f, .055f, .33f, .055f, K_METAL);
    }
  }
  /* A continuous red overhead spine connects the spawn room exits.
   * Stop each beam short of the lamp in the middle of the room. */
  for (int i = 0; i < 4; i++) {
    float x = (i & 1) ? 17.8f : -17.8f, z = (i & 2) ? 17.8f : -17.8f;
    for (int s = -1; s <= 1; s += 2) {
      trim(x+s*3, 3.36f, z, 4.38f, .24f, .24f, K_GIRDER, 0);
      trim(x, 3.36f, z+s*3, .24f, .24f, 4.38f, K_GIRDER, 0);
      trim(x+s*3, 3.32f, z, 4.38f, .04f, .36f, K_METAL, 0);
      trim(x, 3.32f, z+s*3, .36f, .04f, 4.38f, K_METAL, 0);
    }
  }
  floodlight(0, 7.6f, -H + 0.2f, 3.14159265f, p->accent, 120);
  floodlight(0, 7.6f, H - 0.2f, 0, p->accent, 120);
  floodlight(-H + 0.2f, 7.6f, 0, -1.5708f, p->accent, 120);
  floodlight(H - 0.2f, 7.6f, 0, 1.5708f, p->accent, 120);
  accent_light(0, 6.5f, 0, 0.5f, 0.75f, 1.0f, 70, 22);
  /* the deck: hazard edges on top, a steel lip; hazard feet on the core's pillars */
  floor_frame(0, 0, 3.85f, 3.85f, 2.0f, 0.3f);
  trim(0, 1.75f, 0, 8.12f, 0.25f, 8.12f, K_METAL, 0);
  for (int i = 0; i < 4; i++) {
    float sx = (i & 1) ? 1 : -1, sz = (i & 2) ? 1 : -1;
    trim(sx * 7, 0, sz * 7, 2.1f, 1.2f, 2.1f, K_TRIM, 0);
    int bay = sz<0 ? (sx<0 ? 1 : 2) : (sx>0 ? 3 : 4);
    wall_frame inner = wall_of(sz<0 ? 0 : 1,5.985f);
    inner.cx += sx*7;
    pier_stencil(inner,bay);
    wall_frame court = wall_of(sx<0 ? 3 : 2,-8.025f);
    court.cz += sz*7;
    pier_stencil(court,bay);
    /* Steel collars, corner guards and ceramic work lights share the
     * existing material batches around the four central piers. */
    for (int j = 0; j < 3; j++)
      trim(sx * 7, 1.22f + j * 2.85f, sz * 7, 2.14f, .13f, 2.14f, K_METAL, 0);
    for (int side = -1; side <= 1; side += 2) {
      trim(sx * 7 + side * .94f, 1.35f, sz * 7, .14f, 6.95f, 2.065f, K_GIRDER, 0);
      trim(sx * 7 + sx * 1.03f, 2.85f, sz * 7 + side * .62f, .07f, 1.06f, .13f, K_LAMP, 0);
    }
    trim(sx * 7, 8.3f, sz * 7, 2.5f, 0.7f, 2.5f, K_METAL, 0);
    strip(sx * 7 - 0.6f, 4.7f, sz * 7 + sz * 1.02f, 0.12f, 6.0f, 0.04f, p->trim, 3.0f);
  }
  floor_frame(0, 0, 11.6f, 11.6f, 0, 0.35f);
}

static void sill_ivy(wall_frame f, float s, float sill, int seed) {
  mesh_build *b = &MB[K_CLAD];
  for (int j = 0; j < 13; j++) {
    int phase = (j*23+seed*7)%17;
    float x = s-.68f+j*.114f, y = sill;
    int count = 3+phase%7;
    float depth = .17f;
    for (int k = 0; k < count; k++) {
      float drift = .045f*cw_sin(phase+k*1.6f), width = .086f-.003f*k;
      /* The root sits inside the sill, then the tip of each leaf is the
       * base of the next. Curve gradually back toward the facade. */
      float next = .185f+.077f*cw_sin(phase*.87f+k*.37f);
      float reach = .082f+.014f*(phase%3);
      float tone = .48f + .045f*((j*5+seed+k*3)%13);
      t3_vec3 n = v3norm(v3(f.nx, .36f+drift*6, f.nz));
      int v[4];
      for (int t = 0; t < 4; t++) {
        float along = x+(t == 1 ? width : t == 3 ? -width : t == 2 ? drift : 0);
        float out = t == 0 ? depth : t == 2 ? next : (depth+next)*.5f+.055f;
        float h = y-(t == 2 ? reach : t == 0 ? 0 : reach*.39f);
        t3_vec3 p = v3(f.cx+along*f.tx+out*f.nx, h, f.cz+along*f.tz+out*f.nz);
        v[t] = mb_vert(b, p, n, along, h);
        float c = tone*(t == 0 ? .44f : 1);
        if ((phase+k*7)%11 == 0) mb_color(b, v[t], 1.14f*c, .085f*c, .20f*c);
        else mb_color(b, v[t], .13f*c, .43f*c, .12f*c);
      }
      mb_quad(b, v[0], v[1], v[2], v[3]);
      x += drift;
      y -= reach;
      depth = next;
    }
  }
}

/* Painted shutters and deep reveals give the sun something to catch.
 * Ivy spills over the sill in connected stems. All the diamonds share
 * the diffuse plaster batch and the lighting of the house. */
static void house_window(wall_frame f, float s, int seed) {
  on_wall(&f, s, -.015f, 1.18f, 1.24f, 1.37f, .088f, K_WINDOW);
  on_wall(&f, s, -.01f, 2.54f, 1.64f, .13f, .25f, K_TRIM);
  on_wall(&f, s, -.01f, 1.02f, 1.61f, .17f, .22f, K_PILLAR);
  on_wall(&f, s, .066f, 1.19f, .051f, 1.35f, .04f, K_GIRDER);
  for (int side = -1; side <= 1; side += 2) {
    on_wall(&f, s+side*.63f, -.01f, 1.18f, .11f, 1.36f, .15f, K_TRIM);
    on_wall(&f, s+side*.88f, -.01f, 1.22f, .40f, 1.28f, .086f, K_GIRDER);
    for (int j = 0; j < 3; j++)
      on_wall(&f, s+side*.88f, .072f, 1.32f+j*.51f, .43f, .07f, .05f, K_TRIM);
    on_wall(&f, s+side*.52f, -.01f, .82f, .16f, .21f, .15f, K_PILLAR);
  }
  sill_ivy(f,s,1.19f,seed);
}

/* A strip of glazed lozenges set into the plaster. The wall tangent
 * crossed with down points into the room. Batch the inlay with the
 * plaster and shade the lower points to recess them under the lip. */
static void majolica(wall_frame f, float a, float b, float y, float depth) {
  mesh_build *m = &MB[K_CLAD];
  t3_vec3 colour = house_glaze(f.cx,f.cz);
  int count = (int)((b-a)/.265f+.5f);
  if (count < 1) return;
  float step = (b-a)/count;
  for (int j=0; j<count; j++) {
    float x = a+(j+.5f)*step;
    float glaze = .87f+.11f*cw_sin(37*x+f.cx+f.cz);
    for (int layer=j ? 1 : 0; layer<3; layer++) {
      float r = layer == 0 ? .5f : layer == 1 ? .47f : .21f;
      float d = depth+layer*.004f;
      int v = m->nv;
      for (int k=0; k<4; k++) {
        float dx = layer ? (k==1 ? r : k==3 ? -r : 0) : (k==1 || k==2 ? r : -r);
        float dy = layer ? (k==0 ? r : k==2 ? -r : 0) : (k<2 ? r : -r);
        float s = layer ? x+step*dx : (dx>0 ? b : a), h = y+.24f*dy;
        t3_vec3 pt = v3(f.cx+f.tx*s+f.nx*d,h,f.cz+f.tz*s+f.nz*d);
        int id = mb_vert(m,pt,v3(f.nx,0,f.nz),s*.5f,h*.5f);
        float c = glaze*(.92f+.28f*dy);
        if (!layer) mb_color(m,id,colour.x*c,colour.y*c,colour.z*c);
        else if (layer == 1) mb_color(m,id,1.04f*c,1.02f*c,.91f*c);
        else mb_color(m,id,.08f*c,.38f*c,.54f*c);
      }
      mb_quad(m,v,v+1,v+2,v+3);
    }
  }
}

/* Keep the roof cover's exact solid extent. The dark core sits
 * behind the slats. Only the stone cap reaches the walking surface. */
static void courtyard_vent(float x, float y, float z, float w, float h, float d) {
  body_box(v3(x,y+h*.5f,z),v3(w,h,d),QI);
  grow(v3(x-w*.5f,y,z-d*.5f),v3(x+w*.5f,y+h,z+d*.5f));
  trim(x,y,z,w,.21f,d,K_PILLAR,0);
  trim(x,y+.20f,z,w-.21f,h-.32f,d-.21f,K_METAL,0);
  trim(x,y+h-.16f,z,w,.16f,d,K_FLOOR,0);
  for (int side=0; side<4; side++) {
    float span = side<2 ? w : d;
    wall_frame f = wall_of(side,-.5f*(side<2 ? d : w));
    f.cx += x;
    f.cz += z;
    on_wall(&f,0,-.117f,y+.205f,span-.04f,.32f,.107f,K_CLAD);
    majolica(f,-span*.5f+.08f,span*.5f-.08f,y+.365f,-.006f);
    on_wall(&f,0,-.116f,y+h-.235f,span-.04f,.085f,.106f,K_TRIM);
    for (int j=-1; j<=1; j++)
      on_wall(&f,j*(span*.5f-.126f),-.125f,y+.515f,.154f,h-.74f,.115f,K_PILLAR);
    for (int j=0; j<6; j++)
      on_wall(&f,0,-.11f,y+.543f+j*(h-.8f)/6,span-.29f,.066f,.085f,K_TRIM);
  }
}

/* Four rooms per house. The outer south/north door on the landing
 * side is offset towards the stair. End the tile at the timber jamb. */
static void courtyard_rooms(float sx, float sz) {
  for (int i=0; i<4; i++) {
    float x = sx*((i&1) ? 19.2f : 10.5f), z = sz*((i&2) ? 19.2f : 10.5f);
    float hx = (i&1) ? 4.2f : 3.9f, hz = (i&2) ? 4.2f : 3.9f;
    /* Frame the plaster medallion between the deeper crossbeams. */
    for (int side=-1;side<=1;side+=2) {
      trim(x+side*1.06f,3.42f,z,.18f,.15f,2*hz,K_GIRDER,0);
      trim(x+side*2.68f,3.46f,z,.125f,.11f,2*hz,K_GIRDER,0);
      trim(x,3.445f,z+side*1.06f,1.94f,.125f,.14f,K_GIRDER,0);
      trim(x,3.43f,z+side*1.06f,1.94f,.021f,.056f,K_CLAD,0);
    }
    for (int w=0; w<4; w++) {
      wall_frame f = wall_of(w,w<2 ? hz : hx);
      f.cx += x;
      f.cz += z;
      float half = w<2 ? hx : hz;
      float door = w<2 && i==3 && f.nz*sz<0 ? -2.9f*sx*f.tx : 0;
      float jamb = !i && (f.nx*sx+f.nz*sz)>0 ? 1.63f : 1.33f;
      for (int side=-1; side<=1; side+=2) {
        float a = side<0 ? -half : door+jamb, b = side<0 ? door-jamb : half;
        if (b-a < .12f) continue;
        float mid = (a+b)*.5f;
        on_wall(&f,mid,-.008f,.006f,b-a,.94f,.035f,K_ACCENT);
        on_wall(&f,mid,-.008f,.95f,b-a,.059f,.077f,K_CLAD);
        on_wall(&f,mid,-.008f,.008f,b-a,.121f,.083f,K_PILLAR);
        majolica(f,a,b,.817f,.034f);
      }
    }
  }
}

/* Bougainvillea spills from the parapet. Short overlapping shoots
 * form a dark core, with leaves and coloured bracts at the sunlit tips. */
static void courtyard_vine(wall_frame f, float centre, uint32_t seed) {
  mesh_build *m = &MB[K_CLAD];
  float phase = 6.28f*sk_rnd(&seed);
  float coral = sk_rnd(&seed);
  for (int j=0; j<28; j++) {
    float u = (j-13.5f)/13.5f;
    float x = centre+u*1.58f;
    float y = 5.085f+.092f*sk_rnd(&seed)+.053f*cw_sin(7*u+phase);
    float d = -.09f;
    int count = 2+(int)((1-u*u)*(4+6*sk_rnd(&seed)+3*cw_sin(9*u+phase)));
    float hue = sk_rnd(&seed);
    for (int k=0; k<count; k++) {
      float bend = .095f*cw_sin(4*u+k*.81f+phase)+.09f*(sk_rnd(&seed)-.5f);
      float reach = .135f+.068f*sk_rnd(&seed);
      float next = .145f+.16f*sk_rnd(&seed);
      float width = .19f-.09f*k/count;
      for (int leaf=0; leaf<3; leaf++) {
        float side = leaf==0 ? 0 : leaf==1 ? -1 : 1;
        bool bloom = leaf && k && sk_rnd(&seed)<.40f+.33f*cw_sin(8*u+.45f*k+hue+phase);
        float light = (.54f+.55f*sk_rnd(&seed))*(leaf ? 1 : .42f);
        float r = leaf ? width*.47f : width;
        int v = m->nv;
        t3_vec3 n = v3norm(v3(f.nx+side*f.tx*.58f,.22f+sk_rnd(&seed),f.nz+side*f.tz*.58f));
        for (int t=0; t<4; t++) {
          float a = t==0 ? 0 : t==2 ? 1 : .48f;
          float s = x+(bend+side*width)*a+(t==1 ? r : t==3 ? -r : 0);
          float h = y-reach*a+(leaf ? side*(t==1 ? .045f : t==3 ? -.045f : 0) : 0);
          float out = d+(next-d)*a+(leaf ? .145f*a : 0)+(t%2 ? .061f : 0);
          t3_vec3 pt = v3(f.cx+s*f.tx+out*f.nx,h,f.cz+s*f.tz+out*f.nz);
          int id = mb_vert(m,pt,n,s,h);
          float c = light*(.34f+.85f*a);
          if (bloom) mb_color(m,id,1.96f*c,(.084f+.34f*coral)*c,(.31f+.74f*hue-.19f*coral)*c);
          else mb_color(m,id,(.14f+.19f*hue)*c,.64f*c,.092f*c);
        }
        mb_quad(m,v,v+1,v+2,v+3);
      }
      x += bend;
      y -= reach;
      d = next;
    }
  }
}

/* The upper street faces the roofs. A thin canvas over the projecting
 * balconies needs a lit top from the bridges and a shaded underside from
 * the plaza. Stitch both into the existing vertex-coloured plaster mesh. */
static void courtyard_shade(wall_frame f, float s, int hue) {
  mesh_build *m = &MB[K_CLAD];
  const t3_vec3 dyes[] = {{.035f,.32f,.42f},{.83f,.144f,.061f},{.09f,.39f,.20f}};
  const int stripes = 17;
  const float width = 4.76f, depth = 1.28f;
  on_wall(&f,s,.09f,7.15f,width+.22f,.14f,.19f,K_TRIM);
  on_wall(&f,s,depth-.058f,6.52f,width+.12f,.065f,.075f,K_METAL);
  for (int side=-1; side<=1; side+=2)
    on_wall(&f,s+side*2.30f,.08f,6.50f,.055f,.063f,depth-.092f,K_METAL);
  for (int j=0; j<stripes; j++) {
    float x = s+width*((j+.5f)/stripes-.5f);
    t3_vec3 dye = j%2 ? v3(1.36f,1.24f,.96f) : dyes[hue];
    /* Keep the two hems taut, with a little sag across the span.
     * End each width of fabric with its own rounded scallop. */
    for (int back=0; back<2; back++) {
      int v = m->nv;
      /* Only the scallop needs intermediate points across the stripe. */
      for (int k=0; k<10; k++) {
        int row = k<6 ? k/2 : 3;
        float u = k<6 ? k%2 : (k-6)/3.f;
        float along = x+(u-.5f)*width/stripes;
        float d = row==0 ? .18f : row==1 ? .73f : depth;
        float y = row==0 ? 7.21f : row==1 ? 6.806f :
                  row==2 ? 6.592f : k==7 || k==8 ? 6.396f : 6.465f;
        float slope = row==0 ? .71f : row==1 ? .55f : row==2 ? 1.22f : 10.f;
        float sign = back ? -1 : 1;
        t3_vec3 n = v3norm(v3(sign*f.nx*slope,sign,sign*f.nz*slope));
        t3_vec3 pt = v3(f.cx+along*f.tx+d*f.nx,y,f.cz+along*f.tz+d*f.nz);
        int id = mb_vert(m,pt,n,along*.6f,(d-y)*.45f);
        float light = row==0 ? .57f : row==3 ? .74f : .91f;
        mb_color(m,id,light*dye.x,light*dye.y,light*dye.z);
      }
      for (int row=0; row<2; row++) {
        int a = v+2*row;
        if (back) mb_quad(m,a,a+2,a+3,a+1);
        else mb_quad(m,a,a+1,a+3,a+2);
      }
      if (!back) {
        mb_tri(m,v+4,v+7,v+6);
        mb_quad(m,v+4,v+5,v+8,v+7);
        mb_tri(m,v+5,v+9,v+8);
      }
    }
  }
}

/* Flush hardware and panes have no visible return. A single face
 * avoids five boxed sides casting shadows inside each shutter. */
static void courtyard_panel(wall_frame f, float x, float y, float d, float w, float h,
                            t3_vec3 tint, float bottom) {
  mesh_build *m = &MB[K_CLAD];
  int v = m->nv;
  for (int j=0; j<4; j++) {
    float s = x+((j==1 || j==2) ? w : -w)*.5f, t = j<2 ? y+h : y;
    t3_vec3 pt = v3(f.cx+f.tx*s+f.nx*d,t,f.cz+f.tz*s+f.nz*d);
    int id = mb_vert(m,pt,v3(f.nx,0,f.nz),s*.24f,t*.24f);
    float c = j<2 ? 1 : bottom;
    mb_color(m,id,tint.x*c,tint.y*c,tint.z*c);
  }
  mb_quad(m,v,v+1,v+2,v+3);
}

static void dress_courtyard(const palette *p) {
  const float H = 30;
  shell_walls(H, 8, K_WALL, K_FLOOR, p->trim);
  wall_style st = { .y0 = 0, .skirt = K_PILLAR, .clad_hi = 0, .pilaster_every = 6, .win_lo = 0, .win_hi = 0, .cornice = K_PILLAR };
  wall_dress(H, 8, &st);
  /* Treat the rim as another floor of the hill town. Its limestone
   * piers and timber rails continue the street below the roofline. */
  for (int w=0; w<4; w++) {
    wall_frame f = wall_of(w,H);
    for (int k=-4; k<=4; k++) {
      if (!k) continue;
      float s = 6.f*k;
      on_wall(&f,s,-.01f,4.37f,5.17f,2.84f,.074f,K_CLAD);
      on_wall(&f,s,-.01f,4.23f,5.19f,.16f,.24f,K_PILLAR);
      bool balcony = (w+k)%2 == 0;
      int bay = 8*w+k+4;
      for (int side=-1; side<=1; side+=2) {
        float x = s+side*1.21f;
        bool closed = !balcony && (bay+side+1)%3 == 0;
        bool lit = (bay*3+side+1)%7 < 2;
        on_wall(&f,x,.055f,4.88f,1.15f,1.79f,.095f,!closed && lit ? K_WINDOW : K_GIRDER);
        if (!closed && !lit) {
          /* Cool daylight on the upper panes, a dark interior below. */
          float c = .54f+.25f*cw_sin(x);
          courtyard_panel(f,x,4.90f,.158f,1.016f,1.72f,v3(.23f*c,.44f*c,.68f*c),.07f);
        }
        on_wall(&f,x,.055f,6.62f,1.54f,.14f,.26f,K_TRIM);
        on_wall(&f,x,.055f,4.73f,1.52f,.16f,.24f,K_PILLAR);
        if (!closed) {
          on_wall(&f,x,.144f,4.88f,.056f,1.76f,.077f,K_GIRDER);
          on_wall(&f,x,.145f,5.87f,1.18f,.065f,.073f,K_GIRDER);
        }
        for (int j=-1; j<=1; j+=2) {
          float shutter = x+j*(closed ? .281f : .865f);
          on_wall(&f,shutter,.134f,4.89f,.536f,1.72f,.087f,K_TRIM);
          for (int hinge=0; hinge<2; hinge++)
            courtyard_panel(f,shutter,5.11f+hinge*1.18f,.228f,.52f,.076f,v3(.12f,.068f,.038f),.52f);
        }
      }
      if (balcony) {
        if (bay%5) courtyard_shade(f,s,(w+bay/3)%3);
        on_wall(&f,s,.056f,4.52f,4.74f,.19f,.82f,K_TRIM);
        on_wall(&f,s,.71f,5.48f,4.75f,.08f,.12f,K_GIRDER);
        for (int side=-1; side<=1; side+=2)
          on_wall(&f,s+side*2.30f,.03f,5.47f,.066f,.085f,.71f,K_GIRDER);
        if (bay%4) {
          float box = s+(bay%3-1)*1.24f;
          on_wall(&f,box,.73f,5.21f,1.58f,.28f,.27f,K_TRIM);
          on_wall(&f,box,.72f,5.45f,1.64f,.07f,.31f,K_PILLAR);
          wall_frame planter = f;
          planter.cx += .89f*f.nx;
          planter.cz += .89f*f.nz;
          sill_ivy(planter,box,5.52f,bay);
        }
        for (int post=-6; post<=6; post++)
          on_wall(&f,s+post*.38f,.73f,4.68f,.055f,.83f,.065f,K_METAL);
      }
    }
  }
  vents(H, 3.2f, 12);
  wall_lamps(H, 3.4f, 12, 9, 24, 9, 0xF);
  floodlight(0, 6.4f, -H + 0.2f, 3.14159265f, p->accent, 32);
  floodlight(0, 6.4f, H - 0.2f, 0, p->accent, 32);
  floodlight(-H + 0.2f, 6.4f, 0, -1.5708f, p->accent, 32);
  floodlight(H - 0.2f, 6.4f, 0, 1.5708f, p->accent, 32);
  if (tune("centre", 1) > 0.5f) accent_light(0, 3.5f, 0, 1.0f, 0.7f, 0.35f, 55, 16);
  /* the houses: a cornice and a timber band round each roof, lit windows on the street faces between the doors */
  for (int i = 0; i < 4; i++) {
    float sx = (i & 1) ? 1 : -1, sz = (i & 2) ? 1 : -1;
    float cx = sx * 15, cz = sz * 15;
    trim(cx, 3.56f, cz, 18.2f, .04f, 18.2f, K_TRIM, 0);
    static const float WX[2] = { 14.85f, 22.4f }, WZ[2] = { 13.4f, 20.6f };
    for (int k = 0; k < 2; k++) { /* between the doors: the outer faces and the faces on the cross streets */
      int wx = sx > 0 ? 3 : 2, wz = sz > 0 ? 1 : 0;
      house_window(wall_of(wx^1, -24), sx*sz*WX[k], i*8+k);
      house_window(wall_of(wz^1, -24), -sx*sz*WZ[k], i*8+k+2);
      house_window(wall_of(wx, 6), -sx*sz*WX[k], i*8+k+4);
      house_window(wall_of(wz, 6), sx*sz*WX[k], i*8+k+6);
    }
    courtyard_rooms(sx,sz);
    courtyard_vine(wall_of(sx>0 ? 3 : 2,6),-sx*sz*11.65f,307+i);
    courtyard_vine(wall_of(sz>0 ? 1 : 0,6),sx*sz*11.65f,105+i);
    /* The square piers support the lintels at the street mouths. */
    float px = sx*4.9f, pz = sz*4.9f;
    trim(px, .008f, pz, 1.18f, .32f, 1.18f, K_ACCENT, 0);
    trim(px, .32f, pz, 1.13f, .13f, 1.13f, K_CLAD, 0);
    for (int w=0; w<4; w++) {
      wall_frame f = wall_of(w,-.5f);
      f.cx += px;
      f.cz += pz;
      majolica(f,-.5f,.5f,.585f,.008f);
      majolica(f,-.5f,.5f,3.286f,.008f);
    }
    trim(px, 3.42f, pz, 1.16f, .24f, 1.16f, K_TRIM, 0);
    trim(px, 3.66f, pz, 1.34f, .40f, 1.34f, K_CLAD, 0);
    trim(px, 4.06f, pz, 1.43f, .115f, 1.43f, K_ACCENT, 0);
  }
}

/* Terraces is the roof of a flood control station. Each pump gallery
 * runs 8.4 m from the perimeter passage to the water. Place the braces
 * outside the door profile and leave the middle of the ceiling clear
 * for the existing fixtures. */
static void pump_gallery(int i) {
  wall_frame end = wall_of(i, 21);
  for (int side = -1; side <= 1; side += 2) {
    wall_frame wall = wall_of((i < 2 ? 2 : 0) + (side > 0), 3);
    wall.cx -= end.nx*16.8f;
    wall.cz -= end.nz*16.8f;
    on_wall(&wall, 0, -.01f, .01f, 8.36f, .91f, .084f, K_CLAD);
    on_wall(&wall, 0, .064f, .83f, 8.35f, .12f, .075f, K_METAL);
    on_wall(&wall, 0, .078f, .005f, 8.34f, .018f, .38f, K_GRATE);
    on_wall(&wall, 0, -.02f, 3.25f, 8.38f, .34f, 1.07f, K_GIRDER);
    for (int j = -3; j <= 3; j += 2)
      on_wall(&wall, j, .53f, 2.89f, .086f, .38f, .20f, K_METAL);
    for (int p = -1; p <= 2; p++)
      prop("pipe", wall.cx + wall.nx*.63f + wall.tx*(2*p-1),
           2.95f, wall.cz + wall.nz*.63f + wall.tz*(2*p-1), wall.yaw, 1, 1, 1);
    /* Alternating louvres and inspection windows along the two sides. */
    for (int j = -1; j <= 1; j++) {
      float s = 2.64f*j;
      on_wall(&wall, s, -.014f, 1.24f, 2.29f, 1.25f, .073f, K_METAL);
      if (j == 0) {
        on_wall(&wall, s, .051f, 1.37f, 2.08f, .97f, .03f, K_WINDOW);
        for (int k = -1; k <= 1; k++)
          on_wall(&wall, s+k*.52f, .076f, 1.31f, .063f, 1.11f, .067f, K_METAL);
      } else {
        on_wall(&wall, s, .052f, 1.33f, 2.1f, 1.07f, .045f, K_GRATE);
        for (int k = 0; k < 6; k++)
          on_wall(&wall, s, .09f, 1.37f+k*.177f, 2.12f, .066f, .081f, K_GIRDER);
      }
    }
  }
  t3_quat yaw = t3_quat_from_axis_angle(v3(0,1,0), end.yaw);
  for (int j = 0; j < 4; j++) {
    float d = .24f + j*2.64f;
    on_wall(&end, 0, d-.12f, 3.31f, 5.86f, .28f, .24f, K_METAL);
    on_wall(&end, 0, d-.17f, 3.24f, 5.83f, .08f, .34f, K_GIRDER);
    for (int side = -1; side <= 1; side += 2) {
      float s = side*2.87f;
      on_wall(&end, s, d-.14f, .008f, .24f, 3.24f, .28f, K_METAL);
      on_wall(&end, side*2.8f, d-.19f, .014f, .31f, .53f, .38f, K_GIRDER);
      t3_quat roll = t3_quat_from_axis_angle(v3(0,0,1), -side*.72f);
      t3_vec3 c = v3(end.cx + d*end.nx + 2.27f*side*end.tx, 2.85f, end.cz + d*end.nz + 2.27f*side*end.tz);
      mb_box(&MB[K_METAL], c, t3_quat_multiply(yaw,roll), v3(1.46f,.21f,.23f), KM[K_METAL].uvm,TINT[K_METAL]);
      on_wall(&end, side*2.69f, d-.115f, 1.27f, .083f, .93f, .23f, K_GIRDER);
      on_wall(&end, side*2.64f, d-.051f, 1.35f, .033f, .77f, .102f, K_LAMP);
    }
  }
  /* The inner sill points out over the raised bridge. */
  on_wall(&end, 0, 8.22f, 2.86f, 4.14f, .37f, .96f, K_GIRDER);
  on_wall(&end, 0, 8.17f, 2.95f, 2.47f, .092f, 1.06f, K_LAMP);
}

/* Each corner stairwell has two solid inner walls. Keep panels away
 * from the two doorways in the outer walls and the sloped stair. */
static void terrace_station(int sx, int sz) {
  for (int axis = 0; axis < 2; axis++) {
    wall_frame inner = wall_of(axis ? (sx > 0 ? 2 : 3) : (sz > 0 ? 0 : 1), -12.6f);
    if (axis) inner.cz = sz*16.8f;
    else inner.cx = sx*16.8f;
    service_bay(inner, -4.16f, 4.16f, false);
    on_wall(&inner, 0, -.01f, 1.31f, 4.04f, 1.38f, .082f, K_METAL);
    on_wall(&inner, 0, .059f, 1.42f, 3.78f, 1.15f, .05f, axis ? K_WINDOW : K_GRATE);
    on_wall(&inner, 0, .073f, 1.30f, 4.11f, .10f, .17f, K_METAL);
    for (int j = -2; j <= 2; j++)
      on_wall(&inner, .74f*j, .097f, 1.39f, .062f, 1.22f, .082f, K_GIRDER);
    for (int sign = -1; sign <= 1; sign += 2) {
      float s = sign*2.26f;
      on_wall(&inner, s, -.01f, .02f, .30f, 3.52f, .19f, K_GIRDER);
      on_wall(&inner, s, .16f, 1.52f, .099f, .75f, .046f, K_LAMP);
    }

    /* The little buildings above each stair are pump controls. Two
     * glazed faces look out onto the deck. Keep the original roof height. */
    wall_frame kiosk = wall_of(axis ? (sx > 0 ? 3 : 2) : (sz > 0 ? 1 : 0), 22.4f);
    if (axis) kiosk.cz = sz*24;
    else kiosk.cx = sx*24;
    on_wall(&kiosk, 0, -.01f, 4.14f, 3.18f, .33f, .081f, K_METAL);
    on_wall(&kiosk, 0, -.01f, 5.20f, 2.86f, 1.08f, .087f, K_GIRDER);
    on_wall(&kiosk, 0, .069f, 5.32f, 2.66f, .84f, .044f, K_WINDOW);
    for (int j = -1; j <= 1; j++)
      on_wall(&kiosk, j*.67f, .09f, 5.25f, .075f, .98f, .09f, K_METAL);
    on_wall(&kiosk, 0, -.01f, 6.29f, 3.16f, .16f, .28f, K_METAL);
    on_wall(&kiosk, 0, -.01f, 6.45f, 3.15f, .22f, .12f, K_GIRDER);
  }
  /* Carry the trim below the open stair slot, never across it. */
  for (int j = -1; j <= 1; j += 2) {
    trim(sx*15.76f, 3.33f, sz*(16.8f+j*2.64f), 6.34f, .26f, .19f, K_METAL, 0);
    trim(sx*15.76f, 3.28f, sz*(16.8f+j*2.64f), 6.34f, .065f, .29f, K_GIRDER, 0);
  }
  /* The route lights follow the steel edge of the stair. */
  t3_quat pitch = t3_quat_from_axis_angle(v3(1,0,0), -sz*cw_atan2(4.1f,7.2f));
  for (int j = 0; j < 6; j++) {
    float d = .77f+j*1.14f;
    t3_vec3 p = v3(sx*19.014f, 4.1f*d/7.2f-.14f, sz*(13.4f+d));
    mb_box(&MB[K_LAMP],p,pitch,v3(.027f,.054f,.81f),1,TINT[K_LAMP]);
  }
  for (int j = 0; j < 3; j++) {
    float d = 2.3f+j*1.84f;
    trim(sx*19.04f, .008f, sz*(13.4f+d), .124f, 4.1f*d/7.2f-.36f, .20f, K_GIRDER, 0);
  }
}

/* One shared rotor mesh. Eight blades at 9 or 10 rpm pass a point at
 * most 1.34 times per second. The clock stops when the match pauses. */
enum { EXTRACTORS = 16, ROTOR_VERTS = 8*4 };
static struct {
  t3_vec3 center, tangent;
  float scale;
  float u[ROTOR_VERTS], v[ROTOR_VERTS];
} rotor[EXTRACTORS];

static int vent_material(void) { return A.id==2 ? K_GIRDER : K_METAL; }

static int extractor_point(int index, float angle, float radius, float depth, float light) {
  float sn, cs;
  cw_sincos(angle,&sn,&cs);
  t3_vec3 t = rotor[index].tangent;
  float scale = rotor[index].scale;
  float u = sn*radius, v = cs*radius;
  t3_vec3 n = v3(t.z,0,-t.x);
  t3_vec3 p = v3add(rotor[index].center,v3scale(v3add(v3scale(t,u),v3scale(n,depth)),scale));
  p.y += v*scale;
  mesh_build *b = &MB[vent_material()];
  int i = mb_vert(b,p,n,.5f+u*.43f,.5f+v*.43f);
  mb_color(b,i,light*.85f,light*.94f,light);
  return i;
}

static void extractor(const wall_frame *f, float s, float y, float depth, float scale) {
  if (A.rotor_count >= EXTRACTORS) return;
  int index = A.rotor_count++;
  rotor[index].center = v3(f->cx+f->tx*s+f->nx*depth,y,f->cz+f->tz*s+f->nz*depth);
  rotor[index].tangent = v3(roundf(f->tx),0,roundf(f->tz));
  rotor[index].scale = scale;
  mesh_build *b = &MB[vent_material()];
  int hub = extractor_point(index,0,0,.27f,1.35f);
  for (int i=0; i<=24; i++) {
    float a = i*.26179939f;
    int k = extractor_point(index,a,.82f,.12f,.29f);
    extractor_point(index,a,.76f,.24f,1.6f);
    extractor_point(index,a,.695f,.23f,.88f);
    extractor_point(index,a,.165f,.20f,.62f);
    if (i) {
      mb_tri(b,k-4,k,k+1); mb_tri(b,k-4,k+1,k-3);
      mb_tri(b,k-3,k+1,k+2); mb_tri(b,k-3,k+2,k-2);
      mb_tri(b,hub,k-1,k+3);
    }
  }
}

/* The roof units keep the box used by movement and navigation. Recess
 * the blade tips and the louvres inside it, with a flat tread plate on top.
 * Face each intake towards the open deck. */
static void foundry_cooler(float x, float y, float z, float w, float h, float d) {
  body_box(v3(x,y+h*.5f,z),v3(w,h,d),QI);
  grow(v3(x-w*.5f,y,z-d*.5f),v3(x+w*.5f,y+h,z+d*.5f));
  trim(x,y,z,w,.14f,d,K_METAL,0);
  trim(x,y+.14f,z,w-.48f,h-.24f,d-.48f,K_CLAD,0);
  trim(x,y+h-.10f,z,w,.10f,d,K_ACCENT,0);
  int front = fabsf(x)>fabsf(z) ? (x>0 ? 3 : 2) : (z>0 ? 1 : 0);
  for (int face=0; face<4; face++) {
    wall_frame f = wall_of(face,-.5f*(face<2 ? d : w));
    f.cx += x;
    f.cz += z;
    float span = face<2 ? w : d;
    on_wall(&f,0,-.25f,y+.14f,span-.20f,h-.24f,.065f,K_GRATE);
    for (int side=-1; side<=1; side+=2)
      on_wall(&f,side*(span*.5f-.057f),-.13f,y+.14f,.11f,h-.24f,.126f,K_METAL);
    if (face==front) {
      extractor(&f,0,y+h*.5f+.02f,-.232f,.81f);
      for (int j=-3;j<=3;j++) {
        float len = 2*sqrtf(.66f*.66f-.17f*.17f*j*j);
        on_wall(&f,0,-.045f,y+h*.5f+.006f+.17f*j,len,.028f,.036f,K_METAL);
      }
      for (int side=-1;side<=1;side+=2) {
        float u = side*.88f;
        on_wall(&f,u,-.19f,y+.14f,.41f,h-.24f,.138f,K_CLAD);
        on_wall(&f,u,-.06f,y+.25f,.33f,.11f,.05f,K_TRIM);
        on_wall(&f,u,-.064f,y+1.04f,.27f,.24f,.048f,K_METAL);
        on_wall(&f,u,-.022f,y+1.13f,.14f,.048f,.019f,K_LAMP);
      }
    } else {
      for (int j=0;j<8;j++)
        on_wall(&f,0,-.19f,y+.21f+j*.15f,span-.24f,.061f,.16f,K_CLAD);
      on_wall(&f,0,-.12f,y+.14f,.085f,h-.24f,.114f,K_METAL);
    }
  }
}

void arena_vent_motion(int ticks) {
  t3_attribute *pos = A.rotor_positions;
  if (!pos) return;
  float *p = pos->array;
  for (int i=0; i<A.rotor_count; i++) {
    int period = i%2 ? 400 : 360;
    float sn, cs;
    cw_sincos((ticks%period)*(6.2831853f/period),&sn,&cs);
    for (int j=0; j<ROTOR_VERTS; j++,p+=3) {
      float u = rotor[i].u[j]*cs + rotor[i].v[j]*sn;
      float v = rotor[i].v[j]*cs - rotor[i].u[j]*sn;
      if (rotor[i].tangent.x) p[0] = rotor[i].center.x + u*rotor[i].tangent.x;
      else p[2] = rotor[i].center.z + u*rotor[i].tangent.z;
      p[1] = rotor[i].center.y + v;
    }
  }
  pos->version++;
}

static void vent_rotors(t3_material *m) {
  mesh_build blades = {0};
  for (int i=0; i<A.rotor_count; i++) {
    t3_vec3 t = rotor[i].tangent, n = v3(t.z,0,-t.x);
    for (int j=0; j<ROTOR_VERTS; j++) {
      static const float angle[] = {0,.28f,.76f,.52f}, radius[] = {.14f,.67f,.61f,.14f};
      static const float depth[] = {.166f,.135f,.19f,.186f}, shade[] = {.63f,.75f,1.9f,1.22f};
      int q = j%4;
      float sn, cs;
      cw_sincos((j/4)*.78539816f + angle[q] + i*.37f,&sn,&cs);
      float u = rotor[i].u[j] = sn*radius[q]*rotor[i].scale, v = rotor[i].v[j] = cs*radius[q]*rotor[i].scale;
      t3_vec3 p = v3add(rotor[i].center,v3add(v3scale(t,u),v3scale(n,depth[q]*rotor[i].scale)));
      p.y += v;
      int k = mb_vert(&blades,p,n,.5f+u*.43f,.5f+v*.43f);
      mb_color(&blades,k,shade[q]*.85f,shade[q]*.94f,shade[q]);
      if (q==3) mb_quad(&blades,k-3,k-2,k-1,k);
    }
  }
  t3_geometry *g = mb_finish(&blades);
  A.rotor_positions = g->attributes[T3_ATTR_POSITION];
  A.rotor_positions->usage = T3_DYNAMIC_DRAW;
  t3_mesh *mesh = t3_mesh_new(g,m);
  mesh->base.receive_shadow = true;
  cw_node node = cw_node_new("MeshInstance3D","Ventilation");
  cw_node_add_child(A.root,node);
  cw_mesh3d_set_procedural(node,mesh);
  t3_release(mesh);
  t3_release(g);
}

static void terrace_windows(float half) {
  for (int w=0; w<4; w++) {
    wall_frame f = wall_of(w,half);
    for (int bay=0; bay<6; bay++) {
      float c = -half + 8*(bay+1);
      bool vent = (bay+w)%3==0;
      on_wall(&f,c,-.01f,6.48f,6.50f,2.04f,.09f,K_METAL);
      on_wall(&f,c,.06f,6.6f,6.2f,1.8f,.045f,vent ? K_GRATE : K_WINDOW);
      on_wall(&f,c,-.01f,6.39f,6.65f,.105f,.27f,K_GIRDER);
      on_wall(&f,c,-.01f,8.49f,6.66f,.105f,.34f,K_METAL);
      if (vent) {
        for (int side=-1; side<=1; side+=2) {
          float s = c+side*.95f;
          extractor(&f,s,7.5f,0,1);
          for (int j=0;j<7;j++)
            on_wall(&f,c+side*2.52f,.096f,6.74f+.231f*j,1.01f,.108f,.117f,K_GIRDER);
        }
      } else {
        /* High transom with a different shade depth on each run. */
        on_wall(&f,c,.075f,7.98f,6.21f,.081f,.081f,K_METAL);
        float drop = .12f*((bay*3+w)%4);
        if (drop>0) on_wall(&f,c,.11f,8.4f-drop,6.20f,drop,.063f,K_GIRDER);
      }
      for (int side=-1; side<=1; side+=2)
        on_wall(&f,c+side*1.93f,.064f,6.53f,.116f,1.94f,.17f,K_METAL);
      on_wall(&f,c,.069f,6.52f,.125f,1.96f,.178f,K_METAL);
    }
  }
}

/* Flood gauges share the concrete batch. The long orange ticks mark
 * half metres above the basin floor. Face the scale into the channel. */
static void gauge_tick(const wall_frame *f, float y, bool major) {
  mesh_build *m = &MB[K_WALL];
  int start = m->nv;
  for (int j = 0; j < 4; j++) {
    float s = .993f - ((j==0 || j==3) ? 0 : major ? .22f : .12f);
    float h = y + (j<2 ? -1 : 1)*(major ? .027f : .013f);
    t3_vec3 p = v3(f->cx+f->tx*s+f->nx*.059f,h,f->cz+f->tz*s+f->nz*.059f);
    int v = mb_vert(m,p,v3(f->nx,0,f->nz),s,h);
    mb_color(m,v,1,major ? .36f : .94f,major ? .026f : .73f);
  }
  mb_quad(m,start,start+1,start+2,start+3);
}

/* Four 2.5 m square intakes. Keep the lids flat for landings, with
 * the louvres inside the frame and the top of the scale below the lip. */
static void basin_intake(float x, float z) {
  trim(x, .38f, z, 2.59f, .23f, 2.59f, K_CLAD, 0);
  trim(x, 1.86f, z, 2.57f, .14f, 2.57f, K_METAL, 0);
  for (int i=0; i<4; i++) {
    wall_frame f = wall_of(i,-1.25f);
    f.cx += x;
    f.cz += z;
    bool inward = f.nx*x+f.nz*z < 0;
    on_wall(&f,0,-.01f,.61f,2.18f,1.25f,.037f,K_GIRDER);
    on_wall(&f,.89f,.024f,.63f,.31f,1.21f,.024f,K_METAL);
    for (int k=7;k<=18;k++) gauge_tick(&f,k*.1f,k%5==0);
    on_wall(&f,-.19f,.019f,.72f,1.71f,.96f,.023f,K_GRATE);
    if (inward) {
      /* Fold each blade down toward the water. */
      t3_quat yaw = t3_quat_from_axis_angle(v3(0,1,0),f.yaw);
      t3_quat blade = t3_quat_multiply(yaw,t3_quat_from_axis_angle(v3(1,0,0),.53f));
      for (int j=0;j<6;j++) {
        t3_vec3 c = v3(f.cx-.19f*f.tx+.067f*f.nx,.804f+j*.153f,f.cz-.19f*f.tz+.067f*f.nz);
        mb_box(&MB[K_METAL],c,blade,v3(1.65f,.102f,.037f),KM[K_METAL].uvm,TINT[K_METAL]);
      }
    }
    for (int side=-1;side<=1;side+=2)
      on_wall(&f,-.19f+side*.836f,.024f,.69f,.076f,1.04f,.087f,K_METAL);
    on_wall(&f,-.19f,.033f,1.71f,1.75f,.096f,.078f,K_METAL);
    on_wall(&f,-.19f,.104f,1.74f,.84f,.039f,.016f,K_LAMP);
  }
}

/* Read the four tunnel mouths clockwise from the central island.
 * Keep both ends of each lintel inside the stair openings. */
static const int terrace_bay[] = {1,3,4,2};
static void basin_sign(int i) {
  wall_frame f = wall_of(i,12);
  on_wall(&f,0,-.02f,3.39f,2.04f,1.58f,.11f,K_METAL);
  on_wall(&f,0,.08f,3.47f,1.84f,1.41f,.043f,K_GIRDER);
  for (int side=-1;side<=1;side+=2) {
    float s = 1.94f*side;
    on_wall(&f,s,-.01f,3.86f,1.84f,.54f,.08f,K_GRATE);
    on_wall(&f,s,.045f,4.37f,1.91f,.072f,.084f,K_METAL);
    on_wall(&f,s,.045f,3.83f,1.91f,.072f,.084f,K_METAL);
    on_wall(&f,.84f*side,.115f,3.63f,.054f,1.07f,.029f,K_METAL);
  }
  f.cx += .136f*f.nx;
  f.cz += .136f*f.nz;
  bay_number(f,terrace_bay[i],4.17f,&MB[K_LAMP]);
}

/* The return corridor faces away from the pit. Carry the same bay
 * number through to both approaches, with chevrons toward the water.
 * Stop short of the stair doors at 15 m on N/S and 16.8 m on E/W. */
static void terrace_return(int i) {
  wall_frame f = wall_of(i^1,-21.6f);
  float limit = (i<2 ? 15.f : 16.8f)-1.48f;
  on_wall(&f,0,-.012f,3.03f,limit*2,.48f,.23f,K_GIRDER);
  on_wall(&f,0,.21f,3.09f,3.36f,.31f,.062f,K_METAL);
  on_wall(&f,0,.26f,3.17f,2.52f,.12f,.03f,K_LAMP);
  for (int side=-1; side<=1; side+=2) {
    float c = side*(limit+1.76f)*.5f, len = limit-1.76f;
    on_wall(&f,c,-.012f,.01f,len,.76f,.06f,K_CLAD);
    on_wall(&f,c,.037f,.73f,len,.102f,.067f,K_METAL);
    on_wall(&f,c,.027f,.14f,len,.078f,.053f,K_GIRDER);
    on_wall(&f,c,.19f,3.37f,len,.052f,.11f,K_METAL);
    for (int j=0;j<3;j++) {
      float s=side*(1.9f+j*(limit-2.05f)*.5f);
      on_wall(&f,s,-.01f,.012f,.19f,3.48f,.16f,K_METAL);
      on_wall(&f,s,.13f,2.77f,.23f,.76f,.19f,K_GIRDER);
      on_wall(&f,s,.13f,.015f,.27f,.51f,.058f,K_GIRDER);
    }
    float s=side*3.47f;
    on_wall(&f,s,-.008f,1.03f,2.72f,1.60f,.063f,K_METAL);
    on_wall(&f,s,.044f,1.11f,2.55f,1.44f,.054f,K_GIRDER);
    wall_frame sign=f;
    sign.cx += f.tx*side*3.83f + .11f*f.nx;
    sign.cz += f.tz*side*3.83f + .11f*f.nz;
    bay_number(sign,terrace_bay[i],1.83f,&MB[K_LAMP]);
    t3_quat yaw=t3_quat_from_axis_angle(v3(0,1,0),f.yaw);
    for (int k=-1;k<=1;k+=2) {
      t3_quat tilt=t3_quat_from_axis_angle(v3(0,0,1),side*k*.79f);
      t3_vec3 p=v3(f.cx+f.tx*side*2.68f+.113f*f.nx,1.83f+.187f*k,f.cz+f.tz*side*2.68f+.113f*f.nz);
      mb_box(&MB[K_LAMP],p,t3_quat_multiply(yaw,tilt),v3(.606f,.116f,.041f),1,TINT[K_LAMP]);
    }
    /* The louvres sit inside a folded steel frame. Two return pipes
     * share its upper edge, with separate collars at each bracket. */
    float vent=side*(limit-2.94f);
    on_wall(&f,vent,-.015f,1.19f,3.72f,1.26f,.079f,K_METAL);
    on_wall(&f,vent,.058f,1.295f,3.52f,1.05f,.026f,K_GRATE);
    for (int j=0;j<5;j++)
      on_wall(&f,vent,.077f,1.39f+.20f*j,3.47f,.063f,.057f,K_METAL);
    for (int j=0;j<2;j++)
      on_wall(&f,vent+side*(j-.5f)*1.17f,.08f,1.27f,.07f,1.10f,.086f,K_GIRDER);
    for (int j=0;j<2;j++) {
      float y=2.71f+.14f*j;
      on_wall(&f,c,.042f,y,len,.086f,.085f,K_CLAD);
      for (int k=0;k<4;k++)
        on_wall(&f,c+(k-1.5f)*len*.24f,-.008f,y-.019f,.086f,.124f,.154f,K_METAL);
    }
  }
}

static void dress_terraces(const palette *p) {
  const float H = 26;
  shell_walls(H, 10, K_WALL, K_FLOOR, p->trim);
  wall_style st = { .y0 = A.top, .skirt = K_TRIM, .clad_hi = 5.9f, .pilaster_every = 8, .cornice = K_METAL };
  wall_dress(H, 10, &st);
  terrace_windows(H);
  pipe_runs(H, 9.0f, 0xF);
  wall_lamps(H, 6.0f, 8, 4, 26, 10, 0xF);
  floodlight(0, 8.4f, -H + 0.2f, 3.14159265f, p->accent, 130);
  floodlight(0, 8.4f, H - 0.2f, 0, p->accent, 130);
  floodlight(-H + 0.2f, 8.4f, 0, -1.5708f, p->accent, 130);
  floodlight(H - 0.2f, 8.4f, 0, 1.5708f, p->accent, 130);
  accent_light(0, 2.4f, 0, 0.2f, 0.85f, 0.8f, 60, 18);
  for (int i = 0; i < 4; i++) pump_gallery(i);
  /* A dark splash guard, inset glazing and overhead ducts break up the
   * lengths of bare concrete in the enclosed galleries below the deck. */
  for (int i = 0; i < 4; i++) {
    wall_frame f = wall_of(i, H);
    on_wall(&f, 0, -.012f, .01f, 51.7f, .76f, .087f, K_GIRDER);
    on_wall(&f, 0, .071f, .69f, 51.7f, .08f, .062f, K_METAL);
    on_wall(&f, 0, -.01f, 3.09f, 51.2f, .46f, .46f, K_CLAD);
    for (int k = -3; k <= 3; k++) {
      float s = k*7.3f;
      on_wall(&f, s, -.01f, 1.44f, 3.54f, 1.29f, .075f, K_METAL);
      on_wall(&f, s, .048f, 1.39f, 3.71f, .106f, .22f, K_METAL);
      on_wall(&f, s, .06f, 1.57f, 3.24f, 1.03f, .04f, K_WINDOW);
      for (int j = -1; j <= 1; j++)
        on_wall(&f, s+j*.81f, .09f, 1.53f, .072f, 1.14f, .067f, K_METAL);
      on_wall(&f, s+2.67f, -.01f, .01f, .28f, 3.58f, .23f, K_METAL);
      on_wall(&f, s+2.67f, .21f, 1.72f, .091f, 1.28f, .034f, K_LAMP);
    }
  }
  /* Dock collars at the waterline with recessed orange locator strips
   * at the island corners. Keep the middle clear for the bridge ramps. */
  for (int i = 0; i < 4; i++) {
    wall_frame island = wall_of(i^1, -3.5f);
    float sx = (i&1) ? 1 : -1, sz = (i&2) ? 1 : -1;
    terrace_station(sx,sz);
    terrace_return(i);
    basin_sign(i);
    float x = sx*6.75f, z = sz*6.75f;
    basin_intake(x,z);
    for (int side = -1; side <= 1; side += 2) {
      float s = side*2.56f;
      on_wall(&island, s, -.01f, .42f, 1.80f, .62f, .05f, K_CLAD);
      on_wall(&island, s, .038f, .74f, 1.79f, .22f, .07f, K_METAL);
      on_wall(&island, s, .10f, .81f, 1.29f, .069f, .024f, K_LAMP);
    }
  }
  /* hazard lips along the pit's rim and the ledges */
  for (int s = -1; s <= 1; s += 2) {
    trim(0, A.top, s * 12.15f, 24.6f, 0.014f, 0.3f, K_TRIM, 0);
    trim(s * 12.15f, A.top, 0, 0.3f, 0.014f, 24.6f, K_TRIM, 0);
  }
}

/* ── the world past the walls: each arena stands in a place, not a void. The foundry's works here (low-poly silhouettes 55 to
 * 120 m out, two draws: the hulls, and the warning bands and the flare); the courtyard's hill town and the terraces' city at
 * the end of the file (skyline) ── */
static void arena_release_mesh(t3_mesh *mesh);
static void skyline(int id);
static uint32_t sk_rng;
static float sk_rand(void) { sk_rng = sk_rng * 1664525u + 1013904223u; return (float)(sk_rng >> 8) / 16777216.0f; }
/* a turn about y, then a tilt about the turned x axis */
static t3_quat sk_q(float yaw, float tilt) {
  t3_quat qy = { 0, sinf(yaw * 0.5f), 0, cosf(yaw * 0.5f) }, qx = { sinf(tilt * 0.5f), 0, 0, cosf(tilt * 0.5f) };
  return (t3_quat){ qy.w * qx.x + qy.x * qx.w + qy.y * qx.z - qy.z * qx.y, qy.w * qx.y - qy.x * qx.z + qy.y * qx.w + qy.z * qx.x,
                    qy.w * qx.z + qy.x * qx.y - qy.y * qx.x + qy.z * qx.w, qy.w * qx.w - qy.x * qx.x - qy.y * qx.y - qy.z * qx.z };
}
/* an upright prism of n sides (a stack, a tank, a tower), base at y0 */
static void sk_cyl(mesh_build *b, float x, float y0, float z, float r0, float r1, float h, int n, const float rgb[3]) {
  float rise = (r0-r1)*cw_cos(3.14159265f/n);
  for (int i = 0; i < n; i++) {
    float a0 = 6.2831853f * (float)i / (float)n, a1 = 6.2831853f * (float)(i + 1) / (float)n, s0, c0, s1, c1, sm, cm;
    cw_sincos(a0, &s0, &c0), cw_sincos(a1, &s1, &c1), cw_sincos((a0 + a1) * 0.5f, &sm, &cm);
    /* The normal of a taper rises by the loss of radius per metre. */
    t3_vec3 nn = v3norm(v3(sm*h, rise, cm*h));
    int v0 = mb_vert(b, (t3_vec3){ x + s0 * r0, y0, z + c0 * r0 }, nn, (float)i, 0), v1 = mb_vert(b, (t3_vec3){ x + s1 * r0, y0, z + c1 * r0 }, nn, (float)i + 1, 0);
    int v2 = mb_vert(b, (t3_vec3){ x + s1 * r1, y0 + h, z + c1 * r1 }, nn, (float)i + 1, h / 4), v3i = mb_vert(b, (t3_vec3){ x + s0 * r1, y0 + h, z + c0 * r1 }, nn, (float)i, h / 4);
    mb_color(b, v0, rgb[0], rgb[1], rgb[2]), mb_color(b, v1, rgb[0], rgb[1], rgb[2]), mb_color(b, v2, rgb[0], rgb[1], rgb[2]), mb_color(b, v3i, rgb[0], rgb[1], rgb[2]);
    mb_quad(b, v0, v1, v2, v3i);
  }
}
/* Enamel between the rolled hoops of the 24-sided drum. Leave a
 * narrow strip of the original oxide finish above and below the band. */
static void field_drum_paint(float x,float y,float z,float yaw) {
  const float ivory[]={.89f,.82f,.64f}, blue[]={.063f,.24f,.30f};
  sk_cyl(&MB[K_PAINT],x,y+.525f,z,.305f,.305f,.156f,24,yaw>1 && yaw<2 ? blue : ivory);
  sk_cyl(&MB[K_PAINT],x,y+.705f,z,.305f,.305f,.025f,24,ivory);
}

/* A ragged skirt and a sun-facing shoulder share vertices around each
 * crown. Keep the layout RNG independent of the foliage detail. */
static void field_crown(float x, float y, float z, float r, float h, bool fir, const float tint[3], uint32_t *seed) {
  mesh_build *b = &MB[K_LEAF];
  enum { SIDES = 11 };
  int ring[2][SIDES];
  float yaw = sk_rnd(seed)*6.2831853f;
  float lean = (sk_rnd(seed)-.5f)*r*.5f;
  t3_vec3 edge[2][SIDES];
  for (int j=0; j<2; j++) {
    for (int i=0; i<SIDES; i++) {
      float sn, cs;
      cw_sincos(yaw+(i+.31f*j)*6.2831853f/SIDES,&sn,&cs);
      float width = r*(.82f+.41f*sk_rnd(seed))*(j ? (fir ? .47f : .83f) : 1);
      float lift = (j ? (fir ? .54f : .76f) : .13f)+.36f*(sk_rnd(seed)-.5f);
      t3_vec3 n = v3norm(v3(sn,j ? .87f : -.26f,cs));
      edge[j][i] = v3(x+sn*width+lean*lift,y+h*lift,z+cs*width);
      int v = mb_vert(b,edge[j][i],n,.5f*sn+lift,.5f*cs+lift);
      float light = (j ? .94f : .46f)+.38f*sk_rnd(seed);
      mb_color(b,v,tint[0]*light,tint[1]*light,tint[2]*light);
      ring[j][i] = v;
    }
  }
  int top = mb_vert(b,v3(x+lean,y+h,z),v3(0,1,0),1,1);
  int base = mb_vert(b,v3(x,y-.18f*h,z),v3(0,-1,0),0,0);
  mb_color(b,top,tint[0]*1.36f,tint[1]*1.33f,tint[2]);
  mb_color(b,base,tint[0]*.4f,tint[1]*.4f,tint[2]*.5f);
  for (int i=0; i<SIDES; i++) {
    int k = (i+1)%SIDES;
    mb_tri(b,base,ring[0][k],ring[0][i]);
    mb_quad(b,ring[0][i],ring[0][k],ring[1][k],ring[1][i]);
    mb_tri(b,ring[1][i],ring[1][k],top);
    /* Small sprays break the smooth outline where leaves catch the sun. */
    int j = fir ? 0 : i%2;
    t3_vec3 a = edge[j][i], c = edge[j][k];
    t3_vec3 n = v3norm(v3(a.x+c.x-2*x,.73f*r,a.z+c.z-2*z));
    float reach = r*(.12f+.18f*sk_rnd(seed));
    float lift = h*(fir ? -.08f : .13f*sk_rnd(seed));
    int tip = mb_vert(b,v3(.5f*(a.x+c.x)+n.x*reach,.5f*(a.y+c.y)+lift,.5f*(a.z+c.z)+n.z*reach),n,.28f,.43f);
    mb_color(b,tip,tint[0]*1.23f,tint[1]*1.17f,tint[2]);
    mb_tri(b,ring[j][i],ring[j][k],tip);
    mb_tri(b,ring[j][i],tip,j ? top : ring[1][i]);
  }
}
#include "farmlands.inc"

/* Broadleaf trees split low on the ridge. Each fork runs into the
 * actual offset crown, even where the lower canopy has a gap. */
static void field_fork(t3_vec3 trunk, t3_vec3 crown, const float bark[3]) {
  mesh_build *b=&MB[K_CRATE];
  int start=b->nv;
  t3_vec3 axis=v3norm(v3sub(crown,trunk));
  t3_vec3 u=v3norm(v3cross(v3(0,1,0),axis)), v=v3cross(axis,u);
  for (int i=0; i<5; i++) {
    float sn,cs;
    cw_sincos(i*1.25663706f,&sn,&cs);
    t3_vec3 n=v3add(v3scale(u,cs),v3scale(v,sn));
    for (int j=0;j<2;j++) {
      t3_vec3 point=v3add(j ? crown : trunk,v3scale(n,j ? .085f : .19f));
      int k=mb_vert(b,point,n,.2f*i,.7f*j);
      mb_color(b,k,bark[0],bark[1],bark[2]);
    }
  }
  for (int i=0; i<5; i++) {
    int a=start+2*i, c=start+2*((i+1)%5);
    mb_quad(b,a,c,c+1,a+1);
  }
}

static void field_edge(void) {
  field_outcrops();
  for (size_t i=0; i<sizeof ridge_farms/sizeof *ridge_farms; i++) {
    const ridge_site *site = &ridge_farms[i];
    wall_frame f = wall_of(site->wall,site->radius);
    f.cx += site->along*f.tx;
    f.cz += site->along*f.tz;
    float y = bg_height(f.cx,f.cz);
    if (i==0) field_mill(f,y);
    else field_barn(f,y,(int)i);
    field_orchard(f,(int)i);
  }
  /* Keep the crest trees in the last four metres of terrain,
   * beyond the background crowd lanes. */
  sk_rng = 4109;
  uint32_t foliage = 9631;
  const float bark[3] = { .22f,.22f,.19f };
  for (int i = 0; i < 4; i++) {
    wall_frame f = wall_of(i, 137);
    for (int k = 0; k < 65; k++) {
      float along = -130+4*k+sk_rand()*3.4f;
      float group = cw_sin(.12f*along+i) + cw_sin(.049f*along-i);
      if (group < -.55f) continue;
      float shift = sk_rand()*2.5f;
      float x = f.cx + f.tx*along - shift*f.nx, z = f.cz + f.tz*along - shift*f.nz;
      float y = bg_height(x,z)-.48f, h = 5+group+sk_rand()*8;
      sk_cyl(&MB[K_CRATE],x,y,z,.35f,.17f,h*.58f,5,bark);
      if (group>.54f || sk_rand()<.29f) {
        /* Multi-stemmed oaks and taller, narrower poplars. */
        float w = h*(.16f+.19f*sk_rand());
        float azimuth=along*.61f;
        for (int j=0; j<4; j++) {
          float sn, cs;
          cw_sincos(azimuth+(float)j*2.1f,&sn,&cs);
          float dx = j ? sn*w*.67f : 0, dz = j ? cs*w*.67f : 0;
          float r = (.44f+.36f*sk_rand())*w, t = y+h*(j ? .32f : .47f);
          float tint[3] = { .29f+sk_rand()*.34f,.43f+sk_rand()*.14f,.25f };
          float floor = t+h*(.13f*sk_rnd(&foliage)-.025f);
          if (j) field_fork(v3(x,y+h*(.16f+.023f*j),z),v3(x+dx,floor+.11f*h,z+dz),bark);
          field_crown(x+dx,floor,z+dz,r,h*(.32f+.14f*sk_rnd(&foliage)),false,tint,&foliage);
        }
      } else for (int j = 0; j < 4; j++) {
        float r = (1.5f+sk_rand()*1.35f)*(1-j*.17f);
        float tint[3] = { .14f+.07f*j,.24f+.075f*j,.29f+.045f*j };
        field_crown(x,y+h*(.13f+.17f*j),z,r,h*.38f,true,tint,&foliage);
      }
    }
  }
}

/* The mill fronts face the arena. Only their silhouettes need depth at
 * this distance. Recesses and glazing share the hull's vertex colours. */
static t3_vec3 mill_point(float sa, float ca, float r, float x, float y) {
  return v3(sa*r + ca*x, y, ca*r - sa*x);
}
static void mill_panel(mesh_build *b, float sa, float ca, float r, float x, float y, float w, float h, const float tint[3]) {
  int start = b->nv;
  for (int i = 0; i < 4; i++) {
    float u = i >= 2 ? w : 0, v = i == 1 || i == 2 ? h : 0;
    int j = mb_vert(b, mill_point(sa, ca, r, x+u, y+v), v3(-sa,0,-ca), u/5, v/5);
    mb_color(b, j, tint[0], tint[1], tint[2]);
  }
  mb_quad(b, start, start+1, start+2, start+3);
}

static void skyline_foundry(void) {
  const int id = 0;
  mesh_build hull = { 0 }, lit = { 0 };
  float macro = mb_macro;
  mb_macro = 0;
  sk_rng = 0x5C1E + (uint32_t)id * 7919u;
  { /* the foundry's works: sheds with saw-tooth roofs, smoke stacks, gantry cranes, gas holders, a flare stack */
    const float shed[3] = { 0.30f, 0.29f, 0.28f }, steel[3] = { 0.36f, 0.2f, 0.16f }, stack[3] = { 0.42f, 0.38f, 0.35f }, tank[3] = { 0.3f, 0.33f, 0.34f };
    for (int i = 0; i < 22; i++) {
      float a = 6.2831853f * ((float)i + sk_rand() * 0.6f) / 22.0f, r = 55 + sk_rand() * 50, sa, ca;
      cw_sincos(a, &sa, &ca);
      float w = 18 + sk_rand() * 22, d = 12 + sk_rand() * 14, h = 13 + sk_rand() * 16, yaw = a;
      t3_quat q = sk_q(yaw, 0);
      int bays = w > 33 ? 4 : w < 25 ? 2 : 3;
      float front = r - d/2, bay = w/bays;
      const float iron[] = { .105f, .12f, .135f }, glass[] = { .24f, .39f, .47f }, amber[] = { .98f, .54f, .17f };
      mb_box(&hull, mill_point(sa,ca,r,0,h/2-1), q, v3(w,h+2,d), 8, shed);
      mb_box(&hull, mill_point(sa,ca,front,0,h-.38f), q, v3(w+.45f,.6f,.85f), 6, iron);
      /* Folded roof, with closed gables and a vertical return at each ridge. */
      for (int k = 0; k < bays; k++) {
        float slope = .25f + .08f*(i%3);
        float x = k*bay - w/2, rise = slope*bay;
        mb_box(&hull, mill_point(sa,ca,r,x+bay/2,h+rise/2), sk_q(yaw+1.5708f,atanf(slope)), v3(d+.8f,.32f,sqrtf(bay*bay+rise*rise)+.18f), 6, iron);
        mb_box(&hull, mill_point(sa,ca,r,x+.09f,h+rise/2), q, v3(.18f,rise,d), 6, glass);
        int base = hull.nv;
        for (int j = 0; j < 3; j++) {
          float u = j == 2 ? bay : 0, v = j == 1 ? rise : 0;
          int idx = mb_vert(&hull, mill_point(sa,ca,front,x+u,h+v), v3(-sa,0,-ca), u/6,v/6);
          mb_color(&hull,idx,steel[0],steel[1],steel[2]);
        }
        mb_tri(&hull,base,base+1,base+2);
        mb_box(&hull,mill_point(sa,ca,front,x+.22f,h/2),q,v3(.5f,h,.74f),6,steel);
        mill_panel(&hull,sa,ca,front-.06f,x+.45f,h-5,bay-.8f,3.9f,iron);
        for (int j = 0; j < 5; j++) {
          float pane = (bay-1.2f)/5;
          bool hot = (i*7+k*3+j*11)%17 < 3;
          mill_panel(&hull,sa,ca,front-.14f,x+.65f+j*pane,h-4.7f,pane-.16f,3.2f,hot ? amber : glass);
        }
      }
      if (i % 4 == 1) { /* a stack beside the shed */
        float sh = 50 + sk_rand() * 30;
        sk_cyl(&hull, sa * (r + d), -1, ca * (r + d), 2.2f, 1.6f, sh, 12, stack);
        for (int j = 0; j < 3; j++) {
          float y = sh - 5 - j*10;
          sk_cyl(&hull, sa*(r+d), y, ca*(r+d), 2.55f, 2.55f, .6f, 12, iron);
          sk_cyl(&hull, sa*(r+d), y+1.1f, ca*(r+d), 2.45f, 2.45f, .18f, 12, steel);
        }
        sk_cyl(&lit, sa * (r + d), sh - 3, ca * (r + d), 1.62f, 1.62f, 0.6f, 12, (const float[3]){ 1.0f, 0.3f, 0.15f }); /* an aircraft warning band */
      }
      if (i % 5 == 3) { /* a gas holder */
        float x = sa*(r+14), z = ca*(r+14), height = 21+sk_rand()*10;
        sk_cyl(&hull, x, -1, z, 11, 11, height+1, 16, tank);
        sk_cyl(&hull, x, height, z, 11, 2, 2.5f, 16, iron);
        sk_cyl(&hull, x, height+2.5f, z, 2, 2, 1.2f, 12, steel);
        for (int j = 0; j < 3; j++)
          sk_cyl(&hull, x, height-.5f-5*j, z, 11.28f, 11.28f, .45f, 16, iron);
        for (int j = 0; j < 16; j++) {
          float sn, cs;
          cw_sincos(j*.39269908f, &sn, &cs);
          mb_box(&hull, v3(x+sn*11,height-6,z+cs*11), q, v3(.38f,13,.38f), 6, steel);
        }
        sk_cyl(&hull, x, height+.5f, z, 11.12f, 11.12f, .16f, 16, steel);
      }
      if (i % 6 == 0) { /* a gantry crane: two legs and the beam over them */
        float cr = front-4, top = h+7;
        for (int side = -1; side <= 1; side += 2) {
          mb_box(&hull, mill_point(sa,ca,cr,side*9,top/2), q, v3(1.1f,top,1.4f), 8, steel);
          mb_box(&hull, mill_point(sa,ca,cr,0,top+side*1.35f), q, v3(28,.5f,1.8f), 8, steel);
        }
        for (int j = 0; j < 10; j++)
          mb_box(&hull, mill_point(sa,ca,cr,j*2.8f-12.6f,top), sk_q(yaw+1.5708f,j%2 ? .77f : -.77f), v3(.7f,.3f,3.9f), 6, steel);
        mb_box(&hull, mill_point(sa,ca,cr,-6,top-2.7f), q, v3(3,2.6f,2.8f), 6, iron);
        mill_panel(&lit,sa,ca,cr-1.45f,-7.2f,top-3,2.4f,.72f,amber);
      }
    }
    { /* the flare stack: a thin tower and a burning tip (lit) */
      float a = 2.3f, r = 120, sa, ca;
      cw_sincos(a, &sa, &ca);
      sk_cyl(&hull, sa * r, -1, ca * r, 1.4f, 0.8f, 52, 8, stack);
      sk_cyl(&hull, sa*r, 48, ca*r, 2.3f, 2.3f, .65f, 10, steel);
      sk_cyl(&lit, sa*r, 51, ca*r, .82f, 1.25f, 1.35f, 8, (const float[3]){1,.55f,.15f});
      for (int j = 0; j < 3; j++)
        sk_cyl(&lit, sa*r+.6f*j-.55f, 52, ca*r, .72f, .08f, j == 1 ? 3.9f : 2+j*.4f, 6, (const float[3]){1,.34f,.12f});
    }
  }
  mb_macro = macro;
  for (int pass = 0; pass < 2; pass++) {
    mesh_build *b = pass ? &lit : &hull;
    if (!b->nv) continue;
    t3_geometry *geo = mb_finish(b);
    /* the level's own material shape (physical, its maps, vertex colours): no new shader program on any preset */
    t3_material *m = t3_mesh_physical_material_new(0xffffff);
    m->vertex_colors = true;
    m->roughness = 0.95f;
    if (!pass) tex_apply(m, TEX_CONCRETE, 1, 0.4f, 1.0f);
    else { /* a flare, the stacks' warning bands */
      tex_apply(m, TEX_CONCRETE, 1, 0.4f, 1.0f);
      m->emissive = (t3_color){ 1.0f, 0.42f, 0.12f };
      m->emissive_intensity = 6;
    }
    t3_mesh *mesh = t3_mesh_new(geo, m);
    mesh->base.cast_shadow = false;
    mesh->base.receive_shadow = true; /* out past the shadow's reach it reads as lit; kept for the level's program */
    cw_node n = cw_node_new("MeshInstance3D", pass ? "SkylineLit" : "Skyline");
    cw_node_add_child(A.root, n);
    cw_mesh3d_set_procedural(n, mesh);
    t3_release(geo);
    t3_release(m);
    arena_release_mesh(mesh);
  }
}

static cw_color ITEM_COLOR[ITEM_KINDS] = {
  { 0.2f, 1, 0.3f, 1 }, { 0.3f, 0.6f, 1, 1 }, { 1, 0.7f, 0.2f, 1 }, { 1, 0.3f, 0.2f, 1 }, { 0.8f, 0.4f, 1, 1 }, { 1, 1, 0.4f, 1 },
};

/* the node keeps its own reference (cw_mesh3d_set_procedural retains the mesh): drop ours, or every match keeps the last
 * one's level meshes, their GPU buffers and the cloud texture alive (+20 to 40 MB a match in the 30 minute soak). The
 * autopilot's ARENA_LEAK=1 keeps them, as the soak gate's control */
static void arena_release_mesh(t3_mesh *mesh) {
#ifdef ARENA_AUTOPILOT
  static int leak = -1;
  if (leak < 0) leak = getenv("ARENA_LEAK") && atoi(getenv("ARENA_LEAK"));
  if (leak) return;
#endif
  t3_release(mesh);
}

/* The build in stages (arena_build_step), so a load draws its screen between them: the level's pieces, the coplanar
 * separation a phase a call, one material's texture set a band of rows a call, one mesh, the extras, the pickups, the
 * navmesh. The same work in the same order as before; arena_build runs every stage in one call */
static struct {
  int stage, k;
  cw_nav_geom geom;
  cw_nav_config nc;
  int sep_on, pass, moved, left;
  double sep_ms;
} AB;

#include "skyvault.inc"
static cw_node ab_draw_mesh(mesh_build *b, t3_material *m);
#include "vehicles.inc"

static void ab_head(int id, cw_node world_root) {
  CW_PROFILE_SCOPE("arena.head");
  nstand = 0;
  bg_have = false;
  field_lane_count = 0;
  memset(field_surface,0,sizeof field_surface);
  memset(field_turf,0,sizeof field_turf);
  memset(field_shingle,0,sizeof field_shingle);
  memset(&A, 0, sizeof A);
  A.id = id;
  A.root = world_root;
  A.bounds_min = v3(1e9f, 1e9f, 1e9f);
  A.bounds_max = v3(-1e9f, -1e9f, -1e9f);
  A.kill_y = -20;
  cw_world3d_def wd = cw_world3d_default_def();
  A.world = cw_world3d_create(&wd);
  const palette *p = &PAL[id];
  memset(MB, 0, sizeof MB);
  props_load();
  KM = KMAT[id];
  for (int k = 0; k < K_KINDS; k++) {
    t3_color l = lin(KM[k].tint[0], KM[k].tint[1], KM[k].tint[2]);
    TINT[k][0] = l.r, TINT[k][1] = l.g, TINT[k][2] = l.b;
  }
  mb_macro = 0.14f;
  A.top = 4.1f;
  load_layout(id);
  switch (id) {
    case 0: dress_foundry(p); break;
    case 1: dress_courtyard(p); break;
    case ARENA_SKYVAULT: dress_skyvault(); break;
    case 2: dress_terraces(p); break;
    case ARENA_BATTLE:
      if (bg_have) {
        field_ground();
        if (tune("skyline", 1) > .5f) field_edge();
      }
      break;
  }
  if (tune("skyline", 1) > 0.5f && id != ARENA_BATTLE) { if (id == 0) skyline_foundry(); else skyline(id); } /* ARENA_T_skyline=0 (autopilot): the void, for before and after */
  if(id==2 || id==ARENA_SKYVAULT) outdoor_vehicles(id);
  AB.sep_on = tune("separate", 1) > 0.5f;
}

/* faces laid flush on others (decks, trims, wall boxes sharing a face) 5 mm proud: no surface fights another for the depth
 * test. ARENA_T_separate=0 (autopilot): left as built, the flash sweep's control. Up to three passes (slivers a pass
 * missed), a phase of one a call; true when done */
static bool ab_separate_step(void) {
  CW_PROFILE_SCOPE("arena.separate");
  if (AB.pass < 3 && (AB.pass == 0 || AB.left) && AB.sep_on) {
    clock_t t0 = clock();
    int moved = 0;
    bool done = mb_separate_coplanar_step(MB, K_KINDS, 0.005f, &AB.left, &moved);
    AB.sep_ms += (double)(clock() - t0) * 1000.0 / CLOCKS_PER_SEC;
    if (done) AB.moved += moved, AB.pass++;
    return false;
  }
  A.coplanar_moved = AB.moved, A.coplanar_left = AB.left;
  return true;
}
static void ab_separate_log(void) {
  int id = A.id, moved = A.coplanar_moved, left = A.coplanar_left;
  cw_info("arena %s: %d vertices moved off shared planes in %.1f ms, %d pairs left", ARENA_INFO[id].name, moved, AB.sep_ms, left);
  if (left) cw_warn("arena %s: %d faces still share a plane after separating", ARENA_INFO[id].name, left);
}

static cw_node ab_draw_mesh(mesh_build *b, t3_material *m) {
  t3_geometry *geo = mb_finish(b);
  t3_mesh *mesh = t3_mesh_new(geo, m);
  /* Tinted panes pass light into the cab. Opaque bodywork casts normally. */
  mesh->base.cast_shadow = !m->transparent;
  mesh->base.receive_shadow = true;
  cw_node n = cw_node_new("MeshInstance3D", "Level");
  cw_node_add_child(A.root, n);
  cw_mesh3d_set_procedural(n, mesh);
  t3_release(geo);
  arena_release_mesh(mesh);
  return n;
}

/* Give dense scenery local bounds so each view can cull it. Also keep
 * packed uploads below 4 MiB on SDKs that send each mesh in one write.
 * Group whole triangles after face separation, preserving shared vertices
 * within each batch and the same normals on both sides of a boundary. */
static void ab_sectors(mesh_build *b, t3_material *m) {
  enum { LIMIT = 81920, SIDE = 4 };
  if (b->nv <= LIMIT && b->ni <= 3*LIMIT) {
    ab_draw_mesh(b, m);
    return;
  }
  int head[SIDE*SIDE] = { 0 };
  int *next = malloc(sizeof *next * (size_t)(b->ni/3));
  int *local = calloc((size_t)b->nv, sizeof *local);
  if (!next || !local) abort();
  float cell = A.id == ARENA_BATTLE ? 72 : 20;
  for (int t = b->ni/3 - 1; t >= 0; t--) {
    const float *p = b->pos + 3*b->idx[t*3];
    int x = CW_CLAMP((int)(p[0]/cell + SIDE/2), 0, SIDE-1);
    int z = CW_CLAMP((int)(p[2]/cell + SIDE/2), 0, SIDE-1);
    int sector = z*SIDE + x;
    next[t] = head[sector];
    head[sector] = t+1;
  }
  int base = 1;
  for (int i = 0; i < SIDE*SIDE; i++) {
    mesh_build part = { 0 };
    for (int t = head[i]-1; t >= 0; t = next[t]-1) {
      if (part.nv+3 > LIMIT || part.ni+3 > 3*LIMIT) {
        base += part.nv;
        ab_draw_mesh(&part, m);
      }
      int tri[3];
      for (int j = 0; j < 3; j++) {
        int v = (int)b->idx[3*t+j];
        if (local[v] < base) {
          const float *p = b->pos+3*v, *n = b->nor+3*v, *c = b->col+3*v;
          int a = mb_vert(&part, v3(p[0],p[1],p[2]), v3(n[0],n[1],n[2]), b->uv[2*v], b->uv[2*v+1]);
          if (b->colors) mb_color(&part, a, c[0], c[1], c[2]);
          local[v] = base + a;
        }
        tri[j] = local[v] - base;
      }
      mb_tri(&part, tri[0], tri[1], tri[2]);
    }
    base += part.nv;
    if (part.nv) ab_draw_mesh(&part, m);
  }
  free(next);
  free(local);
  free(b->pos); free(b->nor); free(b->uv); free(b->col); free(b->idx);
  memset(b, 0, sizeof *b);
}

/* A single local mesh moves as a unit, including the cable reeving,
 * winding drum and the tapered return on the hook. */
static void foundry_hoist(t3_material *m) {
  const float iron[]={.065f,.086f,.115f};
  mesh_build b={0};
  const float steel[]={.35f,.38f,.42f};
  mb_box(&b,v3(0,7.56f,0),QI,v3(1.54f,.32f,1.87f),1,CRANE_YELLOW);
  mb_box(&b,v3(0,7.37f,0),QI,v3(1.36f,.08f,1.64f),1,iron);
  for (int s=-1;s<=1;s+=2) {
    for (int k=-1;k<=1;k+=2) {
      mb_box(&b,v3(s*.52f,7.81f,k*.69f),QI,v3(.37f,.28f,.32f),1,iron);
      mb_box(&b,v3(s*.52f,7.82f,k*.87f),QI,v3(.27f,.25f,.08f),1,CRANE_YELLOW);
      mb_box(&b,v3(s*.205f,6.92f,k*.084f),QI,v3(.032f,.86f,.032f),1,steel);
    }
    for (int i=-3;i<=3;i++)
      mb_box(&b,v3(.198f*i,7.56f,s*.943f),t3_quat_from_axis_angle(v3(0,0,1),-.52f),v3(.095f,.29f,.022f),1,iron);
    /* End plates, a row of cooling fins and a steel shaft cap. */
    for (int j=-2;j<=2;j++)
      mb_box(&b,v3(s*.55f,7.16f,j*.076f),QI,v3(.11f,.295f,.042f),1,iron);
    mb_box(&b,v3(s*.62f,7.16f,0),QI,v3(.055f,.24f,.30f),1,steel);
    mb_box(&b,v3(s*.45f,7.175f,0),QI,v3(.14f,.35f,.54f),1,CRANE_YELLOW);
    mb_box(&b,v3(0,6.48f,s*.136f),QI,v3(.55f,.32f,.11f),1,CRANE_YELLOW);
    mb_box(&b,v3(0,6.48f,s*.203f),QI,v3(.16f,.145f,.03f),1,iron);
    for (int k=-1;k<=1;k+=2)
      mb_box(&b,v3(k*.199f,6.48f,s*.199f),QI,v3(.045f,.235f,.027f),1,steel);
  }
  for (int i=0;i<12;i++) {
    float a=i*.52359878f, sn,cs;
    cw_sincos(a,&sn,&cs);
    mb_box(&b,v3(0,7.145f+.20f*cs,.20f*sn),t3_quat_from_axis_angle(v3(1,0,0),a),
           v3(.82f,.043f,.109f),1,i%2 ? iron : steel);
  }
  sk_cyl(&b,0,6.21f,0,.11f,.11f,.29f,10,iron);
  mb_box(&b,v3(-.067f,6.18f,0),t3_quat_from_axis_angle(v3(0,0,1),-.76f),v3(.097f,.26f,.106f),1,steel);
  for (int i=0;i<13;i++) {
    float a=-.51f+i*.289f, sn,cs;
    cw_sincos(a,&sn,&cs);
    mb_box(&b,v3(-.163f*cs,6.047f-.163f*sn,0),t3_quat_from_axis_angle(v3(0,0,1),a),
           v3(.104f-.0049f*i,.068f,.11f-.0045f*i),1,steel);
  }
  A.hoist=ab_draw_mesh(&b,m);
  arena_hoist_motion(0);
}

void arena_hoist_motion(int ticks) {
  if (!A.hoist.id) return;
  /* A twenty second round trip with a one second dwell at each end. */
  float t=(ticks%1200)/600.f;
  float u=cw_clampf(((t>1 ? 2-t : t)-.05f)/.9f,0,1);
  cw_node3d_set_position(A.hoist,v3(4.39f*(2*u*u*(3-2*u)-1),0,-7));
}

static void ab_mesh(int k) {
  CW_PROFILE_SCOPE("arena.mesh");
  int id = A.id;
  mesh_build *b = &MB[k];
  if (!b->nv) return;
  t3_material *m = t3_mesh_physical_material_new(0xffffff);
  m->vertex_colors = true;
  m->roughness = KM[k].rough;
  m->metalness = KM[k].metal;
  tex_apply(m, KM[k].tex, 1, KM[k].normal * tune("normal", 1), 1.0f);
  if (k == K_LAMP) {
    m->emissive = lin(LAMP_RGB[id][0], LAMP_RGB[id][1], LAMP_RGB[id][2]);
    m->emissive_intensity = 6;
  }
  if (k == K_WINDOW) { /* the pane pattern glows: the map is the emissive mask too */
    const tex_set *ts = tex_get(KM[k].tex);
    t3_material_set_texture(m, T3_EMISSIVE_MAP, ts->map);
    m->emissive = (t3_color){ WINDOW_GLOW[id][0], WINDOW_GLOW[id][1], WINDOW_GLOW[id][2] };
    m->emissive_intensity = 1;
  }
  if (k==K_CRATE && A.id==ARENA_BATTLE && bg_have && tune("skyline",1)>.5f)
    field_sails(m);
  if (k == K_PAINT && id == 0) foundry_hoist(m);
  if (A.rotor_count && k == vent_material()) vent_rotors(m);
  ab_sectors(b, m);
  if (k==K_LEAF && id==ARENA_BATTLE && bg_have && tune("skyline",1)>.5f) field_upland(m);
  t3_release(m);
}

static void ab_extras(void) {
  CW_PROFILE_SCOPE("arena.extras");
  if(A.id!=2 && A.id!=ARENA_SKYVAULT) outdoor_vehicles(A.id);
  if (A.id == ARENA_SKYVAULT) build_cabins();
  int id = A.id;
  /* a reflection probe over the whole arena: shiny surfaces reflect the walls instead of open sky, and (ambient) the fill light
   * comes from what the arena really looks like, darker under the walls, coloured by them, instead of a flat sky dome */
  if (tune("probe", 1) > 0.5f) {
    cw_node pr = cw_node_new("ReflectionProbe3D", "Probe");
    t3_vec3 c = v3scale(v3add(A.bounds_min, A.bounds_max), 0.5f), s = v3sub(A.bounds_max, A.bounds_min);
    cw_node3d_set_position(pr, v3(c.x, 5, c.z));
    cw_node_set(pr, "size", cw_val_vec3(s.x + 1, 16, s.z + 1));
    cw_node_set(pr, "origin_offset", cw_val_vec3(0, -1.5f, 0));
    cw_node_set(pr, "box_projection", cw_val_bool(true));
    cw_node_set(pr, "ambient", cw_val_bool(true));
    cw_node_set(pr, "intensity", cw_val_float(tune("probe_i", 1)));
    cw_node_set(pr, "blend_distance", cw_val_float(2));
    cw_node_set(pr, "far", cw_val_float(150));
    cw_node_add_child(A.root, pr);
    A.probe = pr;
  }
  /* bounce light: a grid of light probes about 3 m apart over the arena, baked at load with one bounce, so a shaded street
   * takes the warm light its sunlit floor throws back, corners and undersides darken and a coloured wall tints what is
   * next to it. From Medium up (arena_gi_quality); there it takes over the probe's single ambient. Walls are thinner than
   * the spacing, so a little light reaches through them (the grid has no visibility term): the probes sit between the
   * floor and the roofs only. */
  /* the courtyard only: its sunlit stone throws a strong warm bounce into the shaded streets; in the foundry's halls and on the
   * terraces at dusk the grid on top of their flat ambient lit the shadowed walls evenly and flattened the rooms (sheets in the
   * research notes), so they keep the probe's ambient */
  if (A.id == 1 && tune("grid", 1) > 0.5f) {
    t3_vec3 c = v3scale(v3add(A.bounds_min, A.bounds_max), 0.5f), s = v3sub(A.bounds_max, A.bounds_min);
    float y0 = CW_MAX(A.bounds_min.y, -4.0f), h = A.top + 4.0f - y0;
    cw_node g = cw_node_new("LightProbeGrid3D", "Bounce");
    cw_node3d_set_position(g, v3(c.x, y0 + h * 0.5f, c.z));
    cw_node_set(g, "size", cw_val_vec3(s.x, h, s.z));
    cw_node_set(g, "probes", cw_val_vec3(CW_CLAMP((int)(s.x / 3.0f) + 1, 2, 32), CW_CLAMP((int)(h / 3.0f) + 1, 2, 32), CW_CLAMP((int)(s.z / 3.0f) + 1, 2, 32)));
    cw_node_set(g, "bounces", cw_val_int(1));
    cw_node_set(g, "bake_per_frame", cw_val_int(64));
    cw_node_set(g, "far", cw_val_float(80));
    cw_node_set(g, "intensity", cw_val_float(tune("grid_i", 1)));
    A.grid = g;
  }
  arena_gi_quality(); /* the grid and the lamps' reach for the preset now */
  /* clouds: a sky plane high over the arena, added over the procedural sky and faded out well before the far plane */
  if (tune("clouds", 1) > 0.01f) {
    static const float CL[ARENAS][5] = { /* coverage, tint r g b (linear), height */
      { 0.49f, 1.9f, 1.7f, 1.45f, 54 }, { 0.51f, 1.63f, 1.67f, 1.75f, 54 }, { 0.55f, 1.5f, 0.7f, 0.55f, 60 }, { 0.57f, 1.57f, 1.68f, 1.81f, 42 }, { .47f, 1.91f, 1.68f, 1.55f, 48 } };
    const float *cl = CL[id];
    mesh_build g = { 0 };
    const int cells = 24;
    /* The Farmlands overview and ridgelines rise through the old
     * cloud sheet. Scale its footprint, UVs and fade with altitude. */
    float scale = id == ARENA_BATTLE ? 2.45f : 1;
    const float R = id == ARENA_BATTLE ? 432 : 230;
    for (int j = 0; j <= cells; j++)
      for (int i = 0; i <= cells; i++) {
        float x = -R + 2 * R * (float)i / cells, z = -R + 2 * R * (float)j / cells, r = sqrtf(x * x + z * z);
        int vi = mb_vert(&g, v3(x, cl[4]*scale, z), v3(0, -1, 0), x / (140*scale), z / (140*scale));
        float f = 1 - cw_clampf((r/scale - 80) / (id==ARENA_BATTLE ? 79 : 110),0,1);
        f *= f;
        mb_color(&g, vi, f, f, f);
      }
    for (int j = 0; j < cells; j++)
      for (int i = 0; i < cells; i++) {
        int v0 = j * (cells + 1) + i;
        mb_quad(&g, v0, v0 + cells + 1, v0 + cells + 2, v0 + 1);
      }
    t3_geometry *geo = mb_finish(&g);
    t3_material *m = t3_mesh_basic_material_new(0xffffff);
    m->color = (t3_color){ cl[1] * tune("clouds", 1), cl[2] * tune("clouds", 1), cl[3] * tune("clouds", 1) };
    t3_texture *ct = tex_clouds(cl[0], 1200u + (uint32_t)id);
    t3_material_set_texture(m, T3_MAP, ct);
    t3_release(ct);
    m->vertex_colors = true;
    m->transparent = true;
    m->blending = T3_ADDITIVE_BLENDING;
    m->depth_write = false;
    m->fog = false;
    m->side = T3_DOUBLE_SIDE;
    t3_mesh *mesh = t3_mesh_new(geo, m);
    mesh->base.cast_shadow = false;
    mesh->base.receive_shadow = false;
    mesh->base.frustum_culled = false;
    cw_node n = cw_node_new("MeshInstance3D", "Clouds");
    cw_node_add_child(A.root, n);
    cw_mesh3d_set_procedural(n, mesh);
    t3_release(geo);
    t3_release(m);
    arena_release_mesh(mesh);
  }
}

static void ab_items(void) {
  CW_PROFILE_SCOPE("arena.items");
  /* pickups: a spinning gem and a small coloured light each */
  for (int i = 0; i < A.nitems; i++) {
    item *it = &A.items[i];
    cw_color c = ITEM_COLOR[it->kind];
    it->floor_y = it->pos.y - 0.5f;
    it->node = cw_node_new("Node3D", "Item");
    cw_node3d_set_position(it->node, v3(it->pos.x, it->floor_y + 0.58f, it->pos.z));
    cw_node_add_child(A.root, it->node);
    pickup_model(it->node, it->kind);
    { /* the spot on the floor it stands over, lit in its colour so the item is grounded and the empty spot is still a place */
      cw_node disc = cw_node_new("MeshInstance3D", "ItemSpot");
      cw_node_set(disc, "primitive", cw_val_enum("CYLINDER"));
      cw_node_set(disc, "size", cw_val_vec3(0.62f, 0.03f, 0));
      cw_node_set(disc, "color", cw_val_color(0.05f, 0.05f, 0.055f, 1));
      cw_node_set(disc, "roughness", cw_val_float(0.5));
      cw_node3d_set_position(disc, v3(it->pos.x, it->floor_y + 0.018f, it->pos.z));
      cw_node_add_child(A.root, disc);
      it->spot = disc;
      cw_node glow = cw_node_new("MeshInstance3D", "ItemSpotGlow");
      cw_node_set(glow, "primitive", cw_val_enum("CYLINDER"));
      cw_node_set(glow, "size", cw_val_vec3(0.46f, 0.036f, 0));
      cw_node_set(glow, "color", cw_val_color(c.r * 0.3f, c.g * 0.3f, c.b * 0.3f, 1));
      cw_node_set(glow, "emissive", cw_val_color(c.r * 1.1f, c.g * 1.1f, c.b * 1.1f, 1));
      cw_node_set(glow, "cast_shadow", cw_val_bool(false));
      cw_node3d_set_position(glow, v3(it->pos.x, it->floor_y + 0.02f, it->pos.z));
      cw_node_add_child(A.root, glow);
      it->spot_glow = glow;
    }
    if (tune("itemlight", 1) < 0.5f) continue;
    it->light = cw_node_new("OmniLight3D", "ItemLight");
    cw_node_set(it->light, "color", cw_val_color(c.r, c.g, c.b, 1));
    cw_node_set(it->light, "fog_energy", cw_val_float(0));
    cw_node_set(it->light, "energy", cw_val_float(14));
    cw_node_set(it->light, "range", cw_val_float(5));
    cw_node3d_set_position(it->light, v3(it->pos.x, it->floor_y + 1.5f, it->pos.z));
    cw_node_add_child(A.root, it->light);
  }
}

static void ab_nav(void) {
  CW_PROFILE_SCOPE("arena.nav");
  A.nav = cw_navmesh_build(&AB.nc, &AB.geom);
}

/* the navmesh's input: every static shape and the links (the build itself is ab_nav) */
static void ab_nav_geom(void) {
  CW_PROFILE_SCOPE("arena.nav_geom");
  /* the navmesh over every static shape */
  cw_nav_geom g = { 0 };
  cw_nav_geom_add_world3d(&g, A.world, NULL, CW_NAV_AREA_WALK);
#ifdef CW_NAV_LINKS
  /* links: every pad (one way, to where it throws you), then the level's jumps and drops; each end snapped to the floor
   * under it. A drop that lands no lower than 1 m is no drop (a stair top beside a landing): left out */
  for (int i = 0; i < A.npads; i++)
    cw_nav_geom_add_link(&g, &(cw_nav_link){ .start = A.pads[i].pos, .end = A.pads[i].target, .tag = LINK_PAD,
                                             .radius = 1.0f, .duration = 1.0f, .arc = 2.0f });
  for (int i = 0; i < A.nlinks; i++) {
    /* each end: the first floor below the link's higher end (a drop over a landing finds the landing) */
    t3_vec3 s = A.links[i].s, e = A.links[i].e, hit;
    float top = CW_MAX(s.y, e.y) + 0.6f;
    if (arena_ray(v3(s.x, top, s.z), v3(s.x, s.y - 6, s.z), &hit, NULL)) s = hit;
    if (arena_ray(v3(e.x, top, e.z), v3(e.x, e.y - 6, e.z), &hit, NULL)) e = hit;
    if (A.links[i].tag == LINK_DROP && s.y - e.y < 1.0f) continue;
    cw_nav_geom_add_link(&g, &(cw_nav_link){ .start = s, .end = e, .tag = (uint32_t)A.links[i].tag,
                                             .bidirectional = A.links[i].two, .arc = A.links[i].tag == LINK_JUMP ? 0.6f : 0.3f });
  }
#endif
  cw_nav_config nc = cw_nav_config_default();
  nc.cell_size = 0.25f;
  nc.cell_height = 0.15f;
  nc.agent_height = PLAYER_HT;
  nc.agent_radius = 0.5f;
  nc.agent_max_climb = 0.5f;
  nc.agent_max_slope = 40;
  nc.tile_size = 64;
  AB.geom = g, AB.nc = nc;
}

static void ab_nav_done(void) {
  int id = A.id;
  cw_nav_geom_free(&AB.geom);
  cw_navmesh_stats st = cw_navmesh_get_stats(A.nav);
  A.nav_build_ms = st.build_ms;
  A.nav_polys = st.polys;
#ifdef CW_NAV_LINKS
  A.nav_links = st.links;
  A.nav_links_connected = st.links_connected;
#endif
  cw_navmesh_set_query_extents(A.nav, v3(2, 4, 2));
  cw_info("arena %s: %d triangles-polys, navmesh %.1f ms, %d of %d links connected", ARENA_INFO[id].name, st.polys,
          st.build_ms, A.nav_links_connected, A.nav_links);
}

/* a stage (or a slice of one) a call; true when the arena is built */
bool arena_build_step(int id, cw_node world_root) {
  enum { S_HEAD, S_SEP, S_TEX, S_MESH, S_EXTRAS, S_ITEMS, S_NAV_GEOM, S_NAV };
  switch (AB.stage) {
    case S_HEAD:
      ab_head(id, world_root);
      AB.pass = AB.moved = AB.left = 0, AB.sep_ms = 0;
      AB.stage = S_SEP;
      return false;
    case S_SEP:
      if (!ab_separate_step()) return false;
      ab_separate_log();
      /* The freestanding blades intersect the ground at their roots.
       * Keep these short, two-sided triangles out of the plane search. */
      if (id == ARENA_BATTLE && bg_have) field_grass();
      AB.k = 0;
      AB.stage = S_TEX;
      return false;
    case S_TEX: /* the next material's texture set, a band of rows a call (the mesh takes it made) */
      while (AB.k < K_KINDS && !MB[AB.k].nv) AB.k++;
      if (AB.k >= K_KINDS) { AB.stage = S_EXTRAS; return false; }
      if (tex_warm(KM[AB.k].tex)) AB.stage = S_MESH;
      return false;
    case S_MESH:
      ab_mesh(AB.k++);
      AB.stage = S_TEX;
      return false;
    case S_EXTRAS:
      if ((id==0 || id==1 || (id==ARENA_BATTLE && bg_have)) && !tex_warm(TEX_TRUCK)) return false;
      ab_extras();
      AB.stage = S_ITEMS;
      return false;
    case S_ITEMS:
      ab_items();
      AB.stage = S_NAV_GEOM;
      return false;
    case S_NAV_GEOM:
      ab_nav_geom();
      AB.stage = S_NAV;
      return false;
    case S_NAV:
      ab_nav();
      ab_nav_done();
      AB.stage = S_HEAD;
      return true;
  }
  return true;
}

/* the build in one call */
void arena_build(int id, cw_node world_root) {
  while (!arena_build_step(id, world_root)) {}
}

void arena_gi_quality(void) {
  /* the ceiling lamps reach less far on Very Low and Low: they have no shadows, so most of a 10 m reach is light through the
   * room's own walls onto the street outside, and on a weak GPU that spill was the biggest part of the scene's cost (the
   * courtyard's sixteen lamps: 0.5 ms of 2.6 at Very Low). The room under each lamp stays lit */
  int fx = cw_gfx_effective(CW_GFX_EFFECTS);
  float reach = fx <= CW_QUALITY_VERY_LOW ? LAMP_REACH_VL : fx == CW_QUALITY_LOW ? LAMP_REACH_LOW : 1.0f;
  /* the courtyard in morning sun: on Very Low and Low its arcade lamps are left dark (their pools hardly show by day; the
   * lenses still glow) */
  bool dark = fx <= CW_QUALITY_LOW && A.id == 1 && tune("daylamps", 0) < 0.5f;
  for (int i = 0; i < A.nlamps; i++)
    if (cw_node_valid(A.lamps[i])) cw_node_set(A.lamps[i], "range", cw_val_float(A.lamp_range[i] * reach)), cw_node_set(A.lamps[i], "visible", cw_val_bool(!dark));
  if (!cw_node_valid(A.grid)) return;
  bool on = cw_gfx_effective(CW_GFX_EFFECTS) >= CW_QUALITY_MEDIUM, in = cw_node_parent(A.grid).id != 0;
  if (on && !in) cw_node_add_child(A.root, A.grid);
  else if (!on && in) cw_node_remove_child(A.root, A.grid);
  /* the grid gives the ambient where it is on; the probe's one capture where it is off */
  if (cw_node_valid(A.probe)) cw_node_set(A.probe, "ambient", cw_val_bool(!on));
}

void arena_free(void) {
  if (cw_node_valid(A.grid) && !cw_node_parent(A.grid).id) cw_node_free(A.grid); /* off (Low and Very Low): not in the tree */
  if (cw_navmesh_valid(A.nav)) cw_navmesh_free(A.nav);
  if (cw_world3d_valid(A.world)) cw_world3d_destroy(A.world); /* its shapes first, then the meshes they used */
  for (int i = 0; i < A.nmeshes; i++) cw_mesh3d_destroy(A.meshes[i]);
  memset(&A, 0, sizeof A);
}

bool arena_ray(t3_vec3 from, t3_vec3 to, t3_vec3 *point, t3_vec3 *normal) {
  cw_ray_hit3d h;
  cw_phys_filter fl = cw_phys_filter_layers(~(1u << 2)); /* the level, never a ragdoll (soldier.c: their layer) */
  if (!cw_world3d_raycast(A.world, from, v3sub(to, from), &fl, &h) || !h.shape.id) return false;
  if (point) *point = h.point;
  if (normal) *normal = h.normal;
  return true;
}

/* the level's mood: sky, sun, fog, grade. Autopilot builds read ARENA_T_<name> from the environment to try values without a rebuild. */
float arena_tune(const char *name, float def) { return tune(name, def); }
/* values set by the debug command "sw tune <name> <value>" (any build: the flash sweep's controls on a cart), ahead of
 * ARENA_T_<name> (autopilot builds) */
#define TUNE_SET_MAX 16
static struct { char name[24]; float v; } TUNE_SET[TUNE_SET_MAX];
static int tune_set_n;
void arena_tune_set(const char *name, float v) {
  for (int i = 0; i < tune_set_n; i++)
    if (!strcmp(TUNE_SET[i].name, name)) { TUNE_SET[i].v = v; return; }
  if (tune_set_n == TUNE_SET_MAX) return;
  snprintf(TUNE_SET[tune_set_n].name, sizeof TUNE_SET[0].name, "%s", name);
  TUNE_SET[tune_set_n++].v = v;
}
static float tune(const char *name, float def) {
  for (int i = 0; i < tune_set_n; i++)
    if (!strcmp(TUNE_SET[i].name, name)) return TUNE_SET[i].v;
#ifdef ARENA_AUTOPILOT
  char key[48];
  snprintf(key, sizeof key, "ARENA_T_%s", name);
  const char *e = getenv(key);
  if (e) return (float)atof(e);
#else
  (void)name;
#endif
  return def;
}

typedef struct mood {
  float tod, decl, north;           /* sun position */
  float sun, sky, mie, rayleigh;    /* sun and sky energy, haze */
  float ambient;                    /* flat ambient on top of the sky's: at 0 shadowed walls and the gun went black, and enemies with them */
  float fog_density, fog_falloff, fog_scatter;
  cw_color fog;
  float ev, bloom, bloom_thresh;
  float ssr;
  const char *lut;
  float volamb;                     /* volumetric fog: the share of fog colour scattered from everywhere (low: shafts stand out) */
  int shafts;                       /* volumetric light shafts on */
} mood;

static const mood MOODS[ARENAS] = {
  /* FOUNDRY: late afternoon sun raking through the roof trusses, warm key, cool steel shadows, sodium lamps */
  { 16.0f, 14, 20, 4.4f, 1.0f, 0.8f, 1.0f, 0.57f, 0.008f, 0.12f, 0.35f, { 0.12f, 0.25f, 0.42f, 1 }, -0.05f, 0.16f, 1.85f, 1, "luts/foundry.cube", 0.18f, 1 },
  /* COURTYARD: clear morning, crisp shadows, warm stone against a deep blue sky */
  { 9.6f, 20, 130, 3.75f, 1.18f, 0.6f, 1.0f, 0.17f, 0.0038f, 0.1f, 0.35f, { 0.45f, 0.5f, 0.58f, 1 }, -0.45f, 0.25f, 1.8f, 0, "luts/courtyard.cube", 0.3f, 0 },
  /* TERRACES: dusk, a low red sun, violet haze, the lamps coming on over wet slate */
  { 17.5f, 10, 250, 3.6f, 1.0f, 1.2f, 1.1f, 0.34f, 0.0055f, 0.1f, 0.6f, { 0.2f, 0.16f, 0.24f, 1 }, 0.04f, 0.29f, 1.6f, 1, "luts/terraces.cube", 0.15f, 1 },
  /* FARMLANDS: late morning over open country, a light haze that pales the far hills */
  { 8.4f, 18, 60, 4.5f, 1.32f, 0.34f, 1.26f, 0.28f, 0.00205f, 0.023f, 0.27f, { 0.25f, 0.47f, 0.76f, 1 }, -0.14f, 0.17f, 1.8f, 0, "luts/courtyard.cube", 0.3f, 0 },
  { 16.4f, 18, 24, 4.3f, 1.12f, .7f, 1, .34f, .004f, .05f, .4f, { .55f, .6f, .66f, 1 }, -.15f, .25f, 1.8f, 0, "luts/courtyard.cube", .3f, 0 },
};

void arena_mood(int id, cw_node env, cw_node sun, cw_node sky, cw_node fog, cw_node post) {
  const palette *p = &PAL[id];
  const mood *m = &MOODS[id];
  cw_node_set(env, "background", cw_val_color(p->sky_bottom.r, p->sky_bottom.g, p->sky_bottom.b, 1));
  cw_node_set(env, "sky_color", cw_val_color(p->sky_top.r, p->sky_top.g, p->sky_top.b, 1));
  cw_node_set(env, "ground_color", cw_val_color(p->floor.r * 0.5f, p->floor.g * 0.5f, p->floor.b * 0.5f, 1));
  cw_node_set(env, "ambient_energy", cw_val_float(tune("ambient", m->ambient)));
  /* Blue skylight keeps the shaded stone and steel distinct from the warm pools of light. */
  cw_node_set(env, "ambient_color", id == 0 ? cw_val_color(.46f,.73f,1,1) : (id == 1 || id == ARENA_BATTLE || id == ARENA_SKYVAULT) ? cw_val_color(.54f,.76f,1,1) : cw_val_color(1,1,1,1));
  cw_node_set(env, "hemi_energy", cw_val_float(id == 0 ? .72f : id == 1 ? .47f : id == ARENA_SKYVAULT ? .36f : id == ARENA_BATTLE ? .26f : 0));
  cw_node_set(sky, "time_of_day", cw_val_float(tune("tod", m->tod)));
  cw_node_set(sky, "declination", cw_val_float(m->decl));
  cw_node_set(sky, "north", cw_val_float(m->north));
  cw_node_set(sky, "sun_energy", cw_val_float(tune("sun", m->sun)));
  cw_node_set(sky, "sky_energy", cw_val_float(tune("sky", m->sky)));
  cw_node_set(sky, "mie", cw_val_float(m->mie));
  cw_node_set(sky, "rayleigh", cw_val_float(m->rayleigh));
  cw_node_set(fog, "density", cw_val_float(tune("fog", m->fog_density)));
  cw_node_set(fog, "height_falloff", cw_val_float(m->fog_falloff));
  cw_node_set(fog, "sun_scatter", cw_val_float(m->fog_scatter));
  cw_node_set(fog, "color", cw_val_color(m->fog.r, m->fog.g, m->fog.b, 1));
  cw_node_set(fog, "volumetric", cw_val_bool(tune("shafts", (float)m->shafts) > 0.5f));
  cw_node_set(fog, "volumetric_distance", cw_val_float(48));
  cw_node_set(post, "exposure_ev", cw_val_float(tune("ev", m->ev)));
  cw_node_set(post, "bloom_intensity", cw_val_float(tune("bloom", m->bloom)));
  cw_node_set(post, "bloom_threshold", cw_val_float(m->bloom_thresh));
  cw_node_set(post, "ssr", cw_val_bool(m->ssr != 0 && tune("ssr", 1) > 0.5f));
  cw_node_set(post, "grade", cw_val_bool(tune("grade", 1) > 0.5f));
  cw_node_set(post, "grade_intensity", cw_val_float(id == 1 ? .66f : 1));
  cw_node_set(post, "lut", cw_val_string(m->lut));
  {
    static const char *TM[] = { "NONE", "LINEAR", "REINHARD", "CINEON", "ACES_FILMIC", "AGX", "NEUTRAL" };
    int tm = (int)tune("tm", 4); /* ACES filmic: AgX greys this palette out */
    cw_node_set(post, "tonemap", cw_val_enum(TM[tm < 0 || tm > 6 ? 5 : tm]));
  }
  cw_node_set(sky, "environment", cw_val_bool(tune("skyenv", 1) > 0.5f));
  cw_node_set(fog, "volumetric_ambient", cw_val_float(tune("volamb", m->volamb)));
  cw_node_set(sun, "shadow", cw_val_bool(tune("sunshadow", 1) > 0.5f));
  { /* the sun's shadow camera stands where the light does, looking along it, and draws only what lies past its near plane:
     * at the origin (where the sun node was) every caster on the sun's side of a plane through the arena's middle was cut
     * out of the map, and that half of the arena had no sun shadow. It stands out along the sun from the arena's middle,
     * past every corner, and its square covers them all */
    const float d2r = 3.14159265f / 180.0f;
    float h = (tune("tod", m->tod) - 12) * 15 * d2r, lat = 35 * d2r, dec = m->decl * d2r; /* (sky.c sun_direction) */
    float east = -cosf(dec) * sinf(h), north = sinf(dec) * cosf(lat) - cosf(dec) * cosf(h) * sinf(lat), up = sinf(dec) * sinf(lat) + cosf(dec) * cosf(h) * cosf(lat);
    float so = sinf(m->north * d2r), co = cosf(m->north * d2r);
    t3_vec3 s = { east * co - north * so, up, -east * so - north * co };
    float sl = sqrtf(s.x * s.x + s.y * s.y + s.z * s.z);
    s = (t3_vec3){ s.x / sl, s.y / sl, s.z / sl };
    t3_vec3 c = v3scale(v3add(A.bounds_min, A.bounds_max), 0.5f), half = v3scale(v3sub(A.bounds_max, A.bounds_min), 0.5f);
    float r = sqrtf(half.x * half.x + half.y * half.y + half.z * half.z);
    /* ARENA_T_sunpos=0 (autopilot): the sun node left at the origin, for before and after */
    if (tune("sunpos", 1) > 0.5f) cw_node3d_set_position(sun, v3add(c, v3scale(s, r + 20)));
    cw_node_set(sun, "shadow_extent", cw_val_float(fmaxf(46, r + 1)));
    cw_node_set(sun, "shadow_far", cw_val_float(2 * r + 60));
  }
  cw_node_set(sky, "background", cw_val_bool(tune("skybg", 1) > 0.5f));
  cw_node_set(post, "ssao", cw_val_bool(tune("ssao", 1) > 0.5f));
  {
    static const char *DV[] = { "NONE", "DEPTH", "NORMALS", "AO", "VELOCITY", "BLOOM" };
    int dv = (int)tune("dv", 0);
    cw_node_set(post, "debug_view", cw_val_enum(DV[dv < 0 || dv > 5 ? 0 : dv]));
  }
}

/* ── the skyline past the courtyard and the terraces. A real place seen from a distance: the courtyard sits low in a valley,
 * a hill town of plastered houses with tiled roofs on the slopes round it, a church tower, cypresses and olive groves, the
 * hills closing the horizon; the terraces stand in a city at dusk, a street grid of dark blocks and towers with lit
 * windows, street lamps and red warning lamps, the tall ones against the sunset. 40 to 175 m from the middle (the cameras'
 * far plane is 220 m from anywhere in the arena), sized to show just over the wall line from the arena floor and more
 * from its heights.
 *
 * One mesh, one draw, the level's own material shape (no new program): lit by the sun and the sky like the level (vertex
 * colours), never casting shadows. Aerial perspective: each vertex fades toward the sky behind it with distance (thinner
 * with height). The fade is the vertex colour scaled down by (1 - haze) plus emitted sky light, read from a small table
 * (the emissive map) of the sky's own horizon radiance (cw_sky_radiance: the sky's model on the CPU, the
 * same sun) by bearing from the sun and haze amount; the vertex's uv picks the cell. Lit windows and lamps are cells of
 * the same table: their glow, hazed the same way. Nothing floats: every building stands sunk into the ground under its
 * lowest corner, on a stone base where the slope needs one. ── */
#include "cartwheel/environment.h"

#define SK_W 128     /* haze steps */
#define SK_HZ 16
enum { GLOW_WARM, GLOW_PALE, GLOW_COOL, GLOW_RED,
       GLOW_LAMP, GLOW_HONEY, GLOW_OFFICE, GLOW_SHADE,
       GLOW_GLASS, GLOW_SKY, GLOW_ROSE, GLOW_BRASS, GLOWS };
#define SK_ROWS (SK_HZ + 4 * GLOWS) /* horizon plus four sun bearings per light */

static struct {
  mesh_build b;
  float sun_az;           /* the sun's bearing (atan2(x, z)) */
  float k, hscale, fmax;  /* haze per metre past the wall, the height it thins over, the most it hides */
  int id, cols, rows;
} SK;

static t3_vec3 sk_v3(float x, float y, float z) { return (t3_vec3){ x, y, z }; }
static t3_vec3 sk_add(t3_vec3 a, t3_vec3 b) { return (t3_vec3){ a.x + b.x, a.y + b.y, a.z + b.z }; }
static t3_vec3 sk_mul(t3_vec3 a, float s) { return (t3_vec3){ a.x * s, a.y * s, a.z * s }; }
static t3_vec3 sk_norm(t3_vec3 a) { float l = sqrtf(a.x * a.x + a.y * a.y + a.z * a.z); return l > 1e-9f ? sk_mul(a, 1 / l) : a; }
static t3_vec3 sk_cross(t3_vec3 a, t3_vec3 b) { return (t3_vec3){ a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x }; }

static float sk_haze(t3_vec3 p) {
  float d = sqrtf(p.x * p.x + p.z * p.z) - 30;
  if (d < 0) d = 0;
  /* A clear inner gorge gives the first spur a silhouette against
   * the mist. Leave the far range and the valley floor in haze. */
  if (SK.id == ARENA_SKYVAULT) {
    float shelf = CW_CLAMP((p.y+26)*.06f,0,1);
    d *= 1-.64f*shelf*CW_CLAMP((119-d)/65,0,1);
  }
  return SK.fmax * (1 - expf(-d * SK.k * expf(-fmaxf(p.y, 0) / SK.hscale)));
}
static int sk_bearing(t3_vec3 p, int steps) { /* 0 toward the sun .. steps-1 away from it */
  float a = atan2f(p.x, p.z) - SK.sun_az;
  while (a > 3.14159265f) a -= 6.2831853f;
  while (a < -3.14159265f) a += 6.2831853f;
  int r = (int)(fabsf(a) / 3.14159265f * (float)(steps - 1) + 0.5f);
  return r < 0 ? 0 : r > steps - 1 ? steps - 1 : r;
}
static float sk_u(float f) { return (f * (float)(SK_W - 1) + 0.5f) / (float)SK_W; }
static float sk_vrow(int row) { return ((float)row + 0.5f) / (float)SK_ROWS; }
/* a vertex of the hull: albedo (linear) faded by the haze, the haze emitted from the table */
static int sk_vert(t3_vec3 p, t3_vec3 n, const float alb[3]) {
  float f = sk_haze(p);
  if (SK.id == ARENA_SKYVAULT || SK.id == 1) {
    /* Mist collects low in the gorge. Keep the rock above it in relief. */
    float lift = CW_CLAMP((p.y+9)/48,0,1);
    f *= 1-(SK.id == 1 ? .43f : .76f)*lift;
    if (SK.id == 1) f *= .44f+.56f*CW_CLAMP((sqrtf(p.x*p.x+p.z*p.z)-80)/68,0,1);
    if (SK.id == ARENA_SKYVAULT) {
      float near = CW_CLAMP((135-sqrtf(p.x*p.x+p.z*p.z))/75,0,1);
      f *= .54f-.43f*near;
      f += .22f*CW_CLAMP((-p.y-6)/26,0,1)*(1-f);
    }
  }
  int v = mb_vert(&SK.b, p, n, sk_u(f), sk_vrow(sk_bearing(p, SK_HZ)));
  mb_color(&SK.b, v, alb[0] * (1 - f), alb[1] * (1 - f), alb[2] * (1 - f));
  return v;
}
static void sk_quad(t3_vec3 a, t3_vec3 b, t3_vec3 c, t3_vec3 d, const float alb[3]) { /* counter-clockwise seen from outside */
  t3_vec3 n = sk_norm(sk_cross(sk_add(b, sk_mul(a, -1)), sk_add(d, sk_mul(a, -1))));
  int i0 = sk_vert(a, n, alb), i1 = sk_vert(b, n, alb), i2 = sk_vert(c, n, alb), i3 = sk_vert(d, n, alb);
  mb_quad(&SK.b, i0, i1, i2, i3);
}
static void sk_tri(t3_vec3 a, t3_vec3 b, t3_vec3 c, const float alb[3]) {
  t3_vec3 n = sk_norm(sk_cross(sk_add(b, sk_mul(a, -1)), sk_add(c, sk_mul(a, -1))));
  mb_tri(&SK.b, sk_vert(a, n, alb), sk_vert(b, n, alb), sk_vert(c, n, alb));
}
/* a glowing quad (a lit window, a lamp's face): its glow and haze from the table, one cell for the whole quad */
static void sk_glow_quad(t3_vec3 a, t3_vec3 b, t3_vec3 c, t3_vec3 d, int glow) {
  t3_vec3 m = sk_mul(sk_add(sk_add(a, b), sk_add(c, d)), 0.25f);
  t3_vec3 n = sk_norm(sk_cross(sk_add(b, sk_mul(a, -1)), sk_add(d, sk_mul(a, -1))));
  float u = sk_u(sk_haze(m)), v = sk_vrow(SK_HZ + glow * 4 + sk_bearing(m, 4));
  int i[4];
  t3_vec3 p[4] = { a, b, c, d };
  for (int k = 0; k < 4; k++) {
    i[k] = mb_vert(&SK.b, p[k], n, u, v);
    mb_color(&SK.b, i[k], 0.01f, 0.01f, 0.01f);
  }
  mb_quad(&SK.b, i[0], i[1], i[2], i[3]);
}

/* a building's frame: base centre, yaw, the local axes X (along w) and Z (along d) */
typedef struct sk_frame { t3_vec3 c, X, Z; } sk_frame;
static sk_frame sk_frame_at(float x, float y, float z, float yaw) {
  float s = sinf(yaw), co = cosf(yaw);
  return (sk_frame){ sk_v3(x, y, z), sk_v3(co, 0, -s), sk_v3(s, 0, co) };
}
static t3_vec3 sk_at(const sk_frame *f, float lx, float ly, float lz) {
  return sk_add(f->c, sk_add(sk_mul(f->X, lx), sk_add(sk_v3(0, ly, 0), sk_mul(f->Z, lz))));
}
/* an upright box w x d from y0 to y1 (frame-relative heights), sides and top */
static void sk_box(const sk_frame *f, float ox, float oz, float w, float d, float y0, float y1, const float alb[3], bool top) {
  float hx = w / 2, hz = d / 2;
  t3_vec3 c[8];
  for (int k = 0; k < 8; k++) c[k] = sk_at(f, ox + ((k & 1) ? hx : -hx), (k & 4) ? y1 : y0, oz + ((k & 2) ? hz : -hz));
  /* corners: bit0 +x, bit1 +z, bit2 top */
  sk_quad(c[3], c[1], c[5], c[7], alb); /* +x: from +z to -z */
  sk_quad(c[0], c[2], c[6], c[4], alb); /* -x */
  sk_quad(c[2], c[3], c[7], c[6], alb); /* +z */
  sk_quad(c[1], c[0], c[4], c[5], alb); /* -z */
  if (top) sk_quad(c[6], c[7], c[5], c[4], alb);
}
/* a roof over a w x d footprint whose walls end at yt: gable (ridge along x), hip, or a pyramid (hip on a square) */
static void sk_roof(const sk_frame *f, float w, float d, float yt, float pitch, bool hip, const float tile[3], const float wall[3]) {
  const float o = 0.45f, tp = tanf(pitch), rise = d * 0.5f * tp, ye = yt - o * tp;
  const float under[3] = { tile[0] * 0.3f, tile[1] * 0.3f, tile[2] * 0.3f };
  float rx = hip ? fmaxf(w * 0.5f - d * 0.5f, 0) : w * 0.5f + o; /* the ridge's half length */
  t3_vec3 r0 = sk_at(f, -rx, yt + rise, 0), r1 = sk_at(f, rx, yt + rise, 0);
  t3_vec3 e0 = sk_at(f, -w / 2 - o, ye, d / 2 + o), e1 = sk_at(f, w / 2 + o, ye, d / 2 + o);
  t3_vec3 b0 = sk_at(f, -w / 2 - o, ye, -d / 2 - o), b1 = sk_at(f, w / 2 + o, ye, -d / 2 - o);
  sk_quad(e0, e1, r1, r0, tile);      /* the front slope */
  sk_quad(b1, b0, r0, r1, tile);      /* the back slope */
  sk_quad(r0, r1, e1, e0, under);     /* the eaves seen from below */
  sk_quad(r1, r0, b0, b1, under);
  if (hip) {
    sk_tri(e1, b1, r1, tile);         /* the hipped ends */
    sk_tri(b0, e0, r0, tile);
  } else { /* the gable ends, in the wall's colour */
    sk_tri(sk_at(f, w / 2, yt, d / 2), sk_at(f, w / 2, yt, -d / 2), sk_at(f, w / 2, yt + rise, 0), wall);
    sk_tri(sk_at(f, -w / 2, yt, -d / 2), sk_at(f, -w / 2, yt, d / 2), sk_at(f, -w / 2, yt + rise, 0), wall);
  }
}
/* the faces of a box that look back toward the arena (others are never seen from it): calls fn per face with its frame */
typedef struct sk_face { t3_vec3 o, r, n; float w; } sk_face; /* bottom centre, right (seen from outside), out, width */
static int sk_faces_toward(const sk_frame *f, float w, float d, sk_face out[4]) {
  int n = 0;
  sk_face all[4] = {
    { sk_at(f, w / 2, 0, 0), sk_mul(f->Z, -1), f->X, d }, { sk_at(f, -w / 2, 0, 0), f->Z, sk_mul(f->X, -1), d },
    { sk_at(f, 0, 0, d / 2), f->X, f->Z, w }, { sk_at(f, 0, 0, -d / 2), sk_mul(f->X, -1), sk_mul(f->Z, -1), w },
  };
  for (int k = 0; k < 4; k++) {
    t3_vec3 to = sk_norm(sk_v3(-all[k].o.x, 0, -all[k].o.z));
    if (all[k].n.x * to.x + all[k].n.z * to.z > 0.1f) out[n++] = all[k];
  }
  return n;
}
static void sk_rect(const sk_face *fc, float x, float y, float w, float h, float out, const float *alb, int glow) {
  t3_vec3 o = sk_add(fc->o, sk_mul(fc->n, out));
  t3_vec3 a = sk_add(o, sk_add(sk_mul(fc->r, x - w / 2), sk_v3(0, y, 0))), b = sk_add(o, sk_add(sk_mul(fc->r, x + w / 2), sk_v3(0, y, 0)));
  t3_vec3 c = sk_add(b, sk_v3(0, h, 0)), d = sk_add(a, sk_v3(0, h, 0));
  if (glow >= 0) sk_glow_quad(a, b, c, d, glow);
  else sk_quad(a, b, c, d, alb);
}

static float sk_rnd(uint32_t *s) { *s = *s * 1664525u + 1013904223u; return (float)(*s >> 8) / 16777216.0f; }
static float sk_lin1(float c) { return c <= 0.04045f ? c / 12.92f : powf((c + 0.055f) / 1.055f, 2.4f); }
static void sk_srgb(float r, float g, float b, float out[3]) { out[0] = sk_lin1(r), out[1] = sk_lin1(g), out[2] = sk_lin1(b); }

/* Oblique rock strata shared by both ranges. Intersect the tilted
 * bedding with folds at two scales so cliff faces break into ledges. */
static float sk_ledge(float x, float z, float h) {
  float bed = h*.59f + .19f*x - .11f*z + 1.3f*sinf(.09f*x+.13f*z);
  return .94f*sinf(bed) + .54f*sinf(2.19f*bed+.33f*z) + .64f*sinf(.67f*x+.49f*z);
}

/* ── the courtyard's valley: the ground's height (smooth hills, a ring of higher ridges to close the horizon) ── */
static float sk_hill(float x, float z) {
  float r = sqrtf(x * x + z * z), a = atan2f(x, z);
  if (r < 44) return -0.3f;
  float slope = 0.17f + 0.09f * sinf(2 * a + 0.7f) + 0.06f * sinf(3 * a + 2.1f) + 0.03f * sinf(5 * a + 0.4f);
  float t = (r - 44) / 30;
  float ease = t < 1 ? t * t * (3 - 2 * t) : 1;                         /* the valley floor curves up into the slopes */
  float h = (r - 44) * slope * ease;
  /* A broken limestone rim, with a second shoulder above the village.
   * Keep the valley floor smooth under the farms. */
  if (r > 140) {
    /* A ridged profile with narrow ravines. Drift across the slope
     * so the light picks out layered, diagonal ribs of rock. */
    float u = a + (r-144)*.0016f;
    float teeth = fabsf(sinf(17*u+.4f))*.19f + fabsf(sinf(27*u+1.6f))*.14f
                + fabsf(sinf(59*u+1.1f))*.12f + fabsf(sinf(83*u-.9f))*.03f;
    float relief = 1.16f + .48f*sinf(4*a+1.3f) + .31f*sinf(7*a) + .26f*sinf(11*a+2) - teeth;
    float crest = 166 + 7*sinf(6*u) + 3*sinf(17*u+.2f);
    h += fminf(r-140, 2*crest-r-140)*relief;
    h += CW_CLAMP((r-140)/14,0,1) * sk_ledge(x,z,h);
  }
  h += ease * (2.2f * sinf(x * 0.071f + 0.4f) * sinf(z * 0.063f + 1.1f) + 1.1f * sinf(x * 0.17f + z * 0.13f));
  return h - 0.3f;
}
static float sk_city(float x, float z) { (void)x, (void)z; return -0.3f; }

/* the ground: a ring from just past the walls to the edge, its colour from fields and groves (courtyard) or the city's
 * roofs and streets (terraces) */
static void sk_ground(float (*hf)(float, float), bool town) {
  const int NA = town ? 456 : 128, NR = town ? 42 : 34;
  SK.cols = NA+1; SK.rows = NR+1;
  float rad[NR + 1];
  for (int j = 0; j <= NR; j++) {
    float t = (float)j / NR;
    /* Only two rings span the sunken floor. Spend the recovered rows
       on the exposed rock between the deck and the first tree line. */
    if (SK.id == ARENA_SKYVAULT)
      rad[j] = j==0 ? 1 : j==1 ? 34 : 42 + 133*(j-2)/(float)(NR-2);
    else rad[j] = 33 + 142*t*(town ? 1.46f-.46f*t : .55f+.45f*t);
  }
  int base = SK.b.nv;
  for (int j = 0; j <= NR; j++)
    for (int i = 0; i <= NA; i++) {
      float a = 6.2831853f * (float)i / NA, r = rad[j], x = sinf(a) * r, z = cosf(a) * r, e = 0.6f;
      t3_vec3 p = sk_v3(x, hf(x, z), z);
      t3_vec3 n = sk_norm(sk_v3(hf(x - e, z) - hf(x + e, z), 2 * e, hf(x, z - e) - hf(x, z + e)));
      float c[3];
      if (town) { /* fields, groves and dry grass in patches, darker in the folds */
        float m = 0.5f + 0.5f * sinf(x * 0.05f + 0.3f) * sinf(z * 0.043f + 1.7f), q = 0.5f + 0.5f * sinf(x * 0.11f - z * 0.09f + 0.8f);
        if (SK.id == ARENA_SKYVAULT) {
          /* The gorge map carries its own snow line. Keep the vertex
           * lighting broad so it survives the texture mip chain. */
          float sun = CW_CLAMP(n.x*sinf(SK.sun_az)+n.z*cosf(SK.sun_az),0,1);
          float light = (.45f+.74f*sun)*(.83f+.34f*m);
          c[0] = .75f*light; c[1] = .91f*light; c[2] = 1.08f*light;
          sk_vert(p,n,c);
          continue;
        }
        float g[3], dry[3], field[3];
        sk_srgb(0.27f, 0.32f, 0.15f, g), sk_srgb(0.48f, 0.43f, 0.27f, dry), sk_srgb(0.40f, 0.30f, 0.19f, field);
        float stone = CW_CLAMP((r-130)/23, 0, 1);
        float strata = .5f+.24f*sk_ledge(x,z,p.y);
        float facing = CW_CLAMP(n.x*sinf(SK.sun_az)+n.z*cosf(SK.sun_az),0,1);
        float ridge = (.44f+.48f*q+.25f*strata)*(.6f+.8f*facing);
        float drift = 8*m + 6*strata - 4*facing;
        float snow = CW_CLAMP((p.y+drift-46)/8,0,1)*CW_CLAMP((n.y-.26f)*2.8f,0,1);
        for (int k = 0; k < 3; k++) {
          float grass = g[k]*m + dry[k]*(1-m)*(1-q*.6f) + field[k]*(1-m)*q*.6f;
          float rock = (.042f+.034f*k)*ridge*1.87f;
          float ice = (.59f+.075f*k)*(.55f+.45f*facing)*1.36f;
          c[k] = grass*(1-stone) + (rock*(1-snow)+ice*snow)*stone;
        }
      } else sk_srgb(0.07f, 0.07f, 0.08f, c);
      sk_vert(p, n, c);
    }
  for (int j = 0; j < NR; j++)
    for (int i = 0; i < NA; i++) {
      int v0 = base + j * (NA + 1) + i;
      mb_quad(&SK.b, v0, v0 + NA + 1, v0 + NA + 2, v0 + 1); /* seen from above */
    }
}
/* The analytic hill sets the vertices. Feet and foundations need the
 * triangle between them, especially over the broken limestone rim.
 * During construction the builder owns the positions. Afterwards the
 * same array layout lives in the skyline mesh for the life of the map. */
static float sk_surface(float x, float z) {
  const float *p = SK.b.pos ? SK.b.pos : A.sky_ground->attributes[T3_ATTR_POSITION]->array;
  int cols = SK.cols;
  float angle = atan2f(x,z);
  if (angle < 0) angle += 6.2831853f;
  int i = CW_CLAMP((int)(angle*((cols-1)/6.2831853f)),0,cols-2);
  /* Each ring edge is a chord. Comparing radii alone can put a point
   * just outside a chord in the wrong row. */
  int lo=0, hi=SK.rows-1;
  while (hi-lo>1) {
    int mid=(lo+hi)/2;
    const float *a=p+3*(mid*cols+i), *b=a+3;
    if ((b[0]-a[0])*(z-a[2]) > (b[2]-a[2])*(x-a[0])) lo=mid;
    else hi=mid;
  }
  const float *a=p+3*(lo*cols+i), *c=a+3*(cols+1);
  float dx=x-a[0], dz=z-a[2], cx=c[0]-a[0], cz=c[2]-a[2];
  float side=cx*dz-cz*dx;
  const float *b=a+3*(side>0 ? cols : 1);
  float bx=b[0]-a[0], bz=b[2]-a[2];
  return a[1]+(side*(b[1]-a[1])+(dx*bz-dz*bx)*(c[1]-a[1]))/(cx*bz-cz*bx);
}

static float sk_lowest(float (*hf)(float, float), const sk_frame *f, float w, float d, float *hi) {
  float lo = 1e9f, h2 = -1e9f;
  for (int k = 0; k < 9; k++) {
    t3_vec3 p = sk_at(f, (float)(k % 3 - 1) * w / 2, 0, (float)(k / 3 - 1) * d / 2);
    float y = hf(p.x, p.z);
    lo = fminf(lo, y), h2 = fmaxf(h2, y);
  }
  *hi = h2;
  return lo;
}

/* a house on the slope: a stone base where the ground falls away, plastered walls, small dark windows (or shutters), a
 * tiled roof, a chimney now and then */
typedef struct sk_spot { float x, z, r; } sk_spot;
static sk_spot SPOT[400];
static int nspot;
static bool sk_free(float x, float z, float r) {
  if (x * x + z * z > 172 * 172 || fabsf(x) < 36 + r && fabsf(z) < 36 + r) return false;
  for (int i = 0; i < nspot; i++) {
    float dx = SPOT[i].x - x, dz = SPOT[i].z - z, m = SPOT[i].r + r;
    if (dx * dx + dz * dz < m * m) return false;
  }
  return true;
}
static void sk_house(uint32_t *rs, float x, float z, float w, float d, float storeys, float yaw) {
  static const float PL[6][3] = { { 0.86f, 0.78f, 0.62f }, { 0.80f, 0.62f, 0.42f }, { 0.90f, 0.86f, 0.78f }, { 0.78f, 0.56f, 0.48f },
                                  { 0.72f, 0.66f, 0.52f }, { 0.84f, 0.72f, 0.50f } };
  static const float TL[4][3] = { { 0.60f, 0.30f, 0.20f }, { 0.55f, 0.33f, 0.24f }, { 0.66f, 0.38f, 0.25f }, { 0.48f, 0.28f, 0.22f } };
  float wall[3], tile[3], stone[3], dark[3], shut[3];
  const float *pl = PL[(int)(sk_rnd(rs) * 6) % 6], *tl = TL[(int)(sk_rnd(rs) * 4) % 4];
  float v = 0.9f + sk_rnd(rs) * 0.15f;
  sk_srgb(pl[0] * v, pl[1] * v, pl[2] * v, wall), sk_srgb(tl[0], tl[1], tl[2], tile);
  sk_srgb(0.52f, 0.48f, 0.42f, stone), sk_srgb(0.07f, 0.06f, 0.06f, dark);
  if (sk_rnd(rs) < .5f) sk_srgb(.22f,.50f,.46f,shut); else sk_srgb(.58f,.31f,.16f,shut);
  sk_frame f = sk_frame_at(x, 0, z, yaw);
  float hi, lo = sk_lowest(sk_surface, &f, w, d, &hi);
  float floor0 = hi + 0.15f, h = storeys * 3.0f + 0.4f;
  if (hi - lo > 0.6f) sk_box(&f, 0, 0, w + 0.5f, d + 0.5f, lo - 0.6f, floor0, stone, true); /* the terrace it stands on */
  sk_box(&f, 0, 0, w, d, lo - 0.6f, floor0 + h, wall, false);
  bool hip = sk_rnd(rs) < 0.4f;
  sk_roof(&f, w, d, floor0 + h, 0.42f + sk_rnd(rs) * 0.1f, hip, tile, wall);
  if (sk_rnd(rs) < 0.45f) sk_box(&f, w * 0.25f, -d * 0.2f, 0.7f, 0.7f, floor0 + h, floor0 + h + d * 0.5f * 0.5f + 1.2f, wall, true);
  sk_face fc[4];
  int nf = sk_faces_toward(&f, w, d, fc);
  bool shutters = sk_rnd(rs) < .62f;
  float reveal[3], trim[3], shade[3], sky[3];
  sk_srgb(.35f,.49f,.58f,sky);
  uint32_t detail=*rs; /* Keep the random stream for the town plan intact. */
  sk_srgb(.36f,.26f,.19f,reveal);
  sk_srgb(.93f,.81f,.62f,trim);
  for (int j = 0; j < 3; j++) shade[j] = wall[j]*.35f;
  for (int k = 0; k < nf; k++) {
    sk_rect(&fc[k],0,floor0+h-.68f,fc[k].w,.65f,.035f,shade,-1);
    sk_rect(&fc[k],0,floor0+h-.28f,fc[k].w,.28f,.055f,tile,-1);
    sk_rect(&fc[k],0,floor0-.24f,fc[k].w,.36f,.036f,reveal,-1);
    int cols = (int)(fc[k].w / 2.6f);
    if (cols < 1) continue;
    for (int s = 0; s < (int)storeys; s++)
      for (int c = 0; c < cols; c++) {
        bool door = !s && c==cols/2;
        if (sk_rnd(rs)<.15f && !door) continue;
        float cx = -fc[k].w / 2 + fc[k].w * ((float)c + 0.5f) / (float)cols, y = floor0 + 0.9f + (float)s * 3.0f;
        if (door) {
          sk_rect(&fc[k],cx,floor0,1.77f,2.51f,.05f,trim,-1);
          sk_rect(&fc[k],cx,floor0,1.42f,2.28f,.09f,reveal,-1);
          sk_rect(&fc[k],cx,floor0+1.83f,1.42f,.45f,.12f,dark,-1);
          continue;
        }
        sk_rect(&fc[k],cx,y-.11f,1.19f,1.61f,.052f,reveal,-1);
        sk_rect(&fc[k],cx,y,.85f,1.3f,.09f,dark,-1);
        sk_rect(&fc[k],cx,y-.19f,1.42f,.18f,.15f,trim,-1);
        if (sk_rnd(&detail)<.66f) sk_rect(&fc[k],cx,y+.72f,.82f,.55f,.12f,sky,-1);
        if (s==1 && c==cols/2 && sk_rnd(&detail)<.68f) {
          /* Projecting limestone balcony and iron balustrade. */
          sk_frame balcony={fc[k].o,fc[k].r,fc[k].n};
          sk_box(&balcony,cx,.49f,2.56f,1,y-.94f,y-.71f,trim,true);
          sk_rect(&fc[k],cx,y+.04f,2.48f,.12f,.98f,dark,-1);
          for (int rail=-3;rail<=3;rail++)
            sk_rect(&fc[k],cx+rail*.39f,y-.72f,.09f,.78f,.98f,dark,-1);
        }
        if (shutters) {
          sk_rect(&fc[k],cx-.69f,y,.46f,1.3f,.095f,shut,-1);
          sk_rect(&fc[k],cx+.69f,y,.46f,1.3f,.095f,shut,-1);
        }
      }
  }
  if (nspot < 400) SPOT[nspot++] = (sk_spot){ x, z, 0.5f * sqrtf(w * w + d * d) + 1.0f };
}
/* A broad olive has an uneven crown of overlapping boughs. Two
 * pentagonal rings per bough share a shaded base and a sunlit apex.
 * Stagger the forks so the grove has gaps at different heights. */
static void sk_olive(float x, float y, float z, float r, float h, const float leaf[3], uint32_t seed) {
  float angle=6.2831853f*sk_rnd(&seed);
  for (int k=0;k<4;k++) {
    float a=angle+2.094395f*k, offset=k ? (.39f+.19f*sk_rnd(&seed))*r : 0;
    float cx=x+offset*sinf(a), cz=z+offset*cosf(a);
    float size=k ? .52f+.22f*sk_rnd(&seed) : .71f;
    float bottom=y+(k ? .13f*sk_rnd(&seed) : .19f)*h, rise=size*h;
    float dark[]={leaf[0]*.21f,leaf[1]*.26f,leaf[2]*.34f};
    float silver[]={leaf[0]*2.02f,leaf[1]*1.58f,leaf[2]*1.56f};
    int foot=sk_vert(sk_v3(cx,bottom,cz),sk_v3(0,-1,0),dark);
    int top=sk_vert(sk_v3(cx+.11f*r,bottom+rise,cz),sk_v3(0,1,0),silver);
    for (int j=0;j<2;j++) for (int i=0;i<5;i++) {
      float b=a+i*1.256637f-.44f*j;
      float d=r*size*(.77f+.4f*sk_rnd(&seed)-.13f*j);
      float t=.32f+.37f*j+.23f*(sk_rnd(&seed)-.5f);
      float light=(.39f+.79f*j)*(.74f+.47f*sk_rnd(&seed));
      float tint[]={leaf[0]*light,leaf[1]*light,leaf[2]*(.22f+.77f*light)};
      sk_vert(sk_v3(cx+d*sinf(b),bottom+t*rise,cz+d*cosf(b)),
              sk_norm(sk_v3(sinf(b),j ? .69f : -.46f,cosf(b))),tint);
    }
    for (int i=0;i<5;i++) {
      int l=top+1+i, next=top+1+(i+1)%5;
      mb_tri(&SK.b,foot,next,l);
      mb_quad(&SK.b,l,next,next+5,l+5);
      mb_tri(&SK.b,l+5,next+5,top);
    }
  }
}

/* Share the rings of a crown, including the seam. Each ring leans
 * towards the sun, with a ragged skirt and brighter new growth on top.
 * Use a separate seed for the foliage so edits keep the same orchard. */
static void sk_cypress(float x, float y, float z, float r, float h, const float leaf[3], uint32_t seed) {
  const float cypress[] = { .14f, .67f, .99f, .83f, 1, .76f, .81f, .49f, .38f, .04f };
  const int rows = 10, sides = 6;
  int base = SK.b.nv;
  float angle = 6.2831853f * sk_rnd(&seed);
  for (int j = 0; j < rows; j++) {
    float t = (float)j / (rows-1), radius = cypress[j];
    float lean = t*t*r*.28f;
    for (int i = 0; i < sides; i++) {
      float a = angle + 6.2831853f*i/sides + .19f*(j%2);
      float sx = sinf(a), sz = cosf(a);
      float d = radius*r*(.66f+.61f*sk_rnd(&seed));
      float dy = j && j < rows-1 ? (.5f-sk_rnd(&seed))*.159f : 0;
      t3_vec3 p = sk_v3(x+d*sx+lean*sinf(SK.sun_az), y+h*(t+dy), z+d*sz+lean*cosf(SK.sun_az));
      t3_vec3 n = sk_norm(sk_v3(sx, (t-.4f+dy)*1.6f, sz));
      float light = (.31f+1.28f*t)*(.41f+1.14f*sk_rnd(&seed));
      float tint[] = { leaf[0]*light*(.66f+.58f*t), leaf[1]*light, leaf[2]*(.5f+.49f*light) };
      int v = sk_vert(p, n, tint);
      if (j) {
        int prev = i ? v-1 : base+(j+1)*sides-1;
        mb_quad(&SK.b, prev-sides, v-sides, v, prev);
      }
    }
  }
}

static void sk_tree(uint32_t *rs, float x, float z, bool cypress) {
  if (x*x + z*z > 134*134) return;
  float g[3], y = sk_surface(x,z);
  if (cypress) {
    sk_srgb(.17f+sk_rnd(rs)*.05f, .255f+sk_rnd(rs)*.07f, .162f, g);
    float h = 9 + sk_rnd(rs)*6, r = 1.05f + sk_rnd(rs)*.65f;
    sk_cypress(x,y-1.5f,z,r,h+1,g,*rs);
  } else {
    sk_srgb(.278f+sk_rnd(rs)*.07f, .36f+sk_rnd(rs)*.07f, .251f, g);
    float r = 2 + sk_rnd(rs)*1.6f, t = 1.4f+sk_rnd(rs);
    float trunk[3];
    sk_srgb(.24f,.18f,.12f,trunk);
    sk_frame f = sk_frame_at(x,y,z,x+z);
    sk_box(&f,0,0,.44f,.44f,-1.2f,t+1.3f,trunk,false);
    sk_olive(x,y+t-.5f,z,r,r*1.28f,g,*rs);
  }
}

/* the courtyard's hill town: three villages up the slopes (the church in the biggest), farmhouses between, olive groves,
 * cypresses in lines along the lanes and round the farms, trees scattered over the hills */
static void sk_church(uint32_t *rs, float x, float z) {
  float stone[3], tile[3], dark[3], plaster[3];
  sk_srgb(0.74f, 0.68f, 0.56f, stone), sk_srgb(0.58f, 0.31f, 0.21f, tile), sk_srgb(0.06f, 0.05f, 0.05f, dark), sk_srgb(0.84f, 0.78f, 0.64f, plaster);
  float yaw = atan2f(-x, -z);
  sk_frame f = sk_frame_at(x, 0, z, yaw);
  float hi, lo = sk_lowest(sk_surface, &f, 6, 6, &hi), top = hi + 23;
  sk_box(&f, 0, 0, 6, 6, lo - 0.6f, top, stone, false);
  sk_box(&f, 0, 0, 6.6f, 6.6f, top - 0.1f, top + 0.5f, stone, true); /* the cornice */
  sk_roof(&f, 6.6f, 6.6f, top + 0.5f, 0.95f, true, tile, stone);       /* a pyramid cap */
  sk_face fc[4];
  int nf = sk_faces_toward(&f, 6, 6, fc);
  for (int k = 0; k < nf; k++) /* the belfry: two tall openings a side, a clock below */
    for (int s = -1; s <= 1; s += 2) sk_rect(&fc[k], (float)s * 1.3f, top - 5.2f, 1.2f, 3.0f, 0.06f, dark, -1);
  sk_box(&f,0,0,6.45f,6.45f,top-6.4f,top-6,plaster,true);
  sk_box(&f,0,0,6.2f,6.2f,top-1,top-.65f,tile,true);
  for (int k = 0; k < nf; k++) {
    /* Dark clock surround and a pale dial below the bell openings. */
    t3_vec3 hub = sk_add(fc[k].o,sk_v3(0,top-9.5f,0));
    for (int ring = 0; ring < 2; ring++) {
      float radius = ring ? 1.45f : 1.85f;
      t3_vec3 center = sk_add(hub,sk_mul(fc[k].n, ring ? .13f : .08f));
      const float *paint = ring ? plaster : dark;
      int v = sk_vert(center,fc[k].n,paint);
      for (int i = 0; i < 16; i++) {
        float a = 6.2831853f*i/16;
        t3_vec3 p = sk_add(center,sk_mul(fc[k].r,radius*cosf(a)));
        sk_vert(sk_add(p,sk_v3(0,radius*sinf(a),0)),fc[k].n,paint);
        if (i) mb_tri(&SK.b,v,v+i,v+i+1);
      }
      mb_tri(&SK.b,v,v+16,v+1);
    }
    sk_rect(&fc[k],0,top-9.6f,.22f,1.28f,.18f,dark,-1);
    sk_rect(&fc[k],.48f,top-9.6f,.74f,.22f,.18f,dark,-1);
  }
  /* the nave beside it: long, a gable roof, a round window over the door */
  sk_frame n = sk_frame_at(x + f.X.x * 12, 0, z + f.X.z * 12, yaw);
  float nhi, nlo = sk_lowest(sk_surface, &n, 18, 10, &nhi);
  if (nhi - nlo > 0.6f) sk_box(&n, 0, 0, 18.6f, 10.6f, nlo - 0.6f, nhi + 0.2f, stone, true);
  sk_box(&n, 0, 0, 18, 10, nlo - 0.6f, nhi + 11, plaster, false);
  sk_roof(&n, 18, 10, nhi + 11, 0.45f, false, tile, plaster);
  int nn = sk_faces_toward(&n, 18, 10, fc);
  for (int k = 0; k < nn; k++)
    for (int c = 0; c < (fc[k].w > 12 ? 4 : 1); c++) {
      float cx = fc[k].w > 12 ? -6 + 4.0f * (float)c : 0;
      sk_rect(&fc[k], cx, nhi + 5.0f, 1.1f, 3.2f, 0.06f, dark, -1);
    }
  if (nspot < 398) SPOT[nspot++] = (sk_spot){ x, z, 6 }, SPOT[nspot++] = (sk_spot){ n.c.x, n.c.z, 11 };
  (void)rs;
}
static void sk_town(void) {
  uint32_t rs = 0x70E1u;
  nspot = 0;
  /* Keep the full footprint on the rolling ground. Beyond 140 m the
   * rock rises abruptly and would lift a whole house onto a tall plinth. */
  static const float VIL[3][5] = { /* bearing, spread (rad), nearest, farthest, houses */
    { 0.9f, 0.42f, 72, 132, 70 }, { 3.75f, 0.38f, 70, 132, 50 }, { 5.35f, 0.25f, 88, 132, 24 } };
  sk_church(&rs, sinf(0.95f) * 112, cosf(0.95f) * 112);
  for (int v = 0; v < 3; v++)
    for (int i = 0, made = 0; i < (int)VIL[v][4] * 6 && made < (int)VIL[v][4]; i++) {
      float t = sk_rnd(&rs);
      float a = VIL[v][0] + (sk_rnd(&rs) + sk_rnd(&rs) - 1) * VIL[v][1], r = VIL[v][2] + (VIL[v][3] - VIL[v][2]) * t * t;
      float x = sinf(a) * r, z = cosf(a) * r, w = 6 + sk_rnd(&rs) * 5, d = 5.5f + sk_rnd(&rs) * 3.5f;
      if (!sk_free(x, z, 0.5f * sqrtf(w * w + d * d) + 0.8f)) continue;
      float yaw = atan2f(-x, -z) + (sk_rnd(&rs) - 0.5f) * 0.35f + (sk_rnd(&rs) < 0.3f ? 1.5708f : 0);
      float storeys = 2 + (sk_rnd(&rs) < 0.45f ? 1 : 0) + (t < 0.3f && sk_rnd(&rs) < 0.3f ? 1 : 0);
      sk_house(&rs, x, z, w, d, storeys, yaw);
      made++;
    }
  for (int i = 0; i < 16; i++) { /* farmhouses with their cypresses */
    float a = 6.2831853f * ((float)i + sk_rnd(&rs) * 0.6f) / 16.0f, r = 78 + sk_rnd(&rs) * 52, x = sinf(a) * r, z = cosf(a) * r;
    if (!sk_free(x, z, 9)) continue;
    sk_house(&rs, x, z, 9 + sk_rnd(&rs) * 5, 7 + sk_rnd(&rs) * 2, 2, atan2f(-x, -z) + (sk_rnd(&rs) - 0.5f) * 0.6f);
    for (int k = 0; k < 4; k++) {
      float ta = a + 0.06f + 0.035f * (float)k, tx = sinf(ta) * (r + 3), tz = cosf(ta) * (r + 3);
      if (sk_free(tx, tz, 1.2f)) { sk_tree(&rs, tx, tz, true); SPOT[nspot < 400 ? nspot++ : 399] = (sk_spot){ tx, tz, 1.2f }; }
    }
  }
  for (int l = 0; l < 7; l++) { /* cypresses along the lanes up the hills */
    float a = 6.2831853f * (float)l / 7 + 0.4f, r0 = 55 + sk_rnd(&rs) * 30;
    for (int k = 0; k < 10; k++) {
      float r = r0 + (float)k * 6, x = sinf(a) * r + cosf(a) * 3, z = cosf(a) * r - sinf(a) * 3;
      if (sk_free(x, z, 1.2f)) { sk_tree(&rs, x, z, true); SPOT[nspot < 400 ? nspot++ : 399] = (sk_spot){ x, z, 1.2f }; }
    }
  }
  for (int g = 0; g < 9; g++) { /* olive groves: rows on the slopes */
    float a = 6.2831853f * ((float)g + 0.5f) / 9 + (sk_rnd(&rs) - 0.5f) * 0.3f, r = 70 + sk_rnd(&rs) * 70;
    float cx = sinf(a) * r, cz = cosf(a) * r, ra = sk_rnd(&rs) * 1.5f;
    for (int i = -3; i <= 3; i++)
      for (int j = -2; j <= 2; j++) {
        float lx = (float)i * 7 + (sk_rnd(&rs) - 0.5f) * 2, lz = (float)j * 7 + (sk_rnd(&rs) - 0.5f) * 2;
        float x = cx + cosf(ra) * lx + sinf(ra) * lz, z = cz - sinf(ra) * lx + cosf(ra) * lz;
        if (sk_free(x, z, 2.5f)) sk_tree(&rs, x, z, false);
      }
  }
  /* Cypress breaks on the near slopes put a dark layer in front of the
   * much paler plaster houses. Keep their bases below the terrain. */
  for (int grove = 0; grove < 17; grove++) {
    float bearing = (grove+.5f)*6.2831853f/17, distance = 48+sk_rnd(&rs)*14;
    for (int k = 0; k < 6; k++) {
      float a = bearing + k*.051f, r = distance+sk_rnd(&rs)*9;
      float x = sinf(a)*r, z = cosf(a)*r;
      if (sk_free(x, z, 2.5f)) sk_tree(&rs, x, z, k != 2 && k != 4);
    }
  }
  for (int i = 0; i < 90; i++) { /* trees over the hills */
    float a = sk_rnd(&rs) * 6.2831853f, r = 60 + sk_rnd(&rs) * 110, x = sinf(a) * r, z = cosf(a) * r;
    if (sk_free(x, z, 3)) sk_tree(&rs, x, z, sk_rnd(&rs) < 0.35f);
  }
}

/* the terraces' city: a street grid of blocks (the arena's walls run along it), low near the arena, higher further out,
 * the towers downtown toward the sunset; offices with whole floors lit, flats with scattered lit windows, unlit panes on
 * the masonry blocks, street lamps on poles, red warning lamps and a lit crown on the tallest */
static void sk_glow_box(float x, float y, float z, float s, int glow) {
  sk_frame f = sk_frame_at(x, y, z, 0);
  t3_vec3 c[8];
  for (int k = 0; k < 8; k++) c[k] = sk_at(&f, (k & 1) ? s : -s, (k & 4) ? s * 2 : 0, (k & 2) ? s : -s);
  sk_glow_quad(c[3], c[1], c[5], c[7], glow), sk_glow_quad(c[0], c[2], c[6], c[4], glow);
  sk_glow_quad(c[2], c[3], c[7], c[6], glow), sk_glow_quad(c[1], c[0], c[4], c[5], glow);
}
typedef struct sk_rooftop { float x, y, z, width, depth; } sk_rooftop;
static void sk_building(uint32_t *rs, float x, float z, float w, float d, float h, bool downtown, sk_rooftop *top) {
  static const float COL[5][3] = { { 0.07f, 0.08f, 0.10f }, { 0.20f, 0.19f, 0.19f }, { 0.18f, 0.12f, 0.10f }, { 0.26f, 0.24f, 0.22f }, { 0.14f, 0.15f, 0.16f } };
  int kind = downtown && sk_rnd(rs) < 0.6f ? 0 : 1 + (int)(sk_rnd(rs) * 4) % 4;
  bool office = kind == 0 || kind == 4 || (kind == 3 && sk_rnd(rs) < 0.5f);
  float alb[3], pane[3], dark[3];
  float v = 0.85f + sk_rnd(rs) * 0.3f;
  sk_srgb(COL[kind][0] * v, COL[kind][1] * v, COL[kind][2] * v, alb), sk_srgb(0.05f, 0.06f, 0.08f, pane), sk_srgb(0.08f, 0.08f, 0.09f, dark);
  float lit_floor = office ? 0.15f + sk_rnd(rs) * 0.25f : 0.04f, lit_win = office ? 0.08f : 0.12f + sk_rnd(rs) * 0.28f;
  bool cool = sk_rnd(rs) < (office ? .68f : .12f);
  uint32_t detail = *rs ^ 0xa1599d31u; /* independent of block layout */
  /* a podium and a tower set back on it, or one block */
  int parts = h > 26 && sk_rnd(rs) < 0.6f ? 2 : 1;
  float y0 = -0.8f;
  for (int p = 0; p < parts; p++) {
    float pw = p ? w * (0.55f + sk_rnd(rs) * 0.2f) : w, pd = p ? d * (0.55f + sk_rnd(rs) * 0.2f) : d;
    float y1 = parts == 2 && !p ? h * (0.25f + sk_rnd(rs) * 0.15f) : h;
    sk_frame f = sk_frame_at(x, 0, z, 0);
    sk_box(&f, 0, 0, pw, pd, y0, y1, alb, true);
    sk_face fc[4];
    int nf = sk_faces_toward(&f, pw, pd, fc);
    for (int k = 0; k < nf; k++) {
      int cols = (int)(fc[k].w / 3.0f);
      float facing = fc[k].n.x*sinf(SK.sun_az) + fc[k].n.z*cosf(SK.sun_az);
      float sky_line = h*(.52f+.34f*sk_rnd(&detail));
      for (float fy = fmaxf(y0 + 3.0f, 3.0f); fy < y1 - 1.6f; fy += 3.4f) {
        bool floor_on = sk_rnd(rs) < lit_floor;
        /* Keep the block layout stable. Occupancy uses the original
         * random stream, window divisions depend only on the facade. */
        float bay = cols ? fc[k].w / cols : 0;
        if (office && fy > 8)
          sk_rect(&fc[k], 0, fy-.33f, fc[k].w-.21f, .25f, .045f, dark, -1);
        for (int c = 0; c < cols; c++) {
          float cx = -fc[k].w / 2 + bay*(c+.5f);
          bool lit = floor_on || sk_rnd(rs) < lit_win;
          if (fy < 8 && !lit) continue;
          /* A bay can be partly occupied. Use different blinds on each
           * side of a mullion, with a shared reflection on the dark panes. */
          float width = office ? bay-.38f : 1.74f;
          float height = fminf(office ? 2.12f : 1.63f, y1-fy-.56f);
          int glass = GLOW_GLASS;
          if (fy > sky_line + cx*.22f && sk_rnd(&detail) > .21f)
            glass = facing > .6f && fy > 15 ? GLOW_ROSE : GLOW_SKY;
          int panes = fy > 8 && ((office && h > 23) || lit) ? 2 : 1;
          float step = width/panes;
          float occupancy = lit ? .78f : 0;
          for (int j = 0; j < panes; j++) {
            float r = sk_rnd(&detail);
            int light = glass;
            float blind = 0;
            if (r < occupancy) {
              bool warm = sk_rnd(&detail) < (cool ? .27f : .86f);
              light = warm ? (r < .29f ? GLOW_LAMP : GLOW_HONEY) : (r < .31f ? GLOW_OFFICE : GLOW_SHADE);
              blind = .19f * (int)(sk_rnd(&detail)*5);
            }
            sk_rect(&fc[k], cx+(j-.5f*(panes-1))*step, fy, step-.12f, height-blind, .08f, NULL, light);
          }
        }
      }
    }
    if (p == parts - 1) {
      if (sk_rnd(rs) < 0.5f) sk_box(&f, pw * 0.15f, -pd * 0.1f, pw * 0.35f, pd * 0.35f, y1 - 0.1f, y1 + 3, dark, true); /* plant room */
      if (h > top->y) *top = (sk_rooftop){ x, y1, z, pw, pd };
      if (h > 23) {
        /* Rooftop plant and a vent stack interrupt the rectangular silhouettes.
         * Pick their side by block so the skyline's random stream is unchanged. */
        float side = x*z < 0 ? -.29f : .29f;
        sk_box(&f, 0, 0, pw+.38f, pd+.38f, y1-.45f, y1+.13f, dark, true);
        sk_box(&f, -pw*.21f, pd*side, pw*.34f, pd*.24f, y1, y1+1.72f, alb, true);
        sk_box(&f, -pw*.21f, pd*side, .32f, .32f, y1+1.60f, y1+4.21f, pane, true);
        if (office) {
          /* A service core above the lift shaft and paired fins at the
           * corners give the roofs a silhouette against the sunset. */
          float cap = 1.1f + .12f*pw;
          sk_box(&f, 0, 0, pw*.64f, pd*.57f, y1, y1+cap, dark, true);
          sk_box(&f, 0, 0, pw*.42f, pd*.40f, y1+cap-.08f, y1+cap+1.12f, pane, true);
          for (int k = 0; k < nf; k++) {
            float edge = fc[k].w*.5f-.18f;
            for (int sign = -1; sign <= 1; sign += 2)
              sk_rect(&fc[k], sign*edge, y0, .28f, y1-y0, .13f, dark, -1);
            if (downtown)
              sk_rect(&fc[k], 0, y1-.39f, fc[k].w*.82f, .14f, .24f, NULL, cool ? GLOW_OFFICE : GLOW_BRASS);
          }
        }
      }
      if (h > 36) sk_glow_box(x - pw * .21f, y1+4.21f, z + pd * (x*z < 0 ? -.29f : .29f), .22f, GLOW_RED);
    }
    y0 = y1 - 0.1f;
  }
}
static void sk_city_build(void) {
  uint32_t rs = 0xC17Eu;
  sk_rooftop top = { 0 };
  for (int gx = -6; gx <= 5; gx++)
    for (int gz = -6; gz <= 5; gz++) {
      float cx = 15 + 30 * (float)gx, cz = 15 + 30 * (float)gz;
      if (fabsf(cx) - 11 < 31 && fabsf(cz) - 11 < 31) continue;            /* the arena */
      float fx = fabsf(cx) + 11, fz = fabsf(cz) + 11;
      if (fx * fx + fz * fz > 172 * 172) continue;                          /* past the far plane's reach */
      float r = sqrtf(cx * cx + cz * cz), a = atan2f(cx, cz) - SK.sun_az;
      while (a > 3.14159265f) a -= 6.2831853f;
      while (a < -3.14159265f) a += 6.2831853f;
      bool downtown = fabsf(a) < 0.95f && r > 90;
      int lots = 1 + (int)(sk_rnd(&rs) * 3);
      bool along_x = sk_rnd(&rs) < 0.5f;
      for (int l = 0; l < lots; l++) {
        float span = 22.0f / (float)lots, off = -11 + span * ((float)l + 0.5f);
        float w = along_x ? span - 1.5f - sk_rnd(&rs) * 2 : 18 + sk_rnd(&rs) * 3, d = along_x ? 18 + sk_rnd(&rs) * 3 : span - 1.5f - sk_rnd(&rs) * 2;
        float x = cx + (along_x ? off : 0), z = cz + (along_x ? 0 : off);
        float h = r < 70 ? 5 + sk_rnd(&rs) * 6 : 10 + sk_rnd(&rs) * 14;
        if (downtown) h = 24 + sk_rnd(&rs) * 20 + (sk_rnd(&rs) < 0.15f ? 12 : 0);
        else if (r > 80 && sk_rnd(&rs) < 0.08f) h = 30 + sk_rnd(&rs) * 10;
        sk_building(&rs, x, z, w, d, h, downtown, &top);
      }
    }
  /* Step a ribbed crown back from the tallest tower’s roof edges. */
  if (top.y > 0) {
    float stone[3], inset[3];
    sk_srgb(.23f,.21f,.20f,stone);
    sk_srgb(.075f,.09f,.14f,inset);
    sk_frame crown = sk_frame_at(top.x, top.y, top.z, 0);
    for (int j = 0; j < 3; j++) {
      float scale = .92f - j*.21f, base = 5.5f*j;
      float width = top.width*scale, depth = top.depth*scale;
      sk_box(&crown,0,0,width,depth,base,base+5.5f,inset,true);
      sk_face faces[4];
      int n = sk_faces_toward(&crown,width,depth,faces);
      for (int i = 0; i < n; i++) {
        float span = faces[i].w;
        int ribs = CW_CLAMP((int)(span/.95f),2,9);
        for (int rib = 0; rib < ribs; rib++) {
          float off = ((rib+.5f)/ribs-.5f)*span;
          sk_rect(&faces[i],off,base+.32f,.28f,4.66f,.08f,NULL,GLOW_BRASS);
        }
        sk_rect(&faces[i],0,base+5.14f,span,.18f,.16f,NULL,GLOW_HONEY);
      }
    }
    sk_box(&crown,0,0,1.75f,1.75f,16.5f,19,stone,true);
    sk_box(&crown,0,0,.41f,.41f,19,28,inset,true);
    sk_glow_box(top.x,top.y+28,top.z,.32f,GLOW_RED);
  }
  for (int sx = -6; sx <= 6; sx++) /* street lamps: poles both sides of each street, every 12 m */
    for (int side = -1; side <= 1; side += 2)
      for (int axis = 0; axis < 2; axis++)
        for (float t = -170; t <= 170; t += 12) {
          float s = 30 * (float)sx + 3.2f * (float)side, x = axis ? s : t, z = axis ? t : s;
          if (fabsf(x) < 33 && fabsf(z) < 33) continue;
          if (x * x + z * z > 170 * 170 || x * x + z * z < 36 * 36) continue;
          float pole[3];
          sk_srgb(0.1f, 0.1f, 0.1f, pole);
          sk_frame f = sk_frame_at(x, 0, z, 0);
          sk_box(&f, 0, 0, 0.18f, 0.18f, -0.5f, 5.6f, pole, false);
          sk_glow_box(x, 5.6f, z, 0.3f, GLOW_WARM);
        }
}

/* the ground past the walls for the background battle (crowd.c): the courtyard's valley and slopes clear of its houses
 * and trees, the terraces' streets clear of the blocks and the lamp posts; none at the foundry (its works stand in
 * the dark) nor with the skyline off */
/* Farmlands' ground for the background battle: the slopes past its field wall (at 108 m, 0.8 m thick), as bands along each
 * side, inside the ground's edge (140 m): x0 z0 x1 z1. The corners are left out (both walls would hide them) */
static const float BATTLE_OUTSIDE[][4] = {
  { -136, -104, -112, 104 }, { 112, -104, 136, 104 }, /* west, east */
  { -104, -136, 104, -112 }, { -104, 112, 104, 136 }, /* north, south */
};

bool arena_outside_ground(float x, float z, float clear, float *y) {
  if (A.id == ARENA_BATTLE) {
    if (!bg_have || tune("skyline", 1) <= 0.5f) return false;
    float c = clear < 0 ? 0 : clear;
    if (farm_footprint(x,z,c)) return false;
    for (size_t k = 0; k < sizeof BATTLE_OUTSIDE / sizeof *BATTLE_OUTSIDE; k++) {
      const float *b = BATTLE_OUTSIDE[k];
      if (x > b[0] + c && x < b[2] - c && z > b[1] + c && z < b[3] - c) { *y = bg_height(x, z); return true; }
    }
    return false;
  }
  if (!A.sky_ground || SK.id != A.id || tune("skyline", 1) <= 0.5f) return false;
  float r2 = x * x + z * z;
  if (r2 > 165.0f * 165.0f || (fabsf(x) < 38 && fabsf(z) < 38)) return false;
  if (A.id == 1) {
    if (clear >= 0 && !sk_free(x, z, clear)) return false;
    *y = sk_surface(x, z);
    return true;
  }
  if (A.id == 2) {
    float gx = fabsf(x - roundf(x / 30) * 30), gz = fabsf(z - roundf(z / 30) * 30), c = clear < 0 ? 0 : clear;
    if (gx > 2.7f - c && gz > 2.7f - c) return false; /* inside a block */
    *y = sk_city(x, z);
    return true;
  }
  return false;
}

static float sk_gorge(float x, float z) {
  float r = sqrtf(x * x + z * z);
  float a = atan2f(x, z);
  /* Three overlapping ridgelines. Phase and slope vary independently so
   * the far range peeks through the saddles of the nearest one. */
  float h = -38;
  for (int i = 0; i < 3; i++) {
    /* Keep the spurs running down the face. A rapid rotation across
     * rings stretches a few grid cells into near-vertical curtains. */
    float u = a + 1.31f*i + .0034f*(81+40*i) + .0012f*(r-81-40*i)
            + .031f*sinf(7*a+2*i);
    float crest = 81 + 40*i + 8*sinf(5*u) + 2.7f*sinf(13*u);
    float ravine = fabsf(sinf(7*u)) + .43f*fabsf(sinf(19*u)) + .19f*fabsf(sinf(47*u));
    float y = 9 + 24*i + (9+4*i)*sinf(4*u) + 6*sinf(11*u+.9f) - (8+3*i)*ravine;
    y += (3+4*i)*sinf(3*a+1.83f*i);
    float d = r-crest;
    h = fmaxf(h, y - fabsf(d)*(d>0 ? 1.46f : .83f+.13f*sinf(17*u)));
  }
  /* Tilt the low bedding planes through the gorge. Slow the rise
   * over each shelf and steepen its lip, preserving the distant peaks. */
  float bank = CW_CLAMP((108-r)/24,0,1)*CW_CLAMP((h+30)/13,0,1);
  float bed = .39f*h + .059f*x - .082f*z + .65f*sinf(.11f*x+.047f*z);
  h -= bank*2.25f*sinf(bed);
  /* Stagger joints through successive beds. The recessed faces break
     the vertical sweep of the near cliffs below the tree line. */
  float spur = bank * CW_CLAMP((11-h)/12,0,1);
  float crack = fabsf(sinf(29*a+.14f*h+.7f*sinf(9*a)))*.67f
              + fabsf(sinf(57*a-.091f*h+1.8f))*.33f;
  h += spur*(5.3f*(crack-.62f)+1.6f*sinf(13*a+.44f*h));
  /* Keep the gorge below the decks and the supports at both ends. */
  return fminf(h + .65f*sk_ledge(x,z,h), fmaxf(-38,-18+1.4f*(r-44)));
}

/* The distant ridges lie beyond the live shadow map. Trace the sun
 * over the polar grid once at map construction, leaving skylight in
 * the lee of each ridge. The mist remains independent of this tint. */
static void sk_ridge_light(t3_vec3 sun) {
  int cols = SK.cols, rows = SK.rows;
  bool valley = SK.id == 1;
  for (int v=0; v<cols*rows; v++) {
    const float *p = SK.b.pos+3*v;
    if (p[1]<-24) continue;
    float shade = 0;
    for (float d=4; d<100; d*=1.55f) {
      float x = p[0]+sun.x*d, z = p[2]+sun.z*d;
      float r = sqrtf(x*x+z*z);
      if (r>=175) break;
      if (r<40) continue;
      /* Invert the outer ring spacing in sk_ground. */
      float ring = valley ? (rows-1)*(1.46f-sqrtf(1.46f*1.46f-1.84f*(r-33)/142))/.92f
                          : 2 + (rows-3)*(r-42)/133;
      int row = CW_CLAMP((int)(ring+.5f),0,rows-1);
      int col = (int)((1+atan2f(x,z)/6.2831853f)*(cols-1)+.5f)%(cols-1);
      float above = SK.b.pos[3*(row*cols+col)+1]-p[1]-sun.y*d;
      shade = fmaxf(shade,CW_CLAMP((above-1)/(2+.12f*d),0,1));
      if (shade>=1) break;
    }
    float *c = SK.b.col+3*v;
    c[0] *= 1-.78f*shade;
    c[1] *= 1-.64f*shade;
    c[2] *= 1-.42f*shade;
  }
}

/* Fractured ledges exposed along the near escarpment. Grow a short
 * wedge through the face, from the centroid of an actual steep triangle.
 * Sample the shelf's own crag texture and haze on each fragment. */
static void sk_faults(void) {
  mesh_build *b=&SK.b;
  uint32_t seed=4082;
  int cols=SK.cols;
  for (int j=3;j<18;j++) for(int i=0;i<cols-1;i++) {
    int v=j*cols+i;
    const float *a=b->pos+3*v, *c=a+3*cols, *d=c+3;
    t3_vec3 p=v3(a[0],a[1],a[2]);
    t3_vec3 l=v3sub(v3(c[0],c[1],c[2]),p), r=v3sub(v3(d[0],d[1],d[2]),p);
    t3_vec3 n=v3norm(v3cross(l,r));
    p=v3add(p,v3scale(v3add(l,r),1.f/3));
    if (n.y>.48f || p.y<-22 || p.y>14 || p.x*n.x+p.z*n.z>-32 || sk_rnd(&seed)>.53f) continue;
    t3_vec3 out=v3norm(v3(n.x,0,n.z)), right=v3(out.z,0,-out.x);
    float span=.62f+sk_rnd(&seed)*1.17f, deep=.42f+sk_rnd(&seed)*1.24f;
    float tall=2.5f+sk_rnd(&seed)*4.8f, tilt=.22f+.86f*(sk_rnd(&seed)-.5f);
    /* Rear corners are buried. Vary the fracture angle along the lip. */
    t3_vec3 pt[6];
    for(int k=0;k<2;k++) {
      float x=k ? span : -span;
      pt[k]=v3add(v3add(p,v3scale(right,x)),v3scale(out,-.8f));
      pt[k].y+=x*tilt;
      pt[k+2]=v3add(pt[k],v3scale(out,.8f+deep*(.65f+.66f*sk_rnd(&seed))));
      pt[k+2]=v3add(pt[k+2],v3scale(right,-x*.23f));
      pt[k+2].y-=deep*(k ? .22f : .53f);
      pt[k+4]=v3add(pt[k],v3scale(right,.52f*span-.31f*x));
      pt[k+4].y-=tall;
    }
    static const int faces[][4]={{0,1,3,2},{2,3,5,4},{0,2,4,4},{1,5,3,3}};
    for(int f=0;f<4;f++){
      const int *q=faces[f];
      t3_vec3 normal=v3norm(v3cross(v3sub(pt[q[2]],pt[q[0]]),v3sub(pt[q[1]],pt[q[0]])));
      int start=b->nv;
      for(int k=0;k<(f<2 ? 4 : 3);k++) {
        int h=q[k];
        float offset=f<2 ? (h%2 ? 1 : -1)*span*.51f : k==0 ? -.25f : .25f;
        float u=CW_CLAMP(i+.83f+offset,.5f,cols-.5f)/cols;
        float w=(j+1.16f+(h>=4 ? -.37f : h>=2 ? 0 : .41f))/SK.rows;
        int t=mb_vert(b,pt[h],normal,u,w);
        float shade=(h>=4 ? .27f : f==0 ? 1.68f : .83f);
        const float *color=b->col+3*v;
        mb_color(b,t,color[0]*shade,color[1]*shade,color[2]*shade);
      }
      mb_tri(b,start,start+2,start+1);
      if (f<2) mb_tri(b,start,start+3,start+2);
    }
  }
}

/* Distant firs are narrow, stepped silhouettes facing the playable
 * basin. Sample the exact triangle under each root. Reuse its polar UV
 * across the crown so it inherits the shelf's haze and local light. */
static void sk_firs(void) {
  uint32_t rs = 6317;
  int cols = SK.cols;
  for (int clump = 0; clump < 135; clump++) {
    float az = sk_rnd(&rs)*(cols-1), row = 9+12*sk_rnd(&rs);
    for (int tree = 0; tree < 32; tree++) {
      float u = az + 9*(sk_rnd(&rs)+sk_rnd(&rs)-1);
      if (u < 0) u += cols-1;
      if (u >= cols-1) u -= cols-1;
      float v = row + 1.22f*(sk_rnd(&rs)+sk_rnd(&rs)-1);
      int i = (int)u, j = (int)v, base = j*cols+i;
      float a = u-i, b = v-j;
      int idx[] = {base,base+cols+1,base+(a>b ? 1 : cols)};
      float wt[] = {1-fmaxf(a,b),fminf(a,b),fabsf(a-b)};
      t3_vec3 p = {0};
      t3_vec3 corners[3];
      for (int k=0; k<3; k++) {
        float *q = SK.b.pos+3*idx[k];
        corners[k] = sk_v3(q[0],q[1],q[2]);
        p = sk_add(p,sk_mul(corners[k],wt[k]));
      }
      /* A smoothed ridge normal can face up on a sheer triangle. */
      t3_vec3 edge1 = sk_add(corners[1],sk_mul(corners[0],-1));
      t3_vec3 edge2 = sk_add(corners[2],sk_mul(corners[0],-1));
      float up = fabsf(sk_norm(sk_cross(edge1,edge2)).y);
      float r = sqrtf(p.x*p.x+p.z*p.z);
      if (r<56 || r>127 || p.y < -19 || p.y>21 || up<.65f) continue;
      /* The treeline thins to wind-pruned spires below the snow.
       * Share the lean and crown width across a tree's whole whorl. */
      float alpine=CW_CLAMP((p.y-6)/16,0,1);
      float h=(2.8f+4.3f*sk_rnd(&rs))*(1-.54f*alpine);
      float w=h*(.13f+.073f*sk_rnd(&rs)), lean=w*(sk_rnd(&rs)-.5f);
      t3_vec3 n=sk_v3(-p.x/r,0,-p.z/r), right=sk_v3(n.z,0,-n.x);
      float light=.71f+1.07f*sk_rnd(&rs);
      /* Offset alternate boughs along the trunk. The centre seam
       * catches light above each dark skirt and keeps the crown round
       * when seen against the sky. Allocate tiers by angular height
       * from the causeway. Small crowns share a two-vertex strip. */
      float size = h/r;
      if (size < .038f && tree%2) continue;
      int stride = size > .10f ? 3 : 2;
      int tiers = size > .080f ? 6 : size > .055f ? 4 : 3;
      uint32_t seed = 1237u + 32u*clump + tree;
      for (int k=0; k<=2*tiers+2; k++) {
        bool tip = k==2*tiers+2, branch = k>=2 && !(k%2);
        float level = k<2 ? -.13f+.26f*k : .15f+.85f*(k-2)/(2*tiers);
        float radius = k<2 ? .095f : tip ? .012f : (.96f-level*.84f)*(branch ? 1.2f : .62f);
        for (int side=-1;side<=1;side+=(stride==3 ? 1 : 2)) {
          float x = side*w*radius*(.63f+.68f*sk_rnd(&seed))+level*lean;
          float lift = side ? .43f*(sk_rnd(&seed)-.5f) : .23f;
          t3_vec3 pos=sk_add(p,sk_mul(right,x));
          pos.y += h*(level+(tip ? 0 : lift/tiers));
          t3_vec3 normal = sk_norm(sk_add(sk_add(n,sk_mul(right,side*.86f)),sk_v3(0,branch ? .08f : .7f,0)));
          int t=mb_vert(&SK.b,pos,normal,(u+.5f+.09f*side)/cols,(v+.5f+.19f*level)/SK.rows);
          float shade=light*(.41f+level)*(branch ? .52f : 1.27f)*(side ? .78f : 1);
          mb_color(&SK.b,t,.068f*shade,.19f*shade,.15f*shade);
          if (k && side>=0) mb_quad(&SK.b,t-stride-1,t-stride,t,t-1);
        }
      }
    }
  }
}

/* Bake the hill town into the existing skyline colours at load time.
 * Project along the morning sun onto y=0. The highest surface on
 * each ray shades everything below it, including the orchard floor. */
static void sk_town_light(t3_vec3 sun, int start) {
  if (sun.y < .1f) return;
  enum { N = 512 };
  float *depth = calloc(N*N,sizeof *depth);
  if (!depth) return;
  const float dx = sun.x/sun.y, dz = sun.z/sun.y;
  const float scale = N/352.f;
  for (int t=start; t<SK.b.ni; t+=3) {
    float x[3], z[3], y[3];
    for (int k=0;k<3;k++) {
      const float *p = SK.b.pos+3*SK.b.idx[t+k];
      x[k] = N/2 + scale*(p[0]-dx*p[1]);
      z[k] = N/2 + scale*(p[2]-dz*p[1]);
      y[k] = p[1];
    }
    float ax=x[1]-x[0], az=z[1]-z[0], bx=x[2]-x[0], bz=z[2]-z[0];
    float det=ax*bz-az*bx;
    if (fabsf(det)<.01f) continue;
    int left=CW_CLAMP((int)fminf(x[0],fminf(x[1],x[2])),0,N-1);
    int right=CW_CLAMP((int)fmaxf(x[0],fmaxf(x[1],x[2])),0,N-1);
    int top=CW_CLAMP((int)fminf(z[0],fminf(z[1],z[2])),0,N-1);
    int bottom=CW_CLAMP((int)fmaxf(z[0],fmaxf(z[1],z[2])),0,N-1);
    for (int j=top;j<=bottom;j++) for (int i=left;i<=right;i++) {
      float u=((i-x[0])*bz-(j-z[0])*bx)/det;
      float v=((j-z[0])*ax-(i-x[0])*az)/det;
      if (u<0 || v<0 || u+v>1) continue;
      float h=y[0]+u*(y[1]-y[0])+v*(y[2]-y[0]);
      depth[j*N+i]=fmaxf(depth[j*N+i],h);
    }
  }
  for (int i=0;i<SK.b.nv;i++) {
    const float *p=SK.b.pos+3*i;
    float x=N/2+scale*(p[0]-dx*p[1]), z=N/2+scale*(p[2]-dz*p[1]);
    if (x<1 || z<1 || x>=N-2 || z>=N-2 || p[1]<0) continue;
    float shade=0;
    for (int j=0;j<2;j++) for (int k=0;k<2;k++) {
      float weight=(1-fabsf(x-((int)x+k)))*(1-fabsf(z-((int)z+j)));
      float delta=depth[((int)z+j)*N+(int)x+k]-p[1];
      shade+=weight*CW_CLAMP((delta-.55f)*.65f,0,1);
    }
    float *col=SK.b.col+3*i;
    col[0]*=1-.86f*shade;
    col[1]*=1-.79f*shade;
    col[2]*=1-.63f*shade;
  }
  free(depth);
}

static void skyline(int id) {
  const mood *m = &MOODS[id];
  /* the sun, as the sky places it (sky.c sun_direction, latitude 35) */
  const float d2r = 3.14159265f / 180.0f;
  float h = (tune("tod", m->tod) - 12) * 15 * d2r, lat = 35 * d2r, dec = m->decl * d2r;
  float east = -cosf(dec) * sinf(h), north = sinf(dec) * cosf(lat) - cosf(dec) * cosf(h) * sinf(lat), up = sinf(dec) * sinf(lat) + cosf(dec) * cosf(h) * cosf(lat);
  t3_vec3 v = { east, up, -north }, sun;
  float so = sinf(m->north * d2r), co = cosf(m->north * d2r);
  sun = sk_norm(sk_v3(v.x * co + v.z * so, v.y, -v.x * so + v.z * co));
  memset(&SK, 0, sizeof SK);
  SK.id = id;
  SK.sun_az = atan2f(sun.x, sun.z);
  if (id == 1 || id == ARENA_BATTLE || id == ARENA_SKYVAULT) SK.k = tune("hzk", 1 / 194.0f), SK.hscale = 168, SK.fmax = tune("hzmax", 0.85f); /* morning: the far ridges pale toward the sky */
  else SK.k = tune("hzk", 1 / 200.0f), SK.hscale = 110, SK.fmax = tune("hzmax", 0.6f); /* dusk: the towers toward the sunset stay dark against it */
  if (id == ARENA_SKYVAULT) {
    sk_ground(sk_gorge, true);
    sk_ridge_light(sun);
  }
  else sk_ground(id == 1 ? sk_hill : sk_city, id == 1);
  if (id == 1) {
    sk_ridge_light(sun);
    int start=SK.b.ni;
    sk_town();
    sk_town_light(sun,start);
  }
  else if (id != ARENA_SKYVAULT) sk_city_build();

  /* the table: the sky's horizon radiance by bearing from the sun times the haze; the glows hazed the same way */
  static float L[SK_ROWS][SK_W][3];
  const float e0 = tune("sun", m->sun) * tune("sky", m->sky) * tune("hazeE", 1);
  const float g = tune("glow", 2.2f);
  static const float GL[GLOWS][3] = { { 1.0f, 0.55f, 0.22f }, { 1.0f, 0.82f, 0.55f }, { 0.62f, 0.78f, 1.0f }, { 2.0f, 0.12f, 0.06f },
    /* Apartment lamps, blinds, cool work lights and dark rooms. */
    { .32f,.118f,.033f }, { .105f,.044f,.013f }, { .106f,.152f,.18f }, { .034f,.041f,.055f },
    /* Glass facing away from the sun, open sky, dusk and crown trim. */
    { .002f,.004f,.009f }, { .009f,.015f,.024f }, { .038f,.017f,.014f }, { .24f,.15f,.067f } };
  float E = 1e-4f;
  for (int row = 0; row < SK_ROWS; row++) {
    bool hz = row < SK_HZ;
    int bearing = hz ? row : (row - SK_HZ) % 4, steps = hz ? SK_HZ : 4, gl = hz ? 0 : (row - SK_HZ) / 4;
    float az = SK.sun_az + 3.14159265f * (float)bearing / (float)(steps - 1), el = 0.05f;
    t3_color c = cw_sky_radiance(sk_v3(sinf(az) * cosf(el), sinf(el), cosf(az) * cosf(el)), sun, m->rayleigh, m->mie, 0.76f);
    float sky[3] = { c.r * e0 + 0.0004f, c.g * e0 + 0.0006f, c.b * e0 + 0.0012f };
    for (int i = 0; i < SK_W; i++) {
      float f = (float)i / (float)(SK_W - 1);
      for (int k = 0; k < 3; k++) {
        L[row][i][k] = hz ? sky[k] * f : GL[gl][k] * g * (1 - f) + sky[k] * f;
        if (L[row][i][k] > E) E = L[row][i][k];
      }
    }
  }
  uint8_t *px = malloc(SK_W * SK_ROWS * 4);
  for (int row = 0; row < SK_ROWS; row++)
    for (int i = 0; i < SK_W; i++)
      for (int k = 0; k < 4; k++) {
        float c = k < 3 ? L[row][i][k] / E : 1;
        c = c <= 0.0031308f ? 12.92f * c : 1.055f * powf(c, 1 / 2.4f) - 0.055f;
        px[(row * SK_W + i) * 4 + k] = (uint8_t)(fminf(fmaxf(c, 0), 1) * 255 + 0.5f);
      }
  t3_texture *lut;
  bool crags = id == ARENA_SKYVAULT || id == 1;
  if (crags) {
    /* The first vertices are the terrain, in polar order. Above the
     * terrain strip reserve the original haze table for the village.
     * Its matching region in the colour texture is white. */
    int extra = id == 1 ? SK_HZ : 0, rows = SK.rows + extra;
    uint8_t *strip = calloc((size_t)SK.cols*rows,4);
    for (int j = 0; j < extra; j++)
      memcpy(strip+4*j*SK.cols, px+4*j*SK_W, 4*SK_W);
    for (int v = 0; v < SK.b.nv; v++) {
      float *uv = SK.b.uv+2*v;
      if (v >= SK.cols*SK.rows) {
        uv[0] *= (float)SK_W/SK.cols;
        uv[1] *= (float)SK_ROWS/rows;
        continue;
      }
      int col = CW_CLAMP((int)(uv[0]*SK_W),0,SK_W-1);
      int row = CW_CLAMP((int)(uv[1]*SK_ROWS),0,SK_HZ-1);
      memcpy(strip+4*(extra*SK.cols+v), px+4*(row*SK_W+col), 4);
      uv[0] = ((v%SK.cols)+.5f)/SK.cols;
      uv[1] = (extra+(v/SK.cols)+.5f)/rows;
    }
    lut = t3_texture_new(SK.cols, rows, strip);
    free(strip);
  } else lut = t3_texture_new(SK_W, SK_ROWS, px);
  free(px);
  lut->wrap_s = lut->wrap_t = T3_CLAMP_TO_EDGE;
  lut->flip_y = false;
  lut->generate_mipmaps = false;
  lut->min_filter = lut->mag_filter = T3_LINEAR; /* each cell read at its centre: no blend with the next row */
  lut->color_space = T3_SRGB_COLOR_SPACE;
  /* plain maps in the level's slots (the same program as the level's lit windows): white, flat, rough, unoccluded */
  uint8_t white[16 * 4], flat[16 * 4];
  for (int i = 0; i < 16; i++) white[i * 4] = white[i * 4 + 1] = white[i * 4 + 2] = white[i * 4 + 3] = 255, flat[i * 4] = flat[i * 4 + 1] = 128, flat[i * 4 + 2] = flat[i * 4 + 3] = 255;
  t3_texture *tw = t3_texture_new(4, 4, white), *tn = t3_texture_new(4, 4, flat), *tr = t3_texture_new(4, 4, white);
  t3_texture *ts[3] = { tw, tn, tr };
  for (int i = 0; i < 3; i++) ts[i]->wrap_s = ts[i]->wrap_t = T3_REPEAT, ts[i]->flip_y = false, ts[i]->generate_mipmaps = false,
                             ts[i]->min_filter = ts[i]->mag_filter = T3_LINEAR;
  tw->color_space = T3_SRGB_COLOR_SPACE;
  t3_material *mt = t3_mesh_physical_material_new(0xffffff);
  mt->vertex_colors = true;
  mt->roughness = 0.9f;
  mt->metalness = 0;
  if (crags) {
    t3_texture *stone = tex_crags(id == 1 ? (float)SK_HZ/(SK.rows+SK_HZ) : 0, &SK.b, SK.cols, SK.rows);
    t3_material_set_texture(mt, T3_MAP, stone);
    t3_release(stone);
  } else t3_material_set_texture(mt, T3_MAP, tw);
  t3_material_set_texture(mt, T3_NORMAL_MAP, tn);
  t3_material_set_texture(mt, T3_ROUGHNESS_MAP, tr);
  t3_material_set_texture(mt, T3_AO_MAP, tw);
  t3_material_set_texture(mt, T3_EMISSIVE_MAP, lut);
  mt->normal_scale = (t3_vec2){ 0, 0 };
  if (crags) {
    t3_texture *detail = tex_schist(id == 1);
    t3_material_set_texture(mt,T3_NORMAL_MAP,detail);
    t3_release(detail);
    float bump = id == 1 ? .66f : .84f;
    mt->normal_scale = (t3_vec2){ bump,bump };
  }
  mt->ao_map_intensity = 0;
  mt->emissive = (t3_color){ E, E, E };
  mt->emissive_intensity = 1;
  for (int i = 0; i < 3; i++) t3_release(ts[i]);
  t3_release(lut);
  if (id == ARENA_SKYVAULT) { sk_faults(); sk_firs(); }
  cw_info("arena %s: skyline %d vertices, %d triangles", ARENA_INFO[id].name, SK.b.nv, SK.b.ni / 3);
  t3_geometry *geo = mb_finish(&SK.b);
  if (id == 1 || id == 2) {
    A.sky_ground = geo;
    A.ground_indices = 6*(SK.cols-1)*(SK.rows-1);
  }
  t3_mesh *mesh = t3_mesh_new(geo, mt);
  mesh->base.cast_shadow = false;
  mesh->base.receive_shadow = true; /* out past the shadow's reach it reads as lit; kept for the level's program */
  /* The skyline surrounds the map, so sorting by its centre often
   * shades a whole city behind an opaque tunnel. Draw it after the
   * nearer opaque level meshes, still before transparency. */
  mesh->base.render_order = 1;
  cw_node n = cw_node_new("MeshInstance3D", "Skyline");
  cw_node_add_child(A.root, n);
  cw_mesh3d_set_procedural(n, mesh);
  t3_release(geo);
  t3_release(mt);
  arena_release_mesh(mesh);
}

