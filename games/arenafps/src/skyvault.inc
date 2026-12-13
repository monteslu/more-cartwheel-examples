/* Skyvault scenery shares the static material batches. Collision and routes
 * live in skyvault.lvl. The ribs and talus sit against the tunnel liners. */
static void vault_arc(int k, float x, float y, float z, float radius, float tube, float arc, const float tint[3]) {
  mesh_build *b = &MB[k];
  int prev[9] = {0};
  for (int i = 0; i <= 40; i++) {
    float a = arc * (i / 20.f - 1), s = sinf(a), c = cosf(a);
    float r = tube * (1 + .22f * cosf(12 * a));
    int last = 0, corner = 0;
    for (int j = 0; j <= 8; j++) {
      float t = j * .78539816f, h = cosf(t), w = sinf(t);
      t3_vec3 n = v3(h, w * c, w * s);
      t3_vec3 p = v3(x + h * r, y + c * (radius + r * w), z + s * (radius + r * w));
      int v = mb_vert(b, p, n, j / 8.f, a * radius / 2);
      mb_color(b, v, tint[0], tint[1], tint[2]);
      if (i && j) mb_quad(b, corner, prev[j], v, last);
      corner = prev[j];
      prev[j] = last = v;
    }
  }
}

/* Irregular, tapering basalt columns with fractured caps. */
static void vault_crag(float x, float y, float z, float r, float height, float seed) {
  mesh_build *b = &MB[K_CLAD];
  t3_vec3 ring[8] = {0};
  for (int i = 0; i < 4; i++) {
    t3_vec3 old = ring[0], first = old, last = old;
    for (int j = 0; j <= 8; j++) {
      /* Reverse the winding for the stones hanging from the ceiling. */
      float a = (j % 8) * (height < 0 ? -.78539816f : .78539816f) + seed;
      float f = sinf(a * 3 + seed);
      float d = r * (1 + .12f * f) * (i == 3 ? 0 : i == 2 ? .69f : 1);
      float h = i == 0 ? 0 : i == 1 ? .65f + .09f * f : i == 2 ? .91f + .08f * cosf(a) : 1;
      t3_vec3 p = v3(x + d*cosf(a), y + h*height, z + d*sinf(a));
      t3_vec3 q = j == 8 ? first : i ? ring[j] : p;
      if (i && j) {
        t3_vec3 n = v3norm(v3cross(v3sub(last, old), v3sub(q, old)));
        float l = .65f + .21f * f + .1f * i;
        t3_vec3 face[] = { old, last, p, q };
        int v[4];
        for (int t = 0; t < 4; t++) {
          v[t] = mb_vert(b, face[t], n, (j - (t < 2)) * r * .35f, face[t].y * .4f);
          mb_color(b, v[t], l, .91f*l, .83f*l);
        }
        if (i == 3) mb_tri(b, v[0], v[1], v[3]);
        else mb_quad(b, v[0], v[1], v[2], v[3]);
      }
      if (!j) first = q;
      if (j < 8) ring[j] = p;
      old = q;
      last = p;
    }
  }
}

static void dress_skyvault(void) {
  const float brass[] = { 1.8f, .85f, .26f }, bone[] = { .62f, .71f, .65f };
  for (int side = -1; side <= 1; side += 2) {
    cw_color c = side > 0 ? cw_rgba(.03f,.69f,1,1) : cw_rgba(1,.23f,.04f,1);
    float enamel[] = { c.r*1.7f, c.g, c.b };
    /* Suspended outer walks. Two arches carry each edge from the
     * abutments onto the piers. Keep supports below the walking plane. */
    for (int k = -1; k <= 1; k += 2) {
      float z = k * 12.85f;
      for (int j = 0; j < 2; j++) {
        float x = side * (6.2f + 14.6f*j);
        vault_crag(x, -34, z, 1.9f, 33, x + k);
        mb_box(&MB[K_PILLAR], v3(x,-4.7f,z), QI, v3(1.8f,9,1.65f), 3, bone);
        for (int m = 0; m < 3; m++)
          mb_box(&MB[K_TRIM], v3(x,-1.1f-m*1.23f,z), QI, v3(2,.21f,1.9f), 2, brass);
      }
      for (int j = 0; j < 16; j++) {
        float a = (j-7.5f)*.098175f, t = -a*.5f;
        t3_quat q = { 0, 0, sinf(t), cosf(t) };
        mb_box(&MB[K_PILLAR], v3(side*13.5f + 10.1f*sinf(a), -11.26f+10.1f*cosf(a), z),
               q, v3(.99f,.84f,.84f), 3, bone);
      }
      for (int j = 0; j < 6; j++) {
        float x = (7.7f+j*2.37f)*side;
        mb_box(&MB[K_TRIM], v3(x,.39f,z), QI, v3(.2f,.94f,.21f), 2, brass);
        mb_box(&MB[K_METAL], v3(x,.87f,z), QI, v3(.3f,.13f,.32f), 1, enamel);
      }
      mb_box(&MB[K_METAL], v3(13.6f*side,.71f,z), QI, v3(12.2f,.085f,.13f), 2, brass);
      body_box(v3(13.6f*side,.4f,z), v3(12.2f,.8f,.16f), QI);
    }
    float x = 39 * side;
    vault_arc(K_TRIM, x, 16, 0, 6.1f, .25f, 3.141593f, brass);
    vault_arc(K_METAL, x, 16, 0, 5.55f, .08f, 3.141593f, enamel);
    strip(36.94f*side, 14, 0, .15f, 11, .36f, c, 3);
    for (int k = -1; k <= 1; k += 2) {
      for (int i = 0; i < 5; i++) {
        float h = 18 - i * 2.35f;
        mb_box(&MB[K_PILLAR], v3(x + side*i*.17f, 5+h*.5f, k*(1.7f+i*.55f)), QI, v3(2.6f,h,.51f), 4, bone);
        mb_box(&MB[K_TRIM], v3(36.89f*side, 12, k*(.8f+i*.34f)), QI, v3(.28f,11-i*.78f,.29f), 3, enamel);
      }
      strip(37.4f*side, 7.8f, 5*k, .21f, 5, .28f, c, 2);
      for (int i = 0; i < 12; i++) {
        float t = i*1.76f + side*k;
        vault_crag((22.5f + i*1.61f)*side, -24, k*11.9f, 1.8f+.52f*cosf(t), 23.5f+.4f*sinf(t), t);
      }
      strip(14*side, -.32f, k*12.98f, 13, .085f, .1f, c, 1.8f);
    }
    for (int i = 0; i < 16; i++) {
      float t = i * 2.55f;
      vault_crag(i*.76f-5.7f, -1, -8.9f+side*3.02f, .56f+.17f*cosf(t), 4.8f+.3f*sinf(t), t);
      vault_crag(i*.76f-5.7f, -18, side*13.2f, .92f+.24f*cosf(t), 22.3f+1.8f*sinf(t), t);
    }
  }
  /* The spring has a shallow gravel lip and a broken stone soffit.
   * The bank stays within step height and the centre has full clearance. */
  for (int i = 0; i < 91; i++) {
    float x = (i-45)*.233f, t = i*2.718f;
    float z = -9.1f + .13f*sinf(1.8f*x) + .082f*sinf(t);
    vault_crag(x,-.18f,z,.2f+.09f*cosf(t),.31f+.078f*sinf(1.72f*t),t);
    if (i%3 == 0) vault_crag(x,-.075f,z+.32f,.1f+.06f*cosf(t),.14f,t);
  }
  for (int i = 0; i < 9; i++) {
    for (int k = -1; k <= 1; k += 2) {
      float t = i * 1.67f + k;
      vault_crag(i*1.32f-5.3f, 3.82f, -8.9f+k*2.22f, 1.12f+.24f*sinf(t), -.91f+.31f*cosf(t), t);
    }
  }
  for (int i = -5; i <= 5; i++) {
    float x = i * 1.1f;
    vault_arc(K_METAL, x, .85f, 8.9f, 2.66f, .19f, 1.91f, bone);
    vault_arc(K_TRIM, x+.27f, .85f, 8.9f, 2.64f, .065f, 1.91f, brass);
    strip(x, 3.23f, 8.9f, .34f, .16f, .45f, cw_rgba(.12f,1,.74f,1), 1.6f);
  }
  accent_light(0, 2.9f, 8.9f, .12f, 1, .72f, 15, 7);
  accent_light(0, 2.4f, -10, .36f, .68f, 1, 14, 7);
}
