/* What is drawn: the land, the buoys, the craft and riders, the camera. */
#include <math.h>
#include "cartwheel/profile.h"
#include "cartwheel/resource.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "cartwheel/environment.h"
#include "cartwheel/foliage.h"
#include "cartwheel/pipeline.h"
#include "cartwheel/platform.h"
#include "cartwheel/quality.h"
#include "cartwheel/render3d.h"
#include "cartwheel/resource.h"
#include "cartwheel/rim_light.h"
#include "cartwheel/scene_file.h"
#include "cartwheel/waterline.h"
#include "game.h"

static cw_node craft_n[RACERS], rider_n[RACERS], buoy_n[BUOY_MAX], buoy_old_n[BUOY_MAX];
int g_craft_hide; /* sw craft_hide 1: the player's craft and rider not drawn (the waterline gate's pictures of the water alone) */
int g_buoy_hide;
int g_cam_cut = 1, g_cam_drawn_under;
int g_buoy_style = 1; /* 0: the small buoy the course marks replaced, the control of the distance gate; sim and scoring do not see it */
static float mark_scale[BUOY_MAX];
static t3_object *bars_o[RACERS];
/* each racer has both craft; the race's type shows (game.h g_craft). The stand-up's pole is hinged at the bow, its bars at the pole's end */
static int painted_as[RACERS];
static t3_object *sit_o[RACERS], *pole_o[RACERS][2], *sbars_o[RACERS][2], *stand_o[RACERS][2], *rider_o[RACERS];
/* the meshes shown or hidden by the type: an object's flag hides it alone, not what hangs under it (the rider hangs under the craft) */
static t3_object *sit_part[RACERS][2], *stand_part[RACERS][2][9]; /* the stand-up near and far: Hull, Pole, Bars, Plate1..6 */
#define STAND_FAR 45.0f /* past this from the camera a rival's stand-up is the far model (standup_lo.glb) */
#define STAND_LIFT 0.1f /* the stand-up and its rider stand this much higher in the craft's frame: it rides up on its rear third */
/* Let the hull settle onto its chines at rest. The rider, eye point and hull
 * rise together as the simulation eases onto the plane. Keep the keel clear
 * of sand and ramp decks. */
static float stand_draft(const craft *c) {
  if (g_craft != CRAFT_STAND || c->beached || c->on_ramp) return 0.0f;
  return 0.14f * (1.0f - c->plane);
}
/* the sit-down's rider in the craft's frame (tools/make-craft.py): the hull's grips sit 0.16 m higher and 0.38 m further aft
 * than where rider.c poses the hands (0.885 up, 0.27 forward), so the rider node moves by that and the body lands on the
 * seat with its boots in the footwells */
#define SIT_RIDER_Y 0.159f
#define SIT_RIDER_Z -0.379f
static void set_visible(t3_object *o, bool v) { o->visible = v; for (int k = 0; k < o->child_count; k++) set_visible(o->children[k], v); } /* a part's own meshes (several materials: several meshes) */
static t3_material *band_mat[2], *lamp_mat[2], *ring_mat;
static cw_node ring_n[RAMP_MAX];
static float buoy_phase[BUOY_MAX];
static cw_node gate_n;

int g_cam_old;          /* sw cam_old 1: the old chase camera */
static bool cam_in[RACERS]; /* the chase camera inside this rival: not drawn (view_sync) */
int g_cam_hide = 1;
float g_cam_side;       /* sw cam_side <metres>: a held side look at the hull (the hull-wet gate) */
float g_cam_az, g_cam_up = 0.5f; /* sw cam_az <degrees>, cam_up <metres>: that side look swung toward the stern and raised (tools/craft-shots.mjs) */
float g_cam_eye[4];     /* the chase camera: metres behind the craft, over the water, at this speed; how far back it eased for a long flight */
int g_cam_air = 1;      /* sw cam_air 0: no easing back in a long flight */
static const float TEAMS[RACERS][6] = {
  /* deck, vest */
  { 0.88f, 0.1f, 0.06f, 0.92f, 0.34f, 0.05f },
  { 0.05f, 0.42f, 0.86f, 0.05f, 0.5f, 0.86f },
  { 0.95f, 0.72f, 0.05f, 0.92f, 0.76f, 0.08f },
  { 0.08f, 0.68f, 0.36f, 0.86f, 0.86f, 0.82f },
  { 0.6f, 0.12f, 0.7f, 0.7f, 0.25f, 0.76f },
  { 0.86f, 0.86f, 0.84f, 0.12f, 0.14f, 0.18f },
};

static void shadows(t3_object *o) {
  if (o->type == T3_SKINNED_MESH || o->type == T3_MESH) o->cast_shadow = true, o->receive_shadow = true;
  for (int i = 0; i < o->child_count; i++) shadows(o->children[i]);
}

/* this racer's paint: its own copies of the materials named deck and vest */
/* who they are: the suit, the helmet, skin and hair (0 alpha: helmet only, no ponytail; no skin: long sleeves), and their build */
static const struct rider_look { float suit[3], helmet[3], skin[3], hair[3]; bool sleeves, ponytail; float tall, broad; } LOOK[RACERS] = {
  { { 0.03f, 0.033f, 0.04f }, { 0.82f, 0.82f, 0.8f }, { 0.7f, 0.5f, 0.38f }, { 0.08f, 0.05f, 0.03f }, true, false, 1.0f, 1.0f },
  { { 0.02f, 0.06f, 0.12f }, { 0.05f, 0.12f, 0.3f }, { 0.24f, 0.13f, 0.08f }, { 0.02f, 0.015f, 0.015f }, false, true, 0.94f, 0.9f },
  { { 0.1f, 0.08f, 0.04f }, { 0.95f, 0.72f, 0.05f }, { 0.78f, 0.56f, 0.44f }, { 0.55f, 0.32f, 0.08f }, false, true, 0.97f, 0.92f },
  { { 0.02f, 0.05f, 0.03f }, { 0.04f, 0.04f, 0.045f }, { 0.42f, 0.25f, 0.15f }, { 0.03f, 0.02f, 0.02f }, false, false, 1.07f, 1.12f },
  { { 0.08f, 0.02f, 0.09f }, { 0.86f, 0.3f, 0.55f }, { 0.58f, 0.38f, 0.25f }, { 0.25f, 0.05f, 0.08f }, true, true, 0.91f, 0.88f },
  { { 0.13f, 0.13f, 0.14f }, { 0.9f, 0.2f, 0.1f }, { 0.13f, 0.08f, 0.055f }, { 0.01f, 0.01f, 0.01f }, false, false, 1.03f, 1.06f },
};
static t3_material *suit_mat[RACERS], *vest_mat[RACERS], *helmet_mat[RACERS], *deck_mat[RACERS];
/* bold suits in each team's colour, so a rider reads at 50 m against the sea (matte knit all the same). sw livery_old 1:
 * the old near-black suits, the livery gate's control (read at the next course load) */
int g_livery_old;
static const float SUIT_BOLD[RACERS][3] = { { 0.46f, 0.05f, 0.03f }, { 0.03f, 0.15f, 0.48f }, { 0.55f, 0.4f, 0.02f }, { 0.03f, 0.34f, 0.14f }, { 0.32f, 0.04f, 0.4f }, { 0.6f, 0.22f, 0.02f } };
static const float *suit_of(int i) { return g_livery_old ? LOOK[i].suit : SUIT_BOLD[i]; }
static float wetness[RACERS];
/* Where the water meets each racer (cartwheel/waterline.h): one waterline for a seat's craft and rider. Under the water's
 * high-water mark the suit and vest darken (matte: cloth never shines), skin, paint and gelcoat take a wet gloss with
 * beaded drops, the contact gets a thin line of sky light, and what is under the surface shows caustics through it.
 * Spray soaks it all (the old whole-suit darkening is now the part's soak, drying over 9 s as before). sw wl_part 0: no
 * part, the suit and vest darkened by colour as before (the hull-wet gate's control, from the next tick) */
int g_wl_part = 1;
static cw_waterline *wl[RACERS];
static const struct wl_look { const char *name; cw_waterline_look look; } WL_LOOK[] = {
  { "suit", { 0.5f, 0 } }, { "vest", { 0.4f, 0 } }, { "accent", { 0.4f, 0 } }, { "skin", { 0.12f, 0.4f } }, { "helmet", { 0, 0.3f } },
  { "deck", { 0, 0.6f } }, { "hull", { 0, 0.5f } }, { "panel", { 0, 0.6f } }, { "graphic", { 0, 0.5f } }, { "hood", { 0, 0.6f } },
  { "decal", { 0, 0.6f } }, { "dark", { 0.05f, 0.3f } }, { "trim", { 0, 0.4f } }, { "rubber", { 0.05f, 0.3f } }, { "mat", { 0.3f, 0 } },
};
/* a seat's models wear its waterline; a material the seats share (the hull's sides from the glTF) gets a copy of its own first */
static void wl_wear(t3_object *o, int i) {
  if (!o || !wl[i]) return;
  if (o->type == T3_MESH || o->type == T3_SKINNED_MESH) {
    t3_mesh *m = (t3_mesh *)o;
    for (int k = 0; k < m->material_count; k++) {
      t3_material *mat = m->materials[k];
      if (!mat || !mat->name || (mat->type != T3_MESH_STANDARD_MATERIAL && mat->type != T3_MESH_PHYSICAL_MATERIAL)) continue;
      const struct wl_look *lk = NULL;
      for (size_t j = 0; j < sizeof WL_LOOK / sizeof WL_LOOK[0]; j++) if (!strcmp(WL_LOOK[j].name, mat->name)) lk = &WL_LOOK[j];
      if (!lk) continue;
      cw_waterline *own = NULL;
      if (cw_waterline_get(mat, &own, NULL) && own == wl[i]) continue;
      /* All wet rider surfaces were cloned in paint. Rim lighting also
       * retains them. Cloning here would detach the live suit, vest and
       * helmet from their wetness, light and quality controls. */
      if (o->type != T3_SKINNED_MESH && mat->_refs > 1) {
        t3_material *cl = t3_material_clone(mat);
        t3_release(m->materials[k]);
        m->materials[k] = mat = cl;
      }
      cw_waterline_apply(wl[i], mat, &lk->look);
    }
  }
  for (int k = 0; k < o->child_count; k++) wl_wear(o->children[k], i);
}
/* the part on or off with the switch (from the first tick: models exist by then) */
static void wl_sync(void) {
  for (int i = 0; i < RACERS; i++) {
    if (!g_wl_part && wl[i]) cw_waterline_free(wl[i]), wl[i] = NULL;
    if (g_wl_part && !wl[i] && rider_o[i]) {
      /* (the mark falls 3 cm a second: a rider dunked to the chest is dry of it in under a minute, the soak sooner) */
      cw_waterline_desc d = cw_waterline_default();
      d.fall_rate = 0.03f;
      wl[i] = cw_waterline_new(&d);
      wl_wear(sit_o[i], i), wl_wear(rider_o[i], i);
      for (int l = 0; l < 2; l++) wl_wear(stand_o[i][l], i);
    }
  }
}
/* held still (sw freeze 1): the part still follows its switch, so a picture pair differs by it alone */
void view_frozen(void) { wl_sync(); }
/* spray soaks the rider: the suit and vest darken as they take water and dry over some seconds (they stay matte); the
 * helmet's clear coat goes on only from Medium up */
static void rider_wet(float dt) {
  bool coat = cw_quality_get() >= CW_QUALITY_MEDIUM;
  wl_sync();
  { cw_sky_state sk; cw_sky_get_state(cw_scene_app_tree(), &sk); if (sk.active) cw_waterline_set_sun(sk.sun_direction); }
  for (int i = 0; i < RACERS; i++) {
    const craft *c = &G.c[i];
    float soak = c->big_splash ? 0.6f : 0.0f;
    if (!c->air && c->wet > 0.15f && c->speed > 8) soak += dt * 0.25f * (c->speed / 28.0f);
    if (c->spill > 0 || c->dive_t > 0) soak = 1;
    if (wl[i]) {
      cw_waterline_soak(wl[i], soak);
      cw_waterline_update(wl[i], G.water, (t3_vec3){ c->x, c->y, c->z }, 1.4f, dt);
      soak = 0, wetness[i] = 0; /* (the part darkens the cloth: the colour stays) */
    }
    wetness[i] = fminf(1.0f, wetness[i] + soak) - dt / 9.0f;
    wetness[i] = fmaxf(0.0f, wetness[i]);
    float k = 1.0f - 0.35f * wetness[i];
    int team = rider_of(i);
    if (suit_mat[i]) { const float *su = suit_of(team); suit_mat[i]->color = (t3_color){ su[0] * k, su[1] * k, su[2] * k }; }
    if (vest_mat[i]) vest_mat[i]->color = (t3_color){ TEAMS[team][3] * k, TEAMS[team][4] * k, TEAMS[team][5] * k };
    /* A little cool reflected light reaches the safety panels even
     * behind the cranes or underneath the storm clouds. */
    float bounce = !strcmp(DEF->id, "harbour") ? 0.058f : !strcmp(DEF->id, "storm") ? 0.039f : 0;
    if (vest_mat[i]) vest_mat[i]->emissive = (t3_color){ TEAMS[team][3] * bounce, TEAMS[team][4] * bounce * 1.32f, TEAMS[team][5] * bounce * 1.6f };
    if (helmet_mat[i]) helmet_mat[i]->emissive = (t3_color){ bounce * 0.23f, bounce * 0.35f, bounce * 0.52f };
    if (helmet_mat[i] && (helmet_mat[i]->clearcoat > 0) != coat) { helmet_mat[i]->clearcoat = coat ? 1.0f : 0.0f; helmet_mat[i]->version++; }
    if (deck_mat[i] && (deck_mat[i]->clearcoat > 0) != coat) { deck_mat[i]->clearcoat = coat ? 0.8f : 0.0f; deck_mat[i]->version++; }
  }
}
/* a seat's models in its rider's colours (the human picks a rider: seat 0 wears theirs). Materials are kept by seat */
static void paint(t3_object *o, int seat, bool first) {
  int team = rider_of(seat);
  if ((o->type == T3_MESH || o->type == T3_SKINNED_MESH)) {
    t3_mesh *m = (t3_mesh *)o;
    for (int k = 0; k < m->material_count; k++) {
      t3_material *mat = m->materials[k];
      if (!mat || !mat->name) continue;
      const float *c = NULL;
      const struct rider_look *lk = &LOOK[team];
      /* the stand-up's bold band along each side: a second colour that stands apart from the hood's */
      static const float GRAPHIC[RACERS][3] = { { 0.1f, 0.22f, 0.7f }, { 1.0f, 0.82f, 0.1f }, { 0.08f, 0.12f, 0.45f }, { 0.95f, 0.95f, 0.92f }, { 0.1f, 0.85f, 0.85f }, { 0.9f, 0.15f, 0.12f } };
      /* the splash decal on its hood: blues and purples, each its own */
      static const float DECAL[RACERS][3] = { { 0.18f, 0.22f, 0.9f }, { 0.55f, 0.15f, 0.85f }, { 0.05f, 0.55f, 0.95f }, { 0.35f, 0.2f, 0.75f }, { 0.1f, 0.75f, 0.8f }, { 0.75f, 0.1f, 0.65f } };
      /* and its hood: white, or a bright yellow on the white hull */
      static const float HOOD[RACERS][3] = { { 0.93f, 0.93f, 0.9f }, { 0.93f, 0.93f, 0.9f }, { 0.93f, 0.93f, 0.9f }, { 0.93f, 0.93f, 0.9f }, { 0.93f, 0.93f, 0.9f }, { 1.0f, 0.8f, 0.08f } };
      if (!strcmp(mat->name, "deck")) c = TEAMS[team];
      else if (!strcmp(mat->name, "graphic")) c = GRAPHIC[team];
      else if (!strcmp(mat->name, "hood")) c = HOOD[team];
      else if (!strcmp(mat->name, "decal")) c = DECAL[team];
      else if (!strcmp(mat->name, "vest") || !strcmp(mat->name, "accent")) c = TEAMS[team] + 3;
      else if (!strcmp(mat->name, "suit")) c = suit_of(team);
      else if (!strcmp(mat->name, "helmet")) c = lk->helmet;
      else if (!strcmp(mat->name, "skin")) { c = lk->skin; o->visible = !lk->sleeves; }
      else if (!strcmp(mat->name, "hair")) { c = lk->hair; o->visible = lk->ponytail; }
      else if (!strncmp(mat->name, "bib", 3)) o->visible = mat->name[3] == '1' + seat;
      if (!c) continue;
      /* Reuse the seat's private material when the player changes
       * rider. Preserve the registered rim and waterline effects. */
      t3_material *cl = first ? t3_material_clone(mat) : mat;
      cl->color = (t3_color){ c[0], c[1], c[2] };
      /* what each surface is: the helmet's shell a lacquered clear coat over its paint, the suit's fabric a matte knit
       * that goes flat at grazing angles (cloth never shines), skin a soft sheen of water */
      if (!strcmp(mat->name, "helmet")) cl->type = T3_MESH_PHYSICAL_MATERIAL, cl->roughness = 0.3f, cl->clearcoat = 1.0f, cl->clearcoat_roughness = 0.06f;
      else if (!strcmp(mat->name, "suit")) cl->type = T3_MESH_PHYSICAL_MATERIAL, cl->roughness = 0.88f, cl->diffuse_roughness = 0.7f, cl->sheen = 0.35f, cl->sheen_roughness = 0.9f, cl->sheen_color = (t3_color){ c[0] * 2 + 0.05f, c[1] * 2 + 0.05f, c[2] * 2 + 0.05f };
      else if (!strcmp(mat->name, "vest") || !strcmp(mat->name, "accent")) cl->type = T3_MESH_PHYSICAL_MATERIAL, cl->roughness = 0.64f, cl->diffuse_roughness = 0.38f;
      else if (!strcmp(mat->name, "deck")) cl->type = T3_MESH_PHYSICAL_MATERIAL, cl->roughness = 0.35f, cl->clearcoat = 0.8f, cl->clearcoat_roughness = 0.1f; /* gelcoat over the paint */
      else if (!strcmp(mat->name, "graphic")) cl->type = T3_MESH_PHYSICAL_MATERIAL, cl->roughness = 0.45f; /* a vinyl graphic on the gelcoat */
      else if (!strcmp(mat->name, "hood")) cl->type = T3_MESH_PHYSICAL_MATERIAL, cl->roughness = 0.4f, cl->clearcoat = 0.5f, cl->clearcoat_roughness = 0.2f;
      if (o->type == T3_SKINNED_MESH && seat < RACERS) { if (!strcmp(mat->name, "suit")) suit_mat[seat] = cl; else if (!strcmp(mat->name, "vest")) vest_mat[seat] = cl; else if (!strcmp(mat->name, "helmet")) helmet_mat[seat] = cl; }
      if (o->type == T3_MESH && seat < RACERS && !strcmp(mat->name, "deck") && !deck_mat[seat]) deck_mat[seat] = cl; /* (the sit-down's, painted first) */
      if (first) { t3_release(m->materials[k]); m->materials[k] = cl; }
      else cl->version++;
    }
  }
  for (int i = 0; i < o->child_count; i++) paint(o->children[i], seat, first);
}

/* The evening sky: one painted dome around the camera (the ProceduralSky still gives the sun's direction, the sun's colour
 * and the light it casts; its own picture is off). In the reflection too. The sun itself is a bright sprite, so the bloom
 * takes it. */
static t3_object *sky_dome, *sun_sprite;
static t3_material *sun_mat;
static t3_geometry *grid_geo(int nu, int nv, void (*fn)(float u, float v, float *p)) {
  int nvert = (nu + 1) * (nv + 1);
  float *pos = malloc((size_t)nvert * 12), *uv = malloc((size_t)nvert * 8), *nrm = calloc((size_t)nvert, 12);
  uint32_t *idx = malloc((size_t)(nu * nv * 6) * 4);
  for (int j = 0; j <= nv; j++)
    for (int i = 0; i <= nu; i++) {
      int k = j * (nu + 1) + i;
      float u = (float)i / (float)nu, v = (float)j / (float)nv;
      fn(u, v, pos + k * 3);
      nrm[k * 3 + 1] = 1;
      uv[k * 2] = u, uv[k * 2 + 1] = v;
    }
  int w = 0;
  for (int j = 0; j < nv; j++)
    for (int i = 0; i < nu; i++) {
      uint32_t a = (uint32_t)(j * (nu + 1) + i), b = a + 1, c = a + (uint32_t)nu + 1, d = c + 1;
      idx[w++] = a, idx[w++] = c, idx[w++] = b;
      idx[w++] = b, idx[w++] = c, idx[w++] = d;
    }
  t3_geometry *g = t3_geometry_new();
  { t3_attribute *a_ = t3_attribute_new(T3_FLOAT32, pos, nvert, 3); t3_geometry_set_attribute(g, T3_ATTR_POSITION, a_); t3_release(a_); }
  { t3_attribute *a_ = t3_attribute_new(T3_FLOAT32, nrm, nvert, 3); t3_geometry_set_attribute(g, T3_ATTR_NORMAL, a_); t3_release(a_); }
  { t3_attribute *a_ = t3_attribute_new(T3_FLOAT32, uv, nvert, 2); t3_geometry_set_attribute(g, T3_ATTR_UV, a_); t3_release(a_); }
  { t3_attribute *a_ = t3_attribute_new(T3_UINT32, idx, w, 1); t3_geometry_set_index(g, a_); t3_release(a_); }
  free(pos), free(uv), free(nrm), free(idx);
  return g;
}
#define SKY_R 5200.0f
static void dome_vertex(float u, float v, float *p) {
  /* v = 1 at the horizon: elevation = (1 - v)^1.7 of a quarter turn, below it the horizon's colour hangs down */
  float el = (float)pow(1.0f - v, 1.7f) * TAU * 0.25f, se, ce, sa, ca;
  cw_sincos(el, &se, &ce);
  cw_sincos((u - 0.5f) * TAU, &sa, &ca);
  p[0] = sa * ce * SKY_R, p[1] = se * SKY_R - (v > 0.999f ? 260.0f : 0.0f), p[2] = ca * ce * SKY_R;
}
static void quad_vertex(float u, float v, float *p) { p[0] = u - 0.5f, p[1] = 0.5f - v, p[2] = 0; }
static cw_node model_node(cw_node parent, const char *name, t3_object *o);
static cw_node dry_parent(cw_node root);
static cw_node plate_n;
/* a course's sky: its painted image on a material of its own */
static t3_material *sky_material(const char *path) {
  t3_material *m = t3_mesh_basic_material_new(0xffffff);
  m->map = cw_res_texture(cw_res_load(path, CW_RES_TEXTURE));
  if (m->map) { t3_retain(m->map); m->map->wrap_s = T3_REPEAT; m->map->color_space = T3_SRGB_COLOR_SPACE; }
  m->color = (t3_color){ 1.0f, 1.0f, 1.0f };
  m->depth_write = false;
  m->side = T3_DOUBLE_SIDE;
  m->fog = false;
  return m;
}
/* every course's sky is loaded here, so choosing a course does not read a texture off the disk. Each is imported as colour by a
 * .cwimport beside its image: on GL a loaded texture's sRGB cannot be changed afterwards */
static t3_material *sky_mats[LEVELS];
static void clouds_init(void) {
  t3_geometry *g = grid_geo(96, 48, dome_vertex);
  for (int i = 0; i < LEVELS; i++) sky_mats[i] = sky_material(COURSES[i]->sky);
  t3_material *m = sky_mats[G.level];
  t3_retain(m);
  t3_mesh *mesh = t3_mesh_new(g, m);
  t3_release(g), t3_release(m);
  mesh->base.frustum_culled = false;
  mesh->base.render_order = -100;
  sky_dome = (t3_object *)mesh;
  cw_node root = cw_node_get(cw_tree_root(cw_scene_app_tree()), "Root");
  G.clouds = cw_node_new("Node3D", "SkyDome");
  cw_node_add_child(root, G.clouds);
  cw_node3d_set_object(G.clouds, sky_dome);
  /* the sun: a soft dot far too bright for the screen */
  t3_geometry *q = grid_geo(1, 1, quad_vertex);
  t3_material *sm = t3_mesh_basic_material_new(0xffffff);
  cw_res dot = cw_res_load("res://effects/sun.png", CW_RES_TEXTURE);
  sm->map = cw_res_texture(dot);
  if (sm->map) t3_retain(sm->map);
  sm->color = (t3_color){ 42, 28, 13 };
  sm->transparent = true;
  sm->blending = T3_ADDITIVE_BLENDING;
  sm->depth_write = false;
  sm->fog = false;
  sun_mat = sm;
  t3_mesh *sq = t3_mesh_new(q, sm);
  t3_release(q), t3_release(sm);
  sq->base.frustum_culled = false;
  sq->base.render_order = -99;
  sun_sprite = (t3_object *)sq;
  G.sun_node = cw_node_new("Node3D", "SunDisc");
  cw_node_add_child(root, G.sun_node);
  cw_node3d_set_object(G.sun_node, sun_sprite);
}

/* Plants that move in the wind: the palms, pines and shrubs of a course lean downwind on the GPU (cartwheel/foliage.h),
 * a breath in a calm, a sway in a chop and a hard lean with gusts running through the grove in a storm. The wind is the
 * weather's (wx_wind), set on their materials when the course or the weather changes. A plant leans by a share of its
 * own height (the tallest of its parts, so the fronds and the trunk bend as one); a pine is stiffer than a palm. */
#define SWAY_MATS 24
static struct { t3_material *m; float height, stiff; } sway[SWAY_MATS];
static int sway_n, sway_key = -1;
int g_sway = 1; /* sw sway 0: no wind on the plants (the control of the wind check and its cost) */
static float sway_kind(const char *model) {
  if (strstr(model, "/palm.")) return 1.0f; /* the models by path: res://models/palm.glb */
  if (strstr(model, "/shrub.")) return 0.8f;
  if (strstr(model, "/pine.")) return 0.45f;
  return 0; /* rocks, cactus, hoodoos, driftwood: they stand */
}
static void sway_add(t3_material **mats, t3_geometry **geos, int parts, float stiff) {
  float top = 0;
  for (int p = 0; p < parts; p++) {
    cw_foliage_desc d = cw_foliage_default();
    if (!mats[p] || !cw_foliage_apply_mesh(mats[p], geos[p], &d)) continue;
    cw_foliage_get(mats[p], &d);
    if (d.height > top) top = d.height;
  }
  for (int p = 0; p < parts; p++) {
    if (!mats[p] || !cw_foliage_get(mats[p], NULL)) continue;
    int k = 0;
    while (k < sway_n && sway[k].m != mats[p]) k++;
    if (k == SWAY_MATS) continue;
    if (k == sway_n) sway_n++;
    sway[k].m = mats[p], sway[k].height = top, sway[k].stiff = stiff;
  }
  sway_key = -1;
}
/* every frame, cheap: values are set only when the course or the weather changed */
static void sway_tick(void) {
  int key = g_sway ? G.level * 16 + wx_now() : -2;
  if (key == sway_key || !sway_n) return;
  sway_key = key;
  if (!g_sway) {
    for (int k = 0; k < sway_n; k++) cw_foliage_remove(sway[k].m);
    return;
  }
  static const float LEAN[WX_N] = { 0.012f, 0.035f, 0.08f }, FREQ[WX_N] = { 0.3f, 0.45f, 0.7f }, GUST[WX_N] = { 0.3f, 0.5f, 0.7f };
  float wxv, wzv;
  wx_wind(&wxv, &wzv);
  float l = sqrtf(wxv * wxv + wzv * wzv) + 1e-4f;
  int w = wx_now();
  for (int k = 0; k < sway_n; k++) {
    cw_foliage_desc d = cw_foliage_default();
    d.height = sway[k].height;
    d.wind.strength = LEAN[w] * sway[k].stiff * sway[k].height;
    d.wind.frequency = FREQ[w];
    d.wind.direction[0] = wxv / l, d.wind.direction[1] = wzv / l;
    d.wind.gust = GUST[w];
    d.wind.gust_scale = 40;
    cw_foliage_apply(sway[k].m, &d);
  }
}

/* a scatter layer from a model and a density map; every instance stands in the ground it is placed on */
static void scatter_add(const char *model, const char *far_model, const char *map, float density, float smin, float smax, float range, uint32_t seed, bool tilt, float sink, float stiff) {
  cw_res res = cw_res_load(model, CW_RES_GLTF);
  t3_object *po = cw_gltf_instantiate(res);
  if (!po) return;
  cw_scatter_def s = cw_scatter_default_def();
  t3_object *stack[32];
  int sp = 0, parts = 0;
  stack[sp++] = po;
  while (sp > 0 && parts < CW_SCATTER_PARTS) {
    t3_object *o = stack[--sp];
    if (o->type == T3_MESH) {
      t3_mesh *m = (t3_mesh *)o;
      s.geometry[0][parts] = m->geometry;
      s.material[0][parts] = m->materials[0];
      t3_retain(m->geometry);
      t3_retain(s.material[0][parts]);
      parts++;
    }
    for (int i = 0; i < o->child_count && sp < 32; i++) stack[sp++] = o->children[i];
  }
  /* the far version, part for part in the same order with the near one's materials */
  t3_object *fo = far_model ? cw_gltf_instantiate(cw_res_load(far_model, CW_RES_GLTF)) : NULL;
  if (fo) {
    int fp = 0;
    sp = 0, stack[sp++] = fo;
    while (sp > 0 && fp < CW_SCATTER_PARTS) {
      t3_object *o = stack[--sp];
      if (o->type == T3_MESH) {
        t3_mesh *m = (t3_mesh *)o;
        s.geometry[1][fp] = m->geometry;
        t3_retain(m->geometry);
        s.material[1][fp] = s.material[0][fp];
        if (s.material[1][fp]) t3_retain(s.material[1][fp]);
        fp++;
      }
      for (int i = 0; i < o->child_count && sp < 32; i++) stack[sp++] = o->children[i];
    }
    s.lod_distance[0] = 140;
  }
  size_t db;
  uint8_t *dm = cw_asset_load(map, &db);
  s.density = density;
  s.density_map = dm;
  s.dm_w = s.dm_h = DEF->map_n;
  s.scale_min = smin, s.scale_max = smax;
  s.visible_range = range;
  s.fade = range * 0.08f;
  s.cast_shadow = false;
  s.density_knob = "scatter";
  s.seed = seed;
  s.sink = sink;
  s.align_to_normal = tilt;
  if (stiff > 0) sway_add(s.material[0], s.geometry[0], parts, stiff);
  cw_terrain_scatter_add(G.land, &s);
  cw_scatter_def_release(&s);
  free(dm);
  t3_release(po);
  if (fo) t3_release(fo);
}

static cw_node land_n, landmark_n, hook_n;
/* the land's tint over its splat. Red Reach's walls a shade toward ochre (sw rock_soft 0: as before, the flash sweep's
 * control): as made, most of a sunlit wall was saturated red (red over 80 % of the light), and spray drifting over it
 * from a rider alongside, or a mist puff in front of it, was six red flashes a second at the top of the picture */
int g_rock_soft = 1;
void view_land_tint(void) {
  t3_material *lm = G.land ? cw_terrain_material(G.land) : NULL;
  if (!lm) return;
  bool soft = g_rock_soft && !strcmp(DEF->id, "canyon");
  lm->color = soft ? (t3_color){ 1.55f * 0.88f, 1.5f * 1.45f, 1.45f * 1.5f } : (t3_color){ 1.55f, 1.5f, 1.45f };
  lm->version++;
}
static bool g_marks_stale = true;
/* the land in parts (land_init_part): the terrain and its cover, then a material layer a call, then a scatter layer a call */
static int land_init_part(cw_node root, int part) { /* the next part, or -1 when the land is made */
  const course_def *d = DEF;
  if (part == 0) {


  cw_node n = cw_node_new("Terrain3D", "Land");
  cw_node_set(n, "size_x", cw_val_int(d->quads));
  cw_node_set(n, "size_z", cw_val_int(d->quads));
  cw_node_set(n, "vertex_spacing", cw_val_float(d->spacing));
  cw_node_set(n, "min_height", cw_val_float(d->minh));
  cw_node_set(n, "max_height", cw_val_float(d->maxh));
  cw_node_set(n, "far_distance", cw_val_float(900));
  cw_node_set(n, "physics", cw_val_bool(true));
  cw_node_set(n, "heightmap", cw_val_string(d->heights));
  cw_node_add_child(root, n);
  land_n = n;
  G.land = cw_terrain_of(n);
  cw_terrain_set_side_detile(G.land, d->side_detile);
  view_land_tint();
  size_t bytes;
  uint32_t *ctl = cw_asset_load(d->control, &bytes);
  if (!ctl || bytes != (size_t)(d->quads + 1) * (d->quads + 1) * 4) CW_FATAL("course control missing");
  cw_terrain_set_control(G.land, 0, 0, d->quads + 1, d->quads + 1, ctl);
  free(ctl);
  return 1;
  }
  if (part - 1 < d->layer_n) {
    int i = part - 1;
    char p[64];
    size_t la, ln;
    snprintf(p, sizeof p, "%s-albedo.rgba", d->layer[i]);
    uint8_t *a = cw_asset_load(p, &la);
    snprintf(p, sizeof p, "%s-normal.rgba", d->layer[i]);
    uint8_t *nn = cw_asset_load(p, &ln);
    if (!a || !nn) CW_FATAL("terrain layer missing");
    cw_terrain_set_layer_pixels(G.land, i, a, nn, 1024, 1024, d->layer_uv[i]);
    free(a);
    free(nn);
    return part + 1;
  }
  if (part - 1 - d->layer_n < d->scatter_n) {
    const course_scatter *s = &d->scatter[part - 1 - d->layer_n];
    scatter_add(s->model, s->far_model, s->map, s->density, s->smin, s->smax, s->range, s->seed, s->sink, s->tilt, sway_kind(s->model));
    return part + 1 - 1 - d->layer_n < d->scatter_n ? part + 1 : -1;
  }
  return -1;
}
static void land_init(cw_node root) {
  for (int part = 0; part >= 0;) part = land_init_part(root, part);
}

/* the ramps: every part of the model instanced over the course's ramps. They stand still, so this runs when a course loads */
#define RAMP_PARTS 20 /* one per material: the ramp's, then its marks' */
static t3_instanced_mesh *ramp_parts[RAMP_PARTS];
static cw_node ramp_nodes[RAMP_PARTS];
static int ramp_part_n;
/* the jump's marks (ramp_marks.glb: masts at the lip with chequered boards and a lamp) are the parts from this one on;
 * sw ramp_marks 0 hides them (the jump-reading gate's control) */
static int ramp_mark_from = RAMP_PARTS;
int g_ramp_marks = 1, g_ramps_hide;
/* a ramp's deck by the place: timber on the courses whose ramps are slipways and jetties, painted steel elsewhere. sw
 * ramp_skin <-1 the course's, 0 steel, 1 timber> */
int g_ramp_skin = -1;
static t3_material *ramp_deck_mat;
static t3_texture *deck_tex[2];
/* sw deck_soft 0: the decks' old bold paint, amber chevrons every 7 m and a cream lip (tools/make-effects.mjs writes both:
 * the flash sweep's control). Loaded with the game like the others (loaded on the switch, GL had already sent it up as
 * linear colour before its colour space was set, and the paint came out washed white) */
int g_deck_soft = 1;
static t3_texture *deck_bold[2];
static t3_texture *deck_load(const char *path) {
  t3_texture *t = cw_res_texture(cw_res_load(path, CW_RES_TEXTURE));
  if (!t) return NULL;
  t3_retain(t);
  if (deck_tex[0]) t->wrap_s = deck_tex[0]->wrap_s, t->wrap_t = deck_tex[0]->wrap_t;
  t->color_space = T3_SRGB_COLOR_SPACE;
  return t;
}
static void ramps_skin(void) {
  static const char *const TIMBER[] = { "atoll", "sound", "canyon" };
  int k = 0;
  for (unsigned i = 0; i < sizeof TIMBER / sizeof TIMBER[0]; i++) if (!strcmp(DEF->id, TIMBER[i])) k = 1;
  if (g_ramp_skin >= 0) k = g_ramp_skin;
  t3_texture *want = !g_deck_soft && deck_bold[k] ? deck_bold[k] : deck_tex[k];
  if (ramp_deck_mat && want && ramp_deck_mat->map != want) { t3_material_set_map(ramp_deck_mat, want); ramp_deck_mat->version++; }
  for (int p = 0; p < ramp_part_n; p++) if (cw_node_valid(ramp_nodes[p])) cw_node_set(ramp_nodes[p], "visible", cw_val_bool(!g_ramps_hide && (p < ramp_mark_from || g_ramp_marks != 0)));
}
void view_ramps_refresh(void) { ramps_skin(); }
static void ramps_apply(void) {
  ramps_skin();
  for (int p = 0; p < ramp_part_n; p++) {
    t3_instanced_mesh *im = ramp_parts[p];
    im->count = RAMPS;
    for (int r = 0; r < RAMPS; r++) {
      t3_mat4 m;
      bool bigr = DEF->ramps[r][5] > 0;
      t3_mat4_compose(&m, (t3_vec3){ DEF->ramps[r][0], ramp_top_at(r), DEF->ramps[r][1] }, t3_quat_from_euler((t3_euler){ 0, DEF->ramps[r][2], 0, T3_YXZ }), bigr ? (t3_vec3){ RAMP_BIG_XZ, RAMP_BIG_Y, RAMP_BIG_XZ } : (t3_vec3){ 1, 1, 1 });
      t3_instanced_mesh_set_matrix_at(im, r, &m);
    }
    if (im->instance_matrix) im->instance_matrix->version++; /* a second course's places must reach the GPU */
  }
}
static void ramps_init(cw_node root) {
  static const char *const FILES[2] = { "res://models/ramp.glb", "res://models/ramp_marks.glb" };
  for (int fi = 0; fi < 2; fi++) {
  if (fi == 1) ramp_mark_from = ramp_part_n;
  t3_object *src = cw_gltf_instantiate(cw_res_load(FILES[fi], CW_RES_GLTF));
  t3_object *stack[16];
  int sp = 0;
  stack[sp++] = src;
  while (sp > 0) {
    t3_object *o = stack[--sp];
    if (o->type == T3_MESH && ramp_part_n < RAMP_PARTS) {
      t3_mesh *m = (t3_mesh *)o;
      t3_instanced_mesh *im = t3_instanced_mesh_new(m->geometry, m->materials[0], RAMP_MAX);
      ((t3_object *)im)->cast_shadow = true, ((t3_object *)im)->receive_shadow = true;
      char name[24];
      snprintf(name, sizeof name, "RampPart%d", ramp_part_n);
      /* (in the refraction like everything else: the water's see-through fade shows a deck under the surface softly, tests/jetski-water-ramp.mjs) */
      ramp_nodes[ramp_part_n] = model_node(dry_parent(root), name, (t3_object *)im);
      t3_sphere everywhere = { { 0, 0, 0 }, 4000 };
      t3_instanced_mesh_set_bounding_sphere(im, &everywhere);
      if (fi == 0 && m->materials[0]->name && !strcmp(m->materials[0]->name, "deck")) ramp_deck_mat = m->materials[0];
      ramp_parts[ramp_part_n++] = im;
      t3_release(im);
    }
    for (int i = 0; i < o->child_count && sp < 16; i++) stack[sp++] = o->children[i];
  }
  t3_release(src);
  }
  /* both decks loaded with the game, so a course change reads nothing off the disk */
  if (ramp_deck_mat) { deck_tex[0] = ramp_deck_mat->map; if (deck_tex[0]) t3_retain(deck_tex[0]); }
  deck_tex[1] = deck_load("res://textures/ramp-deck-wood.png");
  deck_bold[0] = deck_load("res://textures/ramp-deck-bold.png");
  deck_bold[1] = deck_load("res://textures/ramp-deck-wood-bold.png");
  ramps_apply();
}

/* what a course sets by hand: its models instanced over their places, made when the course loads */
#define PLACED_PARTS 40
static cw_node placed_n[PLACED_PARTS];
static int placed_count;
static void placed_apply(cw_node root) {
  for (int i = 0; i < placed_count; i++) cw_node_free(placed_n[i]);
  placed_count = 0;
  const course_def *d = DEF;
  for (int mi = 0; mi < d->model_n; mi++) {
    int n = 0;
    for (int q = 0; q < d->placed_n; q++) if ((int)d->placed[q][0] == mi) n++;
    if (!n) continue;
    t3_object *src = cw_gltf_instantiate(cw_res_load(d->models[mi], CW_RES_GLTF));
    t3_object *stack[16];
    int sp = 0;
    stack[sp++] = src;
    while (sp > 0) {
      t3_object *o = stack[--sp];
      if (o->type == T3_MESH && placed_count < PLACED_PARTS) {
        t3_mesh *m = (t3_mesh *)o;
        t3_instanced_mesh *im = t3_instanced_mesh_new(m->geometry, m->materials[0], n);
        ((t3_object *)im)->cast_shadow = true, ((t3_object *)im)->receive_shadow = true;
        int k = 0;
        for (int q = 0; q < d->placed_n; q++) {
          const float *p = d->placed[q];
          if ((int)p[0] != mi) continue;
          t3_mat4 mat;
          float y = p[7] > 0 ? 0 : ground_at(p[1], p[2]);
          t3_mat4_compose(&mat, (t3_vec3){ p[1], y, p[2] }, t3_quat_from_euler((t3_euler){ 0, p[3], 0, T3_YXZ }), (t3_vec3){ p[4], p[4], p[4] });
          t3_instanced_mesh_set_matrix_at(im, k++, &mat);
        }
        char name[24];
        snprintf(name, sizeof name, "Placed%d", placed_count);
        placed_n[placed_count] = model_node(dry_parent(root), name, (t3_object *)im);
        placed_count++;
        t3_release(im);
      }
      for (int i = 0; i < o->child_count && sp < 16; i++) stack[sp++] = o->children[i];
    }
    t3_release(src);
  }
}

/* Near-field markers: a line of small floats strung out from each buoy on its far side (the side a rider must not
 * pass), orange and white, sitting in the moving water. A rider rounding a mark passes a few of them a few metres
 * off, which is what gives 80 km/h its speed. Render only: the race never sees them. sw floats 0: none (the
 * control). fx.near_floats counts floats that came within 15 m of the player. */
#define FLOATS_MAX 256
#define FLOATS_PER_MARK 7
int g_floats = 1;
float g_plate = -1; /* sw plate <depth>: a flat orange plate 7 m ahead of the human, this far under the surface, for the see-through gate (render only; -1: none) */
float g_sink; /* sw sink <m>: the human's craft and rider drawn this far lower, for the see-through gate (render only) */
int32_t g_near_floats;
static t3_instanced_mesh *float_im[2];
static cw_node float_node[2];
static float float_at[FLOATS_MAX][3]; /* x, z, yaw */
static int float_buoy[FLOATS_MAX], float_side_n[2], float_side_of[FLOATS_MAX], float_slot[FLOATS_MAX];
static bool float_close[FLOATS_MAX];
int float_count; /* floats on this course (fx.floats) */
static bool float_spot_clear(float x, float z, float buoy_s) {
  if (ground_at(x, z) > -0.8f) return false;
  for (int r = 0; r < RAMPS; r++) { float dx = x - G.ramp_x[r], dz = z - G.ramp_z[r]; if (dx * dx + dz * dz < 18.0f * 18.0f) return false; }
  /* clear of every other stretch of the course (a course that doubles back past this mark) */
  for (int i = 0; i < TRACK_N; i++) {
    float ds = fabsf((float)i / TRACK_N * COURSE_LEN - buoy_s);
    if (ds > COURSE_LEN * 0.5f) ds = COURSE_LEN - ds;
    if (ds < 50) continue;
    float dx = x - TRACK[i][0], dz = z - TRACK[i][1];
    if (dx * dx + dz * dz < 16.0f * 16.0f) return false;
  }
  for (int b = 0; b < BUOY_N; b++) { float dx = x - BUOYS[b][0], dz = z - BUOYS[b][1]; if (dx * dx + dz * dz < 2.5f * 2.5f) return false; }
  return true;
}
static void floats_apply(cw_node root) {
  for (int k = 0; k < 2; k++) if (cw_node_valid(float_node[k])) { cw_node_free(float_node[k]); float_node[k] = (cw_node){ 0 }; float_im[k] = NULL; }
  float_count = 0;
  float_side_n[0] = float_side_n[1] = 0;
  for (int b = 0; b < BUOY_N; b++) {
    const float *m = BUOYS[b];
    float sx, sz, tx, tz;
    track_at(m[3], &sx, &sz, &tx, &tz);
    float tl = sqrtf(tx * tx + tz * tz) + 1e-6f;
    tx /= tl, tz /= tl;
    float ox = -tz * m[2], oz = tx * m[2]; /* the mark's far side (sw wrong_side puts a rider there) */
    for (int k = 0; k < FLOATS_PER_MARK && float_count < FLOATS_MAX; k++) {
      float d = 3.2f + 2.6f * (float)k, x = m[0] + ox * d, z = m[1] + oz * d;
      if (!float_spot_clear(x, z, m[3])) break;
      int c = k & 1;
      float_at[float_count][0] = x, float_at[float_count][1] = z, float_at[float_count][2] = cw_atan2(ox, oz) + 0.4f * (float)k;
      float_buoy[float_count] = b, float_side_of[float_count] = c, float_slot[float_count] = float_side_n[c]++;
      float_close[float_count] = false;
      float_count++;
    }
  }
  static t3_geometry *geo;
  static t3_material *mat[2];
  if (!geo) {
    geo = t3_sphere_geometry_new(0.27f, 14, 9);
    mat[0] = t3_mesh_standard_material_new(0xf2581c), mat[1] = t3_mesh_standard_material_new(0xf1efe8);
    for (int k = 0; k < 2; k++) mat[k]->roughness = 0.42f, mat[k]->metalness = 0; /* moulded plastic */
  }
  for (int k = 0; k < 2; k++) {
    if (!float_side_n[k]) continue;
    float_im[k] = t3_instanced_mesh_new(geo, mat[k], float_side_n[k]);
    ((t3_object *)float_im[k])->receive_shadow = true;
    t3_sphere big = { { 0, 0, 0 }, 4000 };
    t3_instanced_mesh_set_bounding_sphere(float_im[k], &big);
    float_node[k] = model_node(dry_parent(root), k ? "FloatsWhite" : "FloatsOrange", (t3_object *)float_im[k]);
    t3_release(float_im[k]);
  }
}
static void floats_sync(double wt) {
  for (int i = 0; i < float_count; i++) {
    t3_instanced_mesh *im = float_im[float_side_of[i]];
    if (!im) continue;
    float x = float_at[i][0], z = float_at[i][1];
    bool on = g_floats && !g_buoy_hide && buoy_on(float_buoy[i]);
    float k = on ? 1.0f : 0.0f;
    float h = cw_water_height_at(G.water, x, z, wt);
    t3_mat4 mat;
    t3_mat4_compose(&mat, (t3_vec3){ x, h - 0.06f, z }, t3_quat_from_euler((t3_euler){ 0, float_at[i][2], 0, T3_YXZ }), (t3_vec3){ k, 0.7f * k, k });
    t3_instanced_mesh_set_matrix_at(im, float_slot[i], &mat);
  }
  for (int k = 0; k < 2; k++) if (float_im[k] && float_im[k]->instance_matrix) float_im[k]->instance_matrix->version++; /* they ride the swell: new places every frame */
}
/* each tick: floats the player came within 15 m of */
static void floats_count(void) {
  const craft *p = &G.c[0];
  for (int i = 0; i < float_count; i++) {
    float dx = float_at[i][0] - p->x, dz = float_at[i][1] - p->z;
    bool close = g_floats && !g_buoy_hide && buoy_on(float_buoy[i]) && dx * dx + dz * dz < 15.0f * 15.0f && G.state == RACE_ON;
    if (close && !float_close[i]) g_near_floats++;
    float_close[i] = close;
  }
}

/* the marks and the look of the course in G.level */
static void marks_apply(cw_node root) {
  if (cw_node_valid(landmark_n)) cw_node_free(landmark_n);
  if (cw_node_valid(hook_n)) cw_node_free(hook_n);
  landmark_n = hook_n = (cw_node){ 0 };
  const course_def *d = DEF;
  if (d->landmark) {
    t3_object *o = cw_gltf_instantiate(cw_res_load(d->landmark, CW_RES_GLTF));
    shadows(o);
    landmark_n = model_node(root, "Landmark", o);
    cw_node3d_set_position(landmark_n, (t3_vec3){ d->landmark_at[0], d->landmark_at[1], d->landmark_at[2] });
    t3_release(o);
  }
  if (d->hook.model) {
    t3_object *o = cw_gltf_instantiate(cw_res_load(d->hook.model, CW_RES_GLTF));
    shadows(o);
    hook_n = model_node(dry_parent(root), "Hook", o);
    cw_node3d_set_position(hook_n, (t3_vec3){ d->hook.x, d->hook.kind == 4 ? ground_at(d->hook.x, d->hook.z) : 0, d->hook.z });
    cw_node3d_set_rotation(hook_n, (t3_vec3){ 0, cw_atan2(d->hook.dirx, d->hook.dirz), 0 }); /* its span across the way through */
    t3_release(o);
  }
}
static void props_apply(cw_node root) {
  const course_def *d = DEF;
  for (int i = 0; i < d->prop_n; i++) {
    cw_node n = cw_node_get(root, d->props[i][0]);
    const cw_prop *p = cw_node_valid(n) ? cw_node_find_prop(n, d->props[i][1], NULL) : NULL;
    cw_value v;
    if (!p || !cw_value_parse(d->props[i][2], p->type, &v) || !cw_node_set(n, d->props[i][1], v)) CW_FATAL("course %s: %s.%s = %s refused", d->id, d->props[i][0], d->props[i][1], d->props[i][2]);
  }
}
/* the course's own light and water, before the day's weather goes on top (weather.c) */
void view_props_reset(void) { props_apply(cw_node_get(cw_tree_root(cw_scene_app_tree()), "Root")); }
static void mask_apply(void) {
  size_t mb;
  float *mask = cw_asset_load(DEF->mask, &mb);
  if (!mask || mb != (size_t)DEF->mask_n * DEF->mask_n * 4) CW_FATAL("wave mask missing");
  cw_water_set_wave_mask(G.water, mask, DEF->mask_n, DEF->mask_n);
  wx_mask_base(mask, DEF->mask_n); /* the event lifts the swell over this */
  free(mask);
}
static void sky_apply(void) {
  t3_mesh *dome = (t3_mesh *)sky_dome;
  t3_material *m = sky_mats[G.level];
  if (dome->materials[0] != m) {
    t3_retain(m);
    t3_release(dome->materials[0]);
    dome->materials[0] = m;
  }
  if (sun_mat) sun_mat->color = (t3_color){ 42 * DEF->sun_disc, 28 * DEF->sun_disc, 13 * DEF->sun_disc };
}
/* G.level changed */
void view_course_apply(void) {
  if (g_cam_cut) G.cam[0] = 0, G.look[0] = 0;
  cw_node root = cw_node_get(cw_tree_root(cw_scene_app_tree()), "Root");
  if (cw_node_valid(land_n)) { G.land = NULL; cw_node_free(land_n); }
  land_init(root);
  mask_apply();
  sky_apply();
  marks_apply(root);
  placed_apply(root);
  props_apply(root);
  ramps_apply();
  floats_apply(root);
  life_course_apply(root);
  wx_course_apply();
  g_marks_stale = true;
}

/* a bigger sea, a taller mark: a crest of the open sea at its worst stands higher than a mast made for a lagoon */
float mark_size(void) {
  float amp = 0;
  for (int i = 0; i < 4; i++) amp += DEF->waves[i][2] + DEF->waves[i][3] * DEF->swell[1];
  return fminf(1.45f, fmaxf(1.0f, 1.0f + (amp - 2.0f) * 0.12f));
}

/* the buoy's band and lamp take its side's colour; one shared material per side. The red side's paint is an orange red
 * (sw buoy_soft 0: the old pure red, the flash sweep's control). Pure red, it and its reflection were saturated red, and
 * passing a buoy at arm's length in a storm its reflection broken up by the chop was five red flashes a second in the
 * middle of the picture; the orange red keeps under the saturated-red share in the picture and in the water */
int g_buoy_soft = 1;
static t3_color buoy_col(int side) {
  return side ? (g_buoy_soft ? (t3_color){ 1.0f, 0.26f, 0.06f } : (t3_color){ 1.0f, 0.12f, 0.03f }) : (t3_color){ 0.98f, 0.72f, 0.02f };
}
void view_buoy_repaint(void) {
  for (int side = 0; side < 2; side++) for (int l = 0; l < 2; l++) {
    t3_material *m = l ? lamp_mat[side] : band_mat[side];
    if (!m) continue;
    t3_color col = buoy_col(side);
    float e = l ? 6.0f : 1.1f;
    m->color = col, m->emissive = (t3_color){ col.r * e, col.g * e, col.b * e };
    m->version++;
  }
}
static void buoy_paint(t3_object *o, int side) {
  if (o->type == T3_MESH) {
    t3_mesh *m = (t3_mesh *)o;
    for (int k = 0; k < m->material_count; k++) {
      t3_material *mat = m->materials[k];
      if (!mat || !mat->name) continue;
      bool lamp = !strcmp(mat->name, "lamp");
      if (!lamp && strcmp(mat->name, "band")) continue;
      t3_material **slot = lamp ? &lamp_mat[side] : &band_mat[side];
      if (!*slot) {
        *slot = t3_material_clone(mat);
        t3_color col = buoy_col(side);
        (*slot)->color = col;
        /* lit, so the colour holds in the dark and through rain */
        float e = lamp ? 6.0f : 1.1f;
        (*slot)->emissive = (t3_color){ col.r * e, col.g * e, col.b * e };
      }
      t3_retain(*slot);
      t3_release(m->materials[k]);
      m->materials[k] = *slot;
    }
  }
  for (int i = 0; i < o->child_count; i++) buoy_paint(o->children[i], side);
}

/* the props (craft, ramps, buoys, floats, placed things) hang under one node; all of them draw in the water's refraction, so the hull and the rider's legs show through the surface */
static cw_node dry_group;
static cw_node dry_parent(cw_node root) {
  if (!cw_node_valid(dry_group)) {
    dry_group = cw_node_new("Node3D", "Props");
    cw_node_add_child(root, dry_group);
  }
  return dry_group;
}
static cw_node model_node(cw_node parent, const char *name, t3_object *o) {
  cw_node n = cw_node_new("Node3D", name);
  cw_node_add_child(parent, n);
  cw_node3d_set_object(n, o);
  return n;
}

/* view_init in steps (view_init_step, the start's warm-up): the land a part a call, then each part's files loaded in the
 * background before it (the same loads, finished in request order: the same objects in the same order), then the part */
static cw_res vi_res[24];
static int vi_nres;
static void vi_fetch(const char *path, cw_res_type type) { if (path && vi_nres < 24) vi_res[vi_nres++] = cw_res_load_async(path, type, NULL, NULL); }
static bool vi_fetched(bool again) { /* the loads are in (a test's one-frame warm-up finishes them now) */
  for (int i = 0; i < vi_nres; i++)
    if (cw_res_get_state(vi_res[i]) == CW_RES_STATE_LOADING) {
      if (!again) return false;
      cw_res_wait_all();
      break;
    }
  return true;
}
static void vi_release(void) { /* (the part's own loads hold them now) */
  for (int i = 0; i < vi_nres; i++) cw_res_release(vi_res[i]);
  vi_nres = 0;
}
static cw_node vi_root;
static void view_init_racers(void);
static void view_init_buoys(void);
static void view_init_end(void);
static const char *const VI_RACER_FILES[] = { "res://models/craft.glb", "res://models/rider.glb", "res://models/standup.glb", "res://models/standup_lo.glb",
                                              "res://models/buoy.glb", "res://models/mark_left.glb", "res://models/mark_right.glb" };
int view_init_step(bool again) { /* 1 done, 0 a part made, -1 waiting on its files */
  enum { V_HEAD, V_LAND, V_CLOUDS, V_MID, V_RACERS, V_BUOYS, V_RAMPS, V_END, V_DONE };
  static int stage, part, fetching;
  cw_node root = vi_root;
  if (fetching) { /* this step's files */
    if (!vi_fetched(again)) return -1;
    fetching = 0;
  }
  switch (stage) {
    case V_HEAD: {
      CW_PROFILE_SCOPE("view.head");
      cw_tree *t = cw_scene_app_tree();
      root = vi_root = cw_node_get(cw_tree_root(t), "Root");
      G.water = cw_node_get(root, "Water");
      G.camera = cw_node_get(root, "Camera");
      G.sun = cw_node_get(root, "Sun");
      G.sky = cw_node_get(root, "Sky");
      part = 0;
      stage = V_LAND;
      return 0;
    }
    case V_LAND: {
      CW_PROFILE_SCOPE("view.land");
      const course_def *d = DEF;
      int sc = part - 1 - d->layer_n; /* a scatter layer's models first */
      if (sc >= 0 && sc < d->scatter_n && !vi_nres) {
        vi_fetch(d->scatter[sc].model, CW_RES_GLTF), vi_fetch(d->scatter[sc].far_model, CW_RES_GLTF);
        fetching = 1;
        return 0;
      }
      part = land_init_part(root, part);
      vi_release();
      if (part < 0) {
        for (int i = 0; i < LEVELS; i++) vi_fetch(COURSES[i]->sky, CW_RES_TEXTURE); /* clouds_init's */
        vi_fetch("res://effects/sun.png", CW_RES_TEXTURE);
        fetching = 1;
        stage = V_CLOUDS;
      }
      return 0;
    }
    case V_CLOUDS: {
      CW_PROFILE_SCOPE("view.clouds");
      clouds_init();
      vi_release();
      stage = V_MID;
      return 0;
    }
    case V_MID: {
      CW_PROFILE_SCOPE("view.mid");
      mask_apply();
      props_apply(root);
      for (int i = 0; i < (int)(sizeof VI_RACER_FILES / sizeof *VI_RACER_FILES); i++) vi_fetch(VI_RACER_FILES[i], CW_RES_GLTF);
      fetching = 1;
      stage = V_RACERS;
      return 0;
    }
    case V_RACERS: view_init_racers(); vi_release(); stage = V_BUOYS; return 0;
    case V_BUOYS:
      view_init_buoys();
      vi_fetch("res://models/ramp.glb", CW_RES_GLTF), vi_fetch("res://models/ramp_marks.glb", CW_RES_GLTF); /* ramps_init's */
      vi_fetch("res://textures/ramp-deck-wood.png", CW_RES_TEXTURE), vi_fetch("res://textures/ramp-deck-bold.png", CW_RES_TEXTURE);
      vi_fetch("res://textures/ramp-deck-wood-bold.png", CW_RES_TEXTURE);
      fetching = 1;
      stage = V_RAMPS;
      return 0;
    case V_RAMPS: {
      CW_PROFILE_SCOPE("view.ramps");
      ramps_init(root);
      vi_release();
      vi_fetch("res://models/gate.glb", CW_RES_GLTF);
      fetching = 1;
      stage = V_END;
      return 0;
    }
    case V_END: view_init_end(); vi_release(); stage = V_DONE; return 1;
  }
  return 1;
}
void view_init(void) {
  while (view_init_step(true) != 1) {}
}
static void view_init_racers(void) {
  CW_PROFILE_SCOPE("view.racers");
  cw_node root = vi_root;
  cw_res craft_res = cw_res_load("res://models/craft.glb", CW_RES_GLTF);
  cw_res rider_res = cw_res_load("res://models/rider.glb", CW_RES_GLTF);
  cw_res stand_res[2] = { cw_res_load("res://models/standup.glb", CW_RES_GLTF), cw_res_load("res://models/standup_lo.glb", CW_RES_GLTF) };
  for (int i = 0; i < RACERS; i++) {
    char name[24];
    snprintf(name, sizeof name, "Craft%d", i);
    t3_object *co = cw_gltf_instantiate(craft_res);
    paint(co, i, true);
    if (i == 0) shadows(co);
    craft_n[i] = model_node(dry_parent(root), name, co);
    bars_o[i] = t3_object_get_by_name(co, "Bars");
    sit_o[i] = co;
    sit_part[i][0] = t3_object_get_by_name(co, "Hull"), sit_part[i][1] = bars_o[i];
    for (int l = 0; l < 2; l++) {
      t3_object *so = cw_gltf_instantiate(stand_res[l]);
      paint(so, i, true);
      stand_o[i][l] = so;
      if (i == 0 || l == 0) shadows(so);
      snprintf(name, sizeof name, "Stand%d%s", i, l ? "Far" : "");
      cw_node sn = cw_node_new("Node3D", name);
      cw_node_add_child(craft_n[i], sn);
      cw_node3d_set_position(sn, (t3_vec3){ 0, STAND_LIFT, 0 });
      cw_node3d_set_object(sn, so);
      pole_o[i][l] = t3_object_get_by_name(so, "Pole"), sbars_o[i][l] = t3_object_get_by_name(so, "Bars");
      stand_part[i][l][0] = t3_object_get_by_name(so, "Hull"), stand_part[i][l][1] = pole_o[i][l], stand_part[i][l][2] = sbars_o[i][l];
      for (int n = 0; n < 6; n++) { char pn[12]; snprintf(pn, sizeof pn, "Plate%d", n + 1); stand_part[i][l][3 + n] = t3_object_get_by_name(so, pn); }
      for (int k = 0; k < 9; k++) if (stand_part[i][l][k]) set_visible(stand_part[i][l][k], false);
      t3_release(so);
    }
    rider_scale[i][0] = LOOK[rider_of(i)].broad, rider_scale[i][1] = LOOK[rider_of(i)].tall;
    snprintf(name, sizeof name, "Rider%d", i);
    rider_n[i] = cw_node_new("Node3D", name);
    cw_node_add_child(craft_n[i], rider_n[i]);
    cw_node3d_set_scale(rider_n[i], (t3_vec3){ rider_scale[i][0], rider_scale[i][1], rider_scale[i][0] });
    t3_object *ro = cw_gltf_instantiate(rider_res);
    paint(ro, i, true);
    rider_o[i] = ro;
    painted_as[i] = rider_of(i);
    if (i == 0) shadows(ro);
    cw_node3d_set_object(rider_n[i], ro);
    rider_bind(i, ro);
    { cw_rim_light_desc rl = cw_rim_light_default(); rl.color = (t3_color){ 1.0f, 0.82f, 0.62f }; rl.strength = 0.1f; rl.power = 5.0f; cw_rim_light_apply_tree(ro, &rl); }
    t3_release(ro);
    t3_release(co);
  }
  /* the buoys: one colour per side */
}
static void view_init_buoys(void) {
  CW_PROFILE_SCOPE("view.buoys");
  cw_node root = vi_root;
  cw_res buoy_res = cw_res_load("res://models/buoy.glb", CW_RES_GLTF);
  cw_res mark_left_res = cw_res_load("res://models/mark_left.glb", CW_RES_GLTF), mark_right_res = cw_res_load("res://models/mark_right.glb", CW_RES_GLTF);
  for (int b = 0; b < BUOY_MAX; b++) {
    char name[24];
    snprintf(name, sizeof name, "Buoy%d", b);
    int side = (b & 1) == 0; /* every course alternates, beginning on the right */
    /* side 1: keep it on your right, so the board's arrow points left */
    t3_object *o = cw_gltf_instantiate(side ? mark_left_res : mark_right_res);
    buoy_paint(o, side);
    shadows(o);
    /* (lit, and under the water its float reached the refraction: on WebGPU it came through the wakes as lime patches) */
    buoy_n[b] = model_node(dry_parent(root), name, o);
    t3_release(o);
    snprintf(name, sizeof name, "BuoyOld%d", b);
    o = cw_gltf_instantiate(buoy_res);
    buoy_paint(o, side);
    buoy_old_n[b] = model_node(dry_parent(root), name, o);
    t3_release(o);
    cw_node_set(buoy_old_n[b], "visible", cw_val_bool(false));
    mark_scale[b] = 0.72f;
    buoy_phase[b] = (float)b * 1.7f;
  }
  /* stunt mode's rings: a gold hoop over each ramp's jump, lit like the buoys' bands */
  if (band_mat[0]) {
    ring_mat = t3_material_clone(band_mat[0]);
    ring_mat->color = (t3_color){ 1.0f, 0.78f, 0.2f };
    ring_mat->emissive = (t3_color){ 1.2f, 0.85f, 0.2f };
    for (int k = 0; k < RAMP_MAX; k++) {
      char name[24];
      snprintf(name, sizeof name, "Ring%d", k);
      t3_geometry *g = t3_torus_geometry_new(4.5f, 0.32f, 10, 48, 6.2831853f);
      t3_mesh *m = t3_mesh_new(g, ring_mat);
      ring_n[k] = model_node(dry_parent(root), name, (t3_object *)m);
      t3_release(m); t3_release(g);
      cw_node_set(ring_n[k], "visible", cw_val_bool(false));
    }
  }
}
static void view_init_end(void) {
  CW_PROFILE_SCOPE("view.end");
  cw_node root = vi_root;
  /* the lighthouse stands on the islet's top, the gate floats on the line */
  {
    marks_apply(root);
    placed_apply(root);
    cw_res gr = cw_res_load("res://models/gate.glb", CW_RES_GLTF);
    t3_object *go = cw_gltf_instantiate(gr);
    shadows(go);
    gate_n = model_node(root, "Gate", go);
    t3_release(go);
  }
  floats_apply(root);
  podium_init(dry_parent(root));
  life_course_apply(root);
  wx_course_apply();
  fx_init(cw_node_get(root, "Fx"));
  rider_init();
}

static float lerpf(float a, float b, float t) { return a + (b - a) * t; }
static float lerp_angle(float a, float b, float t) {
  float d = b - a;
  while (d > 3.14159265f) d -= TAU;
  while (d < -3.14159265f) d += TAU;
  return a + d * t;
}

static t3_quat craft_quat(float yaw, float pitch, float roll) {
  /* forward +z: yaw about y, then nose up (minus x), then roll about z */
  return t3_quat_from_euler((t3_euler){ -pitch, yaw, roll, T3_YXZ });
}

/* the attract loop: long tracking shots of the leader out on the water. The camera is always well above the surface and clear of
 * the land; it rides with the craft and its height is smoothed, so it does not bob. */
/* land on the sight line from the camera to the craft */
static bool land_between(float x, float y, float z, const craft *c) {
  for (int i = 1; i < 8; i++) {
    float t = (float)i / 8.0f;
    if (ground_at(x + (c->x - x) * t, z + (c->z - z) * t) > y + (c->y + 0.8f - y) * t) return true;
  }
  return false;
}
static bool shot_blocked(float x, float z, float up, const craft *c) {
  float h = cw_water_height_at(G.water, x, z, G.wt), g = ground_at(x, z);
  return g > -1.5f || land_between(x, (h > g ? h : g) + up, z, c);
}

/* the sight line from a camera at (x, y, z) to the hull: how high the camera must stand for the swell between them to leave
 * the hull in view, and (with y) whether a crest hides it now */
static float clear_of_swell(float x, float z, const craft *c) {
  /* (to the top of the hull, over all but the last of the line: the water right at the hull is the hull's own, and asking to
   * clear it sends the camera up into the sky) */
  float need = -1e9f, ty = c->y + 0.45f;
  for (int i = 1; i < 7; i++) {
    float t = (float)i / 8.0f;
    float h = cw_water_height_at(G.water, x + (c->x - x) * t, z + (c->z - z) * t, G.wt) + 0.15f;
    float y = (h - ty * t) / (1.0f - t);
    if (y > need) need = y;
  }
  return need;
}
int g_attract_clear = 1; /* debug: 0 is the control, a camera that ignores the swell */
float g_cam_push;        /* metres the chase is held out from a ramp side now (debug cam.ramp_push) */
int g_ramp_cam = 1;      /* sw ramp_cam 0: the old chase up a ramp (the flash sweep's control) */
float g_cam_acc_max; /* the chase camera's worst acceleration while racing, m/s^2 */
int32_t g_cam_flips, g_cam_ticks; /* ticks its acceleration (over 30 m/s^2) turned back on itself; ticks measured */
int g_cam_jitter;    /* debug: 1 shakes the chase camera, the no-shake gate's control */

/* a ramp within margin metres of (x, z) (its deck's footprint grown by that much): the height of its top, or -1e9 */
static float ramp_near(float x, float z, float margin) {
  float top = -1e9f;
  for (int r = 0; r < RAMPS; r++) {
    float dx = x - G.ramp_x[r], dz = z - G.ramp_z[r], reach = ramp_hl(r) + margin;
    if (dx * dx + dz * dz > reach * reach + ramp_hw(r) * ramp_hw(r)) continue;
    float sy, cy;
    cw_sincos(G.ramp_yaw[r], &sy, &cy);
    float a = dx * sy + dz * cy, l = dx * -cy + dz * sy;
    if (fabsf(a) > ramp_hl(r) + margin || fabsf(l) > ramp_hw(r) + margin) continue;
    float t = ramp_top_at(r) + g_ramp_lift;
    if (t > top) top = t;
  }
  return top;
}
/* the attract's shot from (x, z) is in the way of something standing in the sea: the camera at a ramp (in its piles or over
 * its deck), now or a second and a half on as the craft goes, a ramp's deck or a buoy between it and the craft, or a buoy
 * at the lens */
static bool attract_in_way(float x, float z, const craft *c) {
  float ax = x + c->vx * 1.5f, az = z + c->vz * 1.5f;
  if (ramp_near(x, z, 7.0f) > -1e8f || ramp_near(ax, az, 7.0f) > -1e8f) return true;
  for (int i = 1; i < 8; i++) {
    float t = (float)i / 8.0f, px = x + (c->x - x) * t, pz = z + (c->z - z) * t;
    if (ramp_near(px, pz, 2.0f) > -1e8f || ramp_near(px + c->vx * 1.5f, pz + c->vz * 1.5f, 2.0f) > -1e8f) return true;
    for (int b = 0; b < BUOY_N; b++) {
      float dx = BUOYS[b][0] - px, dz = BUOYS[b][1] - pz, ex = BUOYS[b][0] - (px + c->vx * 1.2f), ez = BUOYS[b][1] - (pz + c->vz * 1.2f);
      if (dx * dx + dz * dz < 4.0f * 4.0f || ex * ex + ez * ez < 4.0f * 4.0f) return true;
    }
  }
  for (int b = 0; b < BUOY_N; b++) {
    float dx = BUOYS[b][0] - x, dz = BUOYS[b][1] - z, ex = BUOYS[b][0] - ax, ez = BUOYS[b][1] - az;
    if (dx * dx + dz * dz < 9.0f * 9.0f || ex * ex + ez * ez < 9.0f * 9.0f) return true;
  }
  return false;
}
/* The attract's calm camera (sw attract_calm 0: the old one, the flash sweep's control). It rode 1 to 2 m over the water
 * with its height on the chop under it and its aim on the bobbing hull, so the picture rocked with the chop, a regular
 * 3.5 Hz flicker at the left of the picture; and nothing kept it out of what stands in the sea: it drove through a
 * ramp's piles and under its deck, and swept a buoy across the picture at arm's length (the flash sweep: 5 flashes a
 * second, 2 of them red). Now it rides higher, on the swell but not the chop (the water under it averaged over 3 m and
 * eased over a second), its aim eased the same way, and each shot is picked clear of the ramps and buoys a second and a
 * half ahead: the other flank, else behind, else high behind; one that comes into the way is changed for another at
 * most every 2.5 s, and meanwhile the camera rises over a ramp's top */
int g_attract_calm = 1;
static bool attract_camera(float dt) {
  if (G.state != RACE_ATTRACT) return false;
  if (g_attract_calm) {
    const craft *c = &G.c[G.order[0]];
    float sy, cy;
    cw_sincos(c->yaw, &sy, &cy);
    G.cam_orbit += dt;
    if (G.cam_orbit > 32.0f) G.cam_orbit -= 32.0f;
    int shot = (int)(G.cam_orbit / 8.0f);
    static int last_shot = -1, cool, pick;
    static float sea, look_y;
    bool cut = shot != last_shot || G.cam[0] == 0;
    last_shot = shot;
    /* right of the hull is (-cos, sin) */
    static const float SHOTS[4][4] = { { 0, 7.0f, 2.8f, 8 }, { 8.5f, 1.0f, 2.4f, 1.5f }, { -5.5f, -10.0f, 2.6f, -2 }, { -12.0f, 6.0f, 3.2f, 3 } };
    float cand[4][4];
    memcpy(cand[0], SHOTS[shot], sizeof cand[0]);
    memcpy(cand[1], SHOTS[shot], sizeof cand[1]), cand[1][0] = -cand[1][0];
    cand[2][0] = 0, cand[2][1] = 7.0f, cand[2][2] = 2.8f, cand[2][3] = 8;
    cand[3][0] = 0, cand[3][1] = 10.0f, cand[3][2] = 6.0f, cand[3][3] = 10;
#define CAND_XZ(k, X, Z) float X = c->x - cy * cand[k][0] - sy * cand[k][1], Z = c->z + sy * cand[k][0] - cy * cand[k][1]
    if (cool > 0) cool--;
    bool repick = cut;
    if (!cut && cool == 0) { CAND_XZ(pick, px, pz); if (pick < 3 && (attract_in_way(px, pz, c) || shot_blocked(px, pz, cand[pick][2], c))) repick = true; }
    if (repick) {
      int k = 0;
      for (; k < 3; k++) { CAND_XZ(k, px, pz); if (!shot_blocked(px, pz, cand[k][2], c) && !attract_in_way(px, pz, c)) break; }
      if (!cut && k != pick) cool = 150;
      if (k != pick) cut = true;
      pick = k;
    }
    CAND_XZ(pick, cx, cz);
#undef CAND_XZ
    float up = cand[pick][2], lookf = cand[pick][3];
    /* the sea under it, without the chop: five points 3 m apart, eased over a second */
    float mean = 0;
    static const float RING[5][2] = { { 0, 0 }, { 3, 0 }, { -3, 0 }, { 0, 3 }, { 0, -3 } };
    for (int i = 0; i < 5; i++) mean += cw_water_height_at(G.water, cx + RING[i][0], cz + RING[i][1], G.wt) * 0.2f;
    sea = cut ? mean : sea + (mean - sea) * (1.0f - cw_exp(-dt * 1.0f));
    float gnd = ground_at(cx, cz), want = (sea > gnd ? sea : gnd) + up;
    float clear = clear_of_swell(cx, cz, c);
    if (clear + 0.1f > want) want = fminf(clear + 0.1f, want + 2.2f);
    { float top = ramp_near(cx, cz, 12.0f); if (top > -1e8f && want < top + 3.5f) want = top + 3.5f; }
    float ly = c->y + 0.7f;
    look_y = cut ? ly : look_y + (ly - look_y) * (1.0f - cw_exp(-dt * 1.5f));
    float lx = c->x + sy * lookf, lz = c->z + cy * lookf;
    memcpy(G.cam_prev, G.cam, sizeof G.cam);
    memcpy(G.look_prev, G.look, sizeof G.look);
    G.cam[0] = cx, G.cam[2] = cz;
    G.cam[1] = cut ? want : G.cam[1] + (want - G.cam[1]) * (1.0f - cw_exp(-dt * 2.0f));
    float h = cw_water_height_at(G.water, cx, cz, G.wt);
    if (G.cam[1] < h + 0.8f) G.cam[1] = h + 0.8f;
    { float fx = lx - cx, fz = lz - cz, fl = sqrtf(fx * fx + fz * fz);
      if (fl > 0.1f) { float off = fl * 0.2f; lx += fz / fl * off, lz -= fx / fl * off; } }
    G.look[0] = lx, G.look[1] = look_y, G.look[2] = lz;
    if (G.cam[1] < cw_water_height_at(G.water, cx, cz, G.wt)) G.attract_under++;
    if (ground_at(cx, cz) > G.cam[1] - 0.3f) G.attract_land++;
    if (land_between(cx, G.cam[1], cz, c)) G.attract_blocked++;
    if (clear > G.cam[1]) G.attract_hidden++;
    if (cut) memcpy(G.cam_prev, G.cam, sizeof G.cam), memcpy(G.look_prev, G.look, sizeof G.look);
    G.cam_fov_prev = G.cam_fov = shot == 3 && pick < 2 ? 44.0f : 56.0f;
    cw_water_ripple_follow(G.water, c->x + sy * 20.0f, c->z + cy * 20.0f);
    cw_water_collar_follow(G.water, c->x, c->z);
    return true;
  }
  const craft *c = &G.c[G.order[0]];
  float sy, cy;
  cw_sincos(c->yaw, &sy, &cy);
  G.cam_orbit += dt;
  if (G.cam_orbit > 32.0f) G.cam_orbit -= 32.0f;
  float t = G.cam_orbit;
  int shot = (int)(t / 8.0f);
  static int last_shot = -1;
  bool cut = shot != last_shot || G.cam[0] == 0;
  last_shot = shot;
  float side, back, up, lookf;
  /* right of the hull is (-cos, sin) */
  switch (shot) {
  case 0: side = 0, back = 6.5f, up = 2.3f, lookf = 8; break;          /* low chase */
  case 1: side = 7.5f, back = 1.0f, up = 1.1f, lookf = 1.5f; break;    /* beside it, low */
  case 2: side = -4.5f, back = -10.0f, up = 2.1f, lookf = -2; break;   /* ahead, looking back at it */
  default: side = -11.0f, back = 6.0f, up = 1.6f, lookf = 3; break;    /* wide, on the other flank */
  }
  float cx = c->x - cy * side - sy * back, cz = c->z + sy * side - cy * back;
  /* never in land, and never with land between the camera and the craft: the other flank, or failing that the chase */
  if (shot_blocked(cx, cz, up, c)) { side = -side; cx = c->x - cy * side - sy * back, cz = c->z + sy * side - cy * back; }
  if (shot_blocked(cx, cz, up, c)) { side = 0, back = 5.5f, up = 1.9f, lookf = 8; cx = c->x - sy * back, cz = c->z - cy * back; }
  float h = cw_water_height_at(G.water, cx, cz, G.wt), gnd = ground_at(cx, cz);
  float want = (h > gnd ? h : gnd) + up;
  float clear = clear_of_swell(cx, cz, c);
  /* rises to keep the craft in view, but stays a low camera */
  if (g_attract_clear && clear + 0.1f > want) want = clear + 0.1f > want + 2.2f ? want + 2.2f : clear + 0.1f;
  float lx = c->x + sy * lookf, ly = c->y + 0.7f, lz = c->z + cy * lookf;
  memcpy(G.cam_prev, G.cam, sizeof G.cam);
  memcpy(G.look_prev, G.look, sizeof G.look);
  G.cam[0] = cx, G.cam[2] = cz;
  G.cam[1] = cut ? want : G.cam[1] + (want - G.cam[1]) * (1.0f - cw_exp(-dt * 7.0f));
  if (G.cam[1] < h + 0.8f) G.cam[1] = h + 0.8f;
  /* the menu covers the left of the picture: aim left of the craft, and it rides in the open water on the right */
  {
    float fx = lx - cx, fz = lz - cz, fl = sqrtf(fx * fx + fz * fz);
    if (fl > 0.1f) { float off = fl * 0.2f; lx += fz / fl * off, lz -= fx / fl * off; }
  }
  G.look[0] = lx, G.look[1] = cut ? ly : G.look[1] + (ly - G.look[1]) * (1.0f - cw_exp(-dt * 6.0f)), G.look[2] = lz;
  /* the rubric's check */
  if (G.cam[1] < cw_water_height_at(G.water, cx, cz, G.wt)) G.attract_under++;
  if (ground_at(cx, cz) > G.cam[1] - 0.3f) G.attract_land++;
  if (land_between(cx, G.cam[1], cz, c)) G.attract_blocked++;
  if (clear > G.cam[1]) G.attract_hidden++;
  if (cut) memcpy(G.cam_prev, G.cam, sizeof G.cam), memcpy(G.look_prev, G.look, sizeof G.look);
  G.cam_fov_prev = G.cam_fov = shot == 3 ? 44.0f : 56.0f;
  cw_water_ripple_follow(G.water, c->x + sy * 20.0f, c->z + cy * 20.0f);
  cw_water_collar_follow(G.water, c->x, c->z);
  return true;
}

/* the fixed-tick camera: chases the human, its height smoothed so it rides over swells instead of through them */
/* split screen: the second player's chase camera is kept here and swapped into G's camera fields while it is worked on
 * and placed, so one chase serves both seats */
typedef struct cam_save { float cam[3], cam_prev[3], look[3], look_prev[3], fov, fov_prev, roll, roll_prev; } cam_save;
static cam_save cam_p2;
static cw_node cam2_n;
static void cam_swap(cam_save *s) {
  cam_save t = *s;
  memcpy(s->cam, G.cam, sizeof G.cam), memcpy(s->cam_prev, G.cam_prev, sizeof G.cam), memcpy(s->look, G.look, sizeof G.cam), memcpy(s->look_prev, G.look_prev, sizeof G.cam);
  s->fov = G.cam_fov, s->fov_prev = G.cam_fov_prev, s->roll = G.cam_roll, s->roll_prev = G.cam_roll_prev;
  memcpy(G.cam, t.cam, sizeof G.cam), memcpy(G.cam_prev, t.cam_prev, sizeof G.cam), memcpy(G.look, t.look, sizeof G.cam), memcpy(G.look_prev, t.look_prev, sizeof G.cam);
  G.cam_fov = t.fov, G.cam_fov_prev = t.fov_prev, G.cam_roll = t.roll, G.cam_roll_prev = t.roll_prev;
}
void view_race_reset(void) { memset(&cam_p2, 0, sizeof cam_p2); }
cw_node view_camera(int seat) { return seat == 1 && cw_node_valid(cam2_n) ? cam2_n : G.camera; }
/* where a seat's chase camera looks ahead to (the ripples live there) */
static float look_ahead[2][2];
static void chase(int seat, float dt) {
  const craft *c = &G.c[seat];
  memcpy(G.cam_prev, G.cam, sizeof G.cam);
  memcpy(G.look_prev, G.look, sizeof G.look);
  G.cam_fov_prev = G.cam_fov;
  float sy, cy;
  /* a flat spin turns the hull round under the camera: the camera keeps the heading it had */
  cw_sincos(c->trick_kind == 4 ? c->trick_yaw : c->yaw, &sy, &cy);
  float vs = c->speed > 1 ? 1 : 0;
  float hx = vs ? c->vx / c->speed : sy, hz = vs ? c->vz / c->speed : cy;
  float bx = sy * 0.72f + hx * 0.28f, bz = cy * 0.72f + hz * 0.28f;
  /* low and close, in the spray: the speed shows in the water and the set streaming past, the field of view widening
     with speed. sw cam_old 1: the old higher, farther chase (the camera gate's control) */
  float back = g_cam_old ? 4.0f + c->speed * 0.035f : 2.9f + c->speed * 0.025f, up = g_cam_old ? 1.6f + c->speed * 0.012f : 1.05f + c->speed * 0.014f;
  /* at a standstill (the grid, a restart) it stands back as it did, so the rider does not fill the way ahead; it closes in
     as the speed comes up */
  if (!g_cam_old) { float k = fminf(1.0f, c->speed / 18.0f); back = 3.8f + (back - 3.8f) * k, up = 1.5f + (up - 1.5f) * k; }
  /* the stand-up: low and close, straight behind, the hull under and ahead of the rider */
  float side_off = 0;
  if (g_craft == CRAFT_STAND) back -= 0.4f, up += 0.6f;
  if (ride_view[seat] == 2 && c->finish <= 0) {
    back += 3.8f;
    up += 2.25f;
  }
  /* a flip turns the whole craft over in front of the camera, and from straight behind it is only the hull's bottom. Swing out to the side for it, so craft and
   * rider are seen going round together in profile, and look at the craft */
  static float off_s[2];
  float off = off_s[seat];
  {
    float want = c->air && (c->trick_kind == 2 || c->trick_kind == 3) ? 1.0f : 0.0f;
    off += (want - off) * fminf(1.0f, dt * (want > off ? 6.0f : 1.5f));
    if (G.tick < 3) off = 0;
    off_s[seat] = off;
    back -= 1.0f * off, up += 0.4f * off; }
  /* a long flight: the camera eases back and up to hold the arc and the water under it, and comes back in as the craft
     falls toward the water, so the landing is framed as the ride is (sw cam_air 0: the old framing, the gate's control) */
  { static float air_ks[2]; float air_k = air_ks[seat];
    float clear = c->y - cw_water_height_at(G.water, c->x, c->z, G.wt);
    float want = g_cam_air && c->air && c->air_time > 0.6f && !(c->vy < 0 && clear < 3.0f) ? 1.0f : 0.0f;
    air_k += (want - air_k) * fminf(1.0f, dt * (want > air_k ? 2.5f : 4.0f));
    if (G.tick < 3) air_k = 0;
    air_ks[seat] = air_k;
    back += 1.6f * air_k, up += 0.7f * air_k;
    if (seat == 0) g_cam_eye[3] = air_k; }
  float wx = c->x - bx * back + cy * 7.0f * off - cy * side_off, wz = c->z - bz * back - sy * 7.0f * off + sy * side_off;
  /* riding along a ramp's side (sw ramp_cam): the camera keeps 5 m out from it, eased out and back. Behind a craft that
   * hugs the side it ran inside the side girder, its web and stiffeners and the piles passing at arm's length across the
   * top left of the picture four times a second (the flash sweep, Crater Atoll 41 s). Held 5 m out and a metre higher,
   * the piles go by smaller and slower, below the line of sight */
  float side_lift = 0;
  if (g_ramp_cam) {
    static float push_s[2][2];
    float px = 0, pz = 0;
    for (int r = 0; r < RAMPS; r++) {
      float dx = wx - G.ramp_x[r], dz = wz - G.ramp_z[r], rs, rc;
      if (dx * dx + dz * dz > (ramp_hl(r) + 12.0f) * (ramp_hl(r) + 12.0f)) continue;
      cw_sincos(G.ramp_yaw[r], &rs, &rc);
      float a = dx * rs + dz * rc, l = dx * -rc + dz * rs, hw = ramp_hw(r) + 5.0f;
      if (fabsf(a) > ramp_hl(r) + 8.0f || fabsf(l) >= hw) continue;
      /* only beside it: the craft alongside, outside the deck (never off the lip or up the foot) */
      float ca = (c->x - G.ramp_x[r]) * rs + (c->z - G.ramp_z[r]) * rc, cl = (c->x - G.ramp_x[r]) * -rc + (c->z - G.ramp_z[r]) * rs;
      if (fabsf(ca) > ramp_hl(r) + 6.0f || fabsf(cl) < ramp_hw(r)) continue;
      float out = (cl < 0 ? -hw : hw) - l;
      if (out * (cl < 0 ? -1.0f : 1.0f) <= 0) continue;
      px += -rc * out, pz += rs * out;
    }
    float kp = 1.0f - cw_exp(-dt * 6.0f);
    if (G.tick < 3) kp = 1;
    push_s[seat][0] += (px - push_s[seat][0]) * kp, push_s[seat][1] += (pz - push_s[seat][1]) * kp;
    wx += push_s[seat][0], wz += push_s[seat][1];
    if (seat == 0) g_cam_push = sqrtf(push_s[0][0] * push_s[0][0] + push_s[0][1] * push_s[0][1]);
    side_lift = fminf(1.0f, sqrtf(push_s[seat][0] * push_s[seat][0] + push_s[seat][1] * push_s[seat][1]) / 2.0f);
  }
  float wh = cw_water_height_at(G.water, wx, wz, G.wt);
  /* up after a jump: the camera rises with the craft, so the air is seen and the craft stays in the picture */
  float rise = c->y - wh > 2.0f ? 0.97f : 0.45f;
  /* (sw ramp_cam: eased in from 1 m to 3 m over the water, not switched at 2 m, which jolted the camera up a ramp) */
  if (g_ramp_cam) rise = 0.45f + 0.52f * cw_smoothstep(1.0f, 3.0f, c->y - wh);
  float wy = (c->y * rise + wh * (1.0f - rise)) + up + 1.0f * side_lift;
  if (wy < wh + 1.25f) wy = wh + 1.25f;
  /* climbing a ramp (sw ramp_cam): the camera stands well over the deck from before the foot, so the deck and its paint
   * slide by far below and the horizon stays in the picture. Clamped 1.4 m over it at the last moment, it came up the
   * slope at the deck's height, the deck filling the picture and its chevrons and the craft's shadow sweeping through it
   * four or five times a second (the flash sweep) */
  float deck_lift = 0;
  if (g_ramp_cam) {
    float dk, best = -1e9f;
    for (int k = 0; k < 4; k++) { float ax = wx + bx * 3.0f * (float)k, az = wz + bz * 3.0f * (float)k; if (ramp_over(ax, az, &dk) && dk > best) best = dk; }
    static float lift_s[2];
    float want = best > -1e8f ? fmaxf(0.0f, best + 2.6f - wy) : 0.0f;
    lift_s[seat] += (want - lift_s[seat]) * (1.0f - cw_exp(-dt * (want > lift_s[seat] ? 4.0f : 1.5f)));
    if (G.tick < 3) lift_s[seat] = want;
    deck_lift = lift_s[seat], wy += deck_lift;
  }
  float kx = 1.0f - cw_exp(-dt * 18.0f), ky = 1.0f - cw_exp(-dt * (c->air && c->air_time > 0.25f ? 11.0f : 5.5f));
  bool first_tick = G.cam[0] == 0;
  if (G.tick < 3 || G.cam[0] == 0) kx = ky = 1;
  G.cam[0] += (wx - G.cam[0]) * kx;
  G.cam[2] += (wz - G.cam[2]) * kx;
  G.cam[1] += (wy - G.cam[1]) * ky;
  if (G.cam[1] < wh + 1.1f) G.cam[1] = wh + 1.1f;
  /* and never through a ramp's deck */
  { float deck; if (ramp_over(G.cam[0], G.cam[2], &deck) && G.cam[1] < deck + 1.4f) G.cam[1] = deck + 1.4f; }
  /* the rubric's check: the chase camera at its own x, z is never under the water */
  if (seat == 0 && G.cam[1] < cw_water_height_at(G.water, G.cam[0], G.cam[2], G.wt)) G.cam_under++;
  if (seat == 0)
  /* the camera's place behind the craft, for its gate: metres back along the ground, and over the water under it */
  { float dx = G.cam[0] - c->x, dz = G.cam[2] - c->z; g_cam_eye[0] = sqrtf(dx * dx + dz * dz), g_cam_eye[1] = G.cam[1] - cw_water_height_at(G.water, G.cam[0], G.cam[2], G.wt), g_cam_eye[2] = c->speed; }
  float lx = c->x + sy * 7.0f * (1.0f - 0.8f * off), lz = c->z + cy * 7.0f * (1.0f - 0.8f * off), ly = (c->y - wh > 2.0f ? c->y : c->y * 0.7f + cw_water_height_at(G.water, lx, lz, G.wt) * 0.3f) + 1.0f;
  if (g_ramp_cam) { float k = cw_smoothstep(1.0f, 3.0f, c->y - wh); ly = c->y * (0.7f + 0.3f * k) + cw_water_height_at(G.water, lx, lz, G.wt) * 0.3f * (1 - k) + 1.0f + 0.5f * deck_lift; }
  float kl = 1.0f - cw_exp(-dt * 8.0f);
  if (G.tick < 3 || G.look[0] == 0) kl = 1;
  G.look[0] += (lx - G.look[0]) * kl;
  G.look[1] += (ly - G.look[1]) * kl;
  G.look[2] += (lz - G.look[2]) * kl;
  /* no shake: the chase camera's acceleration, its worst while racing (the no-shake gate; sw cam_jitter 1 is its control, a camera that shakes) */
  if (seat == 0) { static float p1[3], p2[3], lastacc[3], lasta; static uint32_t seen;
    if (g_cam_jitter) { float j = (G.tick & 1) ? 0.12f : -0.12f; G.cam[0] += j, G.cam[1] -= j; }
    if (G.state == RACE_ON && c->finish <= 0 && !first_tick && seen + 1 == G.tick) {
      float a = 0, d[3], dot = 0; for (int k = 0; k < 3; k++) { d[k] = (G.cam[k] - 2 * p1[k] + p2[k]) / (dt * dt); a += d[k] * d[k]; dot += d[k] * lastacc[k]; }
      a = sqrtf(a);
      if (seen > 3 && a > g_cam_acc_max) g_cam_acc_max = a;
      /* a shake is the camera thrown one way and straight back the next tick, over and over: count those reversals */
      if (seen > 3 && a > 30 && lasta > 30 && dot < 0) g_cam_flips++;
      if (seen > 3) g_cam_ticks++;
      memcpy(lastacc, d, sizeof d), lasta = a;
    }
    memcpy(p2, p1, sizeof p1), memcpy(p1, G.cam, sizeof p1), seen = G.tick; }
  /* the first tick after a reset is a cut: nothing to draw between. From a zeroed last place, the frames between ticks put the camera near the world's origin, on some courses under the sea */
  if (first_tick && g_cam_cut) memcpy(G.cam_prev, G.cam, sizeof G.cam), memcpy(G.look_prev, G.look, sizeof G.look);
  /* over the line: the camera swings slowly round to the rider's side and front, low over the water, and holds the craft in the middle */
  if (c->finish > 0 && G.state == RACE_ON) {
    /* the camera's place around the craft moves with the craft (it is doing 80 km/h) and swings toward the orbit's place
     * from where it was at the start of this tick, not from the chase place worked out above */
    float fin_t = seat == 0 ? G.fin_t : G.clock - c->finish;
    float ang = c->yaw + 1.2f + fin_t * 0.32f, sa, ca;
    cw_sincos(ang, &sa, &ca);
    float off[3] = { G.cam_prev[0] - c->px, G.cam_prev[1] - c->py, G.cam_prev[2] - c->pz };
    float ox = c->x + sa * 11.0f, oz = c->z + ca * 11.0f, oh = cw_water_height_at(G.water, ox, oz, G.wt);
    float want[3] = { sa * 11.0f, fmaxf(oh + 2.4f, c->y + 3.0f) - c->y, ca * 11.0f }, k = 1.0f - cw_exp(-dt * 0.9f); /* a slow swing: a fast pan across the low sun reads as a flash */
    for (int i = 0; i < 3; i++) off[i] += (want[i] - off[i]) * k;
    G.cam[0] = c->x + off[0], G.cam[1] = c->y + off[1], G.cam[2] = c->z + off[2];
    if (G.cam[1] < cw_water_height_at(G.water, G.cam[0], G.cam[2], G.wt) + 1.1f) G.cam[1] = cw_water_height_at(G.water, G.cam[0], G.cam[2], G.wt) + 1.1f;
    /* never into a ramp: over its deck if it comes round over one */
    { float deck; if (ramp_over(G.cam[0], G.cam[2], &deck) && G.cam[1] < deck + 2.5f) G.cam[1] = deck + 2.5f; }
    /* the look rides with the craft too: its lag behind the craft closes, it never trails 20 m behind */
    float kl2 = 1.0f - cw_exp(-dt * 4.0f), lo[3] = { G.look_prev[0] - c->px, G.look_prev[1] - c->py, G.look_prev[2] - c->pz };
    G.look[0] = c->x + lo[0] * (1 - kl2), G.look[1] = c->y + lo[1] + (1.0f - lo[1]) * kl2, G.look[2] = c->z + lo[2] * (1 - kl2);
  }
  /* sw cam_side <metres>: a held look at the hull's waterline from its right side, that far out and 0.5 m over the water,
   * moving with the craft (the hull-wet gate's pictures; 0: the chase) */
  if (g_cam_side > 0 && seat == 0) {
    float s2, c2;
    cw_sincos(c->yaw, &s2, &c2);
    float sa, ca;
    cw_sincos(g_cam_az * 0.0174533f, &sa, &ca);
    float dx = -c2 * ca - s2 * sa, dz = s2 * ca - c2 * sa; /* the side, swung g_cam_az toward the stern */
    float ex = c->x + dx * g_cam_side + s2 * 0.3f, ez = c->z + dz * g_cam_side + c2 * 0.3f;
    G.cam[0] = ex, G.cam[1] = cw_water_height_at(G.water, ex, ez, G.wt) + g_cam_up, G.cam[2] = ez;
    G.look[0] = c->x, G.look[1] = c->surf, G.look[2] = c->z;
    memcpy(G.cam_prev, G.cam, sizeof G.cam), memcpy(G.look_prev, G.look, sizeof G.look);
  }
  /* speed you can feel: the view widens from 56 degrees at a crawl to 72 at full speed, and a turbo opens it further */
  float sk = fminf(1.0f, fmaxf(0.0f, (c->speed - 6.0f) / 24.0f));
  float fov = c->finish > 0 && G.state == RACE_ON ? 50.0f : 56.0f + g_fov_span * sk * (2.0f - sk) * 0.5f + g_fov_span * 0.5f * sk + (c->turbo_hold > 0 ? 6.0f * fminf(1.0f, c->turbo_hold / 0.6f) : 0);
  if (G.cam_fov == 0) G.cam_fov = fov;
  G.cam_fov += (fov - G.cam_fov) * (dt * 2.0f);
  /* and the camera leans into a hard carve, up to 4.5 degrees: from the stick and the speed, smoothed, never from the waves under the hull */
  G.cam_roll_prev = G.cam_roll;
  { float want = c->air || c->spill > 0 || c->finish > 0 ? 0.0f : c->steer * fminf(1.0f, c->speed / 28.0f) * (1.0f + 0.3f * fminf(1.0f, fmaxf(0.0f, c->lean))) * g_cam_roll_max;
    want = fmaxf(-g_cam_roll_max, fminf(g_cam_roll_max, want));
    G.cam_roll += (want - G.cam_roll) * (1.0f - cw_exp(-dt * 2.5f));
    if (G.tick < 3 || first_tick) G.cam_roll = G.cam_roll_prev = 0; }
  look_ahead[seat][0] = c->x + sy * 34.0f, look_ahead[seat][1] = c->z + cy * 34.0f;
}
int32_t g_ripple_seat, g_views = 1; /* split screen: whose look the ripples follow (-1 both, between them) */
void view_tick(float dt) {
  sway_tick();
  rider_wet(dt);
  floats_count();
  if (attract_camera(dt)) return;
  if (podium_camera(dt)) return;
  chase(0, dt);
  /* the collar layer round the first player's craft itself */
  cw_water_collar_follow(G.water, G.c[0].x, G.c[0].z);
  if (!SPLIT) { cw_water_ripple_follow(G.water, look_ahead[0][0], look_ahead[0][1]); g_ripple_seat = 0; return; }
  cam_swap(&cam_p2);
  chase(1, dt);
  cam_swap(&cam_p2);
  /* one ripple field (125 m): between the two players while it holds both, otherwise around the one ahead in the race */
  float dx = look_ahead[1][0] - look_ahead[0][0], dz = look_ahead[1][1] - look_ahead[0][1];
  if (dx * dx + dz * dz < 70.0f * 70.0f) { cw_water_ripple_follow(G.water, (look_ahead[0][0] + look_ahead[1][0]) * 0.5f, (look_ahead[0][1] + look_ahead[1][1]) * 0.5f); g_ripple_seat = -1; }
  else { int s = G.c[1].dist > G.c[0].dist ? 1 : 0; cw_water_ripple_follow(G.water, look_ahead[s][0], look_ahead[s][1]); g_ripple_seat = s; }
}

/* the stand-up from the race camera, racer 0 while racing (the pose gate): points of the hull and the rider put on the screen
 * as the camera sees them. How much of the screen the craft's outline covers against the rider's, and how much of the pole
 * shows: five points along it, each on the screen and clear of the rider's torso (a band 0.24 m either side of the hips to the
 * neck, in front of the point). g_screen: craft area / rider area, its lowest so far; share of the pole seen, its lowest so far;
 * frames measured; this frame's two */
float g_screen[7] = { 1e9f, 1e9f, 0, 0, 0, 0, 0 }; /* [5]: screen pixels (of 1080) a metre spans at the pole's middle; [6]: the plate's numeral, pixels tall; both this frame */
static bool to_screen(t3_vec3 p, t3_vec3 cp, t3_vec3 f, t3_vec3 r, t3_vec3 u, float k, float *sx, float *sy, float *depth) {
  t3_vec3 d = { p.x - cp.x, p.y - cp.y, p.z - cp.z };
  float z = d.x * f.x + d.y * f.y + d.z * f.z;
  if (z < 0.05f) return false;
  *sx = (d.x * r.x + d.y * r.y + d.z * r.z) / z * k / (16.0f / 9.0f), *sy = (d.x * u.x + d.y * u.y + d.z * u.z) / z * k, *depth = z;
  return true;
}
static t3_vec3 cpt(t3_quat q, t3_vec3 at, float x, float y, float z) { t3_vec3 v = t3_vec3_apply_quat((t3_vec3){ x, y, z }, q); return (t3_vec3){ v.x + at.x, v.y + at.y, v.z + at.z }; }
/* Apply the eye view after posing, with the same interpolation as the hull.
 * Keep the horizon stable and the chase running behind it so a spill, dive
 * or trick can cut cleanly to an outside view. */
static bool visor_view(int seat, float a, t3_vec3 *eye, t3_vec3 *target) {
  const craft *c = &G.c[seat];
  if (ride_view[seat] != 1 || (G.state != RACE_GRID && G.state != RACE_ON) ||
      c->spill > 0 || c->dive_t > 0 || c->finish > 0 || c->trick_kind || g_peek_on || g_podium_on) return false;
  float yaw = lerp_angle(c->pyaw, c->yaw, a), pitch = lerp_angle(c->ppitch, c->pitch, a);
  t3_quat q = craft_quat(yaw, pitch, lerp_angle(c->proll, c->roll, a));
  t3_vec3 at = { lerpf(c->px,c->x,a), lerpf(c->py,c->y,a) - stand_draft(c), lerpf(c->pz,c->z,a) };
  float width = rider_scale[seat][0];
  bool stand = g_craft == CRAFT_STAND;
  t3_vec3 p = rider_eye[seat];
  *eye = cpt(q, at, p.x*width, p.y*rider_scale[seat][1] + (stand ? STAND_LIFT : SIT_RIDER_Y),
             p.z*width + (stand ? 0 : SIT_RIDER_Z));
  float water = cw_water_height_at(G.water, eye->x, eye->z, G.wt);
  eye->y = fmaxf(eye->y, water + .34f);
  float sy, cy;
  cw_sincos(yaw, &sy, &cy);
  *target = (t3_vec3){ eye->x + sy*10, eye->y - 1.55f + 2.4f*sinf(pitch), eye->z + cy*10 };
  return true;
}
/* Keep the chase sightline past the rider to both grips as the tray settles.
 * Fixed review cameras and the podium keep their world-space positions. */
static float chase_draft(int seat) {
  if (g_peek_on || g_podium_on || (seat == 0 && g_cam_side > 0) ||
      (G.state != RACE_GRID && G.state != RACE_ON)) return 0.0f;
  return stand_draft(&G.c[seat]);
}
static void stand_screen(t3_vec3 cp, t3_vec3 lp, float fov, float a) {
  const craft *c = &G.c[0];
  if (g_craft != CRAFT_STAND || G.state != RACE_ON || g_peek_on || c->spill > 0 || c->dive_t > 0 || c->finish > 0) return;
  t3_vec3 f = { lp.x - cp.x, lp.y - cp.y, lp.z - cp.z };
  float fl = sqrtf(f.x * f.x + f.y * f.y + f.z * f.z); f.x /= fl, f.y /= fl, f.z /= fl;
  t3_vec3 r = { -f.z, 0, f.x }; float rl = sqrtf(r.x * r.x + r.z * r.z); r.x /= rl, r.z /= rl;
  t3_vec3 u = { r.y * f.z - r.z * f.y, r.z * f.x - r.x * f.z, r.x * f.y - r.y * f.x };
  float k = 1.0f / tanf(fov * 0.5f * 3.14159265f / 180.0f);
  t3_quat q = craft_quat(lerp_angle(c->pyaw, c->yaw, a), lerp_angle(c->ppitch, c->pitch, a), lerp_angle(c->proll, c->roll, a));
  t3_vec3 at = { lerpf(c->px, c->x, a), lerpf(c->py, c->y, a) - stand_draft(c), lerpf(c->pz, c->z, a) };
  #define W(px_, py_, pz_) cpt(q, at, px_, py_, pz_)
  /* the craft's outline: bow, the hood, the sides and the stern; the rider's: head, neck, hips, feet */
  static const float OUTLINE[8][3] = { { 0, 0.65f, 1.26f }, { 0, 0.91f, 0.5f }, { 0.36f, 0.58f, 0.1f }, { -0.36f, 0.58f, 0.1f }, { 0.35f, 0.55f, -0.95f }, { -0.35f, 0.55f, -0.95f }, { 0.3f, 0.3f, 0.5f }, { -0.3f, 0.3f, 0.5f } };
  float x0 = 9, x1 = -9, y0 = 9, y1 = -9, sx, sy, dz;
  for (int i = 0; i < 8; i++) if (to_screen(W(OUTLINE[i][0], OUTLINE[i][1] + STAND_LIFT, OUTLINE[i][2]), cp, f, r, u, k, &sx, &sy, &dz)) x0 = fminf(x0, sx), x1 = fmaxf(x1, sx), y0 = fminf(y0, sy), y1 = fmaxf(y1, sy);
  float craft_area = x1 > x0 ? (x1 - x0) * (y1 - y0) : 0;
  x0 = 9, x1 = -9, y0 = 9, y1 = -9;
  float tsx[2] = { 0 }, tsy[2] = { 0 }, tdz[2] = { 0 };
  for (int i = 0; i < 5; i++) {
    t3_vec3 p = W(rider_pts[0][i][0], rider_pts[0][i][1] + STAND_LIFT, rider_pts[0][i][2]);
    if (!to_screen(p, cp, f, r, u, k, &sx, &sy, &dz)) continue;
    x0 = fminf(x0, sx), x1 = fmaxf(x1, sx), y0 = fminf(y0, sy), y1 = fmaxf(y1, sy);
    if (i == 1) tsx[1] = sx, tsy[1] = sy, tdz[1] = dz;
    if (i == 2) tsx[0] = sx, tsy[0] = sy, tdz[0] = dz;
  }
  /* (the outline of joints is narrower than a body: widen it by the body's half-width at its depth) */
  float hw = 0.22f * k / fmaxf(tdz[0], 0.1f);
  float rider_area = x1 > x0 ? (x1 - x0 + hw * 2 / (16.0f / 9.0f)) * (y1 - y0 + hw) : 1e-6f;
  /* the pole: from the pivot to the bars */
  float th = rider_pole[0], seen = 0;
  /* five points along the pole and its two grips (from straight behind the rider hides the pole's run; the bars show beside the hands) */
  for (int s = 0; s < 7; s++) {
    float t = s < 5 ? 0.1f + 0.2f * (float)s : 1.0f, py = STAND_LIFT + 0.94f + 1.06f * t * sinf(th), pz = 0.8f - 1.06f * t * cosf(th), px0 = s == 5 ? 0.34f : s == 6 ? -0.34f : 0.0f;
    if (!to_screen(W(px0, py, pz), cp, f, r, u, k, &sx, &sy, &dz) || fabsf(sx) > 1 || fabsf(sy) > 1) continue;
    /* behind the torso? its distance on the screen from the hips-to-neck segment, against the torso's half-width there */
    float ax = tsx[0] * (16.0f / 9.0f), ay = tsy[0], bx = tsx[1] * (16.0f / 9.0f), by = tsy[1], px = sx * (16.0f / 9.0f), qy = sy;
    float ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey + 1e-9f, h = ((px - ax) * ex + (qy - ay) * ey) / l2;
    h = h < 0 ? 0 : h > 1 ? 1 : h;
    float dx = px - (ax + ex * h), dy = qy - (ay + ey * h), dist = sqrtf(dx * dx + dy * dy);
    bool hidden = dist < hw && dz > tdz[0] - 0.3f;
    if (!hidden) seen += 1.0f / 7.0f;
    if (s == 2) g_screen[5] = k * 540.0f / fmaxf(dz, 0.1f);
  }
  /* the number plate's numeral (tools/standup-model.mjs PLATE_*: from 0.71 m at z -0.145, 0.3 m up a 39 degree face; the numeral is its middle 78 %) */
  { float s0y, s1y, d0;
    if (to_screen(W(0, STAND_LIFT + 0.71f + 0.3f * 0.11f * 0.62932f, -0.145f + 0.3f * 0.11f * 0.77715f), cp, f, r, u, k, &sx, &s0y, &d0) && to_screen(W(0, STAND_LIFT + 0.71f + 0.3f * 0.89f * 0.62932f, -0.145f + 0.3f * 0.89f * 0.77715f), cp, f, r, u, k, &sx, &s1y, &d0)) g_screen[6] = fabsf(s1y - s0y) * 540.0f; }
  #undef W
  float ratio = craft_area / rider_area;
  g_screen[3] = ratio, g_screen[4] = seen;
  if (ratio < g_screen[0]) g_screen[0] = ratio;
  if (seen < g_screen[1]) g_screen[1] = seen;
  g_screen[2] += 1;
}
float g_dome_seen[3];
bool g_peek_on;
/* the lowest point of racer i's hull as drawn (world metres, the craft level, as parked): the hull part's meshes' bounds
 * through the model's own local matrices, under the craft's place */
static void low_of(t3_object *o, const t3_mat4 *m, const t3_object *part, bool inside, float *low) {
  inside = inside || o == part;
  if (inside && o->visible && (o->type == T3_MESH || o->type == T3_SKINNED_MESH) && ((t3_mesh *)o)->geometry) {
    t3_geometry *g = ((t3_mesh *)o)->geometry;
    if (!g->has_bounding_box) t3_geometry_compute_bounding_box(g);
    t3_box3 b = g->bounding_box;
    for (int k = 0; k < 8; k++) { t3_vec3 p = { k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z }; p = t3_vec3_apply_mat4(p, m); if (p.y < *low) *low = p.y; }
  }
  for (int k = 0; k < o->child_count; k++) {
    t3_object *ch = o->children[k];
    t3_mat4 l, mc;
    t3_mat4_compose(&l, ch->position, ch->quaternion, ch->scale);
    t3_mat4_multiply(&mc, m, &l);
    low_of(ch, &mc, part, inside, low);
  }
}
static float view_hull_low(int i) {
  bool stand = g_craft == CRAFT_STAND;
  t3_object *root = stand ? stand_o[i][0] : sit_o[i], *part = stand ? stand_part[i][0][0] : sit_part[i][0];
  if (!root || !part) return -1e9f;
  t3_mat4 id;
  t3_mat4_compose(&id, (t3_vec3){ 0, 0, 0 }, (t3_quat){ 0, 0, 0, 1 }, (t3_vec3){ 1, 1, 1 });
  float low = 1e9f;
  low_of(root, &id, part, false, &low);
  if (low > 1e8f) return -1e9f;
  const craft *c = &G.c[i];
  return c->y - stand_draft(c) + (stand ? STAND_LIFT : 0.0f) + low;
}
float g_fov_span = 16.0f, g_cam_roll_max = 0.0785f; /* debug: fov_span 6, cam_roll 0 bring the old flat camera back (the speed gate control) */
float g_peek[6];
void view_sync(double alpha) {
  float a = (float)alpha;
  /* stunt rings: shown in stunt mode only, standing across the jump's line; one flown through glows green and fades */
  { extern float g_ring[RAMP_MAX][4], g_ring_glow[RAMP_MAX]; extern int g_ring_n;
    for (int k = 0; k < RAMP_MAX; k++) {
      if (!cw_node_valid(ring_n[k])) continue;
      bool on = g_mode == MODE_STUNT && k < g_ring_n && G.state != RACE_ATTRACT;
      cw_node_set(ring_n[k], "visible", cw_val_bool(on));
      if (!on) continue;
      cw_node3d_set_position(ring_n[k], (t3_vec3){ g_ring[k][0], g_ring[k][1], g_ring[k][2] });
      cw_node3d_set_rotation(ring_n[k], (t3_vec3){ 0, g_ring[k][3], 0 });
    }
    float gl = 0; for (int k = 0; k < g_ring_n; k++) gl = fmaxf(gl, g_ring_glow[k]);
    if (ring_mat) { float s = gl * gl * (3 - 2 * gl); ring_mat->emissive = (t3_color){ 1.2f - 0.9f * s, 0.85f + 0.5f * s, 0.2f + 0.2f * s }; } }
  /* a frame can come before the first tick after a reset, with no camera place at all: find it now */
  if (g_cam_cut && G.cam[0] == 0 && cw_node_valid(G.water)) view_tick(1.0f / 60.0f);
  /* a rival the chase camera is inside is not drawn: overtaking from behind, a computer rider drives through the camera,
   * and from inside its hull and rider the picture is their dark undersides filling the screen and leaving it, a flash
   * (the flash sweep, Red Reach 5 s in, at the bottom left). Its box: the hull's beam and length and the rider's height,
   * with a hand's width to spare. sw cam_hide 0: drawn as before */
  { bool changed = false;
    for (int i = 1; i < RACERS; i++) {
      const craft *c = &G.c[i];
      bool in = false;
      if (g_cam_hide && !SPLIT) { /* (one view only: in a split the other view would see it go) */
        float dx = G.cam[0] - c->x, dy = G.cam[1] - c->y, dz = G.cam[2] - c->z, s, co;
        cw_sincos(c->yaw, &s, &co);
        float along = dx * s + dz * co, across = dx * co - dz * s;
        in = fabsf(across) < 0.8f && along > -1.75f && along < 1.75f && dy > -0.5f && dy < 2.0f;
      }
      if (in != cam_in[i]) cam_in[i] = in, changed = true;
    }
    if (changed) g_marks_stale = true; }
  /* who is on the water, and which buoys count */
  { static int shown = -1;
    int now = g_difficulty * 2 + (racer_on(1) ? 1 : 0) + g_buoy_style * 16 + g_buoy_hide * 32 + g_podium_on * 64 + g_craft_hide * 128;
    if (now != shown || g_marks_stale) {
      shown = now, g_marks_stale = false;
      for (int i = 0; i < RACERS; i++) cw_node_set(craft_n[i], "visible", cw_val_bool(racer_on(i) && podium_shows(i) && !(i == 0 && g_craft_hide) && !cam_in[i]));
      for (int b = 0; b < BUOY_MAX; b++) {
        cw_node_set(buoy_n[b], "visible", cw_val_bool(!g_buoy_hide && g_buoy_style && b < BUOY_N && buoy_on(b)));
        cw_node_set(buoy_old_n[b], "visible", cw_val_bool(!g_buoy_hide && !g_buoy_style && b < BUOY_N && buoy_on(b)));
      }
    } }
  for (int i = 0; i < RACERS; i++) {
    const craft *c = &G.c[i];
    t3_vec3 p = { lerpf(c->px, c->x, a), lerpf(c->py, c->y, a) - stand_draft(c) - (i == 0 ? g_sink : 0.0f), lerpf(c->pz, c->z, a) };
    cw_node3d_set_position(craft_n[i], p);
    cw_node3d_set_quaternion(craft_n[i], craft_quat(lerp_angle(c->pyaw, c->yaw, a), lerp_angle(c->ppitch, c->pitch, a), lerp_angle(c->proll, c->roll, a)));
    if (bars_o[i]) {
      bars_o[i]->quaternion = t3_quat_from_euler((t3_euler){ 0, -c->steer * 0.42f, 0, T3_YXZ });
    }
    bool stand = g_craft == CRAFT_STAND;
    /* (each part's own flag: a hidden root alone left the sit-down's bars drawn) */
    for (int k = 0; k < 2; k++) {
      if (sit_part[i][k] && sit_part[i][k]->visible == stand) set_visible(sit_part[i][k], !stand);
    }
    /* the stand-up near or far (the player's always near), with this racer's number on its hood */
    { float dx = c->x - G.cam[0], dz = c->z - G.cam[2], d2 = dx * dx + dz * dz;
      if (SPLIT) { float ex = c->x - cam_p2.cam[0], ez = c->z - cam_p2.cam[2]; d2 = fminf(d2, ex * ex + ez * ez); }
      int lod = !stand ? -1 : (i == 0 || (i == 1 && SPLIT) || d2 < STAND_FAR * STAND_FAR) ? 0 : 1;
      /* A saved stand-up can be selected before the first scene draw. Reconcile the
       * actual mesh flags, including the children of multi-material glTF parts. */
      for (int l = 0; l < 2; l++) {
        for (int k = 0; k < 9; k++) {
          t3_object *part = stand_part[i][l][k];
          if (part) set_visible(part, l == lod && (k < 3 || k - 3 == i));
        }
      }
    }
    { t3_vec3 rp = { 0, stand ? STAND_LIFT : SIT_RIDER_Y, stand ? 0 : SIT_RIDER_Z }; cw_node3d_set_position(rider_n[i], rp); }
    rider_pose(i, c, a);
    /* the pole where the rider's hands put it (rider.c), the bars turned on it */
    for (int l = 0; l < 2 && stand; l++) {
      if (pole_o[i][l]) pole_o[i][l]->quaternion = t3_quat_from_euler((t3_euler){ rider_pole[i], 0, 0, T3_XYZ });
      if (sbars_o[i][l]) sbars_o[i][l]->quaternion = t3_quat_from_euler((t3_euler){ 0, -c->steer * 0.42f, 0, T3_YXZ });
    }
  }
  podium_measure(view_hull_low);
  double wt = cw_water_time(G.water) + (a - 1.0f) * (1.0f / 60.0f);
  /* the squall: lightning lights the world and the sky; the beacon's lamp is seen through the rain on its rock */
  /* the day's look (weather.c): set when the weather or the course changes */
  wx_look_tick();
  { static float last_fill = -1;
    cw_node root = cw_node_get(cw_tree_root(cw_scene_app_tree()), "Root");
    t3_mesh *dome = (t3_mesh *)sky_dome;
    if (wx_rain()) {
      cw_node fill = cw_node_get(root, "Fill");
      float f = 1.5f + 7.0f * G.flash;
      if (f != last_fill) { cw_node_set(fill, "energy", cw_val_float(f)); last_fill = f; }
      float k = 1.0f + 2.5f * G.flash;
      dome->materials[0]->color = (t3_color){ k * g_wx_dome[0], k * g_wx_dome[1], k * 1.08f * g_wx_dome[2] };
    } else {
      if (last_fill >= 0) { last_fill = -1; g_wx_look_key = -1; }
      dome->materials[0]->color = (t3_color){ g_wx_dome[0], g_wx_dome[1], g_wx_dome[2] };
    }
    { static t3_color last_dome = { -1, -1, -1 }; t3_color dc = dome->materials[0]->color; if (dc.r != last_dome.r || dc.g != last_dome.g || dc.b != last_dome.b) { last_dome = dc; dome->materials[0]->version++; } g_dome_seen[0] = dc.r, g_dome_seen[1] = dc.g, g_dome_seen[2] = dc.b; }
    if (sun_mat) sun_mat->color = (t3_color){ 42 * DEF->sun_disc * g_wx_sun, 28 * DEF->sun_disc * g_wx_sun, 13 * DEF->sun_disc * g_wx_sun };
  }
  if (DEF->hook.kind == 3 && cw_node_valid(hook_n)) {
    /* the tanker, always head on along its way, and the white water it pushes */
    cw_node3d_set_position(hook_n, (t3_vec3){ G.tanker[0], 0, G.tanker[1] });
    cw_node3d_set_rotation(hook_n, (t3_vec3){ 0, cw_atan2(DEF->hook.dirx * G.tanker[2], DEF->hook.dirz * G.tanker[2]), 0 });
    cw_water_wake(G.water, G.tanker[0], G.tanker[1], DEF->hook.dirx * G.tanker[2] * DEF->hook.s_in, DEF->hook.dirz * G.tanker[2] * DEF->hook.s_in, 9.0f, 0.2f, 0.7f);
  }
  if (g_plate >= 0 || cw_node_valid(plate_n)) {
    static t3_object *plate;
    cw_node root = cw_node_get(cw_tree_root(cw_scene_app_tree()), "Root");
    if (!plate) {
      t3_material *pm = t3_mesh_standard_material_new(0xff6a00);
      pm->emissive = (t3_color){ 1.0f, 0.42f, 0.0f }; /* seen at night too */
      t3_mesh *pq = t3_mesh_new(grid_geo(1, 1, quad_vertex), pm);
      t3_release(pm);
      pq->base.frustum_culled = false;
      plate = (t3_object *)pq;
      plate_n = model_node(dry_parent(root), "Plate", plate);
    }
    const craft *p = &G.c[0];
    float sy, cy;
    cw_sincos(p->yaw, &sy, &cy);
    float px = p->x + sy * 7.0f, pz = p->z + cy * 7.0f;
    cw_node3d_set_position(plate_n, (t3_vec3){ px, cw_water_height_at(G.water, px, pz, wt) - g_plate, pz });
    cw_node3d_set_rotation(plate_n, (t3_vec3){ -1.5707963f, 0, 0 });
    cw_node3d_set_scale(plate_n, (t3_vec3){ 8, 8, 1 });
    cw_node_set(plate_n, "visible", cw_val_bool(g_plate >= 0));
  }
  for (int b = 0; b < BUOY_N; b++) {
    cw_water_sample s;
    cw_water_sample_at(G.water, BUOYS[b][0], BUOYS[b][1], wt, &s);
    t3_vec3 at = { BUOYS[b][0], s.height, BUOYS[b][1] };
    cw_node3d_set_position(buoy_n[b], at);
    if (!g_buoy_style) cw_node3d_set_position(buoy_old_n[b], at);
    t3_vec3 up = { 0, 1, 0 };
    t3_vec3 n = s.normal;
    float d = up.x * n.x + up.y * n.y + up.z * n.z;
    t3_vec3 c = { up.y * n.z - up.z * n.y, up.z * n.x - up.x * n.z, up.x * n.y - up.y * n.x };
    t3_quat tilt = t3_quat_normalize((t3_quat){ c.x, c.y, c.z, 1 + d });
    /* its board faces the rider coming along the course, and it rides the water half as steeply: a mast this tall would wave about */
    { float tx, tz, dx, dz;
      track_at(BUOYS[b][3], &tx, &tz, &dx, &dz);
      t3_quat level = t3_quat_normalize((t3_quat){ tilt.x * 0.5f, tilt.y * 0.5f, tilt.z * 0.5f, tilt.w });
      cw_node3d_set_quaternion(buoy_n[b], t3_quat_multiply(level, t3_quat_from_euler((t3_euler){ 0, cw_atan2(dx, dz), 0, T3_YXZ }))); }
    if (!g_buoy_style) cw_node3d_set_quaternion(buoy_old_n[b], tilt);
    /* the next one stands full size, the ones after it smaller */
    { float want = b == G.c[0].next_buoy || (SPLIT && b == G.c[1].next_buoy) ? 1.0f : 0.72f;
      mark_scale[b] += (want - mark_scale[b]) * 0.1f;
      float k = mark_scale[b] * mark_size();
      cw_node3d_set_scale(buoy_n[b], (t3_vec3){ k, k, k }); }
  }
  floats_sync(wt);
  life_sync(wt);
  {
    float gx, gz, dx, dz;
    track_at(0, &gx, &gz, &dx, &dz);
    cw_water_sample s;
    cw_water_sample_at(G.water, gx, gz, wt, &s);
    cw_node3d_set_position(gate_n, (t3_vec3){ gx, s.height, gz });
    cw_node3d_set_rotation(gate_n, (t3_vec3){ 0, cw_atan2(dx, dz), 0 });
  }
  t3_vec3 cp = { lerpf(G.cam_prev[0], G.cam[0], a), lerpf(G.cam_prev[1], G.cam[1], a), lerpf(G.cam_prev[2], G.cam[2], a) };
  float draft = chase_draft(0);
  cp.y -= draft;
  /* never drawn under the sea: the first tick of a course can place the camera by the last course's tide. A held debug camera may go where it is told */
  { float h = cw_water_height_at(G.water, cp.x, cp.z, G.wt);
    if (g_cam_cut && !g_peek_on && G.state != RACE_ATTRACT && cp.y < h + 0.8f) cp.y = h + 0.8f;
    if (G.state != RACE_ATTRACT && cp.y < h) g_cam_drawn_under++; }
  t3_vec3 lp = { lerpf(G.look_prev[0], G.look[0], a), lerpf(G.look_prev[1], G.look[1], a), lerpf(G.look_prev[2], G.look[2], a) };
  lp.y -= draft;
  bool visor = visor_view(0, a, &cp, &lp);
  cw_node3d_set_position(G.clouds, (t3_vec3){ cp.x, 0, cp.z });
  {
    cw_sky_state sk;
    cw_sky_get_state(cw_scene_app_tree(), &sk);
    if (sk.active) {
      cw_node3d_set_rotation(G.clouds, (t3_vec3){ 0, cw_atan2(sk.sun_direction.x, sk.sun_direction.z), 0 });
      float d = 5000.0f, size = 1400.0f;
      t3_vec3 at = { cp.x + sk.sun_direction.x * d, cp.y + sk.sun_direction.y * d, cp.z + sk.sun_direction.z * d };
      cw_node3d_set_position(G.sun_node, at);
      cw_node3d_set_scale(G.sun_node, (t3_vec3){ size, size, size });
      cw_node3d_look_at(G.sun_node, cp, (t3_vec3){ 0, 1, 0 });
    }
  }
  if (g_peek_on) { cp = (t3_vec3){ g_peek[0], g_peek[1], g_peek[2] }; lp = (t3_vec3){ g_peek[3], g_peek[4], g_peek[5] }; }
  cw_node3d_set_position(G.camera, cp);
  { /* the up the camera keeps, leaned about its line of sight */
    float roll = visor || g_peek_on || G.state == RACE_ATTRACT ? 0.0f : lerpf(G.cam_roll_prev, G.cam_roll, a);
    float fx = lp.x - cp.x, fz = lp.z - cp.z, fl = sqrtf(fx * fx + fz * fz);
    t3_vec3 upv = { 0, 1, 0 };
    if (fl > 1e-3f && roll != 0) { float rx = -fz / fl, rz = fx / fl; upv = (t3_vec3){ rx * sinf(roll), cosf(roll), rz * sinf(roll) }; }
    cw_node3d_look_at(G.camera, lp, upv); }
  float view_fov = visor ? 79.0f : lerpf(G.cam_fov_prev > 1 ? G.cam_fov_prev : G.cam_fov, G.cam_fov, a);
  if (G.cam_fov > 1) cw_node_set(G.camera, "fov", cw_val_float(view_fov));
  stand_screen(cp, lp, view_fov, a);
  /* split screen: the second player's camera beside the first (the pipeline draws one view each, side by side) */
  { static int views = 1;
    int want = SPLIT ? 2 : 1;
    { extern int32_t g_views; g_views = want; }
    if (want == 2 && !cw_node_valid(cam2_n)) {
      cw_node root = cw_node_get(cw_tree_root(cw_scene_app_tree()), "Root");
      cam2_n = cw_node_new("Camera3D", "Camera2");
      cw_node_add_child(root, cam2_n);
      cw_value v;
      if (cw_node_get_prop(G.camera, "near", &v)) cw_node_set(cam2_n, "near", v);
      if (cw_node_get_prop(G.camera, "far", &v)) cw_node_set(cam2_n, "far", v);
    }
    if (want != views) {
      cw_pipeline *pl = cw_pipeline_of(cw_scene_app_tree());
      if (want == 2) { cw_node cams[2] = { G.camera, cam2_n }; cw_pipeline_split(pl, cams, 2); cw_pipeline_set_views_shared_post(pl, true); }
      else { cw_pipeline_set_views(pl, NULL, 0); cw_pipeline_set_views_shared_post(pl, false); cw_node_set(G.camera, "current", cw_val_bool(true)); }
      views = want;
    }
    if (want == 2) {
      cam_swap(&cam_p2);
      t3_vec3 c2 = { lerpf(G.cam_prev[0], G.cam[0], a), lerpf(G.cam_prev[1], G.cam[1], a), lerpf(G.cam_prev[2], G.cam[2], a) };
      t3_vec3 l2 = { lerpf(G.look_prev[0], G.look[0], a), lerpf(G.look_prev[1], G.look[1], a), lerpf(G.look_prev[2], G.look[2], a) };
      float draft2 = chase_draft(1);
      c2.y -= draft2;
      l2.y -= draft2;
      { float h = cw_water_height_at(G.water, c2.x, c2.z, G.wt); if (g_cam_cut && c2.y < h + 0.8f) c2.y = h + 0.8f; }
      bool visor2 = visor_view(1, a, &c2, &l2);
      float roll = visor2 ? 0.0f : lerpf(G.cam_roll_prev, G.cam_roll, a), fx = l2.x - c2.x, fz = l2.z - c2.z, fl = sqrtf(fx * fx + fz * fz);
      t3_vec3 upv = { 0, 1, 0 };
      if (fl > 1e-3f && roll != 0) { float rx = -fz / fl, rz = fx / fl; upv = (t3_vec3){ rx * sinf(roll), cosf(roll), rz * sinf(roll) }; }
      cw_node3d_set_position(cam2_n, c2);
      cw_node3d_look_at(cam2_n, l2, upv);
      if (G.cam_fov > 1) cw_node_set(cam2_n, "fov", cw_val_float(visor2 ? 79.0f : lerpf(G.cam_fov_prev > 1 ? G.cam_fov_prev : G.cam_fov, G.cam_fov, a)));
      cam_swap(&cam_p2);
    } }
}
/* a racer's colours (deck, then vest), for the standings */
const float *view_team(int i) { return TEAMS[rider_of(i < 0 || i >= RACERS ? 0 : i)]; }
/* the human picked another rider: every seat whose rider changed is painted and sized again */
void view_repaint(void) {
  for (int i = 0; i < RACERS; i++) {
    if (painted_as[i] == rider_of(i) || !rider_o[i]) continue;
    deck_mat[i] = NULL;
    if (sit_o[i]) paint(sit_o[i], i, false);
    for (int l = 0; l < 2; l++) if (stand_o[i][l]) paint(stand_o[i][l], i, false);
    paint(rider_o[i], i, false);
    rider_scale[i][0] = LOOK[rider_of(i)].broad, rider_scale[i][1] = LOOK[rider_of(i)].tall;
    cw_node3d_set_scale(rider_n[i], (t3_vec3){ rider_scale[i][0], rider_scale[i][1], rider_scale[i][0] });
    painted_as[i] = rider_of(i);
  }
}
