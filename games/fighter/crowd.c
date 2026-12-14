/* fighter crowd: low detail spectators (models/crowd0..8.glb, tools/make-characters.mjs) standing around the stage.
 * They turn to follow the fight, shift their weight, clap when it gets going and throw their fists up on big hits,
 * supers and knockouts. Each one hears an event late by their distance from it (a ripple out from the blow, never the
 * whole crowd on one frame), has their own threshold and rhythm, and answers in their own way: both fists up, one
 * fist pumping, pointing at the fight, clapping; a big hit near them makes them flinch back first. Excitement comes from
 * the simulation's events; time from its tick (the same on every host). Render only. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

#include "game.h"

enum { C_HIPS, C_SPINE, C_CHEST, C_HEAD, C_UAL, C_LAL, C_UAR, C_LAR, CB };
static const char *const CBONE[CB] = { "Hips", "Spine", "Chest", "Head", "UpperArmL", "LowerArmL", "UpperArmR", "LowerArmR" };
static const char *const LEG[2][3] = { { "UpperLegL", "LowerLegL", "FootL" }, { "UpperLegR", "LowerLegR", "FootR" } };
/* where people stand per stage: x, z, floor height, model */
typedef struct spot { float x, z, y; int model; } spot;
static const spot SPOTS[3][10] = {
  /* Frame the opening guards with two groups under the strings of
   * lights. The tar behind the pavers sits a centimetre lower. */
  { { -6.45f, -5.7f, -.01f, 0 }, { -6.42f, -6.8f, -.01f, 1 }, { -4.15f, -5.45f, -.01f, 2 }, { -5.12f, -6.45f, -.01f, 3 },
    { 4.4f, -5.55f, -.01f, 4 }, { 5.24f, -6.55f, -.01f, 5 }, { 5.62f, -5.4f, -.01f, 0 }, { 6.7f, -6.2f, -.01f, 3 },
    { -7.42f, -4.1f, 0, 2 }, { 7.85f, -4.5f, 0, 1 } },
  { { -8.6f, -4.1f, 0, 3 }, { -5.0f, -4.6f, 0, 5 }, { -1.3f, -6.9f, 0, 1 }, { 1.2f, -7.6f, 0, 0 }, { 0.2f, -9.5f, 0, 2 }, { 4.2f, -4.4f, 0, 4 },
    { 8.8f, -4.0f, 0, 2 }, { 11.2f, -4.6f, 0, 0 }, { -11.6f, -4.3f, 0, 4 }, { -2.4f, -10.8f, 0, 3 } },
  { { -10.3f, -6.4f, 0.5f, 6 }, { -8.7f, -6.7f, 0.5f, 7 }, { -7.1f, -6.4f, 0.5f, 6 }, { -3.51f, -6.25f, 0.5f, 8 }, { 7.1f, -6.4f, 0.5f, 7 }, { 8.7f, -6.7f, 0.5f, 6 },
    { 10.3f, -6.4f, 0.5f, 7 }, { 3.68f, -6.17f, 0.5f, 6 }, { -13.6f, -2.2f, 0, 7 }, { 13.8f, -2.6f, 0, 6 } },
};

static void euler(const float r[3], t3_quat *q) {
  float sx, cx, sy, cy, sz, cz;
  cw_sincos(r[0] * 0.5f, &sx, &cx); cw_sincos(r[1] * 0.5f, &sy, &cy); cw_sincos(r[2] * 0.5f, &sz, &cz);
  *q = t3_quat_multiply(t3_quat_multiply((t3_quat){ 0, sy, 0, cy }, (t3_quat){ sx, 0, 0, cx }), (t3_quat){ 0, 0, sz, cz });
}

/* the crowd one member a call (crowd_add, a glb parse each), so a load can draw its screen between them */
void crowd_begin(crowd *c) { memset(c, 0, sizeof *c); }
void crowd_add(crowd *c, int stage, cw_node parent, int i) {
  {
    const spot *s = &SPOTS[stage % 3][i];
    char path[40];
    snprintf(path, sizeof path, "models/crowd%d.glb", s->model);
    size_t len = 0;
    void *glb = cw_asset_load(path, &len);
    if (!glb) { cw_warn("fighter: %s missing from the assets", path); return; }
    crowd_member *m = &c->m[c->n];
    m->g = t3_gltf_parse(glb, len, NULL, NULL);
    free(glb);
    if (!m->g) return;
    bool ok = true;
    for (int b = 0; b < CB && ok; b++) ok = (m->b[b] = t3_object_get_by_name(m->g->scene, CBONE[b])) != NULL;
    hand_bind(m->g->scene,m->fing);
    for (int side = 0; side < 2; side++) for (int j = 0; j < 3; j++) {
      m->leg[side][j] = t3_object_get_by_name(m->g->scene, LEG[side][j]);
      if (!m->leg[side][j]) ok = false;
    }
    if (!ok) { t3_release(m->g); m->g = NULL; return; }
    m->model = s->model;
    m->hips = m->b[C_HIPS]->position;
    char nm[16];
    snprintf(nm, sizeof nm, "Crowd%d", i);
    m->node = cw_node_new("Node3D", nm);
    cw_node_add_child(parent, m->node);
    char_shade(m->g->scene);
    cw_node3d_set_object(m->node, m->g->scene);
    cw_node3d_set_position(m->node, (t3_vec3){ s->x, s->y, s->z });
    m->x = s->x; m->z = s->z;
    /* Feet stay aimed at the middle of the stage, slightly staggered. */
    m->facing = cw_atan2(-s->x,-s->z) + .12f * ((i % 5) - 2);
    cw_node3d_set_quaternion(m->node, t3_quat_from_axis_angle((t3_vec3){0,1,0}, m->facing));
    m->phase = (float)((i * 53) % 97) * 0.065f;
    m->thr = 0.15f + 0.07f * (float)((i * 29) % 9);
    m->rate = 8.0f + 0.35f * (float)((i * 41) % 7); /* their own pumping and clapping tempo */
    /* The instructor applauds deliberately. The students on either
     * side move at different tempos even at matching distances. */
    if (s->model == 8) { m->rate = 5.6f; m->thr = .78f; }
    else if (s->model == 7) m->rate *= 1.14f;
    m->kind = (i * 7 + stage * 3) % 4;
    c->n++;
  }
}
void crowd_load(crowd *c, int stage, cw_node parent) {
  crowd_begin(c);
  for (int i = 0; i < CROWD_MAX; i++) crowd_add(c, stage, parent, i);
  c->seen = 0;
}

void crowd_free(crowd *c) {
  for (int i = 0; i < c->n; i++) {
    if (c->m[i].node.id && cw_node_valid(c->m[i].node)) cw_node_free(c->m[i].node);
    if (c->m[i].g) t3_release(c->m[i].g);
  }
  memset(c, 0, sizeof *c);
}

int32_t crowd_same_max, crowd_drift_mm = -1;
int crowd_sync; /* test switch (sw crowd_sync 1): everyone hears every event at once and answers alike, as the crowd once did */
static uint32_t chash(uint32_t x) { x ^= x >> 16; x *= 0x7feb352dU; x ^= x >> 15; x *= 0x846ca68bU; x ^= x >> 16; return x; }

/* The leg segments have equal lengths. Solve to the same ankle targets
 * through the weight shift, cheer and recoil, then level the soles. */
static void stance(crowd_member *m, int i, float sway, float pump) {
  float side = (i & 1) ? 1 : -1;
  float wide = .055f + .024f * (i % 4), lead = side * (.045f + .026f * (i % 3));
  float hip = side*.032f + .024f*sway;
  float back = .023f*m->flinch;
  float span = -2*m->leg[0][1]->position.y;
  float dx = wide + fabsf(hip), dz = fabsf(lead) + back;
  float drop = sqrtf(span*span - dx*dx - dz*dz) - .006f - .035f*m->cheer*(1-pump) - .045f*m->flinch;
  m->b[C_HIPS]->position = (t3_vec3){m->hips.x+hip, m->hips.y+drop-span, m->hips.z-back};
  for (int j=0; j<2; j++) {
    float sign = j ? -1 : 1, x = sign*wide-hip, z = sign*lead+back;
    float down = sqrtf(drop*drop+x*x);
    float half = cw_acos(cw_clampf(sqrtf(down*down+z*z)/span,0,1));
    t3_quat roll = t3_quat_from_axis_angle((t3_vec3){0,0,1},cw_atan2(x,drop));
    t3_quat pitch = t3_quat_from_axis_angle((t3_vec3){1,0,0},-cw_atan2(z,down)-half);
    t3_quat upper = t3_quat_multiply(roll,pitch);
    t3_quat knee = t3_quat_from_axis_angle((t3_vec3){1,0,0},2*half);
    t3_quat lower = t3_quat_multiply(upper,knee);
    t3_quat toe = t3_quat_from_axis_angle((t3_vec3){0,1,0},sign*.14f);
    m->leg[j][0]->quaternion = upper;
    m->leg[j][1]->quaternion = knee;
    m->leg[j][2]->quaternion = t3_quat_multiply((t3_quat){-lower.x,-lower.y,-lower.z,lower.w},toe);
#ifdef FIGHTER_AUTOPILOT
    /* Reconstruct the animated ankle from the exported rig. An absent
     * spectator leaves the metric at -1 rather than passing at zero. */
    t3_vec3 reach = t3_vec3_add(t3_vec3_apply_quat(m->leg[j][1]->position,upper),
                                t3_vec3_apply_quat(m->leg[j][2]->position,lower));
    float ex = reach.x-x, ey = reach.y+drop, ez = reach.z-z;
    int mm = (int)(1000*sqrtf(ex*ex + ey*ey + ez*ez) + .5f);
    if (mm > crowd_drift_mm) crowd_drift_mm = mm;
#endif
  }
}

void crowd_frame(crowd *c, const ft_game *g, float dt) {
  if (!c->n) return;
  /* events become kicks at the place they happened; each spectator takes a kick some ticks later: a fifth of a second
   * plus about a tenth for every two metres away, plus a little of their own */
  uint32_t n = g->ev_seq;
  if (n - c->seen > 64) c->seen = n - 64;
  if (c->seen > n) c->seen = n; /* a new match restarts the event count */
  for (; c->seen < n; c->seen++) {
    const ft_event *e = &g->ev[c->seen & 63];
    float amt = e->type == EV_HIT ? 0.1f + 0.08f * (float)e->power : e->type == EV_THROW || e->type == EV_WALL ? 0.25f : e->type == EV_SUPER ? 0.7f : e->type == EV_KO ? 1.5f : 0;
    if (amt <= 0) continue;
    c->k[c->nk & 15] = (crowd_kick){ g->tick, (float)e->x / 1000.0f, amt, e->type, e->power };
    c->nk++;
  }
  float t = (float)g->tick / 60.0f;
  float cx = ((float)g->f[0].x + (float)g->f[1].x) * 0.0005f;
  float decay = cw_exp(-dt * 0.45f);
  for (int i = 0; i < c->n; i++) {
    crowd_member *m = &c->m[i];
    bool teacher = m->model == 8 && !crowd_sync;
    m->bow = fmaxf(0, m->bow-dt);
    /* the kicks that have reached this spectator */
    if (c->nk - c->done[i] > 16) c->done[i] = c->nk - 16;
    if (c->done[i] > c->nk) c->done[i] = c->nk;
    while (c->done[i] < c->nk) {
      const crowd_kick *k = &c->k[c->done[i] & 15];
      float dx = m->x - k->x, d = sqrtf(dx * dx + m->z * m->z);
      uint32_t delay = crowd_sync ? 0 : 12u + (uint32_t)(d * 3.0f) + chash((uint32_t)i * 977u + c->done[i]) % 7u;
      /* Paired students are equidistant from centre stage. Give each a
       * consistent reaction time in addition to the per-event variation. */
      if (!crowd_sync && m->model >= 6)
        delay += (uint32_t)((m->phase / 6.3f) * 9);
      if (g->tick < k->tick + delay && g->tick + 600 > k->tick) break;
      m->ex += k->amount;
      if (teacher && (k->type == EV_KO || k->type == EV_SUPER)) m->bow = .84f;
      /* a fresh way to answer every so often, and a flinch when a heavy blow lands near */
      if (k->type == EV_SUPER || k->type == EV_KO || chash((uint32_t)i * 131u + c->done[i] * 7u) % 3 == 0) m->kind = (int)(chash((uint32_t)i * 31u + c->done[i] * 13u) % 4);
      if ((k->type == EV_HIT && k->power >= 3) || k->type == EV_KO) if (d < 9.0f && chash((uint32_t)i + c->done[i] * 5u) % 2) m->flinch = 1;
      c->done[i]++;
    }
    if (crowd_sync) { m->kind = (i & 1) ? 1 : 0; m->rate = 9.0f; m->flinch = 0; m->phase = (float)((i * 53) % 97) * 0.065f; }
    m->ex = cw_clampf(m->ex, 0, 1.5f) * decay;
    m->flinch *= cw_exp(-dt * 3.5f);
    float ph = m->phase, sway = (float)cw_sin(t * 0.7f + ph);
    float cheer = cw_clampf((m->ex - m->thr) * 3.0f, 0, 1), clap = cw_clampf((m->ex - m->thr * 0.4f) * 4.0f, 0, 1) * (1 - cheer);
    if (teacher) m->kind = 3;
    if (m->kind == 3) { clap = fmaxf(clap, cheer); cheer = 0; } /* this one claps through the big moments */
    /* Let a faster clapper also raise their arms sooner. */
    float response = m->rate / 9.0f;
    m->cheer += (cheer - m->cheer) * (1 - cw_exp(-dt * 6.0f * response));
    m->clap += (clap - m->clap) * (1 - cw_exp(-dt * 5.0f * response));
    float r[CB][3];
    memset(r, 0, sizeof r);
    /* watching: weight on one leg, arms loose, head toward the fight */
    r[C_SPINE][2] = 0.03f * sway; r[C_CHEST][0] = 0.04f; r[C_HEAD][0] = 0.05f;
    r[C_UAL][2] = 0.12f; r[C_UAR][2] = -0.12f; r[C_LAL][0] = -0.25f; r[C_LAR][0] = -0.3f;
    /* Stagger the resting poses even during a long neutral exchange.
     * Fade these offsets out before the authored claps and cheers. */
    float rest = (1 - m->clap) * (1 - m->cheer);
    float breath = cw_sin(2.4f * t + ph);
    r[C_CHEST][0] += rest * (.06f + .03f * breath);
    r[C_HEAD][0] -= rest * (.10f + .02f * breath);
    r[C_SPINE][1] = rest * (.11f * sway + ((i & 1) ? .14f : -.14f));
    r[C_HEAD][1] = -r[C_SPINE][1];
    int upper = (i & 1) ? C_UAL : C_UAR, lower = (i & 1) ? C_LAL : C_LAR;
    switch (i % 4) {
    case 0: /* hand at hip */
      r[upper][2] += rest * ((i & 1) ? .55f : -.55f);
      r[upper][1] = rest * ((i & 1) ? -1.24f : 1.24f);
      r[lower][0] -= rest * 1.06f;
      break;
    case 1: /* fist held up */
      r[upper][0] -= rest * (.83f + .11f * breath);
      r[lower][0] -= rest * 1.78f;
      break;
    case 2: /* leaning over the rail */
      r[C_UAL][0] -= rest*(.42f+.13f*sway);
      r[C_UAR][0] -= rest*.58f;
      r[C_LAL][0] -= rest*.54f;
      r[C_LAR][0] -= rest*.69f;
      r[C_UAL][2] -= rest*.29f;
      r[C_UAR][2] += rest*.31f;
      r[C_SPINE][0] += rest * (.18f + .06f * sway);
      r[C_HEAD][0] -= rest * .21f;
      break;
    default:
      r[C_UAL][0] -= rest * .44f;
      r[C_UAR][0] -= rest * .26f;
      r[C_LAL][0] -= rest * 1.32f;
      r[C_LAR][0] -= rest * .9f;
    }
    float fl = .36f + .15f*breath, fr = .34f - .12f*sway;
    if (i%4 == 1) fl += .46f*rest;
    if (i%4 == 3) fr += .43f*rest;
    /* clapping: forearms up in front, hands meeting at their own tempo */
    float cl = m->clap, beat = 0.5f + 0.5f * (float)cw_sin(t * m->rate * 3.0f + ph * 3);
    r[C_UAL][0] += -0.75f * cl; r[C_UAR][0] += -0.75f * cl; r[C_UAL][2] += (-0.1f - 0.25f * beat) * cl; r[C_UAR][2] -= (-0.1f - 0.25f * beat) * cl;
    r[C_LAL][0] += -1.3f * cl; r[C_LAR][0] += -1.3f * cl; fl *= 1-cl; fr *= 1-cl;
    /* cheering, their way: both fists up and pumping, one fist pumping, or an arm out pointing at the fight */
    float ch = m->cheer, pump = (float)cw_sin(t * m->rate + ph * 5);
    if (m->kind == 2) { /* pointing: the arm straight out toward the fighters, the other hand on the hip */
      float side = cx > m->x ? -1.0f : 1.0f;
      r[C_UAR][0] += (-1.45f + 0.08f * pump) * ch; r[C_UAR][2] += 0.35f * side * ch; r[C_LAR][0] += -0.05f * ch; fr *= 1-ch;
      r[C_UAL][2] += 0.5f * ch; r[C_LAL][0] += -1.6f * ch;
      r[C_CHEST][1] = 0.15f * side * ch;
    } else {
      bool both = m->kind == 0;
      r[C_UAR][0] += (-2.7f + 0.25f * pump) * ch; r[C_UAR][2] += -0.25f * ch; r[C_LAR][0] += (-0.4f - 0.3f * pump) * ch;
      if (both) { r[C_UAL][0] += (-2.7f - 0.25f * pump) * ch; r[C_UAL][2] += 0.25f * ch; r[C_LAL][0] += (-0.4f + 0.3f * pump) * ch; }
      else { r[C_UAL][0] += -0.4f * ch; r[C_LAL][0] += -1.2f * ch; }
    }
    r[C_CHEST][0] -= 0.12f * ch; r[C_HEAD][0] -= 0.15f * ch;
    if (m->bow > 0) {
      /* Lower the head first, follow through the chest, then recover. */
      float phase = 1 - m->bow/.84f;
      float nod = cw_sin(3.14159265f*phase);
      float bend = nod*nod;
      r[C_HEAD][0] += .23f*bend*(1.4f-phase);
      r[C_CHEST][0] += .16f*bend;
      r[C_SPINE][0] += .12f*bend;
    }
    /* a flinch: leaning back, hands coming up in front of the face */
    float fn = m->flinch;
    r[C_SPINE][0] += 0.18f * fn; r[C_HEAD][0] += 0.12f * fn;
    r[C_UAL][0] += -0.9f * fn; r[C_UAR][0] += -0.9f * fn; r[C_LAL][0] += -1.5f * fn; r[C_LAR][0] += -1.5f * fn;
    fl += (1-fl)*ch;
    if (m->kind != 2) fr += (1-fr)*ch;
    /* Follow the exchange with the head and upper body. Stagger the
     * tracking response so the audience does not snap round in unison. */
    float aim = cw_atan2(cx-m->x,-m->z) - m->facing;
    m->gaze += (cw_clampf(aim,-1.25f,1.25f)-m->gaze)*(1-cw_exp(-dt*(5+i%5)));
    r[C_SPINE][1] += .23f*m->gaze;
    r[C_CHEST][1] += .31f*m->gaze;
    r[C_HEAD][1] += .46f*m->gaze;
    r[C_SPINE][2] += rest*.064f*((i & 1) ? 1 : -1);
    for (int b = 1; b < CB; b++) { t3_quat q; euler(r[b], &q); m->b[b]->quaternion = q; }
    hand_pose(m->fing[0],0,fl,0);
    hand_pose(m->fing[1],1,fr,0);
    stance(m,i,sway,pump);
  }
  /* the check: how many spectators throw their arms up (cheer passing half) on one and the same frame */
  int same = 0;
  for (int i = 0; i < c->n; i++) { crowd_member *m = &c->m[i]; if (m->cheer >= 0.5f && m->was_cheer < 0.5f) same++; m->was_cheer = m->cheer; }
  if (same > crowd_same_max) crowd_same_max = same;
}
