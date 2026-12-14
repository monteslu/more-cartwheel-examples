/* Item meshes for the enhancement phase: the herring as a lens-shaped body
 * wearing the original sprite (volume, sun lighting and a shadow, while the
 * fish still looks like Tux Racer's), and a subdivided card for the flags so
 * the "flag" shading part can ripple the pennant. Both 1 x 1 in XY with the
 * base at y = 0, as the plain item card (course_objects.c), so the same
 * instance matrices place them. The engine's textures keep their rows as
 * loaded (no flipY): v = 1 - y. */
#include "game.h"

#include <math.h>
#include <stdlib.h>
#include <string.h>

typedef struct mesh_build { float *p, *n, *uv; uint32_t *ix; int v, i, vcap, icap; } mesh_build;
static int vert(mesh_build *b, t3_vec3 p, t3_vec3 n, float u, float v) {
  if (b->v == b->vcap) { b->vcap = b->vcap ? b->vcap * 2 : 256; b->p = realloc(b->p, (size_t)b->vcap * 12); b->n = realloc(b->n, (size_t)b->vcap * 12); b->uv = realloc(b->uv, (size_t)b->vcap * 8); }
  b->p[b->v * 3] = p.x, b->p[b->v * 3 + 1] = p.y, b->p[b->v * 3 + 2] = p.z;
  b->n[b->v * 3] = n.x, b->n[b->v * 3 + 1] = n.y, b->n[b->v * 3 + 2] = n.z;
  b->uv[b->v * 2] = u, b->uv[b->v * 2 + 1] = v;
  return b->v++;
}
static void tri(mesh_build *b, int a, int c, int d) {
  if (b->i + 3 > b->icap) { b->icap = b->icap ? b->icap * 2 : 768; b->ix = realloc(b->ix, (size_t)b->icap * 4); }
  b->ix[b->i++] = (uint32_t)a, b->ix[b->i++] = (uint32_t)c, b->ix[b->i++] = (uint32_t)d;
}
static t3_geometry *finish(mesh_build *b) {
  t3_geometry *g = t3_geometry_new();
  t3_attribute *ap = t3_attribute_new(T3_FLOAT32, b->p, b->v, 3), *an = t3_attribute_new(T3_FLOAT32, b->n, b->v, 3),
               *au = t3_attribute_new(T3_FLOAT32, b->uv, b->v, 2), *ai = t3_attribute_new(T3_UINT32, b->ix, b->i, 1);
  t3_geometry_set_attribute(g, T3_ATTR_POSITION, ap);
  t3_geometry_set_attribute(g, T3_ATTR_NORMAL, an);
  t3_geometry_set_attribute(g, T3_ATTR_UV, au);
  t3_geometry_set_index(g, ai);
  t3_release(ap), t3_release(an), t3_release(au), t3_release(ai);
  free(b->p), free(b->n), free(b->uv), free(b->ix);
  memset(b, 0, sizeof *b);
  return g;
}

static float smoothstep_f(float a, float b, float x) { float t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
static int vertc(mesh_build *b, t3_vec3 p, t3_vec3 n, float u, float v, float *col, float r, float g, float bl) {
  int i = vert(b, p, n, u, v);
  col[i * 3] = r, col[i * 3 + 1] = g, col[i * 3 + 2] = bl;
  return i;
}
static t3_geometry *finish_colored(mesh_build *b, float *col) {
  int nv = b->v;
  t3_geometry *g = finish(b);
  t3_attribute *ac = t3_attribute_new(T3_FLOAT32, col, nv, 3);
  t3_geometry_set_attribute(g, T3_ATTR_COLOR, ac);
  t3_release(ac);
  free(col);
  return g;
}

/* the herring: a swept body (fat in the middle, pointed at the snout, a stalk into a forked tail), a
 * dorsal fin and the tail fin, coloured per vertex: gold, an orange back, the eye a dark spot. Nose at +x, centred on y 0.5 of the unit card it replaces; about 0.9 long. */
t3_geometry *item_mesh_fish(void) {
  enum { NT = 26, NA = 14 };
  mesh_build b = { 0 };
  float *col = malloc(sizeof(float) * 3 * 4096);
  int id[NT + 1][NA];
  for (int i = 0; i <= NT; i++) {
    float t = (float)i / NT;                      /* 0 tail stalk .. 1 snout */
    float x = -0.38f + t * 0.84f;
    float prof = sinf(t * 3.14159265f);
    float r = 0.012f + 0.16f * powf(prof, 0.75f) * (t < 0.2f ? 0.55f + 2.25f * t : 1); /* the stalk stays thin */
    for (int a = 0; a < NA; a++) {
      float ang = (float)a / NA * 6.2831853f;
      float cy = cosf(ang), sz = sinf(ang);
      float ry = r * 1.35f * (cy > 0 ? 1.0f : 1.15f), rz = r * 0.62f; /* taller than wide, a fuller belly */
      t3_vec3 p = { x, 0.5f + cy * ry, sz * rz };
      t3_vec3 n = t3_vec3_normalize((t3_vec3){ 0, cy / ry, sz / rz });
      float up = cy * 0.5f + 0.5f;                  /* 1 back, 0 belly */
      /* gold, the colour of a prize against the snow: a dark bronze back, deep saturated gold flanks, a warm pale belly
       * (linear; the tone map lifts and pales a bright gold, so the flanks sit low and saturated and the back is near
       * brown: the fish reads by its gold body against a dark top line, not as a pale card) */
      float back = smoothstep_f(0.55f, 0.9f, up), belly = 1 - smoothstep_f(0.08f, 0.3f, up);
      float R = 0.86f, G = 0.35f, B = 0.0f;
      R = R + (0.14f - R) * back, G = G + (0.05f - G) * back, B = B + (0.0f - B) * back;
      R = R + (0.95f - R) * belly, G = G + (0.7f - G) * belly, B = B + (0.25f - B) * belly;
      float ex = x - 0.3f, ey = (cy * ry) - 0.06f, eye = ex * ex + ey * ey * 1.4f;
      if (eye < 0.0016f && fabsf(sz) > 0.5f) R = 0.02f, G = 0.02f, B = 0.03f;
      id[i][a] = vertc(&b, p, n, t, (float)a / NA, col, R, G, B);
    }
  }
  for (int i = 0; i < NT; i++)
    for (int a = 0; a < NA; a++) {
      int a1 = (a + 1) % NA;
      tri(&b, id[i][a], id[i + 1][a], id[i + 1][a1]);
      tri(&b, id[i][a], id[i + 1][a1], id[i][a1]);
    }
  /* fins: thin double-sided sheets, a deep orange */
  const float FR = 0.8f, FG = 0.26f, FB = 0.0f;
  t3_vec3 zn = { 0, 0, 1 };
  int t0 = vertc(&b, (t3_vec3){ -0.38f, 0.5f, 0 }, zn, 0, 0, col, FR, FG, FB);
  int t1 = vertc(&b, (t3_vec3){ -0.5f, 0.5f + 0.2f, 0 }, zn, 0, 0, col, FR, FG, FB);
  int t2 = vertc(&b, (t3_vec3){ -0.44f, 0.5f, 0 }, zn, 0, 0, col, FR, FG, FB);
  int t3 = vertc(&b, (t3_vec3){ -0.5f, 0.5f - 0.19f, 0 }, zn, 0, 0, col, FR, FG, FB);
  tri(&b, t0, t1, t2); tri(&b, t0, t2, t1); tri(&b, t0, t2, t3); tri(&b, t0, t3, t2);
  int d0 = vertc(&b, (t3_vec3){ -0.12f, 0.5f + 0.2f, 0 }, zn, 0, 0, col, FR, FG, FB);
  int d1 = vertc(&b, (t3_vec3){ 0.0f, 0.5f + 0.33f, 0 }, zn, 0, 0, col, FR, FG, FB);
  int d2 = vertc(&b, (t3_vec3){ 0.14f, 0.5f + 0.21f, 0 }, zn, 0, 0, col, FR, FG, FB);
  tri(&b, d0, d1, d2); tri(&b, d0, d2, d1);
  return finish_colored(&b, col);
}

/* the sprite-on-a-lens fish, kept for reference (TUXRACER_FISH_CARD=1) */
t3_geometry *item_mesh_fish_card(void) {
  enum { NX = 24, NY = 14 };
  const float RX = 0.43f, RY = 0.21f, H = 0.085f;
  mesh_build b = { 0 };
  int id[2][NY + 1][NX + 1];
  for (int side = 0; side < 2; side++)
    for (int j = 0; j <= NY; j++)
      for (int i = 0; i <= NX; i++) {
        float u = (float)i / NX, v = (float)j / NY;
        float ex = (u - 0.5f) / RX, ey = (v - 0.5f) / RY, e = ex * ex + ey * ey;
        float z = 0, fu = 0, fv = 0;
        if (e < 0.999f) {
          float s = sqrtf(1 - e);
          z = H * s;
          fu = -H * (u - 0.5f) / (RX * RX) / s; /* dz/du */
          fv = -H * (v - 0.5f) / (RY * RY) / s;
        }
        float sg = side ? -1.0f : 1.0f;
        t3_vec3 n = t3_vec3_normalize((t3_vec3){ -fu * sg, -fv * sg, sg });
        id[side][j][i] = vert(&b, (t3_vec3){ u - 0.5f, v, z * sg }, n, u, 1 - v);
      }
  for (int side = 0; side < 2; side++)
    for (int j = 0; j < NY; j++)
      for (int i = 0; i < NX; i++) {
        int a = id[side][j][i], c = id[side][j][i + 1], d = id[side][j + 1][i + 1], e = id[side][j + 1][i];
        if (!side) { tri(&b, a, c, d); tri(&b, a, d, e); }
        else { tri(&b, a, d, c); tri(&b, a, e, d); }
      }
  return finish(&b);
}

/* the flag card: N x N quads, normals up (lit like the ground, as the item cards are) */
t3_geometry *item_mesh_flag(void) {
  enum { N = 10 };
  mesh_build b = { 0 };
  int id[N + 1][N + 1];
  for (int j = 0; j <= N; j++)
    for (int i = 0; i <= N; i++) {
      float u = (float)i / N, v = (float)j / N;
      id[j][i] = vert(&b, (t3_vec3){ u - 0.5f, v, 0 }, (t3_vec3){ 0, 1, 0 }, u, 1 - v);
    }
  for (int j = 0; j < N; j++)
    for (int i = 0; i < N; i++) {
      tri(&b, id[j][i], id[j][i + 1], id[j + 1][i + 1]);
      tri(&b, id[j][i], id[j + 1][i + 1], id[j + 1][i]);
    }
  return finish(&b);
}

/* A 9 m alpine race arch. The cloth and its hardware share a single
 * texture and draw. The last strip of make-signs.mjs is the palette. */
enum gate_finish { NAVY, STEEL, ALLOY, SCARLET, WINE, GOLD, SNOW, TEAL };

/* Tapered tube between points in the plane of the arch. The swatch
 * darkens at one end to pick out joints, seams and pad stitching. */
static void rail(mesh_build *b, float x, float y, float x1, float y1, float z,
                 float r0, float r1, enum gate_finish paint) {
  float dx = x1 - x, dy = y1 - y, len = sqrtf(dx*dx + dy*dy);
  dx /= len;
  dy /= len;
  int sides = r0 >= .12f ? 12 : 8;
  float u = (paint + .5f) / 8;
  int first = b->v;
  for (int i = 0; i < sides; i++) {
    float angle = 6.2831853f * i / sides, c = cosf(angle);
    t3_vec3 n = { dy*c, -dx*c, sinf(angle) };
    t3_vec3 normal = t3_vec3_normalize(t3_vec3_add(n, (t3_vec3){ dx*(r0-r1)/len, dy*(r0-r1)/len, 0 }));
    vert(b, (t3_vec3){ x + n.x*r0, y + n.y*r0, z + n.z*r0 }, normal, u, .91f);
    vert(b, (t3_vec3){ x1 + n.x*r1, y1 + n.y*r1, z + n.z*r1 }, normal, u, .95f);
    int a = first + i*2, d = first + ((i+1)%sides)*2;
    tri(b, a, a+1, d+1);
    tri(b, a, d+1, d);
  }
}

t3_geometry *item_mesh_gate(void) {
  mesh_build b = { 0 };
  for (int side = -1; side <= 1; side += 2) {
    float x = side*4.25f;
    /* The footing goes below the snow on banked tracks. */
    rail(&b, x,-2, x,5.94f, 0, .18f,.13f, STEEL);
    rail(&b, x,-.75f, x,2.35f, 0, .32f,.30f, SCARLET);
    rail(&b, x,2.35f, x,2.45f, 0, .30f,.16f, WINE);
    rail(&b, x,2.44f, x,2.51f, 0, .17f,.14f, ALLOY);
    for (int k = 0; k < 2; k++) {
      float y = .62f + 1.16f*k;
      rail(&b, x,y-.08f, x,y+.25f, 0, .327f,.327f, WINE);
      rail(&b, x,y, x,y+.17f, 0, .333f,.333f, SNOW);
      rail(&b, x,y+.25f, x,y+.29f, 0, .325f,.315f, GOLD);
    }
    /* Braces pass behind the panel. Snow lies on the end caps. */
    rail(&b, x,3.05f, x-side*1.06f,4.06f, -.07f, .074f,.074f, ALLOY);
    for (int i = 0; i < 3; i++) {
      float y = i == 0 ? 3.05f : i == 1 ? 3.94f : 5.71f;
      rail(&b, x,y-.13f, x,y+.13f, 0, .19f,.19f, NAVY);
      rail(&b, x,y-.05f, x,y+.05f, 0, .196f,.196f, GOLD);
    }
    rail(&b, x,5.87f, x,6.14f, 0, .184f,.182f, SCARLET);
    rail(&b, x,6.14f, x,6.23f, 0, .208f,.18f, SNOW);
    rail(&b, x,6.23f, x,6.28f, 0, .18f,0, SNOW);
  }
  rail(&b,-4.25f,3.94f, 4.25f,3.94f, 0,.066f,.066f,NAVY);
  rail(&b,-4.25f,5.71f, 4.25f,5.71f, 0,.084f,.084f,NAVY);
  rail(&b,-4.25f,6.08f, 4.25f,6.08f, 0,.067f,.067f,STEEL);
  rail(&b,-4.25f,6.13f, 4.25f,6.13f, .015f,.06f,.06f,SNOW);
  for (int i = 0; i < 20; i++) {
    float x = -4.25f + .425f*i;
    rail(&b, x,i%2 ? 6.08f : 5.71f, x+.425f,i%2 ? 5.71f : 6.08f, 0,.035f,.035f,ALLOY);
  }

  /* Tensioned race cloth, anchored at both rails. Bow it downwind
   * across the span, with shorter folds beside the grommets. */
  enum { N = 32, M = 6 };
  int id[M+1][N+1];
  for (int j = 0; j <= M; j++)
    for (int i = 0; i <= N; i++) {
      float u = (float)i/N, v = (float)j/M;
      float arc = sinf(u*3.141593f), sag = sinf(v*3.141593f);
      float wave = 32*u + 1.4f*v;
      float z = .035f + sag*(.16f*arc + .027f*sinf(wave));
      float slope = sag*(.50f*cosf(u*3.141593f) + .86f*cosf(wave))/8.24f;
      t3_vec3 n = t3_vec3_normalize((t3_vec3){ -slope, .29f*arc*cosf(v*3.141593f), 1 });
      id[j][i] = vert(&b, (t3_vec3){ -4.12f + 8.24f*u, 5.71f - 1.77f*v, z }, n, u, v*(437.f/512));
    }
  for (int j = 0; j < M; j++)
    for (int i = 0; i < N; i++) {
      tri(&b, id[j][i], id[j+1][i+1], id[j][i+1]);
      tri(&b, id[j][i], id[j+1][i], id[j+1][i+1]);
    }
  return finish(&b);
}

/* The cast-iron base, tapered column, cage and shelter use one untextured
 * material. Leave space for the separate emissive glass inside the cage. */
t3_geometry *item_mesh_lantern(void) {
  mesh_build b = { 0 };
  static const float profile[][2] = {
    {-.18f,.16f},{.41f,.145f},{.47f,.105f},{.49f,.125f},{.55f,.105f},
    {.66f,.079f},{2.86f,.055f},{2.91f,.08f},{2.97f,.066f},
    {3.13f,.22f},{3.18f,.22f},{3.19f,0}
  };
  for (int k = 1; k < (int)(sizeof profile / sizeof *profile); k++)
    rail(&b, 0,profile[k-1][0], 0,profile[k][0], 0, profile[k-1][1],profile[k][1], NAVY);
  for (int i = 0; i < 6; i++) {
    float a = 1.04719755f * i, x = .18f*cosf(a);
    rail(&b, x,3.16f, x,3.58f, .18f*sinf(a), .014f,.014f, NAVY);
  }
  rail(&b, 0,3.54f, 0,3.59f, 0, .255f,.255f, NAVY);
  rail(&b, 0,3.59f, 0,3.73f, 0, .255f,.05f, NAVY);
  rail(&b, 0,3.73f, 0,3.83f, 0, .05f,0, NAVY);
  return finish(&b);
}
