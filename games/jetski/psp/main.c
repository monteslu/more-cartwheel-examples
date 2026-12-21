// Jetski Pocket. Distances in centimetres, one simulation step per vblank.
#include "ge.h"
typedef struct { int x,z,dx,dz; } Line;
typedef struct { int s,x,type; } Mark;
typedef struct { const char *name; int length; const Line *line; const Mark *marks; int count; } Course;
#include "courses.h"
enum { MENU, GRID, RACE, PAUSE, RESULT };
enum { START=8, UP=16, RIGHT=32, DOWN=64, LEFT=128, L=256, R=512, CIRCLE=8192, CROSS=16384 };
static const U paints[]={RGB(255,61,25),RGB(30,140,255),GOLD,RGB(222,55,180),RGB(117,237,33),RGB(122,80,255)};
static const char *const names[]={"CRUZ","MARLIN","KESTREL","TIDE","JUNO","REEF"};
static const Course *route;
static int mode,course,rider,chop=1,laps=1,wide,tick,raceTime,countdown,rank;
static int distance,speed,lateral,slide,lean,height,lift,bounce,splash,damage,fuel,boost,clean,missed;
static int bog,event,notice,ai[6],lane[6],slow[6];
static Line eye;
static int absI(int n){return n<0?-n:n;}
static int clamp(int n,int a,int b){return n<a?a:n>b?b:n;}
static int sinQ(int n){return sine[n&255];}
static U hash(U x){x^=x>>16;x*=0x7feb352d;x^=x>>15;x*=0x846ca68b;return x^(x>>16);}
static int wrap(int s){s%=route->length;return s<0?s+route->length:s;}
static Line path(int s){
  int k=wrap(s)*256, i=k/route->length, f=(k-i*route->length)*1024/route->length;
  const Line *a=route->line+i,*b=route->line+((i+1)&255);
  return (Line){a->x+((b->x-a->x)*f>>10),a->z+((b->z-a->z)*f>>10),
    a->dx+((b->dx-a->dx)*f>>10),a->dz+((b->dz-a->dz)*f>>10)};
}
static int swell(int x,int z){
  int a=sinQ((x*3+z*5)/43+tick*2), b=sinQ((x*7-z*2)/35-tick*3+a/85);
  int c=sinQ((x*3-z*8)/93+tick+b/74);
  return (a*14+b*7+c*22)*(1+chop*2+(course==4))/3072;
}
static int surface(int s,int side){
  Line p=path(s);
  return swell(p.x-(side*p.dz>>10),p.z+(side*p.dx>>10));
}
static void reset(void){
  route=&courses[course];distance=raceTime=speed=lateral=slide=lean=height=lift=bounce=0;
  bog=damage=boost=clean=missed=notice=event=splash=0;fuel=120;countdown=144;rank=6;
  for(int i=1;i<6;i++){ai[i]=450+i*255;lane[i]=(i%2?1:-1)*(230+i*91);slow[i]=0;}
}
static void message(int n){event=n;notice=52;}
static void update(int keys,int edge){
  if(mode==MENU){
    tick++;
    course=(course+!!(edge&RIGHT)-!!(edge&LEFT)+5)%5;
    rider=(rider+!!(edge&UP)-!!(edge&DOWN)+6)%6;
    if(edge&R)chop=(chop+1)%3;
    if(edge&L)laps=4-laps;
    reset();
    if(edge&(CROSS|START)){mode=GRID;tick=0;wide=0;}
    return;
  }
  if(mode==RESULT||mode==PAUSE){
    if(edge&CIRCLE){mode=MENU;reset();}
    else if(mode==RESULT&&(edge&(CROSS|START))){reset();mode=GRID;tick=0;}
    else if(mode==PAUSE&&(edge&(CROSS|START)))mode=RACE;
    return;
  }
  tick++;
  if(edge&L)wide=!wide;
  if(mode==GRID){if(!--countdown)mode=RACE;return;}
  if(edge&START){mode=PAUSE;return;}
  raceTime++;
  if(notice)notice--;
  if(damage)damage--;
  if(splash)splash--;
  int steer=!!(keys&RIGHT)-!!(keys&LEFT);
  lean+=(steer*32-lean)/4;
  if(!steer)lean=lean*3/4;
  if(bog)bog--;
  boost=!bog&&(keys&CIRCLE)&&(keys&CROSS)&&fuel>0;
  if(boost)fuel--;
  int limit=bog?41:boost?91:68+(rider==1?3:0);
  if(keys&DOWN)speed-=4;
  else if(keys&CROSS)speed+=speed<limit?(boost||rider==2?2:1):speed>limit?-1:0;
  else speed--;
  speed=clamp(speed,0,93);
  Line p=path(distance), q=path(distance+700);
  int bend=(p.dx*q.dz-p.dz*q.dx)>>10;
  int drift=clamp(bend*speed/2200,-9,9);
  slide+=(steer*(speed/3+2)-drift-slide)/(height?12:5);
  if(!steer)slide=slide*7/8;
  if(speed)lateral+=slide;
  if(absI(lateral)>1660){
    lateral=clamp(lateral,-1660,1660);slide=-slide/2;
    if(!damage){damage=30;speed/=2;splash=18;message(3);}
  }
  int old=distance;
  distance+=speed-(absI(lean)*speed>>9);
  int ground=surface(distance,lateral),past=surface(old,lateral);
  if(height||lift){
    height+=lift+past-ground;
    lift-=2;
    if(height<=0){
      height=0;
      if(lift < -13&&!bounce){lift= -lift/4;bounce=1;splash=23;}
      else {bounce=0;lift=0;}
    }
  }else if(speed>50&&past-ground>5&&past>9){lift=7;}
  for(int i=0;i<route->count;i++){
    Mark m=route->marks[i];
    if(wrap(m.s-old)>=distance-old)continue;
    if(m.type>=2){
      if(absI(lateral-m.x)<355&&speed>24&&!height){
        lift=(m.type==3?27:20)+speed/12;fuel=clamp(fuel+45,0,180);message(2);
      }
    }else if((m.x-lateral)*m.type>50){
      clean++;fuel=clamp(fuel+14,0,180);message(1);
    }else{missed++;bog=42;speed=speed*3/5;damage=14;message(4);}
  }
  rank=1;
  for(int i=1;i<6;i++){
    int pace=53+i*3+(sinQ(tick/2+i*57)>>7);
    if(slow[i]){slow[i]--;pace-=19;}
    if(raceTime<45)pace=pace*raceTime/45;
    ai[i]+=pace;
    lane[i]=sinQ(ai[i]/83+47*i)*5/8+((i&1)?190:-190);
    if(ai[i]>distance)rank++;
    if(!damage&&absI(ai[i]-distance)<220&&absI(lane[i]-lateral)<160&&height<65){
      slide=lateral<lane[i]?-22:22;speed=speed*4/5;slow[i]=22;damage=24;splash=16;
    }
  }
  if(distance>=route->length*laps)mode=RESULT;
}
#include "water.h"
#include "riders.h"
#include "display.h"
static void motor(void){
  static U phase,noise=31;
  if(channel<0||tick%3||mode!=RACE)return;
  for(int i=0;i<2048;i++){
    phase+=104+speed*4+height/6;
    int v=(phase>>7)&511;
    if(v>255)v=511-v;
    noise=noise*1664525+1013904223;
    int sample=(v-128)*16+((int)((phase>>6)&255)-128)*6+((int)(noise>>24)-128)*(splash?23:speed/14);
    int amp=i<96?i:i>1951?2047-i:96;
    engine[i]=sample*amp/96;
  }
  output(channel,24576,24576,engine);
}
void _start(void){
  set_mode(0,480,272);set_buffer((void*)0x04000000,512,3,0);
  channel=reserve(-1,2048,16);reset();
  Pad pad={0};int prev=0;
  for(;;){
    wait_vblank();peek(&pad,1);
    int keys=pad.buttons;
    update(keys,keys&~prev);prev=keys;
    start();scene();hud();end();motor();
  }
}
