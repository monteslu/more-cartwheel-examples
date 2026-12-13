"""Bake Arena's open buggy and service truck fittings in metres, +X forward."""
import numpy as np


def build(parts):
    # Use the pickup atlas's satin trim and metallic paint bands. A group
    # merges into the chassis at load time and needs no separate draw.
    black = (.019, .025, .032)
    metal = (.19, .226, .244)
    frame = (.068, .081, .098)
    silver = (.48, .53, .56)
    warm = (.91, .26, .028)
    red = (.53, .014, .012)
    light = (.86, .95, 1.)
    paint = None
    group = 'Buggy'

    def face(points, color):
        p = np.array(points, dtype=float)
        n = np.cross(p[1]-p[0], p[-1]-p[0])
        n /= np.linalg.norm(n)
        x, y, z = p.T
        if color is paint:
            uv = np.column_stack((.66+.111*(x+z*.14), .52+.11*(y-.85)))
            name, color = 'BuggyPaint', (1., 1., 1.)
        else:
            uv = np.column_stack((.5+.13*(x+z*.3), .76+.026*y))
            name = group
        idx = np.array([[0,i,i+1] for i in range(1,len(p)-1)]).ravel()
        parts.setdefault(name, []).append((p, np.tile(n,(len(p),1)), uv,
                                          np.tile(color,(len(p),1)), idx))

    def shell(rows, color, offset=0):
        # Each station describes a bevelled transverse section of the body.
        prev = None
        for x, bottom, top, width, cut in rows:
            ring = [(x,y,z+offset) for y,z in (
                (top,width-cut),(top-cut,width),(bottom+cut,width),(bottom,width-cut),
                (bottom,-width+cut),(bottom+cut,-width),(top-cut,-width),(top,-width+cut))]
            if prev is None:
                face(ring[::-1],color)
            else:
                for k in range(8):
                    face([prev[k-1],prev[k],ring[k],ring[k-1]],color)
            prev = ring
        face(ring,color)

    def box(x,y,z,length,height,width,color,cut=.012):
        c = min(cut, .4*height, .4*width)
        shell([(x+d*length/2,y-height/2,y+height/2,width/2,c) for d in (-1,1)],color,z)

    def pipe(a,b,r,color):
        a, b = np.array(a), np.array(b)
        axis = b-a
        axis = axis/np.linalg.norm(axis)
        u = np.cross(axis, (0,1,0) if abs(axis[1]) < .9 else (1,0,0))
        u /= np.linalg.norm(u)
        v = np.cross(axis,u)
        ring = [r*(np.cos(t)*u+np.sin(t)*v) for t in np.arange(8)*np.pi/4]
        face([a+p for p in reversed(ring)],color)
        face([b+p for p in ring],color)
        for k in range(8):
            face([a+ring[k-1],a+ring[k],b+ring[k],b+ring[k-1]],color)

    # Taper the belly inside the exposed wheels. The driver's feet extend
    # into the nose, with a shallow wedge of bodywork above the suspension.
    shell([(-2.54,.61,.91,.74,.08),(-1.98,.42,.91,.63,.105),(-.72,.32,.89,.65,.12),
           (.85,.32,.76,.65,.12),(1.86,.48,.89,.59,.14),(2.12,.67,.85,.43,.064)],black)
    shell([(.72,.72,1.36,.747,.087),(1.13,.68,1.32,.63,.13),
           (1.79,.75,1.105,.59,.092),(2.08,.82,.97,.47,.063)],paint)
    shell([(1.08,1.27,1.335,.38,.025),(1.78,1.07,1.13,.28,.022),
           (1.98,.96,1.03,.19,.018)],frame)
    for k in range(4):
        box(1.24+.112*k,1.299-.033*k,0,.052,.024,.46-.043*k,black)
    box(2.088,.833,0,.04,.194,.812,black)
    for k in range(4):
        box(2.111,.779+.038*k,0,.018,.012,.56,metal)
    pipe((2.16,.655,-.68),(2.16,.655,.68),.055,metal)
    box(.85,1.256,0,.27,.193,1.49,black,.06)
    # Roof panel, tubular hoops, side impact rails and exposed rear truss.
    shell([(-.32,1.884,1.955,.688,.025),(.37,1.892,1.963,.678,.024),
           (.706,1.86,1.92,.664,.02)],paint)
    box(.648,1.93,0,.104,.085,1.125,black)
    for k in range(-5,6):
        box(.703,1.936,k*.096,.015,.043,.081,light)
    for x,y in ((-.26,1.87),(.615,1.855),(-.31,1.16)):
        pipe((x,y,-.656),(x,y,.656),.043,frame)
    for side in (-1,1):
        def rail(a,b,r=.042,color=frame):
            pipe((*a[:2],side*a[2]),(*b[:2],side*b[2]),r,color)
        roof = (-.26,1.87,.64)
        rail(roof,(.614,1.855,.64))
        rail((.614,1.855,.64),(1.21,1.12,.71))
        rail(roof,(-.38,.49,.79))
        rail(roof,(-1.19,1.01,.78),.035,metal)
        rail((-.37,1.36,.728),(.96,.65,.793),.037,metal)
        rail((-.37,.62,.79),(.976,1.088,.748),.037,metal)
        rail((-.95,.44,.78),(.96,.44,.78),.063)
        rail((-.97,.44,.78),(-.35,1.31,.74))
        rail((.96,.44,.78),(1.23,1.12,.71))
        shell([(-.97,.59,1.03,.115,.036),(-.4,.47,1.21,.108,.063),
               (.1,.47,.87,.086,.061),(.93,.51,.725,.092,.054)],paint,.744*side)
        for k in range(4):
            rail((-.854+k*.105,.8,.864),(-.765+k*.105,1.004,.864),.025,black)
        # Inlaid side flash follows the taper of the lower door panel.
        for x, tint in ((.24,black),(.355,silver)):
            pts = [(x,.735), (x+.092,.735), (x+.212,.552), (x+.12,.552)]
            patch = [(u,y,side*(.833+.006*(u-.1)/.83)) for u,y in pts]
            face(patch if side < 0 else patch[::-1],tint)
        rail((2.16,.655,.68),(1.83,.453,.48),.048,metal)
        rail((1.19,.58,.57),(1.49,.39,.848),.033,silver)
        rail((1.83,.59,.52),(1.49,.39,.848),.033,silver)
        rail((1.32,1.16,.57),(1.49,.418,.813),.058,warm)
        # Narrow swept fenders keep the exposed tread visible.
        for x in (-1.45,1.45):
            shell([(x-.5,.78,.859,.128,.028),(x-.24,1.01,1.079,.151,.024),
                   (x+.24,1.01,1.079,.151,.024),(x+.5,.78,.859,.128,.028)],frame,.884*side)
            rail((x,.71,.57),(x,1.028,.885),.034,metal)
        box(1.99,.956,.447*side,.138,.139,.25,black,.041)
        box(2.062,.962,.447*side,.02,.059,.204,light)
        box(2.065,.922,.529*side,.02,.023,.056,warm)
        rail((-.48,1.18,.769),(-2.43,1.141,.82),.037,metal)
        rail((-1.94,1.146,.81),(-2.37,.772,.755),.034,frame)
        rail((-.372,1.32,.748),(-.79,1.172,.789),.04)
        box(-.85,1.186,.784*side,.16,.072,.112,black)
        box(-.85,1.184,.843*side,.105,.043,.013,warm)
        for x in (-.79,-2.37):
            rail((x,.666,.69),(x,1.143,.8),.044)
        box(-2.47,.951,.789*side,.172,.316,.183,black,.044)
        box(-2.56,.988,.789*side,.022,.156,.127,red)
        box(-2.56,.866,.789*side,.023,.044,.112,light)
    box(-2.48,.754,0,.136,.095,1.84,metal)
    box(-2.541,.855,0,.032,.162,1.288,frame)
    for k in range(-5,6):
        box(-2.562,.858,k*.102,.018,.105,.061,black)
    # Laminated half screen below the open upper cage.
    group = 'BuggyGlass'
    face([(.893,1.604,-.655),(.893,1.604,.655),(1.104,1.32,.691),
          (1.104,1.32,-.691)],(.105,.24,.317))
    group = 'Buggy'
    pipe((.893,1.604,-.671),(.893,1.604,.671),.012,frame)

    # Service body with paired lockers, recessed doors and a cab rack.
    group = 'Utility'
    for side in (-1,1):
        z = side*1.022
        box(-1.551,1.269,.914*side,2.48,.312,.255,frame,.042)
        for x in (-.673,-1.55,-2.427):
            box(x,1.474,.92*side,.736,.376,.31,metal,.043)
            box(x,1.477,1.079*side,.653,.31,.018,black)
            box(x,1.477,1.091*side,.625,.283,.014,frame)
            box(x,1.539,1.104*side,.172,.052,.015,silver)
            box(x,1.541,1.116*side,.134,.02,.014,black)
            box(x,1.29,z,.211,.036,.068,warm)
        pipe((-.08,2.063,.69*side),(.712,2.063,.69*side),.032,metal)
        for x in (0,.586):
            box(x,1.961,.637*side,.1,.191,.118,black)
        box(-2.793,1.483,.918*side,.042,.222,.22,black)
        box(-2.819,1.49,.918*side,.017,.102,.153,warm)
    for x in (-.074,.163,.4,.69):
        pipe((x,2.063,-.721),(x,2.063,.721),.031,frame)
    box(.673,2.124,0,.136,.114,1.233,black)
    for k in range(-4,5):
        box(.748,2.123,.131*k,.024,.064,.109,warm if abs(k)>2 else light)
