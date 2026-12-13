/* Each truck owns its seat. Fighter indices survive split-screen camera
 * changes and are released when the player leaves that fighter. */
static road_vehicle *driving(const fighter *f) {
  for(int i=0;i<A.ntrucks;i++)
    if(A.trucks[i].driver==f-G.f) return &A.trucks[i];
  return NULL;
}
static t3_vec3 road_point(const road_vehicle *t,float x,float y,float z) {
  return v3add(t->pose.p,t3_vec3_apply_quat(v3(x,y,z),t->pose.q));
}
static bool road_clear(const road_vehicle *t,t3_vec3 p) {
  cw_phys_filter filter=cw_phys_filter_layers(~(1u<<2));
  filter.ignore_body=t->car.chassis.id;
  cw_ray_hit3d hit;
  t3_vec3 door=road_point(t,0,1.24f,0);
  return !cw_world3d_raycast(A.world,door,v3sub(p,door),&filter,&hit);
}
static road_vehicle *near_truck(const fighter *f) {
  float best=3.15f;
  road_vehicle *result=NULL;
  for(int i=0;i<A.ntrucks;i++){
    road_vehicle *t=&A.trucks[i];
    if(t->driver>=0 || fabsf(t->car.speed)>3) continue;
    float d=v3len(v3sub(t->pose.p,f->mv.position));
    if(d<best && road_clear(t,chest_pos(f))) best=d,result=t;
  }
  return result;
}
/* Prefer a door, then the ends. Never place a person inside a wall,
 * above a drop, or in a teammate's capsule. */
static bool road_exit(const road_vehicle *t,int who,t3_vec3 *out) {
  static const float spots[][2]={{0,-1.77f},{0,1.77f},{-3,0},{3,0},{-1.6f,-1.8f},{-1.6f,1.8f}};
  for(int j=0;j<6;j++){
    t3_vec3 p=road_point(t,spots[j][0],0,spots[j][1]),n;
    p.y=t->pose.p.y;
    if(!arena_ray(v3add(p,v3(0,1.15f,0)),v3sub(p,v3(0,1.6f,0)),&p,&n) || n.y<.68f) continue;
    p.y+=.045f;
    if(!road_clear(t,v3add(p,v3(0,1,0)))) continue;
    cw_qshape3d capsule=cw_qshape3d_capsule(v3add(p,v3(0,PLAYER_R,0)),v3add(p,v3(0,PLAYER_HT-PLAYER_R,0)),PLAYER_R);
    cw_shape3d hit;
    if(cw_world3d_overlap(A.world,&capsule,NULL,&hit,1)) continue;
    bool taken=false;
    for(int k=0;k<G.nf;k++) if(k!=who && F(k)->active && F(k)->alive && v3len(v3sub(F(k)->mv.position,p))<1.1f) taken=true;
    if(!taken){ *out=p; return true; }
  }
  return false;
}
static void road_release(road_vehicle *t,fighter *f) {
  t->driver=-1;
  t->throttle=t->steering=t->tilt=t->orbit=0;
  t->brake=true;
  cw_mover3d_teleport(&f->mv,f->mv.position);
  f->mv.velocity=v3(0,0,0);
  f->pitch=0;
  if(cw_node_valid(f->body)) cw_node_set(f->body,"visible",cw_val_bool(true));
}
static bool road_input(fighter *f,int idx,cw_vec2 mv,cw_vec2 look) {
  road_vehicle *t=driving(f);
  int h=f->human;
  bool use=G.ticks>=A.use_after[h] && cw_action_just_pressed(h,G.vehicle);
  if(!t){
    if(!use || !(t=near_truck(f))) return false;
    if(!t->rolling){
      cw_body3d_set_type(t->car.chassis,CW_BODY_DYNAMIC);
      t->rolling=true;
    }
    A.use_after[h]=G.ticks+24;
    t->driver=idx;
    t->parked=0;
    t->arm=1;
    t3_vec3 nose=t3_vec3_apply_quat(v3(1,0,0),t->pose.q);
    t->camera_yaw=cw_atan2(-nose.x,-nose.z);
    f->sprint=f->mv.on_floor=false;
    if(cw_node_valid(f->body)) cw_node_set(f->body,"visible",cw_val_bool(false));
  }else if(use && road_exit(t,idx,&f->mv.position)){
    A.use_after[h]=G.ticks+24;
    road_release(t,f);
    return true;
  }
  float speed=fabsf(t->car.speed);
  t->throttle=-mv.y;
  t->brake=cw_action_pressed(h,G.jump);
  float steer=-mv.x*.59f/(1+.054f*speed);
  t->steering+=CW_CLAMP(steer-t->steering,-.052f,.052f);
  t->orbit+=(-look.x*2.55f-t->orbit)*.12f;
  t->tilt+=(-look.y*.41f-t->tilt)*.12f;
  return true;
}
static bool trucks_active(void) {
  for(int i=0;i<A.ntrucks;i++) if(A.trucks[i].rolling) return true;
  return false;
}
static void road_tick(void) {
  for(int i=0;i<A.ntrucks;i++){
    road_vehicle *t=&A.trucks[i];
    if(!t->rolling) continue;
    if(t->driver>=0){
      fighter *f=F(t->driver);
      if(!f->active || !f->alive || f->human<0 || f->human>=G.players || SF(f->human)!=f){
        if(f->alive) road_exit(t,t->driver,&f->mv.position);
        road_release(t,f);
      }
    }
    cw_vehicle3d *c=&t->car;
    float mass=cw_body3d_mass(c->chassis);
    bool stopping=t->brake || t->throttle*c->speed<-.6f;
    float limit=t->throttle<0 ? 8 : A.id==ARENA_BATTLE ? 26 : 14;
    float power=stopping ? 0 : t->throttle*mass*5.5f*CW_CLAMP((limit-fabsf(c->speed))*.25f,0,1);
    float brake=mass*(stopping ? 9 : fabsf(t->throttle)<.05f ? 1.45f : 0);
    cw_vehicle3d_set_axle(c,0,t->steering,power,brake);
    cw_vehicle3d_set_axle(c,1,0,power,brake);
    /* Stop a hard brake from spinning the camera around on loose slopes. */
    if(c->contacts>=2 && stopping && fabsf(t->steering)<.1f){
      t3_vec3 spin=cw_body3d_angular_velocity(c->chassis);
      spin.y*=.87f;
      cw_body3d_set_angular_velocity(c->chassis,spin);
    }
    cw_vehicle3d_update(c,TICK_DT);
  }
  /* One shared physics step, including any live ragdolls. */
  cw_world3d_step(A.world,TICK_DT);
  for(int i=0;i<A.ntrucks;i++){
    road_vehicle *t=&A.trucks[i];
    if(!t->rolling) continue;
    cw_vehicle3d *c=&t->car;
    t->pose=cw_body3d_transform(c->chassis);
    t->tipped=c->up_world.y<.35f ? t->tipped+1 : 0;
    if(t->tipped>120 || t->pose.p.y<A.kill_y){
      cw_vehicle3d_teleport(c,t->home);
      t->pose=t->home;
      t->tipped=0;
    }
    fx_motor(t);
    cw_node3d_set_position(t->body,t->pose.p);
    cw_node3d_set_quaternion(t->body,t->pose.q);
    for(int k=0;k<4;k++){
      cw_xform3 w=cw_vehicle3d_wheel_world(c,k,1);
      cw_node3d_set_position(t->wheels[k],w.p);
      cw_node3d_set_quaternion(t->wheels[k],w.q);
    }
    if(t->driver>=0){
      fighter *f=F(t->driver);
      f->mv.position=t->pose.p;
      f->mv.velocity=cw_body3d_velocity(c->chassis);
      t3_vec3 dir=t3_vec3_apply_quat(v3(1,0,0),t->pose.q);
      f->yaw=cw_atan2(-dir.x,-dir.z);
      t->camera_yaw=cw_wrap_angle(t->camera_yaw+CW_CLAMP(cw_wrap_angle(f->yaw-t->camera_yaw)*.2f,-.058f,.058f));
    }else{
      /* Once the parking brake has settled the truck, stop casting four
       * suspension rays per tick until another player takes this seat. */
      bool still=c->contacts>=3 && v3len(cw_body3d_velocity(c->chassis))<.12f &&
                 v3len(cw_body3d_angular_velocity(c->chassis))<.08f;
      t->parked=still ? t->parked+1 : 0;
      if(t->parked>60){
        cw_body3d_set_type(c->chassis,CW_BODY_STATIC);
        t->rolling=false;
      }
    }
  }
}
static void road_camera(road_vehicle *t,t3_vec3 *eye,float *yaw,float *pitch) {
  *yaw=t->camera_yaw+t->orbit;
  *pitch=-.24f+t->tilt;
  /* Arm starts above the roof, so even a rear bumper against a wall
   * leaves a view over the cab. Retract immediately, extend gradually. */
  t3_vec3 pivot=v3add(t->pose.p,v3(0,t->van ? 2.48f : 2.2f,0));
  t3_vec3 arm=v3scale(look_dir(*yaw,*pitch),-6.6f);
  cw_phys_filter filter=cw_phys_filter_layers(~(1u<<2));
  filter.ignore_body=t->car.chassis.id;
  cw_qshape3d shape=cw_qshape3d_sphere(pivot,.23f);
  cw_ray_hit3d hit;
  float clear=cw_world3d_shapecast(A.world,&shape,arm,&filter,&hit,1) ? fmaxf(0,hit.fraction-.02f) : 1;
  /* A short parapet can sit completely below the boom and still hide
   * the vehicle. Also trace the view line from the rear bodywork. */
  t3_vec3 low=v3add(t->pose.p,v3(0,1.0f,0));
  t3_vec3 sight=v3sub(v3add(pivot,arm),low);
  if(cw_world3d_raycast(A.world,low,sight,&filter,&hit))
    clear=fminf(clear,fmaxf(0,hit.fraction-.065f));
  t->arm=fminf(clear,t->arm+.045f);
  *eye=v3add(pivot,v3scale(arm,t->arm));
  *pitch-=.11f*(1-t->arm);
}

#ifdef ARENA_AUTOPILOT
/* Start a pad-controlled test beside a real door. Inputs still go through
 * the same actions, proximity checks and vehicle physics as in play. */
static void cmd_truck(int argc,const char **argv,cw_reply *r) {
  int i=argc>1 ? atoi(argv[1]) : 0,h=argc>2 ? atoi(argv[2]) : 0;
  if(i<0 || i>=A.ntrucks || h<0 || h>=G.players){ cw_reply_error(r,"truck index [seat] [place]"); return; }
  road_vehicle *t=&A.trucks[i];
  fighter *f=SF(h);
  if(argc>3 && !strcmp(argv[3],"place")){
    if(driving(f) || !road_exit(t,SEAT[h],&f->mv.position)){ cw_reply_error(r,"no clear door"); return; }
    f->mv.velocity=v3(0,0,0);
    t3_vec3 d=v3sub(t->pose.p,f->mv.position);
    f->yaw=cw_atan2(-d.x,-d.z);
    f->pitch=-.21f;
    A.test_pads |= 1u<<h;
  }
  cw_reply_printf(r,"{\"driver\":%d,\"seat\":%d,\"x\":%g,\"y\":%g,\"z\":%g,\"yaw\":%g,\"speed\":%g,\"wheels\":%d,\"gap\":%g}",
      t->driver,SEAT[h],t->pose.p.x,t->pose.p.y,t->pose.p.z,f->yaw,t->car.speed,t->car.contacts,v3len(v3sub(t->pose.p,f->mv.position)));
}
#endif
