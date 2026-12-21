static void buoy(Spot p,int side){
  if(!p.z||p.x<-60||p.x>540)return;
  int x=p.x,y=p.y,h=64000/p.z,w=1+h/6;
  U c=side>0?RED:GOLD;
  quad(x,y,w,x,y+2,w*2,MINT,WHITE);
  quad(x,y,w,x,y-h/3,w/2,c,WHITE);
  rect(x-w/5,y-h,1+w/3,h*3/4,NAVY);
  rect(x-w*2,y-h,w*4,h/3+1,NAVY);
  rect(x-w*2+1,y-h+1,w*4-2,h/3-1,c);
  triangle(x+side*w,y-h+1,x+side*w,y-h+h/3,x-side*w,y-h+h/6,NAVY);
}
static void ramp(int s,Mark m){
  int d=wrap(s-distance+300)-300,run=clamp(d+back-205,0,800);
  if(d<0||(!distance&&d<3000))return;
  int tip=m.type==3?200:135;
  Spot a=project(s-run,m.x,tip*(800-run)/800),b=project(s,m.x,tip);
  if(!b.z||!a.z)return;
  int w=84000/a.z,v=84000/b.z;
  quad(a.x,a.y,w,b.x,b.y,v,RED,GOLD);
  quad(a.x,a.y,w*4/5,b.x,b.y,v*4/5,NAVY,RGB(48,89,127));
  for(int j=1;j<4;j++){
    int x=(a.x*j+b.x*(4-j))/4,y=(a.y*j+b.y*(4-j))/4,k=(w*j+v*(4-j))/7;
    triangle(x-k,y,x+k,y,x,y-k/3,GOLD);
    triangle(x-k,y+2,x+k,y+2,x,y-k/3+3,NAVY);
  }
}
static void craft(Spot p,int color,int turn,int high,int player,int throttle){
  if(!p.z||p.x<-90||p.x>570)return;
  int x=p.x,y=p.y,u=clamp(16500/p.z,3,62);
  int deck=y-u/2,hip=x+turn*u/80,bust=x+turn*u/46;
  U paint=paints[color],shade=mix(paint,NAVY,126),black=RGB(13,22,40);
  U skin=RGB(224,137,86),silver=RGB(176,217,231);
  if(throttle>6&&!high){
    int last=x,width=u/5;
    for(int i=1;i<=8;i++){
      int drift=sinQ(tick*4+i*29+color*33)*u/6200-turn*i*u/550;
      int a=u*(3+i)/16+sinQ(i*18-tick*3)*u/8800;
      quad(last,y+(i-1)*u/2,width,x+drift,y+i*u/2,a,
           mix(WHITE,pal[5],(i-1)*29),mix(WHITE,pal[5],i*29));
      last=x+drift;width=a;
    }
    for(int i=0;i<(player?68:19);i++){
      U k=hash(i+color*111);
      int age=(tick+(k&63))%38,d=(i&1)?1:-1;
      int len=age*throttle*u/1200;
      int px=x+d*(u/2+len/2+(int)(k%17)*u/37)-turn*len/75;
      int py=y+len-((age*(38-age)*(int)((k>>5)&7)*u)>>12);
      int size=(u*(39-age)>>8)+1;
      U foam=mix(pal[5],WHITE,100+(k%156));
      triangle(px-size,py,px+size,py-size,px+d*size*2,py+size*2,foam);
    }
  }
  // Flared bow, rub rail, recessed deck, exhaust and stern.
  quad(x,deck-u/2,u*2/3,x,y,u,paint,shade);
  quad(x,deck,u,x,y+u/4,u*4/5,black,NAVY);
  quad(x,deck-u/8,u,x,y-u/5,u*9/10,WHITE,silver);
  quad(x,deck-u/10,u*3/4,x,y-u/7,u*2/3,paint,shade);
  quad(x,deck-u/3,u/2,x,deck+u/4,u/2,black,NAVY);
  for(int d=-1;d<=1;d+=2){
    quad(x+d*u*3/4,deck-u/2,u/9,x+d*u*4/5,deck+u/6,u/7,paint,shade);
    quad(x+d*u/3,deck+u/9,u/7,hip+d*u/5,deck-u*3/4,u/5,black,RGB(45,63,91));
    quad(x+d*u/3,deck,u/7,x+d*u/3,deck+u/5,u/6,paint,black);

  }
  int shoulder=deck-3*u/2+(throttle>40?u/6:0),head=shoulder-u/2;
  quad(x,deck-u,9*u/10,x,deck-u+3,9*u/10,black,silver);
  for(int side=-1;side<=1;side+=2){
    int elbow=hip+side*u*4/5;
    quad(bust+side*u/3,shoulder,u/5,elbow,shoulder+u*2/3,u/8,paint,shade);
    quad(elbow,shoulder+u*2/3,u/8,x+side*u*3/5,deck-u,u/8,skin,black);
    quad(hip+side*u/3,deck-u/2,u/8,x+side*u*2/3,deck-u/9,u/9,shade,black);
    quad(x+side*u*5/6,deck-u/5,u/8,x+side*u*2/3,y+u/8,u/12,paint,shade);
  }
  quad(hip,deck-u/2,u/3,bust,shoulder,u/2,black,paint);
  quad(hip,deck-u*3/4,u/3,bust,shoulder+u/5,u/2,paint,shade);
  quad(hip,deck-u*2/3,u/3,bust,shoulder+u/8,u/5,black,NAVY);
  quad(bust,shoulder+u/3,u/4,bust,shoulder+u*2/3,u/5,WHITE,silver);
  quad(bust,shoulder,u/2,bust,shoulder-u/9,u/3,paint,shade);
  quad(hip,deck-u/2,u/3,hip,deck-u*2/3,u/3,paint,shade);
  // Helmet crown and contrasting rear stripe.
  quad(bust,shoulder+u/10,u/5,bust,head,u/3,black,shade);
  quad(bust,head,u/3,bust,head-u/5,u/5,paint,WHITE);
  quad(bust,head-u/6,u/12,bust,shoulder,u/12,WHITE,silver);
  rect(x-u/3,y-u/10,2*u/3,1+u/5,silver);
  rect(x-u/4,y-u/12,u/2,1+u/6,black);
  if(!high){
    quad(x,y+u/7,u*4/5,x,y+u/3,u/2,mix(pal[4],paint,95),pal[5]);
    if(throttle>10)for(int i=0;i<48;i++){
      U k=hash(i+27*color);
      int t=(tick+(k&127))%32;
      int r=u*(t+9)/58;
      int px=x+((int)(k%101)-50)*r/50-turn*t*u/1000,py=y+u/5+t*u/9;
      triangle(px-u/8,py,px,py-u/10,px+u/9,py+3,mix(WHITE,pal[5],t*5));
    }
  }
}
static void scene(void){
  eye=path(distance);
  pal=palette[course];
  back=wide?890:585;
  camSide=lateral*4/5;
  camH=(wide?376:266)+surface(distance-240,lateral)/3+height*3/4;
  sky();sea();
  // Seed each bank by absolute track section, so scenery stays put on turns.
  int idx=wrap(distance)*256/route->length;
  for(int n=16;n>=-1;n--){
    int k=(idx+n)&255;
    U seed=hash(k+713*course);
    if(seed%7<3)continue;
    int side=(seed&16)?1:-1;
    island(project(k*route->length/256,side*(3700+(int)(seed%3200)),0),seed,side);
  }
  for(int j=12;j>=0;j--){
    for(int i=0;i<route->count;i++){
      Mark m=route->marks[i];int ahead=wrap(m.s-distance+300)-300;
      if(ahead<j*1000-300||ahead>=(j+1)*1000-300)continue;
      int s=distance+ahead;
      if(m.type>=2)ramp(s,m);
      else buoy(project(s,m.x,surface(s,m.x)),m.type);
    }
    for(int i=1;i<6;i++){
      int ahead=wrap(ai[i]-distance+300)-300;
      if(ahead<j*1000-300||ahead>=(j+1)*1000-300)continue;
      craft(project(ai[i],lane[i],surface(ai[i],lane[i])),(rider+i)%6,sinQ(tick+i*46)/90,0,0,mode==RACE?60:0);
    }
  }
  if(height){
    Spot under=project(distance,lateral,surface(distance,lateral));
    quad(under.x,under.y-4,21,under.x,under.y+3,18,pal[4],pal[4]);
  }
  craft(project(distance,lateral,surface(distance,lateral)+height),rider,lean,height,1,speed);
  if(splash){
    Spot origin=project(distance,lateral,surface(distance,lateral));
    int age=24-splash;
    for(int i=0;i<56;i++){
      U seed=hash(i+71+((tick-age)&255)*59);
      int d=(i&1)?1:-1;
      int dx=17+(seed&15)+age*(22+((seed>>5)&63))/10;
      int dy=age*(27-age)*(12+((seed>>12)&127))/224;
      int x=origin.x+d*dx,y=origin.y-dy+(int)((seed>>20)&31)-9;
      int size=1+(seed>>26)%3;
      U foam=mix(pal[5],WHITE,90+(int)(seed%166));
      triangle(x-size,y,x+size,y+2,x+d*size,y-size*2,foam);
    }
  }
}
