/* arenafps (working title): shared declarations. Units are metres, time is
 * fixed ticks (60 a second). Yaw 0 faces -Z; pitch up is positive. */
#ifndef ARENA_GAME_H
#define ARENA_GAME_H

#include <math.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>

#include "cartwheel/audio.h"
#include "cartwheel/core.h"
#include "cartwheel/debug.h"
#include "cartwheel/input.h"
#include "cartwheel/prompt.h"
#include "cartwheel/math.h"
#include "cartwheel/nav.h"
#include "cartwheel/physics.h"
#include "cartwheel/physics3d.h"
#include "cartwheel/vehicle3d.h"
#include "cartwheel/pipeline.h"
#include "cartwheel/platform.h"
#include "cartwheel/project.h"
#include "cartwheel/quality.h"
#include "cartwheel/render2d.h"
#include "cartwheel/render3d.h"
#include "cartwheel/scene.h"
#include "cartwheel/scene_file.h"
#include "cartwheel/shell.h"
#include "three.h"

#define TICK_DT (1.0f / 60.0f)
#define MAXH 4          /* humans */
#define MAXF 64         /* fighters: humans + bots (Battle fills up to all of them) */
#define MAXF_CLASSIC 16 /* the other modes keep their old cap: bots on the setup row, co-op wave sizes */
#define NWEAP 4
#define EYE_H 1.6f
#define PLAYER_R 0.4f
#define PLAYER_HT 1.8f

typedef enum { MODE_DM, MODE_TDM, MODE_COOP, MODE_BATTLE, MODE_COUNT } game_mode; /* Battle: two sides, reinforcement pools, command posts (main.c, "Battle") */
/* the match's rules (a party layer over any mode): one-shot rails, rockets only, low gravity, big heads */
typedef enum { RULE_STANDARD, RULE_INSTAGIB, RULE_ROCKETS, RULE_LOWGRAV, RULE_BIGHEADS, RULE_COUNT } match_rule;
/* power-ups: one spot per arena, a new one every 60 s (quad damage, haste, regeneration in turn), held for 20 s */
enum { POW_NONE, POW_QUAD, POW_HASTE, POW_REGEN, POW_KINDS };
typedef enum { ST_SETUP, ST_PLAY, ST_OVER } game_state;

static inline t3_vec3 v3(float x, float y, float z) { return (t3_vec3){ x, y, z }; }
static inline t3_vec3 v3add(t3_vec3 a, t3_vec3 b) { return v3(a.x + b.x, a.y + b.y, a.z + b.z); }
static inline t3_vec3 v3sub(t3_vec3 a, t3_vec3 b) { return v3(a.x - b.x, a.y - b.y, a.z - b.z); }
static inline t3_vec3 v3scale(t3_vec3 a, float s) { return v3(a.x * s, a.y * s, a.z * s); }
static inline float v3dot(t3_vec3 a, t3_vec3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline float v3len(t3_vec3 a) { return sqrtf(v3dot(a, a)); }
static inline t3_vec3 v3norm(t3_vec3 a) {
  float l = v3len(a);
  return l > 1e-6f ? v3scale(a, 1 / l) : v3(0, 0, 0);
}
static inline t3_vec3 v3cross(t3_vec3 a, t3_vec3 b) {
  return v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}

/* the direction a yaw and pitch look along */
static inline t3_vec3 look_dir(float yaw, float pitch) {
  float sy, cy, sp, cp;
  cw_sincos(yaw, &sy, &cy);
  cw_sincos(pitch, &sp, &cp);
  return v3(-sy * cp, sp, -cy * cp);
}

/* ── gfx.c: procedural PBR textures and a mesh builder ── */
enum { TEX_DIRT, TEX_CONCRETE, TEX_RUBBER, TEX_PAINT, TEX_RUST, TEX_STEEL, TEX_WOOD, TEX_GRAVEL, TEX_GRASS, TEX_CHAIN, TEX_GLASS, TEX_PRIMER,
       TEX_SLAB, TEX_PANEL_STEEL, TEX_PANEL_TEAL, TEX_PANEL_RED, TEX_HAZARD, TEX_GRATE, TEX_TILES_SAND, TEX_TILES_SLATE, TEX_BLOCKS, TEX_PLASTER, TEX_TREAD, TEX_FORMED, TEX_WINDOWS, TEX_STREAM, TEX_GNEISS, TEX_FIELD, TEX_FIELDSTONE, TEX_TRUCK, TEX_WET_SLATE, TEX_KINDS };
typedef struct tex_set { t3_texture *map, *normal, *rough, *ao; } tex_set;
const tex_set *tex_get(int kind);
void tex_anisotropy(float a); /* every set's anisotropic filtering (the graphics preset) */
void tex_apply(t3_material *m, int kind, float repeat, float normal_scale, float ao_intensity);
void tex_free_all(void);
extern uint32_t tex_hash;
t3_color lin(float r, float g, float b);
typedef struct mesh_build {
  float *pos, *nor, *uv, *col;
  uint32_t *idx;
  int nv, ni, cap_v, cap_i;
  bool colors;
} mesh_build;
int mb_vert(mesh_build *b, t3_vec3 p, t3_vec3 n, float u, float v);
void mb_color(mesh_build *b, int v, float r, float g, float bl);
void mb_tri(mesh_build *b, int a, int c, int d);
void mb_quad(mesh_build *b, int a, int c, int d, int e);
t3_geometry *mb_finish(mesh_build *b);
/* ARENA_T_<name> in an autopilot build, else def (arena.c) */
float arena_tune(const char *name, float def);
void arena_tune_set(const char *name, float v); /* (debug command sw tune) */
/* pull overlapping same-plane faces of builders bs[0..nb) apart by eps (the smaller one moves out): no depth fight between them */
int mb_separate_coplanar(mesh_build *bs, int nb, float eps, int *left);
bool mb_separate_coplanar_step(mesh_build *bs, int nb, float eps, int *left, int *moved); /* the same, a phase a call; true when done */
void mb_add_geo(mesh_build *b, const t3_geometry *g, t3_vec3 pos, float yaw, t3_vec3 scale, const float rgb[3], float uv_scale);
/* a baked CSG mesh (uvs in metres, one repeat per uv_m), tinted, its big faces split so the macro tint varies over them */
struct cw_csg_mesh;
void mb_csg(mesh_build *b, const struct cw_csg_mesh *m, float uv_m, const float rgb[3]);
/* a box (centre, rotation, full size) with metre-projected uvs (one repeat per uv_m metres), tinted */
void mb_box(mesh_build *b, t3_vec3 centre, t3_quat q, t3_vec3 size, float uv_m, const float rgb[3]);
/* the tint variation mb_box lays over big faces (0 = none): breaks up the tiling over tens of metres */
extern float mb_macro;
t3_texture *tex_schist(bool valley);
t3_texture *tex_crags(float village, const mesh_build *grid, int cols, int rows);
t3_texture *tex_clouds(float coverage, uint32_t seed);
t3_texture *tex_flash(void); /* a muzzle flash star, white hot in the middle and orange out along its rays */

/* ── the arena (arena.c) ───────────────────────────────────────────── */

#define MAX_SPAWNS 16
#define MAX_ITEMS 32
#define MAX_PADS 8
#define MAX_LINKS 48
enum { LINK_JUMP = 1, LINK_DROP = 2, LINK_PAD = 3 }; /* the engine's CW_NAV_LINK_JUMP / DROP / PAD values */
enum { ITEM_HEALTH, ITEM_ARMOR, ITEM_SCATTER, ITEM_ROCKET, ITEM_RAIL, ITEM_AMMO, ITEM_KINDS };

typedef struct item {
  int kind;
  t3_vec3 pos;
  int respawn; /* ticks until it is back (0 = here) */
  float floor_y; /* the floor under it (a ray down, on its first tick: the world answers rays after it has stepped): where the drawn item and its lit spot stand */
  bool grounded;
  cw_node spot, spot_glow;
  cw_node node, light;
} item;

/* a jump pad: standing on it launches a fighter with vel (reaching target) */
typedef struct pad {
  t3_vec3 pos, vel, target;
  cw_node node;
} pad;

typedef struct arena_info {
  const char *name, *blurb;
} arena_info;
#define ARENAS 5
#define ARENA_SKYVAULT 4
#define ARENA_BATTLE 3 /* FARMLANDS, the open-country map with command posts (levels/battle.lvl: its "post" lines) */
extern const arena_info ARENA_INFO[ARENAS];

typedef enum { ROAD_PICKUP, ROAD_UTILITY, ROAD_BUGGY } road_kind;
typedef struct road_vehicle {
  road_kind kind;
  cw_vehicle3d car;
  cw_xform3 home, pose;
  cw_node body, windows, wheels[4], pod, stop_lamps, reverse_lamps;
  int driver, gunner, tipped, parked;
  int pulse_wait, pulses, cpu_target;
#ifdef ARENA_AUTOPILOT
  int crew_tick, driver_tick;
  float wheel_error;
  float hand_error;
#endif
  bool cpu, trigger;
  float aim_yaw, aim_pitch;
  bool rolling, brake;
  float steering, throttle, orbit, tilt, rpm, camera_yaw, arm;
  float spray[2], powder[2]; /* rear tyre travel since the last burst */
  cw_voice motor;
} road_vehicle;

#define TRUCK_AXLE 1.7975f
/* Half wheelbase in metres. Drive limits use m/s, steering radians. */
typedef struct {
  float axle, density, grip, hertz, steer, acceleration, open_limit, tight_limit, pitch;
} road_tuning;
static const road_tuning ROAD[] = {
  [ROAD_PICKUP]  = {TRUCK_AXLE,118,1.55f,1.96f,.59f,5.50f,26,14,1.00f},
  [ROAD_UTILITY] = {TRUCK_AXLE,148,1.68f,1.82f,.52f,4.45f,21,14,.87f},
  [ROAD_BUGGY]   = {1.45f,      99,1.73f,2.28f,.63f,7.30f,32,16,1.24f}
};

/* The wheel plane tilts back towards the seat at the top. Both the
 * leather rim and the driver's wrist targets use this truck-local frame. */
#define DRIVER_Z (-.405f)
static inline t3_vec3 steering_rim(float angle) {
  float up=.184f*sinf(angle);
  return v3(.673f-.36f*up,1.275f+.933f*up,DRIVER_Z+.184f*cosf(angle));
}
static inline void truck_pose(road_vehicle *t) {
  cw_node3d_set_position(t->body,t->pose.p);
  cw_node3d_set_quaternion(t->body,t->pose.q);
  cw_node3d_set_position(t->windows,t->pose.p);
  cw_node3d_set_quaternion(t->windows,t->pose.q);
}

#define BED_X (-1.59f)
#define BED_Y .94f
/* The bed pod has its own orientation so the second view stays
 * level over uneven terrain. Local +X is its forward direction. */
static inline t3_vec3 pod_origin(const road_vehicle *t) {
  return v3add(t->pose.p,t3_vec3_apply_quat(v3(BED_X,BED_Y+1.15f,0),t->pose.q));
}
/* Project the operator's stance onto the moving bed, independent of
 * the pitch of the view. The soldier faces local +Z. */
static inline t3_quat crew_rotation(const road_vehicle *t) {
  t3_quat q=t->pose.q, inv={-q.x,-q.y,-q.z,q.w};
  t3_vec3 dir=t3_vec3_apply_quat(look_dir(t->aim_yaw,0),inv);
  return t3_quat_multiply(q,t3_quat_from_axis_angle(v3(0,1,0),cw_atan2(dir.x,dir.z)));
}
static inline t3_vec3 crew_position(const road_vehicle *t) {
  t3_vec3 deck=v3add(t->pose.p,t3_vec3_apply_quat(v3(BED_X,BED_Y,0),t->pose.q));
  return v3add(deck,t3_vec3_apply_quat(v3(0,0,-.60f),crew_rotation(t)));
}
static inline void pod_pose(road_vehicle *t) {
  t3_quat yaw=t3_quat_from_axis_angle(v3(0,1,0),t->aim_yaw+1.57079633f);
  t3_quat pitch=t3_quat_from_axis_angle(v3(0,0,1),t->aim_pitch);
  cw_node3d_set_position(t->pod,pod_origin(t));
  cw_node3d_set_quaternion(t->pod,t3_quat_multiply(yaw,pitch));
}

typedef struct arena {
  road_vehicle trucks[5];
  int ntrucks, use_after[MAXH];
#ifdef ARENA_AUTOPILOT
  unsigned test_pads;
#endif
  bool truck_step;
  int id;
  cw_world3d world;
  cw_navmesh nav;
  cw_node root;           /* every node of the level hangs here */
  t3_vec3 spawns[MAX_SPAWNS];
  int nspawns;
  item items[MAX_ITEMS];
  int nitems;
  t3_vec3 bounds_min, bounds_max;
  float kill_y;
  cw_node sails;
  cw_node hoist;
  int32_t rotor_count;
  t3_geometry *sky_ground; /* borrowed from the skyline mesh, terrain comes first */
  int ground_indices;
  t3_attribute *rotor_positions; /* owned by the ventilation mesh */
  t3_vec3 mill_hub;
  t3_quat mill_yaw;
  cw_node cabins[2];      /* cable pivots on the two Skyvault lines */
#ifdef ARENA_AUTOPILOT
  float cabin_x[2], sail_y;
#endif
  cw_node water;          /* Water3D of the Terraces pit (null elsewhere) */
  cw_node probe, grid;    /* the reflection probe; the bounce light grid (in the tree from Medium up, arena_gi_quality) */
#define MAX_LAMPS 48
  cw_node lamps[MAX_LAMPS]; /* the ceiling lamps' lights and their reach as authored (arena_gi_quality scales it) */
  float lamp_range[MAX_LAMPS];
  int nlamps;
  float nav_build_ms;
  int nav_polys;
  float top;              /* the upper level: the roofs' walking height */
  pad pads[MAX_PADS];
  int npads;
  cw_mesh3d meshes[16];   /* the baked CSG collision meshes */
  int nmeshes;
  /* navigation links for the bots (jumps up ledges, drops through parapet gaps; the pads add their own), from the .lvl */
  struct { t3_vec3 s, e; int tag; bool two; } links[MAX_LINKS];
  int nlinks;
  int nav_links, nav_links_connected; /* in the navmesh (0 on an engine without links) */
  int coplanar_moved, coplanar_left; /* vertices moved apart by mb_separate_coplanar at the build, overlapping pairs left (0) */
  int prop_count, prop_floating; /* solid props, and those with nothing under them */
  int item_gap_mm;        /* the largest gap between an item's nominal height and the floor under it, before the drawn item is grounded */
} arena;
extern arena A;

void arena_build(int id, cw_node world_root);
bool arena_build_step(int id, cw_node world_root); /* a stage of it a call (a stepped load); true when built */
bool tex_warm(int kind); /* a band of rows of a texture set a call; true when it is made */
void arena_free(void);
void arena_cable_motion(int ticks);
void arena_mill_motion(int ticks);
void arena_hoist_motion(int ticks);
void arena_vent_motion(int ticks);
void arena_gi_quality(void); /* the effects preset's level look: the bounce light grid (Medium and up), the ceiling lamps' reach */
void arena_ground_check(void);
float arena_loose_soil(t3_vec3 at);
void arena_mood(int id, cw_node env, cw_node sun, cw_node sky, cw_node fog, cw_node post);

/* a ray through the level (not fighters): true on a hit */
bool arena_ray(t3_vec3 from, t3_vec3 to, t3_vec3 *point, t3_vec3 *normal);

/* ── fighters (main.c) ─────────────────────────────────────────────── */

typedef struct fighter {
  bool active, alive;
  int human; /* 0..3 for a person, -1 for a bot */
  int team;
  char name[12];
  cw_mover3d mv;
  float yaw, pitch;
  float kick;            /* the crosshair's bloom after a shot (HUD only, never the camera), decays */
  int launched;          /* ticks since a jump pad threw it (the ground is ignored meanwhile) */
  int recoil_n, recoil_t;  /* rifle: shots in this burst, ticks since the last one */
  float recoil_p, recoil_y; /* the view climb the burst has put on (recovers after the burst) */
  bool sprint;             /* running flat out (forward, not firing) */
  bool sprint_want;        /* bots: wants to sprint (set by its brain) */
  int personality;         /* bots: 0 balanced, 1 rusher, 2 holder (keeps high ground and power items) */
  int squad;               /* Battle: its squad of four on its side (main.c, battle_command) */
  int see_tgt; bool see_c; /* Battle: the last line-of-sight answer to its target (asked every third tick) */
  int hit_t;               /* ticks since it was last hit */
  int grenades, gcool;     /* grenades carried, ticks before the next throw */
  int bash_cool;           /* ticks before the next melee bash */
  int bash_t, throw_t;     /* presentation: ticks since the last bash and throw (the first person arm) */
  int power, power_t;      /* the power-up held (POW_*) and its ticks left */
  /* presentation only (never read by the simulation) */
  float flinch;            /* a hit throws the body back for a moment */
  t3_vec3 hit_dir;         /* the last blow's way, its length its weight (0..1.5): the hit reaction and the fall */
  bool hit_head;           /* the last blow was to the head */
  int hp, armor;
  int weapon;
  int ammo[NWEAP];
  int have;              /* bit mask of owned weapons */
  int cooldown;
  int dead_ticks, spawn_guard;
  int score, deaths, streak;
  int best_streak, gren_kills, bash_kills, multi, last_kill_t, streak_was; /* the results' awards; frags close together (multi) */
  struct t3_object *head; /* big heads: the rig's head bone (drawn only) */
  float bob;
  cw_node body;          /* the third-person body */
  cw_node light;         /* muzzle flash */
  cw_node leg[2];        /* unused (the skinned rig animates itself) */
  cw_node anim;          /* AnimationPlayer of the skinned body (an AnimationTree drives it: soldier.c) */
  const char *clip;      /* unused (soldier.c) */
  int flash;
  float mglow, mpeak;    /* the muzzle light's level (0..1) and energy: it swells on a shot and fades */
  int mhold;             /* ticks the muzzle light is held up (a burst keeps it there) */
  float mreach;          /* how far ahead of the barrel the muzzle light stands, eased: never through a wall, never jumping */
  float mnear;           /* 0..1, eased: how much of its energy the muzzle light keeps by the nearest surface around it */
  /* bot brain */
  float skill;           /* 0..1 */
  int think;             /* ticks to the next decision */
  int target;            /* fighter index or -1 */
  int react;             /* ticks before it may fire at a new target */
  int strafe_t, strafe_dir;
  t3_vec3 goal;
  t3_vec3 path[24];
  uint32_t plink[24];    /* the navmesh link each waypoint starts (0: walk on) */
  int npath, pidx;
  bool link_jump;        /* bot_follow asks for a jump this tick (a ledge link) */
  int counted_leg;       /* the link leg last counted in the crossing stats */
  uint32_t ticket;
  int repath;
  int stuck;
  t3_vec3 last_pos;
  float aim_err_yaw, aim_err_pitch;
  int wander_wait;
  int retreat;           /* ticks left breaking off a fight */
  int hold;              /* ticks it holds a spot before the next errand */
  int saw_t;             /* alive_t when it last saw an enemy */
  t3_vec3 hunt;          /* where the enemy it hunts was */
  /* playtest measurements (not part of the simulation) */
  int since_spawn, first_dmg_tick, seen_cool, last_enc_tick;
  uint64_t spawn_seen_by; /* enemies that could see the spawn point, or stood within 15 m of it, at the moment of spawning */
  int alive_t, last_sight_t, last_eng_t; /* alive time (ticks) and when an enemy was last in sight / an encounter last began */
} fighter;

#endif
