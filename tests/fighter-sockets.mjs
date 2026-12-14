// Cast through each eye in the exported rest pose. The socket must hide
// the side of the globe at its equator while leaving the iris clear.
import assert from 'node:assert/strict';
import { readGlb } from '../games/fighter/tools/body-ratios.mjs';

const paths=process.argv.length>2 ? process.argv.slice(2) :
  [
    ...['bolt','grit','mara','tempo','vex'].map(name=>'games/fighter/assets/models/'+name+'.glb'),
    ...['rook','mika','jet','dolly'].map(name=>'games/brawler/assets/models/'+name+'.glb'),
  ];
for (const path of paths) check(path);

function check(path) {
  const {json,acc} = readGlb(path);
  const skin = json.skins[0], bind = acc(skin.inverseBindMatrices);
  const layers = json.meshes.flatMap(m=>m.primitives).flatMap(p=>{
    const name = json.materials[p.material].name;
    const hair=name==='hair_hair' || name==='hair_hairCard';
    const eye=name.startsWith('eye_');
    return hair || eye || name==='skin_face'
      ? [{hair,eye,pos:acc(p.attributes.POSITION),indices:acc(p.indices)}] : [];
  });

  function clearance(origin,axis,sign) {
    const x=(axis+1)%3, y=(axis+2)%3;
    let skinDepth=-Infinity, eyeDepth=-Infinity, hairDepth=-Infinity;
    for (const {hair,eye,pos,indices} of layers) {
      // Count the whole hair ribbon as opaque over a pupil. At the temple
      // require actual skin coverage even under a lock of hair.
      if (hair && axis!==2) continue;
      const cross=(a,b)=>(pos[a+x]-origin[x])*(pos[b+y]-origin[y])-
        (pos[a+y]-origin[y])*(pos[b+x]-origin[x]);
      for (let i=0;i<indices.length;i+=3) {
        const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
        const u=cross(b,c),v=cross(c,a),w=cross(a,b),area=u+v+w;
        if (Math.abs(area)<1e-12 || Math.min(u/area,v/area,w/area)<-1e-5) continue;
        // The front of the eye must survive backface culling.
        if (eye && axis===2 && area<0) continue;
        const depth=sign*((u*pos[a+axis]+v*pos[b+axis]+w*pos[c+axis])/area-origin[axis]);
        if (hair) hairDepth=Math.max(hairDepth,depth);
        else if (!eye) skinDepth=Math.max(skinDepth,depth);
        else eyeDepth=Math.max(eyeDepth,depth);
      }
    }
    assert.ok(Number.isFinite(eyeDepth) && Number.isFinite(skinDepth),
      path+' missing '+(axis===2?'pupil':'temple')+' surface at '+origin);
    assert.ok(hairDepth<eyeDepth,path+" hair obscures the pupil at "+origin);
    return (skinDepth-eyeDepth)*1000;
  }

  for (const side of ['L','R']) {
    const joint=skin.joints.findIndex(i=>json.nodes[i].name==='Eye'+side);
    assert.ok(joint>=0);
    const center=Array.from(bind.slice(16*joint+12,16*joint+15),v=>-v);
    const temple=Math.min(...[-.002,0,.002].map(z=>
      clearance([center[0],center[1],center[2]+z],0,Math.sign(center[0]))));
    assert.ok(temple>0,path+" "+side+" exposed eye at temple");
    const pupil=Math.min(...[-.002,0,.002].map(x=>
      -clearance([center[0]+x,center[1],center[2]],2,1)));
    console.log(path,side,'temple coverage',temple.toFixed(2),'mm, pupil clearance',pupil.toFixed(2),'mm');
    assert.ok(pupil>0,path+" "+side+" covered pupil");
  }
}
