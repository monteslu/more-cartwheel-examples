/* Distant landmarks stand on the slopes outside the field wall. Use
 * the same footprints to leave room for the background actors. */
typedef struct ridge_site { int wall; float along, radius, half_width, half_depth; } ridge_site;
static const ridge_site ridge_farms[] = {
  {3, 44, 128, 6, 6},  /* mill above Quarry */
  {0,-54, 129, 18, 6}, /* barn and grain bins above Relay */
  {2, 16, 128, 18, 6},
  {1, 73, 131, 15, 6},
};

static bool farm_footprint(float x, float z, float clear) {
  for (size_t i=0; i<sizeof ridge_farms/sizeof *ridge_farms; i++) {
    const ridge_site *site = &ridge_farms[i];
    float along = site->wall < 2 ? x : z;
    float radius = site->wall < 2 ? z : x;
    if (site->wall==0 || site->wall==3) along = -along;
    if (site->wall==0 || site->wall==2) radius = -radius;
    if (fabsf(along-site->along) < site->half_width+clear &&
        fabsf(radius-site->radius) < site->half_depth+clear) return true;
  }
  return false;
}

static void field_mill(wall_frame f, float y) {
  const float chalk[] = {1.68f,1.55f,1.31f}, slate[] = {.21f,.24f,.28f};
  const float oak[] = {.34f,.24f,.15f};
  sk_cyl(&MB[K_WALL],f.cx,y-7,f.cz,5.2f,2.85f,22,20,chalk);
  sk_cyl(&MB[K_CRATE],f.cx,y+14.8f,f.cz,3.44f,3.38f,.5f,20,oak);
  sk_cyl(&MB[K_WALL],f.cx,y+15.3f,f.cz,3.42f,1.8f,2.15f,20,slate);
  sk_cyl(&MB[K_WALL],f.cx,y+17.45f,f.cz,1.83f,.03f,1.14f,20,slate);
  /* Shadowed openings under the cap and a timber gallery. */
  for (int i=0; i<16; i++) {
    float a = f.yaw+i*.39269908f, sn, cs;
    cw_sincos(a,&sn,&cs);
    t3_vec3 c = v3(f.cx-4.94f*sn,y+5.6f,f.cz-4.94f*cs);
    mb_box(&MB[K_CRATE],c,sk_q(a,0),v3(2.04f,.16f,2.4f),4,oak);
    c.x -= 1.07f*sn; c.z -= 1.07f*cs; c.y += .6f;
    mb_box(&MB[K_CRATE],c,sk_q(a,0),v3(.15f,1.2f,.15f),4,oak);
    c.y += .6f;
    mb_box(&MB[K_CRATE],c,sk_q(a,0),v3(2.45f,.15f,.16f),4,oak);
    if (i%4==2) for (int j=0; j<2; j++) {
      float r = 3.69f-.44f*j;
      c = v3(f.cx-r*sn,y+8.35f+4.05f*j,f.cz-r*cs);
      mb_box(&MB[K_CRATE],c,sk_q(a,0),v3(.88f,1.58f,.42f),4,slate);
    }
  }
  farm_piece(f,0,y+15,5,1.2f,1.2f,5.6f,K_CRATE,oak);
  A.mill_yaw = sk_q(f.yaw,0);
  A.mill_hub = v3(f.cx+7.32f*f.nx,y+15,f.cz+7.32f*f.nz);
}

static cw_node ab_draw_mesh(mesh_build *b, t3_material *m);

/* Turn one rigid mesh at six revolutions per minute on the match clock. */
void arena_mill_motion(int ticks) {
  if (!A.sails.id) return;
  float angle = (ticks%600)*(6.2831853f/600);
  t3_quat turn = t3_quat_from_axis_angle(v3(0,0,1),angle);
  cw_node3d_set_quaternion(A.sails,t3_quat_multiply(A.mill_yaw,turn));
#ifdef ARENA_AUTOPILOT
  A.sail_y = t3_vec3_apply_quat(v3(0,1,0),cw_node3d_quaternion(A.sails)).y;
#endif
}

static void field_sails(t3_material *material) {
  const float oak[] = {.34f,.24f,.15f}, linen[] = {2.5f,2.23f,1.76f};
  mesh_build blades = {0};
  /* Offset canvas on the trailing side of each spar, with exposed
   * crossbars at the root. Clear the gallery at the bottom of the arc. */
  for (int i=0; i<4; i++) {
    float a = .63f + i*1.57079633f, sn, cs;
    cw_sincos(a,&sn,&cs);
    t3_quat q = t3_quat_from_axis_angle(v3(0,0,1),a);
    for (int k=0; k<10; k++) {
      float u = k==0 ? 0 : k==1 ? 1.23f : 1.03f;
      float v = k==0 ? 6.65f : k==1 ? 9.5f : 3.85f+(k-2)*1.28f;
      t3_vec3 c = v3(u*cs-v*sn,u*sn+v*cs,k==1 ? .24f : 0);
      t3_vec3 size = k==0 ? v3(.41f,13.3f,.44f) : k==1 ? v3(2.38f,7.35f,.09f) : v3(2.67f,.11f,.14f);
      mb_box(&blades,c,q,size,5,k==1 ? linen : oak);
    }
  }
  A.sails = ab_draw_mesh(&blades,material);
  cw_node3d_set_position(A.sails,A.mill_hub);
  arena_mill_motion(0);
}

static void field_barn(wall_frame f, float y, int id) {
  const float red[] = {1.12f,.25f,.13f}, cream[] = {1.7f,1.56f,1.22f}, roof[] = {.29f,.33f,.38f};
  const float dark[] = {.15f,.12f,.11f}, zinc[] = {1.14f,1.18f,1.13f};
  /* A bank barn has a masonry lower storey cut into the hill.
   * Sliding timber doors open downslope beneath the hayloft. */
  farm_piece(f,-4,y-4.25f,0,20.3f,11.5f,9.4f,K_WALL,cream);
  farm_piece(f,-4,y+4.75f,0,20,6.5f,9,K_CRATE,id==2 ? cream : red);
  for (int j=0; j<2; j++) {
    float s = -9+10*j;
    farm_piece(f,s,y-3.04f,4.74f,5.93f,8.41f,.19f,K_CRATE,dark);
    for (int side=-1; side<=1; side+=2)
      farm_piece(f,s+side*1.54f,y-3.14f,4.86f,2.79f,8.25f,.16f,K_CRATE,side==1 ? red : roof);
    farm_piece(f,s,y+1.15f,4.96f,7.12f,.28f,.79f,K_CRATE,dark);
  }
  if (id!=3) for (int side=-1; side<=1; side+=2) {
    t3_vec3 c = v3(f.cx-4*f.tx+4.81f*f.nx,y+5,f.cz-4*f.tz+4.81f*f.nz);
    t3_quat q = t3_quat_multiply(sk_q(f.yaw,0),t3_quat_from_axis_angle(v3(0,0,1),side*.59f));
    mb_box(&MB[K_CRATE],c,q,v3(.18f,6.77f,.12f),4,cream);
  }
  farm_piece(f,-4,y+1.74f,4.87f,21,.34f,1.35f,K_CRATE,roof);
  if (id==3) {
    /* South ridge drying shed with a flue and louvered shutters. */
    farm_piece(f,2,y+11,0,1.75f,8,1.58f,K_WALL,cream);
    farm_piece(f,2,y+15,0,2.14f,.45f,2.04f,K_WALL,roof);
    for (int j=0; j<5; j++) {
      farm_piece(f,-12+j*4,y+4.87f,4.68f,2.78f,3.62f,.25f,K_CRATE,dark);
      for (int k=0; k<4; k++)
        farm_piece(f,-12+j*4,y+3.62f+.83f*k,4.88f,2.91f,.32f,.28f,K_CRATE,cream);
    }
  } else {
    farm_piece(f,-4,y+11.63f,0,2.18f,2.78f,2.08f,K_CRATE,cream);
    farm_piece(f,-4,y+12.08f,1.06f,1.72f,1.22f,.15f,K_CRATE,dark);
    farm_piece(f,-4,y+13.11f,0,2.68f,.29f,2.56f,K_CRATE,roof);
  }
  if (id!=3) for (int j=0; j<5; j++) {
    float s = -12+j*4;
    farm_piece(f,s,y+5,4.54f,j==2 ? 4 : 1.64f,j==2 ? 5.8f : 1.86f,.16f,K_CRATE,dark);
    farm_piece(f,s,y+5,4.67f,.14f,j==2 ? 5.8f : 1.86f,.15f,K_CRATE,cream);
  }
  for (int j=0; j<6; j++) farm_piece(f,-14+j*4,y+4.75f,4.61f,.22f,6.5f,.23f,K_CRATE,cream);
  farm_piece(f,-4,y+7.82f,4.63f,20.6f,.32f,.31f,K_CRATE,cream);
  for (int side=-1; side<=1; side+=2) {
    t3_vec3 c = v3(f.cx-4*f.tx+side*2.63f*f.nx,y+9.4f,f.cz-4*f.tz+side*2.63f*f.nz);
    mb_box(&MB[K_WALL],c,sk_q(f.yaw,-side*.565f),v3(21.3f,.32f,6.31f),4,roof);
    /* Close the gable at each end. */
    mesh_build *b = &MB[K_CRATE];
    int first = b->nv;
    for (int k=0; k<3; k++) {
      float s = -4+10*side, out = (k-1)*4.5f;
      t3_vec3 p = v3(f.cx+s*f.tx+out*f.nx,y+(k==1 ? 11 : 8),f.cz+s*f.tz+out*f.nz);
      int a = mb_vert(b,p,v3(side*f.tx,0,side*f.tz),out/4,p.y/4);
      mb_color(b,a,cream[0],cream[1],cream[2]);
    }
    mb_tri(b,first+1+side,first+1,first+1-side);
  }
  for (int j=0; j<(id==3 ? 1 : 2); j++) {
    float s = 9.8f+j*5.6f, x = f.cx+s*f.tx, z = f.cz+s*f.tz;
    float h = y+13.6f-j*2.8f;
    sk_cyl(&MB[K_ACCENT],x,y-9,z,2.46f,2.46f,h-y+9,16,zinc);
    for (int k=0; k<4; k++) sk_cyl(&MB[K_ACCENT],x,h-2.6f*k-.18f,z,2.53f,2.53f,.18f,16,roof);
    sk_cyl(&MB[K_ACCENT],x,h,z,2.7f,.49f,1.7f,16,roof);
    sk_cyl(&MB[K_ACCENT],x,h+1.7f,z,.54f,.51f,.76f,8,dark);
  }
}


/* Stagger fruit trees in the gullies at the corners. Keep them out
 * of the background crowd bands, which end at 104 m along each wall. */
static void field_orchard(wall_frame f, int id) {
  uint32_t seed = 7349+id;
  const float bark[] = {.28f,.23f,.15f};
  for (int row=0; row<3; row++) for (int tree=0; tree<6; tree++) {
    float s = 108+4.6f*tree+sk_rnd(&seed);
    float radius = 115+6.3f*row+sk_rnd(&seed)*1.8f;
    float x = f.tx*s-f.nx*radius, z = f.tz*s-f.nz*radius;
    float y = bg_height(x,z), h = 3.4f+sk_rnd(&seed)*2.1f;
    sk_cyl(&MB[K_CRATE],x,y-.35f,z,.23f,.115f,h*.75f,5,bark);
    float tint[] = {.42f+.63f*sk_rnd(&seed),.63f,.2f};
    field_crown(x,y+h*.39f,z,h*.52f,h*.69f,false,tint,&seed);
    field_crown(x+1.08f,y+h*.38f,z-.61f,h*.36f,h*.48f,false,tint,&seed);
  }
}
