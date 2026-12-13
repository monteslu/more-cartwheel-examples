/* Road vehicles have independent chassis and wheel transforms. Local +X
 * points forward, +Z runs along the axles. Dimensions are in metres. */
typedef struct { float x,y,z,c,s; t3_quat q; mesh_build *moving; } vehicle;
static const float
  tyre[] = {.028f,.031f,.037f}, glass[] = {.139f,.32f,.418f},
  alloy[] = {.64f,.67f,.62f}, ivory[] = {.96f,.86f,.63f},
  vermilion[] = {.82f,.076f,.027f}, lagoon[] = {.032f,.42f,.46f},
  ochre[] = {.98f,.43f,.035f}, navy[] = {.053f,.14f,.28f};

static vehicle vehicle_at(float x,float y,float z,float yaw) {
  return (vehicle){x,y,z,cosf(yaw),sinf(yaw),t3_quat_from_axis_angle(v3(0,1,0),yaw),NULL};
}
static t3_vec3 vp(vehicle a,float x,float y,float z) {
  return v3(a.x+x*a.c+z*a.s,a.y+y,a.z-x*a.s+z*a.c);
}
static void panel_box(vehicle a,float x,float y,float z,float w,float h,float d,const float *rgb) {
  int k = rgb==alloy || rgb==glass ? K_METAL : K_PAINT;
  mb_box(a.moving ? a.moving : &MB[k],vp(a,x,y,z),a.q,v3(w,h,d),2,rgb);
}
static void vehicle_face(vehicle a,t3_vec3 p,t3_vec3 q,t3_vec3 r,t3_vec3 s,const float *rgb) {
  mesh_build *b = a.moving ? a.moving : &MB[rgb==alloy ? K_METAL : K_PAINT];
  t3_vec3 n = v3norm(v3cross(v3sub(q,p),v3sub(s,p)));
  t3_vec3 pt[] = {p,q,r,s};
  int v[4];
  for(int i=0;i<4;i++){
    t3_vec3 t=pt[i];
    float u=fabsf(n.x)>.7f ? t.z : t.x, w=fabsf(n.y)>.7f ? t.z : t.y;
    v[i]=mb_vert(b,t,n,u*.5f,w*.5f);
    /* Carry a cool sky reflection above the darker belt line. */
    float light = rgb==glass ? (i<2 ? .22f : 1.38f) : 1;
    mb_color(b,v[i],rgb[0]*light,rgb[1]*light,rgb[2]*light);
  }
  mb_quad(b,v[0],v[1],v[2],v[3]);
}

/* Join two chamfered sections. Shared edges keep the windshield flush
 * with the cowl and let the roof taper in both axes. */
typedef struct { float y,back,nose,half,cut; } section;
static void coachwork(vehicle a,section lo,section hi,const float *rgb,bool cap) {
  t3_vec3 ring[2][8];
  for(int i=0;i<2;i++){
    section f=i ? hi : lo;
    float l=f.back,r=f.nose,w=f.half,c=f.cut;
    float x[]={l+c,r-c,r,r,r-c,l+c,l,l}, z[]={w,w,w-c,-w+c,-w,-w,-w+c,w-c};
    for(int j=0;j<8;j++) ring[i][j]=vp(a,x[j],f.y,z[j]);
  }
  for(int i=0;i<8;i++){
    int j=(i+1)%8;
    vehicle_face(a,ring[0][i],ring[0][j],ring[1][j],ring[1][i],rgb);
  }
  if(cap) for(int i=1;i<7;i+=2) vehicle_face(a,ring[1][0],ring[1][i],ring[1][i+1],ring[1][i+2],rgb);
}

/* Daniel Zhabotinsky's CC BY 4.0 pickup. tools/import-pickup.py bakes
 * transforms, vertex colors and atlas UVs. Load once for the whole map. */
static const float graphite[]={.053f,.061f,.065f};
enum { TRUCK_ENAMEL, TRUCK_TRIM, TRUCK_UTILITY, TRUCK_WINDOWS, TRUCK_WHEEL,
       TRUCK_COCKPIT, BUGGY_TRIM, BUGGY_PAINT, BUGGY_WINDOWS, TRUCK_PARTS };
typedef struct { const t3_geometry *part[TRUCK_PARTS]; } truck_model;

static void pickup_scan(truck_model *model,t3_object *o) {
  static const char *const names[]={"Enamel","Trim","Utility","Windows","Wheel","Cockpit","Buggy","BuggyPaint","BuggyGlass"};
  if(o->type==T3_MESH && o->name)
    for(int i=0;i<TRUCK_PARTS;i++) if(!strcmp(o->name,names[i]))
      model->part[i]=((t3_mesh *)o)->geometry;
  for(int i=0;i<o->child_count;i++) pickup_scan(model,o->children[i]);
}
static void pickup_piece(mesh_build *b,const t3_geometry *g,const float *paint,float yaw) {
  static const float white[]={1,1,1};
  int start=b->nv;
  mb_add_geo(b,g,v3(0,0,0),yaw,v3(1,1,1),paint ? paint : white,1);
  const t3_attribute *col=g->attributes[T3_ATTR_COLOR];
  if(!col || col->type!=T3_FLOAT32 || col->item_size<3) return;
  const float *src=col->array;
  for(int i=start;i<b->nv;i++,src+=col->item_size)
    for(int k=0;k<3;k++) b->col[i*3+k]*=src[k];
}

/* Keep added deck pieces within the matte band of the same atlas. */
static void deck_uv(mesh_build *b,int first) {
  for(int i=first;i<b->nv;i++){
    float *p=b->pos+3*i, *n=b->nor+3*i, *uv=b->uv+2*i;
    uv[0]=.5f+.2f*(fabsf(n[0])>.72f ? p[2] : p[0]);
    uv[1]=.78f+.035f*(fabsf(n[1])>.72f ? p[2] : p[1]-.98f);
  }
}
/* Overlay the baked lenses only while lit. All active strips share one
 * unlit draw, with no light sources or shadow passes per vehicle. */
static void lamp_strip(vehicle a,float x,float y,float z,float h,float w,const float *color) {
  vehicle_face(a,v3(x,y-h/2,z-w/2),v3(x,y-h/2,z+w/2),
                 v3(x,y+h/2,z+w/2),v3(x,y+h/2,z-w/2),color);
}
static cw_node truck_lamps(bool reverse,bool buggy) {
  mesh_build strips={0};
  vehicle a=vehicle_at(0,0,0,0);
  a.moving=&strips;
  const float red[]={1.18f,.003f,.002f},white[]={1.9f,2.1f,2.2f};
  for(int side=-1;side<=1;side+=2){
    if(buggy){
      if(reverse) lamp_strip(a,-2.576f,.866f,.789f*side,.038f,.106f,white);
      else lamp_strip(a,-2.576f,.988f,.789f*side,.143f,.119f,red);
    }else if(reverse) lamp_strip(a,-2.987f,.921f,.829f*side,.042f,.102f,white);
    else {
      const float lens[]={.17f,.001f,.001f};
      lamp_strip(a,-2.984f,1.076f,.829f*side,.242f,.123f,lens);
      lamp_strip(a,-2.984f,.856f,.829f*side,.069f,.123f,lens);
      lamp_strip(a,-2.986f,1.008f,.782f*side,.409f,.023f,red);
      lamp_strip(a,-2.986f,1.008f,.876f*side,.409f,.023f,red);
    }
  }
  if(!reverse && !buggy) lamp_strip(a,-.182f,1.826f,0,.046f,.256f,red);
  t3_material *m=t3_mesh_basic_material_new(0xffffff);
  m->vertex_colors=true;
  m->transparent=true;
  m->blending=T3_ADDITIVE_BLENDING;
  m->depth_write=false;
  cw_node node=ab_draw_mesh(&strips,m);
  t3_release(m);
  cw_node_set(node,"visible",cw_val_bool(false));
  return node;
}
static void truck(const truck_model *model,float x,float z,float yaw,const float *paint,road_kind kind) {
  bool buggy=kind==ROAD_BUGGY, utility=kind==ROAD_UTILITY;
  float half_base=ROAD[kind].axle;
  /* Muted enamel keeps direct sun from flattening the shoulder highlights. */
  float enamel[]={paint[0]*.53f+.012f,paint[1]*.63f+.009f,paint[2]*.64f+.01f};
  paint=enamel;
  vehicle a=vehicle_at(x,0,z,yaw);
  float ground[4]={0};
  if(A.id==ARENA_BATTLE){
    for(int i=0;i<4;i++){
      t3_vec3 p=vp(a,i&1 ? half_base : -half_base,0,i&2 ? .874f : -.874f);
      ground[i]=bg_height(p.x,p.z);
      a.y+=ground[i]*.25f;
    }
  }
  road_vehicle *t=&A.trucks[A.ntrucks++];
  t->home=t->pose=(cw_xform3){v3(x,a.y,z),a.q};
  t->driver=t->gunner=t->cpu_target=-1;
  t->aim_yaw=yaw-1.57079633f;
  t->kind=kind;
  cw_body3d_def bd=cw_body3d_default_def();
  bd.type=CW_BODY_STATIC; /* parked until the first driver gets in */
  bd.position=t->home.p;
  bd.rotation=t->home.q;
  cw_body3d chassis=cw_body3d_create(A.world,&bd);
  cw_vehicle3d_def def=cw_vehicle3d_default_def();
  def.forward=v3(1,0,0);
  def.roll_influence=.29f;
  def.drag=.009f;
  def.mask=~(1u<<2);
  mesh_build shell={0};
  a=vehicle_at(0,0,0,0);
  a.moving=&shell;

  for(int i=0;i<4;i++){
    int side=i&2 ? 1 : -1;
    float axle=i&1 ? half_base : -half_base;
    int k=cw_vehicle3d_def_add_wheel(&def,v3(axle,.552f,side*.874f),i&1 ? 0 : 1);
    cw_wheel3d_def *w=&def.wheels[k];
    w->radius=.39f;
    w->travel=.24f;
    w->grip=ROAD[kind].grip;
    w->hertz=ROAD[kind].hertz;
    w->damping_ratio=.82f;
    w->handbrake=!(i&1);
  }
  pickup_piece(&shell,model->part[buggy ? BUGGY_PAINT : TRUCK_ENAMEL],paint,0);
  pickup_piece(&shell,model->part[buggy ? BUGGY_TRIM : TRUCK_TRIM],NULL,0);
  pickup_piece(&shell,model->part[TRUCK_COCKPIT],NULL,0);
  if(utility) pickup_piece(&shell,model->part[TRUCK_UTILITY],NULL,0);
  mesh_build panes={0};
  pickup_piece(&panes,model->part[buggy ? BUGGY_WINDOWS : TRUCK_WINDOWS],NULL,0);
  t3_material *tint_glass=t3_mesh_physical_material_new(0xffffff);
  tint_glass->vertex_colors=true;
  tint_glass->transparent=true;
  tint_glass->depth_write=false;
  tint_glass->opacity=.34f;
  tint_glass->roughness=.16f;
  tint_glass->metalness=.42f;
  t->windows=ab_draw_mesh(&panes,tint_glass);
  t3_release(tint_glass);
  int deck=shell.nv;
  /* A low platform bridges the inner wheel tubs. Leave the tailgate
   * and the cab clear even when the rear operator turns sideways. */
  float deck_length=buggy ? 1.856f : 2.574f;
  panel_box(a,BED_X,BED_Y-.045f,0,deck_length,.064f,1.402f,tyre);
  for(int i=-4;i<=4;i++) panel_box(a,BED_X,BED_Y-.012f,i*.152f,deck_length-.024f,.024f,.07f,graphite);
  /* The chassis clears the ground at full compression. Keep the heavier
   * frame below the cab so the suspension can absorb off-road landings. */
  float cargo=buggy ? .225f : utility ? .54f : .26f;
  cw_shape3d_def sd=cw_shape3d_default_def();
  sd.density=ROAD[kind].density;
  if(buggy) cw_shape3d_box(chassis,&sd,v3(2.32f,.31f,.796f),(cw_xform3){v3(-.194f,.632f,0),QI});
  else cw_shape3d_box(chassis,&sd,v3(2.845f,.451f,.977f),(cw_xform3){v3(-.135f,.769f,0),QI});
  sd.density=36;
  if(buggy) cw_shape3d_box(chassis,&sd,v3(.68f,.49f,.713f),(cw_xform3){v3(.32f,1.437f,0),QI});
  else cw_shape3d_box(chassis,&sd,v3(.66f,utility ? .47f : .36f,.863f),(cw_xform3){v3(.48f,1.58f,0),QI});
  cw_shape3d_box(chassis,&sd,v3(buggy ? .93f : 1.33f,cargo*.5f,utility ? 1.076f : .89f),(cw_xform3){v3(BED_X,(buggy ? .935f : 1.125f)+cargo*.5f,0),QI});
  cw_vehicle3d_init(&t->car,chassis,&def);
  t3_material *m=t3_mesh_physical_material_new(0xffffff);
  m->vertex_colors=true;
  m->roughness=1;
  m->metalness=.16f;
  tex_apply(m,TEX_TRUCK,1,tune("normal",1),1);
  /* Keep the deck plate and rotating console inside the rear rails. */
  panel_box(a,BED_X,BED_Y+0.016f,0,.69f,.062f,.64f,tyre);
  panel_box(a,BED_X,BED_Y+0.07f,0,.48f,.052f,.46f,alloy);
  panel_box(a,BED_X,BED_Y+0.5f,0,.19f,.84f,.19f,graphite);
  panel_box(a,BED_X,BED_Y+0.56f,0,.218f,.11f,.218f,graphite);
  panel_box(a,BED_X,BED_Y+0.927f,0,.345f,.16f,.388f,alloy);
  deck_uv(&shell,deck);
  mesh_build pod={0};
  vehicle head=vehicle_at(0,0,0,0);
  head.moving=&pod;
  static const float aqua[]={.12f,1.7f,2.2f};
  coachwork(head,(section){-.145f,-.25f,.42f,.118f,.048f},
                 (section){.079f,-.27f,.46f,.154f,.062f},tyre,false);
  coachwork(head,(section){.079f,-.27f,.46f,.154f,.062f},
                 (section){.136f,-.203f,.377f,.092f,.03f},alloy,true);
  /* A tapered, fluted silhouette stays readable from both cameras. */
  const float xring[]={.39f,.51f,.54f,.87f,.9f,1.16f,1.19f,1.30f,1.31f};
  const float radius[]={.092f,.092f,.077f,.066f,.045f,.045f,.066f,.066f,.038f};
  const float *tint[]={navy,alloy,tyre,alloy,navy,alloy,tyre,navy};
  for(int j=0;j<12;j++){
    float a0=j*.523598776f,a1=(j+1)*.523598776f;
    t3_vec3 prev[2];
    for(int i=0;i<9;i++){
      t3_vec3 lo=v3(xring[i],.013f+radius[i]*cosf(a0),radius[i]*sinf(a0));
      t3_vec3 hi=v3(xring[i],.013f+radius[i]*cosf(a1),radius[i]*sinf(a1));
      if(i) vehicle_face(head,prev[0],prev[1],hi,lo,tint[i-1]);
      prev[0]=lo; prev[1]=hi;
    }
  }
  panel_box(head,1.296f,.013f,0,.015f,.086f,.086f,aqua);
  for(int side=-1;side<=1;side+=2){
    panel_box(head,-.226f,-.036f,side*.19f,.093f,.167f,.064f,tyre);
    panel_box(head,.176f,-.011f,side*.15f,.416f,.122f,.038f,navy);
    for(int i=0;i<4;i++)
      panel_box(head,.043f+.085f*i,.013f,side*.172f,.041f,.04f,.012f,alloy);
    panel_box(head,.037f,-.152f,side*.185f,.27f,.21f,.054f,paint);
  }
  panel_box(head,-.27f,.022f,0,.031f,.055f,.167f,navy);
  panel_box(head,-.29f,.022f,0,.012f,.021f,.124f,aqua);
  panel_box(head,.056f,.154f,0,.247f,.045f,.081f,tyre);
  int left;
  deck_uv(&pod,0);
  mb_separate_coplanar(&pod,1,.005f,&left);
  t->pod=ab_draw_mesh(&pod,m);
  pod_pose(t);
  t->body=ab_draw_mesh(&shell,m);
  t->stop_lamps=truck_lamps(false,buggy);
  t->reverse_lamps=truck_lamps(true,buggy);
  truck_pose(t);
  for(int i=0;i<4;i++){
    int side=i&2 ? 1 : -1;
    mesh_build rim={0};
    pickup_piece(&rim,model->part[TRUCK_WHEEL],NULL,side>0 ? CW_PI : 0);
    t->wheels[i]=ab_draw_mesh(&rim,m);
    t3_vec3 hub=def.wheels[i].anchor;
    hub.y=ground[i]-t->pose.p.y+.382f;
    cw_node3d_set_position(t->wheels[i],v3add(t->pose.p,t3_vec3_apply_quat(hub,t->pose.q)));
    cw_node3d_set_quaternion(t->wheels[i],t->pose.q);
  }
  t3_release(m);
}

/* Return over the gunwale into the hull so the seats span an open well. */
static void skiff(float x,float z,float yaw,const float *paint) {
  vehicle a=vehicle_at(x,.3f,z,yaw);
  section water={-.16f,-1.32f,1.21f,.43f,.16f},rim={.314f,-1.52f,1.56f,.656f,.47f};
  coachwork(a,water,rim,paint,false);
  section lip={.373f,-1.54f,1.59f,.679f,.48f},inside={.373f,-1.438f,1.47f,.598f,.423f};
  coachwork(a,rim,lip,ivory,false);
  coachwork(a,lip,inside,ivory,false);
  coachwork(a,inside,(section){.052f,-1.23f,1.24f,.445f,.29f},navy,true);
  for(int i=-1;i<=1;i++){
    panel_box(a,i*.828f,.31f,0,.258f,.065f,1.188f,ivory);
    panel_box(a,i*.828f,.349f,0,.22f,.019f,1.102f,paint);
    panel_box(a,0,.411f,i*.636f,.165f,.097f,.055f,alloy);
  }
  for(int i=-2;i<=2;i++) panel_box(a,0,.064f,i*.16f,2.05f,.021f,.06f,alloy);
  panel_box(a,-1.574f,.274f,0,.201f,.71f,.188f,tyre);
  coachwork(a,(section){.51f,-1.759f,-1.42f,.176f,.047f},
            (section){.767f,-1.698f,-1.411f,.152f,.064f},paint,true);
  body_box(vp(a,0,.056f,0),v3(2.98f,.754f,1.24f),a.q);
}

/* The two cars hang from separate lines over the unplayable gorge.
 * Each cable ends in the crosshead of a pair of rock-mounted pylons. */
static void cable_line(int side) {
  vehicle a=vehicle_at(0,6,side*18,0);
  for(int i=-1;i<=1;i+=2){
    float tower=i*35;
    panel_box(a,tower,-5,0,.57f,18,.57f,navy);
    panel_box(a,tower,3.84f,0,1.18f,.41f,2.55f,alloy);
    panel_box(a,tower,-3,-side*2.6f,.65f,.6f,5.35f,navy);
    panel_box(a,0,4.08f,.54f*i,70,.064f,.064f,tyre);
  }
}

/* Build one rigid mesh per cabin about the running gear. The pivot is
 * at the height of the cables so a braking car stays on both lines. */
static void cabin_mesh(mesh_build *b,const float *paint) {
  vehicle a=vehicle_at(0,-4.08f,0,0);
  a.moving=b;
  for(int i=-1;i<=1;i+=2){
    panel_box(a,0,3.39f,.54f*i,.165f,1.425f,.13f,alloy);
    panel_box(a,0,4.103f,.54f*i,1.426f,.27f,.23f,navy);
  }
  section belt={1.125f,-1.99f,1.99f,1.164f,.33f},top={2.522f,-1.89f,1.89f,1.1f,.3f};
  coachwork(a,(section){0,-1.66f,1.66f,.932f,.21f},belt,paint,false);
  panel_box(a,0,.045f,0,3.34f,.11f,1.857f,navy);
  for(int i=-3;i<=3;i++) panel_box(a,i*.386f,-.039f,0,.128f,.077f,1.75f,alloy);
  coachwork(a,belt,top,glass,false);
  coachwork(a,top,(section){2.745f,-1.793f,1.793f,1.02f,.326f},ivory,true);
  for(int i=-1;i<=1;i+=2){
    panel_box(a,i*1.985f,1.116f,0,.094f,.121f,1.68f,ivory);
    panel_box(a,0,2.52f,i*1.1f,3.19f,.108f,.087f,ivory);
    panel_box(a,0,1.116f,i*1.16f,3.36f,.123f,.09f,ivory);
    for(int j=-1;j<=1;j++) panel_box(a,j*1.589f,1.82f,i*1.13f,.135f,1.505f,.113f,alloy);
    panel_box(a,i*1.94f,1.82f,0,.138f,1.505f,.119f,alloy);
  }
}

void arena_cable_motion(int ticks) {
  /* Twenty seconds in transit and two seconds at each terminal.
   * Quintic easing gives zero velocity and acceleration at both stops.
   * The hanger leans against acceleration with a damped fraction of a/g. */
  enum { RUN=20*60, LEG=RUN+2*60 };
  int phase=(ticks+RUN*2/5)%(2*LEG);
  float t=CW_MIN(phase%LEG,RUN)/(float)RUN;
  float progress=t*t*t*(10+t*(-15+6*t));
  float curvature=60*t*(1-t)*(1-2*t);
  float x=31-62*progress, lean=-.55f*(62.f/(20*20*9.81f))*curvature;
  for(int i=0;i<2;i++){
    int side=i ? 1 : -1;
    int sign=phase<LEG ? side : -side;
    cw_node3d_set_position(A.cabins[i],v3(sign*x,10.08f,side*18));
    cw_node3d_set_quaternion(A.cabins[i],t3_quat_from_axis_angle(v3(0,0,1),sign*lean));
#ifdef ARENA_AUTOPILOT
    A.cabin_x[i]=cw_node3d_position(A.cabins[i]).x;
#endif
  }
}

static void build_cabins(void) {
  t3_material *m=t3_mesh_physical_material_new(0xffffff);
  m->vertex_colors=true;
  m->roughness=.64f;
  m->metalness=.17f;
  tex_apply(m,KM[K_PAINT].tex,1,KM[K_PAINT].normal*tune("normal",1),1);
  for(int i=0;i<2;i++){
    mesh_build b={0};
    cabin_mesh(&b,i ? ochre : vermilion);
    A.cabins[i]=ab_draw_mesh(&b,m);
  }
  t3_release(m);
  arena_cable_motion(0);
}

static void outdoor_vehicles(int id) {
  truck_model model={0};
  t3_gltf *asset=NULL;
  if(id==0 || id==1 || (id==ARENA_BATTLE && bg_have)){
    size_t len=0;
    void *bytes=cw_asset_load("models/pickup.glb",&len);
    if(bytes) asset=t3_gltf_parse(bytes,len,NULL,NULL);
    free(bytes);
    if(asset) pickup_scan(&model,asset->scene);
    for(int i=0;i<TRUCK_PARTS;i++) if(!model.part[i]){
      cw_error("Arena pickup missing part %d",i);
      if(asset) t3_release(asset);
      return;
    }
  }
  switch(id){
    case 0:
      truck(&model,-16,4.55f,-.08f,ochre,ROAD_BUGGY);
      truck(&model,16,-4.55f,3.06159f,ochre,ROAD_BUGGY);
      break;
    case 1:
      truck(&model,-15.12f,4.39f,.03f,lagoon,ROAD_UTILITY);
      truck(&model,15.12f,-4.39f,3.17159f,vermilion,ROAD_UTILITY);
      truck(&model,-4.39f,-15.12f,-1.54f,ochre,ROAD_BUGGY);
      truck(&model,4.39f,15.12f,1.6f,navy,ROAD_BUGGY);
      break;
    case 2:
      skiff(5.88f,2.65f,.035f,ochre);
      skiff(-5.88f,-2.65f,3.17659f,lagoon);
      break;
    case ARENA_BATTLE:
      if(!bg_have) break;
      truck(&model,-85,14,1.13f,vermilion,ROAD_PICKUP);
      truck(&model,85,-14,4.27159f,lagoon,ROAD_PICKUP);
      truck(&model,5.15f,-5.36f,-.74f,ochre,ROAD_BUGGY);
      truck(&model,-35,-59,.43f,navy,ROAD_UTILITY);
      truck(&model,35,59,3.57159f,vermilion,ROAD_UTILITY);
      break;
    case ARENA_SKYVAULT:
      cable_line(-1);
      cable_line(1);
      break;
  }
  if(asset) t3_release(asset);
}
