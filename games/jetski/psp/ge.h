// PSP GE setup, font and imports adapted from romdev psp/racing.
typedef unsigned int U;
typedef struct { unsigned stamp,buttons; unsigned char rest[8]; } Pad;
extern int set_mode(int,int,int), set_buffer(void *,int,int,int), wait_vblank(void);
extern int peek(Pad *,int), reserve(int,int,int), output(int,int,int,const short *);
extern int ge_submit(const U *,U,int,U), ge_sync(int);
#define RGB(r,g,b) (0xff000000u|((U)(b)<<16)|((g)<<8)|(r))
#define ALIGNED __attribute__((aligned(64)))
typedef struct { unsigned short u,v; U color; short x,y,z,pad; } Vertex;
static Vertex vertices[54000] ALIGNED;
static U list[8192] ALIGNED;
static Vertex *next,*first;
static U *cursor;
// Command byte + 24-bit argument. Floating registers take the top 24 IEEE bits.
static void cmd(U op,U arg){*cursor++=(op<<24)|(arg&0xffffff);}
static void fcmd(U op,float f){ union{float f;U u;}v={f};cmd(op,v.u>>8); }
static void batchType(int type){
  if(next==first)return;
  // BASE, VADDR, then PRIM (3 for triangles, 4 for strips).
  cmd(0x10,((U)first>>8)&0xf0000);
  cmd(1,(U)first);
  cmd(4,(type<<16)|(next-first));
  first=next;
}
static void batch(void){batchType(3);}
static void start(void){
  cursor=list; next=first=vertices;
  // 8888 framebuffer at 0x04000000, 512-pixel stride.
  cmd(0x9c,0);cmd(0x9d,0x40200);cmd(0xd2,3);
  cmd(0x9e,0x110000);cmd(0x9f,0x40200);
  cmd(0x15,0);cmd(0x16,(271<<10)|479);
  cmd(0xd4,0);cmd(0xd5,(271<<10)|479);
  cmd(0xd6,0);cmd(0xd7,65535);cmd(0xe7,1);
  cmd(0x1d,0);cmd(0x50,1);cmd(0x23,0);
  fcmd(0x42,240);fcmd(0x43,-136);fcmd(0x44,32767);
  fcmd(0x45,2048);fcmd(0x46,2048);fcmd(0x47,32767);
  cmd(0x4c,(2048-240)*16);cmd(0x4d,(2048-136)*16);
  // Identity world and view transforms.
  for(U op=0x3a;op<=0x3c;op+=2){
    cmd(op,0);
    for(int i=0;i<12;i++)fcmd(op+1,i==0||i==4||i==8?1:0);
  }
  // Projection: clip.w = z, screen x = 240 + 240*x/z, y = 100 - 240*y/z.
  static const float projection[16]={1,0,0,0, 0,1.764706f,0,0, 0,0.264706f,0.5f,1, 0,0,0,0};
  cmd(0x3e,0);
  for(int i=0;i<16;i++)fcmd(0x3f,projection[i]);
  cmd(0x12,0x11e); // UV16, ABGR8888, XYZ16; normal 3D transform.
}
static void point(int x,int y,int z,int u,int v,U color){
  if(next==vertices+54000)return; // Preserve complete triangles on overflow.
  next->x=x;next->y=y;next->z=z;next->u=u;next->v=v;next->color=color;next++;
}
static void end(void){
  // FINISH + END. Wait for the GE before recycling either buffer.
  batch();cmd(15,0);cmd(12,0);
  ge_submit(list,0,-1,0);ge_sync(0);
}
#define WHITE RGB(255,255,255)
#define NAVY RGB(18,24,56)
#define GOLD RGB(255,205,62)
#define MINT RGB(72,255,215)
#define RED RGB(249,34,59)
typedef U Color;
static short engine[2048] ALIGNED;
static int channel;

static void triangle(int x,int y,int a,int b,int p,int q,U c){
  point(x-240,100-y,240,0,0,c);point(a-240,100-b,240,0,0,c);point(p-240,100-q,240,0,0,c);
}
// Screen space gradient.
static void gradient(int x,int y,int w,int h,U c,U d){
  x-=240; y=100-y;
  point(x,y,240,0,0,c);point(x+w,y,240,0,0,c);point(x,y-h,240,0,0,d);
  point(x+w,y,240,0,0,c);point(x+w,y-h,240,0,0,d);point(x,y-h,240,0,0,d);
}
static void rect(int x,int y,int w,int h,U c){
  gradient(x,y,w,h,c,c);
}
static const unsigned char font[][7]={
  {14,17,19,21,25,17,14},{4,12,4,4,4,4,14},{14,17,1,2,4,8,31},
  {30,1,1,14,1,1,30},{2,6,10,18,31,2,2},{31,16,16,30,1,1,30},
  {14,16,16,30,17,17,14},{31,1,2,4,8,8,8},{14,17,17,14,17,17,14},
  {14,17,17,15,1,1,14},
  {14,17,17,31,17,17,17},{30,17,17,30,17,17,30},{15,16,16,16,16,16,15},
  {30,17,17,17,17,17,30},{31,16,16,30,16,16,31},{31,16,16,30,16,16,16},
  {15,16,16,23,17,17,15},{17,17,17,31,17,17,17},{14,4,4,4,4,4,14},
  {7,2,2,2,18,18,12},{17,18,20,24,20,18,17},{16,16,16,16,16,16,31},
  {17,27,21,21,17,17,17},{17,25,25,21,19,19,17},{14,17,17,17,17,17,14},
  {30,17,17,30,16,16,16},{14,17,17,17,21,18,13},{30,17,17,30,20,18,17},
  {15,16,16,14,1,1,30},{31,4,4,4,4,4,4},{17,17,17,17,17,17,14},
  {17,17,17,17,17,10,4},{17,17,17,21,21,27,17},{17,17,10,4,10,17,17},
  {17,17,10,4,4,4,4},{31,1,2,4,8,16,31}
};
static void glyph(int x,int y,int code,int scale,Color c) {
  for(int j=0;j<7;j++) for(int i=0;i<5;){
    int start=i++;
    if(!(font[code][j]&(16>>start)))continue;
    while(i<5&&(font[code][j]&(16>>i)))i++;
    rect(x+start*scale,y+j*scale,(i-start)*scale,scale,c);
  }
}
static void text(int x,int y,const char *str,int scale,Color c) {
  for (;*str;str++,x+=6*scale)
    if(*str!=' ') glyph(x,y,*str-'A'+10,scale,c);
}
static void number(int x,int y,int value,int n,int scale,Color c) {
  for(int i=n-1;i>=0;i--,value/=10) glyph(x+i*6*scale,y,value%10,scale,c);
}
