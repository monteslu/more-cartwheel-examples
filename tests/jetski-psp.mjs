import {romdev} from './lib/romdev.mjs';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
const rd=romdev({session:'jetski-psp-'+(process.argv[3]||'review')});
const out=resolve('out/jetski-psp',process.argv[2]||'review');
mkdirSync(out,{recursive:true});
try {
 const load=await rd.tool('loadMedia',{platform:'psp',path:resolve('games/jetski/psp/jetski.elf')});
 if(!load.loaded) throw Error(JSON.stringify(load).slice(0,360));
 const drive=async (name,frames,pad={})=>{
   await rd.set(pad);
   await rd.shot(resolve(out,name+'.png'),frames);
   console.log(name);
 };
 await drive('title',18);
 if(process.argv[3]==='tour'||process.argv[3]==='full'){
   for(let i=1;i<=5;i++){
     await drive('menu'+i,5,{right:true});
     await drive('view'+i,12);
   }
 }
 if(process.argv[3]==='jump'||process.argv[3]==='full'){
   await drive('grid',144,{b:true});
   await drive('start',160,{b:true});
   await drive('approach',48,{b:true,right:true});
   await drive('line',125,{b:true});
   for(let i=0;i<10;i++)await drive('arc'+i,8,{b:true});
   const audio=await rd.tool('audioDebug',{op:'record',frames:12,path:resolve(out,'engine.wav')});
   console.log('engine',audio.rms,audio.peak);
   if(!audio.sampleCount||audio.silent)throw Error('silent engine');
   if(process.argv[3]==='full'){
     await drive('paused',5,{start:true});
     await drive('back',5,{a:true});
     await drive('ready',8);
   }
 }
 if(!['tour','jump'].includes(process.argv[3])){
   await drive('go',120,{b:true});
   await drive('launch',91,{b:true});
   await drive('lean',19,{b:true,left:true});
   await drive('wide',48,{b:true,right:true,l:true});
   await drive('sprint',134,{b:true,a:true});
   await drive('coast',135,{b:true});
   if(['race','outside'].includes(process.argv[3])){
     await drive('pause',5,{start:true});
     await drive('still',4);
     await drive('resume',10,{start:true,b:true});
     // Control run stays outside the racing line and never spends boost.
     const outside=process.argv[3]==='outside';
     if(outside)await drive('outside',44,{b:true,right:true});
     for(let i=0;i<10;i++)await drive('race'+i,540,{b:true,a:!outside});
     await drive('release',4);
     await drive('retry',20,{b:true});
   }
 }
} catch(e) { console.error(e);await rd.bye(1); }
await rd.bye(0);
