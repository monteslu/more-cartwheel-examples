/* Brawler: a 1 to 4 player co-op street brawler on one shared scrolling screen, on cartwheel and three.c.
 *
 *   move      stick / d-pad (x scrolls the stage, up and down walk the lane)
 *   attack    X: a three hit combo; with a weapon, a swing or a stab
 *   kick      Y: a heavy kick that knocks down
 *   jump      A; attack in the air is a flying kick
 *   grab      right bumper: seize a body in front, then attack to knee it (three knees throws),
 *             or hold the stick away and press grab / kick to throw it over your shoulder
 *   special   left bumper: a spinning clear-out that costs a little health
 * Pads only: the host maps the keyboard to pad 0, so the game binds and names no keys.
 * Four stages, a mini boss and a boss each, weapons and food from breakable props.
 *
 * Determinism: the whole match runs in fixed_update from the input snapshot and cw_rng; brawler_auto
 * has bots play it (no input needed). Debug fields: game.* (see init). */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "cartwheel/audio.h"
#include "cartwheel/prompt.h"
#include "cartwheel/core.h"
#include "cartwheel/debug.h"
#include "cartwheel/morph.h"
#include "cartwheel/input.h"
#include "cartwheel/platform.h"
#include "cartwheel/project.h"
#include "cartwheel/pipeline.h"
#include "cartwheel/render3d.h"
#include "cartwheel/render2d.h"
#include "cartwheel/scene_file.h"
#include "cartwheel/shell.h"
#include "game.h"

static cw_action a_left, a_right, a_up, a_down, a_atk, a_kick, a_jump, a_grab, a_special;
static cw_sound snd_move, snd_select, snd_back, snd_music[5]; /* the four stages, and Arthur's theme (index 4, from the jukebox) */
static cw_voice music;
static int music_stage = -1;
static int32_t d_leak, d_ticks, d_players, d_stage, d_phase, d_enemies, d_kills, d_wave, d_score, d_tokens, d_boss_hp;
static float d_hp[MAXP], d_px[MAXP], d_cam;
static int32_t d_py[MAXP], d_air_max, d_jumps; /* fighters' height (mm); player 1's longest time off the ground (frames); its jumps */
static uint32_t d_hash;
static float d_ex[8][4];
/* what the screen shows a newcomer (tests/brawler-newcomer.mjs reads it): the phase, the select, player 1 (x, depth,
   health, lives, state, facing), the GO arrow, the camera, the boss bar; the standing enemies inside the picture
   (x, depth, state; 0 0 -1 for none); the items lying inside it (x, depth; kind -1 for none) */
#define NC_LOOK (11 + 8 * 3 + 3 * 3)
static float d_look[NC_LOOK];
extern int g_sw_dmg;
extern bool g_old_stage1;
static int32_t d_states[MAXP];
static int32_t d_spawn_checked, d_spawn_bad, d_spawn_unposed;
static int32_t d_unfair, d_still, d_frozen, d_blocks, d_pickups, d_bphase, d_deaths, d_first, d_hits, d_nan, d_stall, d_proj, d_weapon, d_rigs, d_overlaps, d_bowled;
static int32_t d_juke[6];
static int32_t d_heckler[6], d_creep[6], d_clones, d_blood[4]; /* the jukebox: uses, fighters knocked down by its shockwave, fighters who jumped it, playing, radius in cm, Arthur on his way to it */
static float d_face[8]; /* the boss's expression weights (blink snarl shout wince ko grin effort grimace) */
static int64_t run_ticks;
static int32_t d_sp[5];
static int32_t d_crew, d_lane[2], d_pick[2], d_pick_ready[MAXP], d_absent[MAXP]; /* fixed updates since the program started (status lines) */

static void play_music(int stage) {
  if (music_stage == stage && cw_voice_is_playing(music)) return;
  if (cw_voice_is_playing(music)) cw_voice_stop(music, 0.3f);
  int k = stage == 4 ? 4 : stage & 3;
  if (!snd_music[k].id) snd_music[k] = music_make(k);
  music = cw_audio_play(snd_music[k], &(cw_play_desc){ .bus = cw_shell_music_bus(), .loop = true, .volume = 0.55f });
  music_stage = stage;
}

static void shell_sound(cw_shell_sound s, void *user) {
  (void)user;
  cw_sound x = s == CW_SHELL_SND_MOVE ? snd_move : s == CW_SHELL_SND_BACK ? snd_back : snd_select;
  if (x.id) cw_audio_play(x, &(cw_play_desc){ .bus = cw_shell_sfx_bus() });
}
#ifndef BRAWLER_AUTOPILOT
static int prep_step;
static bool prep_ready, prep_show, prep_again;
#endif
static void shell_sound(cw_shell_sound s, void *user);
static void shell_screen(cw_shell_screen from, cw_shell_screen to, void *user) {
  (void)from, (void)user;
  if (to == CW_SHELL_PLAY) play_music(W.stage);
  else if (to == CW_SHELL_TITLE && cw_voice_is_playing(music)) { cw_voice_stop(music, 0.3f); music_stage = -1; }
#ifndef BRAWLER_AUTOPILOT
  if (to == CW_SHELL_TITLE && prep_again && !prep_ready) prep_step = 0;
  if (to == CW_SHELL_JOIN || to == CW_SHELL_PLAY) { if (!prep_ready) prep_step = -1; }
#endif
}

/* The world for Start to find ready: the effects, every model, then stage 1 with all its rigs, a piece a call so the
 * screen keeps moving. The warm-up runs it under the loading screen (and the shader phase after it compiles what the
 * first stage draws); back on the title it runs again for the next game, a piece each frame. */
#ifndef BRAWLER_AUTOPILOT
static bool prepare_step(void) {
  int s = prep_step++;
  cw_loading_set(prep_step, D_COUNT + 2, CW_LOAD_MESHES);
  if (s == 0) {
    if (prep_again) {
      cw_scene_app_change_scene("main.cwscene", false);
      chars_reset();
    }
    fx_init();
  } else if (s <= D_COUNT) char_preload(s - 1);
  else {
    sim_reset(MAXP, 0);
    level_apply_bake();
    cw_tree_update(cw_scene_app_tree(), 0); /* the warm-up has no tree update of its own: the shader phase must see the lights where the game has them */
    prep_ready = prep_show = true;
    return true;
  }
  return false;
}
static bool warmup(void *user) {
  (void)user;
  return prep_ready || prepare_step();
}
#endif

/* ── the character select ──────────────────────────────────────────────
 * Before stage 1 each seat picks its fighter: left and right through the four (a hero another seat holds is passed
 * over), attack or jump to be ready, kick to change your mind. Everyone ready starts at once. Once one seat
 * is ready, a seat that has not touched its pad since the screen opened is counted down (6 s) and the match starts
 * without it: it joined and walked away, so it gets no fighter and nothing is sized for it; a press of attack in play
 * drops it in. A seat that is still choosing gets 15 s. sw pick_wait 1 (a test switch): wait for every seat for ever. */
pick_t g_pick;
static bool sw_pick_wait;
static int pick_index(int def) { for (int k = 0; k < NHEROES; k++) if (HEROES[k] == def) return k; return 0; }
static bool hero_taken(int seat, int def) {
  for (int k = 0; k < W.players; k++) if (k != seat && g_heroes[k] == def) return true;
  return false;
}
static void pick_open(void) {
  memset(&g_pick, 0, sizeof g_pick);
  g_pick.on = true;
  if (ui_pick_portrait()) level_portrait_light(W.stage, true);
  g_freeze = true; /* the fighters stand and turn to the camera (sim.c ent_yaw) */
  { extern float g_freeze_yaw; g_freeze_yaw = ui_pick_portrait() ? 0.78f : 0.3f; }
  for (int i = 0; i < W.players; i++) /* each seat starts on a hero nobody else holds */
    if (hero_taken(i, g_heroes[i]))
      for (int k = 0; k < NHEROES; k++) if (!hero_taken(i, HEROES[k])) { sim_set_hero(i, HEROES[k]); break; }
}
static void pick_update(void) {
  static int held[MAXP];
  g_pick.t++;
  int ready = 0, choosing = 0, n = W.players;
  for (int i = 0; i < n; i++) {
    float mx = cw_input_axis(i, a_left, a_right);
    int dir = mx > 0.5f ? 1 : mx < -0.5f ? -1 : 0;
    bool yes = cw_action_just_pressed(i, a_atk) || cw_action_just_pressed(i, a_jump);
    bool no = cw_action_just_pressed(i, a_kick);
    if (dir || yes || no || cw_action_just_pressed(i, a_grab) || cw_action_just_pressed(i, a_special)) g_pick.touched[i] = true;
    if (dir && !held[i] && !g_pick.ready[i]) {
      int k = pick_index(g_heroes[i]);
      for (int t = 0; t < NHEROES; t++) { k = (k + dir + NHEROES) % NHEROES; if (!hero_taken(i, HEROES[k])) break; }
      sim_set_hero(i, HEROES[k]);
      shell_sound(CW_SHELL_SND_MOVE, NULL);
    }
    held[i] = dir;
    if (yes && !g_pick.ready[i]) g_pick.ready[i] = true, shell_sound(CW_SHELL_SND_SELECT, NULL);
    else if (no && g_pick.ready[i]) g_pick.ready[i] = false, shell_sound(CW_SHELL_SND_BACK, NULL);
    ready += g_pick.ready[i];
    choosing += !g_pick.ready[i] && g_pick.touched[i];
  }
  /* the wait: none until someone is ready; then 6 s for seats nobody touched, 15 s while one is still choosing */
  int want = choosing ? 15 * TPS : 6 * TPS;
  if (ready == 0 || sw_pick_wait) g_pick.wait = 0;
  else g_pick.wait++;
  g_pick.left = ready == n ? 0 : want - g_pick.wait;
  if (ready == n || (ready > 0 && !sw_pick_wait && g_pick.wait >= want)) {
    for (int i = 0; i < n; i++) g_absent[i] = !g_pick.ready[i] && !g_pick.touched[i];
    level_portrait_light(W.stage, false);
    sim_pick_done();
    g_pick.on = false;
    g_freeze = false;
  }
  level_camera(1.0f / TPS);
  if (g_pick.on) { /* the select's camera: close on the fighters, who turn toward it */
    if (W.players == 1 && W.p[0].used)
      char_play(&W.p[0], ui_pick_portrait() ? "idle_portrait" : "idle", 0.08f);
    chars_secondary(); /* keep the faces and hair moving while the match clock is stopped */
    float cx = 0, cz = 0; int k = 0;
    for (int i = 0; i < W.players; i++) if (W.p[i].used) cx += W.p[i].x, cz += W.p[i].z, k++;
    if (k) cx /= (float)k, cz /= (float)k;
    cw_node cam = cw_node_get(cw_node_get(cw_tree_root(cw_scene_app_tree()), "Level"), "Camera");
    if (ui_pick_portrait()) {
      /* Frame the guard to the left of the solo roster. Leave space above Jet's crest. */
      float scale = char_scale(g_heroes[0]);
      cw_node3d_set_position(cam, (t3_vec3){ cx + 0.57f * scale, 1.45f * scale, cz + 2.12f * scale });
      cw_node3d_set_rotation(cam, (t3_vec3){ -0.108f, 0, 0 });
    } else {
      cw_node3d_set_position(cam, (t3_vec3){ cx, 1.6f, cz + 5.15f });
      cw_node3d_set_rotation(cam, (t3_vec3){ -0.21f, 0, 0 });
    }
  }
}
static void cmd_sw(int argc, const char **argv, cw_reply *r) {
  if (argc >= 3 && !strcmp(argv[1], "pick_wait")) { sw_pick_wait = atoi(argv[2]) != 0; cw_reply_printf(r, "{\"pick_wait\":%d}", sw_pick_wait); return; }
  if (argc >= 3 && !strcmp(argv[1], "dmg")) { g_sw_dmg = atoi(argv[2]) > 0 ? atoi(argv[2]) : 100; cw_reply_printf(r, "{\"dmg\":%d}", g_sw_dmg); return; }
  if (argc >= 3 && !strcmp(argv[1], "old_stage1")) { g_old_stage1 = atoi(argv[2]) != 0; cw_reply_printf(r, "{\"old_stage1\":%d}", g_old_stage1); return; }
  cw_reply_error(r, "usage: sw pick_wait <0|1> | sw dmg <percent> | sw old_stage1 <0|1>");
}

static void start(int players, void *user) {
  (void)user;
  memset(g_absent, 0, sizeof g_absent);
#ifndef BRAWLER_AUTOPILOT
  if (prep_ready) {
    level_keep_next();
    prep_again = true;
    prep_ready = prep_show = false;
    prep_step = -1; /* none until the title is back */
  } else
#endif
  {
    cw_scene_app_change_scene("main.cwscene", false);
    chars_reset(); /* the old scene's rigs went with it (a second game from the title) */
    fx_init();
  }
  int stage0 = 0;
#ifdef BRAWLER_AUTOPILOT
  { const char *e = getenv("BRAWLER_STAGE"); if (e) stage0 = atoi(e) & 3; } /* screenshots and the program survey start on any stage */
  { const char *x = getenv("BRAWLER_EXP"); if (x && strstr(x, "oldcam")) g_camp[0] = 3.9f, g_camp[1] = 7.7f, g_camp[2] = 0.3f; }
#endif
  sim_reset(players, stage0);
  play_music(stage0);
#ifndef BRAWLER_AUTOPILOT
  pick_open(); /* the character select, over the street the match starts on */
#endif
}

#ifdef BRAWLER_AUTOPILOT
/* debug channel: "stage N" jumps to a stage (carts under romdev have no environment variables) */
static void cmd_stage(int argc, const char **argv, cw_reply *r) {
  if (argc < 2) { cw_reply_error(r, "usage: stage <0-3>"); return; }
  int st = atoi(argv[1]) & 3;
  sim_reset(W.players, st);
  play_music(st);
  cw_reply_printf(r, "{\"stage\":%d}", st);
}
/* players N: start over with N bots (1 to 4) on the current stage */
static void cmd_players(int argc, const char **argv, cw_reply *r) {
  int n = argc > 1 ? atoi(argv[1]) : 0;
  if (n < 1 || n > MAXP) { cw_reply_error(r, "usage: players <1-4>"); return; }
  int st = W.stage;
  W.players = 0; /* not a stage continue: fresh fighters */
  sim_reset(n, st);
  cw_reply_printf(r, "{\"players\":%d}", n);
}
/* wave N: jump to wave N of this stage (4 is the boss) */
static void cmd_wave(int argc, const char **argv, cw_reply *r) {
  int n = argc > 1 ? atoi(argv[1]) : -1;
  if (n < 0 || n >= stage_wave_count(W.stage)) { cw_reply_error(r, "usage: wave <0-4>"); return; }
  sim_goto_wave(n);
  cw_reply_printf(r, "{\"wave\":%d}", n);
}
/* item <kind 0-4> [dx dz]: drop an item near player 1 (0 food, 1 bat, 2 pipe, 3 knife, 4 coin) */
static void cmd_item(int argc, const char **argv, cw_reply *r) {
  int k = argc > 1 ? atoi(argv[1]) : -1;
  if (k < 0 || k > 4) { cw_reply_error(r, "usage: item <0-4> [dx dz]"); return; }
  for (int i = 0; i < MAXITEM; i++)
    if (!W.item[i].used) {
      W.item[i] = (item_t){ .used = true, .kind = k, .x = W.p[0].x + (argc > 2 ? (float)atof(argv[2]) : 0), .z = W.p[0].z + (argc > 3 ? (float)atof(argv[3]) : 0), .y = 0.05f };
      cw_reply_printf(r, "{\"item\":%d}", i);
      return;
    }
  cw_reply_error(r, "no free item");
}
/* cam <zoom> [dx dz]: zoom the camera toward the street (1 is the game view) */
static void cmd_cam(int argc, const char **argv, cw_reply *r) {
  g_cam[0] = argc > 1 ? (float)atof(argv[1]) : 1, g_cam[1] = argc > 2 ? (float)atof(argv[2]) : 0, g_cam[2] = argc > 3 ? (float)atof(argv[3]) : 0;
  cw_reply_printf(r, "{\"zoom\":%g}", g_cam[0]);
}
/* spawn <kind 3-11> [dx dz]: an enemy near the camera */
static void cmd_spawn(int argc, const char **argv, cw_reply *r) {
  if (argc < 2) { cw_reply_error(r, "usage: spawn <3-16> [dx dz]"); return; }
  int d = atoi(argv[1]);
  if (d < D_THUG || d >= D_COUNT) { cw_reply_error(r, "kind 3-16"); return; }
  int i = ent_spawn_enemy(d, W.cam_x + (argc > 2 ? (float)atof(argv[2]) : 0), argc > 3 ? (float)atof(argv[3]) : 0);
  cw_reply_printf(r, "{\"index\":%d}", i);
}
/* botdmg <k>: the bots' damage factor (3 by default: they are poor fighters; 1 is a fighter's real damage, what the boss
   gates use so a boss fight lasts as long as it does for a player) */
static void cmd_botdmg(int argc, const char **argv, cw_reply *r) {
  extern float g_bot_dmg;
  if (argc > 1) g_bot_dmg = (float)atof(argv[1]);
  cw_reply_printf(r, "{\"botdmg\":%g}", g_bot_dmg);
}
/* hurtat <tick> <enemy|p0> [knock 0-2]: at that fixed tick of the run, enemy slot N or player one takes a blow (10 damage) from the left
   (screenshots of the faces a hit brings out) */
static struct { int64_t tick; int idx, knock; } hurts[8]; static int nhurts;
static void cmd_hurtat(int argc, const char **argv, cw_reply *r) {
  if (argc < 3) { cw_reply_error(r, "usage: hurtat <tick> <enemy|p0> [knock]"); return; }
  if (nhurts < 8) hurts[nhurts].tick = atoll(argv[1]), hurts[nhurts].idx = !strcmp(argv[2], "p0") ? -1 : abs(atoi(argv[2]) % MAXE), hurts[nhurts].knock = argc > 3 ? atoi(argv[3]) : 1, nhurts++;
  cw_reply_printf(r, "{\"ok\":1}");
}
/* legacyshake <0|1>: the old camera shake back (the camera gate's control only) */
static void cmd_legacyshake(int argc, const char **argv, cw_reply *r) { g_legacy_shake = argc > 1 && atoi(argv[1]); cw_reply_printf(r, "{\"legacyshake\":%d}", g_legacy_shake); }
/* blood <dx> <dz> <kind 0-2> [size]: a stain on the street near the camera (screenshots of the shapes) */
static void cmd_blood(int argc, const char **argv, cw_reply *r) {
  if (argc < 4) { cw_reply_error(r, "usage: blood <dx> <dz> <kind 0-2> [size]"); return; }
  fx_stain(W.cam_x + (float)atof(argv[1]), (float)atof(argv[2]), argc > 4 ? (float)atof(argv[4]) : 0.8f, atoi(argv[3]) % 3);
  cw_reply_printf(r, "{\"ok\":1}");
}
/* knockdown: every fighter and enemy on its feet is knocked down at once (ragdoll close-ups and the ragdoll cost) */
static void knock_all(void) {
  int n = 0;
  for (int i = 0; i < MAXP + MAXE; i++) {
    ent *e = i < MAXP ? &W.p[i] : &W.e[i - MAXP];
    if (!e->used || e->st == S_DEAD || e->st == S_FALL || e->st == S_DOWN || e->st == S_THROWN || e->hp <= 0) continue;
    e->invuln = 0;
    ent_hurt(e, NULL, 0, 2, 0);
    n++;
  }
  (void)n;
}
static void cmd_knockdown(int argc, const char **argv, cw_reply *r) {
  (void)argc, (void)argv;
  knock_all();
  cw_reply_printf(r, "{\"ok\":1}");
}
/* freeze <0|1>: enemies hold their place and bots stop (for screenshots of the characters) */
static void cmd_freeze(int argc, const char **argv, cw_reply *r) {
  g_freeze = argc > 1 && atoi(argv[1]) != 0;
  { extern float g_freeze_yaw; g_freeze_yaw = argc > 2 ? (float)atof(argv[2]) : 0.45f; }
  cw_reply_printf(r, "{\"freeze\":%d}", g_freeze);
}
/* human 1: player 1 reads its pad as in the real game (the controls gate drives it with an input script); the other seats
   stay bots. legacyair 1: the old airborne stagger (the control that must fail) */
static bool g_human;
static void cmd_human(int argc, const char **argv, cw_reply *r) { g_human = argc > 1 && atoi(argv[1]); cw_reply_printf(r, "{\"human\":%d}", g_human); }
static void cmd_legacythrow(int argc, const char **argv, cw_reply *r) { extern bool g_legacy_throw; g_legacy_throw = argc > 1 && atoi(argv[1]); cw_reply_printf(r, "{\"legacythrow\":%d}", g_legacy_throw); }
static void cmd_legacyshield(int argc, const char **argv, cw_reply *r) { extern bool g_legacy_shield; g_legacy_shield = argc > 1 && atoi(argv[1]); cw_reply_printf(r, "{\"legacyshield\":%d}", g_legacy_shield); }
static void cmd_bone(int argc, const char **argv, cw_reply *r) {
  extern bool debug_bone(int ei, const char *name, float out[12]);
  float v[12];
  if (argc < 3 || !debug_bone(atoi(argv[1]), argv[2], v)) { cw_reply_error(r, "usage: bone <ent> <name>"); return; }
  cw_reply_printf(r, "{\"p\":[%.3f,%.3f,%.3f],\"x\":[%.2f,%.2f,%.2f],\"y\":[%.2f,%.2f,%.2f],\"z\":[%.2f,%.2f,%.2f]}", v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9], v[10], v[11]);
}
static void cmd_flash(int argc, const char **argv, cw_reply *r) {
  extern bool debug_flash(int ei);
  if (argc > 1 && !strcmp(argv[1], "all")) { /* every creep on the street: a test need not know where they went */
    int n = 0;
    for (int i = 0; i < MAXE; i++) n += debug_flash(MAXP + i);
    cw_reply_printf(r, "{\"flash\":%d}", n);
    return;
  }
  if (argc < 2 || !debug_flash(atoi(argv[1]))) { cw_reply_error(r, "usage: flash <ent, a creep>"); return; }
  cw_reply_printf(r, "{\"flash\":1}");
}
static void cmd_spring(int argc, const char **argv, cw_reply *r) {
  extern bool debug_spring(int ei, const char *name, float out[4], int *def, const char **clip);
  float v[4]; int d; const char *c;
  if (argc < 3 || !debug_spring(atoi(argv[1]), argv[2], v, &d, &c)) { cw_reply_error(r, "usage: spring <ent> Belly"); return; }
  cw_reply_printf(r, "{\"off\":[%.4f,%.4f,%.4f],\"swing\":%.3f,\"def\":%d,\"clip\":\"%s\"}", v[0], v[1], v[2], v[3], d, c);
}
static void cmd_legacygrab(int argc, const char **argv, cw_reply *r) { extern bool g_legacy_grab; g_legacy_grab = argc > 1 && atoi(argv[1]); cw_reply_printf(r, "{\"legacygrab\":%d}", g_legacy_grab); }
/* Read back the weights on the displayed model after the blink mixer. */
static void cmd_expression(int argc, const char **argv, cw_reply *r) {
  int i = argc > 1 ? atoi(argv[1]) : 0;
  if (i < 0 || i >= W.players || !W.p[i].model.id) { cw_reply_error(r, "no such player"); return; }
  const ent *e = &W.p[i];
  t3_object *model = cw_node3d_object(e->model);
  if (!model) { cw_reply_error(r, "missing model"); return; }
  cw_reply_printf(r, "{\"def\":%d,\"tick\":%d,\"clip\":\"%s\",\"effort\":%.4f,\"grin\":%.4f,\"snarl\":%.4f,\"anger\":%.4f}",
    e->def,W.tick,e->clipname ? e->clipname : "",cw_morph_get(model,"effort"),cw_morph_get(model,"grin"),
    cw_morph_get(model,"snarl"),cw_morph_get(model,"anger"));
}
static void cmd_pose(int argc, const char **argv, cw_reply *r) { /* pose <ent 0-3 fighters, 4+ enemies> <clip> [seconds into it]: holds a clip for close-ups */
  extern ent *g_pose_e; extern const char *g_pose_clip; static char clipn[32];
  if (argc < 3) { g_pose_e = NULL; g_pose_clip = NULL; cw_reply_printf(r, "{\"pose\":0}"); return; }
  int i = atoi(argv[1]);
  snprintf(clipn, sizeof clipn, "%s", argv[2]);
  g_pose_e = i < MAXP ? &W.p[i] : &W.e[(i - MAXP) % MAXE]; g_pose_clip = clipn;
  g_pose_e->clipname = NULL; char_play(g_pose_e, clipn, 0.05f);
  if (argc > 3) { cw_anim_player_seek(g_pose_e->anim, atof(argv[3]), true); cw_node_set(g_pose_e->anim, "speed_scale", cw_val_float(0)); }
  cw_reply_printf(r, "{\"pose\":1}");
}
static void cmd_legacyhold(int argc, const char **argv, cw_reply *r) { extern bool g_legacy_hold; g_legacy_hold = argc > 1 && atoi(argv[1]); cw_reply_printf(r, "{\"legacyhold\":%d}", g_legacy_hold); }
static void cmd_legacyfill(int argc, const char **argv, cw_reply *r) { extern bool g_legacy_fill; g_legacy_fill = argc > 1 && atoi(argv[1]); sim_reset(W.players, W.stage); cw_reply_printf(r, "{\"legacyfill\":%d}", g_legacy_fill); }
static void cmd_legacymarker(int argc, const char **argv, cw_reply *r) { extern bool g_legacy_marker; g_legacy_marker = argc > 1 && atoi(argv[1]); cw_reply_printf(r, "{\"legacymarker\":%d}", g_legacy_marker); }
static int knock_tick = -1;
static void cmd_knockat(int argc, const char **argv, cw_reply *r) { knock_tick = argc > 1 ? atoi(argv[1]) : -1; cw_reply_printf(r, "{\"knockat\":%d}", knock_tick); }
static void cmd_hero(int argc, const char **argv, cw_reply *r) { /* hero <seat 0-3> <def>: who a seat plays from the next start (0 Rook, 1 Mika, 2 Jet, 17 Dolly) */
  extern int g_heroes[MAXP];
  if (argc < 3) { cw_reply_error(r, "usage: hero <seat> <def>"); return; }
  g_heroes[atoi(argv[1]) & 3] = atoi(argv[2]);
  cw_reply_printf(r, "{\"seat\":%d,\"def\":%d}", atoi(argv[1]) & 3, atoi(argv[2]));
}
static void cmd_legacymoves(int argc, const char **argv, cw_reply *r) { extern bool g_legacy_moves; g_legacy_moves = argc > 1 && atoi(argv[1]); cw_reply_printf(r, "{\"legacymoves\":%d}", g_legacy_moves); }
static void cmd_botaim(int argc, const char **argv, cw_reply *r) { extern float g_bot_aim; g_bot_aim = argc > 1 ? (float)atof(argv[1]) : 0; cw_reply_printf(r, "{\"botaim\":%g}", g_bot_aim); }
static void cmd_legacylane(int argc, const char **argv, cw_reply *r) { extern bool g_legacy_lane; g_legacy_lane = argc > 1 && atoi(argv[1]); cw_reply_printf(r, "{\"legacylane\":%d}", g_legacy_lane); }
static void cmd_legacybounce(int argc, const char **argv, cw_reply *r) { extern bool g_legacy_bounce; g_legacy_bounce = argc > 1 && atoi(argv[1]); cw_reply_printf(r, "{\"legacybounce\":%d}", g_legacy_bounce); }
static void cmd_legacyband(int argc, const char **argv, cw_reply *r) { extern bool g_legacy_band; g_legacy_band = argc > 1 && atoi(argv[1]); cw_reply_printf(r, "{\"legacyband\":%d}", g_legacy_band); }
static void cmd_spmany(int argc, const char **argv, cw_reply *r) { extern bool g_sp_many; g_sp_many = argc > 1 && atoi(argv[1]); cw_reply_printf(r, "{\"spmany\":%d}", g_sp_many); }
static void cmd_nosets(int argc, const char **argv, cw_reply *r) { extern bool g_no_sets; g_no_sets = argc > 1 && atoi(argv[1]); cw_reply_printf(r, "{\"nosets\":%d}", g_no_sets); }
static void cmd_sptell(int argc, const char **argv, cw_reply *r) { extern int g_sp_tell[2]; if (argc > 1) g_sp_tell[0] = atoi(argv[1]), g_sp_tell[1] = argc > 2 ? atoi(argv[2]) : atoi(argv[1]); cw_reply_printf(r, "{\"sptell\":[%d,%d]}", g_sp_tell[0], g_sp_tell[1]); }
static void cmd_legacyair(int argc, const char **argv, cw_reply *r) { extern bool g_legacy_air; g_legacy_air = argc > 1 && atoi(argv[1]); cw_reply_printf(r, "{\"legacyair\":%d}", g_legacy_air); }
/* bots: walk to the nearest enemy and fight; grab, kick and jump now and then */
static int bot_pick[MAXP] = { -1, -1, -1, -1 };
/* BRAWLER_INJECT (controls for tools/soak.mjs, which must then fail): "stall" the bots stand still, "leak" one attack
   token is lost a few seconds in */
static const char *inject(void) { static const char *v; static bool got; if (!got) { v = getenv("BRAWLER_INJECT"); got = true; } return v ? v : ""; }
static void bot(int i, inputs *in) {
  const ent *e = &W.p[i];
  memset(in, 0, sizeof *in);
  if (g_freeze || !strcmp(inject(), "stall")) return;
  int best = -1;
  float bd = 1e9f;
  for (int k = 0; k < MAXE; k++) {
    const ent *v = &W.e[k];
    if (!v->used || v->st == S_DEAD || v->st == S_DOWN) continue;
    if (!on_screen(v->x, v->z, 0.8f)) continue; /* still coming on */
    float d = (v->x - e->x) * (v->x - e->x) + (v->z - e->z) * (v->z - e->z) * 3;
    for (int j = 0; j < i; j++) if (bot_pick[j] == k) d += 9; /* spread out: another bot already has this one */
    if (d < bd) bd = d, best = k;
  }
  if (best < 0) /* nobody inside the picture: go to the nearest one anyway */
    for (int k = 0; k < MAXE; k++) {
      const ent *v = &W.e[k];
      if (!v->used || v->st == S_DEAD || v->st == S_DOWN || v->x < W.cam_x - 12 || v->x > W.cam_x + 12) continue;
      float d = (v->x - e->x) * (v->x - e->x) + (v->z - e->z) * (v->z - e->z);
      if (d < bd) bd = d, best = k;
    }
  bot_pick[i] = best;
  float tx, tz;
  if (best < 0) { /* nothing to fight: walk on when the wave is clear, else hold the middle of the screen */
    bool clear = true;
    for (int k = 0; k < MAXE; k++) if (W.e[k].used && W.e[k].st != S_DEAD) clear = false;
    tx = (clear ? W.lock_x + 3.0f : W.cam_x - 1.0f) + (float)i * 1.2f;
    tz = -1.2f + (float)i * 1.2f;
  } else {
    const ent *v = &W.e[best];
    float off = DEFS[v->def].boss ? 1.15f : DEFS[v->def].mini ? 1.0f : 0.9f; /* big bodies are held further off (separate_bodies) */
    tx = v->x - (e->x < v->x ? off : -off);
    tz = v->z + ((i & 1) ? 0.3f : -0.3f); /* fighters on one enemy flank it a step apart in depth, not in single file */
    { extern float g_bot_aim; /* botaim: a player who reads the depth off the picture, wrong by up to this much, new each second */
      if (g_bot_aim > 0) { uint32_t h = (uint32_t)(W.tick / 60) * 2654435761u ^ (uint32_t)(i * 40503 + best * 977); h ^= h >> 13; h *= 0x5bd1e995u; h ^= h >> 15; tz = v->z + ((float)(h & 1023) / 511.5f - 1.0f) * g_bot_aim; } }
  }
  float dx = tx - e->x, dz = tz - e->z;
  in->mx = dx > 0.15f ? 1 : dx < -0.15f ? -1 : 0;
  in->mz = dz > 0.12f ? 1 : dz < -0.12f ? -1 : 0;
  extern bool g_legacy_moves;
  if (best >= 0 && !g_legacy_moves) { /* the toolbox: run at a far target (a double tap) and kick into it; stamp on one lying close */
    const ent *v = &W.e[best];
    int ph = (W.tick + i * 13) % 60;
    if (fabsf(dx) > 3.2f && (ph == 0 || ph == 2)) in->mx = 0;
    float fx = (v->x - e->x) * (float)e->face;
    if (e->dash > 6 && fx > 0.9f && fx < 1.7f && fabsf(v->z - e->z) < 0.4f) in->atk = true;
  }
  if (best >= 0 && !g_legacy_moves && e->st == S_IDLE && (W.tick + i * 5) % 20 == 0) {
    for (int k = 0; k < MAXE; k++) { const ent *v = &W.e[k]; float fx = (v->x - e->x) * (float)e->face;
      if (v->used && v->st == S_DOWN && v->hp > 0 && fx > -0.2f && fx < 1.1f && fabsf(v->z - e->z) < 0.6f) { in->atk = true; break; } }
  }
  if (best >= 0) {
    const ent *v = &W.e[best];
    /* standing in place next to it but turned away (no step to turn on): a nudge toward it turns the bot round (four bots
       round a boss at the screen edge stood there back to back for minutes) */
    if (in->mx == 0 && (v->x - e->x) * (float)e->face < -0.1f && fabsf(v->x - e->x) < 2.0f) in->mx = v->x > e->x ? 0.3f : -0.3f;
    float fx = (v->x - e->x) * (float)e->face;
    extern float g_bot_aim;
    bool near = fx > -0.2f && fx < (DEFS[v->def].boss ? 1.45f : DEFS[v->def].mini ? 1.32f : 1.2f) && (v->z - e->z) * (v->z - e->z) < (g_bot_aim > 0 ? 1.0f : 0.3f);
    if (near && (W.tick + i * 7) % 12 == 0) {
      int r = (int)(W.hash ^ (uint32_t)(W.tick * 7 + i)) % 11;
      if (v->def == D_GUARD && (v->x - e->x) * (float)v->face < 0) r = r < 5 ? 1 : r < 7 ? 0 : 3; /* a shield in the way: kick or grab */
      if (r == 0) in->grab = true;
      else if (r == 1) in->kick = true;
      else if (r == 2 && e->hp > e->maxhp * 0.5f) in->special = true;
      else in->atk = true;
    }
    if (e->st == S_GRAB) { in->atk = (W.tick % 14) == 0; in->mx = 0; }
    if (!g_legacy_moves && e->st == S_ATK && e->atk == A_PUNCH2 && !DEFS[v->def].boss && !DEFS[v->def].mini && (W.tick + i) % 3 == 0) in->kick = true, in->atk = false; /* the launcher */
    if (!g_legacy_moves && v->st == S_FALL && v->juggle > 0 && near && W.tick % 5 == 0) in->atk = true; /* juggle it */
    if (e->st == S_IDLE && (W.tick + i * 31) % 233 == 0) in->jump = true;
  }
  { extern int g_sp_tell[2]; /* the set pieces: seen 0.4 s after they are marked (a person's reaction), then got out of */
    const struct setp *sp = &W.sp;
    float ddx = e->x - sp->x, ddz = e->z - sp->z;
    if (sp->kind == 1 && sp->t > 24 && sp->t < g_sp_tell[0] && (ddx / 1.4f) * (ddx / 1.4f) + (ddz / 1.15f) * (ddz / 1.15f) < 1.0f) {
      in->mx = ddx > 0 ? 1 : -1, in->mz = fabsf(ddz) < 0.2f ? 0 : ddz > 0 ? 1 : -1;
      in->atk = in->kick = in->grab = in->special = in->jump = false;
    }
    float ax = (sp->x - e->x) * (sp->vx > 0 ? -1.0f : 1.0f); /* how far ahead of this fighter the barrel is, coming its way */
    if (sp->kind == 2 && sp->t > 24 && fabsf(ddz) < 0.8f && ax > 0.3f) { /* out of the marked lane; still in it with the barrel close: jump */
      in->mz = e->z > LANE_Z - 0.9f ? -1 : e->z < -LANE_Z + 0.9f ? 1 : ddz >= 0 ? 1 : -1;
      in->atk = in->kick = in->grab = in->special = false;
      if (sp->t > g_sp_tell[1] && fabsf(ddz) < 0.55f && ax > 1.0f && ax < 2.0f && e->y < 0.05f) in->jump = true;
    }
  }
  if (W.juke.t > 0 && !(W.juke.mask & (1u << i))) { /* the jukebox ring is coming: jump it when it is close */
    float jx = e->x - JUKE_X, jz = e->z - JUKE_Z, d = sqrtf(jx * jx + jz * jz);
    if (d - W.juke.r < 0.9f && d - W.juke.r > 0.2f && !strcmp(inject(), "")) in->jump = true, in->atk = in->kick = in->grab = in->special = false;
  }
}
#endif

static void init(void *user) {
  (void)user;
  if (!cw_input_load_bindings_asset("input.cfg")) cw_warn("brawler: input.cfg had errors");
  a_left = cw_action_find("left"), a_right = cw_action_find("right"), a_up = cw_action_find("up"), a_down = cw_action_find("down");
  a_atk = cw_action_find("attack"), a_kick = cw_action_find("kick"), a_jump = cw_action_find("jump");
  a_grab = cw_action_find("grab"), a_special = cw_action_find("special");
  cw_shell_init(&(cw_shell_desc){
    .title = "Street Toughs",
    .subtitle = "they are tough and this is a street",
    .max_players = MAXP,
    .shared_screen = true,
    .start = start,
    .sound = shell_sound,
    .screen_changed = shell_screen,
    .prompts_setting = true,
  });
  audio_init();
  extern cw_sound music_make(int);
  {
    enum { RATE = 48000 };
    static float pcm[RATE / 8];
    for (int k = 0; k < 3; k++) {
      double ph = 0;
      float f = k == 0 ? 660 : k == 1 ? 520 : 400;
      for (int i = 0; i < RATE / 8; i++) { ph += 6.2831853 * f / RATE; pcm[i] = (float)sin(ph) * 0.25f * (1.0f - (float)i / (RATE / 8)); }
      cw_sound s = cw_sound_from_pcm(pcm, RATE / 8, 1, RATE, NULL);
      if (k == 0) snd_move = s; else if (k == 1) snd_select = s; else snd_back = s;
    }
  }
  cw_debug_i32("game.ticks", &d_ticks);
  cw_debug_i32("pick.on", &d_pick[0]);           /* the character select is up */
  cw_debug_field("pick.heroes", g_heroes, CW_DBG_I32, MAXP); /* who each seat plays (0 Rook, 1 Mika, 2 Jet, 17 Dolly) */
  cw_debug_field("pick.ready", d_pick_ready, CW_DBG_I32, MAXP);
  cw_debug_i32("pick.left", &d_pick[1]);         /* ticks the countdown has left, 0 none */
  cw_debug_field("seat.absent", d_absent, CW_DBG_I32, MAXP);
  cw_debug_i32("game.crew", &d_crew);             /* fighters the waves are sized for (absent seats raise nothing) */ /* seats that joined but never came in */
  cw_debug_command("sw", "sw pick_wait <0|1>: test switch (the character select waits for every seat for ever); sw dmg <percent>: blows on the fighters do this much of their damage (a harder game); sw old_stage1 <0|1>: the first stage as hard as the rest (the newcomer gate's controls)", cmd_sw);
  cw_debug_field("nc.look", d_look, CW_DBG_F32, NC_LOOK);
  cw_debug_i32("spawn.checked", &d_spawn_checked);
  cw_debug_i32("spawn.bad", &d_spawn_bad);
  cw_debug_i32("spawn.unposed", &d_spawn_unposed);
  rag_debug_fields();
  cw_debug_i32("game.players", &d_players);
  cw_debug_i32("game.stage", &d_stage);
  cw_debug_i32("game.phase", &d_phase);
  cw_debug_i32("game.enemies", &d_enemies);
  cw_debug_i32("game.kills", &d_kills);
  cw_debug_i32("game.wave", &d_wave);
  cw_debug_i32("game.score", &d_score);
  cw_debug_i32("game.tokens", &d_tokens);
  cw_debug_i32("game.token_leak", &d_leak);
  cw_debug_i32("game.boss_hp", &d_boss_hp);
  cw_debug_i32("game.unfair", &d_unfair);       /* hits on a fighter from off camera or from an enemy still walking in: 0 */
  cw_debug_i32("game.still_max", &d_still);     /* longest a waiting enemy stood frozen this stage (ticks) */
  cw_debug_i32("game.frozen", &d_frozen);       /* waiting enemies that stood frozen a full second */
  cw_debug_i32("game.blocks", &d_blocks);       /* blows a guard's shield stopped */
  cw_debug_i32("game.pickups", &d_pickups);
  { extern int g_grabm[3]; cw_debug_field("game.grab", g_grabm, CW_DBG_I32, 3); } /* frames, farthest wrist from its grip mm, closest wrist to the held spine mm */
  { extern int g_held[3]; cw_debug_field("game.held", g_held, CW_DBG_I32, 3); } /* frames a fighter held a prop, worst grip-to-fist mm, degrees its axis turned */
  { extern int g_mirror_z, g_rings; cw_debug_i32("game.mirrorz", &g_mirror_z); cw_debug_i32("game.rings", &g_rings); } /* where the front fill light mirrors on the street (mm, z: out of the picture past 5500); fighters' rings showing */
  { extern int g_markgap; cw_debug_i32("game.markgap", &g_markgap); } /* farthest a player marker was from its loose body's hips, mm */
  { extern int g_comb[2]; cw_debug_field("game.comb", g_comb, CW_DBG_I32, 2); } /* frames mid stroke of Arthur's comb, farthest the wrist was from its place on the hair, mm */
  cw_debug_i32("game.bowled", &d_bowled);
  cw_debug_field("game.moves", W.moves, CW_DBG_I32, 6); /* landed: dash attacks, backfists, launchers, juggle blows, stomps; tenths of health won back */
  cw_debug_i32("game.stopped", &W.stopped);
  cw_debug_field("game.bounce", W.bounce, CW_DBG_I32, 3); /* wall bounces off the picture's edge or a prop, blows landed on a bounced body, props broken by one */
  cw_debug_field("game.setpiece", d_sp, CW_DBG_I32, 5); /* set pieces this stage: dropped or rolled, fighters hit, enemies hit, fighters who got out of the way or jumped it, the one live now */
  cw_debug_field("game.combos", W.combos, CW_DBG_I32, 5); /* finished hit combos of 1, 2, 3-4, 5-7, 8+ */
  cw_debug_field("game.lane", d_lane, CW_DBG_I32, 2); /* fighters' blows thrown with an enemy within 1.5 m along the street this stage, and those that hit nobody */
  { extern int g_shield[5]; cw_debug_field("game.shield", g_shield, CW_DBG_I32, 5); } /* shields dropped, taken up, lowest and highest mm a lying one sat over the street, frames on a prop */       /* enemies knocked over by a thrown body this stage */
  cw_debug_i32("game.overlaps", &d_overlaps);   /* most pairs of standing bodies inside each other on any tick (separate_bodies): 0 */
  cw_debug_i32("game.boss_phase", &d_bphase);   /* highest boss phase reached this stage (0 to 2) */
  cw_debug_i32("game.deaths", &d_deaths);
  cw_debug_i32("game.first_hit", &d_first);     /* ticks from the stage start to the first blow that landed, -1 none */
  cw_debug_i32("game.hits", &d_hits);
  cw_debug_i32("game.nan", &d_nan);
  cw_debug_i32("game.stall_max", &d_stall);
  cw_debug_i32("game.proj", &d_proj);
  cw_debug_i32("game.weapon", &d_weapon);       /* player 1's weapon (0 none, 1 bat, 2 pipe, 3 knife) */
  cw_debug_i32("game.rigs", &d_rigs);           /* live characters with a valid rig node (a new game from the title must keep them) */
  cw_debug_field("game.hp", d_hp, CW_DBG_F32, MAXP);
  extern float g_soles[12];
  cw_debug_field("game.soles", g_soles, CW_DBG_F32, 12);
  cw_debug_field("game.px", d_px, CW_DBG_F32, MAXP);
  cw_debug_field("game.py", d_py, CW_DBG_I32, MAXP);
  cw_debug_i32("game.air_max", &d_air_max);
  cw_debug_i32("game.jumps", &d_jumps);
  cw_debug_field("game.state", d_states, CW_DBG_I32, MAXP);
  cw_debug_field("game.enemy", d_ex, CW_DBG_F32, 32);
  cw_debug_f32("game.cam", &d_cam);
  cw_debug_u32("game.hash", &d_hash);
  cw_debug_field("game.juke", d_juke, CW_DBG_I32, 6);
  cw_debug_field("game.heckler", d_heckler, CW_DBG_I32, 6); /* hecklers spawned, haymakers, haymakers that landed, barges, barges that landed, killed */
  cw_debug_field("game.creep", d_creep, CW_DBG_I32, 6); /* creeps spawned, coat flashes, flashes that landed, light blows he leaned into, health they gave him, killed */
  { extern int g_camjit; cw_debug_i32("game.camjit", &g_camjit); } /* the largest camera shake offset on any frame, mm: 0 */
  cw_debug_i32("game.clones", &d_clones); /* most pairs of one kind of enemy on the street looking the same on any frame: 0 */
  cw_debug_field("fx.blood", d_blood, CW_DBG_I32, 4); /* stains placed, droplet bursts, stains showing, same-shape stains on top of each other (0) */
  cw_debug_field("face.boss", d_face, CW_DBG_F32, 8);
  { extern float g_spring_motion; cw_debug_f32("game.spring", &g_spring_motion); }
#ifdef BRAWLER_AUTOPILOT
  cw_debug_command("stage", "stage <0-3>: jump to a stage", cmd_stage);
  cw_debug_command("cam", "cam <zoom> [dx dz]: camera zoom toward the street", cmd_cam);
  cw_debug_command("players", "players <1-4>: start over with N bots", cmd_players);
  cw_debug_command("wave", "wave <0-4>: jump to a wave of this stage (4 is the boss)", cmd_wave);
  cw_debug_command("item", "item <0-4> [dx dz]: drop an item near player 1", cmd_item);
  { const char *v = getenv("BRAWLER_LOG"); extern bool g_log_frozen; g_log_frozen = v && atoi(v); }
  { const char *v = getenv("BRAWLER_NO_SCREEN_RULE"); extern bool g_no_screen_rule; g_no_screen_rule = v && atoi(v); }
  { const char *v = getenv("BRAWLER_BOTDMG"); extern float g_bot_dmg; if (v) g_bot_dmg = (float)atof(v); }
  { const char *v = getenv("BRAWLER_SEED"); extern uint64_t g_seed_salt; if (v) g_seed_salt = (uint64_t)strtoull(v, NULL, 10); }
  cw_debug_command("spawn", "spawn <3-15> [dx dz]: an enemy near the camera (14: Arthur, 15: the heckler, 16: the creep)", cmd_spawn);
  cw_debug_command("freeze", "freeze <0|1>: enemies and bots hold still", cmd_freeze);
  cw_debug_command("human", "human <0|1>: player 1 takes the pad (the controls gate)", cmd_human);
  cw_debug_command("legacythrow", "legacythrow <0|1>: the old thrown-body test (gate control only)", cmd_legacythrow);
  cw_debug_command("legacyshield", "legacyshield <0|1>: a dropped shield goes where the old box went (gate control only)", cmd_legacyshield);
  cw_debug_command("bone", "bone <ent> <name>: a bone in its model space (0-3 fighters, 4+ enemies)", cmd_bone);
  cw_debug_command("legacygrab", "legacygrab <0|1>: the grab as it was (gate control only)", cmd_legacygrab);
  cw_debug_command("flash", "flash <ent>|all: a creep starts his flash now", cmd_flash);
  cw_debug_command("spring", "spring <ent> Belly: the belly spring's own offset, none of the clip in it (hair and coats: ik <model path>)", cmd_spring);
  cw_debug_command("expression", "expression [seat]: current clip and guard expression weights", cmd_expression);
  cw_debug_command("pose", "pose <ent> <clip> [t]: hold a clip (no args: release)", cmd_pose);
  cw_debug_command("legacyhold", "legacyhold <0|1>: props upright by the hand as they were (gate control only)", cmd_legacyhold);
  cw_debug_command("legacyfill", "legacyfill <0|1>: the front fill light low in front of the near lane (gate control only)", cmd_legacyfill);
  cw_debug_command("legacymarker", "legacymarker <0|1>: the marker over the simulated spot (gate control only)", cmd_legacymarker);
  cw_debug_command("knockat", "knockat <tick>: everyone knocked down at that tick of the run", cmd_knockat);
  cw_debug_command("hero", "hero <seat> <def>: who a seat plays from the next start", cmd_hero);
  cw_debug_command("legacybounce", "legacybounce <0|1>: a body knocked into the picture's edge or a prop stops against it (gate control only)", cmd_legacybounce);
  cw_debug_command("legacyband", "legacyband <0|1>: the crowd may walk enemies off the street's depth band (gate control only)", cmd_legacyband);
  cw_debug_command("spmany", "spmany <0|1>: set pieces every 1.7 s, no cap a wave (the set piece gate)", cmd_spmany);
  cw_debug_command("nosets", "nosets <0|1>: no crane cargo on the docks, no rolling barrels on the roof", cmd_nosets);
  cw_debug_command("sptell", "sptell <cargo> [barrel]: how many ticks the set pieces are marked before they act (84 and 72; the set piece gate's control shortens them)", cmd_sptell);
  cw_debug_command("legacymoves", "legacymoves <0|1>: no dash, backfist, launcher, juggle, stomp or refund (gate control only)", cmd_legacymoves);
  cw_debug_command("botaim", "botaim <m>: the bots misjudge depth by up to m and swing when level along the street", cmd_botaim);
  cw_debug_command("legacylane", "legacylane <0|1>: no lane assist (gate control only)", cmd_legacylane);
  cw_debug_command("legacyair", "legacyair <0|1>: the old airborne stagger (gate control only)", cmd_legacyair);
  cw_debug_command("botdmg", "botdmg <k>: the bots' damage factor (3 default, 1 real)", cmd_botdmg);
  cw_debug_command("hurtat", "hurtat <tick> <enemy|p0> [knock]: a blow on an enemy or player one at that tick", cmd_hurtat);
  cw_debug_command("legacyshake", "legacyshake <0|1>: the old camera shake (gate control only)", cmd_legacyshake);
  cw_debug_command("blood", "blood <dx> <dz> <kind 0-2> [size]: a blood stain near the camera", cmd_blood);
  cw_debug_command("knockdown", "knockdown: knock every fighter and enemy down at once (ragdolls)", cmd_knockdown);
  { const char *np = getenv("BRAWLER_PLAYERS"); cw_shell_start(np ? atoi(np) : 3); } /* BRAWLER_PLAYERS: 1 to 4 bots (native perf runs) */
#endif
}

static void publish(void) {
  d_crew = crew();
  d_lane[0] = W.st.lane_press, d_lane[1] = W.st.lane_miss;
  d_sp[0] = W.sp.fired, d_sp[1] = W.sp.hit_p, d_sp[2] = W.sp.hit_e, d_sp[3] = W.sp.dodges, d_sp[4] = W.sp.kind;
  d_pick[0] = g_pick.on, d_pick[1] = g_pick.on ? g_pick.left : 0;
  for (int i = 0; i < MAXP; i++) d_pick_ready[i] = g_pick.ready[i], d_absent[i] = g_absent[i];
  d_ticks = W.tick, d_players = W.players, d_stage = W.stage, d_phase = W.phase, d_kills = W.kills, d_wave = W.wave;
  d_score = W.total_score, d_tokens = W.tokens_out, d_cam = W.cam_x, d_hash = W.hash;
  int n = 0;
  for (int i = 0; i < MAXE; i++) if (W.e[i].used && W.e[i].st != S_DEAD) n++;
  d_enemies = n;
  d_leak = token_leak(); /* the leak audit: zero always */
  { extern int g_sep_overlaps; if (g_sep_overlaps > d_overlaps) d_overlaps = g_sep_overlaps; }
  d_unfair = W.st.unfair, d_still = W.st.still_max, d_frozen = W.st.frozen, d_blocks = W.st.blocks, d_pickups = W.st.pickups, d_bowled = W.st.bowled, d_bphase = W.st.boss_phase;
  d_deaths = W.st.deaths, d_first = W.st.first_hit, d_hits = W.st.hits, d_nan = W.st.nan, d_stall = W.st.stall_max, d_weapon = W.p[0].weapon;
  d_proj = 0;
  for (int i = 0; i < 8; i++) d_proj += W.proj[i].used;
  d_rigs = 0;
  for (int i = 0; i < MAXP + MAXE; i++) { const ent *e = i < MAXP ? &W.p[i] : &W.e[i - MAXP]; if (e->used && e->root.id && cw_node_valid(e->root)) d_rigs++; }
  { int k = 0; for (int i = 0; i < MAXE && k < 8; i++) if (W.e[i].used) { d_ex[k][0] = W.e[i].x; d_ex[k][1] = W.e[i].z; d_ex[k][2] = (float)W.e[i].st; d_ex[k][3] = (float)W.e[i].token * 100 + (float)W.e[i].cd; k++; } for (; k < 8; k++) memset(d_ex[k], 0, sizeof d_ex[k]); }
  d_heckler[0] = W.heckler.spawned, d_heckler[1] = W.heckler.hay, d_heckler[2] = W.heckler.hay_hits, d_heckler[3] = W.heckler.barge, d_heckler[4] = W.heckler.barge_hits, d_heckler[5] = W.heckler.kills;
  d_creep[0] = W.creep.spawned, d_creep[1] = W.creep.flash, d_creep[2] = W.creep.flash_hits, d_creep[3] = W.creep.shrugged, d_creep[4] = W.creep.healed, d_creep[5] = W.creep.kills;
  { int c = looks_clones(); if (c > d_clones) d_clones = c; }
  fx_blood_stats(d_blood);
  d_juke[0] = W.juke.uses, d_juke[1] = W.juke.hits, d_juke[2] = W.juke.dodges, d_juke[3] = W.juke.on, d_juke[4] = W.juke.t > 0 ? (int)(W.juke.r * 100) : 0;
  d_juke[5] = W.boss_active && W.boss_idx >= 0 && W.e[W.boss_idx].used ? W.e[W.boss_idx].juke : 0;
  { extern float face_weight_of_enemy(int i, int t); for (int t = 0; t < 8; t++) d_face[t] = W.boss_active && W.boss_idx >= 0 && W.e[W.boss_idx].used ? face_weight_of_enemy(W.boss_idx, t) : 0; }
  d_boss_hp = (W.boss_active && W.boss_idx >= 0 && W.e[W.boss_idx].used) ? (int)W.e[W.boss_idx].hp : 0;
  { static int air; for (int i = 0; i < MAXP; i++) d_py[i] = W.p[i].used ? (int)(W.p[i].y * 1000) : 0;
    if (W.p[0].used && W.p[0].y > 0.001f) { if (air == 0) d_jumps++; air++; } else air = 0;
    if (air > d_air_max) d_air_max = air; }
  for (int i = 0; i < MAXP; i++) d_hp[i] = W.p[i].used ? W.p[i].hp : 0, d_px[i] = W.p[i].x, d_states[i] = W.p[i].used ? (int)W.p[i].st : -1;
  { const ent *p = &W.p[0];
    float *o = d_look;
    o[0] = (float)W.phase, o[1] = g_pick.on, o[2] = p->x, o[3] = p->z, o[4] = p->used ? p->hp : 0, o[5] = (float)p->lives, o[6] = p->used ? (float)p->st : -1;
    o[7] = (float)p->face, o[8] = W.go_flash > 0, o[9] = W.cam_x, o[10] = W.boss_active;
    int k = 0;
    for (int i = 0; i < MAXE && k < 8; i++) {
      const ent *e = &W.e[i];
      if (!e->used || e->st == S_DEAD || !on_screen(e->x, e->z, 0)) continue;
      o[11 + k * 3] = e->x, o[12 + k * 3] = e->z, o[13 + k * 3] = (float)e->st, k++;
    }
    for (; k < 8; k++) o[11 + k * 3] = o[12 + k * 3] = 0, o[13 + k * 3] = -1;
    k = 0;
    for (int i = 0; i < MAXITEM && k < 3; i++) {
      const item_t *it = &W.item[i];
      if (!it->used || !on_screen(it->x, it->z, 0)) continue;
      o[35 + k * 3] = it->x, o[36 + k * 3] = it->z, o[37 + k * 3] = (float)it->kind, k++;
    }
    for (; k < 3; k++) o[35 + k * 3] = o[36 + k * 3] = 0, o[37 + k * 3] = -1;
  }
}

static void sim_step(void);
static void fixed_update(void *user, double dt) {
  (void)user, (void)dt;
  if (!cw_shell_update()) return;
  if (g_pick.on) { pick_update(); publish(); return; }
  for (int i = 0; i < W.players && i < MAXP; i++) /* a seat that joined and never came in: a press of attack drops it in */
    if (g_absent[i] && W.phase == PH_PLAY && (cw_action_just_pressed(i, a_atk) || cw_action_just_pressed(i, a_jump))) sim_join_seat(i);
  int turbo = 1;
#ifdef BRAWLER_AUTOPILOT
  { static int tb = -1; if (tb < 0) { const char *v = getenv("BRAWLER_TURBO"); tb = v && atoi(v) > 0 ? atoi(v) : 1; } turbo = tb; } /* soaks: N ticks per frame */
#endif
  for (int k = 0; k < turbo; k++) sim_step();
  publish();
}
#ifdef BRAWLER_AUTOPILOT
/* BRAWLER_BENCH=1: every 120 frames (2: every frame) report CPU mean
   and peak over the window, current draws and triangles, and
   the pipeline's passes (GPU ms / CPU ms; GPU timers need CW_GPU_TIMERS=1) */
static void bench_line(void) {
  static int on = -1, n;
  if (on < 0) { const char *v = getenv("BRAWLER_BENCH"); on = v ? atoi(v) : 0; }
  if (!on) return;
  static double total;
  static float peak;
  cw_render3d_stats rs;
  cw_render3d_get_stats(cw_scene_app_tree(), &rs);
  total += rs.cpu_ms;
  if (rs.cpu_ms > peak) peak = rs.cpu_ms;
  if (++n < (on == 2 ? 1 : 120)) return;
  int alive = 0;
  for (int i = 0; i < MAXE; i++) if (W.e[i].used && W.e[i].st != S_DEAD) alive++;
  const cw_pass_stat *ps;
  int np = cw_pipeline_pass_stats(cw_pipeline_of(cw_scene_app_tree()), &ps);
  fprintf(stderr, "bench draws=%d tris=%d cpu3d_ms=%.2f cpu3d_peak=%.2f enemies=%d stage=%d gpu_total=%.2f", rs.draw_calls, rs.triangles, total / n, peak, alive, W.stage, cw_pipeline_gpu_ms(cw_pipeline_of(cw_scene_app_tree())));
  for (int k = 0; k < np; k++)
    if (ps[k].ran && (ps[k].gpu_ms_avg > 0.02f || ps[k].cpu_ms_avg > 0.1f)) fprintf(stderr, " %s=%.2f/%.2f", ps[k].name, ps[k].gpu_ms_avg, ps[k].cpu_ms_avg);
  total = 0;
  peak = 0;
  n = 0;
  fprintf(stderr, "\n");
}
#endif
static void sim_step(void) {
  run_ticks++;
#ifdef BRAWLER_AUTOPILOT
  if (run_ticks == 600 && !strcmp(inject(), "leak")) W.tokens_out++;
  if (run_ticks == knock_tick) knock_all();
  for (int h = 0; h < nhurts; h++) if (run_ticks == hurts[h].tick) {
    ent *v = hurts[h].idx < 0 ? &W.p[0] : &W.e[hurts[h].idx];
    if (!v->used) continue;
    v->invuln = 0;
    ent_hurt(v, NULL, 10, hurts[h].knock, 0);
  }
#endif
  inputs in[MAXP];
  memset(in, 0, sizeof in);
  for (int i = 0; i < W.players && i < MAXP; i++) {
#ifdef BRAWLER_AUTOPILOT
    if (i == 0 && g_human) {
      in[i].mx = cw_input_axis(i, a_left, a_right);
      in[i].mz = cw_input_axis(i, a_up, a_down);
      in[i].atk = cw_action_just_pressed(i, a_atk), in[i].kick = cw_action_just_pressed(i, a_kick), in[i].jump = cw_action_just_pressed(i, a_jump);
      in[i].grab = cw_action_just_pressed(i, a_grab), in[i].special = cw_action_just_pressed(i, a_special);
    } else bot(i, &in[i]);
#else
    in[i].mx = cw_input_axis(i, a_left, a_right);
    in[i].mz = cw_input_axis(i, a_up, a_down);
    in[i].atk = cw_action_just_pressed(i, a_atk), in[i].kick = cw_action_just_pressed(i, a_kick), in[i].jump = cw_action_just_pressed(i, a_jump);
    in[i].grab = cw_action_just_pressed(i, a_grab), in[i].special = cw_action_just_pressed(i, a_special);
#endif
  }
#ifdef BRAWLER_AUTOPILOT
  { /* BRAWLER_CROWD=N (native perf runs): keep N enemies on the street, a full wave all the time */
    static int crowd_n = -1;
    if (crowd_n < 0) { const char *c = getenv("BRAWLER_CROWD"); crowd_n = c ? atoi(c) : 0; }
    int alive = 0;
    for (int k = 0; k < MAXE; k++) if (W.e[k].used && W.e[k].st != S_DEAD) alive++;
    if (crowd_n && W.phase == PH_PLAY && alive < crowd_n && W.tick % 20 == 0) ent_spawn_enemy((W.tick / 20) % 8 == 7 ? D_HECKLER : D_THUG + (W.tick / 20) % 8, W.cam_x + ((W.tick / 20) & 1 ? 7.5f : -7.5f), (float)((W.tick / 20) % 5) - 2.0f);
  }
#endif
#ifdef BRAWLER_AUTOPILOT
  { static int ka = -1; if (ka < 0) { const char *v = getenv("BRAWLER_KNOCKALL"); ka = v ? atoi(v) : 0; } /* BRAWLER_KNOCKALL=N: everyone down every N ticks (the ragdoll cost) */
    if (ka > 0 && run_ticks % ka == 0 && W.phase == PH_PLAY) knock_all(); }
#endif
  sim_tick(in);
  if (W.juke.on && music_stage != 4 && W.phase == PH_PLAY) play_music(4); /* the jukebox plays Arthur's theme */
  rag_tick(); /* after the rules, before the springs: the ragdolls show what the simulation decided */
  chars_secondary();
  /* the stage is done: the next one, or the end */
  if (W.phase == PH_CLEAR && W.phase_t > 420) { /* (the grade card stays up 7 s) */
    if (W.stage + 1 >= 4) W.phase = PH_WIN, W.phase_t = 0;
    else { sim_reset(W.players, W.stage + 1); play_music(W.stage); }
  }
  if ((W.phase == PH_OVER || W.phase == PH_WIN) && W.phase_t > 420) {
#ifdef BRAWLER_AUTOPILOT
    static int soak = -1;
    if (soak < 0) { const char *v = getenv("BRAWLER_SOAK"); soak = v && atoi(v); }
    if (soak && W.phase == PH_OVER) { /* a continue: the same stage with fresh lives */
      sim_reset(W.players, W.stage);
      for (int i = 0; i < W.players; i++) { W.p[i].lives = 3; W.p[i].hp = W.p[i].maxhp; }
    } else sim_reset(W.players, 0);
    play_music(W.stage);
#else
    cw_shell_to_title();
#endif
  }
#ifdef BRAWLER_AUTOPILOT
  { static int lg = -1; if (lg < 0) { const char *v = getenv("BRAWLER_LOG"); lg = v && atoi(v); }
    if (lg && run_ticks % 3600 == 0) {
      int alive = 0, en = 0;
      for (int i = 0; i < W.players; i++) alive += W.p[i].used && W.p[i].st != S_DEAD;
      for (int i = 0; i < MAXE; i++) en += W.e[i].used && W.e[i].st != S_DEAD;
      cw_info("brawler-status run=%lld stage=%d wave=%d phase=%d enemies=%d alive=%d tokens=%d leak=%d nan=%d stall=%d boss_hp=%d boss_phase=%d unfair=%d still_max=%d rigs=%d %s",
              (long long)run_ticks, W.stage, W.wave, W.phase, en, alive, W.tokens_out, token_leak(), W.st.nan, W.st.stall, d_boss_hp, W.st.boss_phase, W.st.unfair, W.st.still_max, rig_count(), rag_status());
    } }
#endif
}

/* The spawn gate: render runs after this frame's 3D, so each body's root still holds what was just drawn. A body seen for the
 * first time must have been drawn where the simulation has it (spawn.checked bodies, spawn.bad of them elsewhere) and on its
 * animation: its hand one frame later is about where it was (spawn.unposed: it jumped, the first frame was the bind pose). */
static void spawn_check(void) {
  static cw_node seen[MAXP + MAXE];
  static float hand[MAXP + MAXE];
  for (int i = 0; i < MAXP + MAXE; i++) {
    ent *e = i < MAXP ? &W.p[i] : &W.e[i - MAXP];
    if (!e->used || !e->root.id) { seen[i] = (cw_node){ 0 }; continue; }
    if (seen[i].id == e->root.id) {
      if (hand[i] >= 0) {
        float h = char_hand_height(e);
        if (h >= 0 && (h - hand[i]) * (h - hand[i]) > 0.1f * 0.1f) d_spawn_unposed++;
        hand[i] = -1;
      }
      continue;
    }
    seen[i] = e->root;
    hand[i] = char_hand_height(e);
    t3_vec3 p = cw_node3d_position(e->root);
    float dx = p.x - e->x, dy = p.y - e->y, dz = p.z - e->z;
    d_spawn_checked++;
    if (dx * dx + dy * dy + dz * dz > 0.25f) d_spawn_bad++;
  }
}

#ifndef BRAWLER_AUTOPILOT
/* the title's picture: the four fighters side by side under the first street lamp, from the waist up below the menu,
   turned to the camera (the world the warm-up prepared; Start builds the match over it) */
static void title_pose(void) {
  for (int i = 0; i < MAXP; i++) {
    ent *e = &W.p[i];
    if (!e->used) continue;
    static const float TX[MAXP] = { -3.3f, -2.2f, 2.2f, 3.3f }; /* two each side of the menu */
    e->x = 2.0f + TX[i], e->z = (i & 1) ? -0.3f : 0.15f, e->y = 0, e->face = i < 2 ? 1 : -1;
    char_sync(e);
  }
  g_freeze = true;
  { extern float g_freeze_yaw; g_freeze_yaw = 0.35f; }
  for (int i = 0; i < MAXP; i++) if (W.p[i].used) char_sync(&W.p[i]);
  cw_node cam = cw_node_get(cw_node_get(cw_tree_root(cw_scene_app_tree()), "Level"), "Camera");
  cw_node3d_set_position(cam, (t3_vec3){ 2.0f, 2.05f, 6.0f });
  cw_node3d_set_rotation(cam, (t3_vec3){ -0.04f, 0, 0 });
}
#endif
/* Prompts draw the pad's glyphs: the game binds no keys (every wasmcart host maps the keyboard to pad 0 with its own
 * keymap), so a raw key a host still passes (one outside its keymap), or the mouse in play, would leave the engine on a
 * device with no bindings and the glyph would draw nothing. Asked once a frame; the shell's menus keep the mouse. Only this game's
 * own forcing is undone each frame, so a test's forced device stands. */
static void prompts_as_pad(bool in_play) {
  static bool as_pad[4];
  for (int p = 0; p < 4; p++) {
    if (as_pad[p]) cw_prompt_force_device(p, CW_PROMPT_NONE), as_pad[p] = false;
    cw_prompt_device d = cw_prompt_device_of(p);
    if (d == CW_PROMPT_KEYBOARD || (d == CW_PROMPT_MOUSE && in_play)) cw_prompt_force_device(p, CW_PROMPT_PAD), as_pad[p] = true;
  }
}

static void render(void *user, double alpha) {
  (void)user, (void)alpha;
  prompts_as_pad(cw_shell_screen_now() == CW_SHELL_PLAY || cw_shell_screen_now() == CW_SHELL_PAGE);
#ifndef BRAWLER_AUTOPILOT
  if (!cw_loading_active()) {
    if (prep_step >= 0 && !prep_ready && prep_again && cw_shell_screen_now() == CW_SHELL_TITLE) prepare_step();
    if (prep_show) { prep_show = false; title_pose(); } /* the shader phase has seen the rigs: they stand for the title */
  }
#endif
  if (cw_shell_screen_now() == CW_SHELL_PLAY || cw_shell_screen_now() == CW_SHELL_PAUSE) {
    spawn_check();
    for (int i = 0; i < MAXP; i++) if (W.p[i].used) char_sync(&W.p[i]);
    for (int i = 0; i < MAXE; i++) if (W.e[i].used) char_sync(&W.e[i]);
    sim_sync_extras();
#ifdef BRAWLER_AUTOPILOT
    static int nohud = -1; if (nohud < 0) nohud = getenv("BRAWLER_NOHUD") != NULL; /* BRAWLER_NOHUD: no HUD at all (key art) */
    if (!nohud)
#endif
    if (cw_shell_hud_shown()) { if (g_pick.on) ui_pick(); else ui_draw(); } /* not under the shell's menus */
#ifdef BRAWLER_AUTOPILOT
    bench_line();
#endif
  }
  cw_shell_draw();
}

cw_app_desc cw_main(int argc, char **argv) {
  (void)argc, (void)argv;
  cw_scene_register_builtin_types();
  static cw_app_desc app = { .width = 1280, .height = 720, .debug = true, .init = init, .fixed_update = fixed_update, .render = render };
#ifndef BRAWLER_AUTOPILOT
  app.warmup = warmup;
#endif
  cw_project_apply_app(&app);
  app.save = cw_shell_save_region();
  app.save_size = cw_shell_save_region_size();
  return cw_scene_app("main.cwscene", &app);
}
