// Offline GNM Head depth fields. Positions are in mm relative to the eyes.
// Keep the existing seam, lid travel and attachment points of each game's rig.
import {readFileSync} from 'node:fs';
const bytes=readFileSync(new URL('heads.bin', import.meta.url));
const width=131, stride=16+width*161*2;
if(bytes.length%stride) throw Error('Incomplete GNM depth field');
const maps=new Map();
for(let i=0;i<bytes.length;i+=stride) {
  const name=bytes.toString('ascii',i,i+16).trim();
  const depth=bytes.subarray(i+16,i+stride);
  maps.set(name,depth);
}
export function faceField(name) {
  const field=maps.get(name);
  if(!field) throw Error('No GNM identity for '+name);
  return field;
}
function fade(a,b,x) {
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return t*t*(3-2*t);
}
export function fitDepth(field,x,y,z,softMouth=false) {
  const ax=Math.abs(x);
  if(ax>=65 || y<=-110 || y>=50) return z;
  const u=x+65,v=y+110,col=Math.floor(u),row=Math.floor(v);
  const k=2*(row*width+col),fx=u-col,fy=v-row;
  const top=field.readInt16LE(k)*(1-fx)+field.readInt16LE(k+2)*fx;
  const j=k+width*2;
  const bottom=field.readInt16LE(j)*(1-fx)+field.readInt16LE(j+2)*fx;
  const target=(top*(1-fy)+bottom*fy)*.01;
  const socket=fade(10,20,Math.hypot((ax-32)*.72,y));
  // A narrow join can make a ridge above the upper lip. Preserve the
  // sculpt across the entire lip and blend out through the cheeks.
  const mouth=softMouth ? fade(1,2,Math.hypot(x/31,(y+70)/17)) : fade(3,17,Math.abs(y+70)+Math.max(0,ax-22));
  const edge=fade(65,43,ax)*fade(50,21,y)*fade(-110,-89,y);
  // Limit displacement at the edge of the scan and retain the hand-sculpted silhouette.
  return z+.77*edge*socket*mouth*13*Math.tanh((target-z)/13);
}
