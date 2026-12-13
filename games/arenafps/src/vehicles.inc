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

/* Pressed panels share a shoulder line, but the nose falls toward the
 * grille and each wheel opening has its own lip and recessed liner. */
static const float graphite[]={.053f,.061f,.065f}, pewter[]={.23f,.25f,.245f},
  recess[]={.009f,.012f,.015f}, tread[]={.043f,.042f,.04f};
static void mirrored_face(vehicle a,int side,t3_vec3 p,t3_vec3 q,t3_vec3 r,t3_vec3 s,const float *color) {
  if(side>0) vehicle_face(a,p,q,r,s,color);
  else vehicle_face(a,q,p,s,r,color);
}
/* Map a whole part at once so no triangle interpolates between atlas
 * bands. Leave padding for mip filtering at the borders. */
typedef enum { COAT, SPLASH, TRIM } truck_finish;
static void truck_uv(mesh_build *b,int first,truck_finish finish) {
  for(int i=first;i<b->nv;i++){
    float *p=b->pos+3*i, *n=b->nor+3*i, *uv=b->uv+2*i;
    float x=p[0], y=p[1], z=p[2];
    if(finish==SPLASH){
      uv[0]=.5f+x*.2f;
      uv[1]=.04f+(y-.28f)*.2f;
      /* A warm undercoat keeps the lower panels from becoming black
       * under overcast light, particularly on the blue trucks. */
      float dust=cw_clampf((.92f-y)*.8f,0,.5f);
      float *c=b->col+3*i;
      c[0]+=(.225f-c[0])*dust;
      c[1]+=(.157f-c[1])*dust;
      c[2]+=(.104f-c[2])*dust;
    }else{
      float u=fabsf(n[0])>.72f ? z : x;
      float v=fabsf(n[1])>.72f ? z : y-.98f;
      uv[0]=.5f+.2f*u;
      uv[1]=finish==COAT ? .52f+.15f*v : .78f+.038f*v;
    }
  }
}

static float bonnet(float x) {
  float t=cw_clampf((x-1.06f)/1.24f,0,1);
  return 1.205f-.045f*t-.085f*t*t;
}
static void truck_skin(vehicle a,const float *paint) {
  /* Sample each arch from sill to crown and back. The vertical creases
   * below each shoulder carry a narrow highlight into the door skins. */
  static const float arc[][2]={
    {-.555f,.455f},{-.53f,.627f},{-.46f,.79f},{-.341f,.922f},{-.196f,.993f},
    {0,1.014f},{.196f,.993f},{.341f,.922f},{.46f,.79f},{.53f,.627f},{.555f,.455f}
  };
  for(int side=-1;side<=1;side+=2){
    t3_vec3 prev[9]={0};
    int prior_rib[4]={-1,-1,-1,-1};
    /* Two inset door stations separate the flares at the axle ends. */
    for(int station=0;station<28;station++){
      bool door=station==13 || station==14;
      int i=station<13 ? station : station-2;
      bool arch=!door && i>=2 && i<=23;
      int j=arch ? (i-2)%11 : 0;
      bool end=i==0 || i==25;
      float x=door ? (station==13 ? -.785f : .785f) : arch ? (i<13 ? -1.47f : 1.47f)+arc[j][0] :
        i==0 ? -2.29f : i==1 ? -2.18f : i==24 ? 2.17f : 2.295f;
      float bottom=arch ? .455f+.90f*(arc[j][1]-.455f) : end ? .67f : .49f;
      float top=bonnet(x);
      float w=end ? .78f : .962f;
      float flare=arch ? .068f : 0;
      t3_vec3 row[]={
        v3(x,bottom,side*.64f),
        v3(x,bottom,side*(w+flare-.02f)),
        v3(x,bottom+.044f,side*(w+flare)),
        v3(x,bottom+(top-bottom)*.23f,side*(w+flare*.87f+.009f)),
        v3(x,bottom+(top-bottom)*.43f,side*(w+flare*.75f-.012f)),
        v3(x,bottom+(top-bottom)*.56f,side*(w+flare*.52f-.009f)),
        v3(x,top-.081f,side*(w+.014f)),
        v3(x,top-.044f,side*(w+.005f)),
        v3(x,top,side*(w-.058f))
      };
      for(int k=1;i && k<9;k++){
        const float *tint=k==1 ? recess : k==2 ? graphite : paint;
        mirrored_face(a,side,prev[k-1],row[k-1],row[k],prev[k],tint);
        truck_uv(a.moving,a.moving->nv-4,k<=2 ? TRIM : SPLASH);
      }
      /* Crown the hood between the outer shoulder and two raised ribs. */
      if(i>=14){
        float x0=prev[8].x;
        t3_vec3 left=prev[8], right=row[8];
        const float z[]={.655f,.535f,.445f,0};
        const float rise[]={.022f,.067f,.072f,.081f};
        for(int k=0;k<4;k++){
          float ramp0=cw_clampf((2.295f-x0)*2.75f,0,1)*cw_clampf((x0-.91f)*3.8f,0,1);
          float ramp1=cw_clampf((2.295f-x)*2.75f,0,1)*cw_clampf((x-.91f)*3.8f,0,1);
          t3_vec3 l=v3(x0,bonnet(x0)+rise[k]*ramp0,side*z[k]);
          t3_vec3 r=v3(x,top+rise[k]*ramp1,side*z[k]);
          mirrored_face(a,side,left,right,r,l,paint);
          int face=a.moving->nv-4;
          truck_uv(a.moving,face,COAT);
          /* Blend the highlight along each pressed rib while keeping
           * the folds across the hood sharp. Winding flips on the left. */
          if(prior_rib[k]>=0){
            for(int edge=0;edge<2;edge++){
              int l=edge ? 3 : 0, r=edge ? 2 : 1;
              float *a0=a.moving->nor+3*(prior_rib[k]+(side>0 ? r : l));
              float *a1=a.moving->nor+3*(face+(side>0 ? l : r));
              t3_vec3 n=v3norm(v3(a0[0]+a1[0],a0[1]+a1[1],a0[2]+a1[2]));
              a0[0]=a1[0]=n.x; a0[1]=a1[1]=n.y; a0[2]=a1[2]=n.z;
            }
          }
          prior_rib[k]=face;
          left=l; right=r;
        }
      }
      for(int k=0;k<9;k++) prev[k]=row[k];
    }
    int trim=a.moving->nv;
    for(int end=-1;end<=1;end+=2){
      float axle=end*1.47f;
      for(int j=1;j<11;j++){
        t3_vec3 ring[2][4];
        for(int k=0;k<2;k++){
          float dx=arc[j-1+k][0], dy=.9f*(arc[j-1+k][1]-.455f);
          const float radius[]={.865f,.865f,.916f,1.014f};
          const float width[]={.667f,1.033f,1.061f,1.037f};
          for(int n=0;n<4;n++)
            ring[k][n]=v3(axle+dx*radius[n],.455f+dy*radius[n],side*width[n]);
        }
        for(int k=1;k<4;k++)
          mirrored_face(a,side,ring[0][k-1],ring[1][k-1],ring[1][k],ring[0][k],
            k==1 ? recess : k==2 ? tyre : graphite);
      }
      panel_box(a,axle,.65f,side*.633f,1.069f,.614f,.06f,recess);
      panel_box(a,axle-.51f,.405f,side*.891f,.048f,.238f,.29f,tyre);
    }
    panel_box(a,0,.432f,side*.926f,1.811f,.105f,.128f,graphite);
    panel_box(a,0,.383f,side*1.001f,1.69f,.066f,.162f,tyre);
    panel_box(a,0,.405f,side*1.079f,1.57f,.015f,.029f,pewter);
    panel_box(a,-.728f,.842f,side*.947f,.022f,.684f,.079f,recess);
    panel_box(a,-.523f,.842f,side*.946f,.013f,.692f,.076f,tyre);
    panel_box(a,.781f,.843f,side*.946f,.013f,.692f,.076f,tyre);
    panel_box(a,-.342f,1.082f,side*.984f,.236f,.073f,.032f,tyre);
    panel_box(a,-.342f,1.095f,side*1.004f,.19f,.034f,.031f,pewter);
    panel_box(a,.716f,1.044f,side*.994f,.118f,.091f,.035f,graphite);
    panel_box(a,.715f,1.068f,side*1.014f,.092f,.014f,.011f,ochre);
    truck_uv(a.moving,trim,TRIM);
  }
}

/* Round shoulders, recessed dark hubs and seven spokes replace the
 * solid disc. Wheel geometry turns with the suspension's axle frame. */
static void wheel(vehicle a,float x,float y,int side) {
  const float radius[]={.213f,.351f,.38f,.393f,.393f,.381f,.345f,.242f,.229f,.208f,.198f,.074f,.074f,.006f};
  const float depth[]={.662f,.662f,.69f,.721f,.942f,.976f,1.001f,1.003f,1.013f,1.013f,.944f,.944f,1.02f,1.02f};
  const float *color[]={tyre,tyre,tyre,tread,tread,tread,tyre,tyre,pewter,graphite,recess,recess,pewter,graphite};
  t3_vec3 prev[14]={0};
  for(int j=0;j<=28;j++){
    float theta=side*j*(2*CW_PI/28),c=cosf(theta),s=sinf(theta);
    t3_vec3 last={0},old={0};
    for(int i=0;i<14;i++){
      t3_vec3 p=vp(a,x+c*radius[i],y+s*radius[i],side*depth[i]);
      if(i && j){
        vehicle_face(a,old,last,p,prev[i],color[i]);
        int first=a.moving->nv-4;
        if(i>=2 && i<=6){
          for(int k=0;k<4;k++){
            float *uv=a.moving->uv+2*(first+k);
            uv[0]=(j-(k==0 || k==3 ? 1 : 0))/28.f;
            int ring=i-(k<2 ? 1 : 0);
            uv[1]=.92f+(depth[ring]-.83f)*.36f;
            /* A continuous rounded shoulder stops the sun catching each
             * polygon separately when the tire turns. */
            float *pos=a.moving->pos+3*(first+k), *nor=a.moving->nor+3*(first+k);
            float run=depth[ring+1]-depth[ring-1];
            float rise=radius[ring+1]-radius[ring-1];
            t3_vec3 n=v3norm(v3((pos[0]-x)*run,(pos[1]-y)*run,-side*radius[ring]*rise));
            nor[0]=n.x; nor[1]=n.y; nor[2]=n.z;
          }
        }else truck_uv(a.moving,first,i==8 || i==13 ? COAT : TRIM);
      }
      old=prev[i]; prev[i]=last=p;
    }
  }
  int spokes=a.moving->nv;
  for(int j=0;j<7;j++){
    float t=j*(2*CW_PI/7);
    t3_quat q=t3_quat_from_axis_angle(v3(0,0,1),t);
    mb_box(a.moving,vp(a,.139f*cosf(t),.139f*sinf(t),side*.982f),q,v3(.149f,.048f,.048f),1,pewter);
    mb_box(a.moving,vp(a,.056f*cosf(t),.056f*sinf(t),side*1.024f),q,v3(.021f,.021f,.021f),1,alloy);
  }
  truck_uv(a.moving,spokes,COAT);
}
/* The interior shares the opaque body batch. Only the glass has its own
 * material, so neither the driver nor the opposite door needs alpha sorting. */
static void cab_interior(vehicle a) {
  static const float leather[]={.085f,.064f,.047f}, piping[]={.36f,.233f,.114f};
  panel_box(a,.134f,.887f,0,1.466f,.037f,1.694f,tyre);
  panel_box(a,-.614f,1.031f,0,.074f,.314f,1.62f,graphite);
  panel_box(a,.81f,1.031f,0,.122f,.314f,1.62f,graphite);
  panel_box(a,.066f,1.79f,0,1.17f,.04f,1.39f,tyre);
  panel_box(a,.775f,1.19f,0,.398f,.118f,1.49f,tyre);
  panel_box(a,.58f,1.241f,DRIVER_Z,.173f,.114f,.423f,tyre);
  panel_box(a,.452f,1.21f,DRIVER_Z,.168f,.088f,.088f,tyre);
  panel_box(a,.385f,1.239f,DRIVER_Z,.048f,.075f,.32f,tyre);
  panel_box(a,.351f,1.239f,DRIVER_Z,.036f,.091f,.116f,alloy);
  for(int i=0;i<20;i++){
    t3_vec3 u=steering_rim(i*.31415927f),v=steering_rim((i+1)*.31415927f);
    t3_quat tilt=t3_quat_from_axis_angle(v3(0,0,1),.368f);
    t3_quat spin=t3_quat_from_axis_angle(v3(1,0,0),-(i+.5f)*.31415927f);
    mb_box(a.moving,v3scale(v3add(u,v),.5f),t3_quat_multiply(tilt,spin),v3(.034f,.065f,.032f),1,tyre);
  }
  for(int side=-1;side<=1;side+=2){
    /* Inner door cards close the space behind the outer sheet. */
    panel_box(a,.106f,1.022f,side*.852f,1.582f,.306f,.074f,graphite);
    panel_box(a,.044f,1.072f,side*.789f,.59f,.048f,.087f,tyre);
    float z=side*.38f;
    panel_box(a,.042f,.964f,z,.49f,.132f,.503f,leather);
    t3_quat recline=t3_quat_from_axis_angle(v3(0,0,1),.17f);
    mb_box(a.moving,v3(-.304f,1.27f,z),recline,v3(.144f,.389f,.523f),1,leather);
    for(int edge=-1;edge<=1;edge+=2){
      mb_box(a.moving,v3(-.238f,1.26f,z+edge*.232f),recline,v3(.112f,.365f,.069f),1,piping);
      panel_box(a,-.342f,1.479f,z+edge*.081f,.022f,.083f,.022f,alloy);
    }
    panel_box(a,-.351f,1.565f,z,.155f,.144f,.303f,leather);
    panel_box(a,-.269f,1.565f,z,.018f,.111f,.248f,tyre);
  }
  /* Rubber seals at the windshield and sliding rear light. */
  panel_box(a,1.107f,1.211f,0,.041f,.05f,1.587f,tyre);
  panel_box(a,.716f,1.768f,0,.039f,.043f,1.323f,tyre);
  panel_box(a,-.643f,1.202f,0,.042f,.036f,1.597f,tyre);
  panel_box(a,-.577f,1.767f,0,.039f,.041f,1.326f,tyre);
  for(int side=-1;side<=1;side+=2){
    panel_box(a,.077f,1.771f,side*.759f,1.121f,.047f,.038f,tyre);
    mb_box(a.moving,v3(-.61f,1.486f,side*.24f),
      t3_quat_from_axis_angle(v3(0,0,1),-.132f),v3(.03f,.581f,.025f),1,tyre);
    /* Resting wipers on the outside of the raked windshield. */
    panel_box(a,1.061f,1.284f,side*.355f,.028f,.021f,.608f,tyre);
    panel_box(a,1.061f,1.273f,side*.355f,.036f,.032f,.052f,tyre);
    mb_box(a.moving,v3(1.093f,1.244f,side*.355f-.102f),
      t3_quat_from_axis_angle(v3(.82f,.57f,0),.36f),v3(.021f,.019f,.243f),1,tyre);
  }
  panel_box(a,.534f,1.746f,0,.041f,.105f,.034f,tyre);
  panel_box(a,.524f,1.68f,0,.047f,.081f,.264f,tyre);
  panel_box(a,.499f,1.68f,0,.011f,.061f,.236f,alloy);
}
static void truck(float x,float z,float yaw,const float *paint,bool utility) {
  /* Muted enamel keeps direct sun from flattening the shoulder highlights. */
  float enamel[]={paint[0]*.53f+.012f,paint[1]*.63f+.009f,paint[2]*.64f+.01f};
  paint=enamel;
  vehicle a=vehicle_at(x,0,z,yaw);
  float ground[4]={0};
  if(A.id==ARENA_BATTLE){
    for(int i=0;i<4;i++){
      t3_vec3 p=vp(a,i&1 ? 1.47f : -1.47f,0,i&2 ? .83f : -.83f);
      ground[i]=bg_height(p.x,p.z);
      a.y+=ground[i]*.25f;
    }
  }
  road_vehicle *t=&A.trucks[A.ntrucks++];
  t->home=t->pose=(cw_xform3){v3(x,a.y,z),a.q};
  t->driver=t->gunner=t->cpu_target=-1;
  t->aim_yaw=yaw-1.57079633f;
  t->utility=utility;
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
  panel_box(a,0,.46f,0,4.48f,.32f,1.36f,tyre);
  for(int i=0;i<4;i++){
    int side=i&2 ? 1 : -1;
    float axle=i&1 ? 1.47f : -1.47f;
    int k=cw_vehicle3d_def_add_wheel(&def,v3(axle,.552f,side*.83f),i&1 ? 0 : 1);
    cw_wheel3d_def *w=&def.wheels[k];
    w->radius=.39f;
    w->travel=.24f;
    w->grip=1.55f;
    w->hertz=1.96f;
    w->damping_ratio=.82f;
    w->handbrake=!(i&1);
  }
  truck_uv(&shell,0,TRIM);
  truck_skin(a,paint);
  int cabin=shell.nv;
  section sill={1.184f,-.65f,1.12f,.89f,.094f}, roof={1.789f,-.57f,.704f,.752f,.086f};
  panel_box(a,-.661f,1.158f,0,.142f,.084f,1.804f,paint);
  panel_box(a,.869f,1.17f,0,.103f,.066f,1.807f,graphite);
  for(int side=-1;side<=1;side+=2)
    panel_box(a,.105f,1.162f,side*.858f,1.624f,.083f,.096f,graphite);
  cab_interior(a);
  truck_uv(&shell,cabin,TRIM);
  mesh_build panes={0};
  vehicle glazing=a;
  glazing.moving=&panes;
  coachwork(glazing,sill,roof,glass,false);
  t3_material *tint_glass=t3_mesh_basic_material_new(0xffffff);
  tint_glass->fog=false;
  tint_glass->vertex_colors=true;
  tint_glass->transparent=true;
  tint_glass->depth_write=false;
  tint_glass->opacity=.29f;
  t->windows=ab_draw_mesh(&panes,tint_glass);
  t3_release(tint_glass);
  int canopy=shell.nv;
  section brow={1.77f,-.622f,.754f,.811f,.098f};
  section eave={1.838f,-.603f,.712f,.794f,.135f};
  coachwork(a,brow,eave,paint,false);
  coachwork(a,eave,(section){1.89f,-.504f,.545f,.643f,.155f},paint,true);
  for(int side=-1;side<=1;side+=2){
    /* Wide rear pillars bridge the back of the cab and the rear glass. */
    t3_vec3 p=v3(-.713f,1.194f,side*.908f),q=v3(-.419f,1.194f,side*.904f);
    t3_vec3 u=v3(-.615f,1.799f,side*.78f),v=v3(-.389f,1.799f,side*.78f);
    mirrored_face(a,side,p,q,v,u,paint);
    t3_vec3 b=v3(-.719f,1.195f,side*.705f),d=v3(-.62f,1.8f,side*.612f);
    mirrored_face(a,side,b,p,u,d,paint);
    mirrored_face(a,side,v,q,v3(-.421f,1.194f,side*.825f),v3(-.392f,1.79f,side*.71f),graphite);
    panel_box(a,.179f,1.205f,side*.897f,1.42f,.045f,.041f,tyre);
    t3_quat vent=t3_quat_from_axis_angle(v3(1,0,0),-side*.224f);
    mb_box(&shell,v3(.594f,1.486f,side*.826f),vent,v3(.034f,.615f,.028f),1,tyre);
    /* A tapered A-pillar shares the roof edge. A square-ended bar
     * otherwise leaves its corner sticking through the rain gutter. */
    t3_vec3 low[]={v3(.881f,1.196f,side*.908f),v3(1.09f,1.196f,side*.901f),
                   v3(1.119f,1.196f,side*.764f),v3(.895f,1.196f,side*.76f)};
    t3_vec3 high[]={v3(.544f,1.794f,side*.793f),v3(.654f,1.796f,side*.797f),
                    v3(.743f,1.79f,side*.688f),v3(.564f,1.791f,side*.682f)};
    for(int k=0;k<4;k++){
      int l=(k+1)%4;
      mirrored_face(a,side,low[k],low[l],high[l],high[k],k<2 ? paint : tyre);
    }
    panel_box(a,.764f,1.306f,side*.94f,.087f,.054f,.313f,tyre);
    panel_box(a,.764f,1.296f,side*.855f,.119f,.151f,.083f,graphite);
    panel_box(a,.785f,1.366f,side*1.084f,.112f,.152f,.222f,graphite);
    panel_box(a,.724f,1.366f,side*1.084f,.015f,.121f,.189f,pewter);

    /* Tapered bed caps wrap into a taller rear shoulder. */
    panel_box(a,-1.479f,1.216f,side*.857f,1.47f,.221f,.152f,paint);
    /* Return the outside of the lamps along the chamfer of the nose. */
    t3_quat corner=t3_quat_from_axis_angle(v3(0,1,0),side*.94f);
    mb_box(&shell,v3(2.231f,.936f,side*.87f),corner,v3(.186f,.203f,.043f),1,tyre);
    mb_box(&shell,v3(2.251f,.977f,side*.895f),corner,v3(.166f,.047f,.021f),1,ivory);
    mb_box(&shell,v3(2.2f,.901f,side*.94f),corner,v3(.063f,.056f,.019f),1,ochre);
    panel_box(a,2.284f,.931f,side*.635f,.069f,.224f,.372f,recess);
    panel_box(a,2.322f,.979f,side*.652f,.023f,.064f,.323f,ivory);
    panel_box(a,2.318f,.88f,side*.599f,.027f,.077f,.203f,pewter);
    panel_box(a,2.324f,.911f,side*.79f,.027f,.141f,.043f,ochre);
    panel_box(a,2.31f,.589f,side*.701f,.082f,.135f,.214f,recess);
    panel_box(a,2.354f,.592f,side*.708f,.015f,.054f,.126f,alloy);
    panel_box(a,-2.276f,1.036f,side*.781f,.11f,.505f,.188f,tyre);
    panel_box(a,-2.314f,1.036f,side*.781f,.052f,.449f,.155f,vermilion);
    panel_box(a,-2.341f,1.102f,side*.782f,.015f,.092f,.104f,ivory);
    panel_box(a,-2.343f,.919f,side*.781f,.015f,.041f,.126f,ochre);
    panel_box(a,-2.31f,.617f,side*.67f,.183f,.153f,.453f,graphite);
    panel_box(a,-2.326f,.704f,side*.649f,.153f,.026f,.366f,tyre);
  }
  /* Crown line between the hood and the recessed grille. */
  panel_box(a,2.296f,1.049f,0,.056f,.036f,1.553f,paint);
  /* Narrow the nose below the intake. The skid plate rolls under the bumper. */
  panel_box(a,2.249f,.875f,0,.097f,.388f,1.582f,paint);
  panel_box(a,2.301f,.88f,0,.065f,.383f,.967f,graphite);
  panel_box(a,2.333f,.878f,0,.019f,.304f,.889f,recess);
  for(int j=0;j<5;j++) panel_box(a,2.348f,.76f+j*.058f,0,.025f,.017f,.855f,pewter);
  panel_box(a,2.361f,.88f,0,.026f,.098f,.203f,graphite);
  panel_box(a,2.378f,.88f,0,.021f,.036f,.122f,alloy);
  coachwork(a,(section){.39f,1.997f,2.193f,.716f,.094f},
    (section){.569f,1.976f,2.338f,.922f,.13f},graphite,false);
  coachwork(a,(section){.569f,1.976f,2.338f,.922f,.13f},
    (section){.707f,2.026f,2.314f,.913f,.111f},graphite,true);
  panel_box(a,2.319f,.596f,0,.069f,.147f,.948f,tyre);
  mb_box(&shell,v3(2.27f,.455f,0),t3_quat_from_axis_angle(v3(0,0,1),-.665f),v3(.081f,.255f,.876f),1,pewter);
  truck_uv(&shell,canopy,COAT);
  int liner=shell.nv;
  for(int side=-1;side<=1;side+=2){
    panel_box(a,-1.48f,1.338f,side*.862f,1.49f,.037f,.159f,graphite);
    if(utility){
      panel_box(a,-1.476f,1.496f,side*.849f,1.517f,.063f,.078f,pewter);
      for(int j=-1;j<=1;j++)
        panel_box(a,-1.476f+.669f*j,1.416f,side*.849f,.069f,.162f,.066f,graphite);
    }
  }
  panel_box(a,-1.47f,1.12f,0,1.5f,.035f,1.57f,tyre);
  for(int i=-4;i<=4;i++) panel_box(a,-1.47f,1.143f,i*.165f,1.44f,.023f,.057f,graphite);
  panel_box(a,-2.199f,.91f,0,.164f,.805f,1.54f,tyre);
  panel_box(a,-2.262f,1.317f,0,.107f,.048f,1.61f,graphite);
  truck_uv(&shell,liner,TRIM);
  int gate=shell.nv;
  panel_box(a,-2.275f,1.012f,0,.048f,.576f,1.346f,paint);
  panel_box(a,-2.303f,1.213f,0,.048f,.108f,.324f,tyre);
  panel_box(a,-2.331f,1.234f,0,.024f,.031f,.213f,pewter);
  for(int j=0;j<2;j++) panel_box(a,-2.301f,.817f+j*.239f,0,.024f,.046f,1.222f,paint);
  panel_box(a,-2.262f,.534f,0,.184f,.144f,1.81f,tyre);
  panel_box(a,-2.315f,.617f,0,.04f,.127f,.396f,pewter);
  truck_uv(&shell,gate,COAT);
  int deck=shell.nv;
  /* The chassis clears the ground at full compression. Keep the heavier
   * frame below the cab so the suspension can absorb off-road landings. */
  float cargo=.15f;
  cw_shape3d_def sd=cw_shape3d_default_def();
  sd.density=172;
  cw_shape3d_box(chassis,&sd,v3(2.295f,.405f,.917f),(cw_xform3){v3(0,.723f,0),QI});
  sd.density=36;
  cw_shape3d_box(chassis,&sd,v3(.735f,.38f,.801f),(cw_xform3){v3(.139f,1.495f,0),QI});
  cw_shape3d_box(chassis,&sd,v3(.825f,cargo*.5f,.89f),(cw_xform3){v3(-1.46f,1.125f+cargo*.5f,0),QI});
  cw_vehicle3d_init(&t->car,chassis,&def);
  t3_material *m=t3_mesh_physical_material_new(0xffffff);
  m->vertex_colors=true;
  m->roughness=1;
  m->metalness=.16f;
  tex_apply(m,TEX_TRUCK,1,tune("normal",1),1);
  /* Keep the cab roof clear. The deck plate and rotating console sit
   * inside the rear rails on both the light and utility bodies. */
  panel_box(a,BED_X,1.176f,0,.69f,.062f,.64f,tyre);
  panel_box(a,BED_X,1.23f,0,.48f,.052f,.46f,alloy);
  panel_box(a,BED_X,1.66f,0,.19f,.84f,.19f,graphite);
  panel_box(a,BED_X,1.72f,0,.218f,.11f,.218f,graphite);
  panel_box(a,BED_X,2.087f,0,.345f,.16f,.388f,alloy);
  truck_uv(&shell,deck,TRIM);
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
  truck_uv(&pod,0,TRIM);
  mb_separate_coplanar(&pod,1,.005f,&left);
  t->pod=ab_draw_mesh(&pod,m);
  pod_pose(t);
  mb_separate_coplanar(&shell,1,.005f,&left);
  t->body=ab_draw_mesh(&shell,m);
  truck_pose(t);
  for(int i=0;i<4;i++){
    int side=i&2 ? 1 : -1;
    mesh_build rim={0};
    vehicle local=vehicle_at(0,0,-side*.83f,0);
    local.moving=&rim;
    wheel(local,0,0,side);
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
  switch(id){
    case 0:
      truck(-16,4.55f,-.08f,ochre,false);
      truck(16,-4.55f,3.06159f,ochre,false);
      break;
    case 1:
      truck(-15.12f,4.39f,.03f,lagoon,true);
      truck(15.12f,-4.39f,3.17159f,vermilion,true);
      truck(-4.39f,-15.12f,-1.54f,ochre,false);
      truck(4.39f,15.12f,1.6f,navy,false);
      break;
    case 2:
      skiff(5.88f,2.65f,.035f,ochre);
      skiff(-5.88f,-2.65f,3.17659f,lagoon);
      break;
    case ARENA_BATTLE:
      if(!bg_have) break;
      truck(-85,14,1.13f,vermilion,false);
      truck(85,-14,4.27159f,lagoon,false);
      truck(5.15f,-5.36f,-.74f,ochre,false);
      truck(-35,-59,.43f,navy,true);
      truck(35,59,3.57159f,vermilion,true);
      break;
    case ARENA_SKYVAULT:
      cable_line(-1);
      cable_line(1);
      break;
  }
}
