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
        /* Wrap the sides continuously and project the cap from above,
         * avoiding a pinched star at the tip of every flat stone. */
        bool cap = i == 3 || fabsf(n.y) > .65f;
        float moss = height < 1 && height > 0 && cap ? .46f+.42f*sinf(seed*5+a) : 0;
        int turns = CW_MAX(1,(int)(r*1.8f+.5f));
        for (int t = 0; t < 4; t++) {
          t3_vec3 pt = face[t];
          float u = cap ? pt.x*.32f : (j - (t < 2)) * .125f * turns;
          v[t] = mb_vert(b, pt, n, seed+u, .32f*(cap ? pt.z : pt.y));
          mb_color(b, v[t], l*(1-.31f*moss), l*(.97f+.18f*moss), l*(.86f-.53f*moss));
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

/* The dials stand off the central piers. Keep their brasswork in the
 * existing trim batch, and put all luminous inlay of one colour into
 * one mesh, including the stair and bridge markers. */
static const float VAULT_BRASS[] = { 1.8f, .85f, .26f };
static const float VAULT_SLATE[] = { .135f, .19f, .24f };
static const float VAULT_STONE[] = { .74f, .71f, .58f };

static int dial_point(mesh_build *b, int side, float depth, float y, float z, const float tint[3]) {
  int v = mb_vert(b, v3(side*depth, 16+y, -side*z), v3(-side,0,0), y*.48f, z*.48f);
  mb_color(b, v, tint[0], tint[1], tint[2]);
  return v;
}

/* Polar coordinates in the vertical dial plane. Alternate long and short
 * rays, as on the compass rose at the top of the causeway. */
static void dial_band(mesh_build *b, int side, float depth, float inner, float outer, const float tint[3]) {
  int first = b->nv;
  for (int i=0; i<48; i++) {
    float a = i*.13089969f, y = cosf(a), z = sinf(a);
    dial_point(b, side, depth, outer*y, outer*z, tint);
    if (inner>0) dial_point(b, side, depth, inner*y, inner*z, tint);
  }
  if (inner>0) {
    for (int i=0; i<48; i++) {
      int k = first+2*i, j = first+2*((i+1)%48);
      mb_quad(b,k,j,j+1,k+1);
    }
  } else {
    int centre = dial_point(b, side, depth, 0, 0, tint);
    for (int i=0; i<48; i++) mb_tri(b,centre,first+i,first+(i+1)%48);
  }
}

static void vault_dial(int side, mesh_build *lit, const float enamel[3]) {
  /* Inset obsidian face, raised bronze bezel, graduated outer rim. */
  dial_band(&MB[K_METAL],side,36.58f,0,3.18f,VAULT_SLATE);
  vault_arc(K_TRIM,side*36.60f,16,0,3.13f,.185f,3.141593f,VAULT_BRASS);
  dial_band(&MB[K_TRIM],side,36.54f,2.65f,2.73f,VAULT_BRASS);
  for (int i=0; i<32; i++) {
    float a = i*.19634954f;
    t3_quat q = { sinf(.5f*a),0,0,cosf(.5f*a) };
    bool major = i%4 == 0;
    mb_box(&MB[K_TRIM],v3(36.52f*side,16+2.86f*cosf(a),2.86f*sinf(a)),
           q,v3(.14f,major ? .6f : .18f,major ? .15f : .067f),1,VAULT_BRASS);
    if (major) {
      /* Clamps on the open halo. Leave sky between them. */
      mb_box(&MB[K_TRIM],v3(39*side,16+5.84f*cosf(a),5.84f*sinf(a)),
             q,v3(.78f,.99f,.38f),2,VAULT_BRASS);
      mb_box(lit,v3(38.6f*side,16+5.84f*cosf(a),5.84f*sinf(a)),q,v3(.07f,.56f,.16f),1,enamel);
    }
  }
  if (side < 0) {
    dial_band(lit,side,36.48f,0,1.22f,enamel);
    for (int i=0; i<16; i++) {
      float a = i*.39269908f, r = i%2 ? 1.98f : 2.54f;
      int v = lit->nv;
      dial_point(lit,side,36.48f,1.41f*cosf(a-.148f),1.41f*sinf(a-.148f),enamel);
      dial_point(lit,side,36.48f,r*cosf(a),r*sinf(a),enamel);
      dial_point(lit,side,36.48f,1.41f*cosf(a+.148f),1.41f*sinf(a+.148f),enamel);
      mb_tri(lit,v,v+1,v+2);
    }
  } else {
    /* Crescent and a four-point evening star. The tips meet exactly. */
    for (int j=0; j<=24; j++) {
      float a = j*.13089969f, y = 2.13f*cosf(a), w = sinf(a);
      int v = dial_point(lit,side,36.48f,y,.89f-3.10f*w,enamel);
      dial_point(lit,side,36.48f,y,.89f-1.59f*w,enamel);
      if (j>1) mb_tri(lit,v-2,v-1,v);
      if (j && j<24) mb_tri(lit,v-1,v+1,v);
    }
    int v = dial_point(lit,side,36.48f,.22f,1.04f,enamel);
    for (int j=0; j<8; j++) {
      float a = j*.78539816f, r = j%2 ? .32f : 1.04f;
      dial_point(lit,side,36.48f,.22f+r*cosf(a),1.04f+r*sinf(a),enamel);
    }
    for (int j=0; j<8; j++) mb_tri(lit,v,v+j+1,v+1+(j+1)%8);
  }
}

static void vault_inlay(mesh_build *lit, int side) {
  t3_geometry *g = mb_finish(lit);
  t3_material *m = t3_mesh_physical_material_new(0xffffff);
  m->vertex_colors = true;
  m->roughness = .48f;
  tex_apply(m,TEX_GLASS,1,.3f,1);
  m->emissive = side < 0 ? (t3_color){1,.31f,.035f} : (t3_color){.048f,.61f,1};
  m->emissive_intensity = 3.4f;
  t3_mesh *mesh = t3_mesh_new(g,m);
  mesh->base.cast_shadow = false;
  mesh->base.receive_shadow = true;
  cw_node n = cw_node_new("MeshInstance3D", side < 0 ? "SunInlay" : "MoonInlay");
  cw_node_add_child(A.root,n);
  cw_mesh3d_set_procedural(n,mesh);
  arena_release_mesh(mesh);
  t3_release(m);
  t3_release(g);
}

/* A brass kerb, diagonal tracery and stone shoes on the six existing
 * posts. Stay within the rail's footprint so the walkway stays clear. */
static void vault_rail(int side, float z, mesh_build *lit, const float enamel[3]) {
  float outer = z>0 ? 1 : -1;
  mb_box(&MB[K_ACCENT],v3(13.6f*side,.045f,z),QI,v3(12.16f,.17f,.27f),2,VAULT_SLATE);
  mb_box(&MB[K_TRIM],v3(13.6f*side,.17f,z),QI,v3(12.1f,.08f,.14f),2,VAULT_BRASS);
  for (int i=0; i<6; i++) {
    float x = (7.7f+i*2.37f)*side;
    mb_box(&MB[K_PILLAR],v3(x,.145f,z),QI,v3(.41f,.34f,.29f),2,VAULT_STONE);
    mb_box(&MB[K_TRIM],v3(x,.333f,z),QI,v3(.35f,.061f,.32f),2,VAULT_BRASS);
    mb_box(lit,v3(x,.794f,z),QI,v3(.27f,.057f,.25f),1,enamel);
    if (i==5) continue;
    for (int j=0; j<4; j++) {
      float t = j%2 ? .344f : -.344f;
      t3_quat q = { 0,0,side*sinf(t),cosf(t) };
      mb_box(&MB[K_TRIM],v3(x+side*(j+.5f)*.5925f,.44f,z),q,v3(.82f,.059f,.068f),1,VAULT_BRASS);
    }
    mb_box(&MB[K_TRIM],v3(x+side*1.185f,.44f,z),QI,v3(.079f,.53f,.116f),1,VAULT_BRASS);
    mb_box(lit,v3(x+side*1.185f,.454f,z-.06f*outer),QI,v3(.093f,.12f,.058f),1,enamel);
  }
}

/* Individual stone aprons and banded tower shoulders. */
static void vault_facade(int side, mesh_build *lit, const float enamel[3]) {
  for (int k=-1; k<=1; k+=2) {
    float z = k*5;
    mb_box(&MB[K_ACCENT],v3(39*side,5.42f,z),QI,v3(3.35f,.84f,2.27f),3,VAULT_SLATE);
    mb_box(&MB[K_TRIM],v3(39*side,5.91f,z),QI,v3(3.43f,.16f,2.35f),2,VAULT_BRASS);
    mb_box(&MB[K_PILLAR],v3(39*side,10.83f,z),QI,v3(3.37f,.46f,2.33f),3,VAULT_STONE);
    mb_box(&MB[K_TRIM],v3(39*side,11.14f,z),QI,v3(3.54f,.19f,2.44f),2,VAULT_BRASS);
    mb_box(&MB[K_ACCENT],v3(37.46f*side,8.27f,z),QI,v3(.18f,4.52f,1.38f),3,VAULT_SLATE);
    for (int j=-1; j<=1; j+=2) {
      mb_box(&MB[K_TRIM],v3(37.34f*side,8.26f,z+j*.61f),QI,v3(.19f,4.61f,.14f),2,VAULT_BRASS);
      mb_box(&MB[K_TRIM],v3(37.33f*side,8.24f,z+j*.32f),QI,v3(.12f,3.58f,.11f),2,enamel);
    }
    mb_box(lit,v3(37.34f*side,8.24f,z),QI,v3(.13f,4.04f,.18f),1,enamel);
    mb_box(&MB[K_TRIM],v3(35*side,3.94f,4*k),QI,v3(2.21f,.39f,2.22f),2,VAULT_BRASS);
    mb_box(&MB[K_ACCENT],v3(35*side,.32f,4*k),QI,v3(2.16f,.66f,2.18f),3,VAULT_SLATE);
    /* Tiered corner blocks around the cover at the foot of each stair. */
    mb_box(&MB[K_TRIM],v3(24*side,1.47f,z),QI,v3(3.06f,.098f,2.08f),2,VAULT_BRASS);
    mb_box(&MB[K_METAL],v3(24*side,.18f,z),QI,v3(3.11f,.31f,2.1f),2,VAULT_SLATE);
    mb_box(lit,v3(22.46f*side,1.473f,z),QI,v3(.074f,.11f,.73f),1,enamel);
  }
  for (int j=0; j<5; j++) {
    float h = 18-j*2.35f;
    for (int k=-1; k<=1; k+=2) {
      float z = k*(1.7f+j*.55f);
      mb_box(&MB[K_TRIM],v3(side*(39+j*.17f),4.86f+h,z),QI,v3(2.78f,.29f,.565f),2,VAULT_BRASS);
      mb_box(&MB[K_TRIM],v3(side*(39+j*.17f),4.52f+h,z),QI,v3(2.68f,.115f,.534f),2,VAULT_SLATE);
    }
  }
  mb_box(&MB[K_TRIM],v3(39*side,19.91f,0),QI,v3(4.32f,.33f,5.33f),3,VAULT_BRASS);
  mb_box(&MB[K_METAL],v3(39*side,5.68f,0),QI,v3(4.27f,1.34f,5.27f),3,VAULT_SLATE);
  mb_box(&MB[K_TRIM],v3(39*side,6.39f,0),QI,v3(4.41f,.16f,5.39f),3,VAULT_BRASS);
  mb_box(&MB[K_TRIM],v3(36.95f*side,9.58f,0),QI,v3(.22f,6.23f,.49f),2,VAULT_BRASS);
  mb_box(lit,v3(36.81f*side,9.60f,0),QI,v3(.09f,5.78f,.17f),2,enamel);
  /* Reflected colour under the deep overhang helps separate a moving
   * figure from the shelter behind it. */
  accent_light(36.1f*side,3.56f,0,enamel[0],enamel[1],enamel[2],13,5);
}

/* The long points of the compass fold up the front of each step.
 * Work in a continuous strip, with the first fifth on the riser. */
static void vault_fold(int side, int j, int kind, const float tint[3],
                        float left, float right, float end_left, float end_right) {
  mesh_build *b = &MB[kind];
  float run = 15.f/17, rise = 4.2f/17;
  float x = 21-j*run+.012f, y = (j+.5f)*rise+.012f;
  float u[] = {0,.2f,1};
  for (int face=0; face<2; face++) {
    t3_vec3 n = face ? v3(0,1,0) : v3(side,0,0);
    int first = b->nv;
    for (int k=0; k<4; k++) {
      int far = k==1 || k==2;
      float t = u[face+far];
      float z = k<2 ? left+(end_left-left)*t : right+(end_right-right)*t;
      float px = x - (face && far ? run + (j==16 ? .012f : 0) : 0);
      float py = y - (!face && !far ? (j ? rise : rise*.5f+.012f) : 0);
      int v = mb_vert(b,v3(side*px,py,side*z),n,z*.42f,(j+t)*.42f);
      mb_color(b,v,tint[0],tint[1],tint[2]);
    }
    mb_quad(b,first,first+1,first+2,first+3);
  }
}

static void vault_runner(int side, int j) {
  const float azure[] = {.105f,.42f,.54f}, wine[] = {.55f,.137f,.066f};
  const float *stone = side>0 ? azure : wine;
  /* Distance from the centre seam to each joint at the two ends.
   * A narrow double border surrounds a two-tone compass needle. */
  float edge[2][8];
  for (int i=0; i<2; i++) {
    float d = fabsf(j+i-8.5f);
    float r = .87f-.097f*d;
    float *e = edge[i];
    e[0] = 0;
    e[1] = r*.46f;
    e[2] = r*.78f;
    e[3] = r;
    e[4] = 1.02f;
    e[5] = 1.057f;
    e[6] = 1.25f;
    e[7] = 1.32f;
  }
  for (int k=0; k<2; k++) {
    const int kind[] = { K_ACCENT,K_TRIM,K_METAL,K_ACCENT,K_TRIM,K_ACCENT,K_TRIM };
    const float *tint[] = { VAULT_SLATE,k ? VAULT_STONE : VAULT_BRASS,VAULT_BRASS,
                            stone,VAULT_BRASS,VAULT_SLATE,VAULT_BRASS };
    for (int i=0; i<7; i++) {
      int l = i+k, r = i+1-k;
      float s = k ? -1 : 1;
      vault_fold(side,j,kind[i],tint[i],s*edge[0][l],s*edge[0][r],s*edge[1][l],s*edge[1][r]);
    }
  }
}

/* Brass edging around each approach and ceramic markers let the player
 * read the rise of the steps at a grazing angle. */
static void vault_steps(int side, mesh_build *lit, const float enamel[3]) {
  for (int j=0; j<17; j++) {
    vault_runner(side,j);
    for (int k=-1; k<=1; k+=2) {
      float x = side*(21-(j+.5f)*(15.f/17)), y = (j+.5f)*(4.2f/17);
      mb_box(&MB[K_TRIM],v3(x,y-.007f,k*3.49f),QI,v3(.76f,.041f,.27f),2,VAULT_BRASS);
      if ((j%4)==0) mb_box(lit,v3(x+side*.398f,y-.017f,k*3.49f),QI,v3(.11f,.075f,.54f),1,enamel);
    }
  }
}

/* The stones around the central post form a compass rose. Lay these
 * as one-sided insets to avoid buried, overlapping blocks. */
static int vault_inset(int kind, float a, float r, float h, const float tint[3]) {
  mesh_build *b = &MB[kind];
  float x = r*sinf(a), z = r*cosf(a);
  int v = mb_vert(b,v3(x,h,z),v3(0,1,0),x*.42f,z*.42f);
  mb_color(b,v,tint[0],tint[1],tint[2]);
  return v;
}

static void vault_compass(void) {
  const float dark[] = { .18f,.27f,.34f };
  for (int i=0; i<64; i++) {
    float a = i*.09817477f, b = a+.09817477f;
    for (int j=0; j<3; j++) {
      int kind = j ? K_TRIM : K_ACCENT;
      const float *tint = j ? VAULT_BRASS : dark;
      float r = j == 2 ? 2.42f : j == 1 ? .75f : 0;
      float s = j == 2 ? 2.54f : j == 1 ? .83f : 2.45f;
      float h = j ? 4.226f : 4.211f;
      int v = vault_inset(kind,a,r,h,tint);
      vault_inset(kind,a,s,h,tint);
      vault_inset(kind,b,s,h,tint);
      if (j) {
        vault_inset(kind,b,r,h,tint);
        mb_quad(&MB[kind],v,v+1,v+2,v+3);
      } else mb_tri(&MB[kind],v,v+1,v+2);
    }
    if (i%4) continue;
    float length = i%8 ? 1.72f : 2.37f;
    for (int k=-1; k<=1; k+=2) {
      const float *tint = k<0 ? VAULT_BRASS : VAULT_STONE;
      int v = vault_inset(K_TRIM,a,.86f,4.227f,tint);
      vault_inset(K_TRIM,a-.165f*k,1.09f,4.227f,tint);
      vault_inset(K_TRIM,a,length,4.227f,tint);
      mb_tri(&MB[K_TRIM],v,v+1+(k<0),v+1+(k>0));
    }
  }
}

static void vault_walks(int side, mesh_build *lit, const float enamel[3]) {
  /* The east and west aprons sit flush under the steps. Light and dark
   * slate alternate along the dry cut, broken cobbles line the spring. */
  for (int j=0; j<9; j++) {
    float x = side*(6.84f+j*1.66f);
    for (int k=-1; k<=1; k+=2) {
      float z = 8.86f+k*2.58f;
      mb_box(&MB[K_ACCENT],v3(x,.001f,z),QI,v3(1.622f,.032f,1.57f),2,VAULT_STONE);
      mb_box(&MB[K_TRIM],v3(x,.003f,z+k*.837f),QI,v3(1.63f,.042f,.077f),2,VAULT_BRASS);
      mb_box(&MB[K_TRIM],v3(x,.009f,z-k*.847f),QI,v3(1.608f,.031f,.091f),2,VAULT_BRASS);
      mb_box(&MB[K_TRIM],v3(x,.001f,z-k*.96f),QI,v3(1.608f,.029f,.035f),2,VAULT_BRASS);
      float phase = k*2+j*5.4f+side;
      float bank = k<0 ? -12.38f : -4.47f;
      for (int t=-1; t<=1; t++) {
        float u = phase+t*1.72f;
        vault_crag(x+t*.48f,-.15f,bank+.23f*sinf(u),.29f+.08f*cosf(u),.23f+.053f*sinf(phase),u);
      }
    }
    float tone = .43f+.072f*cosf(j*2.5f);
    float tile[] = {tone*.65f,tone*.91f,tone};
    mb_box(&MB[K_ACCENT],v3(x,-.003f,8.86f),QI,v3(1.61f,.037f,3.29f),2,tile);
  }
  /* Mark the shoulders at the top of the central stair. */
  float p = side*5;
  mb_box(&MB[K_ACCENT],v3(0,4.34f,p),QI,v3(2.125f,.284f,2.12f),2,VAULT_SLATE);
  mb_box(&MB[K_TRIM],v3(0,4.49f,p),QI,v3(2.08f,.057f,2.07f),2,VAULT_BRASS);
  mb_box(&MB[K_ACCENT],v3(0,5.43f,p),QI,v3(2.13f,.24f,2.14f),2,VAULT_SLATE);
  mb_box(&MB[K_TRIM],v3(0,5.57f,p),QI,v3(2.16f,.057f,2.18f),2,VAULT_BRASS);
  for (int k=-1; k<=1; k+=2) {
    mb_box(lit,v3(-1.069f*side,5.42f,k*5),QI,v3(.042f,.061f,.82f),1,enamel);
    mb_box(&MB[K_TRIM],v3(k*5.79f,4.19f,side*8.1f),QI,v3(.113f,.061f,8.04f),2,VAULT_BRASS);
    mb_box(&MB[K_ACCENT],v3(k*5.893f,3.91f,side*8.46f),QI,v3(.41f,.276f,8.82f),2,VAULT_SLATE);
    mb_box(&MB[K_TRIM],v3(k*6.107f,3.84f,side*8.46f),QI,v3(.058f,.084f,8.81f),1,VAULT_BRASS);
  }
}

/* Windblown sedges in the damp joints between the stones. Root each
 * fan just below the soil. A few taller stems catch the low sun. */
static void vault_sedge_at(float x, float y, float z, float size, float seed) {
  mesh_build *b = &MB[K_FLOOR];
  for (int j=0; j<9; j++) {
    float a = seed + j*2.4f, u = cosf(a), v = sinf(a);
    float h = size*(.76f+.33f*sinf(2.78f*a));
    t3_vec3 p = v3(x+u*.094f,y-.024f,z+v*.094f), n = v3(.28f*u,.96f,.28f*v);
    t3_vec3 span = v3(.027f*v,0,-.027f*u);
    int k = mb_vert(b,v3sub(p,span),n,0,0);
    mb_vert(b,v3add(p,span),n,.03f,0);
    mb_vert(b,v3add(p,v3(h*(.39f+.41f*u),h,.52f*v*h)),n,.015f,.1f);
    mb_color(b,k,.18f,.30f,.09f);
    mb_color(b,k+1,.18f,.30f,.09f);
    mb_color(b,k+2,1.68f+.8f*u,2.27f,.63f);
    mb_tri(b,k,k+1,k+2);
  }
}

static void vault_sedge(float x, float z, float size, float seed) {
  vault_sedge_at(x,0,z,size,seed);
}

static float vault_deck(float x, float z) {
  (void)x;
  (void)z;
  return 4.2f;
}

/* The exposed beds at the ends of the causeway erode into shelves.
 * Terminate the deep columns below deck level. Separate, shallow caps
 * keep the rock grain at walking scale and leave a view down the gorge. */
static void vault_overlook(int side) {
  uint32_t seed = side < 0 ? 793 : 1907, gravel = seed+304;
  for (int i=0; i<11; i++) {
    float x = -5.03f + 1.006f*i;
    float z = side*(13.26f+.19f*sk_rnd(&seed));
    float phase = 6.28f*sk_rnd(&seed);
    float r = .96f+.24f*sk_rnd(&seed);
    vault_crag(x,-18,z,r*1.19f,22.06f+.08f*sinf(phase),phase);
    /* Bedrock overlaps the column shoulders even where the cap dips. */
    vault_crag(x,.12f,z,r*.88f,4.06f+.08f*sinf(phase),phase+.67f);
  }
  for (int i=0; i<24; i++) {
    float x = (i-11.5f)*.441f;
    float roll = .5f+.5f*cosf(2.48f*x+side);
    float shoulder = fmaxf(0,(fabsf(x)-2.1f)*.28f);
    float h = .08f+roll*.18f+shoulder*(.27f+.65f*roll);
    float phase = sk_rnd(&seed)*6.28f;
    float r = .46f+.23f*sk_rnd(&seed)+.21f*shoulder;
    float z = side*(13.35f+.23f*sinf(phase));
    vault_crag(x,3.69f,z,r,.51f+h,phase);
    if (h > .29f)
      vault_crag(x+.19f,3.98f,z+side*.22f,r*.83f,.29f+h,phase+1.13f);
    /* Loose chips and fans of grass occupy the last paving joint. */
    for (int j=0; j<3; j++) {
      float t = phase+j*2.4f;
      float u = x+.19f*cosf(t), v = side*(12.66f+.22f*sinf(t));
      float chip = .09f+.24f*sk_rnd(&seed);
      ground_stone(u,v,chip,&gravel,vault_deck);
      if (roll>.35f || shoulder>.42f)
        vault_sedge_at(u-.16f,4.2f,v-.12f*side,.17f+.21f*roll+.14f*cosf(t),t);
    }
  }
}

/* Submerge the four straight edges of the water mesh in a broken
 * lip of stones. Keep the approaches low enough to step across. */
static void vault_shore(int side) {
  for (int j=0; j<=13; j++) {
    float z = -12.06f+j*.224f, a = 3.86f*j+side;
    float x = side*(10.51f+.058f*sinf(a));
    vault_crag(x,-.17f,z,.35f+.047f*cosf(a),.41f+.038f*sinf(3*a),a);
    vault_crag(x+side*(.28f+.18f*cosf(a)),-.115f,z,.24f+.07f*sinf(a),.24f+.04f*cosf(a),a+2);
    if (j < 4 || j > 10) vault_sedge(x+.6f*side,z,.43f+.11f*sinf(a),a);
  }
  for (int j=0; j<41; j++) {
    float x = side*(j+.5f)*.255f, a = 2.48f*j+side;
    for (int k=0; k<2; k++) {
      float z = (k ? -9.16f : -12.04f) + .07f*cosf(a);
      float bulge = .5f+.5f*sinf(x*1.73f+k*3+.52f*cosf(3*x));
      float r = .225f+.042f*sinf(a+2*k)+.23f*bulge;
      z += (k ? 1 : -1)*(.21f*bulge-.08f);
      vault_crag(x,-.13f,z,r,.305f+.053f*sinf(a)+.077f*bulge,a+k);
      if (k && bulge > .61f) {
        float spread = .31f+.29f*sinf(a);
        vault_crag(x+.13f,-.08f,z+.38f+spread,.105f+.14f*bulge,.16f+.064f*cosf(a),a+1);
        vault_crag(x-.06f,-.05f,z+.64f+spread,.095f,.096f+.031f*sinf(a),a+4);
        vault_sedge(x+.15f,z+.5f+spread,.37f+.11f*cosf(a),a+2);
      }
      if (sinf(x*2+k) > .2f) {
        float bank = z+(k ? r : -r);
        vault_sedge(x,bank,.35f+.13f*cosf(a),a);
        vault_sedge(x-.12f,bank+.11f,.23f+.09f*sinf(a),a+1);
      }
    }
  }
}

static void vault_banks(int side, mesh_build *lit, const float enamel[3]) {
  /* The foot of each flight meets the lower walks. Keep supports
   * below the stair profile and within its steel stringer. */
  for (int k=-1; k<=1; k+=2) {
    mb_box(&MB[K_ACCENT],v3(12.52f*side,.143f,k*4),QI,v3(13.01f,.31f,.17f),3,VAULT_SLATE);
    mb_box(&MB[K_TRIM],v3(12.52f*side,.305f,k*4),QI,v3(13,.072f,.19f),2,VAULT_BRASS);
    for (int i=0; i<4; i++) {
      float x = side*(7.32f+2.91f*i), h = 3.48f-i*.817f;
      mb_box(&MB[K_ACCENT],v3(x,h*.5f,k*4),QI,v3(.57f,h,.17f),2,VAULT_SLATE);
      mb_box(&MB[K_TRIM],v3(x,h-.136f,k*4),QI,v3(.64f,.097f,.23f),2,VAULT_BRASS);
      mb_box(&MB[K_TRIM],v3(x,.465f,k*4),QI,v3(.64f,.096f,.23f),2,VAULT_BRASS);
      if (i < 3) mb_box(lit,v3(x,h-.42f,k*4.092f),QI,v3(.081f,.31f,.046f),1,enamel);
    }
  }
  for (int i=0; i<13; i++) {
    float phase = i*3.37f+side*1.4f;
    float x = side*(6.62f+i*1.09f), z = -11.84f+.28f*sinf(phase);
    vault_crag(x,-.18f,z,.54f+.14f*cosf(phase),.31f+.07f*sinf(phase),phase);
    for (int j=-2; j<=2; j++) {
      float t = phase+j*2.25f;
      vault_sedge(x+j*.17f,z+.22f*cosf(t),.27f+.15f*sinf(t),t);
      if (i%3) vault_sedge(x+j*.19f,-4.56f+.2f*sinf(t),.19f+.09f*cosf(t),-t);
    }
    /* Small stones set into the wet margin beyond the cut. */
    if (i<5) {
      vault_crag(x,-.19f,-9.1f+.33f*sinf(phase),.52f,.31f,phase);
      vault_sedge(x-.24f,-9+.17f*cosf(phase),.36f,phase);
    }
  }
}

static void dress_skyvault(void) {
  vault_compass();
  const float bone[] = { .62f, .71f, .65f };
  for (int side = -1; side <= 1; side += 2) {
    cw_color c = side > 0 ? cw_rgba(.03f,.69f,1,1) : cw_rgba(1,.23f,.04f,1);
    float enamel[] = { c.r*1.7f, c.g, c.b };
    mesh_build lit = {0};
    vault_dial(side,&lit,enamel);
    vault_facade(side,&lit,enamel);
    vault_steps(side,&lit,enamel);
    vault_walks(side,&lit,enamel);
    vault_banks(side,&lit,enamel);
    vault_shore(side);
    vault_overlook(side);
    /* Suspended outer walks. Two arches carry each edge from the
     * abutments onto the piers. Keep supports below the walking plane. */
    for (int k = -1; k <= 1; k += 2) {
      float z = k * 12.85f;
      vault_rail(side,z,&lit,enamel);
      for (int j = 0; j < 2; j++) {
        float x = side * (6.2f + 14.6f*j);
        vault_crag(x, -34, z, 1.9f, 33, x + k);
        mb_box(&MB[K_PILLAR], v3(x,-4.7f,z), QI, v3(1.8f,9,1.65f), 3, bone);
        for (int m = 0; m < 3; m++)
          mb_box(&MB[K_TRIM], v3(x,-1.1f-m*1.23f,z), QI, v3(2,.21f,1.9f), 2, VAULT_BRASS);
      }
      for (int j = 0; j < 16; j++) {
        float a = (j-7.5f)*.098175f, t = -a*.5f;
        t3_quat q = { 0, 0, sinf(t), cosf(t) };
        mb_box(&MB[K_PILLAR], v3(side*13.5f + 10.1f*sinf(a), -11.26f+10.1f*cosf(a), z),
               q, v3(.99f,.84f,.84f), 3, bone);
      }
      for (int j = 0; j < 6; j++) {
        float x = (7.7f+j*2.37f)*side;
        mb_box(&MB[K_TRIM], v3(x,.39f,z), QI, v3(.2f,.94f,.21f), 2, VAULT_BRASS);
        mb_box(&MB[K_METAL], v3(x,.87f,z), QI, v3(.3f,.13f,.32f), 1, enamel);
      }
      mb_box(&MB[K_METAL], v3(13.6f*side,.71f,z), QI, v3(12.2f,.085f,.13f), 2, VAULT_BRASS);
      body_box(v3(13.6f*side,.4f,z), v3(12.2f,.8f,.16f), QI);
    }
    float x = 39 * side;
    vault_arc(K_TRIM, x, 16, 0, 6.1f, .25f, 3.141593f, VAULT_BRASS);
    vault_arc(K_METAL, x, 16, 0, 5.55f, .08f, 3.141593f, enamel);

    for (int k = -1; k <= 1; k += 2) {
      for (int i = 0; i < 5; i++) {
        float h = 18 - i * 2.35f;
        mb_box(&MB[K_PILLAR], v3(x + side*i*.17f, 5+h*.5f, k*(1.7f+i*.55f)), QI, v3(2.6f,h,.51f), 4, bone);
        mb_box(&MB[K_TRIM], v3(36.89f*side, 12, k*(.8f+i*.34f)), QI, v3(.28f,11-i*.78f,.29f), 3, enamel);
      }

      for (int i = 0; i < 12; i++) {
        float t = i*1.76f + side*k;
        vault_crag((22.5f + i*1.61f)*side, -24, k*11.9f, 1.8f+.52f*cosf(t), 23.5f+.4f*sinf(t), t);
      }
      mb_box(&lit,v3(14*side,-.32f,k*12.98f),QI,v3(13,.085f,.1f),2,enamel);
    }
    vault_inlay(&lit, side);
    for (int i = 0; i < 16; i++) {
      float t = i * 2.55f;
      vault_crag(i*.76f-5.7f, -1, -8.9f+side*3.02f, .56f+.17f*cosf(t), 4.8f+.3f*sinf(t), t);
    }
  }
  /* Low fractured slabs hide the underside of the tiled walkway and
   * catch the cool light reflected from the water. */
  for (int j=-3; j<=3; j++) {
    float a = j*2.83f;
    vault_crag(j*1.59f,3.86f,-9.25f+.4f*sinf(a),1.73f+.31f*cosf(a),-.64f+.13f*sinf(2*a),a);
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
    vault_arc(K_TRIM, x+.27f, .85f, 8.9f, 2.64f, .065f, 1.91f, VAULT_BRASS);
    strip(x, 3.23f, 8.9f, .34f, .16f, .45f, cw_rgba(.12f,1,.74f,1), 1.6f);
  }
  accent_light(0, 2.9f, 8.9f, .12f, 1, .72f, 15, 7);
  accent_light(0, 2.6f, -10, .35f, 1, .88f, 29, 9);
}
