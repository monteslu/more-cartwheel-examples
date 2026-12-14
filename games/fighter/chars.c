/* fighter characters: a skinned glb per fighter (tools/make-characters.mjs: anatomy, layered clothing with folds, hair,
 * a modelled face, hands with two-part fingers and a thumb, PBR materials with normal maps), posed bone by bone in code.
 *
 * Poses come from the simulation: the state, the frame of the move, and the move's frame data drive the animation, so
 * what you see is exactly what the rules do (startup winds up, active frames hold the strike, recovery returns). The
 * skeleton's joint positions are the table the hitboxes were drawn against (the generator uses the same numbers), so
 * the training overlay still lines up with fists and feet. Hands close into fists or open (grabs, palm thrusts, hurt and
 * knockdown) through the finger bones. Hair and headband tails swing on the engine's SpringBone3D, kept off the head,
 * neck and shoulders by shapes on those bones; a long coat's skirt hangs on five bone chains that a second SpringBone3D
 * moves in skirt mode, kept outside the legs (model_springs). Bellies wobble on a spring of the game's own (secondary.c).
 * Everything here only reads the sim; nothing feeds back. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

#include "cartwheel/ik.h"
#include "cartwheel/morph.h"

#include "cartwheel/resource.h"
#include "game.h"

enum { HIPS, SPINE, CHEST, NECK, HEAD, UAR_L, FAR_L, HAND_L, UAR_R, FAR_R, HAND_R, THI_L, SHI_L, FOO_L, THI_R, SHI_R, FOO_R, JN };
static const char *const BONE[JN] = { "Hips", "Spine", "Chest", "Neck", "Head", "UpperArmL", "LowerArmL", "HandL", "UpperArmR", "LowerArmR", "HandR",
  "UpperLegL", "LowerLegL", "FootL", "UpperLegR", "LowerLegR", "FootR" };
/* the finger bones per hand (model left, model right): the knuckle and middle joint of the index, middle, ring and
 * little fingers, then the two of the thumb and four optional fingertips */
static const char *const FING[2][NFING] = {
  { "Index1L", "Index2L", "Middle1L", "Middle2L", "Ring1L", "Ring2L", "Pinky1L", "Pinky2L", "ThumbL", "Thumb2L", "Index3L", "Middle3L", "Ring3L", "Pinky3L" },
  { "Index1R", "Index2R", "Middle1R", "Middle2R", "Ring1R", "Ring2R", "Pinky1R", "Pinky2R", "ThumbR", "Thumb2R", "Index3R", "Middle3R", "Ring3R", "Pinky3R" } };
/* the face: morph targets on the Face mesh (tools/facemesh.mjs); the Jaw bone opens the mouth */
enum { X_BLINK, X_BROWUP, X_BROWDOWN, X_BROWPINCH, X_SQUINT, X_SMILE, X_SNARL, X_SHOUT, X_WINCE, X_KO, X_JAWOPEN, XN };
static const char *const XNAME[XN] = { "blink", "browUp", "browDown", "browPinch", "squint", "smile", "snarl", "shout", "wince", "ko", "jawOpen" };

typedef struct spec {
  const char *name;
  float scale, bulk, shoulder;
  float stance, guard, bounce, kickiness; /* stance width, guard height, idle bounce, how much it kicks */
  int kind;
} spec;
/* the roster in data order: bolt, grit, vex, mara, tempo (scale, bulk and shoulder also shape the model: tools/make-characters.mjs) */
static const spec SPECS[] = {
  { "bolt", 1.00f, 1.00f, 1.00f, 0.12f, 1.0f, 1.0f, 0.4f, 0 },
  { "grit", 1.06f, 1.38f, 1.25f, 0.17f, 0.8f, 0.5f, 0.2f, 1 },
  { "vex", 0.94f, 0.82f, 0.9f, 0.14f, 1.1f, 1.6f, 1.0f, 2 },
  { "mara", 0.97f, 0.88f, 0.92f, 0.11f, 1.2f, 1.3f, 0.7f, 3 },
  { "tempo", .99f, .96f, 1.01f, .13f, .94f, 1.12f, 1.f, 4 },
};
enum { MODELS = sizeof SPECS / sizeof SPECS[0], BOLT = 0, GRIT, VEX, MARA, TEMPO };

/* The two seats share geometry and textures. Only the second seat needs
 * private clothing materials, prepared once when its model enters the pool. */
static const struct {
  const char *slot;
  uint32_t rgb[MODELS]; /* Bolt, Grit, Vex, Mara, Tempo */
} wardrobe[] = {
  { "outer",   { 0x224dc2, 0,        0xf5be36, 0xab1949, 0x1279c5 } },
  { "pants",   { 0x16295e, 0xc7d6df, 0x83232e, 0x371432, 0x113b58 } },
  { "shirt",   { 0,        0,        0x411521, 0xffebcc, 0xffdf42 } },
  { "band",    { 0xffd550, 0x54d9ff, 0x8c1839, 0xffdee7, 0xfffaf0 } },
  { "wrap",    { 0x96dcff, 0,        0,        0,        0xdaf5ff } },
  { "belt",    { 0xffc83c, 0x143867, 0x381520, 0xe6b56b, 0x02cdcb } },
  { "harness", { 0,        0x427fd2, 0,        0,        0        } },
  { "pad",     { 0,        0xd4efff, 0,        0,        0        } },
  { "glove",   { 0,        0x205199, 0xffcf55, 0x65132e, 0        } },
  { "hat",     { 0,        0,        0,        0,        0xffffff } },
  { "shoe",    { 0xb3cdf1, 0x1d4480, 0xe6aa48, 0x781532, 0xf4c82e } },
};
enum { GARMENTS = sizeof wardrobe / sizeof wardrobe[0] };
typedef struct { t3_material *mat; t3_color base, alternate; } garment;

struct fighter_model {
  garment clothing[GARMENTS];
  int def;
  const spec *sp;
  cw_node node;
  t3_object *root, *bones[JN], *fing[2][NFING], *jaw_bone, *eye[2], *face_mesh;
  t3_mesh *contact[3];
  float walk, stride[2], lift[2];
  float ankle_z[2], start_z[2], guard_z[2];
  int settling;
  int step_origin, last_x, step_tick;
  bool walking;
  float dash_span, dash_offset, dash_weight;
  float jaw, xw[XN], showcase; /* expression now: jaw open, morph weights */
  t3_vec3 look, rival;
  bool look_valid;
  float eye_yaw[2], eye_pitch[2];
  t3_object *deltoid[2];
  t3_vec3 hips_rest, shoulder_rest[2];
  float cur[JN][3], root_off[3], yaw, tilt, fist[2], claw[2];
  cw_pose grip;
  spring_rig springs;
  cw_node hair, skirt, obi; /* SpringBone3D modifiers under the model's node (cartwheel/ik.h), none when the model has no such bones */
  float hang;         /* the skirt's skirt_hang as last set */
  int last_state, last_stun;
  bool inited;
};

static float sm(float e0, float e1, float x) { float t = cw_clampf((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }

static void shadows_on(t3_object *o) {
  if (o->type == T3_SKINNED_MESH || o->type == T3_MESH) { o->cast_shadow = true; o->receive_shadow = true; o->frustum_culled = false; }
  for (int i = 0; i < o->child_count; i++) shadows_on(o->children[i]);
}

/* one glTF resource per fighter, parsed and uploaded once (models_preload, at start-up); every model is an instance
 * (cw_gltf_instantiate) sharing its geometry and textures, so picking a fighter never parses or uploads anything */
static cw_res RES[MODELS];
bool models_request(void) { /* one model's load started a call (its request reads the file); true after the final request */
  for (int d = 0; d < MODELS; d++) {
    if (!CW_HANDLE_IS_NULL(RES[d])) continue;
    char path[64];
    snprintf(path, sizeof path, "models/%s.glb", SPECS[d].name);
    RES[d] = cw_res_load_async(path, CW_RES_GLTF, NULL, NULL); /* finished in request order (the same objects as a load) */
    return d + 1 == MODELS;
  }
  return true;
}
bool models_ready(void) {
  for (int d = 0; d < MODELS; d++)
    if (!CW_HANDLE_IS_NULL(RES[d]) && cw_res_get_state(RES[d]) == CW_RES_STATE_LOADING) return false;
  return true;
}
bool models_preload(void) {
  for (int d = 0; d < MODELS; d++) {
    if (cw_res_is_ready(RES[d])) continue;
    char path[64];
    snprintf(path, sizeof path, "models/%s.glb", SPECS[d].name);
    RES[d] = cw_res_load(path, CW_RES_GLTF);
    if (!cw_res_gltf(RES[d])) { cw_error("fighter: %s did not load", path); return false; }
  }
  return true;
}

/* ── secondary motion: the engine's SpringBone3D ───────────────────────── */
static cw_node sb_add(cw_node parent, const char *type, const char *name) { cw_node n = cw_node_new(type, name); cw_node_add_child(parent, n); return n; }
static void sb_chain(cw_node sb, const char *name, const char *root, const char *end, float stiff, float damp, float grav, float radius, float max_angle) {
  cw_node c = sb_add(sb, "SpringBoneChain3D", name);
  cw_node_set(c, "root_bone", cw_val_string(root));
  cw_node_set(c, "end_bone", cw_val_string(end));
  cw_node_set(c, "stiffness", cw_val_float(stiff));
  cw_node_set(c, "damping", cw_val_float(damp));
  cw_node_set(c, "gravity_strength", cw_val_float(grav));
  cw_node_set(c, "radius", cw_val_float(radius));
  cw_node_set(c, "max_angle", cw_val_float(max_angle));
}
/* a shape on a bone, offsets in metres along the model's own axes from the bone's origin (y up, z forward) */
static void sb_shape(cw_node sb, const char *name, const char *bone, float r, t3_vec3 a, const t3_vec3 *tail) {
  cw_node c = sb_add(sb, "SpringBoneCollision3D", name);
  cw_node_set(c, "bone", cw_val_string(bone));
  cw_node_set(c, "shape", cw_val_enum(tail ? "CAPSULE" : "SPHERE"));
  cw_node_set(c, "radius", cw_val_float(r));
  cw_node_set(c, "offset", cw_val_vec3(a.x, a.y, a.z));
  if (tail) cw_node_set(c, "tail", cw_val_vec3(tail->x, tail->y, tail->z));
}
static t3_vec3 bone_off(t3_object *root, const char *name) { t3_object *b = t3_object_get_by_name(root, name); return b ? b->position : (t3_vec3){ 0, 0, 0 }; }
/* hair (HairA to HairB: a ponytail, spiky hair, a headband's tails) swings off the head and stays out of the head, neck
 * and shoulders; a long coat's skirt (Skirt0..Skirt4, tools/make-characters.mjs) is one garment open at the front,
 * kept outside the thighs, shins and feet. The stance is wide and the kicks long, so the skirt may stretch to twice its
 * hang (skirt_stretch 1); a lunge pitching the hips does not stand it out in front (skirt_hang 1, the default), and a
 * body on its back lets it lie along the legs (model_pose eases skirt_hang to 0 as the hips tip over: hung plumb, the
 * coat of a body lying on the floor would hang straight down through it). */
static void model_springs(fighter_model *m) {
  float sc = m->sp->scale;
  /* Grit and Tempo wear short hair (nothing is skinned to HairA or HairB): a chain there would move nothing */
  if (m->def != TEMPO && strcmp(m->sp->name, "grit") && t3_object_get_by_name(m->root, "HairB")) {
    cw_node sb = m->hair = sb_add(m->node, "SpringBone3D", "Hair");
    sb_chain(sb, "Tail", "HairA", "HairB", 130, 16, 4, 0.02f, 0.9f); /* near critical damping and a 50 degree swing: a blow that snaps the head does not stand the tail on end */
    t3_vec3 neck = bone_off(m->root, "Head"), sh = { 0, 0.15f * sc, -0.02f * sc };
    sb_shape(sb, "Skull", "Head", 0.105f * sc, (t3_vec3){ 0, 0.1f * sc, 0.01f * sc }, NULL);
    sb_shape(sb, "Neck", "Neck", 0.055f * sc, (t3_vec3){ 0, 0, 0 }, &neck);
    sb_shape(sb, "Back", "Chest", 0.11f * sc * m->sp->bulk, (t3_vec3){ 0, 0, -0.02f * sc }, &sh);
  }
  if (t3_object_get_by_name(m->root, "ObiL")) {
    cw_node sb = m->obi = sb_add(m->node, "SpringBone3D", "Obi");
    for (int i = 0; i < 2; i++) {
      sb_chain(sb, i ? "Right" : "Left", i ? "ObiR" : "ObiL", i ? "ObiMidR" : "ObiMidL",
               185, 14, 2.6f, .017f, .95f);
      t3_vec3 knee = bone_off(m->root, i ? "LowerLegR" : "LowerLegL");
      sb_shape(sb, i ? "ThighR" : "ThighL", i ? "UpperLegR" : "UpperLegL",
               .104f, (t3_vec3){ 0, -.035f, 0 }, &knee);
    }
  }
  if (t3_object_get_by_name(m->root, "Skirt0_0")) {
    cw_node sb = m->skirt = sb_add(m->node, "SpringBone3D", "Skirt");
    cw_node_set(sb, "skirt", cw_val_enum("OPEN"));
    cw_node_set(sb, "skirt_stretch", cw_val_float(1));
    char root[16], end[16], nm[16];
    for (int i = 0; i < 5; i++) {
      snprintf(root, sizeof root, "Skirt%d_0", i), snprintf(end, sizeof end, "Skirt%d_2", i), snprintf(nm, sizeof nm, "Panel%d", i);
      sb_chain(sb, nm, root, end, 240, 6, 2, 0.025f, 1.1f); /* a panel swings at most 63 degrees off its hang: a body turning as it gets up does not throw the skirt over its hips */
    }
    for (int s = 0; s < 2; s++) {
      const char *thigh = s ? "UpperLegR" : "UpperLegL", *shin = s ? "LowerLegR" : "LowerLegL", *foot = s ? "FootR" : "FootL";
      t3_vec3 knee = bone_off(m->root, shin), ankle = bone_off(m->root, foot), toe = { 0, -0.05f * sc, 0.15f * sc };
      sb_shape(sb, s ? "ThighR" : "ThighL", thigh, 0.085f * sc, (t3_vec3){ 0, -0.06f * sc, 0 }, &knee);
      sb_shape(sb, s ? "ShinR" : "ShinL", shin, 0.07f * sc, (t3_vec3){ 0, -0.02f * sc, 0 }, &ankle);
      sb_shape(sb, s ? "FootR" : "FootL", foot, 0.05f * sc, (t3_vec3){ 0, -0.01f * sc, -0.02f * sc }, &toe);
    }
  }
}

/* One shared unit disc for both soles and the softer body penumbra. Nested
 * fans approximate a radial fade using the game's existing basic+trans draw
 * state. All three meshes live under the fighter and follow its visibility. */
static void contact_init(fighter_model *m) {
  enum { SIDES = 20, BANDS = 12 };
  t3_vec3 p[1 + SIDES * BANDS] = { { 0 } };
  uint32_t ix[SIDES * BANDS * 3];
  for (int j = 0; j < SIDES; j++) {
    float sn, cs;
    cw_sincos(j * (6.2831853f / SIDES), &sn, &cs);
    for (int k = 0; k < BANDS; k++) {
      float f = (k + 0.5f) / BANDS, r = 0.135f + f * (0.41f + 0.5f * f);
      int v = k * SIDES + j;
      p[v + 1] = (t3_vec3){ r * sn, 0, r * cs };
      ix[3 * v] = 0;
      ix[3 * v + 1] = v + 1;
      ix[3 * v + 2] = k * SIDES + (j + 1) % SIDES + 1;
    }
  }
  t3_geometry *geo = t3_geometry_new();
  t3_attribute *a = t3_attribute_new(T3_FLOAT32, p, 1 + SIDES * BANDS, 3);
  t3_geometry_set_attribute(geo, T3_ATTR_POSITION, a);
  t3_release(a);
  a = t3_attribute_new(T3_UINT32, ix, SIDES * BANDS * 3, 1);
  t3_geometry_set_index(geo, a);
  t3_release(a);
  for (int i = 0; i < 3; i++) {
    t3_material *mat = t3_mesh_basic_material_new(0x050610);
    mat->transparent = true;
    mat->depth_write = false;
    t3_mesh *shade = m->contact[i] = t3_mesh_new(geo, mat);
    t3_release(mat);
    shade->base.visible = false;
    t3_object_add(m->root, shade);
    t3_release(shade);
  }
  t3_release(geo);
}

static void contact_place(t3_mesh *shade, t3_vec3 pos, float rx, float rz, float opacity) {
  shade->base.visible = opacity > 0.0005f;
  shade->base.position = pos;
  shade->base.scale = (t3_vec3){ rx, 1, rz };
  shade->materials[0]->opacity = opacity;
}

static void bind_garments(t3_object *o, void *data) {
  if (o->type != T3_MESH && o->type != T3_SKINNED_MESH) return;
  fighter_model *m = data;
  t3_mesh *mesh = (t3_mesh *)o;
  for (int i = 0; i < mesh->material_count; i++) {
    t3_material *src = mesh->materials[i];
    if (!src || !src->name || (strncmp(src->name, "cloth_", 6) && strncmp(src->name, "leather_", 8))) continue;
    const char *slot = strchr(src->name, '_') + 1;
    for (int k = 0; k < GARMENTS; k++) {
      uint32_t dye = wardrobe[k].rgb[m->def];
      if (!dye || strcmp(slot, wardrobe[k].slot)) continue;
      garment *g = &m->clothing[k];
      if (!g->mat) {
        g->mat = t3_material_clone(src);
        if (!g->mat) break;
        g->base = src->color;
        g->alternate = t3_color_hex(dye);
      } else t3_retain(g->mat);
      mesh->materials[i] = g->mat;
      t3_release(src);
      break;
    }
  }
}

void model_set_alternate(fighter_model *m, bool alternate) {
  if (!m) return;
  for (int k = 0; k < GARMENTS; k++) {
    garment *g = &m->clothing[k];
    if (g->mat) g->mat->color = alternate ? g->alternate : g->base;
  }
}

fighter_model *model_new(int def, cw_node parent, bool second_seat) {
  if (def < 0 || def >= MODELS || !models_preload()) return NULL;
  fighter_model *m = calloc(1, sizeof *m);
  m->def = def;
  m->sp = &SPECS[def];
  m->root = cw_gltf_instantiate(RES[def]);
  if (!m->root) { cw_error("fighter: no instance of %s", m->sp->name); free(m); return NULL; }
  for (int j = 0; j < JN; j++) {
    m->bones[j] = t3_object_get_by_name(m->root, BONE[j]);
    if (!m->bones[j]) { cw_error("fighter: %s has no bone %s", m->sp->name, BONE[j]); t3_release(m->root); free(m); return NULL; }
  }
  hand_bind(m->root, m->fing);
  m->hips_rest = m->bones[HIPS]->position;
  m->shoulder_rest[0] = m->bones[UAR_L]->position;
  m->shoulder_rest[1] = m->bones[UAR_R]->position;
  m->deltoid[0] = t3_object_get_by_name(m->root, "UpperArmCapL");
  m->deltoid[1] = t3_object_get_by_name(m->root, "UpperArmCapR");
  m->jaw_bone = t3_object_get_by_name(m->root, "Jaw");
  m->eye[0] = t3_object_get_by_name(m->root, "EyeL");
  m->eye[1] = t3_object_get_by_name(m->root, "EyeR");
  m->face_mesh = t3_object_get_by_name(m->root, "Face");
  shadows_on(m->root);
  char_shade(m->root);
  if (second_seat) t3_object_traverse(m->root, bind_garments, m);
  contact_init(m);
  sb_bind(&m->springs, m->root);
  char nm[24];
  static int serial;
  snprintf(nm, sizeof nm, "Fighter_%s_%d", m->sp->name, serial++);
  m->node = cw_node_new("Node3D", nm);
  cw_node_add_child(parent, m->node);
  cw_node3d_set_object(m->node, m->root);
  t3_release(m->root); /* the node holds it */
  cw_node_set(m->node, "interpolate", cw_val_bool(false));
  m->hang = 1;
  model_springs(m);
  return m;
}

void model_free(fighter_model *m) {
  if (!m) return;
  cw_pose_free(&m->grip);
  if (cw_node_valid(m->node)) cw_node_free(m->node);
  free(m);
}
/* back to a first pose: the next model_pose snaps instead of easing from wherever the model last stood */
void model_reset(fighter_model *m) {
  if (!m) return;
  m->inited = false;
  m->showcase = 0;
  m->last_state = 0; m->last_stun = 0;
  sb_reset(&m->springs);
  if (cw_node_valid(m->hair)) cw_spring_bone3d_reset(m->hair);
  if (cw_node_valid(m->obi)) cw_spring_bone3d_reset(m->obi);
  if (cw_node_valid(m->skirt)) cw_spring_bone3d_reset(m->skirt);
}
/* the node's visible flag (the scene tree writes it to the object every frame: setting the object alone does nothing) */
void model_set_visible(fighter_model *m, bool v) { if (m) { cw_node_set(m->node, "visible", cw_val_bool(v)); m->root->visible = v; } }
/* drawn far under the floor for a few frames at start-up, so its first real appearance creates nothing on the GPU */
void model_park(fighter_model *m) { if (m) { cw_node3d_set_position(m->node, (t3_vec3){ 0, -80, 0 }); model_set_visible(m, true); } }
void model_set_showcase(fighter_model *m, float turn) { if (m) m->showcase = turn; }
#ifdef FIGHTER_SCRIPTED
/* Sample the underside of both shoes after posing, from the matrices
 * sent to the renderer. Report the lower edge of each contact patch. */
void model_soles(const fighter_model *m, float out[4]) {
  float length = m->def == TEMPO ? 1.14f : 1.12f;
  float sole = .07f*m->sp->scale+.004f;
  for (int i=0;i<2;i++) {
    const float *w = m->bones[i ? FOO_L : FOO_R]->matrix_world.e;
    float y = w[13]-sole*w[5], side = fabsf(w[1]);
    out[2*i] = fminf(y-.083f*length*w[9]-.05f*side, y-.104f*length*w[9]+.009f*w[5]);
    out[2*i+1] = fminf(y+.198f*length*w[9]-.05f*side, y+.232f*length*w[9]+.010f*w[5]);
  }
}
/* Distal index and thumb centrelines in the rendered hand. Infer
 * the character's hand scale from the 40 mm index segment. */
void model_digits(const fighter_model *m, float out[32]) {
  float *hinge = out+26;
  for (int h=0; h<2; h++, out+=13) {
    if (!m->fing[h][0] || !m->fing[h][1] || !m->fing[h][9] || !m->fing[h][10]) continue;
    const float *base = m->fing[h][0]->matrix_world.e, *index = m->fing[h][1]->matrix_world.e;
    const float *thumb = m->fing[h][9]->matrix_world.e;
    const float *tip = m->fing[h][10]->matrix_world.e;
    float dx = index[12]-base[12], dy = index[13]-base[13], dz = index[14]-base[14];
    float scale = sqrtf((dx*dx+dy*dy+dz*dz)/1601.f);
    out[0] = m->fist[h];
    for (int k=0; k<3; k++) {
      out[1+k] = index[12+k];
      hinge[3*h+k] = tip[12+k];
      out[4+k] = tip[12+k]+.42f*scale*(-46*tip[4+k]+tip[8+k]);
      out[7+k] = thumb[12+k];
      out[10+k] = thumb[12+k]+scale*((h ? 6 : -6)*thumb[k]-26*thumb[4+k]+12*thumb[8+k]);
    }
  }
}
static float gaze_alignment(const float *e, t3_vec3 target) {
  float x = target.x-e[12], y = target.y-e[13], z = target.z-e[14];
  float dot = e[8]*x+e[9]*y+e[10]*z;
  float mag = sqrtf((x*x+y*y+z*z)*(e[8]*e[8]+e[9]*e[9]+e[10]*e[10]));
  return mag > 0 ? dot/mag : 0;
}
/* Measure the rendered optical axes, including all parent transforms. */
void model_gaze(const fighter_model *m, float out[6], float rival[2]) {
  for (int i=0; i<2; i++) {
    if (!m->eye[i]) continue;
    const float *e = m->eye[i]->matrix_world.e;
    out[i] = gaze_alignment(e,m->look);
    out[2+i] = atan2f(e[8],e[10]);
    rival[i] = gaze_alignment(e,m->rival);
  }
  const float *head = m->bones[HEAD]->matrix_world.e;
  out[4] = atan2f(head[8],head[10]);
  out[5] = m->xw[X_BLINK];
}
void model_expression(const fighter_model *m, float out[6]) {
  static const int channels[] = { X_SMILE,X_BROWUP,X_BROWPINCH,X_SQUINT,X_JAWOPEN,X_SHOUT };
  for (int i=0; i<6; i++)
    out[i]=m->face_mesh ? cw_morph_get(m->face_mesh,XNAME[channels[i]]) : -1;
}
#endif
void model_look_at(fighter_model *m, t3_vec3 p, const fighter_model *other) {
  if (!m) return;
  m->look = p;
  m->look_valid = true;
  m->rival = p;
  if (other && other->eye[0] && other->eye[1]) {
    const float *l = other->eye[0]->matrix_world.e, *r = other->eye[1]->matrix_world.e;
    m->rival = (t3_vec3){.5f*(l[12]+r[12]), .5f*(l[13]+r[13]), .5f*(l[14]+r[14])};
  }
}
t3_vec3 model_joint(fighter_model *m, int j) {
  static const int MAP[] = { [J_HEAD] = HEAD, [J_HAND_F] = HAND_R, [J_HAND_B] = HAND_L, [J_FOOT_F] = FOO_R, [J_FOOT_B] = FOO_L, [J_CHEST] = CHEST, [J_HIPS] = HIPS, [J_KNEE_F] = SHI_R };
  const t3_mat4 *w = &m->bones[MAP[j]]->matrix_world;
  return (t3_vec3){ w->e[12], w->e[13], w->e[14] };
}
/* how far the springs hang from the animated pose (every chain's tip, metres) and the belly's speed: a probe sees them move */
float model_spring_speed(const fighter_model *m) {
  if (!m) return 0;
  float v = sb_speed(&m->springs);
  cw_node sbs[3] = { m->hair, m->skirt, m->obi };
  for (int k = 0; k < 3; k++) {
    if (!cw_node_valid(sbs[k])) continue;
    for (int i = 0; i < cw_node_child_count(sbs[k]); i++) {
      cw_node c = cw_node_child(sbs[k], i);
      cw_value d;
      if (cw_node_is(c, "SpringBoneChain3D") && cw_node_get_prop(c, "tip_distance", &d)) v += d.f;
    }
  }
  return v;
}

/* ── poses ───────────────────────────────────────────────────────────── */

typedef struct pose { float r[JN][3]; float off[3]; float yaw, tilt, fist[2], claw[2]; } pose; /* fist: 0 an open hand, 1 a closed fist; claw: fingers hooked (model left, right) */

/* arm in lead / rear terms: forward raise, out to the side, elbow bend */
static void arm(pose *p, int lead, int near_is_right, float fwd, float out, float elbow, float twist) {
  int right = lead ? near_is_right : !near_is_right;
  int ua = right ? UAR_R : UAR_L, fa = right ? FAR_R : FAR_L;
  float s = right ? -1.0f : 1.0f;
  p->r[ua][0] = -fwd; p->r[ua][2] = out * s; p->r[ua][1] = twist * s;
  p->r[fa][0] = -elbow;
}
/* how closed the lead or rear hand is (0 open, 1 a fist) */
static void hand(pose *p, int lead, int near_is_right, float v) { int right = lead ? near_is_right : !near_is_right; p->fist[right] = v; }
static void hands(pose *p, float v) { p->fist[0] = p->fist[1] = v; }
static void claws(pose *p, float v) { p->claw[0] = p->claw[1] = v; }
static void leg(pose *p, int lead, int near_is_right, float fwd, float out, float knee) {
  int right = lead ? near_is_right : !near_is_right;
  int th = right ? THI_R : THI_L, sn = right ? SHI_R : SHI_L, ft = right ? FOO_R : FOO_L;
  float s = right ? -1.0f : 1.0f;
  p->r[th][0] = -fwd; p->r[th][2] = out * s;
  p->r[sn][0] = knee;
  p->r[ft][0] = -0.3f * knee - 0.3f * (-fwd);
}

static void stance(pose *p, const spec *s, int nr, float t) {
  float bob = (float)cw_sin(t * 0.11f) * 0.012f * s->bounce;
  p->off[1] = -0.07f + bob;
  /* each fighter's own idle rhythm: a breath in the chest and a slow weight shift, at their own tempo (the heavy one slow
   * and deep, the light one quick and shallow) */
  float tempo = 0.7f + 0.25f * s->bounce, breath = (float)cw_sin(t * 0.05f * tempo), shift = (float)cw_sin(t * 0.021f * tempo + 1.3f);
  leg(p, 1, nr, 0.48f, s->stance, 0.55f);
  leg(p, 0, nr, -0.10f, s->stance, 0.45f);
  p->r[SPINE][0] = 0.08f; p->r[SPINE][1] = 0.22f;
  p->r[CHEST][0] = 0.06f; p->r[CHEST][1] = 0.1f;
  p->r[HEAD][0] = -0.1f; p->r[HEAD][1] = -0.28f;
  p->r[CHEST][0] += 0.025f * breath * (1.4f - 0.4f * s->bounce); p->r[SPINE][2] = 0.03f * shift; p->off[0] = 0.015f * shift;
  float g = s->guard;
  arm(p, 1, nr, 1.15f * g, 0.22f, 1.5f, 0.0f);
  arm(p, 0, nr, 0.95f * g, 0.30f, 1.7f, 0.0f);
  p->yaw = 0;
  hands(p, 1);
}

/* Shift the ribs over the planted feet. Keep the chin trained on the
 * opponent and let the rear hand follow the chest half a beat later.
 * These guards feed only locomotion, never the authored contact frames. */
static void guard_motion(pose *p, const spec *s, int nr, float t) {
  float phase = t * (0.058f + 0.057f * s->bounce);
  float load = cw_sin(phase), trail = cw_sin(phase - 0.78f);
  float lead = nr ? 1 : -1;
  float dip = 0.012f * (1 - cw_cos(2 * phase)) * s->bounce;
  p->off[1] -= dip;
  p->r[SPINE][0] += 0.07f * load;
  p->r[CHEST][1] += lead * 0.11f * trail;
  p->r[HEAD][1] -= lead * 0.11f * trail;
  p->r[HEAD][0] += 0.08f - 0.05f * load;
  // Turn the lead knuckles into the guard, leaving the rear palm inward.
  p->r[nr ? FAR_R : FAR_L][1] = lead * (s->kind == 3 ? -.29f : .48f + .09f * trail);
  switch (s->kind) {
  case 0: /* Bolt measures distance with his lead fist, the other at his chin. */
    arm(p, 1, nr, 1.19f + .13f * load, .16f, 1.13f - .16f * load, .06f);
    arm(p, 0, nr, .89f + .045f * trail, .18f, 1.98f, -.10f);
    break;
  case 1: /* Grit sits low with both hands open for the clinch. */
    p->off[1] -= .073f;
    p->r[SPINE][0] += .19f;
    p->r[HEAD][0] -= .13f;
    leg(p, 1, nr, .79f, .20f, .89f);
    leg(p, 0, nr, .06f, .23f, .83f);
    arm(p, 1, nr, 1.42f + .08f * load, .38f, .69f, -.06f);
    arm(p, 0, nr, .93f + .09f * trail, .37f, 1.57f, -.12f);
    hands(p, .23f + .12f * trail);
    claws(p, .53f);
    break;
  case 2: /* Vex feints with a low lead hand and a quick shoulder roll. */
    p->r[CHEST][2] += lead * (.12f + .06f * load);
    arm(p, 1, nr, .82f + .20f * load, .26f, 1.14f + .09f * trail, .10f);
    arm(p, 0, nr, .99f + .09f * trail, .13f, 1.85f, -.12f);
    break;
  case TEMPO: {
    /* Two beats per rock at 120 bpm. Each lock reaches the wrist after
       the ribs turn, with a sharper catch on the second beat. */
    float beat = t * .10471976f, rock = cw_sin(beat), snap = cw_cos(2*beat);
    float lock = sm(.24f, .94f, snap), sway = cw_sin(beat - .46f);
    p->off[1] = -.126f + .037f*snap;
    p->off[2] = .048f*rock;
    p->r[SPINE][0] = .1f + .067f*rock;
    p->r[SPINE][2] = lead*.108f*sway;
    p->r[CHEST][1] = lead*(.14f + .22f*sway);
    p->r[HEAD][1] = -p->r[CHEST][1] - p->r[SPINE][1];
    p->r[HEAD][0] = -.14f - .06f*rock + .12f*cw_sin(2*beat-.42f);
    leg(p, 1, nr, .73f, .15f, .82f);
    leg(p, 0, nr, .12f, .16f, .79f);
    arm(p, 1, nr, 1.06f + .16f*rock, .33f, 1.29f - .36f*lock, .04f);
    arm(p, 0, nr, .63f - .14f*sway, .46f + .12f*lock, 1.78f, -.18f);
    p->r[nr ? HAND_R : HAND_L][0] = -.21f - .46f*lock;
    hands(p, .38f + .2f*sway);
    break;
  }
  default: /* Mara presents one palm and chambers the other. */
    p->r[SPINE][0] -= .095f;
    arm(p, 1, nr, 1.36f + .07f * load, .13f, .69f + .13f * trail, .06f);
    arm(p, 0, nr, .57f + .06f * trail, .24f, 1.61f, -.2f);
    hand(p, 1, nr, .14f);
    p->r[nr ? HAND_R : HAND_L][0] = -.67f;
    break;
  }
}

static void blend(pose *o, const pose *a, const pose *b, float k) {
  for (int j = 0; j < JN; j++) for (int c = 0; c < 3; c++) o->r[j][c] = a->r[j][c] + (b->r[j][c] - a->r[j][c]) * k;
  for (int c = 0; c < 3; c++) o->off[c] = a->off[c] + (b->off[c] - a->off[c]) * k;
  o->yaw = a->yaw + (b->yaw - a->yaw) * k;
  o->tilt = a->tilt + (b->tilt - a->tilt) * k;
  for (int h = 0; h < 2; h++) { o->fist[h] = a->fist[h] + (b->fist[h] - a->fist[h]) * k; o->claw[h] = a->claw[h] + (b->claw[h] - a->claw[h]) * k; }
}

/* Keep the stance legs as anchors for the floor solve. Rotate the
 * shoulders against the sweep and keep the gaze on the opponent. */
static void low_sweep(pose *out, const pose *base, const spec *s, int nr, const ft_move *mv, int tick) {
  pose load = *base, hit = *base, fold;
  float side = nr ? 1 : -1;
  load.off[1] = -.24f;
  load.off[2] = -.035f;
  load.r[SPINE][0] = .28f;
  load.r[SPINE][1] = side*.34f;
  load.r[HEAD][1] = -side*.34f;
  load.r[HEAD][0] = -.32f;
  arm(&load, 1, nr, 1.12f, .33f, 1.36f, .08f);
  arm(&load, 0, nr, .94f, .25f, 1.86f, -.14f);
  hit.off[1] = -.51f;
  hit.off[2] = .28f;
  hit.r[SPINE][0] = .12f;
  hit.r[SPINE][1] = -side*.44f;
  hit.r[SPINE][2] = side*.16f;
  arm(&hit, 1, nr, -.48f, .69f, .41f, .1f);
  arm(&hit, 0, nr, 1.13f, .28f, 1.51f, -.13f);
  switch (s->kind) {
  case GRIT: /* Stamp from a higher, square guard. */
    hit.off[1] = -.39f;
    hit.r[SPINE][0] = .35f;
    hit.r[SPINE][1] = -side*.11f;
    arm(&hit, 1, nr, .72f, .54f, 1.26f, 0);
    break;
  case VEX:
    hit.r[SPINE][1] = -side*.68f;
    arm(&hit, 0, nr, 1.34f, .41f, .59f, 0);
    break;
  case MARA:
    hit.off[2] = .34f;
    hit.off[1] = -.55f;
    hit.r[SPINE][0] = -.16f;
    arm(&hit, 1, nr, -.79f, .52f, .27f, 0);
    break;
  case TEMPO:
    hit.r[SPINE][2] = side*.39f;
    arm(&hit, 1, nr, -.63f, 1.15f, .45f, 0);
    arm(&hit, 0, nr, 1.14f, .74f, .83f, 0);
    break;
  }
  hit.r[HEAD][0] = -hit.r[SPINE][0]-.11f;
  hit.r[HEAD][1] = -hit.r[SPINE][1];
  hit.r[HEAD][2] = -.75f*hit.r[SPINE][2];
  float u = (float)tick/mv->su, r = (float)(tick-mv->su-mv->ac)/mv->rc;
  blend(out, base, &load, sm(0,.43f,u));
  blend(out, out, &hit, sm(.36f,1,u));
  if (r > 0) {
    blend(&fold, &hit, &load, .68f);
    blend(out, &hit, &fold, sm(0,.46f,r));
    blend(out, out, base, sm(.38f,1,r));
  }
}

/* The rear foot steps under the body before the lead knee drives up.
 * The flying knee and hop kick also lift the planted foot at contact. */
static void advancing_kick(pose *out, const pose *base, int kind, int nr, const ft_move *mv, int tick) {
  float u = (float)tick/mv->su, r = (float)(tick-mv->su-mv->ac)/mv->rc;
  float side = nr ? 1 : -1;
  pose coil = *base, chamber = *base, hit = *base;
  coil.off[1] = kind == TEMPO ? -.23f : -.17f;
  coil.off[2] = -.06f;
  coil.r[SPINE][0] = .29f;
  coil.r[SPINE][1] = side*.38f;
  coil.r[HEAD][1] = -side*.38f;
  coil.r[HEAD][0] = -.28f;
  arm(&coil, 1, nr, 1.23f, .33f, 1.3f, .1f);
  arm(&coil, 0, nr, .51f, .35f, 1.72f, -.1f);
  chamber.off[1] = -.105f;
  chamber.off[2] = .035f;
  leg(&chamber, 1, nr, 1.78f, .18f, 2.16f);
  arm(&chamber, 1, nr, .52f, .56f, 1.24f, 0);
  arm(&chamber, 0, nr, 1.15f, .25f, 1.61f, -.11f);

  hit.off[1] = -.105f;
  hit.off[2] = .11f;
  hit.r[SPINE][0] = -.26f;
  hit.r[SPINE][1] = -side*.35f;
  leg(&hit, 1, nr, 1.86f, .08f, .13f);
  arm(&hit, 1, nr, -.51f, .45f, .73f, 0);
  arm(&hit, 0, nr, 1.16f, .21f, 1.72f, -.15f);
  switch (kind) {
  case GRIT:
    hit.off[1] = -.15f;
    hit.off[2] = .16f;
    hit.r[SPINE][0] = .13f;
    leg(&hit, 1, nr, 2.23f, .24f, 2.55f);
    arm(&hit, 1, nr, .99f, .55f, 1.41f, .1f);
    hands(&hit, .32f);
    break;
  case VEX:
    hit.off[1] = .13f;
    hit.off[2] = .19f;
    hit.r[SPINE][0] = -.04f;
    leg(&hit, 1, nr, 2.12f, .12f, 2.47f);
    arm(&hit, 1, nr, -.84f, .64f, .48f, .15f);
    break;
  case MARA:
    hit.off[1] = .09f;
    hit.r[SPINE][0] = -.41f;
    leg(&hit, 1, nr, 1.91f, .28f, .14f);
    arm(&hit, 0, nr, 1.34f, .34f, .85f, 0);
    break;
  case TEMPO:
    hit.r[SPINE][2] = side*.26f;
    hit.r[SPINE][1] = -side*.56f;
    leg(&hit, 1, nr, 2.01f, .35f, .22f);
    arm(&hit, 1, nr, -.69f, 1.03f, .28f, 0);
    arm(&hit, 0, nr, 1.51f, .83f, 1.14f, 0);
    break;
  }
  hit.r[HEAD][0] = -hit.r[SPINE][0];
  hit.r[HEAD][1] = -hit.r[SPINE][1];
  hit.r[HEAD][2] = -.75f*hit.r[SPINE][2];
  blend(out, base, &coil, sm(0,.32f,u));
  blend(out, out, &chamber, sm(.4f,.76f,u));
  blend(out, out, &hit, sm(.71f,1,u));
  if (r > 0) {
    chamber.off[1] = -.18f;
    blend(out, &hit, &chamber, sm(0,.41f,r));
    blend(out, out, base, sm(.31f,.78f,r));
  }
}

/* Standing kicks keep the rear leg in its stance for plant_feet. The
 * contact pose holds for the exact active window, including hitstop. */
static void standing_kick(fighter_model *m, pose *out, const pose *base, const spec *s, int nr, bool high, const ft_move *mv, int tick, float t) {
  /* The guard still moves through the kick. Sample it at the current
   * beat on both ends, keeping the authored chamber and hit independent. */
  pose guard = *base, load = *base, hit = *base, fold;
  guard_motion(&guard, s, nr, t);
  /* A shuffle can leave either shoe away from its guard mark.
   * Project the two leg segments as in plant_feet, including the
   * outward angle of the thigh before pitching it forward. */
  for (int i = 0; i < 2; i++) {
    int thigh = i ? THI_R : THI_L, shin = i ? SHI_R : SHI_L, foot = i ? FOO_R : FOO_L;
    float pitch = guard.r[thigh][0], knee = guard.r[shin][0];
    float down = m->bones[shin]->position.y + m->bones[foot]->position.y*cw_cos(knee);
    m->guard_z[i] = down*cw_cos(guard.r[thigh][2])*cw_sin(pitch)
                  + m->bones[foot]->position.y*cw_sin(knee)*cw_cos(pitch);
  }
  float side = nr ? 1 : -1;
  leg(&load, 1, nr, high ? 1.58f : 1.41f, high ? .40f : .12f, 2.20f);
  load.off[2] = -.105f;
  load.off[1] = -.095f;
  load.r[SPINE][1] = side * .37f;
  load.r[HEAD][1] = -side * .42f;
  load.r[HEAD][0] = .08f;
  load.r[SPINE][0] = -.075f;
  arm(&load, 1, nr, 1.24f, .32f, 1.41f, .08f);
  arm(&load, 0, nr, .92f, .22f, 1.91f, -.14f);

  /* Open the kicking side. Counter the lean at the neck to keep the
   * opponent in view, with the rear hand protecting the cheek. */
  leg(&hit, 1, nr, high ? 2.05f : 1.51f, high ? .45f : .05f, high ? .1f : .15f);
  hit.off[1] = high ? -.07f : -.057f;
  hit.r[SPINE][0] = high ? -.38f : -.22f;
  hit.r[SPINE][1] = side * (high ? -.42f : -.18f);
  hit.r[SPINE][2] = side * (high ? .19f : .07f);
  hit.r[CHEST][1] = .08f * side;
  hit.r[HEAD][0] = high ? .36f : .21f;
  hit.r[HEAD][1] = side * (high ? .34f : .10f);
  hit.r[HEAD][2] = side * (high ? -.12f : -.05f);
  arm(&hit, 1, nr, high ? -.42f : .24f, .54f, high ? .63f : 1.13f, .12f);
  arm(&hit, 0, nr, 1.02f, .21f, 1.87f, -.12f);

  switch (s->kind) {
  case 0: /* Bolt rolls the outside edge of the shoe into the strike. */
    hit.r[nr ? FOO_R : FOO_L][2] = side * (high ? .84f : .56f);
    break;
  case 1: /* Grit brings the heel down from above an open guard. */
    load.off[1] -= .055f;
    hands(&load, .35f);
    hands(&hit, .48f);
    arm(&hit, 1, nr, .84f, .48f, .83f, -.15f);
    if (high) leg(&hit, 1, nr, 1.99f, .12f, .14f);
    break;
  case 2: /* Vex hooks the heel in from a wide chamber. */
    if (high) {
      leg(&load, 1, nr, 1.46f, .92f, 1.89f);
      hit.r[CHEST][1] -= side * .31f;
      hit.r[HEAD][1] += side * .31f;
    }
    break;
  case 3: /* Mara fans an open palm away from the crescent arc. */
    hand(&hit, 1, nr, .11f);
    arm(&hit, 1, nr, -.24f, 1.07f, .24f, .26f);
    if (high) leg(&load, 1, nr, 1.62f, -.11f, 1.46f);
    break;
  case TEMPO: /* A wrist lock over the shoulder on the accented beat. */
    arm(&hit, 1, nr, high ? 2.62f : 1.75f, .68f, .47f, .26f);
    hit.r[nr ? HAND_R : HAND_L][0] = -.64f;
    hand(&hit, 1, nr, .12f);
    break;
  }

  if (tick <= mv->su) {
    float u = (float)tick / mv->su;
    blend(out, &guard, &load, sm(0, .45f, u));
    float snap = sm(.41f, 1, u);
    if (high && s->kind == 1) {
      pose apex = hit;
      leg(&apex, 1, nr, 2.59f, .24f, .24f);
      blend(out, out, &apex, sm(.37f, .73f, u));
      blend(out, out, &hit, sm(.73f, 1, u));
    } else blend(out, out, &hit, snap * snap);
  } else if (tick <= mv->su + mv->ac) *out = hit;
  else {
    /* Fold the heel under a raised knee before setting the foot down. */
    float r = (float)(tick - mv->su - mv->ac) / mv->rc;
    blend(&fold, &hit, &load, .49f);
    leg(&fold, 1, nr, high ? 1.62f : 1.26f, high ? .33f : .12f, 1.89f);
    if (high && s->kind == 3) leg(&fold, 1, nr, 1.55f, .82f, 1.27f);
    fold.off[2] = -.089f;
    blend(out, &hit, &fold, sm(0, .36f, r));
    blend(out, out, &guard, sm(.31f, .96f, r));
  }
}

/* Standing and crouching punches. The low jab needs the pelvis down
 * before the arm unfolds. Keep both legs in the fighter's stance and
 * let the ankle solver take the change in hip height. */
static void punch_pose(pose *out, const pose *guard, const spec *s, int nr, const ft_fighter *f, const ft_move *mv, float gap) {
  pose load = *guard, contact = *guard, fold;
  bool high = f->mv == M_8P, low = f->mv == M_2P;
  bool hammer = high && s->kind == GRIT, palm = s->kind == MARA && !high;
  int lead = !high;
  float side = (nr ? 1 : -1)*(lead ? 1 : -1);
  /* At the push limit sit back over the heel. At reach, roll the
   * shoulder forward to bring the knuckles to the end of the range. */
  float close = 1-sm(.55f,1.02f,gap);
  float turn = high ? .68f : low ? .46f : .43f;
  load.off[1] = low ? -.36f : high ? -.185f : -.115f;
  load.off[2] = -.032f;
  load.r[SPINE][0] = low ? .31f : .15f;
  load.r[SPINE][1] = -.28f*side;
  load.r[CHEST][1] = -.18f*side;
  load.r[HEAD][1] = .41f*side;
  load.r[HEAD][0] = low ? -.26f : -.15f;
  arm(&load,lead,nr,hammer ? 1.72f : .44f,hammer ? .81f : .27f,hammer ? 1.42f : 1.94f,.13f);
  arm(&load,!lead,nr,.97f,.2f,1.87f,-.12f);
  contact.off[1] = low ? -.49f : high ? -.11f : -.14f;
  contact.off[2] = low ? .065f-.214f*close : (high ? .126f : .091f)-.127f*close;
  contact.r[SPINE][0] = low ? .48f-.224f*close : high ? .09f : .21f;
  contact.r[CHEST][0] = low ? .18f : .064f;
  contact.r[SPINE][1] = side*.58f*turn;
  contact.r[CHEST][1] = side*.42f*turn;
  contact.r[HEAD][1] = -side*turn;
  contact.r[HEAD][0] = low ? -.51f+.21f*close : -.19f;
  arm(&contact,lead,nr,low ? 1.29f : high ? 1.81f : 1.44f,.13f,.25f,-.14f);
  arm(&contact,!lead,nr,low ? .84f : 1.02f,.18f,low ? 2.15f : 1.92f,-.16f);
  int glove = (lead == nr) ? HAND_R : HAND_L;
  load.r[glove][0] = contact.r[glove][0] = 0;
  hand(&load,lead,nr,.94f);
  hand(&contact,lead,nr,1);
  if (palm) {
    hand(&load,lead,nr,.16f);
    hand(&contact,lead,nr,.06f);
    contact.r[nr ? HAND_R : HAND_L][0] = -.82f;
  }
  if (f->t <= mv->su) {
    float u = (float)f->t/(mv->su+1);
    blend(out,guard,&load,sm(0,.46f,u));
    blend(out,out,&contact,sm(.43f,1,u));
  } else {
    float u = (float)(f->t-mv->su-mv->ac)/(mv->rc ? mv->rc : 1);
    fold = contact;
    fold.off[2] -= .042f;
    fold.r[CHEST][1] += .09f*side;
    arm(&fold,lead,nr,high ? 1.34f : .75f,.29f,1.47f,.04f);
    blend(out,&contact,&fold,sm(0,.45f,u));
    blend(out,out,guard,sm(.28f,1,u));
  }
}

/* the extended pose of each move slot, in the same terms as the stance */
static void strike(pose *p, const spec *s, int nr, int slot, int strength) {
  (void)strength;
  switch (slot) {
  case M_6P: arm(p, 0, nr, 1.5f, 0.1f, 0.1f, 0); p->r[SPINE][0] = 0.25f; p->r[SPINE][1] = -0.6f; p->r[CHEST][1] = -0.35f; p->off[2] = 0.3f; p->off[1] -= 0.08f;
             leg(p, 1, nr, 0.95f, s->stance, 1.1f); leg(p, 0, nr, -0.55f, s->stance, 0.15f); break;
  case M_SP1: case M_SUPER:
    if (s->kind == 2 && slot == M_SP1) { /* slide */
      p->off[1] = -0.55f; p->off[2] = 0.3f; leg(p, 1, nr, 1.5f, 0.05f, 0.05f); leg(p, 0, nr, 0.3f, 0.4f, 2.0f); p->r[SPINE][0] = -0.5f; p->r[CHEST][0] = -0.3f;
    } else { /* a thrust of both hands */
      arm(p, 1, nr, 1.5f, 0.05f, 0.05f, 0); arm(p, 0, nr, 1.5f, 0.05f, 0.05f, 0); p->r[SPINE][0] = 0.25f; p->r[SPINE][1] = -0.3f; p->off[2] = 0.1f;
      hands(p, 0.0f); /* open palms push the shot out */
      leg(p, 1, nr, 0.7f, s->stance + 0.05f, 0.9f);
    }
    break;
  case M_SP2: arm(p, 0, nr, 2.9f, 0.15f, 0.1f, 0); arm(p, 1, nr, 1.0f, 0.4f, 1.4f, 0); p->r[SPINE][0] = -0.25f; p->r[CHEST][0] = -0.15f; p->off[1] = 0.15f;
              leg(p, 1, nr, 0.9f, 0.1f, 1.7f); leg(p, 0, nr, 0.0f, 0.1f, 0.2f); break;
  case M_SP3: leg(p, 1, nr, 1.4f, 0.1f, 0.2f); leg(p, 0, nr, 0.2f, 0.1f, 1.3f); p->r[SPINE][0] = 0.1f; p->r[SPINE][2] = 0.35f; p->off[1] = 0.05f;
              arm(p, 1, nr, 0.4f, 1.3f, 0.3f, 0); arm(p, 0, nr, 0.4f, 1.3f, 0.3f, 0); break;
  }
}

/* The wind-up a strike starts from (anticipation): the striking limb chambered and the body coiled the other way, weight
 * back. It is reached by 45% of the startup, and the strike unwinds out of it. */
static void windup(pose *p, const spec *s, int nr, int slot) {
  switch (slot) {
  case M_JP: arm(p, 1, nr, 0.65f, 0.3f, 2.15f, 0); p->r[SPINE][1] = 0.45f; p->r[CHEST][1] = 0.25f; p->off[2] = -0.04f; break;
  case M_6P: arm(p, 0, nr, 0.45f, 0.35f, 2.2f, 0); p->r[SPINE][1] = 0.55f; p->r[CHEST][1] = 0.3f; p->off[2] = -0.06f; p->off[1] -= 0.04f; break;
  case M_JK: leg(p, 1, nr, 1.25f, 0.08f, 2.1f); p->r[SPINE][0] = -0.12f; p->off[2] = -0.04f; break;
  default: /* specials, the super, the throw: a low coil, both hands drawn back */
    p->off[1] -= 0.09f; p->off[2] = -0.05f; p->r[SPINE][1] = 0.4f; p->r[SPINE][0] = 0.18f;
    arm(p, 1, nr, 0.5f, 0.35f, 2.0f, 0); arm(p, 0, nr, 0.35f, 0.4f, 2.1f, 0);
    break;
  }
  (void)s;
}
/* Follow-through: from the strike, the body keeps turning a little past it and the limb drops with its weight before it
 * comes back to the guard (the strike pose with these changes) */
static void follow(pose *p, int slot) {
  if (slot <= M_6P) { p->r[SPINE][1] -= 0.18f; p->r[CHEST][1] -= 0.12f; p->r[UAR_R][0] *= 0.8f; p->r[UAR_L][0] *= 0.8f; p->off[2] += 0.03f; }
  else { p->r[SPINE][0] += 0.1f; p->off[1] -= 0.04f; }
}

/* Match the first visible shot on su+1. The palms reach the release
 * point before the elbows yield, while the hips stay over the mat. */
static void cast_shot(pose *out, const pose *base, int kind, int nr, const ft_move *mv, int tick) {
  bool big = mv->flags & FM_SUPER;
  float side = nr ? 1 : -1, first = mv->su+1;
  float load = sm(0,first*.48f,tick), snap = sm(first*(big ? .65f : .49f),first-1,tick);
  float t = (tick-first)/mv->rc;
  float recoil = sm(0,.26f,t);
  float settle = sm(big ? .34f : .21f,1,t);
  pose wind = *base, hit = *base, prep;
  wind.off[1] = big ? -.274f : -.18f;
  wind.off[2] = -.082f;
  wind.r[SPINE][1] = .53f*side;
  wind.r[CHEST][1] = .27f*side;
  wind.r[HEAD][1] = -.68f*side;
  hit.off[1] = (big ? -.24f : -.18f) - .038f*recoil;
  hit.off[2] = .102f - .075f*recoil;
  hit.r[SPINE][0] = .26f-.17f*recoil;
  hit.r[CHEST][0] = .04f;
  hit.r[HEAD][0] = -.26f+.17f*recoil;
  hands(&hit,0);
  if (kind == BOLT && !big) {
    /* Fireball. Drive the rear palm through the guard and pull the
     * other fist into the ribs as the shoulder rolls forward. */
    arm(&wind,1,nr,1.38f,.31f,.61f,.12f);
    arm(&wind,0,nr,-.52f,.31f,1.92f,-.29f);
    hand(&wind,0,nr,.28f);
    hit.r[SPINE][1] = -.29f*side;
    hit.r[CHEST][1] = -.16f*side;
    hit.r[HEAD][1] = .42f*side;
    arm(&hit,1,nr,.14f,.28f,2.26f,-.21f);
    hand(&hit,1,nr,1);
    arm(&hit,0,nr,1.49f,.11f,.17f+.59f*recoil,-.18f);
    hit.r[nr ? HAND_L : HAND_R][0] = -.52f;
  } else if (kind == BOLT) {
    /* Beam. Gather low, then brace both open hands side by side. */
    arm(&wind,1,nr,.18f,.21f,1.46f,-.52f);
    arm(&wind,0,nr,-.48f,.36f,1.75f,-.46f);
    hands(&wind,.28f);
    hit.r[SPINE][1] = .04f*side;
    hit.r[CHEST][1] = -.04f*side;
    hit.r[HEAD][1] = 0;
    for (int i=0; i<2; i++) {
      arm(&hit,i,nr,1.55f-.19f*recoil,.06f,.17f+.44f*recoil,-.25f);
      hit.r[i ? HAND_L : HAND_R][0] = -.62f;
    }
  } else if (!big) {
    /* Sonic Blade. Cut down from above the brow with the leading
     * hand, counterbalancing the sweep with the trailing arm. */
    arm(&wind,1,nr,2.18f,.38f,.98f,-.44f);
    arm(&wind,0,nr,1.12f,.37f,1.37f,.04f);
    hands(&wind,0);
    hit.r[SPINE][1] = .36f*side;
    hit.r[CHEST][1] = .19f*side;
    hit.r[HEAD][1] = -.49f*side;
    arm(&hit,1,nr,1.49f-.87f*recoil,.16f+.42f*recoil,.18f,-.18f);
    arm(&hit,0,nr,-1.12f,.69f,.38f+.42f*recoil,.12f);
  } else {
    /* Wide Beam. Cross the forearms above the face and fan the
     * palms apart vertically around the expanding disc. */
    arm(&wind,1,nr,1.67f,.08f,1.34f,-.72f);
    arm(&wind,0,nr,1.87f,.12f,1.07f,-.64f);
    hands(&wind,.09f);
    hit.r[SPINE][1] = -.08f*side;
    hit.r[CHEST][1] = .16f*side;
    hit.r[HEAD][1] = -.08f*side;
    arm(&hit,1,nr,2.03f+.47f*recoil,.10f,.16f,-.13f);
    arm(&hit,0,nr,1.16f-.52f*recoil,.11f,.17f,-.22f);
    hit.r[nr ? HAND_R : HAND_L][0] = .45f;
    hit.r[nr ? HAND_L : HAND_R][0] = -.45f;
  }
  blend(&prep,base,&wind,load);
  blend(out,&prep,&hit,snap);
  blend(out,out,base,settle);
}

/* Specials share input slots, but the striking body part and follow-through
 * belong to the fighter. Use the move clock so hitstop holds the contact. */
static void signature(pose *out, const pose *base, int kind, int nr, int move, const ft_move *mv, int tick) {
  float side = nr ? 1 : -1;
  float first = mv->su+1, last = mv->su+mv->ac;
  float active = cw_clampf((tick-first)/(last-first > 0 ? last-first : 1),0,1);
  float recover = cw_clampf((tick-last)/mv->rc,0,1);
  float load = sm(0,.48f*first,tick);
  float drive = sm(.42f*first,first,tick);
  float settle = sm(.12f,1,recover);
  pose coil = *base, hit = *base, prep;
  coil.off[1] = -.195f;
  coil.off[2] = -.07f;
  coil.r[SPINE][0] = .28f;
  coil.r[HEAD][0] = -.26f;
  if (kind == GRIT && move == M_SP3) {
    /* Pull the chin in, drive the brow forward, then lift on the exit. */
    coil.r[SPINE][0] = -.19f;
    coil.r[HEAD][0] = .18f;
    hit.off[1] = -.18f+.055f*active;
    hit.off[2] = .15f-.065f*active;
    hit.r[SPINE][0] = .68f-.24f*active;
    hit.r[CHEST][0] = .27f;
    hit.r[HEAD][0] = -.21f-.26f*active;
    hit.r[SPINE][1] = hit.r[CHEST][1] = hit.r[HEAD][1] = 0;
    arm(&hit,1,nr,-.42f,.56f,1.41f,.24f);
    arm(&hit,0,nr,-.74f,.49f,1.18f,.12f);
  } else if (kind == GRIT) {
    /* Brace behind the near shoulder. Drive the rear leg through two
     * short steps during the charge and sink into the braking stance. */
    float stride = cw_sin(6.2831853f*active);
    coil.r[CHEST][1] = -.42f*side;
    hit.off[1] = -.20f+.047f*fabsf(stride)-.08f*sm(0,.25f,recover);
    hit.off[2] = .16f;
    hit.r[SPINE][0] = .70f;
    hit.r[CHEST][0] = .26f;
    hit.r[SPINE][1] = .66f*side;
    hit.r[CHEST][1] = .39f*side;
    hit.r[HEAD][1] = -.81f*side;
    hit.r[HEAD][0] = -.64f;
    arm(&hit,1,nr,.18f,.69f,2.13f,-.56f);
    arm(&hit,0,nr,-.82f,.51f,1.32f,.17f);
    /* plant_feet solves the steps from the actual charge distance. */
  } else if (kind == MARA && move == M_SP3) {
    /* Gather the orb between the hands. The lower palm opens under
     * the projectile, the upper hand trails it as it drifts away. */
    arm(&coil,1,nr,1.23f,.26f,1.23f,-.41f);
    arm(&coil,0,nr,.21f,.37f,1.73f,-.29f);
    hands(&coil,.22f);
    hit.off[1] = -.19f;
    hit.off[2] = .11f;
    hit.r[SPINE][0] = .23f;
    hit.r[SPINE][1] = -.14f*side;
    hit.r[CHEST][1] = .21f*side;
    hit.r[HEAD][1] = -.07f*side;
    hit.r[HEAD][0] = -.25f;
    arm(&hit,1,nr,1.27f+.36f*recover,.08f,.27f,-.24f);
    arm(&hit,0,nr,1.64f,.13f,.30f+.75f*recover,-.16f);
    hit.r[nr ? HAND_R : HAND_L][0] = -.52f;
    hit.r[nr ? HAND_L : HAND_R][0] = .41f;
    hands(&hit,0);
    settle = sm(.31f,1,recover);
  } else if (kind == VEX) {
    /* Rising knee with the heel folded tight and the elbows pulling
     * down. The trailing leg reaches for the mat on the way down. */
    float lift = sm(first-2,last-1,tick)*(1-sm(0,.53f,recover));
    hit.off[1] = .36f*lift-.11f*sm(.36f,.56f,recover);
    hit.off[2] = .085f;
    hit.r[SPINE][0] = -.19f;
    hit.r[CHEST][0] = .22f;
    leg(&hit,1,nr,2.18f+.35f*active,.14f,2.42f);
    leg(&hit,0,nr,.16f,.09f,.43f+.66f*lift);
    arm(&hit,1,nr,.24f,.48f,1.89f,-.32f);
    arm(&hit,0,nr,1.19f,.35f,1.68f,-.12f);
    settle = sm(.18f,.9f,recover);
  } else { /* Mara's backward flip. The heel leads, then both knees
            * tuck until the hips have rotated past inverted. */
    float turn = sm(first-1,last+.49f*mv->rc,tick);
    float tuck = sm(.12f,.49f,turn)*(1-sm(.73f,1,turn));
    float flight = sm(first-2,last,tick)*(1-sm(.1f,.60f,recover));
    hit.off[1] = .53f*flight-.19f*sm(.45f,.65f,recover);
    hit.tilt = -6.2831853f*turn;
    if (hit.tilt < -3.14159265f) hit.tilt += 6.2831853f;
    hit.r[SPINE][0] = -.17f+.62f*tuck;
    hit.r[HEAD][0] = .28f*tuck;
    float land = sm(.56f,.98f,turn);
    leg(&hit,1,nr,1.63f+.48f*tuck-.92f*land,.17f,.14f+2.04f*tuck+.77f*land);
    leg(&hit,0,nr,.36f+1.24f*tuck,.26f,.67f+1.48f*tuck);
    arm(&hit,1,nr,-.34f+.99f*tuck,.82f,.56f+.9f*tuck,0);
    arm(&hit,0,nr,1.4f,.38f,1.32f,0);
    settle = sm(.39f,.77f,recover);
  }
  blend(&prep,base,&coil,load);
  blend(out,&prep,&hit,drive);
  blend(out,out,base,settle);
}

/* Tempo moves through a coiled pose on the way down and on the way up.
 * Keep rotations unwrapped across the hit windows: every half turn must
 * present the opposite shoe on the next contact, even after hitstop. */
static void tempo_special(pose *out, const pose *base, int nr, int move, const ft_move *mv, int frame) {
  const float pi = 3.14159265f, dir = nr ? 1 : -1;
  float start = (float)(mv->su + 1), end = (float)(mv->su + mv->ac);
  float r = cw_clampf((frame - end) / mv->rc, 0, 1);
  float coil = sm(0, start * .45f, frame) * (1 - sm(.42f, 1, r));
  float snap = sm(start * .36f, start, frame);
  float extend = snap * (1 - sm(.04f, .62f, r));
  float beat = cw_clampf(frame - start, 0, mv->ac - 1) / (mv->rehit ? mv->rehit : 1);
  pose load = *base, contact = {0}, transition;
  float spin = 0;
  load.off[1] = -.31f;
  load.r[SPINE][0] = .46f;
  load.r[CHEST][1] = -.32f * dir;
  load.r[HEAD][0] = -.37f;
  arm(&load, 1, nr, .62f, .53f, 1.05f, -.23f);
  arm(&load, 0, nr, -.43f, .63f, .68f, .1f);
  hands(&load, .28f);
  leg(&load, 1, nr, 1.29f, .25f, 1.54f);
  leg(&load, 0, nr, .44f, .24f, 1.55f);

  if (move == M_SP1) {
    /* Rise onto the rear toe. The knee leads the shoe on the way up
     * and stays high for a beat as the heel snaps back. */
    load.off[1] = -.11f;
    load.r[SPINE][0] = -.08f;
    load.r[HEAD][0] = .11f;
    leg(&load, 1, nr, 1.76f, .17f, 2.23f);
    leg(&load, 0, nr, .38f, .08f, .79f);
    contact.off[1] = .19f;
    contact.off[2] = .105f;
    contact.r[SPINE][0] = -.30f;
    contact.r[CHEST][1] = .27f * dir;
    contact.r[HEAD][0] = .28f;
    contact.r[HEAD][1] = -.27f * dir;
    arm(&contact, 1, nr, -.28f, .64f, .31f, .1f);
    arm(&contact, 0, nr, 1.22f, .36f, 1.24f, -.24f);
    hand(&contact, 0, nr, .8f);
    leg(&contact, 1, nr, 2.07f + .094f*sm(start,end,frame), .05f, .07f);
    leg(&contact, 0, nr, .045f, .04f, .14f);
    contact.r[nr ? FOO_R : FOO_L][0] = 1.46f;
    contact.r[nr ? FOO_L : FOO_R][0] = .97f;
  } else if (move == M_SUPER) {
    /* Windmill on the shoulder girdle. Tuck the chin while the hips
     * travel up, scissor the legs and alternate the bracing elbow. */
    float cycle = pi * beat, scissor = cw_cos(cycle), roll = cw_sin(cycle);
    load.r[SPINE][0] = -.22f;
    load.r[HEAD][0] = .45f;
    arm(&load, 1, nr, .85f, .82f, .69f, -.12f);
    contact.off[1] = -.485f + .022f * roll;
    contact.tilt = -2.29f;
    contact.r[SPINE][0] = -.08f;
    contact.r[CHEST][0] = .18f;
    contact.r[CHEST][2] = .17f * dir * scissor;
    contact.r[NECK][0] = .88f;
    contact.r[HEAD][0] = .58f;
    arm(&contact, 1, nr, .22f + .36f*roll, 1.12f, 1.19f, -.37f);
    arm(&contact, 0, nr, .22f - .36f*roll, 1.12f, 1.19f, -.37f);
    leg(&contact, 1, nr, .49f, 1.38f - .22f*scissor, .17f - .1f*scissor);
    leg(&contact, 0, nr, .49f, 1.38f + .22f*scissor, .17f + .1f*scissor);
    spin = .5f*snap + beat + (6 - .5f - beat)*sm(0, .69f, r);
  } else if (move == M_SP3) {
    /* Low sweep from a reverse support, free hand leading the turn. */
    contact.off[1] = -.736f;
    contact.r[SPINE][0] = -.47f;
    contact.r[CHEST][1] = -.36f * dir;
    contact.r[HEAD][0] = .34f;
    arm(&contact, 1, nr, 1.11f, .85f, .58f, -.26f);
    arm(&contact, 0, nr, -.52f, .32f, .54f, .21f);
    spin = beat + (2 - beat)*sm(0, .66f, r);
  } else {
    /* Drop into the splits and pop the lead fist over the shin. */
    contact.off[1] = -.79f;
    contact.off[2] = .112f;
    contact.r[SPINE][0] = .31f;
    contact.r[CHEST][0] = .12f;
    contact.r[CHEST][1] = .29f * dir;
    contact.r[HEAD][0] = -.63f;
    contact.r[HEAD][1] = -.23f * dir;
    arm(&contact, 1, nr, 1.71f, .04f, .06f, -.3f);
    arm(&contact, 0, nr, -.68f, .38f, .31f, .19f);
    hand(&contact, 1, nr, 1);
  }
  blend(&transition, base, &load, coil);
  blend(out, &transition, &contact, extend);
  out->yaw = dir * pi * spin;
  if (move == M_SUPER) {
    /* Draw the trailing knee to the ribs and roll across the low back
     * before lifting onto the shoulders. Retrace that arc to get up. */
    float tuck = cw_sin(pi * extend);
    out->r[nr ? THI_L : THI_R][0] -= .83f*tuck;
    out->r[nr ? SHI_L : SHI_R][0] += .62f*tuck;
    out->off[1] -= .33f * sm(.22f, .65f, extend) * (1 - sm(.65f, 1, extend));
  }
  if (move == M_SP2 || move == M_SP3) {
    /* Solve both knees from the sliding heels. Interpolating the hip
     * angles directly drives the shins through the floor mid-split. */
    pose legs = *out;
    for (int lead = 0; lead < 2; lead++) {
      /* The lead shoe rolls onto its heel, the trailing shoe onto
       * its toe. Distances use the sole loft in make-characters. */
      /* Slide the back foot out early so the bent knee clears the floor. */
      float tuck = 1 - extend;
      float reach = .86f - .6f * (lead ? tuck : tuck*tuck*tuck);
      float angle = lead ? -.96f * extend : .97f + 1.64f * extend;
      float radius = lead ? -.119f : .264f;
      float height = radius*cw_sin(angle) + (angle > pi*.5f ? .024f : .075f)*cw_cos(angle);
      /* Leave clearance for the toe cap as the trailing shoe rolls
       * through vertical between the rear plant and the split. */
      if (!lead) {
        float edge = cw_sin(angle);
        height += .026f*edge*edge*edge*edge;
      }
      float down = .93f + out->off[1] - height;
      float half = cw_acos(cw_clampf(sqrtf(down*down + reach*reach) / .86f, 0, 1));
      float pitch = cw_atan2(lead ? reach : -reach, down);
      leg(&legs, lead, nr, pitch + half, .025f, 2*half);
      legs.r[lead == nr ? FOO_R : FOO_L][0] = pitch - half + angle;
    }
    transition = *out;
    blend(out, &transition, &legs, coil);
  }
}

/* Keep the heels on the floor as the hips move under the chest. Angles
 * here are in the sagittal plane, before rotating into the pelvis frame. */
static void recover(pose *p, const pose *guard, const spec *s, int nr, int state, float tick) {
  bool rising = state == S_GETUP;
  float t = rising ? tick : 0;
  float recoil = rising ? 0 : sm(0, 4, tick) * (1 - sm(4, 13, tick));
  float curl = sm(0, 8, t), load = sm(4, 13, t), drive = sm(9, 20, t);
  float sit = curl * (1 - drive);
  float h = .146f + .053f*(s->bulk-1) + .045f*recoil;
  float height = h + (.39f-h)*load + .47f*drive;
  float shift = -.54f + .12f*curl + .35f*load + .07f*drive;
  *p = (pose){0};
  p->off[1] = height - .95f;
  p->off[2] = shift * s->scale;
  p->tilt = -1.57f + .48f*curl + 1.09f*load;
  p->r[SPINE][0] = .59f*sit;
  p->r[CHEST][0] = .35f*sit + .08f*recoil;
  p->r[HEAD][0] = .065f + .36f*sm(0, 5, t)*(1-load) + .12f*recoil - .18f*load;
  p->r[HEAD][1] = (nr ? .24f : -.24f)*(1-curl);
  for (int lead = 0; lead < 2; lead++) {
    /* The rear heel draws in first. The front foot stays ahead of the
     * hips for leverage, then takes the fighter's weight in the squat. */
    float tuck = lead ? sm(2, 10, t) : sm(0, 11, t);
    float z = lead ? .311f - .125f*tuck : .153f - .303f*tuck;
    float reach = z - shift;
    float drop = height - .02f*cw_cos(p->tilt) - .083f - (lead ? .16f : .065f)*recoil;
    float half = cw_acos(cw_clampf(sqrtf(reach*reach + drop*drop) / .86f, 0, 1));
    float pitch = cw_atan2(reach, drop);
    leg(p, lead, nr, pitch + half + p->tilt, lead ? .095f : .18f, 2*half);
    p->r[lead == nr ? FOO_R : FOO_L][0] = pitch - half - (lead ? 1.26f : .79f)*(1-tuck);
  }
  /* The near arm reaches past the knees while the far arm braces. */
  arm(p, 1, nr, -.04f + .14f*recoil + 1.54f*curl, .64f - .31f*load, .17f + .43f*curl, 0);
  arm(p, 0, nr, -.12f - .43f*curl + .45f*load, .88f - .38f*load, .26f + .83f*curl, 0);
  hands(p, .11f + .34f*load);
  if (rising) blend(p, p, guard, sm(13, 20, t));
}

/* Track the translation the sim actually allowed. Tick zero can be
 * skipped when several fixed updates precede a draw. Keep the pose
 * stable when a second draw or hitstop repeats the same tick. */
static void step_motion(fighter_model *m, const ft_game *g, int who) {
  const ft_fighter *f = &g->f[who], *other = &g->f[1-who];
  const ft_def *d = &g->roster->d[f->def];
  bool start = !m->inited || m->last_state != f->state || f->t < m->step_tick;
  bool walk = f->state == S_WALKF || f->state == S_WALKB;
  if (start) {
    m->step_origin = m->inited ? m->last_x : f->x;
    if (m->inited) memcpy(m->start_z, m->ankle_z, sizeof m->start_z);
    else for (int i = 0; i < 2; i++) m->start_z[i] = (i == (f->facing > 0) ? .17f : -.17f)*m->sp->scale;
  }
  if (start || f->t != m->step_tick)
    m->walking = walk && m->inited && (f->x - m->last_x) * f->facing * (f->state == S_WALKF ? 1 : -1) > 0;
  if (!m->inited) m->walk = 0;
  if (!m->walking && m->walk == 1 && (walk || f->state == S_IDLE)) {
    if (start || m->step_tick != f->t) m->settling++;
  } else m->settling = 0;
  m->last_x = f->x;
  m->step_tick = f->t;
  bool charge = f->state == S_ATTACK && (f->mv == M_6K || (f->def == GRIT && f->mv == M_SP2) ||
      (f->def == VEX && (f->mv == M_SUPER || f->mv == M_SP3)));
  if (f->state != S_DASHF && f->state != S_DASHB && !charge) return;

  bool forward = charge || f->state == S_DASHF;
  int sign = forward ? f->facing : -f->facing;
  int speed = forward ? d->dash : d->dash_back;
  int full = ft_dash_distance(speed, FT_DASH_TRAVEL);
  int done = ft_dash_distance(speed, f->t);
  if (charge) {
    const ft_move *mv = &d->mv[f->mv];
    full = mv->mv * (mv->mvto-mv->mvfrom+1);
    done = CW_CLAMP(mv->mv*(f->t-mv->mvfrom+1),0,full);
  }
  if (start && !m->inited) m->step_origin = f->x - sign*done;
  int travelled = sign * (f->x - m->step_origin);
  int left = full - done, room = FT_WALL - sign*f->x;
  /* Until touchdown, predict the landing against a stationary body.
   * The push boxes share the overlap until the far fighter hits the
   * wall. Re-evaluate as the opponent moves or leaves the ground. */
  int gap = sign * (other->x - f->x);
  if (gap > 0 && !other->y && other->state != S_KD) {
    room -= FT_PUSH_GAP;
    if (gap < left + FT_PUSH_GAP) left = (left + gap - FT_PUSH_GAP)/2;
  }
  int target = travelled + CW_MAX(0, CW_MIN(room, left));
  if (start || f->t <= (charge ? d->mv[f->mv].mvto : 9)) m->dash_span = cw_clampf(target, 0, full);
  m->dash_offset = travelled;
  m->dash_weight = sm(0, .64f*full, m->dash_span);
}

/* Five alternating contacts. Turn the ribs with the shoulder, keeping
 * the eyes level and the other fist near the cheek. */
static void flurry_hit(pose *p, int nr, int beat) {
  int lead = !(beat & 1);
  float side = (nr ? 1 : -1)*(lead ? 1 : -1);
  bool body = beat == 1 || beat == 2, finish = beat == 4;
  float turn = finish ? .62f : .48f;
  p->off[1] = body ? -.22f : finish ? -.13f : -.16f;
  p->off[2] = finish ? .145f : .06f;
  p->r[SPINE][0] = body ? .34f : .18f;
  p->r[SPINE][1] = side*turn*.43f;
  p->r[CHEST][1] = side*turn*.57f;
  p->r[CHEST][2] = side*(body ? .15f : -.075f);
  p->r[HEAD][0] = body ? -.32f : -.14f;
  p->r[HEAD][1] = -side*turn*.85f;
  arm(p,lead,nr,finish ? 2.07f : body ? 1.55f : 1.81f,.12f,.11f,turn*.83f);
  arm(p,!lead,nr,.66f,.36f,2.06f,-.25f);
}

static void flurry(pose *out, const pose *base, int nr, const ft_move *mv, int t) {
  pose a = *base, b = *base;
  int first = mv->su+1, last = mv->su+mv->ac;
  int beat = CW_CLAMP((t-first)/mv->rehit,0,mv->hits-1);
  int start = first+beat*mv->rehit;
  flurry_hit(&b,nr,beat);
  if (t < first) {
    a.off[1] = -.23f;
    a.off[2] = -.09f;
    a.r[SPINE][1] = nr ? -.41f : .41f;
    arm(&a,1,nr,.32f,.44f,1.87f,0);
    blend(out,base,&a,sm(0,first*.55f,t));
    blend(out,out,&b,sm(first*.55f,first,t));
  } else if (beat+1 < mv->hits) {
    flurry_hit(&a,nr,beat+1);
    blend(out,&b,&a,sm(start,start+mv->rehit,t));
  } else {
    /* Let the last shoulder carry through, then pull the fist back
     * while the rear foot catches the body. */
    a = b;
    a.off[1] = -.23f;
    a.off[2] = .07f;
    a.r[SPINE][0] = .38f;
    arm(&a,1,nr,.93f,.46f,1.62f,-.18f);
    blend(out,&b,&a,sm(last,last+7,t));
    blend(out,out,base,sm(last+6,last+mv->rc,t));
  }
}

static void leap(pose *out, const pose *base, int nr, const ft_move *mv, int t) {
  int first = mv->su+1, last = mv->su+mv->ac;
  pose load = *base, tuck = *base, kick, land = *base;
  load.off[1] = -.245f;
  load.r[SPINE][0] = .40f;
  arm(&load,1,nr,-.61f,.42f,1.15f,0);
  arm(&load,0,nr,.83f,.32f,1.79f,0);
  tuck.off[1] = .28f;
  tuck.r[SPINE][0] = .13f;
  leg(&tuck,1,nr,2.25f,.14f,2.41f);
  leg(&tuck,0,nr,.18f,.19f,1.41f);
  arm(&tuck,1,nr,1.52f,.42f,1.28f,-.21f);
  arm(&tuck,0,nr,-.65f,.51f,.71f,0);
  kick = tuck;
  kick.off[1] = .26f - .12f*sm(first,last,t);
  kick.off[2] = .085f;
  kick.r[SPINE][0] = -.32f;
  kick.r[HEAD][0] = .23f;
  leg(&kick,1,nr,1.66f,.12f,.18f);
  leg(&kick,0,nr,.46f,.23f,1.83f);
  arm(&kick,1,nr,-.84f,.68f,.54f,.12f);
  arm(&kick,0,nr,1.22f,.28f,1.57f,-.3f);
  land.off[1] = -.24f;
  land.r[SPINE][0] = .48f;
  land.r[HEAD][0] = -.35f;
  arm(&land,1,nr,.71f,.59f,.92f,0);
  arm(&land,0,nr,-.48f,.45f,.83f,0);
  blend(out,base,&load,sm(0,4,t));
  blend(out,out,&tuck,sm(4,first-5,t));
  blend(out,out,&kick,sm(first-5,first,t));
  /* Fold the shin under the knee before the shoe takes weight. */
  tuck.off[1] = -.055f;
  tuck.off[2] = .04f;
  leg(&tuck,1,nr,1.28f,.16f,2.03f);
  leg(&tuck,0,nr,.41f,.19f,1.05f);
  blend(out,out,&tuck,sm(last,last+4,t));
  blend(out,out,&land,sm(last+3,last+7,t));
  blend(out,out,base,sm(last+7,last+mv->rc,t));
}

/* The defender spends fourteen ticks in the hold. Both poses load,
 * rise and separate on that clock. A miss only reaches and retracts. */
static void clinch(pose *p, const pose *base, const ft_fighter *f, const ft_move *mv, int nr) {
  float t = f->t-mv->su-1;
  bool hug = f->mv == M_SP1, slam = f->mv == M_SUPER;
  float close = sm(-mv->su-1,0,t);
  float lift = f->connected ? sm(hug ? 6 : 3,12,t) : 0;
  float send = f->connected ? sm(10,15,t) : 0;
  float recover = f->connected ? sm(15,ft_move_total(mv)-mv->su-2,t) : sm(1,12,t);
  float sink = (slam ? .25f : hug ? .20f : .15f)*(1-lift);
  pose hold = *base;
  hold.off[1] = -.055f-sink-.095f*send;
  hold.off[2] = .045f+.055f*send;
  hold.r[SPINE][0] = .32f-.39f*lift+.38f*send;
  hold.r[SPINE][1] = (nr ? 1 : -1)*(.09f-.24f*send);
  hold.r[CHEST][0] = .1f-.17f*lift;
  hold.r[CHEST][1] = 0;
  hold.r[HEAD][0] = -.24f+.31f*lift-.22f*send;
  for (int i=0; i<2; i++)
    arm(&hold,i,nr,1.15f+.17f*i+.32f*lift+.36f*send,.17f,.38f+.26f*lift-.5f*send,-.1f);
  hands(&hold,.08f+(f->connected ? .63f*(1-send) : 0));
  claws(&hold,1-send);
  blend(p,base,&hold,close*(1-recover));
}

static void carried(pose *p, int nr, int move, float t) {
  bool hug = move == M_SP1, slam = move == M_SUPER;
  float lift = sm(hug ? 6 : 3,12,t), fling = sm(9,15,t);
  p->off[1] = -.09f+(slam ? .54f : hug ? .44f : .36f)*lift;
  p->off[2] = -.014f-.14f*fling;
  p->tilt = -.075f-.045f*lift-.48f*fling;
  p->r[SPINE][0] = .055f-.15f*lift;
  p->r[SPINE][1] = 0;
  p->r[CHEST][1] = (nr ? 1 : -1)*.14f;
  p->r[HEAD][0] = -.33f+.55f*lift-.62f*fling;
  arm(p,1,nr,1.37f+.81f*lift,.55f,.73f-.48f*fling,.16f);
  arm(p,0,nr,1.16f-.92f*fling,.84f+.44f*lift,.61f,-.15f);
  leg(p,1,nr,.12f-.12f*lift-.24f*fling,.19f,.81f+.48f*lift);
  leg(p,0,nr,-.08f-.31f*lift-.25f*fling,.24f,.54f+.33f*lift);
  hands(p,.09f);
}

/* The contact pose holds in hitstop. After release the hips catch the
 * weight, then the ribs unwind, then the hands find their own guard. */
static void hit_response(pose *p, const ft_fighter *f, int nr) {
  pose guard = *p;
  float t = f->t, length = t+f->stun;
  float side = (nr ? 1 : -1)*(f->combo_hits%2 ? 1 : -1);
  float load = sm(0,4,t)*(1-sm(4,12,t));
  float snap = 1-sm(0,6,t);
  float strength = .78f+.22f*sm(10,19,length);
  float twist = side*(.23f*snap+.09f);
  p->off[1] -= .071f*load;
  p->r[SPINE][1] += .42f*twist;
  p->r[CHEST][1] += .58f*twist;
  hands(p,.29f);
  switch (f->reaction) {
  case LV_HIGH:
    p->off[2] = -.055f;
    p->r[SPINE][0] = -.13f-.14f*load;
    p->r[CHEST][0] = -.13f-.12f*snap;
    p->r[HEAD][0] = .15f-.68f*snap;
    p->r[HEAD][1] += .83f*twist;
    p->r[HEAD][2] = -.19f*side*snap;
    arm(p,1,nr,.73f-.37f*load,.51f+.24f*load,.9f-.39f*load,-.13f);
    arm(p,0,nr,.87f,.37f+.18f*load,1.47f-.66f*load,.17f);
    break;
  case LV_LOW:
    /* Keep the trailing boot under the body as the lead knee folds. */
    p->off[1] -= .14f+.065f*load;
    p->off[2] = -.084f;
    p->r[SPINE][0] = .26f+.14f*load;
    p->r[CHEST][2] = -.16f*side;
    p->r[HEAD][0] = .19f*snap-.17f*load;
    arm(p,1,nr,.57f,.77f+.15f*load,.56f,.12f);
    arm(p,0,nr,.95f,.41f,1.42f,-.23f);
    break;
  case FT_GUARD_BREAK: {
    float sag = sm(2,15,t);
    p->off[1] -= .16f*sag;
    p->r[SPINE][0] = -.25f+.61f*sag;
    p->r[HEAD][0] = -.36f+.71f*sag;
    arm(p,1,nr,1.34f-1.18f*sag,1.12f-.84f*sag,.46f,.09f);
    arm(p,0,nr,1.05f-1.18f*sag,.91f-.66f*sag,.35f,-.15f);
    hands(p,.06f);
    break;
  }
  case FT_THROW_ESCAPE:
    p->off[2] = -.058f;
    p->r[SPINE][0] = -.11f;
    arm(p,1,nr,1.32f,.17f,.26f+.82f*load,.12f);
    arm(p,0,nr,1.51f,.21f,.58f+.67f*load,-.09f);
    hands(p,.08f);
    break;
  default: /* Fold over a body shot, then lift the chin first. */
    p->off[2] = -.096f;
    p->off[1] -= .058f;
    p->r[SPINE][0] = .36f+.14f*load;
    p->r[CHEST][0] = .23f+.09f*snap;
    p->r[HEAD][0] = .16f-.47f*load;
    arm(p,1,nr,.6f,.20f,1.49f+.57f*load,-.19f);
    arm(p,0,nr,.47f,.22f,1.97f,.19f);
    break;
  }
  float recover = sm(.31f*length,length,t);
  blend(p,&guard,p,strength*(1-recover));
}

static void jump_pose(pose *out, const spec *s, int nr, float t, const ft_fighter *f, const ft_def *d) {
  pose base = *out;
  /* Phase the knees off vertical speed so a finished air attack
   * rejoins the descent. Open the stance before touching down. */
  float v = cw_clampf((float)f->vy / d->jump_v, -1, 1);
  float tuck = 1 - v * v;
  float fall = sm(.12f, .97f, -v);
  float drive = cw_clampf((float)(f->vx * f->facing) / 55, -1, 1);
  float trail = 1 - (v+.16f)*(v+.16f);
  float side = nr ? 1 : -1;
  out->off[1] = -.025f * tuck;
  leg(out, 1, nr, .57f + .88f*tuck + .23f*v, .14f, .71f + 1.04f*tuck);
  leg(out, 0, nr, .05f + .38f*trail - .24f*drive, .18f, .56f + 1.16f*trail);
  arm(out, 1, nr, 1.03f + .34f*v, .29f + .31f*fall, 1.21f, .08f);
  arm(out, 0, nr, .83f - .34f*v, .42f + .28f*tuck, 1.54f - .47f*tuck, -.12f);
  out->r[SPINE][0] += .14f*tuck + .13f*drive;
  out->r[HEAD][0] -= .16f*drive;
  float twist = side*(.19f*v + .09f)*tuck;
  out->r[CHEST][1] += twist;
  out->r[HEAD][1] -= twist;
  switch (s->kind) {
  case BOLT: /* Drive one knee and keep the other hand at the chin. */
    arm(out, 0, nr, .94f - .22f*v, .23f, 1.88f, -.14f);
    break;
  case GRIT: /* Wide elbows and a compact, two-knee tuck. */
    leg(out, 0, nr, .12f + .78f*trail, .33f, .54f + 1.27f*trail);
    arm(out, 1, nr, 1.37f + .27f*v, .52f, .84f, -.12f);
    out->r[SPINE][0] += .18f*tuck;
    hands(out, .32f);
    claws(out, .48f);
    break;
  case VEX: /* Scissor the legs and roll the near shoulder. */
    leg(out, 1, nr, .64f + 1.12f*tuck + .21f*v, .19f, .73f + 1.36f*tuck);
    out->r[CHEST][2] += side*.22f*tuck;
    arm(out, 0, nr, .52f - .62f*v, .64f, 1.12f, -.18f);
    break;
  case MARA: /* Float with the front palm extended. */
    arm(out, 1, nr, 1.42f + .38f*v, .22f, .48f, .05f);
    arm(out, 0, nr, .38f - .54f*v, .74f, .87f, -.21f);
    hand(out, 1, nr, .12f);
    out->r[nr ? HAND_R : HAND_L][0] = -.58f;
    out->r[SPINE][0] -= .20f*tuck;
    break;
  case TEMPO: /* Hit a high wrist lock, then unwind into the catch. */
    arm(out, 1, nr, 1.19f + 1.17f*tuck, .48f, .44f, .04f);
    arm(out, 0, nr, .39f - .82f*tuck, .84f, .66f, -.18f);
    out->r[nr ? HAND_R : HAND_L][0] = -.72f*tuck;
    out->r[SPINE][2] += side*.25f*tuck;
    hands(out, .28f);
    break;
  }
  if (v < -.24f) {
    guard_motion(&base, s, nr, t);
    blend(out, out, &base, sm(.24f, .82f, -v));
  }
}

/* Sweep the striking limb through the active window as the shoulders
 * turn. The back leg reaches down before a late hit touches the mat. */
static void air_strike(pose *p, int nr, const ft_fighter *f, const ft_move *mv) {
  float through = sm(mv->su, mv->su + mv->ac, f->t);
  float turn = (nr ? 1 : -1)*(.16f - .34f*through);
  float land = f->vy < 0 ? 1 - sm(0, 630, f->y) : 0;
  p->r[CHEST][1] += turn;
  leg(p, 0, nr, .4f - .51f*land, .14f, 1.9f - 1.46f*land);
  if (f->mv == M_JK) {
    leg(p, 1, nr, 1.55f - .28f*through, .08f, .28f - .12f*through);
    arm(p, 1, nr, .8f, .4f, 1.2f, 0);
    arm(p, 0, nr, .24f - .73f*through, .6f, .92f, -.1f);
    p->r[SPINE][0] = -.19f + .26f*through;
    p->r[HEAD][0] = .19f - .24f*through;
  } else {
    p->r[SPINE][0] = .3f;
    p->r[HEAD][0] = -.22f;
    leg(p, 1, nr, 1.1f, .1f, 1.5f);
    arm(p, 1, nr, 1.64f - .21f*through, .13f, .14f, .02f);
    hand(p, 1, nr, 1);
    p->r[nr ? HAND_R : HAND_L][0] = 0;
  }
  p->r[HEAD][1] -= turn;
}

/* Only the round clock advances during the countdown. Start on the
 * guard footprint and finish the gesture before controls go live. */
static void entrance(pose *p, int kind, int nr, float tick) {
  float show = 1-sm(64,93,tick);
  if (show <= 0) return;
  float side = nr ? 1 : -1;
  float load = sm(3,24,tick)*(1-sm(25,45,tick));
  float rise = sm(24,47,tick);
  int wrist = nr ? HAND_R : HAND_L;
  pose q = *p;
  switch (kind) {
  case BOLT: /* Bow, then bring the fists up in succession. */
    q.r[SPINE][0] += .56f*load;
    q.r[HEAD][0] += .21f*load-.12f*rise;
    q.off[1] -= .045f*load;
    for (int i=0; i<2; i++) {
      float lift = sm(31-6*i,55-6*i,tick);
      arm(&q,i,nr,.17f+.46f*load+.86f*lift,.22f+.15f*lift,.18f+1.62f*lift,-.08f);
      hand(&q,i,nr,.24f+.76f*lift);
    }
    break;
  case GRIT: /* Stretch wide, then sink low and close both hands. */
    q.off[1] += .024f*(1-rise)-.065f*rise;
    q.r[SPINE][0] -= .24f*load-.16f*rise;
    q.r[CHEST][0] -= .12f*load;
    q.r[HEAD][0] += .18f*load;
    for (int i=0; i<2; i++)
      arm(&q,i,nr,.32f+.48f*load+.86f*rise,.47f+.82f*load,.62f+.82f*rise,.11f);
    hands(&q,.16f+.82f*sm(38,54,tick));
    claws(&q,.16f);
    break;
  case VEX: { /* Slip under the lead shoulder and flick out a quick double feint. */
    float jab = sm(18,27,tick)*(1-sm(28,37,tick)) + sm(39,47,tick)*(1-sm(49,62,tick));
    q.r[CHEST][1] -= side*.17f*jab;
    q.r[HEAD][1] += side*.15f*jab;
    q.off[1] -= .078f*load;
    q.r[SPINE][0] += .18f*load;
    arm(&q,1,nr,.64f+1.05f*jab,.19f,2.02f-1.91f*jab,.05f);
    arm(&q,0,nr,.86f,.19f,1.94f,-.14f);
    break;
  }
  case MARA: /* Sweep an open hand overhead, then press the palm forward. */
    arm(&q,1,nr,.48f+2.13f*load+1.08f*rise,.43f+.29f*load,.58f-.33f*rise,.06f);
    arm(&q,0,nr,.84f-.62f*rise,.34f,1.43f,-.18f);
    q.r[wrist][0] = .36f*load-.95f*sm(37,58,tick);
    q.r[CHEST][1] += side*(.27f*load-.17f*rise);
    q.r[HEAD][1] -= side*(.24f*load-.17f*rise);
    hands(&q,.09f);
    break;
  case TEMPO: /* Pass a wave from wrist to wrist through the shoulders. */
    for (int lead=0; lead<2; lead++) {
      float phase = .10471976f*tick - (lead ? 0 : 2.35f);
      float lift = cw_sin(phase-.76f);
      arm(&q,lead,nr,.92f+.53f*lift,.68f,.82f+.28f*cw_sin(phase),-.17f);
      q.r[lead == nr ? HAND_R : HAND_L][0] = .69f*cw_sin(phase+.8f);
    }
    hands(&q,.09f);
    break;
  }
  blend(p,p,&q,show);
}

static void pose_for(fighter_model *m, const ft_game *g, int who, pose *out) {
  const ft_fighter *f = &g->f[who];
  const spec *s = m->sp;
  const ft_def *d = &g->roster->d[f->def];
  int nr = f->facing > 0; /* the near (camera side) arm is the model's right when facing +x */
  pose base;
  memset(&base, 0, sizeof base);
  float t = (float)(g->tick + (unsigned)who * 17);
  stance(&base, s, nr, t);
  if (f->state == S_IDLE || f->state == S_WALKF || f->state == S_WALKB || f->state == S_DASHF || f->state == S_DASHB ||
      f->state == S_CROUCH || f->state == S_BLOCK || f->state == S_HIT)
    guard_motion(&base, s, nr, t);
  *out = base;
  switch (f->state) {
  case S_INTRO:
    guard_motion(out,s,nr,t);
    entrance(out,s->kind,nr,g->phase_t);
    break;
  case S_WALKF: case S_WALKB: {
    /* Shuffle without crossing the ankles. While one sole travels back
     * at the fighter's speed, the other lifts and passes it in an arc. */
    bool forward = f->state == S_WALKF;
    float length = 0.32f * s->scale;
    if (!m->walking) break;
    /* Start halfway into the cycle so the planted leg can push off
     * from guard without having to reach a whole step behind the hip. */
    float distance = abs(f->x-m->step_origin)*.001f;
    float phase = .5f + distance / length;
    int step = (int)phase;
    float t01 = phase - step, arc = cw_sin(3.14159265f * t01);
    /* Lower the hips on the first push to keep the rear heel within
     * reach until the front foot has taken the weight. */
    float push = forward ? 1-sm(.9f,1.42f,phase) : 0;
    out->off[1] = base.off[1] - .032f + .026f * arc - .064f*push;
    float twist = (step & 1 ? -.12f : .12f) * arc * (nr ? 1 : -1);
    out->r[CHEST][1] += twist;
    out->r[HEAD][1] -= twist;
    for (int i = 0; i < 2; i++) {
      bool lead = i == nr;
      bool swing = (step & 1) ? lead != forward : lead == forward;
      /* The first swing of either leg starts where that shoe was
       * standing. Later swings span two steps in stage space. */
      float sign = forward ? 1 : -1;
      float center = (lead ? .17f : -.17f)*s->scale;
      float goal = center + sign*(step + (swing ? 1 : 0))*length;
      float from = step < 2 ? m->start_z[i] : goal - sign*2*length;
      float u = step ? t01 : 2*t01-1;
      float at = swing ? from + (goal-from)*sm(.08f,.92f,u) : step ? goal : from;
      m->stride[i] = at - sign*distance;
      float lift = cw_sin(3.14159265f*u);
      m->lift[i] = swing ? (step ? .095f : .064f)*lift*lift : 0;
    }
    break;
  }
  case S_CROUCH: case S_BLOCK: {
    /* Keep the ankle spacing from each fighter's own stance. Lower the
     * pelvis and let plant_feet fold the knees over those same anchors. */
    bool block = f->state == S_BLOCK, low = !block || f->crouch_block;
    float beat = cw_sin(t*(.055f+.036f*s->bounce));
    float force = block ? sm(0,11,f->stun) : 0;
    float recoil = force*(1-sm(1,7,f->t));
    float side = nr ? 1 : -1;
    out->off[1] = (low ? -.405f : -.135f) - .048f*force + .011f*beat;
    out->off[2] = low ? -.044f : -.012f;
    out->r[SPINE][0] = (low ? .39f : .19f) - .18f*recoil;
    out->r[CHEST][0] = .085f+.035f*beat-.075f*recoil;
    out->r[CHEST][1] += side*(.17f*recoil-.075f*force);
    out->r[HEAD][1] = -out->r[SPINE][1]-out->r[CHEST][1];
    out->r[HEAD][0] = (low ? -.39f : -.14f)+.14f*recoil;
    if (low && s->kind == MARA) {
      /* Hinge at the waist so the coat trails behind her heels. Keep
       * the same leg angles in world space through the transition. */
      float hinge = .49f + .08f*force;
      out->r[HIPS][0] = hinge;
      out->r[THI_L][0] -= hinge;
      out->r[THI_R][0] -= hinge;
      out->r[SPINE][0] -= hinge;
    }
    if (block) {
      /* Shield the temple with the rear glove. The lead forearm
       * drops to the ribs on a low block and folds in on contact. */
      float wide = s->kind == GRIT ? .12f : 0;
      arm(out,1,nr,(low ? .94f : 1.38f)+.05f*beat-.18f*recoil,
          .16f+wide,(low ? 1.66f : 1.9f)+.27f*recoil,.05f);
      arm(out,0,nr,(low ? 1.36f : 1.14f)-.12f*recoil,.21f+wide,2.08f+.14f*force,-.1f);
      out->r[nr ? FAR_R : FAR_L][1] = side*.28f;
      out->r[nr ? HAND_R : HAND_L][0] *= .28f;
      hands(out,s->kind == MARA ? .4f : .93f);
    }
    break;
  }
  case S_PREJUMP: case S_LAND: {
    /* Sink over the guard footprint. The floor solve folds the knees
     * without pulling the trailing shoe under the hips. */
    guard_motion(out, s, nr, t);
    bool launch = f->state == S_PREJUMP;
    float load = launch ? 1 - sm(1, FT_PREJUMP, f->t) : 1 - sm(1, 7, f->t);
    out->off[1] = -.14f - .21f * load;
    out->r[SPINE][0] += .23f * load;
    out->r[HEAD][0] -= .18f * load;
    arm(out, 0, nr, .74f - (launch ? .83f : .43f)*load, .35f, 1.47f, 0);
    break;
  }
  case S_AIR:
    jump_pose(out, s, nr, t, f, d);
    break;
  case S_DASHF: case S_DASHB: {
    /* A short bound. Push through the back leg going in, the front leg
     * going out. Let the chest lead and the hips sink on the catch. */
    bool forward = f->state == S_DASHF;
    float frame = f->t, end = forward ? FT_DASH_F : FT_DASH_B;
    float drive = sm(0,4,frame) * (1-sm(7,14,frame)) * (.23f+.77f*m->dash_weight);
    float load = sm(0,2,frame) * (1-sm(2,6,frame));
    float catch = sm(7,11,frame) * (1-sm(11,end,frame));
    float twist = (nr ? 1 : -1) * (forward ? 1 : -1) * (.21f*drive-.13f*catch);
    float lean = (forward ? .34f : -.28f)*drive + .13f*load + .09f*catch;
    out->off[1] -= (.105f*load + .126f*catch)*(.44f+.56f*m->dash_weight) + .026f*drive;
    out->off[2] += (forward ? 1 : -1)*(.065f*drive-.028f*catch);
    out->r[SPINE][0] += lean;
    out->r[CHEST][1] += twist;
    out->r[HEAD][1] -= twist;
    out->r[HEAD][0] -= lean*.81f;
    out->r[nr ? UAR_R : UAR_L][0] += (forward ? .54f : -.27f)*drive;
    out->r[nr ? FAR_R : FAR_L][0] -= .46f*drive;
    out->r[nr ? UAR_L : UAR_R][0] -= .19f*drive;
    out->r[nr ? FAR_L : FAR_R][0] -= .25f*catch;
    break;
  }
  case S_HIT:
    hit_response(out,f,nr);
    break;
  case S_THROWN:
    carried(out,nr,g->f[1-who].mv,f->t);
    break;
  case S_AIRHIT: {
    float k = (float)f->t * 0.12f;
    out->tilt = -0.9f - 0.3f * (float)cw_sin(k); out->off[1] = 0.0f;
    arm(out, 1, nr, 0.6f, 0.9f, 0.4f, 0); arm(out, 0, nr, 0.3f, 1.0f, 0.4f, 0);
    leg(out, 1, nr, 0.5f, 0.2f, 0.7f); leg(out, 0, nr, 0.0f, 0.3f, 0.4f);
    hands(out, 0.15f);
    /* Recovery ends before the opponent lands. The last connected
     * move remains available until the next attack starts. */
    const ft_fighter *op = &g->f[1-who];
    if (op->connected && (g->roster->d[op->def].mv[op->mv].flags & FM_THROW) && f->t < 15) {
      pose release = base;
      carried(&release,nr,op->mv,14);
      /* The legs trail the pelvis until it clears the outstretched hands. */
      pose trail = *out;
      leg(&trail,1,nr,-.28f,.18f,.76f);
      leg(&trail,0,nr,-.45f,.28f,.41f);
      blend(out,&trail,out,sm(8,15,f->t));
      blend(out,&release,out,sm(0,9,f->t));
    }
    if (f->vy < 0) {
      /* Roll onto the back on descent. A relaunch can interrupt this at
       * any height, so follow the current arc rather than an animation timer. */
      float drop = sm(0, 38, -(float)f->vy) * (1 - sm(0, 820, (float)f->y));
      pose floor_pose;
      recover(&floor_pose, &base, s, nr, S_KD, 0);
      blend(out, out, &floor_pose, drop);
    }
    break;
  }
  case S_KD: case S_KO: case S_GETUP:
    recover(out, &base, s, nr, f->state, (float)f->t);
    break;
  case S_WIN: {
    float k = (float)cw_sin((float)f->t * 0.15f);
    leg(out, 1, nr, 0.1f, 0.14f, 0.1f); leg(out, 0, nr, 0.0f, 0.14f, 0.1f);
    if (((unsigned)g->round_no + (unsigned)who) & 1) { /* the first win pose: both arms up */
      arm(out, 1, nr, 3.0f, 0.2f + 0.1f * k, 0.2f, 0); arm(out, 0, nr, 2.7f, 0.5f, 0.4f, 0);
      out->off[1] = -0.02f + 0.03f * k; out->r[HEAD][0] = -0.2f; out->r[SPINE][0] = -0.15f;
      break;
    }
    /* Alternate celebrations. */
    float in = sm(0, 30, (float)f->t);
    switch (s->kind) {
    case 0: out->r[SPINE][0] = 0.55f * in * (0.6f + 0.4f * (float)cw_sin((float)f->t * 0.05f)); out->r[HEAD][0] = 0.25f * in; arm(out, 1, nr, 0.15f, 0.12f, 0.2f, 0); arm(out, 0, nr, 0.15f, 0.12f, 0.2f, 0); hands(out, 0.9f); break;
    case 1: arm(out, 1, nr, 1.45f, 1.25f, 2.25f + 0.08f * k, 0.3f); arm(out, 0, nr, 1.45f, 1.25f, 2.25f - 0.08f * k, 0.3f); out->r[SPINE][0] = -0.1f; out->r[CHEST][0] = -0.12f; out->off[1] = -0.1f; hands(out, 1); break;
    case 2: arm(out, 1, nr, 1.55f, -0.3f, 0.05f, 0); arm(out, 0, nr, 0.35f, 0.6f, 1.9f, 0); out->yaw = (f->facing > 0 ? -0.6f : 0.6f) * in; out->r[HEAD][1] = 0.25f; out->r[SPINE][2] = 0.1f; hand(out, 1, nr, 0.7f); break;
    case TEMPO: {
      /* Turn to the crowd, catch the beat and lock one arm high. */
      guard_motion(out, s, nr, t);
      float lock = sm(0, .64f, in);
      out->yaw = (nr ? -.86f : .86f) * lock;
      arm(out, 1, nr, 1.24f + 1.39f*lock, .65f, 1.23f - 1.07f*lock, .15f);
      arm(out, 0, nr, .14f, .62f, 1.69f, -.31f);
      out->r[nr ? HAND_R : HAND_L][0] = -.46f + .24f*k;
      hand(out, 1, nr, .08f);
      break;
    }
    default: arm(out, 1, nr, 1.35f, 0.1f, 1.65f, 0); arm(out, 0, nr, 1.35f, -0.1f, 1.6f, 0); out->r[SPINE][0] = 0.25f * in; out->r[HEAD][0] = 0.2f * in; hand(out, 1, nr, 1); hand(out, 0, nr, 0); break;
    }
    break;
  }
  case S_ATTACK: {
    const ft_move *mv = &d->mv[f->mv];
    if (mv->flags & FM_THROW) {
      clinch(out,&base,f,mv,nr);
      break;
    }
    if ((mv->flags & FM_PROJ) && f->mv != M_SP3) {
      cast_shot(out,&base,s->kind,nr,mv,f->t);
      break;
    }
    if (s->kind == VEX && f->mv == M_SUPER) {
      flurry(out,&base,nr,mv,f->t);
      break;
    }
    if (s->kind == VEX && f->mv == M_SP3) {
      leap(out,&base,nr,mv,f->t);
      break;
    }
    if (s->kind == TEMPO && f->mv >= M_SP1) {
      tempo_special(out, &base, nr, f->mv, mv, f->t);
      break;
    }
    if ((f->mv == M_SP2 && s->kind != BOLT) ||
        (f->mv == M_SP3 && (s->kind == GRIT || s->kind == MARA))) {
      signature(out,&base,s->kind,nr,f->mv,mv,f->t);
      break;
    }
    if (f->mv <= M_2P) {
      guard_motion(&base,s,nr,t);
      punch_pose(out,&base,s,nr,f,mv,(g->f[1-who].x-f->x)*f->facing*.001f);
      break;
    }
    if (f->mv == M_6K) {
      guard_motion(&base, s, nr, t);
      advancing_kick(out, &base, s->kind, nr, mv, f->t);
      break;
    }
    if (f->mv == M_2K) {
      guard_motion(&base, s, nr, t);
      low_sweep(out, &base, s, nr, mv, f->t);
      break;
    }
    if (f->mv == M_5K || f->mv == M_8K) {
      standing_kick(m, out, &base, s, nr, f->mv == M_8K, mv, f->t, t);
      break;
    }
    /* Wind up from the current point in the jump and recover to the
     * moving guard. Keep the trailing limbs in motion during contact. */
    bool airborne = f->mv == M_JP || f->mv == M_JK;
    if (airborne) jump_pose(&base, s, nr, t, f, d);
    pose ex = base, wu = base, ft;
    if (airborne) air_strike(&ex, nr, f, mv);
    else strike(&ex, s, nr, f->mv, f->strength);
    windup(&wu, s, nr, f->mv);
    if (f->t <= mv->su) { /* anticipation: into the wind-up, then the snap out of it into the strike */
      float p = (float)f->t / (float)(mv->su ? mv->su : 1);
      pose a;
      blend(&a, &base, &wu, sm(0.0f, 0.45f, p));
      float q = sm(0.45f, 1.0f, p);
      blend(out, &a, &ex, q * q); /* slow off the wind-up, fastest into the hit */
    } else if (f->t <= mv->su + mv->ac) *out = ex; /* the active frames: exactly the strike (where the hitbox is) */
    else { /* follow-through, then back to the guard */
      float r = (float)(f->t - mv->su - mv->ac) / (float)(mv->rc ? mv->rc : 1);
      if (airborne) {
        /* The sweep already carries through the strike. Use all three
         * ticks to fold the extended limb back into the moving tuck. */
        blend(out, &ex, &base, sm(0, 1, r));
        break;
      }
      ft = ex;
      follow(&ft, f->mv);
      pose a;
      blend(&a, &ex, &ft, sm(0.0f, 0.3f, r));
      blend(out, &a, &base, sm(0.3f, 1.0f, r));
    }
    if (f->mv == M_SP3 && s->kind == BOLT) {
      /* Return the shoe to the front on each hit, then finish the
       * second turn without rewinding through recovery. */
      float turns = cw_clampf((float)(f->t-mv->su-1)/(mv->rehit ? mv->rehit : mv->ac),0,2);
      out->yaw = (nr ? 1 : -1)*6.2831853f*turns;
    }
    if (mv->flags & FM_SUPER) out->r[HEAD][0] -= 0.1f;
    break;
  }
  default: break;
  }
}

static void quat_euler(const float r[3], t3_quat *q) {
  float sx, cx, sy, cy, sz, cz;
  cw_sincos(r[0] * 0.5f, &sx, &cx); cw_sincos(r[1] * 0.5f, &sy, &cy); cw_sincos(r[2] * 0.5f, &sz, &cz);
  t3_quat qx = { sx, 0, 0, cx }, qy = { 0, sy, 0, cy }, qz = { 0, 0, sz, cz };
  *q = t3_quat_multiply(t3_quat_multiply(qy, qx), qz);
}

/* fingers: each finger curls at its knuckle, middle joint and tip toward the palm (about the hand's front axis) and fans out
 * about the side axis; the thumb folds across. fist 1: a closed fist; 0: an open hand, relaxed and a little spread;
 * claw 1 (with an open hand): knuckles nearly straight, middle joints hooked hard, fingers spread (grabs) */
void hand_bind(t3_object *root, t3_object *fing[2][NFING]) {
  for (int h = 0; h < 2; h++) for (int k = 0; k < NFING; k++) fing[h][k] = t3_object_get_by_name(root, FING[h][k]);
}

void hand_pose(t3_object *fing[NFING], int h, float fist, float claw) {
  float sgn = h == 0 ? -1.0f : 1.0f; /* the left hand's palm faces -x */
  static const float FAN[4] = { 0.2f, 0.07f, -0.07f, -0.22f }, LAG[4] = { 0.0f, 0.04f, 0.08f, 0.14f };
  float open = 1.0f - fist, spread = open * (0.45f + 0.55f * claw);
  t3_quat q;
  for (int f = 0; f < 4; f++) {
    /* The shorter little finger reaches the heel sooner. Independent
     * end angles keep all four pads against the palm at full closure. */
    static const float CLOSED[4] = { 1.96f, 2.f, 1.94f, 1.68f };
    float k1 = 0.18f + LAG[f] + 1.35f * fist + 0.25f * claw * open;
    float k2 = (0.22f + LAG[f] * 1.5f + 1.2f * claw) * open + CLOSED[f] * fist
             + .8f*fist*open*(1-claw);
    if (fing[10+f]) {
      /* Share the curl with the last joint. The shorter distal
       * segment folds into the palm and carries the nail with it. */
      float k3 = (.86f+.6f*LAG[f])*fist + (.14f+LAG[f]+.77f*claw)*open;
      k2 -= .38f*k3;
      float r3[3] = {0,0,sgn*k3};
      quat_euler(r3,&q);
      fing[10+f]->quaternion = q;
    }
    float r1[3] = { -FAN[f] * spread + 0.04f * fist, 0, sgn * k1 }, r2[3] = { 0, 0, sgn * k2 };
    if (fing[f * 2]) { quat_euler(r1, &q); fing[f * 2]->quaternion = q; }
    if (fing[f * 2 + 1]) { quat_euler(r2, &q); fing[f * 2 + 1]->quaternion = q; }
  }
  /* Oppose from the base first. The distal joint wraps over the
   * index only after the fingers have cleared its path. */
  float cube = fist*fist*fist, fold = cube*cube;
  /* Rest the thumb beside the fingers. A grab needs the wider span. */
  float rest = open*open*(1-claw);
  /* Leave space for the bend of the index beneath the thumb. */
  float oppose = fing[10] ? .27f*fist : 0;
  float rt[3] = { -.15f+.05f*fist+.22f*fold+.25f*rest, sgn*(.17f*fist+.23f*fold-.25f*open+.25f*rest),
                  sgn*(.1f+.54f*fist+.31f*fold+.2f*claw*open+oppose) };
  float rt2[3] = { (fing[10] ? .80f : 1.04f)*fold+.48f*rest, -sgn*(fing[10] ? .05f : .28f)*fold,
                   sgn*(.15f-(fing[10] ? .75f : .70f)*fold+.4f*claw*open) };
  if (fing[8]) { quat_euler(rt, &q); fing[8]->quaternion = q; }
  if (fing[9]) { quat_euler(rt2, &q); fing[9]->quaternion = q; }
}

/* Offset the two portraits even in a mirror pairing. The eyes pick
 * up the opponent before the head follows, then return to the camera. */
static float portrait_phase(const ft_game *g, int who) {
  return (float)((g->tick + who*71u + g->f[who].def*29u) % 278u);
}

/* The result clock keeps running after the match freezes. Start with
 * a clean expression so a hit or a win pose cannot leak into the close-up. */
static float victory_face(float w[XN], int kind, float t) {
  memset(w,0,sizeof(float)*XN);
  float breath=.5f+.5f*cw_sin(.046f*t+kind);
  float settle=sm(55,101,t);
  switch (kind) {
  case 0: { /* Bolt exhales on the upward punch, then breaks into a smile. */
    float punch=sm(16,32,t)*(1-sm(39,65,t));
    w[X_BROWDOWN]=.42f*punch;
    w[X_SHOUT]=.55f*punch;
    w[X_JAWOPEN]=.66f*punch;
    w[X_SMILE]=.12f+.69f*sm(40,76,t);
    w[X_BROWUP]=.33f*settle;
    w[X_SQUINT]=.27f*punch+.09f*settle;
    break;
  }
  case 1: { /* Grit sets his jaw until both fists are up. */
    float flex=sm(9,40,t)*(1-sm(55,90,t));
    w[X_BROWDOWN]=.28f+.43f*flex;
    w[X_BROWPINCH]=.48f*flex;
    w[X_SNARL]=.46f*flex;
    w[X_SMILE]=.38f*settle;
    w[X_SQUINT]=.07f+.18f*flex;
    break;
  }
  case 2: { /* Vex lifts the brows as the palm opens. */
    float lift=sm(19,39,t)*(1-sm(47,76,t));
    w[X_BROWUP]=.18f+.68f*lift;
    w[X_SMILE]=.34f+.49f*sm(28,52,t)-.22f*settle;
    w[X_JAWOPEN]=.13f*lift;
    w[X_SQUINT]=.12f*settle;
    break;
  }
  case 3: { /* Mara lowers her lids in the bow and smiles on the return. */
    float bow=sm(10,34,t)*(1-sm(48,83,t));
    w[X_SQUINT]=.06f+.64f*bow;
    w[X_BROWDOWN]=.22f*bow;
    w[X_BROWUP]=.28f*settle;
    w[X_SMILE]=.09f+.47f*sm(64,103,t);
    break;
  }
  case TEMPO: { /* Two short laughs in time with the wrist wave. */
    float first=sm(11,21,t)*(1-sm(23,35,t));
    float second=sm(39,50,t)*(1-sm(53,68,t));
    w[X_JAWOPEN]=.49f*first+.67f*second;
    w[X_SMILE]=.54f+.4f*sm(7,26,t)-.17f*settle;
    w[X_BROWUP]=.19f+.57f*first+.34f*second;
    w[X_SQUINT]=.12f+.21f*second;
    break;
  }
  }
  w[X_BROWUP]+=.053f*breath*settle;
  w[X_SMILE]+=.046f*breath*settle;
  return .012f+.26f*w[X_JAWOPEN];
}

/* the face, from the fight: blinks; a focused squint in the guard; a snarl winding up a heavy strike and a shout as it
 * lands; gritted teeth behind a block; a wince when hit; eyes shut and the jaw slack when down; a grin when winning;
 * a confident half smile on the select and result screens. Each expression is a morph target (tools/facemesh.mjs)
 * eased toward its goal; the Jaw bone opens the mouth. The eyes follow model_look_at (the opponent, or the camera). */
static void pose_face(fighter_model *m, const ft_game *g, int who, float dt, int result_tick) {
  const ft_fighter *f = &g->f[who];
  float w[XN] = { 0 }, jaw = 0.02f;
  w[X_BROWDOWN] = 0.2f; w[X_SQUINT] = 0.15f;
  uint32_t clock = result_tick >= 0 ? (uint32_t)result_tick + 117u : g->tick;
  uint32_t ph = (clock + (uint32_t)who * 97u + (uint32_t)m->def * 31u) % 211u;
  float blink = ph < 7 ? (float)cw_sin((float)ph / 7.0f * 3.14159265f) : 0;
  switch (f->state) {
  case S_HIT: {
    float pain = sm(0,7,f->stun);
    w[X_WINCE] = pain*(1-.56f*sm(1,9,f->t));
    w[X_BROWPINCH] = .77f*pain;
    w[X_SQUINT] = .26f*pain;
    jaw = .02f+pain*(.1f+.16f*sm(0,4,f->t));
    break;
  }
  case S_AIRHIT: case S_THROWN: w[X_WINCE] = 1; w[X_BROWDOWN] = 0; w[X_SQUINT] = 0; jaw = 0.22f; break;
  case S_KD: case S_KO: w[X_KO] = 1; w[X_BROWDOWN] = 0; w[X_SQUINT] = 0; jaw = 0.3f; blink = 0; break;
  case S_GETUP: w[X_WINCE] = 0.45f; w[X_BROWDOWN] = 0.5f; jaw = 0.06f; break;
  case S_WIN: w[X_SMILE] = 1; w[X_BROWUP] = 0.45f; w[X_BROWDOWN] = 0; w[X_SQUINT] = 0.35f; w[X_JAWOPEN] = 0.4f; jaw = 0.14f; break;
  case S_BLOCK: w[X_BROWDOWN] = 0.75f; w[X_BROWPINCH] = 0.6f; w[X_SQUINT] = 0.45f; w[X_SNARL] = 0.35f; jaw = 0.02f; break;
  case S_INTRO: w[X_SMILE] = 0.45f; w[X_BROWDOWN] = 0.1f; w[X_SQUINT] = 0.3f; break;
  case S_ATTACK: {
    const ft_move *mv = &g->roster->d[f->def].mv[f->mv];
    bool big = (mv->flags & (FM_SUPER | FM_SPECIAL)) || f->mv == M_8K || f->mv == M_2K || f->mv == M_6P || f->mv == M_6K || f->mv == M_JK;
    bool hit = f->t > mv->su;
    if (m->def == TEMPO && f->mv == M_SP2 && hit) {
      w[X_SMILE] = .92f; w[X_BROWUP] = .76f; w[X_BROWDOWN] = 0; w[X_SQUINT] = .32f; jaw = .08f;
    } else if (big && hit) { w[X_SHOUT] = 1; w[X_JAWOPEN] = 0.6f; w[X_BROWDOWN] = 0.4f; jaw = 0.34f; }
    else if (big) { w[X_SNARL] = 0.85f; w[X_BROWDOWN] = 0.8f; w[X_BROWPINCH] = 0.7f; w[X_SQUINT] = 0.4f; jaw = 0.03f; }
    else { w[X_SNARL] = 0.3f; w[X_BROWDOWN] = 0.65f; w[X_BROWPINCH] = 0.4f; w[X_SQUINT] = 0.35f; jaw = hit ? 0.06f : 0.02f; }
    break;
  }
  default: break;
  }
  if (m->showcase > 0 && f->state != S_WIN) {
    jaw = 0;
    float breath = .5f + .5f * cw_sin((float)g->tick * .047f + who);
    switch (m->sp->kind) {
    case 0: w[X_SMILE] = .38f + .26f * breath; w[X_BROWUP] = .21f; break;
    case 1: w[X_BROWDOWN] = .68f; w[X_BROWPINCH] = .42f; w[X_SQUINT] = .16f + .10f * breath; break;
    case 2: w[X_SMILE] = .65f; w[X_BROWUP] = .34f; jaw = .012f * breath; break;
    case TEMPO: {
      /* A quick brow lift as he sizes up the rival, then a grin as
         his eyes return to the player. The cheeks lift with the smile. */
      float phase = portrait_phase(g,who);
      float lift = sm(158,177,phase)*(1-sm(185,205,phase));
      float grin = sm(205,231,phase)*(1-sm(245,277,phase));
      w[X_SMILE] = .22f + .18f*breath + .39f*grin;
      w[X_BROWUP] = .08f + .42f*lift;
      w[X_SQUINT] = .13f + .23f*grin;
      break;
    }
    default: w[X_BROWDOWN] = .36f; w[X_SQUINT] = .22f; w[X_SMILE] = .24f * breath; break;
    }
  }
  if (result_tick >= 0) jaw = victory_face(w,m->sp->kind,(float)result_tick);
  if (blink > w[X_BLINK]) w[X_BLINK] = blink;
  float k = 1.0f - cw_exp(-dt * 24.0f);
  for (int i = 0; i < XN; i++) {
    m->xw[i] += (w[i] - m->xw[i]) * (i == X_BLINK ? 1.0f : k); /* blinks are quick */
    if (m->face_mesh) cw_morph_set(m->face_mesh, XNAME[i], m->xw[i]);
  }
  m->jaw += (jaw - m->jaw) * k;
  if (m->jaw_bone) { t3_quat q; float r[3] = { m->jaw * 0.45f, 0, 0 }; quat_euler(r, &q); m->jaw_bone->quaternion = q; }
  /* the eyes: toward the look point in the head's frame (last frame's matrices), within what eyes can turn */
  const float *hw = m->bones[HEAD]->matrix_world.e;
  float beat = portrait_phase(g,who);
  bool selecting = m->showcase > 0 && f->state == S_IDLE && result_tick < 0;
  float glance = selecting ? sm(154,162,beat)*(1-sm(204,213,beat)) : 0;
  /* Compensate for the fast head nod in Tempo’s close-up. */
  float ke = 1-cw_exp(-dt*(m->showcase > 0 ? 72 : 18));
  for (int i=0; i<2; i++) if (m->eye[i]) {
    const float *e = m->eye[i]->matrix_world.e;
    float x = m->look.x-e[12], y = m->look.y-e[13], z = m->look.z-e[14];
    float local[3], ey = 0, ep = 0;
    /* All three axes inherit the same uniform character scale. */
    for (int j=0; j<3; j++)
      local[j] = x*hw[4*j]+y*hw[4*j+1]+z*hw[4*j+2];
    if (m->look_valid && local[2] > .01f) {
      ey = cw_clampf(atan2f(local[0],local[2]),-.55f,.55f);
      ep = cw_clampf(-atan2f(local[1],sqrtf(local[0]*local[0]+local[2]*local[2])),-.3f,.3f);
    }
    if (selecting) {
      /* The eyes lead by a few ticks. Limit their travel while the neck
       * catches up, then converge on the bridge of the other nose. */
      ey = cw_clampf(ey,-.33f,.33f);
      if (glance > 0 && m->look_valid) {
        x = m->rival.x-e[12]; y = m->rival.y-e[13]; z = m->rival.z-e[14];
        for (int j=0; j<3; j++)
          local[j] = x*hw[4*j]+y*hw[4*j+1]+z*hw[4*j+2];
        float yaw = atan2f(local[0],local[2]);
        float pitch = -atan2f(local[1],hypotf(local[0],local[2]));
        ey += (cw_clampf(yaw,-.34f,.34f)-ey)*glance;
        ep += (cw_clampf(pitch,-.3f,.3f)-ep)*glance;
      }
    }
    m->eye_yaw[i] += (ey-m->eye_yaw[i])*ke;
    m->eye_pitch[i] += (ep-m->eye_pitch[i])*ke;
    float r[3] = {m->eye_pitch[i],m->eye_yaw[i],0};
    quat_euler(r,&m->eye[i]->quaternion);
  }
}

/* The fighting surface in all three arenas is y=0. Solve from this frame's
 * eased rotations in model space, before the root's yaw. Preserve the authored
 * horizontal ankle position where reachable. During a kick only the support
 * leg plants. Offsets on the hips and the contact frames in the sim stay put. */
static void plant_feet(fighter_model *m, float elevation, bool dance, int support, bool brace, bool grip, const ft_fighter *f, const ft_move *kick_move) {
  t3_object *hips = m->bones[HIPS];
  float upright = 1 - sm(0.03f, 0.36f, fabsf(m->tilt));
  float air = sm(0, 1.65f, elevation);
  float sc = m->sp->scale;
  float grounded = sm(1.0f, 1.5f, -m->tilt) * (1 - sm(.20f, .43f, hips->position.y + elevation));
  contact_place(m->contact[2], (t3_vec3){ hips->position.x, 0.003f - elevation, hips->position.z * (upright + grounded) },
                (0.53f + air * 0.22f) * sc, (1.05f + air * 0.22f + .59f*grounded) * sc, 0.036f - 0.03f * air + .15f*grounded);
  for (int i = 0; i < 2; i++) {
    t3_object *thigh = m->bones[i ? THI_R : THI_L], *shin = m->bones[i ? SHI_R : SHI_L], *foot = m->bones[i ? FOO_R : FOO_L];
    t3_vec3 hip = t3_vec3_add(hips->position, t3_vec3_apply_quat(thigh->position, hips->quaternion));
    t3_quat upper = t3_quat_multiply(hips->quaternion, thigh->quaternion);
    t3_quat lower = t3_quat_multiply(upper, shin->quaternion);
    t3_vec3 reach = t3_vec3_add(t3_vec3_apply_quat(shin->position, upper), t3_vec3_apply_quat(foot->position, lower));
    /* The sole in make-characters is 4 mm below the rest plane. */
    float sole = 0.07f * sc + 0.004f, drop = hip.y + elevation - sole;
    float clearance = drop + reach.y;
    /* Absorb the last few centimetres of hip travel on recovery and
     * let Tempo rock over his feet without carrying them along. */
    if (f->state == S_CROUCH || f->state == S_BLOCK || f->state == S_HIT)
      reach.z -= hip.z; /* include the hip joint's travel when the pelvis pitches */
    else if (f->state == S_INTRO || f->state == S_IDLE || f->state == S_WALKF || f->state == S_WALKB)
      reach.z -= cw_clampf(hip.z, -.05f, .05f);
    float weight = m->walk;
    if (m->settling) {
      /* Finish the raised foot first. Recover the other with a short
       * step instead of dragging both soles into guard together. */
      int delay = (i == (m->lift[1] > m->lift[0])) ? 0 : 5;
      float u = sm(delay, delay+5, m->settling);
      float shift = fabsf(m->stride[i] - hip.z - reach.z);
      drop -= weight * .065f*sm(.005f,.08f,shift)*4*u*(1-u);
      weight *= 1-u;
    }
    drop -= m->lift[i] * weight;
    reach.z += (m->stride[i] - hip.z - reach.z) * weight;
    float plant = dance ? 0 : upright * (1 - sm(0.035f, 0.145f, clearance)) * (1 - sm(0, 0.08f, elevation));
    float shoe_pitch = 0;
    if (f->state == S_PREJUMP || f->state == S_LAND) {
      if (f->state == S_PREJUMP) reach.z = m->start_z[i];
      reach.z -= hip.z;
      plant = 1;
    }
    if (f->state == S_DASHF || f->state == S_DASHB) {
      /* Transfer each ankle between two fixed spots on the floor. The
       * swing starts and ends at zero world velocity. Both feet clear
       * the ground briefly, with the landing foot reaching first. */
      bool forward = f->state == S_DASHF, lead = i == (f->facing > 0);
      bool first = lead == forward;
      float u = sm(first ? 0 : 3, first ? 9 : 14, f->t);
      /* Release the first foot back to guard after the second one
       * lands if the opponent changed the final approach. */
      float target = first ? m->dash_span : m->dash_span + (m->dash_offset-m->dash_span)*sm(9,14,f->t);
      float travel = (target*u - m->dash_offset)*(1-sm(14,forward ? FT_DASH_F : FT_DASH_B,f->t));
      reach.z += (m->start_z[i]-reach.z)*(1-u);
      reach.z += (forward ? .001f : -.001f)*travel - hip.z;
      float arc = 4*u*(1-u)*m->dash_weight;
      drop -= (first ? .125f : .165f)*sc*arc;
      /* The rear shoe trails toe down. Flex the front ankle to meet
       * the mat heel first. Both return flat as the lift runs out. */
      shoe_pitch = (lead ? -.28f : first ? .34f : .49f) * arc;
      plant = 1;
    }
    if (f->state == S_ATTACK && f->def == GRIT && f->mv == M_SP2) {
      /* Rear boot catches the weight first, front boot brakes. */
      bool lead = i == (f->facing > 0);
      float u = sm(lead ? 19 : 13, lead ? 30 : 23, f->t);
      float arc = 4*u*(1-u)*m->dash_weight;
      float target = m->dash_span + (m->dash_offset-m->dash_span)*sm(29,35,f->t);
      reach.z += (m->start_z[i]-reach.z)*(1-u) + .001f*(target*u-m->dash_offset) - hip.z;
      drop -= .17f*arc;
      shoe_pitch = (lead ? -.22f : .4f)*arc;
      plant = 1;
    }
    if (f->state == S_ATTACK && f->def == VEX && f->mv == M_SUPER) {
      /* Two short shuffles. Alternate support and measure travel
       * from the body, so a cornered opponent shortens the steps. */
      bool lead = i == (f->facing > 0);
      float a = lead ? sm(5,12,f->t) : sm(10,18,f->t);
      float b = lead ? sm(17,24,f->t) : sm(21,31,f->t);
      float arc = 4*(a*(1-a)+b*(1-b))*m->dash_weight;
      float travel = .5f*(a+b)*m->dash_span - m->dash_offset;
      reach.z += (m->start_z[i]-reach.z)*(1-a) - hip.z + .001f*travel*(1-sm(30,38,f->t));
      drop -= .095f*arc;
      shoe_pitch = (lead ? -.18f : .28f)*arc;
      plant = 1;
    }
    if (f->state == S_ATTACK && f->def == VEX && f->mv == M_SP3 && f->t < 9) {
      /* The move travels from tick one. Roll off the back toe
       * before the front foot leaves its takeoff spot. */
      bool lead = i == (f->facing > 0);
      float u = sm(lead ? 5 : 3,9,f->t);
      float anchor = m->start_z[i] - .001f*m->dash_offset - hip.z;
      reach.z += (1-u)*(anchor-reach.z);
      drop -= (lead ? .48f : .32f)*u;
      shoe_pitch = lead ? -.15f*u : .48f*u;
      plant = 1-u;
    }
    if (f->state == S_ATTACK && f->def == VEX && f->mv == M_SP3 && f->t >= 22) {
      /* Catch on the rear foot, then flex both knees over fixed
       * ankles as the hips descend. Ease into IK while still aloft. */
      bool lead = i == (f->facing > 0);
      float u = sm(22,lead ? 26 : 24,f->t);
      reach.z += u*((lead ? .166f : -.272f)*sc - hip.z - reach.z);
      drop -= (lead ? .48f : .27f)*(1-u);
      plant = u;
    }
    if (f->state == S_HIT) {
      /* Catch the push on the rear leg. Keep the lead toe behind until
       * that heel lands, then draw it in. Use actual travel so a wall
       * or a shortened combo cannot send a boot through the corner. */
      bool lead = i == (f->facing > 0);
      float travel = cw_clampf((m->step_origin-f->x)*f->facing*.001f,0,.21f);
      float phase = f->t / cw_clampf(f->t + f->stun,1,10);
      float u = lead ? sm(.4f,1,phase) : sm(0,.4f,phase);
      float arc = 4*u*(1-u)*sm(0,.074f,travel);
      if (lead) reach.z += travel*(1-u);
      drop -= (lead ? .047f : .062f)*arc;
      shoe_pitch = (lead ? .21f : -.18f)*arc;
      plant = 1;
    }
    if (grip) {
      reach.z = (i == (f->facing>0) ? .166f : -.272f)*sc-hip.z;
      plant = 1;
    }
    if (i == support || brace) {
      /* Stance legs keep their anchors as the hips drive forward.
       * Both feet support the headbutt and projectile releases. */
      reach.z -= m->root_off[2];
      plant = 1;
    }
    if (support >= 0 && (f->mv == M_5K || f->mv == M_8K)) {
      /* Rotate over the planted heel. Hold the other ankle at its
       * mark until lift-off and bring it home as the knee unfolds. */
      float stride = m->guard_z[i] - m->start_z[i];
      float step = sm(0, 5, f->t);
      float anchor = m->start_z[i] + stride*step - hip.z;
      if (i == support) {
        reach.z = anchor;
        /* Finish the short gather step before driving off the mat. */
        drop -= .05f*sm(.005f,.09f,fabsf(stride))*4*step*(1-step);
      } else reach.z += (anchor-reach.z)*plant;
    }
    if (kick_move && f->mv == M_6K) {
      float u = (float)f->t/kick_move->su, r = (float)(f->t-kick_move->su-kick_move->ac)/kick_move->rc;
      float origin = m->start_z[i] - .001f*m->dash_offset;
      if (i == (f->facing > 0)) {
        /* Release the takeoff ankle into the authored knee or kick.
         * Restore the guard anchor while the foot is still in the air. */
        float release = sm(.47f,.74f,u), land = sm(.36f,.76f,r);
        reach.z = origin*(1-release) + reach.z*release - hip.z;
        drop -= .19f*release*(1-sm(.5f,.86f,r));
        plant = 1-release+land;
      } else {
        float step = sm(0,.52f,u);
        float arc = 4*step*(1-step);
        float hop = (f->def == VEX || f->def == MARA) ? sm(.62f,.98f,u)*(1-sm(0,.4f,r)) : 0;
        float target = reach.z + .001f*(m->dash_span-m->dash_offset)*(1-sm(1,1.2f,u));
        reach.z = origin + step*(target-origin) - hip.z - .14f*hop;
        drop -= sc*((f->def == TEMPO ? .17f : .105f)*arc + .43f*hop);
        shoe_pitch = .24f*arc + .61f*hop;
        plant = 1;
      }
    }
    if (kick_move && f->mv == M_2K && i != support) {
      const ft_move *sweep = kick_move;
      float u = (float)f->t/sweep->su, r = (float)(f->t-sweep->su-sweep->ac)/sweep->rc;
      float extend = sm(.38f,1,u)*(1-sm(0,.48f,r));
      float lift = sm(.08f,.5f,u)*(1-sm(.35f,.64f,r));
      float target = (f->def == MARA ? 1.18f : 1.1f)*sc;
      reach.z += (target-reach.z)*extend - hip.z;
      float height = f->def == GRIT && r <= 0 ? .25f : .12f;
      drop -= sc*lift*(height+(.09f-height)*extend);
      shoe_pitch = -(f->def == TEMPO ? .32f : .14f)*extend;
      plant = 1;
    }
    if (dance) {
      /* Tempo's authored floor poses have their own heel/toe pivots.
       * Catch the return to guard before the shoe pitches through the
       * mat. Let go as the leg folds under the inverted torso. */
      bool lead = i == (f->facing > 0);
      float height = hip.y + elevation + reach.y;
      float lift = fmaxf(0, height-sole);
      if (f->mv == M_SP1 && !lead) {
        // Rise onto the ball of the rear shoe as the hips drive up.
        shoe_pitch = 1.06f*sm(0,.19f,lift);
        plant = 1;
      } else if (f->mv == M_SP2 || f->mv == M_SP3) {
        // Preserve the fully extended split and its inverted trailing foot.
        plant = sm(.32f,.54f,hip.y);
        if (lead) shoe_pitch = -.45f*sm(.005f,.065f,lift);
        else shoe_pitch = .97f*sm(.015f,.195f,lift);
      } else {
        plant = 1-sm(.11f,.19f,height);
      }
      if (shoe_pitch != 0) {
        // The bevel becomes the lowest point as weight rolls off the tread.
        float sn, cs;
        cw_sincos(shoe_pitch,&sn,&cs);
        float patch = (lead ? -.083f : .198f)*1.14f*sn + sole*cs;
        float tip = (lead ? -.104f : .232f)*1.14f*sn + (sole-(lead ? .009f : .010f))*cs;
        lift = fmaxf(lift,fmaxf(patch,tip)-sole);
      }
      drop -= lift;
    }
    if (plant > 0 && drop > 0.04f) {
      /* The two bones are equal in length. The bend axis is local X;
       * rotate the plane of flexion outwards for the stance width. */
      float span = -shin->position.y - foot->position.y;
      float across = cw_atan2(reach.x, drop);
      float down = sqrtf(reach.x * reach.x + drop * drop);
      float max_z = sqrtf(fmaxf(0, span * span - down * down));
      float z = cw_clampf(reach.z, -max_z, max_z);
      float half = cw_acos(sqrtf(down * down + z * z) / span);
      float pitch = -cw_atan2(z, down) - half;
      t3_quat roll = t3_quat_from_axis_angle((t3_vec3){ 0, 0, 1 }, across);
      t3_quat bend = t3_quat_from_axis_angle((t3_vec3){ 1, 0, 0 }, pitch);
      t3_quat knee = t3_quat_from_axis_angle((t3_vec3){ 1, 0, 0 }, 2 * half);
      t3_quat up = t3_quat_multiply(roll, bend), low = t3_quat_multiply(up, knee);
      t3_quat q = hips->quaternion;
      t3_quat local = t3_quat_multiply((t3_quat){ -q.x, -q.y, -q.z, q.w }, up);
      thigh->quaternion = t3_quat_slerp(thigh->quaternion, local, plant);
      shin->quaternion = t3_quat_slerp(shin->quaternion, knee, plant);
      t3_quat shoe = { -low.x, -low.y, -low.z, low.w };
      if (shoe_pitch != 0) shoe = t3_quat_multiply(shoe, t3_quat_from_axis_angle((t3_vec3){ 1, 0, 0 }, shoe_pitch));
      foot->quaternion = t3_quat_slerp(foot->quaternion, shoe, plant);
      upper = t3_quat_multiply(hips->quaternion, thigh->quaternion);
      lower = t3_quat_multiply(upper, shin->quaternion);
      reach = t3_vec3_add(t3_vec3_apply_quat(shin->position, upper), t3_vec3_apply_quat(foot->position, lower));
    }
    t3_vec3 ankle = t3_vec3_add(hip, reach);
    m->ankle_z[i] = ankle.z;
    /* Project the actual sole into the mat plane. The loaded end carries
     * the contact through heel strike, toe-off and Tempo's split. */
    t3_quat shoe_q = t3_quat_multiply(lower, foot->quaternion);
    float length = f->def == TEMPO ? 1.14f : 1.12f;
    t3_vec3 heel = t3_vec3_add(ankle,t3_vec3_apply_quat((t3_vec3){0,-sole,-.083f*length},shoe_q));
    t3_vec3 toe = t3_vec3_add(ankle,t3_vec3_apply_quat((t3_vec3){0,-sole,.198f*length},shoe_q));
    float h = sm(0, .31f, fminf(heel.y,toe.y)+elevation);
    float roll_off = sm(0,.16f,fabsf(heel.y-toe.y));
    float t = .5f + (heel.y > toe.y ? .42f : -.42f)*roll_off;
    float dx = toe.x-heel.x, dz = toe.z-heel.z;
    t3_mesh *shade = m->contact[i];
    contact_place(shade, (t3_vec3){heel.x+t*dx, .004f-elevation, heel.z+t*dz},
                  .145f+.12f*h, .31f-.17f*roll_off+.09f*h, .119f*(1-h));
    if (shade->base.visible) {
      float yaw = dx*dx + dz*dz > 1e-6f ? cw_atan2(dx,dz) : 0;
      shade->base.quaternion = t3_quat_from_axis_angle((t3_vec3){0,1,0},yaw);
      shade->base.matrix_world_needs_update = true;
    }
  }
}

/* Aim the wrist just short of the surface. At close range the elbow
 * folds out instead of the hand travelling through the other torso.
 * Blend out on recovery even when the blow misses. */
static void punch_contact(fighter_model *m, const ft_game *g, int who) {
  const ft_fighter *f = &g->f[who], *other = &g->f[1-who];
  const ft_move *mv = &g->roster->d[f->def].mv[f->mv];
  float weight = sm(mv->su-2,mv->su+1,f->t)*(1-sm(mv->su+mv->ac,mv->su+mv->ac+4,f->t));
  if (weight <= 0) return;
  bool high = f->mv == M_8P, low = f->mv == M_2P;
  bool right = (f->facing>0) != high;
  float side = right ? -1 : 1;
  cw_pose *p = &m->grip;
  if (!p->count && !cw_pose_bind(p,m->root)) return;
  int hand = cw_pose_find(p,right ? "HandR" : "HandL");
  if (hand < 0 || p->parent[hand] < 0) return;
  int elbow = p->parent[hand], upper = p->parent[elbow];
  if (upper < 0) return;
  float gap = (other->x-f->x)*f->facing*.001f;
  float reach = cw_clampf(gap-.14f, .435f, mv->hit.x1*.001f-.12f);
  float y = low ? .304f : high ? 1.44f : f->def == GRIT ? 1.035f : 1.15f;
  bool hook = high && (f->def == VEX || f->def == MARA);
  cw_ik2_opts opt = CW_IK2_OPTS_DEFAULT;
  opt.weight = weight;
  opt.use_pole = true;
  opt.pole = (t3_vec3){ side*(hook ? .76f : .41f), hook ? 1.48f : low ? .46f : .74f, .16f };
  cw_pose_capture(p);
  cw_ik_two_bone(p,upper,elbow,hand,(t3_vec3){side*(low ? .195f : .074f),y,reach},&opt);
  cw_pose_flush(p);
}

/* Sample both rigs after posing, so the grip follows the other
 * fighter's ribs in the same frame regardless of seat or stature. */
void model_grip(fighter_model *a, fighter_model *b, const ft_game *g, int who) {
  const ft_fighter *att = &g->f[who], *def = &g->f[1-who];
  const ft_move *mv = ft_cur_move(g,who);
  if (!a || !b || !mv || !(mv->flags & FM_THROW) || def->state != S_THROWN) return;
  cw_pose *p = &a->grip, *other = &b->grip;
  if ((!p->count && !cw_pose_bind(p,a->root)) || (!other->count && !cw_pose_bind(other,b->root))) return;
  cw_pose_capture(p);
  cw_pose_capture(other);
  t3_vec3 ribs = cw_pose_model_position(other,cw_pose_find(other,"Chest"));
  float gap = (def->x-att->x)*att->facing*.001f;
  float width = .17f*b->sp->bulk;
  for (int i=0; i<2; i++) {
    float side = i ? -1 : 1;
    int hand = cw_pose_find(p,i ? "HandR" : "HandL");
    if (hand < 0 || p->parent[hand] < 0) continue;
    int elbow = p->parent[hand], upper = p->parent[elbow];
    if (upper < 0) continue;
    cw_ik2_opts opt = CW_IK2_OPTS_DEFAULT;
    opt.weight = 1-sm(10,14,def->t);
    opt.use_pole = true;
    opt.pole = (t3_vec3){ side*.53f,.72f,.16f };
    t3_vec3 target = { side*width-ribs.x,ribs.y-.055f+side*.055f,gap-ribs.z-.085f };
    cw_ik_two_bone(p,upper,elbow,hand,target,&opt);
  }
  cw_pose_flush(p);
}

/* The fight clock has stopped. Play the close-up on the panel clock,
 * then settle into a breathing hold while the players choose a rematch. */
static void victory(pose *p, const spec *s, int nr, float t) {
  float side = nr ? 1 : -1;
  float breath = cw_sin(.046f*t + s->kind);
  float wind = sm(0,18,t)*(1-sm(20,42,t));
  float hit = sm(19,34,t)*(1-sm(48,81,t));
  float turn = sm(2,38,t);
  int wrist = nr ? HAND_R : HAND_L;
  leg(p,1,nr,.19f,.22f,.22f);
  leg(p,0,nr,.05f,.21f,.19f);
  p->off[1] = -.034f-.042f*wind+.009f*breath;
  p->yaw = -.26f*side*turn;
  p->r[SPINE][1] = side*(.18f-.15f*turn);
  p->r[CHEST][1] = side*(.12f+.16f*wind);
  p->r[SPINE][0] = .05f+.19f*wind-.08f*hit;
  p->r[CHEST][0] = .026f*breath;
  p->r[HEAD][1] = -side*(.28f+.15f*wind);
  p->r[HEAD][0] = .06f+.13f*wind-.038f*breath;
  p->r[HEAD][2] = side*.052f*cw_sin(.038f*t-.6f);
  switch (s->kind) {
  case 0: /* Bolt draws the fist in, then punches the air. */
    arm(p,1,nr,.83f+1.17f*hit,.51f+.17f*hit,1.94f-1.18f*hit,.12f);
    arm(p,0,nr,.57f-.39f*hit,.38f,1.63f+.13f*breath,-.26f);
    p->r[CHEST][1] -= side*.28f*hit;
    hands(p,1);
    break;
  case 1: /* Grit opens his chest and flexes both arms. */
    for (int i=0; i<2; i++) {
      float flex = sm(17+i*6,38+i*6,t);
      arm(p,i,nr,.65f+.63f*flex,.44f+.85f*flex,1.68f+.48f*flex+.07f*breath,.23f);
    }
    p->r[CHEST][0] -= .13f*turn;
    p->r[HEAD][0] += .14f*turn;
    hands(p,1);
    break;
  case 2: /* Vex opens a palm toward the crowd, turning the wrist last. */
    arm(p,1,nr,1.02f+.53f*hit,.31f+.61f*turn,1.38f-1.21f*hit,.32f);
    arm(p,0,nr,.34f,.47f,1.27f+.17f*breath,-.34f);
    p->r[wrist][0] = -.43f*sm(29,42,t);
    p->r[wrist][1] = side*(.69f*sm(36,60,t)-.4f);
    hand(p,1,nr,1-.92f*sm(26,38,t));
    break;
  case 3: { /* Mara bows, then raises her chin after the shoulders. */
    float bow = sm(6,36,t)*(1-sm(49,91,t));
    p->r[SPINE][0] = .05f+.44f*bow;
    p->r[HEAD][0] += .24f*sm(2,27,t)*(1-sm(54,98,t));
    arm(p,1,nr,.72f-.20f*bow,.21f,1.53f+.38f*bow,-.42f);
    arm(p,0,nr,.19f,.34f+.19f*bow,.47f+.08f*breath,.03f);
    hands(p,.12f);
    break;
  }
  case TEMPO: { /* A wrist wave travels from one arm to the other. */
    float beat = .108f*t;
    for (int i=0; i<2; i++) {
      float phase = beat-2.38f*i, wave = cw_sin(phase);
      arm(p,i,nr,1.02f+.52f*wave,.59f+.22f*hit,1.15f+.38f*cw_sin(phase+.73f),.12f);
      p->r[i==nr ? HAND_R : HAND_L][0] = .76f*cw_sin(phase+1.37f);
    }
    p->r[CHEST][2] = .13f*cw_sin(beat-.58f);
    p->r[HEAD][0] += .11f*cw_sin(beat*2);
    hands(p,.09f);
    break;
  }
  }
}

/* A short challenge to the player between glances. Leave time to settle
 * into guard before turning to the rival. Both seats share the movement,
 * offset by portrait_phase so a mirror pairing has a call and response. */
static float portrait_gesture(pose *p, int kind, int nr, float beat) {
  float show = sm(20,49,beat)*(1-sm(112,145,beat));
  if (show <= 0) return 0;
  pose q = *p;
  float side = nr ? -1 : 1;
  int wrist = nr ? HAND_L : HAND_R;
  float first = sm(47,59,beat)*(1-sm(62,78,beat));
  float second = sm(78,90,beat)*(1-sm(94,112,beat));
  float pulse = first+second;
  switch (kind) {
  case BOLT: { /* Bolt feints with his lead, then rolls the other shoulder. */
    arm(&q,1,nr,.89f+.55f*first,.39f,1.91f-1.23f*first,.06f);
    arm(&q,0,nr,.69f+.38f*second,.42f,2.24f-.72f*second,-.14f);
    q.r[CHEST][1] += side*.14f*(second-first);
    hands(&q,.98f);
    break;
  }
  case GRIT: /* Grit draws both elbows wide and tightens his grip. */
    for(int i=0;i<2;i++) arm(&q,i,nr,1.07f+.21f*first,1.08f,2.14f+.16f*second,.13f);
    hands(&q,.48f+.51f*sm(42,64,beat));
    break;
  case VEX: /* Vex flashes two fingers and cocks the wrist. */
    arm(&q,0,nr,.96f,.65f,2.04f,-.32f);
    arm(&q,1,nr,.36f,.34f,1.5f,-.17f);
    q.r[wrist][2] = -side*(.1f+.34f*second);
    hand(&q,0,nr,.92f);
    break;
  case TEMPO: /* Hit the high beat with one finger and drop the other arm. */
    arm(&q,0,nr,1.16f+.12f*pulse,.68f,1.94f,-.24f);
    arm(&q,1,nr,.25f,.68f-.25f*pulse,1.18f,-.34f);
    q.r[wrist][0] = -.13f;
    q.r[wrist][2] = -side*(.36f-.37f*pulse);
    hand(&q,0,nr,.93f);
    break;
  default: /* Mara beckons twice, gathering the fingertips into the palm. */
    arm(&q,0,nr,.93f,.49f,1.56f+.25f*pulse,-.41f);
    arm(&q,1,nr,.32f,.47f,1.25f,-.23f);
    q.r[wrist][0] = -.16f-.39f*pulse;
    q.r[wrist][1] = -side*1.14f;
    hand(&q,0,nr,.04f+.53f*pulse);
    q.claw[!nr] = .63f*pulse;
    break;
  }
  blend(p,p,&q,show);
  return show;
}

/* Release the index (and middle finger for Vex) a beat after the hand
 * starts rising. Keep the remaining digits wrapped around the palm. */
static void portrait_fingers(t3_object **fing, int hand_index, int count, float amount) {
  for(int f=0;f<count;f++) {
    float s=hand_index ? 1 : -1;
    float r[3] = {count==1 ? 0 : f ? .17f : -.16f,0,s*.045f};
    t3_quat straight;
    quat_euler(r,&straight);
    int joint[]={2*f,2*f+1,10+f};
    for(int i=0;i<3;i++) {
      t3_object *part=fing[joint[i]];
      if (part) part->quaternion=t3_quat_slerp(part->quaternion,straight,amount);
      straight=(t3_quat){0,0,0,1};
    }
  }
}

void model_pose(fighter_model *m, const ft_game *g, int who, float dt, int result_tick) {
  if (!m) return;
  const ft_fighter *f = &g->f[who];
  pose p;
  float gesture = 0;
  step_motion(m, g, who);
  if (result_tick >= 0) {
    memset(&p,0,sizeof p);
    victory(&p,m->sp,f->facing > 0,(float)result_tick);
  } else pose_for(m, g, who, &p);
  if (result_tick < 0 && m->showcase > 0 && (f->state == S_IDLE || f->state == S_INTRO)) { /* portraits: fists at chest height, the face clear of them */
    int nr = f->facing > 0;
    float t = .046f * (float)g->tick + who * 1.7f;
    float lift = cw_sin(t), follow = cw_sin(t - .86f);
    p.r[nr ? FAR_R : FAR_L][1] *= .28f;
    p.r[CHEST][2] *= .3f;
    /* Let the shoulders follow the glance and divide the rest between neck and skull. */
    float side = nr ? 1 : -1;
    float beat = portrait_phase(g, who);
    float glance = sm(158,188,beat) * (1-sm(207,240,beat));
    float turn = side * (.38f - .94f*glance);
    p.r[CHEST][1] += side*.20f*glance;
    p.r[NECK][1] -= .58f*turn;
    p.r[HEAD][1] -= .42f*turn;
    p.r[NECK][0] += .053f;
    p.r[HEAD][0] -= .059f + .035f*glance;
    p.r[HEAD][2] += (nr ? 1 : -1) * .05f * follow;
    switch (m->sp->kind) {
    case 0: /* Bolt rolls his lead shoulder and keeps the rear fist high. */
      arm(&p, 1, nr, .91f + .08f * lift, .26f, 1.58f, .08f);
      arm(&p, 0, nr, .76f + .06f * follow, .34f, 2.02f, -.15f);
      break;
    case 1: /* Grit opens and closes his grip. */
      arm(&p, 1, nr, 1.02f + .08f * lift, .41f, 1.64f, -.18f);
      arm(&p, 0, nr, .66f + .05f * follow, .51f, 1.65f, -.20f);
      hands(&p, .43f + .28f * follow);
      break;
    case 2: /* Vex leans under a raised glove. */
      arm(&p, 1, nr, .56f + .13f * lift, .5f, 1.61f, .1f);
      arm(&p, 0, nr, .96f + .06f * follow, .32f, 1.94f, -.18f);
      break;
    case TEMPO:
      /* Keep the beat in the torso while he holds eye contact. */
      p.r[HEAD][0] -= .075f*glance*cw_sin(g->tick*.20943952f-.42f);
      p.r[HEAD][0] += nr ? .056f : .145f;
      arm(&p, 1, nr, .97f + .11f*lift, .47f, 1.34f, .03f);
      arm(&p, 0, nr, .61f, .5f + .19f*follow, 1.93f, -.2f);
      p.r[nr ? HAND_R : HAND_L][0] = -.46f + .33f*follow;
      hands(&p, .32f);
      break;
    default: /* Mara leads with an open hand. */
      arm(&p, 1, nr, 1.05f + .06f * lift, .34f, 1.17f, -.08f);
      arm(&p, 0, nr, .55f + .08f * follow, .38f, 1.82f, -.08f);
      p.r[nr ? HAND_R : HAND_L][0] = -.29f;
      hand(&p, 1, nr, .28f + .06f * follow);
      break;
    }
    gesture = portrait_gesture(&p,m->sp->kind,nr,beat);
  }
  /* joints ease toward the target (about 3 ticks), so state changes read as motion, not snaps */
  float k = m->inited ? 1.0f - cw_exp(-dt * 28.0f) : 1.0f;
  if (f->state == S_ATTACK) k = 1.0f - cw_exp(-dt * 60.0f);
  bool dance = m->def == TEMPO && f->state == S_ATTACK && f->mv >= M_SP1;
  if (f->state == S_AIRHIT && f->vy < 0) k = 1 - cw_exp(-dt * 63);
  if (dance || f->state == S_GETUP || f->state == S_KD) k = 1; /* These poses already blend into and out of their floor contacts. */
  if (f->state == S_ATTACK && f->t > g->roster->d[f->def].mv[f->mv].su) k = 1.0f; /* active frames: the limb is where the hitbox is, no easing lag */
  for (int j = 0; j < JN; j++) for (int c = 0; c < 3; c++) m->cur[j][c] += (p.r[j][c] - m->cur[j][c]) * k;
  for (int c = 0; c < 3; c++) m->root_off[c] += (p.off[c] - m->root_off[c]) * k;
  for (int h = 0; h < 2; h++) { float kf = m->inited ? 1.0f - cw_exp(-dt * 30.0f) : 1.0f; m->fist[h] += (p.fist[h] - m->fist[h]) * kf; m->claw[h] += (p.claw[h] - m->claw[h]) * kf; }
  if (f->state == S_DASHF || f->state == S_DASHB || m->settling >= 10) m->walk = 0;
  else if (m->walking) m->walk = 1;
  else if (!m->settling) m->walk *= 1-k;
  m->yaw = p.yaw;
  m->tilt += (p.tilt - m->tilt) * k;
  bool first = !m->inited;
  m->inited = true;
  for (int j = 0; j < JN; j++) {
    t3_quat q;
    quat_euler(m->cur[j], &q);
    m->bones[j]->quaternion = q;
  }
  /* The shoulder girdle moves with the humerus. Use the eased angle
   * so the clavicle also settles as the hand returns to guard. */
  for (int side = 0; side < 2; side++) {
    int j = side ? UAR_R : UAR_L;
    float up = sm(.55f, 2.25f, -m->cur[j][0]);
    float reach = up * (1 - sm(.6f, 1.9f, -m->cur[side ? FAR_R : FAR_L][0]));
    t3_vec3 pos = m->shoulder_rest[side];
    pos.y += .026f * up;
    pos.z += .033f * reach;
    pos.x *= 1 - .042f * reach;
    m->bones[j]->position = pos;
    if (m->deltoid[side]) {
      /* Partial humerus rotation carries the cap over the socket
       * without collapsing it into the chest during a double flex. */
      t3_object *cap = m->deltoid[side];
      cap->position = pos;
      t3_vec3 arm = t3_vec3_apply_quat((t3_vec3){0,-1,0}, m->bones[j]->quaternion);
      float lift = sm(-.92f, .06f, arm.y);
      /* When the elbow opens sideways the lateral head lengthens
       * along the arm. Keep the correction off forward reaches. */
      float spread = sm(.42f, .96f, fabsf(arm.x)) * lift;
      cap->position.x *= 1 - .10f * lift + .34f * spread;
      cap->position.z += .027f * arm.z;
      cap->position.y += .027f * spread;
      cap->scale = (t3_vec3){1 - .22f * spread, 1 + .15f * spread, 1 - .34f * spread};
      cap->quaternion = t3_quat_slerp((t3_quat){0,0,0,1}, m->bones[j]->quaternion, .44f);
    }
  }
  for (int h = 0; h < 2; h++) hand_pose(m->fing[h], h, m->fist[h], m->claw[h]);
  if (gesture > 0 && (m->def==VEX || m->def==TEMPO)) {
    int rear = f->facing < 0;
    portrait_fingers(m->fing[rear],rear,m->def==VEX ? 2 : 1,sm(.35f,.94f,gesture));
  }
  pose_face(m, g, who, dt, result_tick);
  /* hips carry the body's offset and lean (the knockdown pitch) */
  float sc = m->sp->scale;
  m->bones[HIPS]->position = (t3_vec3){ m->hips_rest.x + m->root_off[0], m->hips_rest.y + m->root_off[1] * sc, m->hips_rest.z + m->root_off[2] };
  t3_quat hq, tq;
  quat_euler(m->cur[HIPS], &hq);
  float tr[3] = { m->tilt, 0, 0 };
  quat_euler(tr, &tq);
  m->bones[HIPS]->quaternion = t3_quat_multiply(tq, hq);
  /* the root: world position, facing, and a spin for the kick */
  float face = f->facing > 0 ? 1.5707963f : -1.5707963f;
  float yaw[3] = { 0, face + m->yaw - (f->facing > 0 ? 1.0f : -1.0f) * m->showcase, 0 };
  t3_quat yq;
  quat_euler(yaw, &yq);
  t3_vec3 pos = { (float)f->x / 1000.0f, (float)f->y / 1000.0f, 0 };
  bool kick = f->state == S_ATTACK && (f->mv == M_5K || f->mv == M_8K || f->mv == M_2K);
  bool punch = f->state == S_ATTACK && f->mv <= M_2P;
  if (punch) punch_contact(m,g,who);
  bool brace = f->state == S_ATTACK && (punch || (f->def == GRIT && f->mv == M_SP3) ||
      (g->roster->d[f->def].mv[f->mv].flags & FM_PROJ));
  bool grip = f->state == S_ATTACK && (g->roster->d[f->def].mv[f->mv].flags & FM_THROW);
  const ft_move *kick_move = f->state == S_ATTACK && (f->mv == M_2K || f->mv == M_6K) ? &g->roster->d[f->def].mv[f->mv] : NULL;
  plant_feet(m, pos.y, dance, kick ? (f->facing < 0) : -1, brace, grip, f, kick_move);
  cw_node3d_set_quaternion(m->node, yq);
  cw_node3d_set_position(m->node, pos);
  /* the belly: a hit jolts it away from the attacker, then it follows the pose (hair and coat: model_springs) */
  if (first) sb_reset(&m->springs);
  bool hurt = f->state == S_HIT || f->state == S_AIRHIT;
  if (hurt && (m->last_state != f->state || f->stun > m->last_stun)) {
    float away = (float)(g->f[1 - who].x < f->x ? 1 : -1);
    sb_jolt(&m->springs, away * 2.2f, 0.6f, 0);
  }
  m->last_state = f->state;
  m->last_stun = f->stun;
  sb_step(&m->springs, pos, face + m->yaw, dt);
  if (cw_node_valid(m->skirt)) { /* plumb while the hips stand, along the legs as the body goes down (knockdowns, sweeps) */
    const t3_mat4 *hw = &m->bones[HIPS]->matrix_world;
    float sy = sqrtf(hw->e[4] * hw->e[4] + hw->e[5] * hw->e[5] + hw->e[6] * hw->e[6]);
    float up = sy > 1e-6f ? hw->e[5] / sy : 1, hang = cw_clampf((up - 0.55f) / 0.3f, 0, 1);
    hang = hang * hang * (3 - 2 * hang);
    hang *= 1-sm(.02f,.38f,m->cur[HIPS][0]);
    if (fabsf(hang - m->hang) > 0.01f || (hang != m->hang && (hang == 0 || hang == 1))) { cw_node_set(m->skirt, "skirt_hang", cw_val_float(hang)); m->hang = hang; }
  }
}
