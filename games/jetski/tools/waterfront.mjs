// World-scale material coordinates keep siding aligned across openings.
// Generate the maps into each model, without external files or runtime work.
import { clamp, hash, fbm, png, smooth } from './surface-noise.mjs';

function map(name, part) {
  const w = 512, h = 256, data = new Uint8Array(4*w*h);
  const seed = [...name + part].reduce((s,c) => s*31 + c.charCodeAt(0) | 0, 7);
  for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
    const u=x/w, v=y/h, grain=hash(x,y,seed);
    const stain=fbm(9*u,5*v,4,seed+1);
    const strand=fbm(184*u+stain*1.5,7*v,3,seed+4);
    let k, warm=0;
    if (part==='thatch') {
      // Split reeds overlap in courses. Ragged ends cast a dark seam.
      const course=v*5+stain*1.46+strand*.54+.51*fbm(7*u,13*v,3,seed+12);
      const lip=course-Math.floor(course);
      k=(.36+.79*strand+.18*grain+.25*stain)*(.56+.44*smooth(0,.32,lip));
      warm=.21*(strand-.4);
    } else if (part==='roof') {
      const rib=(u*39)%1;
      k=(.69+.35*stain+.12*grain)*(.48+.52*smooth(0,.12,rib)+.23*smooth(.85,1,rib));
    } else {
      const board=part==='deck'?52:part==='wall'?43:0;
      const b=u*board, joint=b-Math.floor(b);
      const tone=board?hash(Math.floor(b),0,seed+3):.5;
      const seam=board ? .43+.57*smooth(.01,.105,Math.min(joint,1-joint)):1;
      k=seam*(.38+.4*tone+.43*strand+.29*stain+.13*grain);
      if (part==='post') k*=.38+.62*smooth(.12,.35,v+.08*stain);
      if (part==='wall') k*=1-.45*smooth(.76,.89,v);
      warm=.16*(tone-.5)+.11*(stain-.5);
    }
    const i=(y*w+x)*4;
    data[i]=255*clamp(k+warm); data[i+1]=255*clamp(k); data[i+2]=255*clamp(k-warm); data[i+3]=255;
  }
  return png(w,h,data);
}

export function waterfront(g, parts, materials, name) {
  for (const [key, mesh] of parts) {
    if (!['deck','wall','post','thatch','roof','beam','pole','rail'].includes(key)) continue;
    const m=g.materials[materials[key]].pbrMetallicRoughness;
    m.baseColorTexture={index:g.texBytes(name+'-'+key,map(name,key))};
    for (let i=0;i<mesh.pos.length;i+=3) {
      const [x,y,z]=mesh.pos.slice(i,i+3), j=i/3*2;
      const side=Math.abs(mesh.nrm[i])>Math.abs(mesh.nrm[i+2]);
      if (key==='wall'||key==='roof'||key==='thatch') {
        const roof=key!=='wall';
        mesh.uv[j]=.5+(side?z:x)/(name==='boathouse'?14:10);
        mesh.uv[j+1]=roof?(y-4.1)/5:(y-1.8)/4;
      } else if (key==='deck') {
        mesh.uv[j]=.5+z/12;
        mesh.uv[j+1]=.5+(x+.4*y)/12;
      } else {
        mesh.uv[j]=.5+(x+.71*z)/9;
        mesh.uv[j+1]=(y+.8)/6;
      }
    }
  }
}

// Weathering follows gravity on sheet metal and masonry. Keep the emissive
// glazing and lights separate so weather never changes their brightness.
export function quay(g, parts, materials, name) {
  for (const [key, mesh] of parts) {
    if (!['wall','band','hull','crane','roof','door','cargo','house','c0','c1','c2','c3'].includes(key)) continue;
    const seed = [...name+key].reduce((s,c)=>s*31+c.charCodeAt(0)|0,11);
    const ribbed = name==='warehouse'||name==='containers'||key==='cargo';
    const w=256, h=256, pixels=new Uint8Array(w*h*4);
    for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
      const u=x/w, v=y/h;
      const salt=fbm(11*u,10*v,4,seed);
      const rain=fbm(94*u,5*v,3,seed+7);
      const rust=smooth(.65,.84,rain+.27*salt-.18*v);
      const line=(u*(name==='containers'?58:39))%1;
      const rib=ribbed ? .62+.38*smooth(0,.16,line)+.18*smooth(.76,1,line):1;
      const k=(.58+.32*salt+.25*rain+.1*hash(x,y,seed))*rib*(.63+.37*smooth(0,.27,v+.1*salt));
      const i=(y*w+x)*4;
      pixels[i]=255*clamp(k+.05*rust); pixels[i+1]=255*clamp(k-.23*rust);
      pixels[i+2]=255*clamp(k-.38*rust); pixels[i+3]=255;
    }
    g.materials[materials[key]].pbrMetallicRoughness.baseColorTexture={index:g.texBytes(name+'-'+key,png(w,h,pixels))};
    const lo=[Infinity,Infinity,Infinity], hi=[-Infinity,-Infinity,-Infinity];
    for (let i=0;i<mesh.pos.length;i++) {
      lo[i%3]=Math.min(lo[i%3],mesh.pos[i]); hi[i%3]=Math.max(hi[i%3],mesh.pos[i]);
    }
    for (let i=0;i<mesh.pos.length;i+=3) {
      const axis = k=>.01+.98*(mesh.pos[i+k]-lo[k])/Math.max(.001,hi[k]-lo[k]);
      const j=i/3*2;
      if(name!=='lighthouse') mesh.uv[j]=axis(Math.abs(mesh.nrm[i])>Math.abs(mesh.nrm[i+2])?2:0);
      mesh.uv[j+1]=axis(Math.abs(mesh.nrm[i+1])>.75?2:1);
    }
  }
}
