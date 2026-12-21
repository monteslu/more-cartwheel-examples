/* jetski: wave racing on one water. Shared declarations. */
#ifndef JETSKI_GAME_H
#define JETSKI_GAME_H
#include <stdbool.h>
#include <stdint.h>

#include "cartwheel/math.h"
#include "cartwheel/render2d.h"
#include "cartwheel/scene.h"
#include "cartwheel/terrain.h"
#include "cartwheel/water.h"
#include "three.h"

#define RACERS 6
#define LAPS 3
#define TAU 6.2831853f
#define LEVELS 5
#define RAMP_MAX 14
#define BUOY_MAX 64
#define RAMP_HALF_LEN_N 20.0f /* a rigid structure on piles: tools/make-models.mjs builds these sizes */
#define RAMP_HALF_W_N 9.0f
#define RAMP_BIG_XZ 1.5f    /* a big ramp's model is scaled so */
#define RAMP_BIG_Y 1.92f
#define RAMP_BIG_RISE 7.0f  /* and its top edge stands this much higher */
#define TRICK_T 0.72f       /* a roll or a flip, seconds */
#define STYLE_T 0.6f        /* a hand off the bar on a short hop, seconds */
#define KICK_T 0.8f         /* a kick out in the air, seconds */
#define DIVE_FLOOR 1.0f     /* a diving hull stays this far over the bed */
#define RAMP_SLOPE 0.36f
#define RAMP_FOOT 50.0f     /* how far its piles reach under its top edge */
/* the cast: six riders, each rated 1..5 (accel, top speed, handling, tricks, weight; every rider's ratings add to 15).
 * The human picks one on the title menu and rides in seat 0; the rider who would have had seat 0 takes the picked one's
 * seat. Seat names: "You" for seat 0, the rider's name otherwise */
static const char *const CAST[6] = { "Cruz", "Marlin", "Kestrel", "Tide", "Juno", "Reef" };
typedef struct rider_stats { float accel, top, handling, tricks, weight; } rider_stats;
static const rider_stats RIDER_STATS[6] = { { 3, 3, 3, 3, 3 }, { 2, 5, 2, 3, 3 }, { 5, 2, 4, 2, 2 }, { 2, 4, 2, 2, 5 }, { 3, 2, 3, 5, 2 }, { 4, 2, 5, 2, 2 } };
extern int g_rider;       /* the human's rider, 0..5 */
extern int g_rider_stats; /* sw rider_stats 0: every rider rides the same (3s), the cast gate's control */
static inline int rider_of(int seat) { return seat == 0 ? g_rider : seat == g_rider ? 0 : seat; }
/* two players (the menu's Players row, a championship only): seat 1 is the second pad's, and the screen splits in two */
extern int g_players;
extern int g_mode;
#define PLAYERS (g_mode == 0 ? g_players : 1)
static inline const char *seat_name(int seat) { return PLAYERS == 2 && seat < 2 ? (seat ? "P2" : "P1") : seat == 0 ? "You" : CAST[rider_of(seat)]; }
/* the second seat let go: after a few seconds of no input in a race the computer rides it until that pad presses again */
extern int g_seat_cpu[2];

extern int g_difficulty; /* 0 easy, 1 normal, 2 hard */
enum { MODE_CHAMPIONSHIP, MODE_TIME_TRIAL, MODE_STUNT, MODE_ROAM, MODE_N }; /* stunt and free roam: the human alone, no buoys counted */
#define MODE_ALONE (g_mode != MODE_CHAMPIONSHIP)
extern int g_assist;          /* the menu's Assist: the computer steers while the stick is let go */
extern int32_t g_grid[RACERS];   /* racer i starts in slot g_grid[i]: a championship lines up by the last finish */
/* the craft every racer rides, chosen from the menu: a sit-down runabout, or a stand-up (a narrow, light hull the rider
 * stands on, on a tray behind a hinged handlepole). internal-cartwheel/findings/jetski-standup.md has the real ones */
enum { CRAFT_SIT, CRAFT_STAND };
extern int g_craft;
typedef struct hull_def {
  float base_top, meter_top, thrust; /* top speed at an empty meter and per arrow (m/s); the pump's push */
  float steer_k;                      /* how fast the bars follow the stick (per second) */
  float turn0, turn_v, turn_lean;     /* yaw rate: at rest, lost per m/s, gained leaning back (rad/s) */
  float roll0, roll_v;                /* the lean into a carve: per unit of stick, and per m/s on top */
  float grip;                         /* sideways grip, times the sit-down's */
  float slide_v, slide_t;             /* a slide this fast (m/s) for this long (s) throws the rider */
  float spill_err;                    /* a landing this far out of line throws the rider */
  float trick_t;                      /* a roll, a flip or a spin, seconds */
  float plane_v;                      /* up on the plane from about this speed (m/s) */
  float sink_rest;                    /* off the plane the hull sits this much lower (m) */
} hull_def;
extern const hull_def HULLS[2];
#define HULL (&HULLS[g_craft])
/* a trick's kind: in the air 1 barrel roll, 2 back flip, 3 front flip (sit-down), 4 flat spin (stand-up) */
#define SUB_T 1.0f    /* a submarine: seconds under */
#define POLE_T 1.4f   /* a pole stand: seconds up on the hood */

enum { RACE_ATTRACT, RACE_GRID, RACE_ON, RACE_DONE };

/* a course: what tools/make-course.mjs generates from courses/<id>.mjs (src/courses/) */
typedef struct course_scatter { const char *model, *far_model, *map; float density, smin, smax, range; int seed; bool sink; float tilt; } course_scatter;
typedef struct course_def {
  const char *id, *name;
  int quads;
  float spacing, minh, maxh, len;
  int track_n; const float (*track)[4];
  int buoy_n; const float (*buoys)[4];
  int ramp_n; const float (*ramps)[6]; float ramp_top;
  int scatter_n; const course_scatter *scatter;
  int model_n; const char *const *models; int placed_n; const float (*placed)[8]; /* model, x, z, yaw, scale, solid half length, half width, floats */
  int prop_n; const char *const (*props)[3];
  int layer_n; const char *layer[8]; float layer_uv[8];
  const char *heights, *control, *mask; int mask_n, map_n;
  const char *sky, *landmark; float landmark_at[3];
  float start[4];
  float waves[4][5], swell[2], tide[2];
  float sun_disc, rain; /* rain: 0 none, 1 a squall with lightning */
  float side_detile;    /* cliffs hide the rock layer's repeat: not a course prop, setting the node's property rebuilds the land */
  /* kind 1: an arch over a cut, shut while the tide stands high: see hook_craft */
  struct { int kind; float current, x, z, dirx, dirz, half_w, half_len, lintel, s_in, s_out; const char *model; } hook;
} course_def;
extern const course_def *const COURSES[LEVELS];
#define DEF (COURSES[G.level])
#define TRACK (DEF->track)
#define TRACK_N (DEF->track_n)
#define BUOYS (DEF->buoys)
#define BUOY_N (DEF->buoy_n)
#define COURSE_LEN (DEF->len)
#define RAMPS (DEF->ramp_n)
#define START_X (DEF->start[0])
#define START_Z (DEF->start[1])
#define START_DX (DEF->start[2])
#define START_DZ (DEF->start[3])

typedef struct craft_input {
  float steer, lean; /* -1..1; lean > 0: pulled back */
  float throttle;
  bool trick;
} craft_input;

typedef struct craft {
  float x, y, z, vx, vy, vz;
  float yaw, pitch, roll, pr, rr; /* pr, rr: pitch and roll rates */
  float lean, steer, load;        /* smoothed lean; smoothed steer; compression of the rider's legs (m/s of landing) */
  float px, py, pz, pyaw, ppitch, proll; /* last tick, for drawing between ticks */
  float wet, speed, surf;         /* share of hull in the water; horizontal speed; water height under the craft */
  float top;                      /* top speed now */
  bool air, big_splash;
  float air_time, air_rise, rebound;
  int trick_kind, last_trick;     /* 0 none, 1 barrel roll, 2 back flip */
  float trick_t, trick_dir;
  int meter;                      /* 0..5 */
  int next_buoy;
  int track_i;                    /* nearest track sample */
  int lap;                        /* laps done */
  float dist;                     /* metres of race done */
  float finish;                   /* seconds, when done */
  int place, misses, tricks, passes;
  float flash_ok, flash_miss, boost, grounded, kick;
  float skill;                    /* computer racers */
  float stock;                    /* turbos in hand, 0..3 */
  float turbo_t, turbo_hold;      /* the shove now, then the raised ceiling after it */
  float bog_t;                    /* an over-revved start: seconds of the pump cavitating, thrust cut */
  int turbos;                     /* fired */
  int streak;                     /* clean passes in a row */
  float draft_t;                  /* seconds in a rival's slipstream */
  int shown_place, want_place, place_ticks; /* the place a person is told: only once it has held */
  int place_changes;              /* held changes of place */
  int slow3_ticks, slow_max;      /* under 3 m/s, throttle or not */
  craft_input in;
  bool human;
  bool bump;                      /* hit something this tick */
  bool crashed;                   /* hit something square, hard */
  int ram_cool;                   /* ticks before another hit from a rival counts */
  bool on_ramp;                   /* on a ramp's deck this tick */
  bool hook_passed;               /* through the hook's far side, until it comes round again */
  bool trick_held;                /* the trick button last tick */
  bool in_turbo;                  /* the turbo button pressed this tick */
  bool in_kick;                   /* the kick button pressed this tick */
  bool leg_paid;
  float legout, leg_side;         /* a kick out: seconds left, which side */
  int kicks, dives, big_ramps;
  float dive_t, dive_len, dive_depth, dive_entry, dive_max, dive_under; /* under the water after piercing it */
  bool wake_on;                   /* over a tanker's wake */
  bool big_slide;                 /* the slide that threw the rider */
  int wake_hit;                   /* riding over a rival's wake */
  int beached;                    /* ticks on land */
  int escapes;                    /* times it got back to the water under way */
  float spill;                    /* seconds left of a spill: the rider is off and climbing back on */
  int spills;
  float radius;                   /* the path's turn radius, smoothed (m) */
  float heading;                  /* the direction of travel */
  float land_keep;                /* share of its speed the last landing kept */
  float slip;                     /* sideways speed through the water */
  float slide_t;                  /* seconds in a hard slide */
  float out_t;                    /* seconds out of the course area */
  int dq;                         /* 1 too many misses, 2 left the course */
  int ok_tick;                    /* passed a buoy this tick: which, plus one */
  int shortcuts;                  /* times through the hook's short way */
  int shut_hits;                  /* times it ran into the hook while it was shut */
  float flash_short;
  float current;                  /* how fast the water under it runs */
  float sink_max;                 /* deepest the hull's centre has been under the surface (m) */
  int ramps;                      /* ramps taken */
  int wall_hits;                  /* times it ran into a ramp's side */
  int slow_ticks;
  float air_max;                  /* longest time in the air (s) */
  float style, style_side;        /* a hand off the bar: seconds left, which hand */
  int trick_wipes;                /* came down mid-trick */
  int styles;                     /* style moves: trick presses on hops too short for a trick */
  /* the stand-up's own */
  float plane;                    /* 0 off the plane (low in the water), 1 up on it */
  float plane_at;                 /* G.clock it first came up on the plane in this race (0: not yet) */
  float trick_yaw;                /* the heading a flat spin started from */
  float pole_t;                   /* a pole stand: seconds left */
  float wobble;                   /* the balance a stand-up rider keeps at a crawl: radians of roll now */
  bool kick_held;
  bool sub;                       /* this dive is a submarine, asked for on the water */
  int subs, spins, supers, poles; /* stand-up tricks done */
} craft;

/* what happened to the human this tick: the HUD, the sounds, the rumble and the bursts all read this list, each from its own place in it */
enum { EV_PASS, EV_TOP, EV_TRICK, EV_LAND, EV_MISS, EV_GAIN, EV_LOSE, EV_LAP, EV_FINAL, EV_WALL, EV_CRASH, EV_CHARGE, EV_TURBO, EV_ROCKET, EV_TURBO_LOST, EV_WAVES, EV_COMBO, EV_BOG, EV_SHAVE, EV_STREAK, EV_DRAFT, EV_HOOP, EV_KINDS };
typedef struct game_event { int kind; int a; float x, z; int quiet; int seat; } game_event; /* seat: whose it was (sim.c g_ev_seat) */ /* quiet: the same mistake again soon after, answered softly or not at all (weather.c nag_quiet) */
#define EV_RING 64
void ev_push(int kind, int a, float x, float z);
extern int g_ev_seat; /* the seat ev_push files an event under: the racer being worked on, 0 outside them */
extern game_event g_ev[EV_RING];
extern unsigned g_ev_n;
extern int g_ev_on;                /* ev_on 0: nothing answers, the feedback gate's control */
extern int g_fb[EV_KINDS][4];      /* how each kind was answered: popups, sounds, rumbles, bursts */
extern int g_turbo_on;             /* turbo_on 0: the turbo gate's control */
extern int g_autosteer;            /* autosteer 1: the computer steers the human seat, the pad keeps its trick button */
#define ROCKET_WINDOW 0.6f /* the throttle down in the last this many seconds of the countdown and held: a rocket start */
#define REV_OVER 1.1f      /* held longer than this at the green light: over-revved, the pump bogs (the rev gauge's red) */
#define REV_SCALE 1.6f     /* the rev gauge's full sweep, seconds held */
#define BOG_TIME 0.8f      /* seconds an over-revved start cavitates */
extern int g_rev_bog;              /* rev_bog 0: no bog-down on an over-revved start, the start gate's control */
#define FINISH_HOLD 4.5f   /* seconds of the finish before the results, or 3 once every rival is in */
extern float g_finish_hold;        /* debug: finish_hold 0, the results at once (the finish gate control) */
extern int g_trick_guard;          /* trick_guard 0: a trick on any hop, the trick gate's control */
extern float g_pack;               /* pack 0.25: the old small pull on rivals and none on the human, the pack gate's control */
typedef struct game {
  int state;
  int level;
  float clock;      /* seconds since the race began (negative: countdown) */
  float swell;      /* 0 calm .. 1 full: grows lap to lap */
  float tide;       /* the rest level, metres */
  int order[RACERS];
  uint32_t tick;
  cw_node water, camera, sun, sky, clouds, sun_node;
  cw_terrain *land;
  double wt;        /* the waves' time this tick */
  double wt_extra;  /* sim checks that run many ticks a frame */
  craft c[RACERS];
  float cam[3], cam_prev[3], look[3], look_prev[3], cam_fov, cam_fov_prev;
  float cam_roll, cam_roll_prev; /* the chase camera leaning into a carve, radians: smooth, never noise */
  float cam_orbit;  /* the attract loop's cut timer */
  int cam_mode;
  float ramp_x[RAMP_MAX], ramp_z[RAMP_MAX], ramp_yaw[RAMP_MAX], ramp_ta[RAMP_MAX]; /* place; and this tick: height, tilt along and across */
  int32_t miss_at[BUOY_MAX]; /* computer riders' misses, per buoy */
  float flash;     /* lightning now, 0..1 (the sim's clock picks when: the same on every host) */
  float tanker[3]; /* x, z, how far along its way */
  int32_t tanker_hits, wake_rides;
  int32_t ai_stuck; /* the most ticks in a row any computer rider has spent under 2 m/s */
  int32_t ai_ramps, ai_big_ramps, ai_spills, ai_misses, ai_passes, ai_walls; /* all the computer riders so far */
  int32_t ramp_points, ramp_gap_points;      /* points measured around the ramps; of them, a pile's foot over the water */
  int32_t ramp_dry_entry, ramp_swamped;      /* ticks the deck's low end stood clear of the water; ticks the water reached over the top */
  float ramp_gap_max, ramp_entry_min, ramp_lip_min, ramp_foot_ground_max; /* worst of each, metres */
  int32_t cam_under; /* ticks the chase camera spent under the surface */
  int32_t attract_under, attract_land, attract_blocked, attract_hidden; /* ticks the attract camera was under water, in land, had land in its view of the craft, or a crest over the hull */
  float rocket_at2; /* the same for the second player */
  float rocket_at;  /* the clock when the human's throttle went down on the grid and stayed down; positive: not down */
  int32_t rocket;   /* the human got a rocket start */
  int32_t bog;      /* the human over-revved on the grid and bogged at the green light */
  float fin_t;      /* seconds since the human crossed the line: the finish is shown before the results */
  float done_after; /* fin_t when the results came up */
  int32_t real_finishes; /* rivals over the line under their own power before the results, not given a time by their pace */
  uint32_t sim_hash;
} game;
extern game G;

/* sim.c */
extern float g_swell_hold, g_tide_hold, g_ramp_lift, g_current;
extern int g_ai_ramps;    /* debug: ai_ramps 0, no computer rider goes for a ramp: the control for what ramps cost them */
extern int g_ramp_seesaw; /* debug: ramp_seesaw 1, the jump gate's control: decks that tip with the swell */
void sim_hook_start(float back);
extern int g_ride_top;
void sim_reset(int state);
bool buoy_on(int b);      /* difficulty: how many of the course's buoys count */
bool racer_on(int i);     /* a time trial is the human alone */
bool hook_open(void);     /* the course's hook lets a rider through now */
void sim_tick(float dt);
float ground_at(float x, float z);
void track_at(float s, float *x, float *z, float *dx, float *dz);
float ramp_hl(int r), ramp_hw(int r), ramp_slope(int r), ramp_top_at(int r);
float ramp_deck(int r, float a); /* the deck's height at a metres along it from its middle */
bool ramp_over(float x, float z, float *deck); /* over a ramp's deck: its height there */
void sim_ramp_start(int r, float back, float aside); /* the human lined up with a ramp, at speed */
/* view.c */
extern int g_attract_clear;
extern float g_fov_span, g_cam_roll_max; /* debug: fov_span, cam_roll */
void view_init(void);
int view_init_step(bool again); /* view_init a part a call (the warm-up; again: a test's one-frame warm-up): 1 done, 0 a part made, -1 waiting */
void view_sync(double alpha);
/* radio.c: the race radio (crew chief news, rivals' calls), its volume, the music duck under it, its subtitles */
void radio_init(void);
void radio_tick(float dt);
void radio_race_reset(void);
void radio_volume(float v);
float radio_duck(void);
void radio_draw(cw_font f);
extern int g_radio_vol;
void view_repaint(void);          /* seats painted in their riders' colours again (the human picked a rider) */
const float *view_team(int i);     /* a racer's colours: deck rgb, vest rgb */
void life_course_apply(cw_node root); /* life.c: fish and gulls placed for the course */
void life_reset(void);
float life_track_s(int k);
bool life_here(int k, float ahead);
void life_tick(float dt);
void life_sync(double wt);
void view_course_apply(void);    /* G.level changed: land, sea, sky and marks for that course */
void view_tick(float dt);
extern bool g_peek_on;  /* debug: peek holds the camera, for the grounding sweep */
extern float g_peek[6];
/* rider.c */
extern float rider_torso[RACERS];
extern float rider_foot_side[RACERS]; /* how far out to the side the further foot is, metres from the craft's middle */
extern int32_t ride_view[2];
extern t3_vec3 rider_eye[RACERS];
extern float rider_pole[RACERS], rider_scale[RACERS][2], rider_foot_gap[RACERS], rider_hands_gap[RACERS], rider_stand[RACERS], g_stand_hips;
extern float rider_pts[RACERS][6][3], g_pose[8], g_screen[7]; /* the stand-up pose gate's measures (rider.c, view.c) */
extern int g_stand_old;
/* what the player's craft did in its latest flight, kept by the game so a check steps a whole ride in one request and
 * reads the measures once (debug fields fly.*): a flight starts on the first tick it has been in the air over 0.05 s
 * and is more than 1.5 m over the water, and its measures run until the next one starts */
typedef struct fly_probe {
  int32_t tick;              /* G.tick the flight started on (0: none yet) */
  int32_t flights;           /* flights started */
  float low;                 /* lowest the hull's middle has been against the surface since (m; under it is negative) */
  float foot;                /* furthest out to the side a foot has been since (m) */
  float turn_pitch, turn_roll; /* the turn of the first trick: from the tick its button went down to the tick it counted (rad) */
  int32_t turning;           /* 0 no trick yet, 1 turning, 2 counted */
  int32_t tricks0;           /* the craft's tricks when the flight started */
  int32_t down_ticks;        /* ticks in a row back on top of the water (not in the air, not under after a dive) */
  int32_t land_tick;         /* G.tick it first came down (0: still up) */
  float last_pitch, last_roll;
} fly_probe;
extern fly_probe g_fly;
void fly_probe_tick(void);
void rider_init(void);
void rider_pose(int i, const craft *c, float alpha);
void rider_bind(int i, t3_object *rider);
/* fx.c */
void fx_init(cw_node parent);
void fx_tick(float dt);
/* menu.c */
void menu_init(void);
void menu_tick(float dt);
void menu_draw(void);
bool menu_blocks_sim(void);
bool menu_active(void);
void menu_off(void);
void menu_course(int level); /* debug and tests: that course now */
void menu_debug(void);
float menu_best_time(void); /* this course's best time trial, 0: none */
/* sim.c */
void sim_place(float s);
/* hud.c */
extern int g_cam_cut, g_cam_drawn_under;
extern int g_fair, g_land_hist[21], g_dive_on;
extern int g_hud_label_old, g_hud_label_hits, g_hud_words_n, g_hud_pop_n, g_hud_pop_keep;
extern int g_hud_pops, g_hud_pop_tick; /* words put up on the race screen, and the G.tick of the latest */
extern float g_hud_label[4];
void hud_race_reset(void);
extern float g_ram_last[3];
extern int g_ram_on, g_ram_hits, g_ram_wipes, g_ram_setup;
void sim_ram_setup(int kind);
extern int g_old_crash, g_dist_step, g_place_hold, g_hold_ticks, g_raw_flips, g_near_n;
extern float g_near, g_near_sum;
void sim_ramp_side(int r, float across);
extern int g_buoy_style, g_no_dq, g_try_ramp, g_try_res, g_try_hit, g_try_prev, g_try_missed;
void sim_ramp_try(int r, float aside, float look, const float *at);
float mark_size(void);
extern int g_hud_ptr_mode;      /* the next buoy's mark on screen just now: 0 none, 1 over the buoy, 2 at the screen's edge */
extern float g_hud_ptr[2], g_hud_buoy[4]; /* where it is drawn; where the buoy's top falls on screen, 1 if it is in front of the camera, the waterline's row */
extern int g_hud_mark, g_buoy_hide, g_freeze; /* the distance gate's picture pairs: no HUD mark, no buoys, the world held still */
extern int g_hud_wrong;
extern int g_map_on, g_map_skew;
extern float g_map_scale, g_map_rect[4], g_map_dots[RACERS * 2], g_map_next[2]; /* the minimap's rectangle, every racer's dot, the next buoy's, for its gate */
void hud_init(void);
void hud_draw(void);
/* audio.c */
void audio_init(void);
void audio_init_sounds(void); /* audio_init's effects alone (the warm-up's first part of it) */
void audio_tick(float dt);
/* weather.c: the day's weather (it sets the sea, the wind, the water level and the look), the routes it opens and shuts,
 * the shoals it shows, the course's big water event, stunt scoring and the championship's forecast */
enum { WX_CALM, WX_CHOPPY, WX_STORM, WX_N };
extern const char *const WX_NAMES[WX_N];
int wx_now(void);                  /* this race's weather */
int wx_usual(int level);           /* the weather a course was made in */
void wx_set_race(int w);           /* -1: the course's usual */
float wx_wave_k(int i);            /* amplitude of wave i against the course as made */
float wx_steep_k(int i);           /* its steepness, held down while an event's waves are up */
float wx_surge(void);              /* metres the mean level stands over the course as made */
bool wx_rain(void);
void wx_wind(float *x, float *z);  /* m/s */
void wx_mask_base(const float *mask, int n);
void wx_course_apply(void);        /* a course loaded: its shoals, its route's models */
void wx_race_reset(void);
void wx_tick(float dt);            /* from sim_tick, after the racers */
void wx_look_tick(void);           /* from view_sync: the look follows the weather */
void wx_ai(craft *c, int idx, float *ax, float *az);
void wx_craft(craft *c);           /* from craft_tick: shoals, the route's gate or ramp */
bool wx_in_route(const craft *c);  /* inside an open route: not out of the course */
bool wx_route_open(void);
const char *wx_route_line(void);   /* what the course card says of the route today */
float wx_event_at(float x, float z); /* the event's waves here now, 0..1 */
float wx_pace(void);               /* the rivals' pace: the championship ramps it day by day */
extern int g_wx_force, g_route_force, g_event_on, g_nag_on, g_turbo_risk, g_spill_old, g_cup_day;
extern float g_event_amp;
typedef struct wx_probe { float wave_max, wave_min, sea_hs; int32_t route_through, route_shut_hits, ai_route, ai_shut_hits, shoal_hits, ai_shoal_hits, rocks_solid, rocks; int32_t event_on, event_hits, event_tick; float event_c, event_surf[RACERS]; float route[4]; } wx_probe;
extern wx_probe g_wx;
/* stunt mode */
typedef struct stunt_state { int32_t score, pending, chain, best_chain, combos, tricks, banks, lost; float mult, window, lost_t, bank_t; int32_t last_bank; } stunt_state;
extern stunt_state g_stunt;
#define STUNT_TIME 120.0f
void sim_solid_circle(craft *c, float x, float z, float r);
void sim_craft_hit(craft *c, float nx, float nz);
void sim_shortcut(craft *c, float s_out);
int menu_unlocked(int level);
const char *wx_event_line(void);
void wx_debug(void);
void wx_minimap_draw(float rx, float ry, float rw, float rh, float minx, float minz, float sc, float ox, float oy, float u);
extern float g_wx_dome[3], g_wx_sun;
extern int g_wx_look_key;
void view_props_reset(void);
#define SPLIT (PLAYERS == 2 && G.state != RACE_ATTRACT && !g_podium_on)
void view_race_reset(void);
cw_node view_camera(int seat); /* the camera that seat's view is drawn from */
/* podium.c: the podium after a championship race (the first three parked on a judges' pier, the camera round its front) */
extern int g_podium_on, g_podium_use;
extern float g_podium_lift;
void podium_init(cw_node parent);
bool podium_begin(void);
void podium_end(void);
bool podium_shows(int i);
void podium_tick(void);
bool podium_camera(float dt);
void podium_measure(float (*hull_low)(int));
void podium_draw(cw_font big, cw_font small, float w, float h);
#endif
