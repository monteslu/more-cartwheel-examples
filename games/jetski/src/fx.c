/* The water thrown about: the rooster tail behind each craft, spray off a carve, a mist that hangs in the low sun, and
 * bursts where something lands. Wakes and foam go into the water's ripple layer. */
#include <math.h>
#include <stdio.h>

#include "cartwheel/environment.h"
#include "cartwheel/input.h"
#include "cartwheel/scene_file.h"
#include "cartwheel/particles.h"
#include "game.h"
#define BUOY_AT(i) (BUOYS[i])

static cw_node rain_n, spume, spume_fine;
static cw_node tail[RACERS], mist[RACERS], side_spray, bursts, burst_mist, sheet[2], sheet_fine[2];
/* the white water along a hull's waterline: a thin strip of soft foam that hugs the hull where it meets the water, broad
 * and bright at speed (the contact hidden under aerated water), a narrow lace at a crawl. The players' craft (seats 0 and 1).
 * sw skirt 0: none (the hull-wet gate's control); sw skirt 2: full white at any speed, at rest too (its coverage control) */
static cw_node skirt[2];
int g_skirt = 1;
int32_t g_skirt_alive; /* the human's skirt particles alive now (debug fx.skirt_alive) */

static cw_node emitter(cw_node parent, const char *name, int amount, float life, float size, const char *ramp, const char *curve, int seed, bool stretched) {
  cw_node n = cw_node_new("GPUParticles3D", name);
  cw_node_set(n, "amount", cw_val_int(amount));
  cw_node_set(n, "lifetime", cw_val_float(life));
  cw_node_set(n, "lifetime_random", cw_val_float(0.35f));
  cw_node_set(n, "size", cw_val_float(size));
  cw_node_set(n, "size_random", cw_val_float(0.55f));
  cw_node_set(n, "color_ramp", cw_val_string(ramp));
  if (curve) cw_node_set(n, "size_curve", cw_val_string(curve));
  cw_node_set(n, "seed", cw_val_int(seed));
  cw_node_set(n, "emitting", cw_val_bool(false));
  cw_node_set(n, "blend", cw_val_enum("ALPHA"));
  cw_node_set(n, "gravity", cw_val_vec3(0, -9.8f, 0));
  if (stretched) {
    cw_node_set(n, "draw_mode", cw_val_enum("STRETCHED"));
    cw_node_set(n, "stretch", cw_val_float(0.006f));
  }
  cw_node_add_child(parent, n);
  return n;
}

void fx_init(cw_node parent) {
  for (int i = 0; i < RACERS; i++) {
    int amount = i == 0 ? 1100 : 300;
    tail[i] = emitter(parent, i ? "TailAI" : "Tail", amount, 1.1f, 0.013f, "0 1 1 1 0.95, 0.5 0.95 0.97 1 0.7, 1 0.9 0.95 1 0", NULL, 100 + i, true);
    cw_node_set(tail[i], "energy", cw_val_float(1.7f));
    cw_node_set(tail[i], "spread", cw_val_float(16));
    cw_node_set(tail[i], "camera_fade", cw_val_float(6));
    cw_node_set(tail[i], "emission_shape", cw_val_enum("SPHERE"));
    cw_node_set(tail[i], "emission_radius", cw_val_float(0.14f));
    mist[i] = emitter(parent, i ? "MistAI" : "Mist", i == 0 ? 90 : 26, 1.5f, 0.9f, "0 1 1 1 0, 0.12 1 1 1 0.16, 1 1 1 1 0", "0 0.35, 0.5 1, 1 1.8", 200 + i, false);
    cw_node_set(mist[i], "texture", cw_val_string("effects/mist.png"));
    cw_node_set(mist[i], "gravity", cw_val_vec3(0, -0.7f, 0));
    cw_node_set(mist[i], "damping", cw_val_float(1.5f));
    cw_node_set(mist[i], "sort", cw_val_bool(i == 0));
    cw_node_set(mist[i], "soft_distance", cw_val_float(0.6f));
    cw_node_set(mist[i], "camera_fade", cw_val_float(5.5f));
    cw_node_set(mist[i], "spread", cw_val_float(40));
    cw_node_set(mist[i], "emission_shape", cw_val_enum("SPHERE"));
    cw_node_set(mist[i], "emission_radius", cw_val_float(0.35f));
  }
  /* the sheets a planing hull throws to each side: soft broad curtains with fine droplets flying out of their tops */
  for (int s = 0; s < 2; s++) {
    sheet[s] = emitter(parent, s ? "SheetR" : "SheetL", 188, 0.51f, 0.53f, "0 1 1 1 0, 0.15 1 1 1 0.058, 0.6 1 1 1 0.028, 1 1 1 1 0", "0 0.3, 0.4 1, 1 1.5", 600 + s, false);
    cw_node_set(sheet[s], "texture", cw_val_string("effects/mist.png"));
    cw_node_set(sheet[s], "camera_fade", cw_val_float(2.2f));
    cw_node_set(sheet[s], "soft_distance", cw_val_float(0.3f));
    cw_node_set(sheet[s], "energy", cw_val_float(1.15f));
    /* At racing speed the hull advances nearly half a metre per tick.
     * Overlap the emission sites so the spray forms a continuous fan. */
    cw_node_set(sheet[s], "emission_shape", cw_val_enum("BOX"));
    cw_node_set(sheet[s], "emission_extents", cw_val_vec3(0.31f, 0.055f, 0.31f));
    cw_node_set(sheet[s], "spread", cw_val_float(24));
    sheet_fine[s] = emitter(parent, s ? "SheetFineR" : "SheetFineL", 520, 0.7f, 0.017f, "0 1 1 1 0.9, 0.6 1 1 1 0.6, 1 1 1 1 0", NULL, 620 + s, true);
    cw_node_set(sheet_fine[s], "energy", cw_val_float(1.6f));
    cw_node_set(sheet_fine[s], "spread", cw_val_float(18));
    cw_node_set(sheet_fine[s], "camera_fade", cw_val_float(5.5f));
  }
  rain_n = emitter(parent, "Rain", 3000, 0.62f, 0.02f, "0 0.8 0.86 0.95 0, 0.1 0.82 0.88 0.96 0.75, 1 0.82 0.88 0.96 0.5", NULL, 900, true);
  cw_node_set(rain_n, "stretch", cw_val_float(0.022f));
  cw_node_set(rain_n, "gravity", cw_val_vec3(5, -46, -3));
  cw_node_set(rain_n, "emission_shape", cw_val_enum("SPHERE"));
  cw_node_set(rain_n, "emission_radius", cw_val_float(24));
  cw_node_set(rain_n, "energy", cw_val_float(1));
  cw_node_set(rain_n, "spread", cw_val_float(180));
  /* a storm's spume: foam and spray torn off the crests and carried downwind, low over the water around the view */
  spume = emitter(parent, "Spume", 420, 1.4f, 0.75f, "0 1 1 1 0, 0.2 1 1 1 0.07, 0.7 1 1 1 0.04, 1 1 1 1 0", "0 0.5, 0.5 1, 1 2.2", 950, false);
  cw_node_set(spume, "texture", cw_val_string("effects/mist.png"));
  cw_node_set(spume, "emission_shape", cw_val_enum("BOX"));
  cw_node_set(spume, "emission_extents", cw_val_vec3(34, 0.8f, 34));
  cw_node_set(spume, "spread", cw_val_float(12));
  cw_node_set(spume, "damping", cw_val_float(0.4f));
  cw_node_set(spume, "soft_distance", cw_val_float(0.8f));
  cw_node_set(spume, "camera_fade", cw_val_float(14));
  spume_fine = emitter(parent, "SpumeFine", 1400, 1.0f, 0.012f, "0 1 1 1 0, 0.15 0.95 0.97 1 0.7, 1 0.9 0.95 1 0", NULL, 951, true);
  cw_node_set(spume_fine, "emission_shape", cw_val_enum("BOX"));
  cw_node_set(spume_fine, "emission_extents", cw_val_vec3(26, 0.5f, 26));
  cw_node_set(spume_fine, "spread", cw_val_float(10));
  cw_node_set(spume_fine, "camera_fade", cw_val_float(4));
  for (int s = 0; s < 2; s++) {
    skirt[s] = emitter(parent, s ? "SkirtB" : "SkirtA", 150, 0.5f, 0.2f, "0 1 1 1 0, 0.12 1 1 1 0.44, 0.55 0.97 0.99 1 0.26, 1 0.95 0.98 1 0", "0 0.45, 0.25 1, 1 1.35", 660 + s, false);
    cw_node_set(skirt[s], "texture", cw_val_string("effects/mist.png"));
    cw_node_set(skirt[s], "local_coords", cw_val_bool(true));
    cw_node_set(skirt[s], "emission_shape", cw_val_enum("BOX"));
    cw_node_set(skirt[s], "emission_extents", cw_val_vec3(0.56f, 0.02f, 1.3f));
    cw_node_set(skirt[s], "soft_distance", cw_val_float(0.12f));
    cw_node_set(skirt[s], "camera_fade", cw_val_float(1.5f));
    cw_node_set(skirt[s], "gravity", cw_val_vec3(0, -0.4f, 0));
    cw_node_set(skirt[s], "direction", cw_val_vec3(0, 1, 0));
    cw_node_set(skirt[s], "spread", cw_val_float(80));
    cw_node_set(skirt[s], "speed_min", cw_val_float(0.05f));
    cw_node_set(skirt[s], "speed_max", cw_val_float(0.3f));
  }
  side_spray = emitter(parent, "Carve", 1000, 0.7f, 0.012f, "0 1 1 1 0.9, 0.6 0.95 0.97 1 0.6, 1 0.9 0.95 1 0", NULL, 300, true);
  cw_node_set(side_spray, "energy", cw_val_float(1.6f));
  cw_node_set(side_spray, "spread", cw_val_float(24));
  cw_node_set(side_spray, "camera_fade", cw_val_float(6.5f));
  bursts = emitter(parent, "Bursts", 2400, 1.2f, 0.016f, "0 1 1 1 1, 0.6 0.95 0.97 1 0.7, 1 0.9 0.95 1 0", NULL, 400, true);
  cw_node_set(bursts, "bursts", cw_val_int(8));
  cw_node_set(bursts, "explosiveness", cw_val_float(1));
  cw_node_set(bursts, "one_shot", cw_val_bool(true));
  cw_node_set(bursts, "direction", cw_val_vec3(0, 1, 0));
  cw_node_set(bursts, "spread", cw_val_float(50));
  cw_node_set(bursts, "speed_min", cw_val_float(3));
  cw_node_set(bursts, "speed_max", cw_val_float(9));
  cw_node_set(bursts, "energy", cw_val_float(1.7f));
  cw_node_set(bursts, "camera_fade", cw_val_float(3));
  burst_mist = emitter(parent, "BurstMist", 128, 2.0f, 1.5f, "0 1 1 1 0, 0.1 1 1 1 0.26, 1 1 1 1 0", "0 0.4, 0.5 1, 1 1.9", 500, false);
  cw_node_set(burst_mist, "texture", cw_val_string("effects/mist.png"));
  cw_node_set(burst_mist, "bursts", cw_val_int(8));
  cw_node_set(burst_mist, "explosiveness", cw_val_float(1));
  cw_node_set(burst_mist, "one_shot", cw_val_bool(true));
  cw_node_set(burst_mist, "gravity", cw_val_vec3(0, -0.8f, 0));
  cw_node_set(burst_mist, "damping", cw_val_float(1.3f));
  cw_node_set(burst_mist, "direction", cw_val_vec3(0, 1, 0));
  cw_node_set(burst_mist, "spread", cw_val_float(70));
  cw_node_set(burst_mist, "speed_min", cw_val_float(1));
  cw_node_set(burst_mist, "speed_max", cw_val_float(4));
  cw_node_set(burst_mist, "soft_distance", cw_val_float(0.8f));
  cw_node_set(burst_mist, "camera_fade", cw_val_float(6));
  cw_node_set(burst_mist, "sort", cw_val_bool(true));
}

/* a squall's rain: a cloud of streaks that stays round the camera */
static void rain_tick(void) {
  if (!cw_node_valid(rain_n)) return;
  static bool was;
  static int wind_key = -1;
  bool on = wx_rain();
  if (on != was) { cw_node_set(rain_n, "emitting", cw_val_bool(on)); cw_node_set(spume, "emitting", cw_val_bool(on)); cw_node_set(spume_fine, "emitting", cw_val_bool(on)); was = on; }
  float wxv, wzv;
  wx_wind(&wxv, &wzv);
  /* the wind slants the rain and carries the spray: set when the weather changes */
  int key = G.level * 16 + wx_now();
  if (key != wind_key) {
    wind_key = key;
    cw_node_set(rain_n, "gravity", cw_val_vec3(wxv * 0.6f, -46, wzv * 0.6f));
    cw_value gv = cw_val_vec3(wxv * 0.12f, -9.8f, wzv * 0.12f);
    for (int i = 0; i < RACERS; i++) cw_node_set(tail[i], "gravity", gv);
    cw_node_set(side_spray, "gravity", gv);
    float l = sqrtf(wxv * wxv + wzv * wzv) + 1e-3f;
    cw_node_set(spume, "direction", cw_val_vec3(wxv / l, 0.12f, wzv / l));
    cw_node_set(spume, "speed_min", cw_val_float(l * 0.35f)), cw_node_set(spume, "speed_max", cw_val_float(l * 0.6f));
    cw_node_set(spume, "gravity", cw_val_vec3(0, -0.3f, 0));
    cw_node_set(spume_fine, "direction", cw_val_vec3(wxv / l, 0.3f, wzv / l));
    cw_node_set(spume_fine, "speed_min", cw_val_float(l * 0.5f)), cw_node_set(spume_fine, "speed_max", cw_val_float(l * 0.9f));
    cw_node_set(spume_fine, "gravity", cw_val_vec3(0, -6, 0));
  }
  if (on) {
    cw_node3d_set_position(rain_n, (t3_vec3){ G.look[0] + (G.look[0] - G.cam[0]) * 1.2f - 4, G.cam[1] + 16, G.look[2] + (G.look[2] - G.cam[2]) * 1.2f + 3 });
    /* ahead of the camera, at the water: upwind a little, so it blows through the picture */
    float fx = G.look[0] - G.cam[0], fz = G.look[2] - G.cam[2], fl = sqrtf(fx * fx + fz * fz) + 1e-3f, l = sqrtf(wxv * wxv + wzv * wzv) + 1e-3f;
    float px = G.cam[0] + fx / fl * 40 - wxv / l * 14, pz = G.cam[2] + fz / fl * 40 - wzv / l * 14, h = cw_water_height_at(G.water, px, pz, G.wt);
    cw_node3d_set_position(spume, (t3_vec3){ px, h + 0.6f, pz });
    cw_node3d_set_position(spume_fine, (t3_vec3){ px, h + 0.4f, pz });
  }
}

/* Spray lit by the sun. Particles draw unlit, so each frame the spray is tinted from where the sun stands against the
 * view: looking into a low sun the droplets glow in its colour and bloom (energy over 1), with it behind they are plain
 * white water, and at night they take the dim sky's colour. One colour and one energy a system, set only when they move */
float g_spray_glow;     /* how back-lit the spray is now, 0..1, for the look gate */
static float spray_rgb[3] = { 1, 1, 1 };
/* Spray that swells and fades (sw spray_soft 0: the old spray, the flash sweep's control). Each system's emitting switch is
 * left on while a craft could throw water and the spray is shown through its tint's alpha, eased toward what the hull
 * throws now: in about a tenth of a second up, a quarter down. Switched straight from the hull's contact, a hull skipping
 * over chop or leaning through a turn turned the rooster tail, the side sheets and the carve on and off several times a
 * second, and every switch on starts a system's emission window afresh, killing the particles in the air: the white
 * plume at the bottom of the picture went and came back from one frame to the next (the flash sweep: a sixth of the screen,
 * 4 to 6 flashes a second, bottom left). Off, the emitting switch goes off only after the spray has faded out. The other
 * riders' mist is also finer: two and a half times the puffs at under half the opacity each, the same veil on average
 * but no single big puff against a canyon wall that comes and goes (in Red Reach's pack the riders' mist puffs were
 * four red flashes a second over the red wall), and the side sheets fade from 4 m off the lens instead of 2.2 (by the
 * lens their puffs came and went at the bottom corners, six flashes a second on Crater Atoll) */
int g_spray_soft = 1;
typedef struct spray_ease { float a; bool emit; } spray_ease;
static spray_ease ease_tail[RACERS], ease_mist[RACERS], ease_sheet[2], ease_fine[2], ease_carve;
static void spray_set(cw_node n, spray_ease *e, bool on, float scale, float dt) {
  if (!g_spray_soft) {
    e->a = on ? 1.0f : 0.0f;
    if (e->emit != on) cw_node_set(n, "emitting", cw_val_bool(on)), e->emit = on;
    cw_node_set(n, "color", cw_val_color(spray_rgb[0], spray_rgb[1], spray_rgb[2], 1));
    return;
  }
  float want = on ? scale : 0.0f;
  e->a += (want - e->a) * (1.0f - cw_exp(-dt * (want > e->a ? 9.0f : 4.0f)));
  if (e->a < 0.004f && !on) e->a = 0;
  bool emit = on || e->a > 0;
  if (emit != e->emit) cw_node_set(n, "emitting", cw_val_bool(emit)), e->emit = emit;
  cw_node_set(n, "color", cw_val_color(spray_rgb[0], spray_rgb[1], spray_rgb[2], e->a));
}
int g_spray_lit = 1;    /* sw spray_lit 0: the old flat white spray, the control */
static void spray_light(void) {
  cw_sky_state sk;
  cw_sky_get_state(cw_scene_app_tree(), &sk);
  float vx = G.look[0] - G.cam[0], vy = G.look[1] - G.cam[1], vz = G.look[2] - G.cam[2], vl = sqrtf(vx * vx + vy * vy + vz * vz);
  float back = 0, day = 1;
  t3_color sun = { 1, 1, 1 };
  if (sk.active && vl > 1e-3f) {
    float f = (vx * sk.sun_direction.x + vy * sk.sun_direction.y + vz * sk.sun_direction.z) / vl;
    back = fminf(1.0f, fmaxf(0.0f, (f - 0.15f) / 0.75f));
    back *= back * (3.0f - 2.0f * back);
    /* a low sun lights the spray through more than a high one */
    float low = 1.0f - fminf(1.0f, fmaxf(0.0f, (sk.sun_elevation - 8.0f) / 50.0f));
    back *= 0.45f + 0.55f * low;
    day = fminf(1.0f, fmaxf(0.0f, (sk.sun_elevation + 4.0f) / 14.0f)) * fminf(1.0f, sk.sun_energy / 2.0f);
    float m = fmaxf(sk.sun_color.r, fmaxf(sk.sun_color.g, sk.sun_color.b));
    if (m > 1e-3f) sun = (t3_color){ sk.sun_color.r / m, sk.sun_color.g / m, sk.sun_color.b / m };
  }
  if (!g_spray_lit) back = 0, day = 1;
  g_spray_glow = back * day;
  /* front-lit or overcast: white water a shade under the sky; back-lit: the sun's colour, brighter */
  float k = g_spray_glow, base = 0.55f + 0.45f * day;
  float r = base * (1 - k) + sun.r * k, g = base * (1 - k) + sun.g * k, b = base * (1 - k) * 1.03f + sun.b * k;
  spray_rgb[0] = r, spray_rgb[1] = g, spray_rgb[2] = b;
  static float last[4] = { -1, -1, -1, -1 };
  if (fabsf(r - last[0]) + fabsf(g - last[1]) + fabsf(b - last[2]) + fabsf(k - last[3]) < 0.01f) return;
  last[0] = r, last[1] = g, last[2] = b, last[3] = k;
  cw_value col = cw_val_color(r, g, b, 1);
  for (int i = 0; i < RACERS; i++) {
    cw_node_set(tail[i], "energy", cw_val_float(1.7f + 2.2f * k));
    cw_node_set(mist[i], "energy", cw_val_float(1.0f + 2.6f * k));
  }
  for (int s = 0; s < 2; s++) {
    cw_node_set(sheet[s], "energy", cw_val_float(1.15f + 2.0f * k));
    cw_node_set(sheet_fine[s], "energy", cw_val_float(1.6f + 2.2f * k));
  }
  cw_node_set(side_spray, "energy", cw_val_float(1.6f + 2.2f * k));
  cw_node_set(bursts, "color", col), cw_node_set(bursts, "energy", cw_val_float(1.7f + 2.0f * k));
  cw_node_set(burst_mist, "color", col), cw_node_set(burst_mist, "energy", cw_val_float(1.0f + 2.4f * k));
}

/* Things standing in the sea sit in it: a collar of foam where each ramp leg and each buoy meets the moving surface, thicker
 * as the swell works up and down it. Stamped into the ripple layer each tick near the player (sw waterline 0: none, the control) */
int g_waterline = 1, g_waterline_stamps;
static void waterline_foam(void) {
  g_waterline_stamps = 0;
  if (!g_waterline || G.state == RACE_DONE) return;
  const craft *p = &G.c[0];
  static const float PZ[5] = { -8, 0, 8, 14, 20 }, PX[3] = { -9.75f, 0, 9.75f };
  for (int r = 0; r < RAMPS; r++) {
    float dx = G.ramp_x[r] - p->x, dz = G.ramp_z[r] - p->z;
    if (dx * dx + dz * dz > 140.0f * 140.0f) continue;
    float sy, cy, s = DEF->ramps[r][5] > 0 ? RAMP_BIG_XZ : 1.0f, sv = DEF->ramps[r][5] > 0 ? RAMP_BIG_Y : 1.0f;
    cw_sincos(G.ramp_yaw[r], &sy, &cy);
    for (int a = 0; a < 5; a++) for (int b = 0; b < 3; b++) {
      float xl = PX[b] * s, zl = PZ[a] * s, wx = G.ramp_x[r] + cy * xl + sy * zl, wz = G.ramp_z[r] - sy * xl + cy * zl;
      cw_water_sample w;
      cw_water_sample_at(G.water, wx, wz, G.wt, &w);
      float top = ramp_top_at(r) + ((PZ[a] - RAMP_HALF_LEN_N) * RAMP_SLOPE - 0.5f) * sv;
      if (top < w.height) continue; /* this leg is under its part of the deck below the water */
      cw_water_splash(G.water, wx, wz, 0.95f * s, 0.0f, 0.1f + 0.12f * fminf(1.0f, fabsf(w.velocity.y)));
      cw_water_collar(G.water, wx, wz, 0.18f * s, 0, 0, 0.7f);
      g_waterline_stamps++;
    }
  }
  for (int b = 0; b < BUOY_N; b++) {
    float dx = BUOYS[b][0] - p->x, dz = BUOYS[b][1] - p->z;
    if (dx * dx + dz * dz > 140.0f * 140.0f || !buoy_on(b)) continue;
    cw_water_sample w;
    cw_water_sample_at(G.water, BUOYS[b][0], BUOYS[b][1], G.wt, &w);
    cw_water_splash(G.water, BUOYS[b][0], BUOYS[b][1], 1.1f, 0.0f, 0.08f + 0.12f * fminf(1.0f, fabsf(w.velocity.y)));
    cw_water_collar(G.water, BUOYS[b][0], BUOYS[b][1], 0.5f, 0, 0, 0.7f);
    g_waterline_stamps++;
  }
}

/* Thick white water: the rooster tail's droplets bigger and nearly opaque, its mist and the hull's side sheets twice as
 * dense, so the spray reads as a white plume, not a sprinkle. Set when the switch changes. sw spray_thick 0: the old thin
 * spray, the spray gate's control */
int g_spray_thick = 1;
static void spray_weight(void) {
  static int applied = -1;
  if (applied == g_spray_thick) return;
  applied = g_spray_thick;
  bool t = g_spray_thick != 0;
  for (int i = 0; i < RACERS; i++) {
    cw_node_set(tail[i], "size", cw_val_float(t ? 0.02f : 0.013f));
    cw_node_set(tail[i], "color_ramp", cw_val_string(t ? "0 1 1 1 1, 0.55 0.97 0.98 1 0.88, 1 0.92 0.96 1 0" : "0 1 1 1 0.95, 0.5 0.95 0.97 1 0.7, 1 0.9 0.95 1 0"));
    cw_node_set(mist[i], "size", cw_val_float(t ? 1.25f : 0.9f));
    cw_node_set(mist[i], "color_ramp", cw_val_string(t ? "0 1 1 1 0, 0.12 1 1 1 0.3, 1 1 1 1 0" : "0 1 1 1 0, 0.12 1 1 1 0.16, 1 1 1 1 0"));
  }
  for (int s = 0; s < 2; s++) {
    cw_node_set(sheet[s], "color_ramp", cw_val_string(t ? "0 1 1 1 0, 0.15 1 1 1 0.17, 0.6 1 1 1 0.082, 1 1 1 1 0" : "0 1 1 1 0, 0.15 1 1 1 0.058, 0.6 1 1 1 0.028, 1 1 1 1 0"));
    cw_node_set(sheet_fine[s], "size", cw_val_float(t ? 0.024f : 0.017f));
  }
}
static void spray_soften(void) {
  static int applied = -1;
  int key = g_spray_soft * 2 + g_spray_thick;
  if (applied == key) return;
  applied = key;
  bool k = g_spray_soft != 0, t = g_spray_thick != 0;
  for (int i = 1; i < RACERS; i++) { /* (the other riders' mist: the player's own keeps its thick white plume) */
    int base = 26;
    float top = t ? 0.3f : 0.16f;
    char ramp[96];
    snprintf(ramp, sizeof ramp, "0 1 1 1 0, 0.12 1 1 1 %.3f, 1 1 1 1 0", k ? top * 0.42f : top);
    cw_node_set(mist[i], "amount", cw_val_int(k ? base * 5 / 2 : base));
    cw_node_set(mist[i], "color_ramp", cw_val_string(ramp));
  }
  for (int s = 0; s < 2; s++) cw_node_set(sheet[s], "camera_fade", cw_val_float(k ? 4.0f : 2.2f));
}
void fx_tick(float dt) {
  rain_tick();
  spray_light();
  spray_weight();
  spray_soften();
  for (int i = 0; i < RACERS; i++) {
    craft *c = &G.c[i];
    float sy, cy;
    cw_sincos(c->yaw, &sy, &cy);
    float v = c->speed;
    float k = v / 28.0f * (1.0f + 0.05f * (float)c->meter); /* the spray grows with the meter */
    bool wet = !c->air && c->wet > 0.15f;
    /* the hull's contact eased like the spray (sw spray_soft): what it leaves on the water (the wake's foam and dents, the
     * collar, the waterline skirt) swells and fades with it instead of going on and off as the hull skips over chop */
    static float contact[RACERS];
    if (g_spray_soft) contact[i] += ((wet ? 1.0f : 0.0f) - contact[i]) * (1.0f - cw_exp(-dt * (wet ? 9.0f : 3.0f)));
    else contact[i] = wet ? 1.0f : 0.0f;
    float ct = contact[i];
    bool touch = ct > 0.02f;
    bool on = wet && v > 3 && c->in.throttle > 0.1f;
    /* the jet's rooster tail: up and back, higher with speed */
    t3_vec3 sp = { c->x - sy * 1.65f, c->surf + 0.1f, c->z - cy * 1.65f };
    cw_node3d_set_position(tail[i], sp);
    spray_set(tail[i], &ease_tail[i], on, 1.0f, dt);
    cw_node_set(tail[i], "direction", cw_val_vec3(-sy * 0.45f + c->vx * 0.006f, 0.85f, -cy * 0.45f + c->vz * 0.006f));
    cw_node_set(tail[i], "speed_min", cw_val_float(3.0f + 3.5f * k));
    cw_node_set(tail[i], "speed_max", cw_val_float(5 + 4.5f * k));
    cw_node3d_set_position(mist[i], (t3_vec3){ sp.x - sy * 1.5f, sp.y + 0.5f, sp.z - cy * 1.5f });
    spray_set(mist[i], &ease_mist[i], on && v > 7, 1.0f, dt);
    cw_node_set(mist[i], "direction", cw_val_vec3(c->vx * 0.05f, 0.6f, c->vz * 0.05f));
    cw_node_set(mist[i], "speed_min", cw_val_float(0.5f + 2 * k));
    cw_node_set(mist[i], "speed_max", cw_val_float(1 + 4 * k));
    if (i < 2) {
      /* the skirt rides with the hull at the water (local: it moves with the craft, not left behind as a wake), wider and
       * brighter with speed: a white band of about 0.6 m on the plane */
      bool own = i == 0 || PLAYERS == 2;
      /* (sw skirt 2 also lifts it 12 cm, out of its soft fade into the surface: a layer that does cover the contact) */
      cw_node3d_set_position(skirt[i], (t3_vec3){ c->x - sy * 0.1f, c->surf + (g_skirt == 2 ? 0.12f : 0.01f), c->z - cy * 0.1f });
      cw_node3d_set_rotation(skirt[i], (t3_vec3){ 0, c->yaw, 0 });
      /* only white water a planing hull really throws: nothing at rest or a crawl, where the hull and legs read through the
       * clear water at the line, faint from 7 m/s and full from 18 (sw skirt 2: full white at any speed, the coverage
       * check's control) */
      float wv = g_skirt == 2 ? 1.0f : cw_smoothstep(7.0f, 18.0f, v);
      if (g_spray_soft) {
        static spray_ease ease_skirt[2];
        bool son = g_skirt && own && c->spill <= 0 && wv > 0.0f;
        float want = son ? wv * ct : 0.0f, *a = &ease_skirt[i].a;
        *a += (want - *a) * (1.0f - cw_exp(-dt * (want > *a ? 9.0f : 4.0f)));
        if ((!son && *a < 0.004f) || !g_skirt) *a = 0; /* (sw skirt 0, a control, takes it away at once) */
        bool emit = son || *a > 0;
        if (emit != ease_skirt[i].emit) cw_node_set(skirt[i], "emitting", cw_val_bool(emit)), ease_skirt[i].emit = emit;
        cw_node_set(skirt[i], "color", cw_val_color(1, 1, 1, *a));
      } else {
        cw_node_set(skirt[i], "emitting", cw_val_bool(g_skirt && own && wet && c->spill <= 0 && wv > 0.0f));
        cw_node_set(skirt[i], "color", cw_val_color(1, 1, 1, wv));
      }
      cw_node_set(skirt[i], "size", cw_val_float(g_skirt == 2 ? 0.5f : 0.2f + 0.4f * fminf(k, 1.2f)));
      cw_node_set(skirt[i], "energy", cw_val_float(g_skirt == 2 ? 3.0f : 1.0f));
      if (i == 0) { cw_value al; g_skirt_alive = cw_node_get_prop(skirt[0], "alive", &al) ? (int32_t)al.i : -1; }
    }
    if (i == 0) {
      /* both flanks, all the time at speed: the outside one higher in a turn */
      for (int fl = 0; fl < 2; fl++) {
        float sd = fl ? -1.0f : 1.0f; /* +1: the hull's left, (cos, -sin) */
        float out = 1.0f + 1.4f * (c->steer * sd > 0 ? fabsf(c->steer) : 0.0f) - 0.5f * (c->steer * sd < 0 ? fabsf(c->steer) : 0.0f);
        t3_vec3 at = { c->x + cy * sd * 0.56f - sy * 0.15f, c->surf + 0.02f, c->z - sy * sd * 0.56f - cy * 0.15f };
        t3_vec3 dir = { cy * sd * 0.62f - sy * 0.12f + c->vx * 0.018f, 0.5f, -sy * sd * 0.62f - cy * 0.12f + c->vz * 0.018f };
        bool go = wet && v > 7;
        cw_node3d_set_position(sheet[fl], at);
        spray_set(sheet[fl], &ease_sheet[fl], go, 1.0f, dt);
        cw_node_set(sheet[fl], "direction", cw_val_vec3(dir.x, dir.y, dir.z));
        cw_node_set(sheet[fl], "speed_min", cw_val_float((0.8f + 2.0f * k) * out));
        cw_node_set(sheet[fl], "speed_max", cw_val_float((1.6f + 3.4f * k) * out));
        cw_node3d_set_position(sheet_fine[fl], at);
        spray_set(sheet_fine[fl], &ease_fine[fl], go, 1.0f, dt);
        cw_node_set(sheet_fine[fl], "direction", cw_val_vec3(dir.x, dir.y * 1.25f, dir.z));
        cw_node_set(sheet_fine[fl], "speed_min", cw_val_float((1.6f + 3 * k) * out));
        cw_node_set(sheet_fine[fl], "speed_max", cw_val_float((3 + 6 * k) * out));
      }
      /* a carve throws a sheet of water off the outside chine */
      float s = c->steer;
      bool carve = wet && fabsf(s) > 0.2f && v > 8;
      float side = s > 0 ? 1.0f : -1.0f;
      /* (the hull's left is (cos, -sin): a right turn throws water out to the left) */
      t3_vec3 cp = { c->x + cy * side * 0.55f + sy * 0.1f, c->surf + 0.05f, c->z - sy * side * 0.55f + cy * 0.1f };
      cw_node3d_set_position(side_spray, cp);
      spray_set(side_spray, &ease_carve, carve || (g_spray_soft && wet && v > 8 && fabsf(s) > 0.1f), g_spray_soft ? fminf(1.0f, (fabsf(s) - 0.1f) / 0.3f) : 1.0f, dt);
      cw_node_set(side_spray, "direction", cw_val_vec3(cy * side * 0.8f - sy * 0.3f, 0.65f, -sy * side * 0.8f - cy * 0.3f));
      cw_node_set(side_spray, "speed_min", cw_val_float(2.5f + 7 * k * fabsf(s)));
      cw_node_set(side_spray, "speed_max", cw_val_float(4 + 11 * k * fabsf(s)));
    }
    /* wake: a churned trough from the jet (little dents all over it, foam thick at the stern), foam fanning off each side as
     * the hull passes */
    if (touch && v > 1.5f) {
      /* (sw spray_soft: the wakes' foam a little thinner, the other riders' at 0.4, a rider's own at 0.8: a pack's five
       * wakes and a rider's own trough streaming under the camera at race speed were five flashes a second at the bottom
       * left, Red Reach 49 s) */
      float wfoam = g_spray_soft ? (c->human ? 0.8f : 0.4f) : 1.0f;
      /* At speed an opaque wake shows each ripple as an identical white
       * scallop. Let water through between the bubbles and vary aeration
       * along the actual track, independently on each side. Keep the
       * ripple impulses and the craft's response to them unchanged. */
      float port = 1, starboard = 1;
      if (g_spray_soft) {
        float a = sinf(c->x * .174f + c->z * .23f + i * 2.1f);
        float b = sinf(c->z * .37f - c->x * .219f + a * 1.7f);
        float mix = cw_smoothstep(8, 24, v);
        wfoam *= 1 - mix * (.23f + .12f * a + .085f * b);
        port -= mix * (.32f - .19f * b);
        starboard -= mix * (.32f + .18f * a);
      }
      {
        /* (sw spray_soft: the three dents ride smooth tracks along the trough, each swinging back and forth and side to
         * side at its own slow, unrelated rates (0.9 to 2.6 s), so their foam lies in continuous threads. The old stepped
         * hash walked the second dent along the wake every 7 ticks, a foam pulse at 8.5 Hz below the picture (Red Reach's
         * pack, 71 s); dents scattered afresh every tick were blobs of foam coming and going behind the stern, 5 or 6
         * flashes a second there) */
        uint32_t h = G.tick * 2654435761u + (uint32_t)i * 40503u;
        static const float RB[3] = { 54, 78, 126 }, RL[3] = { 66, 96, 156 };
        for (int t = 0; t < 3; t++) {
          h = h * 747796405u + 2891336453u;
          float ub = (float)(h >> 24) / 255.0f, ul = (float)((h >> 16) & 255) / 255.0f;
          if (g_spray_soft) {
            float ph = (float)i * 1.7f + (float)t * 2.3f;
            ub = 0.5f + 0.5f * sinf((float)G.tick * TAU / RB[t] + ph), ul = 0.5f + 0.5f * sinf((float)G.tick * TAU / RL[t] + ph * 1.3f);
          }
          float back = 1.2f + ub * 5.0f, lat = (ul - 0.5f) * (0.6f + back * 0.24f);
          cw_water_splash(G.water, c->x - sy * back + cy * lat, c->z - cy * back - sy * lat, 0.42f, 0.05f * k * ct, (0.14f + 0.20f * k) * ct * wfoam);
        }
      }
      float rx = cy, rz = -sy;
      /* (sw spray_soft: the foam fanning off each side at half its old whiteness. Full, the white edges of the wake
       * streaming past the bottom corners at race speed were a regular 8.5 Hz flicker there, five flashes a second in
       * Red Reach's pack; the trough between them keeps its foam) */
      float fan = g_spray_soft ? 0.5f : 1.0f;
      cw_water_wake(G.water, c->x - sy * 1.3f, c->z - cy * 1.3f, c->vx, c->vz, 0.5f, (0.045f + 0.03f * k) * ct, (0.12f + 0.17f * k) * ct * wfoam);
      cw_water_wake(G.water, c->x + rx * 0.6f + sy * 0.3f, c->z + rz * 0.6f + cy * 0.3f, c->vx, c->vz, 0.34f, 0.035f * k * ct, 0.38f * k * ct * fan * wfoam * port);
      cw_water_wake(G.water, c->x - rx * 0.6f + sy * 0.3f, c->z - rz * 0.6f + cy * 0.3f, c->vx, c->vz, 0.34f, 0.035f * k * ct, 0.38f * k * ct * fan * wfoam * starboard);
    }
    /* the hull's collar: the ring of bubbles a moving hull pushes up along its sides, three rings along it, thickest
     * at the bow, from walking pace up (a hull at rest has none: the water at its side shows the hull through it); the
     * collar layer is round the first player, so others' fall outside it */
    if (g_waterline && (g_spray_soft ? touch : !c->air && c->wet > 0.15f) && v > 1.0f)
      for (int r = -1; r <= 1; r++) {
        /* Once planing, the stand-up's raked bow clears the surface. Move the
         * bubbling contact patch aft instead of drawing foam ahead of the ski. */
        float plane = g_craft == CRAFT_STAND ? c->plane : 0;
        float along = (0.85f - plane * 0.38f) * (float)r - 0.32f * plane;
        float strength = (0.9f - plane * 0.36f) * fminf(1.0f, (v - 1.0f) / 6.0f) * (g_spray_soft ? ct : 1.0f);
        /* At planing speed separate contact rings leave a stamped row.
         * Crossfade to the continuous swept wake and hull-local skirt. */
        strength *= 1 - cw_smoothstep(6, 15, v);
        if (strength <= 0) continue;
        cw_water_collar(G.water, c->x + sy * along, c->z + cy * along, 0.5f - 0.11f * plane, c->vx, c->vz, strength);
      }
    /* a ring on the water at each buoy passed cleanly: the water keeps the score */
    if (c->ok_tick > 0 && c->human) {
      const float *b = BUOY_AT(c->ok_tick - 1);
      cw_water_splash(G.water, b[0], b[1], 2.4f + 0.3f * (float)c->meter, 0.16f, 0.5f);
    }
    if (c->big_slide || (c->spill > 1.85f)) {
      t3_vec3 at = { c->x, c->surf + 0.1f, c->z };
      cw_particles_burst(bursts, at, (t3_vec3){ 0, 1, 0 });
      cw_water_splash(G.water, c->x, c->z, 2.0f, 0.3f, 1.0f);
      if (i == 0 || (i == 1 && PLAYERS == 2)) cw_input_rumble(i, 0.8f, 0.6f, 260);
      c->big_slide = false;
    }
    if (c->big_splash) {
      /* the crown grows with the blow: one burst for a touch, three for a big landing */
      t3_vec3 at = { c->x, c->surf + 0.1f, c->z };
      int crowns = c->kick > 0.66f ? 3 : c->kick > 0.3f ? 2 : 1;
      for (int b = 0; b < crowns; b++) cw_particles_burst(bursts, (t3_vec3){ at.x + (float)b * 0.5f - 0.5f, at.y, at.z }, (t3_vec3){ 0, 1, 0 });
      if (c->kick > 0.3f) cw_particles_burst(burst_mist, at, (t3_vec3){ 0, 1, 0 });
      cw_water_splash(G.water, c->x, c->z, 1.6f + 2.4f * c->kick, 0.2f + 0.4f * c->kick, 1.0f);
      if (i == 0 || (i == 1 && PLAYERS == 2)) cw_input_rumble(i, 0.35f + 0.6f * c->kick, 0.2f + 0.4f * c->kick, 180 + (int)(240 * c->kick));
    }
    if (c->bump && (i == 0 || (i == 1 && PLAYERS == 2)) && g_ev_on) cw_input_rumble(i, 0.8f, 0.5f, 120);
  }
  /* the event list: a rumble and a burst for what the human just did */
  { static unsigned read;
    if (g_ev_n - read > EV_RING) read = g_ev_n - EV_RING;
    for (; read != g_ev_n; read++) {
      const game_event *e = &g_ev[read % EV_RING];
      static const float rumble[EV_KINDS][3] = { [EV_PASS] = { 0.15f, 0.25f, 70 }, [EV_TOP] = { 0.5f, 0.7f, 220 }, [EV_TRICK] = { 0.3f, 0.5f, 140 }, [EV_MISS] = { 0.5f, 0.1f, 200 }, [EV_GAIN] = { 0.2f, 0.35f, 90 }, [EV_LOSE] = { 0.2f, 0.1f, 90 }, [EV_LAP] = { 0.25f, 0.3f, 120 }, [EV_FINAL] = { 0.4f, 0.5f, 240 }, [EV_WALL] = { 0.6f, 0.3f, 120 }, [EV_CRASH] = { 1, 0.8f, 420 }, [EV_CHARGE] = { 0.2f, 0.5f, 120 }, [EV_TURBO] = { 0.8f, 0.9f, 500 }, [EV_ROCKET] = { 0.7f, 0.9f, 350 }, [EV_TURBO_LOST] = { 0.35f, 0.1f, 220 }, [EV_WAVES] = { 0.45f, 0.15f, 700 }, [EV_COMBO] = { 0.3f, 0.6f, 160 }, [EV_BOG] = { 0.55f, 0.1f, 450 }, [EV_SHAVE] = { 0.15f, 0.35f, 80 }, [EV_STREAK] = { 0.4f, 0.6f, 220 }, [EV_DRAFT] = { 0.1f, 0.25f, 120 }, [EV_HOOP] = { 0.25f, 0.55f, 140 } };
      if (!g_ev_on) continue;
      if (e->quiet >= 2) continue; /* the same mistake a third time: the pad says nothing either */
      if (rumble[e->kind][2] > 0) { cw_input_rumble(e->seat, rumble[e->kind][0], rumble[e->kind][1], (int)rumble[e->kind][2]); g_fb[e->kind][2]++; }
      if (e->kind == EV_PASS || e->kind == EV_TOP || e->kind == EV_CRASH || e->kind == EV_WALL || e->kind == EV_TURBO || e->kind == EV_ROCKET) {
        float h = cw_water_height_at(G.water, e->x, e->z, G.wt);
        cw_particles_burst(bursts, (t3_vec3){ e->x, h + 0.2f, e->z }, (t3_vec3){ 0, 1, 0 });
        g_fb[e->kind][3]++;
      }
      if (e->kind == EV_WAVES) {
        /* where the set starts: a column of white water, far off */
        float h = cw_water_height_at(G.water, e->x, e->z, G.wt);
        for (int k = 0; k < 4; k++) cw_particles_burst(bursts, (t3_vec3){ e->x + (float)k * 6 - 9, h + 0.5f, e->z }, (t3_vec3){ 0, 1, 0 });
        cw_particles_burst(burst_mist, (t3_vec3){ e->x, h + 1, e->z }, (t3_vec3){ 0, 1, 0 });
        g_fb[e->kind][3]++;
      }
    } }
  waterline_foam();
}
/* held still (sw freeze 1): the skirts follow their switch, so a picture pair differs by them */
void fx_frozen(void) {
  for (int s = 0; s < 2; s++) if (!g_skirt) cw_node_set(skirt[s], "emitting", cw_val_bool(false));
}
