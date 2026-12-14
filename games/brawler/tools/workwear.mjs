// Cloth cuts for the four player models. Angles around the torso and each
// leg unwrap once. Vertical distances are measured in bind-pose metres so
// the creases, faded knees, stitched hems and underarm panels line up.
import { Tex, clamp, smooth, lerp, fbm, hash2, hex } from './texlib.mjs';

const bell = (d, w) => Math.exp(-(d*d)/(w*w));
const line = (d, w) => smooth(w+.002, w-.002, Math.abs(d));
const TAU = 2*Math.PI;
const seams = {
  rook: [0xb92926,0x6c747f], mika: [0xd02e38,0xffe9ad],
  dolly: [0x335146,0xd57036], jet: [0x142738,0xf5ca32],
};

// Keep the palette locked to the same team colours at a distance. Reserve
// a plain section of the atlas for collars, pockets and cut sleeve edges.
export function workwear(sp, pants) {
  const t = new Tex(pants ? 256 : 512, pants ? 384 : 288);
  const tone = hex(pants ? sp.colors.pants : sp.colors.shirt);
  const [binding, piping] = seams[sp.name].map(hex);
  const seed = sp.name.charCodeAt(0);
  const denim = pants && sp.name === 'rook', rib = !pants && sp.name === 'dolly';
  t.each((u,v,i,px,py)=>{
    const a = u * TAU, side = Math.cos(a), f = Math.sin(a);
    const x = Math.abs(side), front = Math.max(0,f);
    const y = pants ? v*1.2 : .94+.72*v;
    const grain = hash2(px,py,seed)-.5;
    const dirt = fbm(u,v,9,4,seed)-.5;
    const fade = fbm(u,v,4,3,seed+3)-.5;
    const thread = Math.cos(TAU*(denim ? 96*u + 140*v : rib ? 106*u : 104*u + .15*Math.sin(120*TAU*v)));
    const empty = smooth(.95,.925,v)*smooth(.015,.04,v);
    let creases = 0, seam = 0, dye = 0, ink = 0, wear = 0;
    if (pants) {
      // Compression behind the knee, diagonal tension on the thigh and
      // fabric gathering at the boots. The inside seam stays in shade.
      const knee = y-.475, calf = y-(sp.boots ? .292 : .15);
      creases = Math.sin(knee*131+side*2+6*fade)*bell(knee,.114)*(.7-.45*f)
        + .82*Math.sin(y*114+side*3+f+3*dirt)*bell(calf,.092)
        + .77*Math.sin(y*78+side*4+2*f)*bell(y-.856,.085);
      wear = (denim ? .38 : .21)*front*(bell(knee,.077)+.74*bell(y-.713,.18))
        - .19*bell(y-1,.07) - .20*bell(calf+.01,.034);
      seam = bell(f,.052);
      ink = .58*line(Math.abs(f)-.062,.014)*(.75+.25*Math.cos(y*572));
      if (denim && side>0) {
        // Curved front scoop with a second line of topstitching and
        // the corners of the rear patch pockets, mirrored on each leg.
        const lip = y-(.877+.11*front**2-.02*front);
        const open = smooth(-.04,.04,f)*smooth(.91,.79,f);
        const back = Math.max(Math.abs(f+.57)*.22-.063, Math.abs(y-.865)-.068+.024*Math.abs(f+.57));
        const stitch = .72+.28*Math.cos(96*a+490*y);
        seam += 1.7*bell(lip,.006)*open + .94*bell(back,.006);
        ink = Math.max(ink,stitch*(open*(.76*line(lip+.009,.0025)+.47*line(lip+.018,.002))
                    + .63*line(back+.009,.0025)));
        wear -= .12*smooth(.006,-.006,back);
      } else if ((sp.name === 'jet' || sp.name === 'dolly') && v>.872 && v<.95) {
        // The two unfolded cargo panels occupy the strip above the waist.
        const flap = u>.5, edge = Math.abs(u-(flap ? .74 : .24));
        const hem = (v-(flap ? .903 : .888))*1.2;
        seam = .68*bell(hem+.006,.004)+.73*bell(edge-.15,.012);
        ink = .65*Math.max(line(hem,.0025),line((edge-.137)*.44,.002))*(.75+.25*Math.cos(280*u+370*v));
        dye = flap ? .18 : .08;
        wear = flap ? .09 : -.14+.20*bell(edge,.049);
      } else if (sp.name === 'mika') {
        dye = .64*line(f,.28);
        ink = Math.max(ink,line(Math.abs(f)-.265,.03));
      }
    } else {
      // Ribcage tension, diagonal folds above the belt and a turned hem.
      const waist = y-1.092;
      creases = Math.sin(waist*108+side*3.2+f+3*fade)*bell(waist,.127)
        + .45*Math.sin(y*86+side*4.5)*bell(y-1.265,.09);
      seam = bell(f,.06) + .9*bell(y-.996,.007);
      wear = -.19*bell(y-1.447,.14)*x**5 - .13*bell(y-1.25,.032)*front
        - .19*bell(y-.981,.021) + .09*bell(y-1.36,.091);
      const d = Math.abs(f)-(.20+.16*smooth(1.06,1.42,y));
      if (sp.name === 'mika') {
        dye = smooth(.045,-.045,d);
        ink = line(d,.025);
      } else if (sp.name === 'jet') {
        // Run both tapes below the shoulder fold. Above it the rings
        // narrow into the collar and pull the diagonal up the neck.
        const sash = y-1.231-.153*side;
        dye = Math.max(line(sash,.056),smooth(.055,-.06,d)*.83);
        ink = Math.max(line(sash-.052,.01),line(sash-.082,.006));
      } else if (sp.name === 'rook') {
        // Black raglan tee. The pair of scarlet tapes runs back to front.
        const shoulder = y-1.59+.23*x*x;
        dye = line(shoulder,.014)+.65*line(shoulder+.027,.005);
        ink = .65*line(y-1.01,.003);
      } else {
        // Oil on the sides of a ribbed mechanic's undershirt.
        dye = smooth(.055,-.05,d)*.82;
        wear -= .4*smooth(.04,.37,dirt+.4*fade)*smooth(1.33,1.01,y);
        ink = line(d,.022);
      }
    }
    const high = Math.max(0,creases), low = Math.max(0,-creases);
    const light = .865 + .13*dirt + .16*fade + .085*grain + thread*(rib ? .063 : .032)
      + empty*(wear + high*.088 - low*.135 - .22*seam);
    // The jersey and sleeve binding occupies a strip below the plain knit.
    const trim = !pants && (sp.name === 'jet' || sp.name === 'rook') && v>.94 && v<.975;
    for(let j=0;j<3;j++) {
      const c = lerp(lerp(tone[j],binding[j],clamp(dye)*empty),piping[j],ink*empty);
      t.a[j][i] = light*(trim ? (sp.name === 'rook' ? binding : piping)[j] : c);
    }
    t.height[i] = .048*thread + .032*grain + .18*dirt + (.44*creases+.18*seam+.08*ink)*empty;
    t.ao[i] = clamp(.975-empty*(.28*low+.23*seam));
    t.rough[i] = clamp(.847+.072*grain+.08*dirt-.064*high);
  });
  return t;
}
