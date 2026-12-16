/* Shared, opt-in river demonstration. The pinned SDK still builds the normal
 * games. Use an engine with CW_WATER_RIVER for the current and wind controls. */
#include "cartwheel/water.h"
#include "cartwheel/debug.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

#ifdef CW_WATER_RIVER
enum { FLOW_X = 32, FLOW_Z = 24 };
static struct {
  int map, inspect;
  int32_t active, steps;
  uint32_t hash;
  float speed, discharge, wind, erosion, flux_error, mud, extent[2], point[2], flow[2];
  float grid[FLOW_X*FLOW_Z*5];
  double export_m3[3];
} river_demo;

static void river_config(float speed, float wind, float erosion) {
  river_demo.speed = speed;
  river_demo.wind = wind;
  river_demo.erosion = erosion;
  river_demo.map = -1;
}

static void river_cmd(int argc, const char **argv, cw_reply *r) {
  if (argc != 4) { cw_reply_error(r,"river <speed m/s> <wind m/s> <erosion scale>"); return; }
  float v[3];
  for (int k=0;k<3;k++) {
    char *end;
    v[k] = strtof(argv[k+1],&end);
    if (end==argv[k+1] || *end || !(v[k]>=0 && v[k]<=(k==0?3:k==1?25:100))) {
      cw_reply_error(r,"expected speed 0..3, wind 0..25, erosion 0..100"); return;
    }
  }
  river_config(v[0],v[1],v[2]);
  cw_reply_printf(r,"{\"configured\":true}");
}

static void river_init(float default_speed, float default_wind) {
  const char *speed = getenv("CW_RIVER");
#ifdef CW_RIVER_SHOWCASE
  if (!speed) river_config(default_speed, default_wind, 3);
  else
#else
  (void)default_speed;
#endif
  river_config(speed ? (float)atof(speed) : -1, default_wind, 3);
  cw_debug_command("river","river <speed m/s> <wind m/s> <erosion scale>: rebuild the channel",river_cmd);
  cw_debug_i32("river.active",&river_demo.active);
  cw_debug_i32("river.steps",&river_demo.steps);
  cw_debug_u32("river.hash",&river_demo.hash);
  cw_debug_f32("river.discharge",&river_demo.discharge);
  cw_debug_f32("river.flux_error",&river_demo.flux_error);
  cw_debug_f32("river.mud",&river_demo.mud);
  cw_debug_field("river.exported",river_demo.export_m3,CW_DBG_F64,3);
  cw_debug_f32_array("river.current",river_demo.flow,2);
  cw_debug_f32_array("river.position",river_demo.point,2);
  cw_debug_f32_array("river.extent",river_demo.extent,2);
  river_demo.inspect = getenv("CW_RIVER_GRID") != NULL;
  if (river_demo.inspect) cw_debug_f32_array("river.grid",river_demo.grid,FLOW_X*FLOW_Z*5);
}

static void river_tick(cw_node water,int map,float x,float z,float (*depth_at)(float,float)) {
  if (river_demo.speed < 0 || !cw_node_valid(water)) return;
  if (map != river_demo.map) {
    enum { NX=96, NZ=96 };
    cw_value size;
    if (!cw_node_get_prop(water,"size",&size)) return;
    float *h = malloc(NX*NZ*sizeof(float));
    if (!h) return;
    float sx = size.v[0], sz = size.v[1];
    river_demo.extent[0]=sx; river_demo.extent[1]=sz;
    float area=0;
    for(int j=0;j<NZ;j++) for(int i=0;i<NX;i++) {
      float px = ((i+.5f)/NX-.5f)*sx, pz = ((j+.5f)/NZ-.5f)*sz;
      float d = fminf(5,fmaxf(0,depth_at(px,pz)));
      h[j*NX+i]=d;
      area += d*sx/(NX*NZ);
    }
    river_demo.discharge = river_demo.speed*area;
    cw_river_desc desc = { .nx=NX,.nz=NZ,.depth=h,.discharge=river_demo.discharge,
      .wind=river_demo.wind,.heading=215,.fetch=sx*5,.erosion=river_demo.erosion };
    river_demo.active = cw_water_set_river(water,&desc);
    free(h);
    river_demo.map = map;
    if (!river_demo.active) {
      cw_water_set_river(water,NULL);
      cw_warn("river: the selected course has a blocked section");
      return;
    }
  }
  if (!river_demo.active) return;
  cw_river_stats s;
  if (!cw_water_river_stats(water,&s)) { river_demo.map=-1; return; }
  if (river_demo.inspect && (!river_demo.steps || river_demo.steps!=(int32_t)s.steps)) {
    for(int j=0;j<FLOW_Z;j++) for(int i=0;i<FLOW_X;i++) {
      cw_river_sample p;
      cw_water_river_at(water,((i+.5f)/FLOW_X-.5f)*river_demo.extent[0],
                         ((j+.5f)/FLOW_Z-.5f)*river_demo.extent[1],&p);
      float *a = river_demo.grid+5*(j*FLOW_X+i);
      a[0]=p.depth; a[1]=p.current.x; a[2]=p.current.z; a[3]=p.bed_change;
      a[4]=p.suspended[0]+p.suspended[1]+p.suspended[2];
    }
  }
  river_demo.steps=(int32_t)s.steps;
  river_demo.hash=s.hash;
  river_demo.mud=s.turbidity;
  river_demo.flux_error=s.max_flux_error;
  memcpy(river_demo.export_m3,s.exported,sizeof s.exported);
  cw_river_sample p;
  cw_water_river_at(water,x,z,&p);
  river_demo.flow[0]=p.current.x; river_demo.flow[1]=p.current.z;
  river_demo.point[0]=x; river_demo.point[1]=z;
}
#else
#define river_init(speed, wind) ((void)0)
#endif
