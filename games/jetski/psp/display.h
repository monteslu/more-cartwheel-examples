static void label(int x,int y,const char *str,int scale,U color){
  text(x+1,y+2,str,scale,NAVY);text(x,y,str,scale,color);
}
static void clockText(int x,int y,int t){
  number(x,y,t/3600,2,2,WHITE);rect(x+24,y+4,2,2,MINT);rect(x+24,y+9,2,2,MINT);
  number(x+30,y,t/60%60,2,2,WHITE);
}
static void map(int x,int y){
  for(int j=0;j<256;j+=2){
    Line a=route->line[j];
    rect(x+a.x/1700,y+a.z/1700,2,2,WHITE);
  }
  rect(x+eye.x/1700-2,y+eye.z/1700-2,6,6,NAVY);
  rect(x+eye.x/1700-1,y+eye.z/1700-1,4,4,GOLD);
}
static void hud(void){
  if(mode==MENU){
    quad(75,45,83,66,232,80,NAVY,RGB(10,49,84));
    quad(92,12,102,75,57,102,NAVY,NAVY);
    quad(175,12,4,158,57,4,MINT,MINT);
    label(12,19,"JET",4,WHITE);label(84,19,"SKI",4,GOLD);
    label(14,67,"LEFT RIGHT  COURSE",1,MINT);
    label(14,81,route->name,2,WHITE);
    label(14,112,"UP DOWN    RIDER",1,MINT);
    label(14,126,names[rider],2,WHITE);
    label(14,157,"R    WATER",1,MINT);
    label(14,171,chop==0?"CALM":chop==1?"CHOPPY":"ROUGH",2,WHITE);
    label(14,202,"L    LAPS",1,MINT);number(14,215,laps,1,2,WHITE);
    map(411,68);
    quad(240,235,112,240,262,122,NAVY,NAVY);
    text(151,242,"CROSS TO LAUNCH",2,GOLD);
    return;
  }
  rect(7,7,110,28,NAVY);rect(7,7,3,28,MINT);
  text(17,12,"POS",1,MINT);number(16,21,rank,1,1,WHITE);text(28,21,"OF SIX",1,WHITE);
  text(74,12,"LAP",1,MINT);number(73,21,clamp(distance/route->length+1,1,laps),1,1,WHITE);
  text(83,21,"OF",1,WHITE);number(99,21,laps,1,1,WHITE);
  rect(406,7,67,26,NAVY);clockText(413,13,raceTime);
  rect(8,230,93,33,NAVY);number(14,235,speed*216/100,3,2,WHITE);
  text(55,241,"KMH",1,MINT);rect(14,254,80,4,RGB(65,79,110));rect(14,254,80*fuel/180,4,boost?GOLD:MINT);
  map(415,215);
  rect(0,269,480,3,NAVY);rect(0,269,480*distance/(route->length*laps),3,GOLD);
  if(mode==GRID){
    rect(219,49,42,42,NAVY);number(229,56,1+(countdown-1)/48,1,4,GOLD);
    label(114,242,"CROSS GAS   CIRCLE BOOST   DOWN BRAKE",1,WHITE);
  }else if(mode==RACE){
    if(raceTime<50)label(223,53,"GO",3,GOLD);
    else if(notice)label(195,47,event==1?"CLEAN":event==2?"AIR":event==3?"BANK":"MISSED",2,event<3?MINT:GOLD);
  }else{
    rect(104,67,272,129,NAVY);rect(104,67,272,4,MINT);
    if(mode==PAUSE)text(186,89,"PAUSED",3,WHITE);
    else{
      text(135,84,rank==1?"VICTORY":"FINISH",3,GOLD);
      number(310,84,rank,1,3,WHITE);
      text(140,124,"CLEAN",1,MINT);number(177,124,clean,3,1,WHITE);
      text(259,124,"MISSED",1,MINT);number(306,124,missed,3,1,WHITE);
    }
    text(155,154,mode==PAUSE?"CROSS RESUME":"CROSS RETRY",2,WHITE);
    text(198,179,"CIRCLE MENU",1,GOLD);
  }
}
