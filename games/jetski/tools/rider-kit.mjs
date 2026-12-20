// Original neoprene cuts, foam channels and helmet graphics. Bake these once,
// sharing each map across all six team tints. UVs run down from the collar.
import { png, plateTexture } from './standup-model.mjs';

export function kit(glb, mats) {
  let seed=0x941c0205;
  function fabric(name,w,h,shade,grain) {
    const data=Buffer.alloc(w*h*4);
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const noise=(seed/4294967296-.5)*grain;
      const [tone,cool=0]=shade((x+.5)/w,(y+.5)/h);
      const value=Math.round(Math.max(0,Math.min(255,tone+noise)));
      const i=(y*w+x)*4;
      data[i]=Math.max(0,value-cool);
      data[i+1]=value;
      data[i+2]=Math.min(255,value+cool);
      data[i+3]=255;
    }
    const index=glb.texBytes(name+'.png',png(w,h,data),true);
    glb.materials[mats[name]].pbrMetallicRoughness.baseColorTexture={index};
  }

  fabric('suit',384,512,(u,v)=>{
    // The elbow/knee bends halfway down each unwrapped limb.
    const angle=u*Math.PI*2, edge=Math.abs(Math.cos(angle+.3*Math.sin(5*v)));
    const y=v+.034*Math.cos(angle*2+1.2)+.014*Math.sin(3*angle);
    const inset=edge-.46-.15*Math.cos(8*y);
    const cuff=Math.abs(y-.85), joint=Math.abs(y-.5);
    const fold=Math.sin(101*y+2*Math.sin(39*y+angle)) * Math.exp(-11*joint);
    if (cuff<.012 || Math.abs(inset)<.025) return [248];
    if (cuff<.027 || y>.94 || Math.abs(inset)<.065) return [57,13];
    if(joint<.075 && inset<0) return [85+26*fold,12];
    return [(inset<0?150:229)+fold*30+11*Math.sin(4*angle+5*v),6];
  },29);

  fabric('vest',768,320,(u,v)=>{
    const side=Math.abs(Math.cos(2*Math.PI*u));
    const y=v-.14*side, x=side-.61+.12*Math.sin(5*v);
    const channel=Math.min(Math.abs(y-.21),Math.abs(y-.51),Math.abs(y-.85));
    if (v>.96 || v<.035 || Math.abs(x)<.018) return [52,10];
    if (Math.abs(x-.04)<.018 || (y>.12 && y<.16)) return [255];
    if (channel<.008) return [108,5];
    const rim=44*Math.exp(-channel*62);
    return [x>0?135-rim:238-rim-30*Math.exp(-side*14),5];
  },30);

  fabric('helmet',512,256,(u,v)=>{
    const x=Math.abs(Math.cos(2*Math.PI*u));
    const sweep=v+.26*x-.055*Math.sin(6*x);
    if(v>.77 || Math.abs(sweep-.67)<.024 || x<.095) return [33,12];
    if(sweep>.73 && sweep<.89) return [48+36*x,14];
    if(Math.abs(sweep-.53)<.035 || Math.abs(x-.18)<.025) return [108,16];
    return [248-28*v];
  },5);

  const index=glb.texBytes('bib.png',png(1536,256,plateTexture()),true);
  for(let i=1;i<=6;i++) {
    const name='bib'+i;
    mats[name]=glb.material(name,.72);
    glb.materials[mats[name]].pbrMetallicRoughness.baseColorTexture={index};
  }
}
