/* Distant landmarks stand on the slopes outside the field wall. Use
 * the same footprints to leave room for the background actors. */
typedef struct ridge_site { int wall; float along, radius, half_width, half_depth; } ridge_site;
static const ridge_site ridge_farms[] = {
  {3, 44, 128, 6, 6},  /* mill above Quarry */
  {0,-54, 129, 18, 6}, /* barn and grain bins above Relay */
  {2, 16, 128, 18, 6},
  {1, 73, 131, 15, 6},
};

/* Outcrops sit between the working farms. These half extents include
 * the scree and scrub at the foot, and also reserve the actors' space. */
static const ridge_site ridge_rocks[] = {
  {0,-96,121,15,7}, {0,  0,128,22,7}, {0, 73,120,16,7},
  {1,-83,129,23,7}, {1,-25,119,14,7}, {1, 29,127,17,7},
  {2,-93,120,14,7}, {2,-44,129,19,7}, {2, 72,122,23,7},
  {3,-76,126,21,7}, {3,-12,119,17,7}, {3, 88,127,20,7},
};

/* Split bedrock along the contour. A sunlit shelf pitches gently
 * across the steeper grass, with a darker fractured face below it.
 * Back corners can vanish into the bank. Bury each toe locally. */
static void field_ledge(float x, float z, float rx, float rz, float height,
                        float dip, uint32_t *seed) {
  mesh_build *b=&MB[K_CLAD];
  enum { N=7 };
  t3_vec3 toe[N], seam[N], lip[N], cap[N];
  float y=bg_height(x,z)+height, yaw=sk_rnd(seed)*.9f;
  float shade=.64f+.31f*sk_rnd(seed);
  int centre=mb_vert(b,v3(x,y+.06f*height,z),v3(0,1,0),x/4,z/4);
  mb_color(b,centre,.81f*shade,.83f*shade,.67f*shade);
  for (int i=0;i<N;i++) {
    float sn,cs;
    cw_sincos(yaw+6.2831853f*i/N,&sn,&cs);
    float r=.77f+.23f*sk_rnd(seed), dx=sn*rx*r, dz=cs*rz*r;
    float h=y+dip*(dx+.6f*dz)+height*(.31f*sk_rnd(seed)-.2f);
    toe[i]=v3(x+dx,bg_height(x+dx,z+dz)-.58f,z+dz);
    lip[i]=v3(x+.68f*dx,h-height*(.12f+.25f*sk_rnd(seed)),z+.68f*dz);
    float split=.23f+.09f*sn+.055f*cs;
    seam[i]=v3(x+.93f*dx,lip[i].y-height*split,z+.93f*dz);
    cap[i]=v3(x+.43f*dx,h,z+.43f*dz);
  }
  for (int i=0;i<N;i++) {
    int k=(i+1)%N;
    t3_vec3 d=v3sub(lip[k],lip[i]), n=v3norm(v3(-d.z,0,d.x));
    float light=shade*(.55f+.34f*sk_rnd(seed));
    int a=b->nv;
    for (int j=0;j<2;j++) {
      int c=j?k:i;
      t3_vec3 p=toe[c], q=lip[c], t=cap[c];
      t3_vec3 m=seam[c];
      /* Round the weathered shoulders, retaining a sharp break
       * where a lower layer has flaked away. */
      t3_vec3 radial=v3norm(v3((p.x-x)/rx,.24f,(p.z-z)/rz));
      t3_vec3 flank=v3norm(v3add(n,v3scale(radial,.85f)));
      float u=(p.x*n.z-p.z*n.x)/1.8f;
      float pitch=dip*u;
      int v=mb_vert(b,p,flank,u,p.y-pitch);
      mb_color(b,v,.16f,.15f,.13f);
      v=mb_vert(b,m,flank,u,m.y-pitch);
      mb_color(b,v,.37f*light,.33f*light,.28f*light);
      t3_vec3 slope=v3norm(v3add(flank,v3(0,.19f,0)));
      v=mb_vert(b,m,slope,u,m.y-pitch);
      mb_color(b,v,.91f*shade,.87f*shade,.76f*shade);
      v=mb_vert(b,q,slope,u,q.y-pitch);
      mb_color(b,v,light,light*.94f,light*.88f);
      v=mb_vert(b,t,v3norm(v3add(flank,v3(0,1.4f,0))),u,t.y-pitch);
      mb_color(b,v,shade,shade*.96f,shade*.89f);
      v=mb_vert(b,t,v3(0,1,0),t.x/4,t.z/4);
      mb_color(b,v,shade,shade*.98f,shade*.82f);
    }
    mb_quad(b,a,a+6,a+7,a+1);
    mb_quad(b,a+2,a+8,a+9,a+3);
    mb_quad(b,a+3,a+9,a+10,a+4);
    mb_tri(b,a+5,a+11,centre);
  }
}

static void field_outcrops(void) {
  uint32_t seed=1381, scrub=8756;
  for (size_t i=0;i<sizeof ridge_rocks/sizeof *ridge_rocks;i++) {
    const ridge_site *s=&ridge_rocks[i];
    wall_frame f=wall_of(s->wall,s->radius);
    float w=s->half_width, dip=(sk_rnd(&seed)-.5f)*.73f;
    for (int j=0;j<8;j++) {
      float t=(j+sk_rnd(&seed))*.25f-1;
      float size=1-.59f*fabsf(t);
      float along=s->along+t*(w-3);
      float out=sk_rnd(&seed)*5-2.5f;
      float x=f.cx+f.tx*along+f.nx*out, z=f.cz+f.tz*along+f.nz*out;
      float width=w*size*(.22f+.2f*sk_rnd(&seed));
      float r=CW_MIN(w-fabsf(along-s->along),width);
      float h=size*(1.9f+4.3f*sk_rnd(&seed));
      field_ledge(x,z,s->wall<2?r:4,s->wall<2?4:r,h,dip,&seed);
      /* Thin strata and loose fragments follow the bottom of the
       * main exposure. Offset their seams from the upper blocks. */
      if (j%2==1) {
        float low=3.2f+.6f*sk_rnd(&seed), reach=r*.83f;
        field_ledge(f.cx+f.tx*along+f.nx*low,f.cz+f.tz*along+f.nz*low,
                    s->wall<2?reach:2.7f,s->wall<2?2.7f:reach,.62f*h,dip,&seed);
      }
      float foot=s->half_depth-2.19f+.24f*sk_rnd(&seed);
      x=f.cx+f.tx*along+f.nx*foot;
      z=f.cz+f.tz*along+f.nz*foot;
      if (sk_rnd(&seed)<.52f) {
        float tint[]={.24f+.31f*sk_rnd(&seed),.49f,.18f};
        float bush=1.2f+sk_rnd(&seed)*1.6f;
        field_crown(x,bg_height(x,z),z,.95f,bush,false,tint,&seed);
      } else {
        float size_stone=.59f+.66f*sk_rnd(&seed);
        field_stone(x,z,size_stone,&seed);
      }
      /* Colonies on the exposed side of the seam break up its base.
       * Give each patch a separate stream from the underlying geology. */
      float drift=sk_rnd(&scrub)*2-1;
      for (int k=0;k<3;k++) {
        float offset=drift+.93f*(k-1);
        float u=x+f.tx*offset+f.nx*.75f, v=z+f.tz*offset+f.nz*.75f;
        float radius=.48f+.25f*sk_rnd(&scrub);
        if (k==0 || drift<-.6f) field_stone(u,v,radius,&scrub);
        else {
          float tint[]={.31f+.42f*sk_rnd(&scrub),.57f,.18f};
          field_crown(u,bg_height(u,v),v,radius,radius*(2.3f+.62f*k),false,tint,&scrub);
        }
      }
    }
  }
}

static bool ridge_occupied(const ridge_site *sites, size_t count, float x, float z, float clear) {
  for (size_t i=0; i<count; i++) {
    const ridge_site *site = &sites[i];
    float along = site->wall < 2 ? x : z;
    float radius = site->wall < 2 ? z : x;
    if (site->wall==0 || site->wall==3) along = -along;
    if (site->wall==0 || site->wall==2) radius = -radius;
    if (fabsf(along-site->along) < site->half_width+clear &&
        fabsf(radius-site->radius) < site->half_depth+clear) return true;
  }
  return false;
}

static bool farm_footprint(float x, float z, float clear) {
  return ridge_occupied(ridge_farms,sizeof ridge_farms/sizeof *ridge_farms,x,z,clear) ||
         ridge_occupied(ridge_rocks,sizeof ridge_rocks/sizeof *ridge_rocks,x,z,clear);
}

static void field_mill(wall_frame f, float y) {
  const float chalk[] = {1.68f,1.55f,1.31f}, slate[] = {.21f,.24f,.28f};
  const float oak[] = {.34f,.24f,.15f};
  mesh_build *stone=&MB[K_WALL];
  int start=stone->nv;
  sk_cyl(stone,f.cx,y-7,f.cz,5.2f,2.85f,22,20,chalk);
  /* Six repeats around the tower, with rain staining below the
   * eaves and a darker skirt where the masonry meets the bank. */
  for (int i=start;i<stone->nv;i++) {
    float u=stone->uv[2*i]*.3f;
    float stain=.89f+.07f*cw_sin(3.141593f*u)+.04f*cw_sin(15.707963f*u);
    float tone=stain*(stone->pos[3*i+1]<y ? .46f : .95f);
    stone->uv[2*i]=u;
    mb_color(stone,i,chalk[0]*tone,chalk[1]*tone,chalk[2]*tone);
  }
  /* Return the projecting cornice to the masonry. From below the
   * slopes of the roof are back-facing and the soffit is visible. */
  sk_cyl(&MB[K_CRATE],f.cx,y+14.54f,f.cz,2.78f,3.44f,.26f,20,oak);
  sk_cyl(&MB[K_CRATE],f.cx,y+14.8f,f.cz,3.44f,3.42f,.5f,20,oak);
  sk_cyl(&MB[K_WALL],f.cx,y+15.3f,f.cz,3.42f,1.8f,2.15f,20,slate);
  sk_cyl(&MB[K_WALL],f.cx,y+17.45f,f.cz,1.8f,.03f,1.14f,20,slate);
  sk_cyl(&MB[K_CRATE],f.cx,y+5.39f,f.cz,5.98f,6.12f,.28f,32,oak);
  /* Shadowed openings under the cap and a timber gallery. */
  for (int i=0; i<16; i++) {
    float a = f.yaw+i*.39269908f, sn, cs;
    cw_sincos(a,&sn,&cs);
    t3_vec3 c = v3(f.cx-4.94f*sn,y+5.6f,f.cz-4.94f*cs);
    mb_box(&MB[K_CRATE],c,sk_q(a,0),v3(2.46f,.16f,2.4f),4,oak);
    /* Knee braces carry the gallery from the masonry to its outer rim. */
    t3_vec3 foot = v3(f.cx-4.88f*sn,y+4.31f,f.cz-4.88f*cs);
    mb_box(&MB[K_CRATE],foot,sk_q(a,-.72f),v3(.23f,3.42f,.24f),4,oak);
    c.x -= 1.07f*sn; c.z -= 1.07f*cs; c.y += .6f;
    mb_box(&MB[K_CRATE],c,sk_q(a,0),v3(.15f,1.2f,.15f),4,oak);
    c.y += .6f;
    mb_box(&MB[K_CRATE],c,sk_q(a,0),v3(2.45f,.15f,.16f),4,oak);
    wall_frame face={a,-sn,-cs,cs,-sn,f.cx,f.cz};
    if (i%4==2) for (int j=0; j<2; j++) {
      float r=3.64f-.43f*j, centre=y+8.35f+4.05f*j;
      farm_piece(face,0,centre,r,1.08f,1.64f,.26f,K_CRATE,slate);
      farm_piece(face,0,centre-.86f,r+.1f,1.43f,.18f,.47f,K_WALL,chalk);
      farm_piece(face,0,centre+.84f,r-.02f,1.38f,.21f,.4f,K_CRATE,oak);
      farm_piece(face,0,centre+.13f,r+.16f,1.12f,.1f,.1f,K_CRATE,chalk);
      farm_piece(face,0,centre,r+.17f,.1f,1.6f,.1f,K_CRATE,chalk);
    }
    if (i%8==0) {
      farm_piece(face,0,y+7.09f,3.79f,1.68f,2.86f,.31f,K_CRATE,oak);
      farm_piece(face,0,y+8.54f,3.66f,2.18f,.26f,.61f,K_WALL,chalk);
      for (int j=0;j<2;j++)
        farm_piece(face,0,y+6.11f+j*1.85f,3.99f,1.72f,.15f,.14f,K_CRATE,slate);
    }
  }
  /* Cast-iron bearing cheeks frame the axle above the gallery. */
  farm_piece(f,0,y+15,3.1f,2.09f,2.24f,1.41f,K_CRATE,slate);
  farm_piece(f,0,y+15,5,.94f,.94f,4.85f,K_CRATE,oak);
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
  const float oak[] = {.34f,.24f,.15f}, iron[] = {.19f,.18f,.17f};
  mesh_build blades = {0};
  mb_box(&blades,v3(0,0,0),QI,v3(1.54f,1.54f,1.21f),4,iron);
  mb_box(&blades,v3(0,0,-.71f),QI,v3(.86f,.86f,.34f),4,oak);
  for (int i=0; i<4; i++) {
    float a = .63f + i*1.57079633f;
    t3_quat q = t3_quat_from_axis_angle(v3(0,0,1),a);
    mb_box(&blades,t3_vec3_apply_quat(v3(0,6.97f,0),q),q,v3(.38f,12.72f,.4f),5,oak);
    /* A tapering ladder with three uncovered bays at the root. */
    for (int k=0; k<=10; k++) {
      float width=2.04f+.055f*k;
      t3_vec3 c=v3(.5f*width-.18f,3.1f+k,0);
      mb_box(&blades,t3_vec3_apply_quat(c,q),q,v3(width+.36f,.105f,.13f),5,oak);
    }
    t3_quat rail=t3_quat_multiply(q,t3_quat_from_axis_angle(v3(0,0,1),-.055f));
    mb_box(&blades,t3_vec3_apply_quat(v3(2.14f,8.1f,0),q),rail,v3(.105f,10.16f,.14f),5,oak);
    /* Bow the cloth between the battens and narrow the trailing edge
     * at each billow. The field sees the local -Z face of the wheel. */
    enum { COLS=5, ROWS=15 };
    t3_vec3 grid[ROWS][COLS];
    for (int j=0;j<ROWS;j++) {
      float v=6.1f+.5f*j, width=1.86f+.055f*(v-3.1f);
      for (int k=0;k<COLS;k++) {
        float u=k*.25f, belly=4*u*(1-u);
        float bow=(j&1) ? .105f : 0;
        grid[j][k]=t3_vec3_apply_quat(v3(.08f+u*(width-.08f-bow),v,-.07f-bow-.29f*belly),q);
      }
    }
    for (int j=0;j<ROWS;j++) for (int k=0;k<COLS;k++) {
      t3_vec3 du=v3sub(grid[j][k==COLS-1?k:k+1],grid[j][k?k-1:0]);
      t3_vec3 dv=v3sub(grid[j==ROWS-1?j:j+1][k],grid[j?j-1:0][k]);
      float tint=(j==0 || j==ROWS-1 || k==COLS-1) ? .68f : (j&1) ? 1 : .87f;
      int id=mb_vert(&blades,grid[j][k],v3norm(v3cross(dv,du)),.32f+.017f*k,.044f+.008f*j);
      mb_color(&blades,id,3.05f*tint,2.84f*tint,2.41f*tint);
      if (j && k) mb_quad(&blades,id-COLS-1,id-1,id,id-COLS);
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

static float grove_cover(float angle) {
  return cw_clampf(.5f+.58f*cw_sin(11*angle)+.35f*cw_sin(28*angle+.4f),0,1);
}

/* Continue the perimeter of the 1.25 m grid into a folded upland.
 * The first ring reuses every boundary sample. Further out the square
 * eases into a circle, with a lower wooded ridge in front of the rock.
 * This is scenery only, outside the playable field and crowd bands. */
static void field_upland(t3_material *material) {
  enum { SIDE=(BG_N-1)/2, N=4*SIDE, ROWS=14 };
  mesh_build b={0};
  t3_vec3 (*grid)[ROWS]=malloc(N*sizeof *grid);
  if (!grid) return;
  uint32_t seed=93261;
  for (int i=0;i<N;i++) {
    float along=BG_ORG+(i%SIDE)*2*BG_SP;
    int side=i/SIDE;
    float x=side==0 ? along : side==1 ? -BG_ORG : side==2 ? -along : BG_ORG;
    float z=side==0 ? BG_ORG : side==1 ? along : side==2 ? -BG_ORG : -along;
    float edge=sqrtf(x*x+z*z), a=cw_atan2(x,z);
    float start=bg_height(x,z), crag=sk_rnd(&seed)-.5f;
    for (int j=0;j<ROWS;j++) {
      float t=(float)j/(ROWS-1), d=t*(.52f+.48f*t);
      float r=edge+(386-edge)*d;
      float u=a+.116f*t+.023f*cw_sin(9*a+4*t);
      float wave=.5f+.27f*cw_sin(5*u+.3f)+.16f*cw_sin(11*u-1.3f)+.07f*cw_sin(23*u);
      float shoulder=.5f+.29f*cw_sin(6*a-.4f)+.21f*cw_sin(13*a+1);
      float foothill=cw_clampf(1-4*fabsf(t-.37f-.06f*cw_sin(7*a)),0,1);
      float rise=cw_clampf((t-.51f)*2.25f,0,1);
      float fold=5*fabsf(cw_sin(28*u))+2*fabsf(cw_sin(67*u+.7f))+1.4f*fabsf(cw_sin(113*u));
      float h=start+(12-start)*cw_clampf(3*t,0,1);
      h+=foothill*(13+32*shoulder+1.8f*crag);
      h+=rise*(25+68*wave+fold+2*crag);
      grid[i][j]=j ? v3(x*r/edge,h,z*r/edge) : v3(x,start,z);
    }
  }
  for (int i=0;i<N;i++) for (int j=0;j<ROWS;j++) {
    t3_vec3 p=grid[i][j];
    t3_vec3 across=v3sub(grid[(i+1)%N][j],grid[(i+N-1)%N][j]);
    t3_vec3 slope=v3sub(grid[i][CW_MIN(j+1,ROWS-1)],grid[i][CW_MAX(j-1,0)]);
    t3_vec3 n=v3norm(v3cross(across,slope));
    int v=mb_vert(&b,p,n,(p.x+.4f*p.y)/16,(p.z+.3f*p.y)/16);
    float distance=cw_clampf((j-6)*.17f,0,1);
    float rock=cw_clampf((p.y-58)*.033f+.7f*(1-n.y),0,1)*distance;
    float tint=.65f+.24f*sk_rnd(&seed)+.12f*cw_sin(p.x*.118f+p.z*.027f);
    if (j>=2 && j<=6) tint*=1-.61f*grove_cover(6.2831853f*i/N);
    mb_color(&b,v,tint*(.27f-.12f*distance+.18f*rock),tint*(.41f-.18f*distance+.12f*rock),
             tint*(.39f+.38f*distance+.12f*rock));
  }
  for (int i=0;i<N;i++) {
    int a=i*ROWS, c=((i+1)%N)*ROWS;
    /* Split only the inner edge back to 1.25 m. The other rows need
     * half as many samples and meet the corners on the same indices. */
    t3_vec3 q=v3scale(v3add(grid[i][0],grid[(i+1)%N][0]),.5f);
    q.y=bg_height(q.x,q.z);
    int v=mb_vert(&b,q,v3(0,1,0),q.x/16,q.z/16);
    mb_color(&b,v,.24f,.35f,.32f);
    mb_tri(&b,a,v,a+1);
    mb_tri(&b,v,c+1,a+1);
    mb_tri(&b,v,c,c+1);
    for (int j=1;j<ROWS-1;j++) mb_quad(&b,a+j,c+j,c+j+1,a+j+1);

    /* Stagger stands down the near slope. Each fir is a broken
     * silhouette facing inwards, rooted along an edge of the mesh. */
    float grove=grove_cover(6.2831853f*i/N);
    if (grove<.48f) continue;
    for (int j=3;j<=6;j++) {
      if (sk_rnd(&seed)>(j==3 ? .28f : .69f)) continue;
      for (int tree=0;tree<2;tree++) {
        float offset=sk_rnd(&seed);
        t3_vec3 start=grid[i][j], end=tree ? grid[i][j-1] : grid[(i+1)%N][j];
        t3_vec3 root=v3add(start,v3scale(v3sub(end,start),offset));
        float h=2.3f+3.9f*sk_rnd(&seed)+1.27f*grove;
        float w=h*(.20f+.16f*sk_rnd(&seed));
        t3_vec3 n=v3norm(v3(-root.x,0,-root.z)), right=v3(n.z,0,-n.x);
        float value=.65f+.52f*sk_rnd(&seed);
        int last[2]={0};
        /* Join alternating boughs and notches as one strip. Bend
         * the normals towards the sides so the sun picks out a rim. */
        for (int k=0;k<10;k++) {
          float t=k/9.f;
          int row[2];
          for (int side=0;side<2;side++) {
            float sign=side ? 1 : -1;
            float r=w*(1-t*.97f)*(k%2 ? .69f : 1.08f)*(.63f+.68f*sk_rnd(&seed));
            float y=h*(t*1.17f-.17f+(sk_rnd(&seed)-.5f)*.104f);
            t3_vec3 p=v3add(root,v3scale(right,r*sign));
            p.y+=y;
            t3_vec3 normal=v3add(n,v3scale(right,sign*1.25f));
            normal.y=.35f+.73f*t;
            int idx=mb_vert(&b,p,v3norm(normal),side,t);
            float f=value*(.32f+.66f*t+.16f*sk_rnd(&seed));
            mb_color(&b,idx,.29f*f,.51f*f,.42f*f);
            row[side]=idx;
          }
          if (k) mb_quad(&b,last[0],last[1],row[1],row[0]);
          last[0]=row[0];
          last[1]=row[1];
        }
      }
    }
  }
  free(grid);
  t3_geometry *g=mb_finish(&b);
  t3_mesh *mesh=t3_mesh_new(g,material);
  mesh->base.cast_shadow=false;
  mesh->base.receive_shadow=true;
  cw_node node=cw_node_new("MeshInstance3D","Upland");
  cw_node_add_child(A.root,node);
  cw_mesh3d_set_procedural(node,mesh);
  t3_release(g);
  arena_release_mesh(mesh);
}
