/* fighter: shared declarations between the game's files. */
#ifndef FT_GAME_H
#define FT_GAME_H

#include <stdint.h>
#include <stdbool.h>

#include "cartwheel/debug.h"
#include "cartwheel/framing.h"
#include "cartwheel/input.h"
#include "cartwheel/math.h"
#include "cartwheel/particles.h"
#include "cartwheel/platform.h"
#include "cartwheel/prompt.h"
#include "cartwheel/render2d.h"
#include "cartwheel/render3d.h"
#include "cartwheel/scene.h"
#include "cartwheel/scene_file.h"
#include "cartwheel/shell.h"
#include "sim.h"

/* textures.c: procedural PBR sets (albedo sRGB, normal, roughness, ao), made once, integer hashing only */
enum { TEX_CONCRETE, TEX_TILE, TEX_WOOD, TEX_METAL, TEX_BRICK, TEX_FABRIC, TEX_KINDS };
typedef struct tex_set { t3_texture *map, *normal, *rough, *ao; } tex_set;
void tex_apply(t3_material *m, int kind, float ru, float rv, float normal_scale, float ao_intensity);
void tex_free_all(void);
extern uint32_t tex_hash;
t3_color lin(float r, float g, float b); /* screen colour to linear */

/* secondary.c: the belly's spring and character shading (hair and coat skirts: the engine's SpringBone3D, chars.c) */
enum { SB_MAX = 1 };
typedef struct spring_bone { t3_object *bone; t3_vec3 rest, tip, T, V; bool live; } spring_bone;
typedef struct spring_rig { t3_object *scene; spring_bone b[SB_MAX]; } spring_rig;
void sb_bind(spring_rig *s, t3_object *scene);
void sb_reset(spring_rig *s);
void sb_jolt(spring_rig *s, float x, float y, float z);
void sb_step(spring_rig *s, t3_vec3 pos, float yaw, float dt);
float sb_speed(const spring_rig *s);
void char_shade(t3_object *scene);

/* chars.c: skinned fighters (assets/models, made by tools/make-characters.mjs), posed from the simulation */
typedef struct fighter_model fighter_model;
bool models_preload(void); /* parse and upload the fighters once (start-up) */
bool models_request(void); /* models_preload's loads started in the background, one a call (the warm-up), polled with */
bool models_ready(void);   /* models_ready; models_preload then finds them made */
void model_set_alternate(fighter_model *m, bool alternate);
fighter_model *model_new(int def, cw_node parent, bool second_seat);  /* an instance of the preloaded model: no parse, no upload */
void model_reset(fighter_model *m);
void model_park(fighter_model *m); /* visible, out of sight under the floor (warming its draw state) */
void model_free(fighter_model *m);
/* pose from the sim state: alpha is the render interpolation across the tick */
void model_grip(fighter_model *a, fighter_model *b, const ft_game *g, int who);
void model_pose(fighter_model *m, const ft_game *g, int who, float dt, int result_tick);
void model_set_visible(fighter_model *m, bool v);
/* the select and result screens turn a fighter toward the camera by this many radians (0 in a fight) */
void model_set_showcase(fighter_model *m, float turn);
#ifdef FIGHTER_SCRIPTED
void model_soles(const fighter_model *m, float out[4]);
void model_digits(const fighter_model *m, float out[32]);
void model_gaze(const fighter_model *m, float out[6], float rival[2]);
void model_expression(const fighter_model *m, float out[6]);
#endif
void model_look_at(fighter_model *m, t3_vec3 p, const fighter_model *other); /* where the eyes look (world) */
t3_vec3 model_joint(fighter_model *m, int joint); /* world position of a joint, for effects */
float model_spring_speed(const fighter_model *m); /* summed spring tip speed (a probe for the secondary motion) */
enum { J_HEAD, J_HAND_F, J_HAND_B, J_FOOT_F, J_CHEST, J_HIPS, J_FOOT_B, J_KNEE_F };

/* The first ten joints are shared with spectators. Only fighters have articulated tips. */
enum { NFING = 14 };
void hand_bind(t3_object *root, t3_object *fing[2][NFING]);
void hand_pose(t3_object *fing[NFING], int side, float fist, float claw);

/* crowd.c: spectators around the stage, cheering from the sim's events */
enum { CROWD_MAX = 10 };
/* each spectator has their own excitement, reached by an event after a delay that grows with their distance from it,
 * and their own way of answering it (fists up, one fist pumping, pointing, clapping; a flinch on a big hit) */
typedef struct crowd_member { t3_gltf *g; cw_node node; t3_object *b[8], *fing[2][NFING], *leg[2][3]; t3_vec3 hips; float x, z, facing, gaze, phase, thr, cheer, clap, ex, flinch, rate, was_cheer, bow; int kind, model; } crowd_member;
typedef struct crowd_kick { uint32_t tick; float x, amount; uint8_t type, power; } crowd_kick;
typedef struct crowd { int n; crowd_member m[CROWD_MAX]; float excite; uint32_t seen; crowd_kick k[16]; uint32_t nk, done[CROWD_MAX]; } crowd;
extern int32_t crowd_drift_mm; /* peak spectator ankle error in the autopilot */
extern int32_t crowd_same_max; /* debug crowd.same: the most spectators that threw their arms up on one frame */
extern int crowd_sync;          /* test switch: the crowd as it was (every spectator hears an event at once, alike) */
void crowd_load(crowd *c, int stage, cw_node parent);
void crowd_begin(crowd *c);                                    /* crowd_load a member a call: crowd_begin, then */
void crowd_add(crowd *c, int stage, cw_node parent, int i); /* crowd_add for each i below CROWD_MAX */
void crowd_free(crowd *c);
void crowd_frame(crowd *c, const ft_game *g, float dt);

/* stage.c: the modelled stage background, its ambient life and the fighters' rim lights */
void stage_load(int stage, cw_node parent);
void stage_load_head(int stage, cw_node parent); /* stage_load in steps (the start's warm-up): the head, then */
bool stage_load_crowd(int stage, int i);          /* a crowd member a call (i from 0) until it returns true */
void stage_free(void);
void stage_frame(const ft_game *g, float dt);
void stage_set_showcase(bool on); /* the rim lights become key lights on the faces (select and result screens) */
/* a super winding up (main.c works it out from the sim each frame): the fighter (-1 none) and the moment's weight 0..1.
 * The camera moves in on them and their rim light takes their colour */
extern int super_cine_who;
extern float super_cine_w;
const float *fighter_accent(const ft_game *g, int seat, const float *base);
extern const float FIGHTER_COL[FT_MAX_ROSTER][3]; /* each fighter's colour (the HUD's, their shots', their super) */

/* fx.c: hit effects, all reading sim events */
void fx_init(cw_node root);
void fx_reset(void);

void fx_frame(const ft_game *g, fighter_model *const models[2], float dt);
void fx_bind_lights(cw_node stage);
void fx_rumble_stop(void); /* both pads' motors off now (menus, pause) */
extern int32_t fx_rumble_sent[2];
float fx_flash(void); /* a white screen flash 0..1 (super) */
extern int fx_count_hit, fx_count_block, fx_count_impact;
extern int fx_flash_cap, fx_boom_every, fx_hitfx_off; /* test switches: the explosion flash budget on/off, a heavy blow's effects every N ticks */
extern int32_t fx_flashes;    /* explosion flashes lit */

#endif
