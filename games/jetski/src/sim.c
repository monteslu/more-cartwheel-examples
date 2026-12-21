/* The race: craft on the water. Everything here runs on the fixed tick with cw_ arithmetic and cw_water_sample_at: the
 * same bits on every host, and the height a craft rides is the height the surface is drawn at.
 *
 * The hull is four probes on the water's surface. A spring and damper hold the craft to it, so a crest throws it up and
 * the surface falling away faster than gravity leaves it in the air: there is no jump code. Faces shove it downhill.
 * Lean turns it; a thrust and a drag set its speed, and buoys raise the speed the drag allows. */
#include <math.h>
#include <stdlib.h>
#include <string.h>

#include "cartwheel/debug.h"
#include "cartwheel/input.h"
#include "cartwheel/platform.h"
#include "cartwheel/quality.h"
#include "game.h"

#define G_ACC 9.81f
#define SPRING 46.0f     /* per second squared, per metre under */
#define DAMP 9.5f
/* the two craft (game.h hull_def). The sit-down's numbers are the game's first craft, unchanged; the stand-up's come from
 * the real ones (internal-cartwheel/findings/jetski-standup.md): a lower top speed, a quicker pump for its weight, bars that
 * answer at once, a far tighter turn carved by leaning, a slide or a landing out of line throws its rider sooner, tricks
 * turn faster, and it sits low and wobbles until it is up on the plane */
const hull_def HULLS[2] = {
  { .base_top = 21.5f, .meter_top = 1.55f, .thrust = 11.0f, .steer_k = 9.0f, .turn0 = 1.45f, .turn_v = 0.03f, .turn_lean = 0.85f, .roll0 = 0.2f, .roll_v = 0.009f,
    .grip = 1.0f, .slide_v = 8.5f, .slide_t = 0.9f, .spill_err = 2.1f, .trick_t = 0.72f, .plane_v = 8.0f, .sink_rest = 0.175f },
  { .base_top = 18.8f, .meter_top = 1.4f, .thrust = 12.5f, .steer_k = 11.0f, .turn0 = 1.6f, .turn_v = 0.03f, .turn_lean = 1.5f, .roll0 = 0.3f, .roll_v = 0.013f,
    .grip = 1.5f, .slide_v = 7.2f, .slide_t = 0.55f, .spill_err = 1.7f, .trick_t = 0.58f, .plane_v = 11.5f, .sink_rest = 0.1f },
};
int g_craft = CRAFT_SIT;
float g_ride[4];
float g_hull_hi = -1e9f, g_hull_lo = 1e9f;
int32_t g_hull_ticks;

game G;
#define MAX_SINK 0.32f   /* metres of the hull's centre under the surface */
int g_ride_top = 1;  /* debug: 0 is the control, a hull held by the spring alone */
float g_ramp_lift; /* debug: ramp_lift <metres>, the must-fail control for the ramps' gap count */
int g_no_dq;
game_event g_ev[EV_RING];
unsigned g_ev_n;
int g_ev_on = 1, g_turbo_on = 1, g_fb[EV_KINDS][4];
int g_verbs = 1;
int g_assist;            /* the menu's Assist: 1 the computer steers while the stick is let go */
int32_t g_assist_ticks;  /* ticks it steered this race */
int32_t g_verb_n[3]; /* close shaves and streak bonuses the human took, slipstreams any racer took, this race */
int g_rev_bog = 1;
/* the human's weave: times the yaw rate changed sign at over 0.08 rad/s (a sway, not noise), and the fastest it turned */
int32_t g_yaw_flips;
int g_deep = 1;
/* The sit-down floats on its own model. Its waterline is y = 0 in craft.glb (its flat bottom at -0.2, tools/make-craft.py), but the
 * spring settles the craft origin 0.21 m under the surface plus the off-plane sink (the stand-up's frame, whose keel sits
 * at +0.16): the footwells ran 10 cm under the water at full speed and the rider's boots in it at rest. The spring now
 * floats the sit-down SIT_LIFT higher: on the plane the water runs along its chines, at rest it sits 6 cm over its waterline
 * mark. Ramps and sand already rest its keel on them (c->y = surface + 0.22). sw sit_lift 0: the old float (the draft
 * gate's control) */
#define SIT_LIFT 0.31f
int g_sit_lift = 1;
float g_keel[1]; /* the human's water height over its craft's origin (in the model's frame: 0 is the sit-down's waterline mark), eased like g_draft (the draft gate) */
float sit_lift(void) { return g_craft != CRAFT_STAND && g_sit_lift ? SIT_LIFT : 0.0f; }
/* the grid: racer i starts in slot g_grid[i] (0 the front). A championship's next race lines up by the last one's finish
 * (menu.c); any other race by seat. sw grid_order 0: always by seat, the gate's control */
int32_t g_grid[RACERS] = { 0, 1, 2, 3, 4, 5 };
int g_grid_on = 1;
float g_drafts[RACERS], g_ai_draft_max; /* each seat's draft; the deepest a computer rider under 4 m/s has sat */
float g_draft; /* the human hull's middle under the surface, metres, eased over about half a second (the deep-water gate) */
float g_yaw_rate_max;
float g_pack = 1;
float g_ram_last[3];
int g_dive_on = 1;
int g_ram_on = 1, g_ram_hits, g_ram_wipes, g_ram_setup;
#define RAM_MIN 12.0f   /* closing speed along the line of contact under which nobody goes down */
#define RAM_FULL 22.0f
int g_old_crash, g_dist_step, g_place_hold = 45, g_hold_ticks, g_raw_flips, g_near_n;
float g_near, g_near_sum;
/* the same mistake again within 8 s is answered softly, and from the third on not at all: the player knows already (nag 0: every one in full, the control) */
int g_nag_on = 1;
static int nag_quiet(int kind) {
  static uint32_t last[EV_KINDS];
  static int rep[EV_KINDS];
  if (kind != EV_MISS && kind != EV_WALL && kind != EV_CRASH && kind != EV_TURBO_LOST) return 0;
  bool again = last[kind] != 0 && G.tick - last[kind] < 480u;
  last[kind] = G.tick ? G.tick : 1;
  rep[kind] = again ? rep[kind] + 1 : 0;
  return g_nag_on ? rep[kind] : 0;
}
int g_ev_seat;
float g_stuck_at[8]; /* where the longest stuck computer rider was: x, z, seat, track sample */
int g_ai_rated = 1, g_ai_deep_turn = 1, g_ram_even;
int g_players = 1, g_seat_cpu[2];
void ev_push(int kind, int a, float x, float z) { int q = nag_quiet(kind); game_event *e = &g_ev[g_ev_n++ % EV_RING]; e->kind = kind, e->a = a, e->x = x, e->z = z, e->quiet = q, e->seat = g_ev_seat; }
int g_autosteer;
/* the human seat driven by the computer (the autopilot build, sw autosteer 1, the attract loop): it rides as it
   always did: the player's own rider (ratings, deep water, slipstream) and the over-rev bog of a throttle held from the
   first beat are for a player at the pad, so the computer in that seat races the field as before */
static bool seat_driven(void) {
#ifdef JETSKI_AUTOPILOT
  return true;
#else
  return g_autosteer || G.state == RACE_ATTRACT;
#endif
}
float g_finish_hold = FINISH_HOLD;
float g_finish_times[RACERS]; /* every racer's time when the results came up */
int g_trick_guard = 1; /* trick_guard 0: a press on any hop starts a trick, the trick gate's control */
int g_air_control = 1; /* sw air_control 0: yaw only and no rebound */
int g_fair = 1; /* fair 0: every hop off the sea priced as a deliberate landing, the gate's control */
int g_land_hist[21]; /* the human seat's landings by the share of speed kept, in twentieths */
/* ramp_try: can a rider, by the craft's real handling, go from the buoy before a ramp over it and past the next buoy right? (tests/jetski-ramp-reach.mjs) */
int g_try_ramp = -1, g_try_res;
float g_try_look = 30;
static int try_r0, try_m0, try_p0, try_t0;
int g_try_hit, g_try_prev, g_try_missed; /* for the gate's report */
float g_current = 1; /* debug: current 0, the river's control */
float g_tide_hold = -100; /* debug: tide <metres> holds it */
float g_swell_hold; /* debug: swell <0..1> holds the sea at that size */

static cw_value cw_val_vec4(float x, float y, float z, float w) { cw_value v; memset(&v, 0, sizeof v); v.type = CW_T_VEC4; v.v[0] = x, v.v[1] = y, v.v[2] = z, v.v[3] = w; return v; }
static float clampf(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
static void craft_hit(craft *c, float nx, float nz);
int g_spill_old;
float g_top_now[RACERS]; /* spill_old 1: the old, quicker throws off the craft (the fairness gate's control) */
/* Two craft meet hard. What counts is the closing speed along the line between them, so a side-by-side rub is nothing however fast they go. Each rider may go down: likelier the harder the hit,
 * and for the one taken on the flank. A craft already down cannot be hit again, which keeps a pack from piling up. Decided by a hash of the moment, so a replay does the same */
static void ram(craft *a, craft *b, float nx, float nz, float closing, int i, int j) {
  if (!g_ram_on || a->spill > 0 || b->spill > 0 || a->ram_cool > 0 || b->ram_cool > 0) return;
  a->ram_cool = b->ram_cool = 90;
  g_ram_last[0] = closing;
  g_ram_hits++;
  float s = (closing - RAM_MIN) / (RAM_FULL - RAM_MIN), extra = closing > 34.0f ? 0.35f : 0.0f;
  if (!g_spill_old) s *= 0.8f, extra *= 0.7f; /* a rider holds on through more of a knock than before (spill_old 1: the old odds) */
  s = s > 1 ? 1 : s;
  /* (its place in the seed too: a replay meets the same place at the same tick, two different meetings do not share a roll) */
  float seed[5] = { (float)G.tick, (float)i, (float)j, a->x, a->z };
  uint32_t h = cw_hash32(seed, sizeof seed, 7231u);
  craft *c[2] = { a, b };
  for (int k = 0; k < 2; k++) {
    float sy, cy;
    cw_sincos(c[k]->yaw, &sy, &cy);
    float flank = fabsf(nx * cy - nz * sy), p = s * (0.25f + 0.65f * flank) + extra;
    float roll = (float)((h >> (k * 12)) & 4095u) / 4096.0f;
    g_ram_last[1 + k] = flank;
    if (g_craft == CRAFT_STAND) p *= 1.25f; /* a rider standing goes over sooner */
    if (g_rider_stats) p *= 1.0f - 0.12f * (c[k]->human && !seat_driven() ? 1.0f : 0.0f) * (RIDER_STATS[rider_of(k ? j : i)].weight - 3); /* a heavy rider holds on, a light one goes over */
    if (roll < p) {
      c[k]->spill = 1.9f, c[k]->spills++, c[k]->big_slide = true, c[k]->crashed = true;
      c[k]->vx *= 0.7f, c[k]->vz *= 0.7f;
      g_ram_wipes++;
      if (c[k]->human) ev_push(EV_CRASH, 1, c[k]->x, c[k]->z);
    } else if (c[k]->human) ev_push(EV_WALL, 1, c[k]->x, c[k]->z);
  }
}
static float wrap_pi(float a) {
  while (a > 3.14159265f) a -= TAU;
  while (a < -3.14159265f) a += TAU;
  return a;
}

float ground_at(float x, float z) { return G.land ? cw_terrain_height_at(G.land, x, z) : -40.0f; }

void track_at(float s, float *x, float *z, float *dx, float *dz) {
  float f = s / COURSE_LEN;
  f -= floorf(f);
  float q = f * (float)TRACK_N;
  int i = (int)q, j = (i + 1) % TRACK_N;
  float t = q - (float)i;
  *x = TRACK[i][0] + (TRACK[j][0] - TRACK[i][0]) * t;
  *z = TRACK[i][1] + (TRACK[j][1] - TRACK[i][1]) * t;
  if (dx) *dx = TRACK[i][2] + (TRACK[j][2] - TRACK[i][2]) * t;
  if (dz) *dz = TRACK[i][3] + (TRACK[j][3] - TRACK[i][3]) * t;
}

static void track_update(craft *c) {
  int best = c->track_i;
  float bd = 1e12f;
  for (int k = -3; k <= 24; k++) {
    int i = (c->track_i + k + TRACK_N) % TRACK_N;
    float dx = c->x - TRACK[i][0], dz = c->z - TRACK[i][1], d = dx * dx + dz * dz;
    if (d < bd) bd = d, best = i;
  }
  if (best < c->track_i && c->track_i - best > TRACK_N / 2) {
    if (g_mode == MODE_STUNT || g_mode == MODE_ROAM) { if (c->lap < 0) c->lap = 0; } /* round and round: no laps to count, no line to finish on */
    else {
    if (c->lap < LAPS) { c->lap++; if (c->human && c->lap < LAPS) ev_push(c->lap == LAPS - 1 ? EV_FINAL : EV_LAP, c->lap + 1, c->x, c->z); }
    if (c->lap >= LAPS && c->finish <= 0 && G.state == RACE_ON) c->finish = G.clock;
    }
  }
  c->track_i = best;
  /* along the line between its samples, not the nearest sample: 10 m steps made two riders alongside swap places every few ticks */
  { int nx = (best + 1) % TRACK_N;
    float sx = TRACK[nx][0] - TRACK[best][0], sz = TRACK[nx][1] - TRACK[best][1], l2 = sx * sx + sz * sz + 1e-3f;
    float t = ((c->x - TRACK[best][0]) * sx + (c->z - TRACK[best][1]) * sz) / l2;
    t = t < -1 ? -1 : t > 1 ? 1 : t;
    if (g_dist_step) t = 0;
    c->dist = (float)c->lap * COURSE_LEN + ((float)best + t) / (float)TRACK_N * COURSE_LEN; }
}

/* easy rides every second buoy, normal three in four, hard every one */
bool buoy_on(int b) { return g_difficulty == 2 || (g_difficulty == 1 ? (b & 3) != 3 : (b & 1) == 0); }
bool racer_on(int i) { return i == 0 || g_mode == MODE_CHAMPIONSHIP || G.state == RACE_ATTRACT; }
static int buoy_next(int b) {
  do b = (b + 1) % BUOY_N; while (!buoy_on(b));
  return b;
}

int g_turbo_risk = 1; /* turbo_risk 0: a wrong side keeps the stored turbo, the turbo-risk gate's control */
static void buoys(craft *c) {
  if (G.state != RACE_ATTRACT && (g_mode == MODE_STUNT || g_mode == MODE_ROAM)) return; /* nobody counts the marks */
  if (wx_in_route(c)) return; /* on a short way past them (weather.c) */
  const float *b = BUOYS[c->next_buoy];
  float s_x, s_z, tx, tz;
  track_at(b[3], &s_x, &s_z, &tx, &tz);
  float rx = c->x - b[0], rz = c->z - b[1];
  float along = rx * tx + rz * tz;
  if (along < 0 || along > 60) return;
  /* (side +1: the buoy stands right of the line: pass with it on your right, on the line's side of it) */
  float lat = (rx * -tz + rz * tx) * -b[2];
  /* (the far limit leaves room for a ramp's far side, off the line away from the buoy) */
  bool ok = lat > -1.0f && lat < 48.0f;
  if (ok) {
    if (c->human && c->finish <= 0) {
      ev_push(c->meter == 4 ? EV_TOP : EV_PASS, c->meter, b[0], b[1]);
      /* past full power a clean buoy charges a turbo */
      if (c->meter >= 5 && c->stock < 3) { int was = (int)c->stock; c->stock = fminf(3, c->stock + 0.34f); if ((int)c->stock > was) ev_push(EV_CHARGE, (int)c->stock, b[0], b[1]); }
    }
    if (c->meter < 5) c->meter++;
    c->passes++;
    /* the racing verbs: a mark taken close pays a little turbo, every tenth clean mark in a row a whole one (sw verbs 0: none) */
    if (g_verbs && c->human && c->finish <= 0) {
      c->streak++;
      if (lat < 3.0f) { g_verb_n[0]++; c->stock = fminf(3, c->stock + 0.2f); ev_push(EV_SHAVE, 0, b[0], b[1]); }
      if (c->streak % 10 == 0) { g_verb_n[1]++; c->stock = fminf(3, c->stock + 1.0f); ev_push(EV_STREAK, c->streak, b[0], b[1]); }
    }
    c->flash_ok = 1;
    c->ok_tick = c->next_buoy + 1;
  } else {
    c->meter = 0;
    c->misses++;
    c->streak = 0;
    /* the risk of carrying a turbo through a mark: the wrong side of it empties the store */
    bool lost = g_turbo_risk && c->stock > 0.01f;
    if (lost) c->stock = 0;
    if (c->human && c->finish <= 0) { ev_push(EV_MISS, 0, b[0], b[1]); if (lost) ev_push(EV_TURBO_LOST, 0, b[0], b[1]); }
    { int q = c->human ? g_ev[(g_ev_n - (lost ? 2u : 1u)) % EV_RING].quiet : 0; c->flash_miss = q == 0 ? 1.0f : q == 1 ? 0.45f : 0.0f; }
    if (!c->human && c->finish <= 0) G.miss_at[c->next_buoy]++;
    if (c->misses >= 5 && c->human && !c->dq && !g_no_dq && c->finish <= 0) c->dq = 1;
  }
  c->next_buoy = buoy_next(c->next_buoy);
}

static void computer(craft *c, int idx) {
  const float *b = BUOYS[c->next_buoy];
  float tx, tz, sx, sz;
  track_at(b[3], &sx, &sz, &tx, &tz);
  /* aim for the racing side of the next buoy, then along the line after it */
  float gap = 4.0f + 3.0f * (float)(idx % 3);
  float ax = sx + (b[0] - sx) * (1.0f - gap / 8.5f), az = sz + (b[1] - sz) * (1.0f - gap / 8.5f);
  float rx = ax - c->x, rz = az - c->z, d2 = rx * rx + rz * rz;
  if (d2 < 22.0f * 22.0f) {
    float lx, lz;
    track_at(c->dist + 45.0f, &lx, &lz, NULL, NULL);
    float m = 1.0f - d2 / (22.0f * 22.0f);
    ax += (lx - ax) * m * 0.35f, az += (lz - az) * m * 0.35f;
  }
  /* half the riders go for each ramp: lined up from well back, straight up its middle */
  for (int r = 0; r < RAMPS; r++) {
    float sy, cy;
    cw_sincos(G.ramp_yaw[r], &sy, &cy);
    float dxr = c->x - G.ramp_x[r], dzr = c->z - G.ramp_z[r], al = dxr * sy + dzr * cy, la = dxr * -cy + dzr * sy;
    float far_off = DEF->ramps[r][4] > 25 ? 1.0f : 0.0f; /* a shortcut: seen from further, across more water */
    if (al < -60 - 50 * far_off || al > ramp_hl(r) + 2 || la < -34 - 30 * far_off || la > 34 + 30 * far_off) continue;
    /* only once the buoy before it is passed, so going for a ramp never costs that buoy. One on the line is for everyone */
    bool takes = g_ai_ramps && BUOYS[c->next_buoy][3] > DEF->ramps[r][3] && (DEF->ramps[r][4] < 1 || !((idx + r) & 1));
    bool lined = la > -ramp_hw(r) + 1 && la < ramp_hw(r) - 1;
    if (takes && (al < -ramp_hl(r) - 6 || lined)) {
      /* the low end first, then straight up the middle */
      float at = al < -ramp_hl(r) - 6 ? -ramp_hl(r) : al + 24.0f;
      ax = G.ramp_x[r] + sy * at, az = G.ramp_z[r] + cy * at;
      break;
    }
    /* not going up it: round it, well clear of its side */
    if (al > -ramp_hl(r) - 18 && la > -ramp_hw(r) - 5 && la < ramp_hw(r) + 5) {
      float out = (la < 0 ? -1.0f : 1.0f) * (ramp_hw(r) + 8), at = al + 18.0f;
      ax = G.ramp_x[r] + sy * at - cy * out, az = G.ramp_z[r] + cy * at + sy * out;
      break;
    }
  }
  if (g_try_ramp >= 0 && c == &G.c[0] && c->ramps == try_r0) {
    /* the human's seat going for this one ramp */
    float sy, cy;
    cw_sincos(G.ramp_yaw[g_try_ramp], &sy, &cy);
    float dxr = c->x - G.ramp_x[g_try_ramp], dzr = c->z - G.ramp_z[g_try_ramp], al = dxr * sy + dzr * cy;
    /* onto its centre line well before it, as a rider lines up a jump, then up the middle */
    float at = al + g_try_look;
    ax = G.ramp_x[g_try_ramp] + sy * at, az = G.ramp_z[g_try_ramp] + cy * at;
  }
  /* a tanker across the way: under its stern, into its wake, as a person would; pressed against its side they sat there until it had gone by */
  if (DEF->hook.kind == 3) {
    float ux = DEF->hook.dirx, uz = DEF->hook.dirz, dir = G.tanker[2], hl = DEF->hook.lintel, hw = DEF->hook.half_w;
    float dx = c->x - G.tanker[0], dz = c->z - G.tanker[1], ahead = (dx * ux + dz * uz) * dir, lat = dx * -uz + dz * ux;
    float aim_lat = (ax - G.tanker[0]) * -uz + (az - G.tanker[1]) * ux;
    if (fabsf(lat) < hw + 34 && ahead > -hl - 8 && ahead < hl + 30 && lat * aim_lat < 0) {
      float side = lat < 0 ? -1.0f : 1.0f, back = -(hl + 30) * dir, out = side * (g_ai_rated ? hw * 0.4f : hw + 7); /* (rated riders cut close under the stern, inside its wake's arms: out at hw + 7 the aim sat on the crest line and they surfed it) */
      ax = G.tanker[0] + ux * back - uz * out, az = G.tanker[1] + uz * back + ux * out;
    }
    /* pressed against its hull or caught before its bow: straight out to the side, away from it, before anything else */
    if (g_ai_rated && fabsf(lat) < hw + 12 && ahead > -hl - 12 && ahead < hl + 16) {
      float side = lat < 0 ? -1.0f : 1.0f, out = side * (hw + 26), along = ahead * dir;
      ax = G.tanker[0] + ux * along - uz * out, az = G.tanker[1] + uz * along + ux * out;
    }
  }
  /* the weather: an open route taken, a shut one and rocks standing out of the water kept clear of */
  wx_ai(c, idx, &ax, &az);
  float want = cw_atan2(ax - c->x, az - c->z);
  float err = wrap_pi(want - c->yaw);
  c->in.steer = clampf(-err * 2.6f, -1, 1);
  /* leaning back carves, in the air too, but it lifts the nose: in the air only while the nose is low, and for the last of a long jump ease it back down (not so far
   * as a dive), or it comes down tail first */
  c->in.lean = fabsf(err) > 0.55f && !(c->air && c->pitch > 0.45f) ? 1.0f : 0.0f;
  if (c->air && c->air_time > 0.6f && c->vy < 0 && c->y - sit_lift() - c->surf < -c->vy * 0.8f) c->in.lean = c->pitch > 0.35f ? -0.29f : 0.0f;
  c->in.throttle = 1;
  c->in.trick = false;
}

/* ramps: rigid structures standing on the sea bed. They do not move: the same jump every time, the water comes and goes on their legs */
int g_ramp_seesaw;
int g_ai_ramps = 1;
static void ramps_place(void) {
  for (int r = 0; r < RAMPS; r++) G.ramp_x[r] = DEF->ramps[r][0], G.ramp_z[r] = DEF->ramps[r][1], G.ramp_yaw[r] = DEF->ramps[r][2];
  G.ramp_entry_min = 1e9f, G.ramp_lip_min = 1e9f, G.ramp_gap_max = -1e9f, G.ramp_foot_ground_max = -1e9f;
}
/* a big ramp: half as long and wide again, steeper and higher, so noticeably more air (tools/make-course.mjs marks them, view.c scales the model the same) */
static bool ramp_big(int r) { return DEF->ramps[r][5] > 0; }
float ramp_hl(int r) { return ramp_big(r) ? RAMP_HALF_LEN_N * RAMP_BIG_XZ : RAMP_HALF_LEN_N; }
float ramp_hw(int r) { return ramp_big(r) ? RAMP_HALF_W_N * RAMP_BIG_XZ : RAMP_HALF_W_N; }
float ramp_slope(int r) { return ramp_big(r) ? RAMP_SLOPE * RAMP_BIG_Y / RAMP_BIG_XZ : RAMP_SLOPE; }
float ramp_top_at(int r) { return ramp_big(r) ? DEF->ramp_top + RAMP_BIG_RISE : DEF->ramp_top; }
float ramp_deck(int r, float a) { return ramp_top_at(r) + g_ramp_lift - (ramp_hl(r) - a) * ramp_slope(r); }
bool ramp_over(float x, float z, float *deck) {
  for (int r = 0; r < RAMPS; r++) {
    float dx = x - G.ramp_x[r], dz = z - G.ramp_z[r];
    if (dx * dx + dz * dz > 1100.0f) continue;
    float sy, cy;
    cw_sincos(G.ramp_yaw[r], &sy, &cy);
    float a = dx * sy + dz * cy, l = dx * -cy + dz * sy;
    if (a < -ramp_hl(r) || a > ramp_hl(r) || l < -ramp_hw(r) || l > ramp_hw(r)) continue;
    if (deck) *deck = ramp_deck(r, a);
    return true;
  }
  return false;
}
/* the measure: every tick, around each ramp: is a pile's foot under the water (a gap otherwise); does the low end of the deck stay under,
 * so a rider always climbs on from the water; does the top stay clear of the highest water */
static void ramps_tick(void) {
  for (int r = 0; r < RAMPS; r++) {
    float sy, cy, x = G.ramp_x[r], z = G.ramp_z[r];
    cw_sincos(G.ramp_yaw[r], &sy, &cy);
    if (g_ramp_seesaw) {
      /* the control: what the old floating ramps did */
      float f = cw_water_height_at(G.water, x + sy * ramp_hl(r), z + cy * ramp_hl(r), G.wt), b = cw_water_height_at(G.water, x - sy * ramp_hl(r), z - cy * ramp_hl(r), G.wt);
      G.ramp_ta[r] = (f - b) / (2 * ramp_hl(r)) * (float)g_ramp_seesaw;
    } else G.ramp_ta[r] = 0;
    bool dry = false, swamped = false;
    for (int k = 0; k < 8; k++) {
      float a = k & 1 ? ramp_hl(r) : -ramp_hl(r), l = (k & 2 ? ramp_hw(r) : -ramp_hw(r)) * (k & 4 ? 0.0f : 1.0f);
      float wx = x + sy * a - cy * l, wz = z + cy * a + sy * l, water = cw_water_height_at(G.water, wx, wz, G.wt);
      float foot = ramp_top_at(r) + g_ramp_lift - RAMP_FOOT * (ramp_big(r) ? RAMP_BIG_Y : 1.0f), over = foot - water;
      G.ramp_points++;
      if (over > 0) G.ramp_gap_points++;
      if (over > G.ramp_gap_max) G.ramp_gap_max = over;
      float fg = foot - ground_at(wx, wz);
      if (fg > G.ramp_foot_ground_max) G.ramp_foot_ground_max = fg;
      if (k & 1) { float lip = ramp_top_at(r) + g_ramp_lift - water; if (lip < G.ramp_lip_min) G.ramp_lip_min = lip; if (lip < 0.3f) swamped = true; }
      else { float e = water - ramp_deck(r, -ramp_hl(r)); if (e < G.ramp_entry_min) G.ramp_entry_min = e; if (e < 0.2f) dry = true; }
    }
    if (dry) G.ramp_dry_entry++;
    if (swamped) G.ramp_swamped++;
  }
}
/* on a deck the hull runs up it and leaves its top edge at the slope. From the side or behind, a ramp is a wall */
static void ramps_craft(craft *c, bool was_on) {
  for (int r = 0; r < RAMPS; r++) {
    float dx = c->x - G.ramp_x[r], dz = c->z - G.ramp_z[r];
    if (dx * dx + dz * dz > 1100.0f) continue;
    float sy, cy;
    cw_sincos(G.ramp_yaw[r], &sy, &cy);
    float a = dx * sy + dz * cy, l = dx * -cy + dz * sy;
    if (a < -ramp_hl(r) || a > ramp_hl(r) || l < -ramp_hw(r) || l > ramp_hw(r)) continue;
    float slope = ramp_slope(r) + G.ramp_ta[r], deck = ramp_deck(r, a) + G.ramp_ta[r] * a;
    if (deck < c->surf - 0.3f) continue;  /* still under the water here */
    if (c->y > deck + 0.7f) continue;     /* flying over it */
    float along = c->vx * sy + c->vz * cy;
    if (along > 2 && c->y > deck - 1.0f) {
      if (!was_on) { c->ramps++; if (DEF->ramps[r][5] > 0) c->big_ramps++; }
      c->on_ramp = true;
      c->y = deck + 0.22f;
      c->vy = along * slope;
      c->air = false, c->air_time = 0;
      c->pitch = cw_atan2(slope, 1.0f), c->pr = 0;
      continue;
    }
    /* a wall: out by the nearest side, and it costs */
    float push = (l < 0 ? -ramp_hw(r) - l : ramp_hw(r) - l) * 1.02f;
    c->x += -cy * push, c->z += sy * push;
    craft_hit(c, l < 0 ? cy : -cy, l < 0 ? -sy : sy);
  }
}

/* the hook of a course with an arch: under the lintel only with room for the rider. Through it the rider rejoins the course further
 * on, past the buoys it cut out. It is the tide that makes the room */
#define ARCH_ROOM 2.4f
/* and in a storm the swell surges through it to the lintel whatever the tide: it stays shut (route_force 1 / 0: every route open / shut, the weather gate's controls) */
bool hook_open(void) { if (DEF->hook.kind != 1) return true; if (g_route_force >= 0) return g_route_force == 1; return DEF->hook.lintel - G.tide >= ARCH_ROOM && wx_now() != WX_STORM; }
static void hook_craft(craft *c) {
  if (DEF->hook.kind != 1) return;
  float dx = c->x - DEF->hook.x, dz = c->z - DEF->hook.z, ux = DEF->hook.dirx, uz = DEF->hook.dirz;
  float a = dx * ux + dz * uz, l = dx * -uz + dz * ux, along = c->vx * ux + c->vz * uz;
  if (l < -DEF->hook.half_w * 1.6f || l > DEF->hook.half_w * 1.6f || a < -DEF->hook.half_len || a > DEF->hook.half_len) return;
  c->out_t = 0; /* in the cut is on the course */
  if (a > -2.4f && a < 2.4f && !hook_open()) {
    /* a wall of rock down to the water: back out with a bump */
    float back = (along >= 0 ? -2.5f : 2.5f) - a;
    c->x += ux * back, c->z += uz * back;
    c->vx *= -0.2f, c->vz *= -0.2f;
    c->bump = true;
    c->shut_hits++;
  }
  /* through: onto the course on the far side */
  if (a > 2.4f && along > 1 && !c->hook_passed) {
    c->hook_passed = true;
    c->shortcuts++;
    c->flash_short = 1;
    int ti = (int)(DEF->hook.s_out / COURSE_LEN * (float)TRACK_N) % TRACK_N;
    c->track_i = ti;
    for (int b = 0; b < BUOY_N; b++) { int bb = b; if (buoy_on(bb) && BUOYS[bb][3] > DEF->hook.s_out) { c->next_buoy = bb; break; } }
  }
  if (a < -2.4f) c->hook_passed = false;
}

/* the course's solid things: out by the nearest side, and it costs */
/* Something solid, outward normal (nx, nz). A glance loses the speed into it and rides on. Square and hard: thrown off, a real crash, moving again in under 2.5 s */
static void craft_hit(craft *c, float nx, float nz) {
  if (g_old_crash) { c->vx *= 0.7f, c->vz *= 0.7f; c->bump = true; c->wall_hits++; return; }
  float into = -(c->vx * nx + c->vz * nz), sp = sqrtf(c->vx * c->vx + c->vz * c->vz);
  if (into > 0) c->vx += nx * into, c->vz += nz * into;
  c->vx *= 0.99f, c->vz *= 0.99f;
  c->bump = true;
  c->wall_hits++;
  /* the hull turns along what it hit, so holding the throttle slides you off it and not into it for ever */
  { float sy, cy, tx = -nz, tz = nx;
    cw_sincos(c->yaw, &sy, &cy);
    if (sy * nx + cy * nz < -0.05f) {
      if (sy * tx + cy * tz < 0) tx = -tx, tz = -tz;
      float want = cw_atan2(tx + nx * 0.45f, tz + nz * 0.45f), d = wrap_pi(want - c->yaw);
      c->yaw += d * (into > 12.0f ? 1.0f : 0.06f);
    } }
  if (into > 12.0f && c->spill <= 0) {
    c->vx = c->vx * 0.55f + nx * 4.0f, c->vz = c->vz * 0.55f + nz * 4.0f;
    c->spill = 1.5f, c->spills++, c->big_slide = true, c->crashed = true;
    if (c->human) ev_push(EV_CRASH, 0, c->x, c->z);
  } else if (into > 1.0f && c->human && sp > 6) ev_push(EV_WALL, 0, c->x, c->z);
}
static void solid_push(craft *c, float x, float z, float yaw, float hl, float hw) {
  float dx = c->x - x, dz = c->z - z, sy, cy;
  if (dx * dx + dz * dz > (hl + hw) * (hl + hw)) return;
  cw_sincos(yaw, &sy, &cy);
  float a = dx * sy + dz * cy, l = dx * -cy + dz * sy;
  if (a < -hl || a > hl || l < -hw || l > hw) return;
  /* out by the nearest face, not always to the side: a bow sweeping over a craft threw it up to a half-beam in one tick. Only the speed into the face goes, so a craft can slide along a hull and away */
  float nx, nz, depth;
  float to_side = hw - fabsf(l), to_end = hl - fabsf(a);
  if (to_end < to_side) nx = a < 0 ? -sy : sy, nz = a < 0 ? -cy : cy, depth = to_end;
  else nx = l < 0 ? cy : -cy, nz = l < 0 ? -sy : sy, depth = to_side;
  depth = fminf(depth * 1.02f, 0.6f);
  c->x += nx * depth, c->z += nz * depth;
  craft_hit(c, nx, nz);
}
/* kind 3: a tanker under way, ahead and astern along its dock across the course. Its hull is solid and behind it a V of steep water throws a craft up */
static void tanker_tick(void) {
  if (DEF->hook.kind != 3) return;
  float room = DEF->hook.half_len - 2 * DEF->hook.lintel, period = 2 * room / DEF->hook.s_in, tt = G.clock + 200.0f, run = (tt - floorf(tt / period) * period) * DEF->hook.s_in;
  float along = DEF->hook.lintel + (run < room ? run : 2 * room - run);
  G.tanker[0] = DEF->hook.x + DEF->hook.dirx * along, G.tanker[1] = DEF->hook.z + DEF->hook.dirz * along, G.tanker[2] = run < room ? 1.0f : -1.0f;
}
static void tanker_craft(craft *c, float dt) {
  if (DEF->hook.kind != 3) return;
  float ux = DEF->hook.dirx, uz = DEF->hook.dirz, dir = G.tanker[2];
  int before = c->wall_hits;
  solid_push(c, G.tanker[0], G.tanker[1], cw_atan2(ux, uz), DEF->hook.lintel, DEF->hook.half_w);
  if (c->wall_hits != before && c->human) G.tanker_hits++;
  float dx = c->x - G.tanker[0], dz = c->z - G.tanker[1], back = -(dx * ux + dz * uz) * dir - DEF->hook.lintel, lat = dx * -uz + dz * ux;
  if (c->air || back < 2 || back > 150) return;
  float width = DEF->hook.half_w + back * 0.32f, off = fabsf(fabsf(lat) - width);
  if (off > 3.5f) return;
  /* over the crest of its wake */
  float k = (1.0f - off / 3.5f) * (1.0f - back / 150.0f);
  /* a computer rider crawling along the crest is not thrown up tick after tick (it sat there, bounced, for seconds): the
     kick comes with the speed it crosses at */
  if (!c->human && g_ai_rated) k *= clampf(c->speed / 8.0f, 0.15f, 1.0f);
  c->vy += k * 62.0f * dt;
  if (c->human && !c->wake_on) G.wake_rides++;
  c->wake_on = true;
}

int g_rider, g_rider_stats = 1;
float g_rider_k[RACERS][4]; /* each seat's multipliers this race: pump, top speed, turn, trick speed (the cast gate) */
static void craft_tick(craft *c, int idx, float dt) {
  c->px = c->x, c->py = c->y, c->pz = c->z, c->pyaw = c->yaw, c->ppitch = c->pitch, c->proll = c->roll;
  c->bump = false, c->crashed = false;
  const hull_def *H = HULL;
  /* the rider's ratings: a 5 against a 3 is a pump 14 % stronger, a top speed 6 % higher, a turn 14 % quicker, a trick
     16 % faster; weight is in the bumps (ram). Every rider's ratings add to the same, so each wins somewhere */
  const rider_stats *RS = &RIDER_STATS[g_rider_stats ? rider_of(idx) : 0];
  /* every rider rides on their own ratings, the computer's riders too (sw ai_rated 0: the computer riders on even 3s and
     on top of the water, as before: the rival gate's control). The computer in the player's seat (the autopilot) rides as
     it always did */
  const float rk = ((c->human && !seat_driven()) || (!c->human && g_ai_rated)) && !(g_ram_even && idx < 2) ? 1.0f : 0.0f;
  float k_acc = 1 + 0.07f * rk * (RS->accel - 3), k_top = 1 + 0.03f * rk * (RS->top - 3), k_turn = 1 + (c->human ? 0.07f : 0.04f) * rk * (RS->handling - 3) /* (a computer rider turns on its handling at a little over half the weight: a low-handling rival on the open sea missed its marks) */, k_trick = 1 + 0.08f * rk * (RS->tricks - 3);
  float thrust = H->thrust * k_acc, trick_t = H->trick_t / k_trick;
  g_rider_k[idx][0] = k_acc, g_rider_k[idx][1] = k_top, g_rider_k[idx][2] = k_turn, g_rider_k[idx][3] = k_trick;
  bool stand = g_craft == CRAFT_STAND;
  if (c->dive_t > 0) c->in.trick = false, c->in_kick = false;
  if (c->ram_cool > 0) c->ram_cool--;
  if (c->spill > 0) {
    /* thrown off: the hull coasts and rights itself while the rider climbs back on. Under three seconds, and the meter only
     * loses two arrows, so a big try is worth making */
    c->spill -= dt;
    c->in.steer = 0, c->in.lean = 0, c->in.throttle = 0, c->in.trick = false;
    c->trick_kind = 0, c->style = 0;
    if (c->spill <= 0) { c->roll = 0, c->rr = 0; c->meter = c->meter > 2 ? c->meter - 2 : 0; }
  }
  /* fresh presses, for the stand-up's tricks on the water */
  bool trick_fresh = c->in.trick && !c->trick_held, kick_fresh = c->in_kick && !c->kick_held;
  c->kick_held = c->in_kick;
  if (c->pole_t > 0) c->in.steer *= 0.4f; /* up on the hood: a light hand on the bars */
  c->steer += (c->in.steer - c->steer) * clampf(dt * H->steer_k, 0, 1);
  if (c->human && dt > 0) {
    static float last_yaw, last_sign; float d = c->yaw - last_yaw;
    while (d > 3.14159265f) d -= 6.2831853f;
    while (d < -3.14159265f) d += 6.2831853f;
    float rate = d / dt; last_yaw = c->yaw;
    if (fabsf(rate) < 20.0f) {
      if (fabsf(rate) > g_yaw_rate_max) g_yaw_rate_max = fabsf(rate);
      if (fabsf(rate) > 0.08f) { float sg = rate > 0 ? 1.0f : -1.0f; if (last_sign != 0 && sg != last_sign) g_yaw_flips++; last_sign = sg; }
    }
  }
  c->lean += (c->in.lean - c->lean) * clampf(dt * 6, 0, 1);
  float sy, cy;
  cw_sincos(c->yaw, &sy, &cy);
  float fx = sy, fz = cy, rx = -cy, rz = sy; /* right of the hull: y up, forward +z at yaw 0, so right is -x */
  cw_water_sample s;
  cw_water_sample_at(G.water, c->x, c->z, G.wt, &s);
  float hb = cw_water_height_at(G.water, c->x + fx * 1.15f, c->z + fz * 1.15f, G.wt);
  float hs = cw_water_height_at(G.water, c->x - fx * 1.15f, c->z - fz * 1.15f, G.wt);
  float hp = cw_water_height_at(G.water, c->x - rx * 0.55f, c->z - rz * 0.55f, G.wt);
  float hq = cw_water_height_at(G.water, c->x + rx * 0.55f, c->z + rz * 0.55f, G.wt);
  float hm = (s.height * 2 + hb + hs + hp + hq) / 6;
  c->surf = s.height;
  const float lift = sit_lift();
  float under = hm - c->y + lift; /* (the depth of the point the spring floats: the origin, less the lift) */
  bool was_air = c->air;
  c->wet = clampf((under + 0.08f) / 0.26f, 0, 1);
  /* on the sand the hull is not in the air: it rests on the ground, and the rider can still drive it off */
  float land_y = ground_at(c->x, c->z);
  bool land = land_y > c->y - 0.32f && land_y > s.height - 0.1f && c->vy < 2.5f;
  c->air = c->wet <= 0 && !land;
  /* the rise of the surface itself, seen from the moving craft */
  float rel_vy = c->vy - s.velocity.y;
  float ay = -G_ACC;
  /* off the plane the player's craft rides deep, settled into the water, and rises onto it as it planes: the spring holds it
     lower (the computer riders ride on top as they always have).
     sw deep 0: the sit-down rides on top at every speed, as it did (the deep-water gate's control) */
  bool rival_rated = !c->human && g_ai_rated && !(g_ram_even && idx < 2);
  float sink = (stand || (g_deep && ((c->human && !seat_driven()) || rival_rated))) ? H->sink_rest * (1.0f - c->plane) : 0.0f;
  /* a computer rider working hard round (a tanker's stern, a hairpin) keeps its hull up: it settles only as it straightens, so it
     never sits down in a wash it is turning through (sw ai_deep_turn 0: it settles in the turn too, the rival gate's control) */
  if (rival_rated && g_ai_deep_turn && !stand) sink *= 1.0f - clampf((fabsf(c->steer) - 0.35f) / 0.4f, 0, 1);
  if (!c->air) ay += (SPRING * clampf(under - sink, -0.1f, 1.1f)) - DAMP * rel_vy * c->wet;
  /* horizontal: thrust along the hull when the pump is under, drag against the water */
  float wvx = s.velocity.x * 0.6f, wvz = s.velocity.z * 0.6f;
  /* a river: the water itself is moving, fast in midstream, slack at the banks */
  if (DEF->hook.kind == 2) {
    float tx = c->x - TRACK[c->track_i][0], tz = c->z - TRACK[c->track_i][1], off = sqrtf(tx * tx + tz * tz);
    /* along the river's course here: it runs the way the valley does */
    float cur = DEF->hook.current * g_current * (1.0f - clampf(off / DEF->hook.half_w, 0, 1));
    c->current = cur;
    wvx += DEF->hook.dirx * cur, wvz += DEF->hook.dirz * cur;
  }
  float ux = c->vx - wvx, uz = c->vz - wvz;
  float vf = ux * fx + uz * fz, vl = ux * rx + uz * rz;
  c->top = H->base_top * k_top + H->meter_top * (float)c->meter + c->boost * 3.5f;
  /* on the plane: from 60 % of the hull's planing speed to all of it, eased (on the sit-down only a measure) */
  { float want = clampf((vf - H->plane_v * 0.6f) / (H->plane_v * 0.4f), 0, 1);
    if (c->air) want = c->plane;
    c->plane += (want - c->plane) * clampf(dt * 3.0f, 0, 1);
    if (c->plane > 0.9f && c->plane_at <= 0 && G.state == RACE_ON && G.clock > 0) c->plane_at = G.clock; }
  float top = c->top;
  static const float DIFF_TOP[3] = { 0.93f, 1.0f, 1.05f };
  /* the pack stays a race: the rival behind the human closes up, the one ahead eases, and a human at the back gets a hand. Nobody waits for a rider who has stopped racing: past 300 m ahead they go at their own pace */
  { float gap = G.c[0].dist - c->dist; /* + : this rival is behind the human */
    if (!c->human) top *= DIFF_TOP[g_difficulty] * wx_pace() * c->skill * (1.0f + (g_pack >= 1 ? (gap > 0 ? 0.10f * clampf(gap / 80.0f, 0, 1) : -0.15f * clampf(-gap / 60.0f, 0, 1) * (1.0f - clampf((-gap - 150.0f) / 150.0f, 0, 1))) : 0.03f * clampf(gap / 120.0f, -1, 1)));
    /* a rated rival's top speed tells in close racing; away from the player the pack's pull evens it out, so the field stays
       a race (sw ai_rated 0 has no rating to even) */
    if (!c->human && g_ai_rated) top /= 1.0f + (k_top - 1.0f) * clampf((fabsf(gap) - 15.0f) / 45.0f, 0, 1);
    else if (g_pack >= 1 && G.state == RACE_ON) { float lead = -1e9f; for (int i = 1; i < RACERS; i++) if (racer_on(i) && G.c[i].dist > lead) lead = G.c[i].dist; float back = lead - c->dist; top *= 1.0f + (c->place >= RACERS - 1 ? 0.08f : 0.06f) * clampf(back / 40.0f, 0, 1); }
  }
  /* a turbo: a shove along the hull, then a raised ceiling for it to run off under */
  if (c->in_turbo && g_turbo_on && c->stock >= 1 && c->turbo_t <= 0 && !c->air && c->spill <= 0) { c->stock -= 1, c->turbo_t = 0.3f, c->turbo_hold = 1.8f, c->turbos++; if (c->human) ev_push(EV_TURBO, (int)c->stock, c->x, c->z); }
  if (c->turbo_t > 0) { c->turbo_t -= dt; vf += 23.5f * dt; }
  if (c->bog_t > 0) c->bog_t -= dt;
  if (c->turbo_hold > 0) { c->turbo_hold -= dt; top += 7.0f * clampf(c->turbo_hold / 0.6f, 0, 1); } /* a small, bounded pull toward the human */
  /* a slipstream: tucked in behind a rival (within 14 m, inside a 2.5 m lane, both on the water) for 1.7 s, the ceiling
     rises 3 % while it lasts (sw verbs 0: no slipstream) */
  if (g_verbs && !c->air) {
    bool in = false; float sy0, cy0; cw_sincos(c->yaw, &sy0, &cy0);
    for (int o = 0; o < RACERS && !in; o++) {
      const craft *r = &G.c[o];
      if (r == c || !racer_on(o) || r->air) continue;
      float dx = r->x - c->x, dz = r->z - c->z, ahead = dx * sy0 + dz * cy0, side = dx * cy0 - dz * sy0;
      in = ahead > 2.0f && ahead < 14.0f && fabsf(side) < 2.5f;
    }
    if (in) { c->draft_t += dt; if (c->draft_t >= 1.7f && c->draft_t - dt < 1.7f) { g_verb_n[2]++; if (c->human) ev_push(EV_DRAFT, 0, c->x, c->z); } }
    else c->draft_t = 0;
    if (c->draft_t >= 1.7f && c->human && !seat_driven()) top *= 1.03f; /* (any racer's is counted; only a player's pays: the computer riders race as before) */
  } else c->draft_t = 0;
  g_top_now[idx] = top; /* the ceiling each craft runs under this tick (debug ai.top) */
  float drag = thrust / (top * top);
  float af = 0;
  if (!c->air) {
    af += thrust * c->in.throttle * (land ? 0.8f : c->wet > 0.2f ? 1.0f : 0.3f) * (c->bog_t > 0 ? 0.3f : 1.0f);
    if (stand) af -= 0.6f * (1.0f - c->plane) * vf; /* off the plane: pushing water, not skimming it */
    af -= drag * vf * fabsf(vf) * (0.35f + 0.65f * c->wet) * (1.0f + 0.5f * c->lean * fabsf(c->steer));
    if (c->in.throttle < 0.1f) af -= 0.8f * vf * 0.25f;
    /* lateral grip: the hull carves */
    /* pulled back the stern digs in and the hull holds its line through the turn; let go at full lock it skates */
    float grip = land ? 4.0f : (2.0f + 2.2f * c->wet + 4.5f * clampf(c->lean, 0, 1)) * c->wet;
    if (stand && !land) grip *= H->grip; /* a narrow hull on its chine, carved by the rider's lean */
    c->slip = vl;
    /* the price of too much stick: a slide scrubs speed, and held long at speed it throws the rider */
    if (fabsf(vl) > 3.5f) af -= (fabsf(vl) - 3.5f) * 1.6f;
    if (fabsf(vl) > H->slide_v && !land) { c->slide_t += dt; if (c->slide_t > H->slide_t * (g_spill_old ? 1.0f : 1.45f) && c->spill <= 0) { c->spill = 1.9f, c->spills++, c->big_slide = true; c->slide_t = 0; } }
    else c->slide_t = 0;
    vl -= vl * clampf(grip * dt, 0, 1);
  } else {
    c->air_time += dt;
    if (c->y > c->air_rise) c->air_rise = c->y;
    /* the wind carries a craft in the air a little, the more the harder it blows */
    { float wxv, wzv; wx_wind(&wxv, &wzv); vf += ((wxv - c->vx) * fx + (wzv - c->vz) * fz) * 0.012f * dt; vl += ((wxv - c->vx) * rx + (wzv - c->vz) * rz) * 0.012f * dt; }
  }
  /* put back together with the water's motion, the faces' shove included in the air-free case */
  float nvf = vf + af * dt;
  float sx = 0, sz = 0;
  if (!c->air) sx = s.normal.x * G_ACC * 1.15f * c->wet * dt, sz = s.normal.z * G_ACC * 1.15f * c->wet * dt;
  c->vx = wvx + fx * nvf + rx * vl + sx;
  c->vz = wvz + fz * nvf + rz * vl + sz;
  /* Bend the flight path a few degrees without adding speed. Taper the
   * authority on long flights so holding a direction cannot turn us around. */
  bool player = c->human && !seat_driven() && g_air_control;
  if (player && c->air && c->steer != 0 && c->spill <= 0 && c->dive_t <= 0 && c->air_time > 0.08f) {
    float turn = 0.085f * c->steer * clampf(1.5f - c->air_time, 0.25f, 1) * dt;
    float sn, cs, vx = c->vx;
    cw_sincos(turn, &sn, &cs);
    c->vx = vx * cs - c->vz * sn;
    c->vz = vx * sn + c->vz * cs;
  }
  c->vy += ay * dt;
  /* the pump: leaning back up a face and throwing forward at the top adds lift */
  if (!c->air && c->in.lean < -0.5f && c->load > 0.5f && c->lean > -0.3f) {
    c->vy += 2.8f;
    c->load = 0;
  }
  if (c->in.lean > 0.5f && !c->air) c->load = clampf(c->load + dt * 2.5f, 0, 1);
  else if (c->in.lean >= -0.5f) c->load = clampf(c->load - dt * 1.2f, 0, 1);
  /* turning: the hull yaws with the stick; less at speed, more when leaned back */
  float sp = sqrtf(c->vx * c->vx + c->vz * c->vz);
  c->speed = sp;
  float rate = (H->turn0 - H->turn_v * sp + H->turn_lean * clampf(c->lean, 0, 1)) * k_turn;
  /* a hull on sand pivots only as it moves: steering turns its path, it does not spin on the spot */
  if (land) rate = 0.25f + clampf(sp * 0.45f, 0, 1.1f);
  if (c->air) rate *= 0.35f;
  c->yaw = wrap_pi(c->yaw - c->steer * rate * dt);
  /* cutting across a face turns the hull down it, so the line through the waves is a choice */
  if (!c->air && !land) {
    float down_side = s.normal.x * rx + s.normal.z * rz; /* + : the face falls away to the right */
    c->yaw = wrap_pi(c->yaw - down_side * 0.6f * c->wet * dt);
  }
  /* the path's turn radius, for the handling gate */
  {
    float hd = cw_atan2(c->vx, c->vz), dh = fabsf(wrap_pi(hd - c->heading)) / dt;
    c->heading = hd;
    if (dh > 0.02f && sp > 3) { float rr = sp / dh; c->radius += (rr - c->radius) * 0.03f; }
  }
  /* attitude */
  float pitch_t = cw_atan2(hb - hs, 2.3f) + 0.045f + 0.06f * clampf(c->lean, 0, 1) + 0.004f * sp;
  if (land) {
    /* lie on the ground's own slope */
    float gb = ground_at(c->x + fx * 1.15f, c->z + fz * 1.15f), gs = ground_at(c->x - fx * 1.15f, c->z - fz * 1.15f);
    pitch_t = cw_atan2(gb - gs, 2.3f);
  }
  float roll_t = cw_atan2(hp - hq, 1.1f) + c->steer * (H->roll0 + H->roll_v * sp) * (1.0f + 0.25f * clampf(c->lean, 0, 1));
  /* a stand-up at a crawl is a tippy plank: it rocks under its rider until it planes (by the clock: the same on every host) */
  if (stand) {
    float sa, ca, sb, cb;
    cw_sincos(G.clock * 2.3f + (float)idx * 1.7f, &sa, &ca);
    cw_sincos(G.clock * 5.1f + (float)idx * 2.9f, &sb, &cb);
    c->wobble = 0.11f * (1.0f - c->plane) * (sa + 0.45f * sb);
    roll_t += c->wobble;
  }
  if (!c->air) {
    c->pr += ((pitch_t - c->pitch) * 70.0f - c->pr * 11.0f) * dt;
    c->rr += ((roll_t - c->roll) * 60.0f - c->rr * 11.0f) * dt;
  } else {
    /* in the air: nose falls slowly, the stick trims */
    /* left alone the hull settles level for its landing; the stick trims it */
    /* the stick pushed forward points the nose down its own line of flight, so a steep fall goes in like a dive */
    if (!c->trick_kind && c->in.lean < -0.3f) { float line = cw_atan2(c->vy, sp + 0.01f); c->pr += ((line - 0.12f - c->pitch) * 18.0f - c->pr * 7.0f) * dt; }
    else if (!c->trick_kind) c->pr += ((0.1f - c->pitch) * 2.2f - c->pr * 1.8f + c->in.lean * 2.6f) * dt;
    c->rr += (-c->roll * 2.4f + c->steer * 1.5f - c->rr * 1.6f) * dt;
    /* nearly down, nothing asked: the hull settles to the slope it is about to meet, as a rider would let it. The sea's slope is not your mistake */
    if (g_fair && !c->trick_kind && fabsf(c->in.lean) < 0.3f && c->vy < 0 && c->y - sit_lift() - hs < -c->vy * 0.3f + 0.3f && fabsf(wrap_pi(pitch_t - c->pitch)) < 0.6f) {
      c->pr += ((pitch_t - c->pitch) * 40.0f - c->pr * 8.0f) * dt;
      c->rr += ((roll_t - c->roll) * 30.0f - c->rr * 8.0f) * dt;
    }
    /* a kick out: one foot off the craft and out to the side, for a moment. Another press kicks the other way */
    if (c->legout <= 0 && c->in_kick && c->air_time > 0.08f) c->legout = KICK_T, c->leg_side = c->leg_side > 0 ? -1.0f : 1.0f;
    if (c->legout > 0) {
      c->legout -= dt;
      if (c->legout <= 0 && !c->leg_paid) {
        c->leg_paid = true;
        if (stand) c->supers++; else c->kicks++;
        if (c->human) {
          ev_push(EV_TRICK, stand ? 8 : 4, c->x, c->z); /* the stand-up's is a superman: feet off the tray, stretched out behind the pole */
          if (c->meter >= 5 && c->stock < 3) { int was = (int)c->stock; c->stock = fminf(3, c->stock + 0.25f); if ((int)c->stock > was) ev_push(EV_CHARGE, (int)c->stock, c->x, c->z); }
        }
      }
    } else c->leg_paid = false;
    /* one trick a press, and only one there is air left to finish: the time to fall to the water below from this height at
     * this climb. A press on a hop too short for it is a hand off the bar instead, a small style move that pays a little and
     * never throws the rider */
    if (c->trick_kind == 0 && c->in.trick && !c->trick_held && c->air_time > 0.08f) {
      float below = fmaxf(c->surf, ground_at(c->x, c->z)), h = c->y - sit_lift() - below, left = (c->vy + sqrtf(fmaxf(c->vy * c->vy + 2 * G_ACC * fmaxf(h, 0), 0))) / G_ACC;
      if (!g_trick_guard || left >= trick_t + 0.06f) {
        /* the stick picks: back for a back flip, forward for a front flip (a flat spin on a stand-up), else a barrel roll */
        c->trick_kind = c->in.lean > 0.4f ? 2 : c->in.lean < -0.4f ? (stand ? 4 : 3) : 1;
        c->trick_yaw = c->yaw;
        c->last_trick = c->trick_kind;
        c->trick_t = 0;
        c->trick_dir = c->steer < 0 ? -1.0f : 1.0f;
      } else if (c->style <= 0) {
        c->style = STYLE_T, c->style_side = c->steer < 0 ? -1.0f : 1.0f, c->styles++;
        if (c->human) {
          ev_push(EV_TRICK, 5, c->x, c->z);
          if (c->meter >= 5 && c->stock < 3) { int was = (int)c->stock; c->stock = fminf(3, c->stock + 0.1f); if ((int)c->stock > was) ev_push(EV_CHARGE, (int)c->stock, c->x, c->z); }
        }
      }
    }
    if (c->trick_kind) {
      c->trick_t += dt;
      float speed = TAU / trick_t;
      if (c->trick_kind == 1) c->roll += c->trick_dir * speed * dt;
      else if (c->trick_kind == 4) c->yaw = wrap_pi(c->trick_yaw - c->trick_dir * TAU * clampf(c->trick_t / trick_t, 0, 1)); /* flat round, the way the stick points */
      else c->pitch += (c->trick_kind == 3 ? -speed : speed) * dt;
      if (c->trick_t >= trick_t) {
        /* round and square again */
        if (c->trick_kind == 1) c->roll = 0, c->rr = 0;
        else if (c->trick_kind == 4) c->yaw = c->trick_yaw, c->spins++;
        else c->pitch = 0.1f, c->pr = 0;
        c->trick_kind = 0;
        c->tricks++;
        if (c->human) {
          ev_push(EV_TRICK, c->last_trick == 4 ? 7 : c->last_trick, c->x, c->z);
          if (c->meter >= 5 && c->stock < 3) { int was = (int)c->stock; c->stock = fminf(3, c->stock + 0.5f); if ((int)c->stock > was) ev_push(EV_CHARGE, (int)c->stock, c->x, c->z); }
        }
        if (c->meter < 5) c->meter++;
        c->flash_ok = 1;
      }
    }
  }
  c->trick_held = c->in.trick;
  c->pitch += c->pr * dt;
  c->roll += c->rr * dt;
  c->x += c->vx * dt, c->y += c->vy * dt, c->z += c->vz * dt;
  /* a hull floats: climbing a big face at speed the spring alone lets it lag under the surface, and it vanishes from under its
   * rider. It stays on top, rising at the water's rate */
  if (g_ride_top && hm - c->y + lift > MAX_SINK + sink && !land) {
    if (c->dive_t <= 0) c->y = hm - MAX_SINK - sink + lift;
    if (c->vy < s.velocity.y) c->vy = s.velocity.y;
  }
  if (hm - c->y + lift > c->sink_max) c->sink_max = hm - c->y + lift;
  if (c->human && !c->air) g_draft += ((hm - c->y + lift) - g_draft) * clampf(dt * 2.0f, 0, 1), g_keel[0] += ((hm - c->y) - g_keel[0]) * clampf(dt * 2.0f, 0, 1);
  /* every seat's draft the same way, and the deepest a slow computer rider has sat (the rival gate: rated riders settle off the plane) */
  if (!c->air) { g_drafts[idx] += ((hm - c->y + lift) - g_drafts[idx]) * clampf(dt * 2.0f, 0, 1); if (!c->human && c->speed < 4.0f && G.state == RACE_ON && g_drafts[idx] > g_ai_draft_max) g_ai_draft_max = g_drafts[idx]; }
  /* the hull on the water: how far its middle stands over or under the surface on every tick it rides the water (not
   * flying, diving or beached), the worst of every racer (the grounding gate) */
  if (!c->air && c->dive_t <= 0 && !land && c->spill <= 0 && was_air == c->air) { float d = c->y - lift - hm; if (d > g_hull_hi) g_hull_hi = d; if (d < g_hull_lo) g_hull_lo = d; g_hull_ticks++; }
  if (c->air_time > c->air_max) c->air_max = c->air_time;
  { bool was_on = c->on_ramp;
    c->on_ramp = false;
    ramps_craft(c, was_on); }
  hook_craft(c);
  c->wake_on = false;
  tanker_craft(c, dt);
  for (int q = 0; q < DEF->placed_n; q++) { const float *p = DEF->placed[q]; if (p[5] > 0) solid_push(c, p[1], p[2], p[3], p[5], p[6]); }
  wx_craft(c);
  c->flash_short = clampf(c->flash_short - dt * 0.5f, 0, 1);
  /* landing */
  c->big_splash = false;
  if (was_air && !c->air) {
    float hit = -rel_vy;
    /* three ways down. Nose down steeply with the hull along its own travel: it pierces, goes under and comes back up. Tail first, or falling straight down without that line: a wipeout. Anything else is a landing */
    float travel = cw_atan2(rel_vy, c->speed + 0.01f);
    bool aligned = fabsf(wrap_pi(c->pitch - travel)) < 0.45f && fabsf(wrap_pi(c->roll)) < 0.6f;
    bool pierce = g_dive_on && !c->trick_kind && c->pitch < -0.42f && aligned && hit > 8;
    /* only after a real jump: a hop off the swell while leaning into a carve is riding the water, not a fall */
    bool jump = c->air_rise - c->y > 3.0f || c->air_time > 1.0f;
    bool tail = g_dive_on && jump && !c->trick_kind && c->pitch > 0.75f && hit > 4;
    bool dropped = g_dive_on && jump && !pierce && !c->trick_kind && hit > 4 && ((travel < -1.0f && hit > 10) || c->pitch < -0.95f);
    float depth_room = c->surf - ground_at(c->x, c->z) - DIVE_FLOOR;
    if (pierce && depth_room < 0.8f) pierce = false, tail = true; /* no water to go into: the bed stops it */
    if (pierce) {
      c->dive_depth = clampf(0.6f + hit * 0.2f, 1.2f, fminf(3.6f, depth_room));
      c->dive_t = c->dive_len = 0.7f + c->dive_depth * 0.2f, c->dives++;
      c->dive_entry = c->pitch;
      c->big_splash = true, c->kick = 1;
      c->vx *= 0.92f, c->vz *= 0.92f, c->vy = 0;
      c->land_keep = 0.92f;
      if (c->human) { g_land_hist[18]++; ev_push(EV_LAND, 2, c->x, c->z); }
      c->air_time = 0, c->air_rise = c->y;
      was_air = false;
    } else if (tail || dropped) {
      c->big_splash = true, c->kick = 1;
      c->vx *= 0.6f, c->vz *= 0.6f;
      c->spill = 1.9f, c->spills++, c->big_slide = true, c->land_keep = 0.6f;
      if (c->human) { g_land_hist[12]++; ev_push(EV_CRASH, 2, c->x, c->z); }
      c->pitch = wrap_pi(c->pitch) * 0.3f, c->pr = 0;
      c->air_time = 0, c->air_rise = c->y;
      was_air = false;
    }
  }
  if (was_air && !c->air) {
    float hit = -rel_vy;
    float err = fabsf(wrap_pi(c->pitch - pitch_t)) + fabsf(wrap_pi(c->roll - roll_t));
    if (c->air_time > 0.2f) {
      c->big_splash = true;
      c->kick = clampf(hit * 0.16f, 0, 1);
      /* flat keeps the speed, nose down plunges and loses it; weight back on the way in saves some of it. A trick not finished
       * or a landing far out of line throws the rider. A clean long one pays into the meter */
      float nose = wrap_pi(pitch_t - c->pitch); /* + : nose below the water's line */
      float back = clampf(c->in.lean, 0, 1);
      float e2 = err + (nose > 0 ? nose * 0.9f : 0) - 0.35f * back * (nose > 0 ? 1.0f : 0.0f);
      e2 = e2 < 0 ? 0 : e2;
      float keep = e2 < 0.12f ? 1.0f : 1.0f - clampf((e2 - 0.12f) * 0.42f, 0, 0.65f);
      /* a hop the sea threw at you, with nothing asked of the craft, costs next to nothing: the water is the track, not the thing to avoid. A dive you asked for or a long fall still pays */
      if (g_fair && !c->trick_kind && c->in.lean > -0.3f && e2 < 1.2f && nose < 0.55f) { float floor_keep = c->air_time < 1.0f ? 0.97f : 0.95f; if (keep < floor_keep) keep = floor_keep; }
      if (nose > 0.3f) c->vy -= nose * 3.0f, c->y -= nose * 0.25f;
      /* a trick all but round lands as a rough landing, not a throw (spill_old 1: any unfinished trick throws) */
      if (c->trick_kind && !g_spill_old && c->trick_t >= trick_t * 0.82f) { if (c->trick_kind == 1) c->roll = 0, c->rr = 0; else if (c->trick_kind == 4) c->yaw = c->trick_yaw; else c->pitch = pitch_t, c->pr = 0; c->trick_kind = 0; keep = fminf(keep, 0.7f); e2 = 0.5f; }
      if (c->trick_kind) c->trick_wipes++;
      if (c->trick_kind || e2 > H->spill_err + (g_spill_old ? 0.0f : 0.35f)) keep = 0.35f, c->trick_kind = 0, c->spill = 1.9f, c->spills++;
      if (c->legout > 0.12f) keep *= 0.85f, c->legout = 0, c->leg_paid = true; /* came down with a foot out */
      c->vx *= keep, c->vz *= keep;
      c->land_keep = keep;
      /* Store a fraction of a level water impact until the hull compresses. */
      if (player && !land && !c->on_ramp && c->spill <= 0 && nose < 0.3f && e2 < 0.75f)
        c->rebound = clampf((hit - 3.0f) * 0.28f, 0, 2.8f) * (1 - e2);
      if (c->human && c->air_time > 0.2f) g_land_hist[(int)(clampf(keep, 0, 1) * 20.0f)]++;
      bool clean = e2 < 0.25f && c->air_time > 0.6f;
      if (clean) { c->boost = 1; if (c->meter < 5) c->meter++; c->flash_ok = 1; }
      /* 3: a nose-down landing that cost speed with the weight forward, the cue for the lean tip */
      if (c->human) ev_push(EV_LAND, clean ? 1 : (nose > 0.3f && keep < 0.75f && back < 0.3f && c->spill <= 0) ? 3 : 0, c->x, c->z);
      c->pitch = wrap_pi(c->pitch), c->roll = wrap_pi(c->roll);
      c->pr *= 0.25f, c->rr *= 0.25f;
    }
    c->air_time = 0;
    c->air_rise = c->y;
  }
  /* Return that energy once, then let buoyancy and drag settle the hull. */
  if (c->rebound > 0) {
    if (c->air || land || c->on_ramp || c->dive_t > 0 || c->spill > 0 || !player) c->rebound = 0;
    else if (hm - c->y + lift - sink >= 0.21f) {
      /* A fast hull runs up the face as well as rising with the water.
       * Account for that climb so the wave cannot swallow the rebound. */
      float climb = vf * (hb - hs) / 2.3f + vl * (hq - hp) / 1.1f;
      c->vy = s.velocity.y + c->rebound + clampf(climb, 0, fminf(c->rebound, 2.2f));
      c->rebound = 0;
    } else if (c->vy >= s.velocity.y) c->rebound = 0;
  }
  /* the stand-up's tricks on the water. A submarine: on the plane, the rider stamps the nose under and the hull runs on
   * under the surface for a second and bursts back out. A pole stand: up onto the hood at the pole's foot, standing tall,
   * for a moment. Neither is possible on a sit-down */
  if (stand && !c->air && c->spill <= 0 && c->dive_t <= 0 && c->trick_kind == 0 && c->plane > 0.8f) {
    if (trick_fresh && c->pole_t <= 0) {
      float room = c->surf - ground_at(c->x, c->z) - DIVE_FLOOR;
      if (room > 1.6f) {
        c->dive_depth = clampf(room, 1.2f, 1.5f);
        c->dive_t = c->dive_len = SUB_T, c->dive_entry = -0.5f, c->sub = true;
        c->big_splash = true, c->kick = 0.6f;
        c->vx *= 0.95f, c->vz *= 0.95f;
      }
    } else if (kick_fresh && c->pole_t <= 0) c->pole_t = POLE_T;
  }
  if (c->pole_t > 0) {
    if (c->air || c->spill > 0 || c->dive_t > 0) c->pole_t = 0; /* thrown off the hood: no stand */
    else if ((c->pole_t -= dt) <= 0) {
      c->poles++;
      if (c->human) {
        ev_push(EV_TRICK, 9, c->x, c->z);
        if (c->meter >= 5 && c->stock < 3) { int was = (int)c->stock; c->stock = fminf(3, c->stock + 0.25f); if ((int)c->stock > was) ev_push(EV_CHARGE, (int)c->stock, c->x, c->z); }
      }
    }
  }
  /* under the water after a dive: down along a curve and back up, the hull levelling on the way, clear of the bed */
  if (c->dive_t > 0) {
    c->dive_t -= dt;
    float u = clampf(1.0f - c->dive_t / c->dive_len, 0, 1), d = c->dive_depth * sinf(3.14159265f * u);
    float bed = ground_at(c->x, c->z) + DIVE_FLOOR, y = c->surf - d;
    c->y = y < bed ? bed : y;
    c->vy = 0, c->air = false;
    c->pitch = c->dive_entry + (0.42f - c->dive_entry) * clampf(u * 1.4f, 0, 1), c->pr = 0;
    c->roll *= 0.9f, c->rr = 0;
    float under = c->surf - c->y;
    if (under > c->dive_max) c->dive_max = under;
    if (under > 0.5f) c->dive_under += dt;
    if (c->dive_t <= 0) { c->big_splash = true, c->kick = 0.5f; c->y = c->surf + 0.1f; c->vy = 2.0f; c->air_time = 0;
      if (c->sub) {
        /* a submarine done: a trick, paid like one */
        c->sub = false, c->subs++, c->tricks++;
        if (c->meter < 5) c->meter++;
        c->flash_ok = 1;
        if (c->human) {
          ev_push(EV_TRICK, 6, c->x, c->z);
          if (c->meter >= 5 && c->stock < 3) { int was = (int)c->stock; c->stock = fminf(3, c->stock + 0.5f); if ((int)c->stock > was) ev_push(EV_CHARGE, (int)c->stock, c->x, c->z); }
        }
      } }
  }
  /* a rival's wake: crossing the fresh water behind another craft bumps and shoves this one */
  c->wake_hit = 0;
  if (!c->air) {
    for (int j = 0; j < RACERS; j++) {
      const craft *o = &G.c[j];
      if (o == c || o->air || o->speed < 8) continue;
      float osy, ocy;
      cw_sincos(o->yaw, &osy, &ocy);
      float dx = c->x - o->x, dz = c->z - o->z, back = -(dx * osy + dz * ocy);
      if (back < 3 || back > 24) continue;
      float lat = dx * ocy - dz * osy, width = 1.6f + back * 0.16f, off = fabsf(fabsf(lat) - width);
      if (off > 0.9f) continue;
      float k = (1.0f - off / 0.9f) * (1.0f - back / 24.0f) * (o->speed / 28.0f);
      float sgn = lat > 0 ? 1.0f : -1.0f;
      /* outward along the rival's left-right, a lift as the hull rides over */
      c->vx += ocy * sgn * k * 5.0f * dt;
      c->vz += -osy * sgn * k * 5.0f * dt;
      c->vy += k * 7.0f * dt;
      c->wake_hit = 1;
    }
  }
  /* the ground: sand drags, a rising bed pushes out */
  float gy = ground_at(c->x, c->z);
  c->grounded = 0;
  if (gy > c->y - 0.22f) {
    t3_vec3 n = cw_terrain_normal_at(G.land, c->x, c->z);
    float over = gy - (c->y - 0.22f);
    c->y += clampf(over, 0, 0.5f) * 0.7f;
    if (land && c->wet <= 0) c->y = gy + 0.22f;
    if (c->vy < 0) c->vy *= 0.2f;
    c->grounded = clampf(over * 3, 0, 1);
    float k = clampf(1.0f - dt * (1.2f + 1.6f * c->grounded), 0, 1);
    c->vx *= k, c->vz *= k;
    float hspeed = c->vx * n.x + c->vz * n.z;
    if (over > 0.35f) {
      if (hspeed < 0) c->vx -= n.x * hspeed * 1.4f, c->vz -= n.z * hspeed * 1.4f;
      c->vx += n.x * 22.0f * dt, c->vz += n.z * 22.0f * dt;
      if (sp > 6) c->bump = true;
    }
  }
  /* beached: the sand's slope and a helping shove take the craft back toward the water beside the course, gently without
   * throttle, firmly with it */
  if (land) {
    c->beached++;
    float tx = TRACK[c->track_i][0] - c->x, tz = TRACK[c->track_i][1] - c->z, tl = sqrtf(tx * tx + tz * tz);
    if (tl > 1) {
      float shove = (c->beached > 40 ? 2.2f : 0.8f) + (c->beached > 40 ? 3.0f * c->in.throttle : 0);
      c->vx += tx / tl * shove * dt, c->vz += tz / tl * shove * dt;
    }
  } else if (c->beached > 0) {
    if (c->beached > 30 && sp > 2) c->escapes++;
    c->beached = 0;
  }
  /* never lost in the world: a soft wall past the course's sea */
  float r2 = c->x * c->x + c->z * c->z;
  if (r2 > 860.0f * 860.0f) {
    float r = sqrtf(r2);
    c->vx -= c->x / r * 8.0f * dt, c->vz -= c->z / r * 8.0f * dt;
  }
  c->boost = clampf(c->boost - dt * 0.6f, 0, 1);
  c->flash_ok = clampf(c->flash_ok - dt * 1.4f, 0, 1);
  c->flash_miss = clampf(c->flash_miss - dt * 1.1f, 0, 1);
  c->kick = clampf(c->kick - dt * 3.0f, 0, 1);
  if (c->style > 0) c->style -= dt;
}

void sim_reset(int state) {
  g_ai_draft_max = 0, g_ram_even = 0; memset(g_drafts, 0, sizeof g_drafts);
  podium_end();
  { extern int32_t g_near_floats; g_near_floats = 0; }
  uint32_t tick = G.tick;
  int level = G.level;
  double wt_extra = G.wt_extra;
  float keep_cam[3] = { G.cam[0], G.cam[1], G.cam[2] };
  /* The title camera can be on the far side of a ramp or island. Cut to
   * the grid before interpolating, just as we do between courses. */
  if (g_cam_cut && (state == RACE_GRID || G.state != RACE_ATTRACT)) keep_cam[0] = keep_cam[1] = keep_cam[2] = 0;
  cw_node water = G.water, camera = G.camera, sun = G.sun, sky = G.sky, clouds = G.clouds, sun_node = G.sun_node;
  cw_terrain *land = G.land;
  hud_race_reset();
  radio_race_reset();
  life_reset();
  memset(g_ride, 0, sizeof g_ride);
  memset(g_verb_n, 0, sizeof g_verb_n);
  g_assist_ticks = 0;
  wx_race_reset();
  g_fly = (fly_probe){ .flights = g_fly.flights }; /* a new race: no flight yet (the count of flights goes on) */
  memset(&G, 0, sizeof G);
  G.tick = tick, G.water = water, G.camera = camera, G.sun = sun, G.sky = sky, G.clouds = clouds, G.sun_node = sun_node, G.land = land;
  G.state = state;
  G.level = level;
  G.wt_extra = wt_extra;
  ramps_place();
  memcpy(G.cam, keep_cam, sizeof keep_cam);
  G.clock = state == RACE_GRID ? -3.6f : 0;
  G.rocket_at = 1, G.rocket_at2 = 1;
  g_seat_cpu[1] = 0;
  view_race_reset();
  float yaw = cw_atan2(START_DX, START_DZ);
  for (int i = 0; i < RACERS; i++) {
    craft *c = &G.c[i];
    int slot = g_grid_on && g_mode == MODE_CHAMPIONSHIP && state == RACE_GRID ? g_grid[i] : i;
    int row = slot / 2, col = slot % 2;
    float back = 6.0f + 9.0f * (float)row + (col ? 3.0f : 0), side = col ? 4.5f : -4.5f;
    c->x = START_X - START_DX * back + START_DZ * side;
    c->z = START_Z - START_DZ * back - START_DX * side;
    c->y = 0.1f;
    c->yaw = yaw;
    c->px = c->x, c->pz = c->z, c->py = c->y, c->pyaw = c->yaw;
    c->human = i == 0 || (i == 1 && PLAYERS == 2);
    static const float skills[RACERS] = { 1.0f, 0.975f, 0.955f, 0.99f, 0.945f, 0.965f };
    c->skill = skills[i];
    c->track_i = TRACK_N - 3;
    c->dist = -back;
    c->lap = -1; /* behind the line: its first crossing begins lap one */
    c->place = slot + 1;
    G.order[slot] = i;
    /* a time trial: the others stay home, out of the world */
    if (!racer_on(i)) { c->x = c->px = 3000.0f + 40.0f * (float)i, c->z = c->pz = 3000.0f; c->y = c->py = -60.0f; c->dist = -1e6f; }
  }
  if (state == RACE_ATTRACT && cw_node_valid(G.water)) sim_place(COURSE_LEN * 0.2f);
}

/* the sea builds lap by lap (the waves are properties: the surface and every height query read them at once) */
static void weather(void) {
  float lead = 0;
  for (int i = 0; i < RACERS; i++) if (racer_on(i) && G.c[i].dist > lead) lead = G.c[i].dist;
  float t = G.state == RACE_ATTRACT ? 0.75f : clampf(lead / (COURSE_LEN * (float)LAPS), 0, 1);
  float target = DEF->swell[0] + (DEF->swell[1] - DEF->swell[0]) * t;
  G.swell += (target - G.swell) * 0.004f;
  if (G.swell < DEF->swell[0]) G.swell = target;
#ifdef JETSKI_AUTOPILOT
  { const char *e = cw_test_env("JETSKI_SWELL"); if (e) G.swell = (float)atof(e); } /* a gate switch, from frame 2 */
#endif
  /* difficulty: the sea itself is bigger */
  static const float DIFF_SEA[3] = { 0.8f, 1.0f, 1.18f };
  if (g_swell_hold > 0) G.swell = g_swell_hold;
  float a = G.swell * DIFF_SEA[g_difficulty];
  static const char *const WAVE[4] = { "wave0", "wave1", "wave2", "wave3" };
  /* the day's weather: a calm, a chop or a storm on top of the course as made (weather.c) */
  for (int i = 0; i < 4; i++) {
    const float *w = DEF->waves[i];
    cw_node_set(G.water, WAVE[i], cw_val_vec4(w[0], w[1], (w[2] + w[3] * a) * wx_wave_k(i), w[4] * wx_steep_k(i)));
  }
  /* the tide comes in over the race; a rough sea stands higher on the shore than a calm one */
  G.tide = g_tide_hold > -90 ? g_tide_hold : DEF->tide[0] + (DEF->tide[1] - DEF->tide[0]) * t + wx_surge();
  cw_node3d_set_position(G.water, (t3_vec3){ 0, G.tide, 0 });
}

/* the human lined up with the hook's way through, at speed */
void sim_hook_start(float back) {
  craft *c = &G.c[0];
  c->x = c->px = DEF->hook.x - DEF->hook.dirx * back, c->z = c->pz = DEF->hook.z - DEF->hook.dirz * back;
  c->y = c->py = cw_water_height_at(G.water, c->x, c->z, cw_water_time(G.water));
  c->yaw = c->pyaw = cw_atan2(DEF->hook.dirx, DEF->hook.dirz), c->pitch = c->roll = c->pr = c->rr = 0;
  c->vx = DEF->hook.dirx * 24, c->vz = DEF->hook.dirz * 24, c->vy = 0, c->spill = 0;
  c->lap = 0;
  G.cam[0] = 0, G.look[0] = 0;
}

void sim_ramp_start(int r, float back, float aside) {
  float sy, cy;
  cw_sincos(G.ramp_yaw[r], &sy, &cy);
  craft *c = &G.c[0];
  back += ramp_hl(r); /* from its low end */
  c->x = c->px = G.ramp_x[r] - sy * back - cy * aside, c->z = c->pz = G.ramp_z[r] - cy * back + sy * aside;
  c->y = c->py = cw_water_height_at(G.water, c->x, c->z, cw_water_time(G.water));
  c->yaw = c->pyaw = G.ramp_yaw[r], c->pitch = c->roll = c->pr = c->rr = 0;
  c->vx = sy * 24, c->vz = cy * 24, c->vy = 0;
  c->air_max = 0, c->air_time = 0, c->air = false, c->spill = 0;
  G.cam[0] = 0, G.look[0] = 0;
}

/* the human's seat just past the buoy before ramp r, at race speed on the line, with the ramp moved aside metres if asked (the control) */
/* beside ramp r, aimed square at its side at 25 m/s, for the crash gate */
void sim_ramp_side(int r, float across) {
  float sy, cy;
  cw_sincos(G.ramp_yaw[r], &sy, &cy);
  float rx = -cy, rz = sy;
  craft *c = &G.c[0];
  /* on its upper half, where the side stands out of the water; across 1 is square, less is a glance */
  float al = 12.0f - 15.0f * sqrtf(1.0f - across * across) / fmaxf(across, 0.05f);
  c->x = c->px = G.ramp_x[r] + rx * 24 + sy * al, c->z = c->pz = G.ramp_z[r] + rz * 24 + cy * al;
  c->y = c->py = cw_water_height_at(G.water, c->x, c->z, cw_water_time(G.water));
  float along = sqrtf(1.0f - across * across), dx = -rx * across + sy * along, dz = -rz * across + cy * along;
  c->yaw = c->pyaw = cw_atan2(dx, dz), c->pitch = c->roll = c->pr = c->rr = 0;
  c->vx = dx * 25, c->vz = dz * 25, c->vy = 0;
  c->air = false, c->air_time = 0, c->spill = 0;
  G.state = RACE_ON;
  if (G.clock < 1) G.clock = 1;
  G.cam[0] = 0, G.look[0] = 0;
}
void sim_ramp_try(int r, float aside, float look, const float *at) {
  g_try_look = look;
  if (at) G.ramp_x[r] = at[0], G.ramp_z[r] = at[1], G.ramp_yaw[r] = at[2];
  float rs = DEF->ramps[r][3];
  int prev = -1;
  for (int b = 0; b < BUOY_N; b++) if (buoy_on(b) && BUOYS[b][3] < rs - 34) prev = b;
  float s0 = prev >= 0 ? BUOYS[prev][3] + 6 : 6;
  sim_place(s0);
  if (aside != 0) { float sy, cy; cw_sincos(G.ramp_yaw[r], &sy, &cy); G.ramp_x[r] += -cy * aside, G.ramp_z[r] += sy * aside; }
  craft *c = &G.c[0];
  c->next_buoy = prev >= 0 ? buoy_next(prev) : 0;
  g_try_prev = prev;
  c->meter = 5;
  G.state = RACE_ON;
  if (G.clock < 1) G.clock = 1;
  g_try_ramp = r, g_try_res = 0, g_try_hit = 0, try_r0 = c->ramps, try_m0 = c->misses, try_t0 = (int)G.tick;
}
/* 1: over the ramp, then past the next buoy on its right side. -1: a buoy missed. -2: time ran out with the ramp not reached. -3: over it, then nothing passed */
static void ramp_try_tick(void) {
  if (g_try_ramp < 0 || g_try_res) return;
  const craft *c = &G.c[0];
  if (c->misses > try_m0) { g_try_res = -1; g_try_missed = c->next_buoy; return; }
  if (!g_try_hit && c->ramps > try_r0) {
    /* this ramp, not a neighbour: the craft is over it when the count goes up */
    float sy, cy;
    cw_sincos(G.ramp_yaw[g_try_ramp], &sy, &cy);
    float dx = c->x - G.ramp_x[g_try_ramp], dz = c->z - G.ramp_z[g_try_ramp], al = dx * sy + dz * cy, la = dx * -cy + dz * sy;
    if (al > -ramp_hl(g_try_ramp) - 6 && al < ramp_hl(g_try_ramp) + 40 && la > -ramp_hw(g_try_ramp) - 3 && la < ramp_hw(g_try_ramp) + 3) g_try_hit = 1, try_p0 = c->passes;
    else try_r0 = c->ramps;
  }
  if (g_try_hit && c->passes > try_p0) { g_try_res = 1; return; }
  if ((int)G.tick - try_t0 > 1500) g_try_res = g_try_hit ? -3 : -2;
}

/* the human and the first rival about to meet at speed; kind 0 the rival into the human's flank, 1 head on, 2 alongside, a rub. The others out of the way */
void sim_ram_setup(int kind) {
  craft *a = &G.c[0], *b = &G.c[1];
  float sy, cy;
  cw_sincos(a->yaw, &sy, &cy);
  float rx = -cy, rz = sy, v = 28;
  for (int i = 2; i < RACERS; i++) { G.c[i].x += sy * 200, G.c[i].z += cy * 200, G.c[i].px = G.c[i].x, G.c[i].pz = G.c[i].z; }
  a->vx = sy * v, a->vz = cy * v, a->vy = 0;
  float bx, bz, dx, dz;
  if (kind == 0) bx = a->x + rx * 9.2f + sy * 7, bz = a->z + rz * 9.2f + cy * 7, dx = -rx, dz = -rz; /* its nose reaches the human's flank */
  else if (kind == 1) bx = a->x + sy * 14, bz = a->z + cy * 14, dx = -sy, dz = -cy;
  else bx = a->x + rx * 2.6f, bz = a->z + rz * 2.6f, dx = sy, dz = cy;
  b->x = b->px = bx, b->z = b->pz = bz, b->y = b->py = a->y;
  b->vx = dx * v, b->vz = dz * v, b->vy = 0;
  if (kind == 2) b->vx += -rx * 2.5f, b->vz += -rz * 2.5f;
  b->yaw = b->pyaw = cw_atan2(dx, dz), b->pitch = b->roll = b->pr = b->rr = 0, b->spill = 0;
  a->spill = 0, g_ram_setup = 40, g_ram_even = 1; /* (the meeting's two riders on even ratings: the collision gate measures the hit, not the riders) */
}

/* every racer to a place on the course, at speed */
float g_place_gap = 11.0f, g_place_side = 3.0f; /* debug (warp): metres between racers along the course, and either side of it */
void sim_place(float s) {
  for (int i = 0; i < RACERS; i++) {
    craft *c = &G.c[i];
    float x, z, dx, dz, side = i % 2 ? g_place_side : -g_place_side;
    track_at(s - (float)i * g_place_gap, &x, &z, &dx, &dz);
    c->x = c->px = x + dz * side;
    c->z = c->pz = z - dx * side;
    c->y = c->py = cw_water_height_at(G.water, c->x, c->z, cw_water_time(G.water));
    c->yaw = c->pyaw = cw_atan2(dx, dz);
    c->vx = dx * 22, c->vz = dz * 22, c->vy = 0;
    c->track_i = (int)(s / COURSE_LEN * (float)TRACK_N) % TRACK_N;
    if (c->track_i < 0) c->track_i += TRACK_N;
    for (int b = 0; b < BUOY_N; b++) if (buoy_on(b) && BUOYS[b][3] > s - (float)i * g_place_gap) { c->next_buoy = b; break; }
    c->lap = 0;
  }
  G.cam[0] = 0, G.look[0] = 0;
}

/* the course's area: far from the line for five seconds and the race is over, with a warning all the way */
static void out_of_bounds(craft *c, float dt) {
  float tx = c->x - TRACK[c->track_i][0], tz = c->z - TRACK[c->track_i][1];
  if (wx_in_route(c)) { c->out_t = 0; return; } /* in an open short way: on the course */
  if (tx * tx + tz * tz > 110.0f * 110.0f) { c->out_t += dt; if (c->out_t > 5.0f && c->human && !c->dq && !g_no_dq && c->finish <= 0 && g_mode != MODE_STUNT && g_mode != MODE_ROAM) c->dq = 2; }
  else c->out_t = 0;
}

void sim_tick(float dt) {
  G.tick++;
  G.wt = cw_water_time(G.water) + G.wt_extra;
  weather();
  ramps_tick();
  tanker_tick();
  if (wx_rain()) {
    /* a stroke every so often, by the clock, as a glow behind the clouds: it swells over a fifth of a second, holds,
     * and fades over a second and a half with a soft shimmer of distant strokes in it (under 2 Hz and a tenth deep, so
     * it never strobes: no hard on/off, one flash a stroke, a stroke at most every 5 s). The stroke ends inside its
     * 5 s slot, so a slot change never cuts it off. */
    uint32_t slot = (uint32_t)(G.tick / 300u), at = cw_hash32(&slot, sizeof slot, 77u) % 200u, t = G.tick % 300u;
    float e = 0.0f;
    if (t >= at && t < at + 100u) {
      float s = (float)(t - at);
      if (s < 12.0f) { float u = s / 12.0f; e = u * u * (3.0f - 2.0f * u); }
      else if (s < 18.0f) e = 1.0f;
      else { float u = 1.0f - (s - 18.0f) / 82.0f, sn, cs; cw_sincos((s - 18.0f) * (6.2831853f * 1.6f / 60.0f), &sn, &cs); e = u * u * (0.92f + 0.08f * cs); }
    }
    G.flash = e;
  }
  G.clock += dt;
  bool go = G.state != RACE_GRID || G.clock >= 0;
  if (G.state == RACE_GRID && G.clock >= 0) {
    G.state = RACE_ON;
    /* a rocket start: the throttle down in the last beat of the countdown and still down at the green light. Held from the start of the count, it is a plain start */
    for (int p = 0; p < PLAYERS; p++) { craft *h = &G.c[p]; float ra = p ? G.rocket_at2 : G.rocket_at;
      g_ev_seat = p;
      if (h->in.throttle > 0.5f && ra < 0 && ra >= -ROCKET_WINDOW) { h->turbo_t = 0.35f, h->turbo_hold = 1.0f; if (!p) G.rocket = 1; ev_push(EV_ROCKET, 0, h->x, h->z); }
      /* held through the count past the gauge's red: the pump cavitates and the craft bogs for a moment. Let go and press again to clear it */
      else if (g_rev_bog && h->in.throttle > 0.5f && ra < -REV_OVER && !seat_driven()) { h->bog_t = BOG_TIME; if (!p) G.bog = 1; ev_push(EV_BOG, 0, h->x, h->z); } }
    g_ev_seat = 0;
    cw_log(CW_LOG_INFO, "jetski: course %s, green light, graphics %s%s", DEF->name, cw_quality_name(cw_quality_get()), cw_quality_is_auto() ? " (Auto)" : "");
  }
  for (int i = 0; i < RACERS; i++) {
    craft *c = &G.c[i];
    if (!racer_on(i) || g_podium_on) continue; /* on the podium the craft are parked (podium.c) */
    g_ev_seat = i;
    bool ai = !c->human || G.state == RACE_ATTRACT || g_try_ramp >= 0 || (i == 1 && g_seat_cpu[1]);
    if (g_ram_setup > 0 && i < 2) ai = false, c->in.steer = 0, c->in.lean = 0, c->in.throttle = 1, c->in.trick = false;
#ifdef JETSKI_AUTOPILOT
    ai = true;
#endif
    if (c->finish > 0) ai = true;
    if (ai) computer(c, i);
    /* autosteer 1: the computer steers the human seat and the pad keeps its trick button, for the trick gate */
    else if (g_autosteer && c->human) { bool t = c->in.trick; computer(c, i); c->in.trick = t; }
    /* the steering assist (menu): with the stick let go, the computer's line steers you, gently; your own stick always wins */
    else if (g_assist && c->human && G.state == RACE_ON && fabsf(c->in.steer) < 0.15f) {
      craft_input keep = c->in; computer(c, i);
      float s = c->in.steer * 0.85f; c->in = keep; c->in.steer = s; g_assist_ticks++;
    }
    if (c->human && G.state == RACE_GRID) { float *ra = i ? &G.rocket_at2 : &G.rocket_at; if (c->in.throttle > 0.5f) { if (*ra > 0) *ra = G.clock; } else *ra = 1; }
    if (!go) c->in.throttle = 0;
    craft_tick(c, i, dt);
    c->ok_tick = 0;
    if (go && G.state != RACE_DONE) {
      track_update(c);
      buoys(c);
      if (G.state == RACE_ON) out_of_bounds(c, dt);
    }
  }
  g_ev_seat = 0;
  podium_tick();
  /* craft shoulder each other aside, they do not pass through */
  for (int i = 0; i < RACERS && !g_podium_on; i++)
    for (int j = i + 1; j < RACERS; j++) {
      craft *a = &G.c[i], *b = &G.c[j];
      float dx = b->x - a->x, dz = b->z - a->z, d2 = dx * dx + dz * dz;
      if (d2 > 2.2f * 2.2f || d2 < 1e-4f) continue;
      float d = sqrtf(d2), push = (2.2f - d) * 0.5f, nx = dx / d, nz = dz / d;
      a->x -= nx * push, a->z -= nz * push, b->x += nx * push, b->z += nz * push;
      float rel = (b->vx - a->vx) * nx + (b->vz - a->vz) * nz;
      if (rel < -RAM_MIN && G.state == RACE_ON) ram(a, b, nx, nz, -rel, i, j);
      if (rel < 0) a->vx += nx * rel * 0.5f, a->vz += nz * rel * 0.5f, b->vx -= nx * rel * 0.5f, b->vz -= nz * rel * 0.5f;
      a->kick = clampf(a->kick + 0.2f, 0, 1), b->kick = clampf(b->kick + 0.2f, 0, 1);
    }
  /* places */
  for (int i = 0; i < RACERS; i++) G.order[i] = i;
  for (int a = 1; a < RACERS; a++) {
    int v = G.order[a], b = a;
    float dv = G.c[v].finish > 0 ? 1e6f - G.c[v].finish : G.c[v].dist;
    while (b > 0) {
      int u = G.order[b - 1];
      float du = G.c[u].finish > 0 ? 1e6f - G.c[u].finish : G.c[u].dist;
      if (du >= dv) break;
      G.order[b] = u;
      b--;
    }
    G.order[b] = v;
  }
  /* a place a person is told about has held for three quarters of a second */
  for (int p = 0; p < PLAYERS; p++) { craft *h = &G.c[p];
    g_ev_seat = p;
    int now = h->place;
    if (h->shown_place == 0) h->shown_place = h->want_place = now;
    if (now != h->want_place) g_raw_flips++, h->want_place = now, h->place_ticks = 0; else if (h->place_ticks < 1000) h->place_ticks++;
    if (h->want_place != h->shown_place && h->place_ticks >= g_place_hold) { ev_push(h->want_place < h->shown_place ? EV_GAIN : EV_LOSE, h->want_place, h->x, h->z); h->shown_place = h->want_place; h->place_changes++; } }
  g_ev_seat = 0;
  for (int i = 0; i < RACERS; i++) G.c[G.order[i]].place = i + 1;
  /* over the line: a few seconds of the finish while the rivals race on for their own times, then the results */
  /* with two players: over once both are in (or out), or half a minute after the first was over the line; the other then
   * gets the time their pace would have made, as the rivals do */
  bool over = true, any_in = false, all_in = true;
  for (int p = 0; p < PLAYERS; p++) { const craft *h = &G.c[p]; if (!h->dq) over = false; if (h->finish > 0 && !h->dq) any_in = true; if (h->finish <= 0 && !h->dq) all_in = false; }
  if (G.state == RACE_ON && any_in && !over) {
    G.fin_t += dt;
    bool all = true;
    for (int i = 1; i < RACERS; i++) if (racer_on(i) && G.c[i].finish <= 0) all = false;
    over = (all_in && (G.fin_t >= g_finish_hold || (all && G.fin_t >= fminf(3.0f, g_finish_hold)))) || G.fin_t >= 30.0f;
  }
  if (G.state == RACE_ON && over) {
    G.state = RACE_DONE;
    G.done_after = G.fin_t;
    for (int i = 1; i < RACERS; i++) if (racer_on(i) && G.c[i].finish > 0) G.real_finishes++;
    cw_log(CW_LOG_INFO, "jetski: course %s, race over", DEF->name);
    /* the sim stops here, so those still out get the time their pace would have made: the results had blanks for everyone behind a winner */
    for (int i = 1; i < RACERS; i++) { craft *o = &G.c[i]; if (racer_on(i) && o->finish <= 0) { float left = (float)LAPS * COURSE_LEN - o->dist, pace = fmaxf(o->dist / fmaxf(G.clock, 1.0f), 8.0f); o->finish = G.clock + left / pace; } }
    for (int i = 0; i < RACERS; i++) g_finish_times[i] = racer_on(i) ? G.c[i].finish : 0;
  }
  /* the attract loop races on and on, and stays out where the swell is */
  if (G.state == RACE_ATTRACT && G.c[G.order[0]].lap >= 1) for (int i = 0; i < RACERS; i++) G.c[i].lap = -1;
  wx_tick(dt);
  ramp_try_tick();
  if (g_ram_setup > 0) g_ram_setup--;
  /* the craft gate's measures (main.c trial): top speed; the clock at the first throttle and the time from it to planing;
   * over a full-lock turn held past its first second, the path's length and turn, so its radius and speed */
  { extern int g_trial; extern float g_tr[8];
    const craft *h = &G.c[0];
    static float lock_t, last_heading;
    if (g_trial && G.state == RACE_ON) {
      if (fabsf(h->in.steer) > 0.9f) g_tr[7] = 1; /* top speed is the straight run's, before the first turn */
      if (!h->air && g_tr[7] == 0 && h->speed > g_tr[0]) g_tr[0] = h->speed;
      if (g_tr[1] <= 0 && h->in.throttle > 0.5f) g_tr[1] = G.clock;
      if (g_tr[6] <= 0 && g_tr[1] > 0 && h->plane > 0.9f) g_tr[6] = G.clock - g_tr[1];
      float hd = cw_atan2(h->vx, h->vz);
      if (fabsf(h->in.steer) > 0.9f && h->speed > 6 && !h->air) {
        lock_t += dt;
        if (lock_t > 1.0f) { g_tr[2] += h->speed * dt; g_tr[3] += fabsf(wrap_pi(hd - last_heading)); g_tr[4] = g_tr[2] / fmaxf(g_tr[3], 1e-3f); g_tr[5] = g_tr[2] / fmaxf(lock_t - 1.0f, 1e-3f); }
      } else lock_t = 0;
      last_heading = hd;
    } }
  /* how close the nearest rival is, for the pack gate */
  if (G.state == RACE_ON) { float n = 1e9f; for (int i = 1; i < RACERS; i++) if (racer_on(i)) n = fminf(n, fabsf(G.c[i].dist - G.c[0].dist)); g_near = n; if (n < 1e8f) g_near_sum += n, g_near_n++; }
  if (g_hold_ticks > 0) g_hold_ticks--;
  /* how the player's race goes (the newcomer gate's report): seconds off the plane on the water, seconds sliding (scrubbing
   * speed), seconds from the green light to 10 m/s, seconds racing */
  { const craft *h = &G.c[0];
    if (G.state == RACE_ON && h->finish <= 0) {
      g_ride[3] += dt;
      if (!h->air && h->spill <= 0 && h->dive_t <= 0 && h->plane < 0.9f) g_ride[0] += dt;
      if (!h->air && fabsf(h->slip) > 3.5f) g_ride[1] += dt;
      if (g_ride[2] <= 0 && h->speed > 10) g_ride[2] = G.clock;
    } }
  { craft *h = &G.c[0]; if (G.state == RACE_ON && h->speed < 3) { h->slow3_ticks++; if (h->slow3_ticks > h->slow_max) h->slow_max = h->slow3_ticks; } else h->slow3_ticks = 0; }
  G.ai_ramps = G.ai_big_ramps = G.ai_spills = G.ai_misses = G.ai_passes = G.ai_walls = 0;
  for (int i = 1; i < RACERS; i++) { craft *c = &G.c[i]; if (G.state == RACE_ON && c->speed < 2 && c->spill <= 0) { c->slow_ticks++; if (c->slow_ticks > G.ai_stuck) { G.ai_stuck = c->slow_ticks; g_stuck_at[0] = c->x, g_stuck_at[1] = c->z, g_stuck_at[2] = (float)i, g_stuck_at[3] = (float)c->track_i; g_stuck_at[4] = c->wake_on ? 1.0f : 0.0f; g_stuck_at[5] = hypotf(c->x - G.tanker[0], c->z - G.tanker[1]); g_stuck_at[6] = c->in.steer; g_stuck_at[7] = c->spill + 10.0f * (float)c->spills; } } else c->slow_ticks = 0; G.ai_ramps += c->ramps, G.ai_big_ramps += c->big_ramps, G.ai_spills += c->spills, G.ai_misses += c->misses, G.ai_passes += c->passes, G.ai_walls += c->wall_hits; }
  uint32_t h = G.tick;
  for (int i = 0; i < RACERS; i++) {
    h = cw_hash32(&G.c[i].x, sizeof(float) * 6, h);
    h = cw_hash32(&G.c[i].yaw, sizeof(float) * 3, h);
  }
  G.sim_hash = h;
  fly_probe_tick();
}

/* the player's latest flight, measured every tick (game.h fly_probe) */
fly_probe g_fly;
void fly_probe_tick(void) {
  const craft *c = &G.c[0];
  fly_probe *f = &g_fly;
  float h = c->y - sit_lift() - c->surf;
  if (c->air && c->air_time > 0.05f && h > 1.5f && (f->tick == 0 || f->land_tick != 0)) {
    *f = (fly_probe){ .tick = (int32_t)G.tick, .flights = f->flights + 1, .low = h, .tricks0 = c->tricks, .last_pitch = c->pitch, .last_roll = c->roll };
    return;
  }
  if (f->tick == 0) return;
  if (h < f->low) f->low = h;
  if (rider_foot_side[0] > f->foot) f->foot = rider_foot_side[0];
  if (f->turning == 0 && c->in.trick && c->tricks == f->tricks0) f->turning = 1;
  if (f->turning == 1) {
    f->turn_pitch += wrap_pi(c->pitch - f->last_pitch), f->turn_roll += wrap_pi(c->roll - f->last_roll);
    if (c->tricks > f->tricks0) f->turning = 2;
  }
  f->last_pitch = c->pitch, f->last_roll = c->roll;
  if (c->air_time == 0 && !c->air && f->land_tick == 0) f->land_tick = (int32_t)G.tick;
  if (c->air_time == 0 && c->dive_t <= 0) f->down_ticks++;
  else f->down_ticks = 0;
}

/* weather.c reaches these */
void sim_solid_circle(craft *c, float x, float z, float r) {
  float dx = c->x - x, dz = c->z - z, d2 = dx * dx + dz * dz;
  if (d2 > r * r || d2 < 1e-6f) return;
  float d = sqrtf(d2), nx = dx / d, nz = dz / d, push = fminf(r - d, 0.6f) * 1.02f;
  c->x += nx * push, c->z += nz * push;
  craft_hit(c, nx, nz);
}
void sim_craft_hit(craft *c, float nx, float nz) { craft_hit(c, nx, nz); }
/* through a short way: onto the course at s_out, its marks from there, as the arch does */
void sim_shortcut(craft *c, float s_out) {
  c->shortcuts++;
  c->flash_short = 1;
  c->track_i = (int)(s_out / COURSE_LEN * (float)TRACK_N) % TRACK_N;
  for (int b = 0; b < BUOY_N; b++) if (buoy_on(b) && BUOYS[b][3] > s_out) { c->next_buoy = b; break; }
}
