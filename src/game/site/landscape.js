'use strict';

// The road deck is at z=.5. Keep the centre open
// through every layer of the plinth so the excavation is visible in orbit.
const asphalt = '#49596b';
const stone = '#d7d8ce';
const white = '#fff6db';
const slate = '#34485a';
const steel = '#8da6b6';
const gold = '#ffae20';
const orange = '#fa6030';

function quad(m, a, b, c, d, color) {
  m.triangle(a, b, c, color);
  m.triangle(a, c, d, color);
}

function tile(m, x, y, z, w, d, color) {
  quad(m, [x,y,z], [x+w,y,z], [x+w,y+d,z], [x,y+d,z], color);
}

function rim(x, y, u, v, z, r) {
  return [[x+r,y,z], [u-r,y,z], [u,y+r,z], [u,v-r,z],
    [u-r,v,z], [x+r,v,z], [x,v-r,z], [x,y+r,z]];
}

function band(m, outer, inner, color) {
  outer.forEach((point, i) => {
    const j = (i+1) % outer.length;
    quad(m, point, outer[j], inner[j], inner[i], color);
  });
}

function block(m, digging, finished) {
  const base = rim(-143,-115,143,115,-13,4);
  const edge = rim(-147,-119,147,119,-9,6);
  const lip = rim(-147,-119,147,119,-1,6);
  const road = rim(-145,-117,145,117,.5,5);
  const curb = rim(-144,-116,106,77,.5,5);
  const walk = rim(-143,-115,105,76,1.4,5);
  const lot = rim(-136,-108,97,68,1.4,3);
  const ground = rim(-136,-108,97,68,.5,3);
  const cut = rim(-73,-66,93,46,.5,2);
  const pit = rim(-69,-62,89,42,-5,1);
  for (let i=1; i<base.length-1; i++) m.triangle(base[0], base[i+1], base[i], slate);
  band(m, base, edge, '#29425d');
  band(m, edge, lip, '#536e84');
  band(m, lip, road, '#7890a3');
  band(m, road, curb, asphalt);
  band(m, curb, walk, stone);
  band(m, walk, lot, '#c9cfc9');
  band(m, lot, ground, '#9baaad');
  band(m, ground, cut, finished ? '#bfc6c0' : '#d6b17c');
  if (digging) {
    band(m, cut, pit, '#9a6849');
    for (let i=1; i<pit.length-1; i++) m.triangle(pit[0],pit[i],pit[i+1],'#aa7850');
  } else {
    band(m, cut, rim(-68,-61,88,41,.5,.5), '#a2aaa8');
  }
}

function street(m) {
  for (let x=-141; x<78; x+=20) tile(m,x,97.3,.65,10,1.4,'#e1ddc6');
  for (let y=-111; y<48; y+=20) tile(m,126.3,y,.65,1.4,10,'#e1ddc6');
  for (let i=0; i<6; i++) {
    tile(m,85+i*3.4,80,.65,2.1,34,white);
    tile(m,109,55+i*3.4,.65,33,2.1,white);
  }
  tile(m,-141,115,.65,281,.8,'#d0dbd9');
  tile(m,143,-111,.65,.8,222,'#d0dbd9');
  tile(m,80,80,.65,1.5,15,white);
  tile(m,129,50,.65,13,1.5,white);
  for (let i=-130; i<95; i+=13) {
    tile(m,i,68,1.47,.38,8,'#9aa7ad');
    tile(m,i,74.4,1.5,11,1.6,stone);
  }
  for (let i=-104; i<67; i+=13) {
    tile(m,97,i,1.47,8,.38,'#9aa7ad');
    tile(m,103.4,i,1.5,1.6,11,stone);
  }
  for (const [x,y,dx,dy] of [[-126,72,0,9],[74,72,0,9],[101,-89,9,0]]) {
    m.cylinder([x,y,1.4],[x,y,6],1.7,slate,0,7);
    m.cylinder([x,y,6],[x,y,31],.77,'#637587',0,7);
    m.beam([x,y,30],[x+dx,y+dy,34],1.1,slate);
    const u=x+dx, v=y+dy;
    m.box(u-1.6,v-1.6,33,3.2+dx*.42,3.2+dy*.42,1.15,slate);
    m.box(u-1.3,v-1.3,32.4,2.6+dx*.42,2.6+dy*.42,.65,'#fff0a7');
  }
}

// Two staggered rings form a faceted crown. Shared deterministic shapes
// keep plantings in the same place through reviews and time-lapse playback.
function crown(m, x, y, z, r, h, color) {
  const ring = (angle, dz) => Array.from({ length: 6 }, (_, i) => {
    const a = angle + i * Math.PI/3;
    const radius = r * (i % 2 ? .82 : 1);
    return [x+radius*Math.cos(a), y+radius*Math.sin(a), z+dz*h];
  });
  const low = ring(x, -.39), high = ring(x+.48, .4);
  for (let i=0; i<6; i++) {
    const j = (i+1) % 6;
    m.triangle([x,y,z-h],low[j],low[i],color);
    m.triangle(low[i],low[j],high[i],color);
    m.triangle(high[i],low[j],high[j],color);
    m.triangle(high[i],high[j],[x+.12*r,y,z+h],color);
  }
}

function tree(m, x, y, r) {
  m.cylinder([x,y,.5],[x,y,r*1.95],1.15,'#866143',0,6);
  for (const k of [-1,1]) {
    m.beam([x,y,r*.85],[x+k*r*.53,y-k*r*.2,r*1.7],1.3,'#765037');
    crown(m,x+k*r*.45,y-k*r*.26,r*1.66,.68*r,.86*r,k>0 ? '#439060' : '#64ab55');
  }
  crown(m,x,y,r*2.17,.87*r,r,r>11 ? '#81bd53' : '#60a961');
}

function plaza(m) {
  // Slab joints run out from the lobby to the pavement.
  for (let x=-9; x<29; x+=9.5) {
    for (let y=52; y<67; y+=5.33) tile(m,x,y,.68,9.12,4.93,'#ede7d6');
  }
  for (const [x,w] of [[-131,112],[39,54]]) {
    m.box(x,47,.5,w,19,1.7,stone);
    m.box(x+1.3,48.3,2.2,w-2.6,16.4,.5,'#85b455');
    for (let i=5;i<w-3;i+=7) crown(m,x+i,50,4,4,3.3,i%2 ? '#48905d' : '#67a844');
  }
  m.box(-133,-74,.5,49,114,1.6,stone);
  m.box(-131,-72,2.1,45,110,.45,'#83ad5b');
  for (const [x,y,r] of [[-117,-53,13],[-101,-28,11],[-120,1,14],[-111,55,11],
    [-84,55,10],[54,55,8],[82,56,10]]) tree(m,x,y,r);
  for (const x of [-47,41]) {
    for (const i of [1,14]) m.box(x+i,60,2.7,1.4,4.5,3.4,slate);
    for (let i=0;i<3;i++) m.box(x,60+i*1.65,6.1,17,1.42,.85,'#bc7647');
  }
  for (const x of [-12,32]) {
    for (const y of [55,64]) {
      m.cylinder([x,y,.5],[x,y,5.5],1,slate,0,7);
      m.cylinder([x,y,5.5],[x,y,6.3],1,white,0,7);
    }
  }
}

function excavator(m) {
  for (const y of [-21,-8]) {
    m.box(-122,y,.5,30,4.5,5,slate);
    for (let x=-119; x<=-95; x+=6) {
      m.cylinder([x,y-.35,3.1],[x,y+4.85,3.1],2,'#778592',0,8);
    }
  }
  m.cylinder([-107,-12,5.5],[-107,-12,7.5],7,slate);
  m.box(-122,-20,7.5,27,16,6.6,gold);
  m.box(-122.3,-20.3,9.2,9,16.6,2.4,slate);
  m.box(-109,-14,14.1,13,9.8,10.6,'#255473');
  m.box(-110,-15,24.7,15,12,1.8,gold);
  for (const x of [-109,-97]) m.box(x,-14.2,14.1,1.1,10.2,10.6,gold);
  m.box(-117,-17,14.1,1.5,1.5,6.5,slate);
  m.beam([-100,-17,12],[-82,-17,32],4.7,gold);
  m.beam([-82,-17,32],[-73,-17,24],4.5,gold);
  m.beam([-72,-17,27],[-76,-17,5],3.7,'#f19518');
  m.beam([-100,-17,10],[-87,-17,20],2.4,slate);
  m.beam([-87,-17,20],[-80,-17,30],1.5,stone);
  m.cylinder([-73,-20,25],[-73,-14,25],1.8,slate,0,8);
  m.box(-82,-22,.6,9,10,2,slate);
  m.beam([-78,-17,4],[-74,-17,7],7,slate);
}

function stores(m) {
  // Site office and corrugated shipping container.
  m.box(-130,-83,.5,48,18,16,'#e1e6df');
  m.box(-131,-84,16.5,50,20,1.8,'#4387ae');
  m.box(-130.3,-83.3,1,48.6,18.6,2.6,'#4387ae');
  for (const x of [-125,-111]) {
    for (const y of [-83.2,-65.2]) m.box(x,y,7.2,11,.4,6.6,'#2b536e');
  }
  m.box(-94,-64.7,1.6,8,.6,13,'#345e79');
  m.box(-95,-64.1,.5,10,3,1.2,steel);
  m.box(-130,-57,.5,42,17,15,'#2c829c');
  for (let i=-128;i<-88;i+=3.5) {
    m.box(i,-57.55,1,1,18.1,14,'#5aa5bb');
    tile(m,i,-56,15.65,1,15,'#68abc1');
  }
  for (let i=0;i<4;i++) {
    const x=-60+i*38;
    m.box(x,-84,.5,29,12,1.6,'#754a36');
    for (let j=0;j<4;j++) m.box(x+1,-84+j*3,2.1,27,2.7,5+i, i%2 ? steel : '#cb8f4c');
    for (const u of [x+6,x+22]) m.box(u,-84.2,2,1.1,12.4,5.4+i,slate);
  }
  for (let i=0;i<4;i++) m.box(35,47+i*4,.5,39,3.3,4.5,'#e29949');
}

function fence(m, x, w) {
  m.box(x,65,.5,w,1.3,9.5,'#326081');
  m.box(x,64.7,10,w,1.9,1.1,steel);
  for (let i=0;i<w;i+=12) m.box(x+i,64.5,.5,1.3,2.3,9.5,'#789eb4');
  m.box(x+w/2-5,66.4,3.5,10,.5,5,white);
  m.box(x+w/2-4,66.9,6.5,8,.36,1.35,orange);
}

function works(m, digging, blueprint) {
  stores(m);
  fence(m,-132,94);
  fence(m,19,74);
  for (let x=-33; x<=15; x+=12) {
    m.box(x-2,64,.5,4,4,1.1,slate);
    m.box(x-1.25,64.75,1.6,2.5,2.5,4,orange);
    m.box(x-1.3,64.7,3.5,2.6,2.6,1,white);
  }
  if (!digging) return;
  for (let x=-58; x<81; x+=34) {
    for (let y=-51; y<40; y+=27) {
      m.box(x-5,y-5,-5,10,10,2.6,'#c7c1af');
      for (const k of [-2,2]) m.box(x+k,y,-2.4,.95,.95,4,'#77452b');
    }
  }
  for (let i=0;i<4;i++) crown(m,-126+13*i,-33,1,7,5+i%2*2,'#b48454');
  if (!blueprint) excavator(m);
}

function barrier(m, x, y, z) {
  for (const k of [3,31]) {
    m.box(x+k-1,y-2,z,4,6,1.4,slate);
    m.box(x+k,y+.2,z+1.4,2,1.6,10,slate);
    m.box(x+k-.5,y-.5,z+11.4,3,3,2,gold);
  }
  m.box(x,y,z+4,36,2,6,white);
  for (const v of [y-.1,y+2.1]) {
    for (let i=x;i<x+35;i+=7) {
      quad(m,[i,v,z+4],[i+3.6,v,z+4],[i+7,v,z+10],[i+3.4,v,z+10],orange);
    }
  }
}

function puddle(m, x, y, r) {
  const points = Array.from({ length: 10 }, (_, i) => {
    const a = i * Math.PI/5;
    return [x+r*Math.cos(a),y+r*(.27+i%3*.065)*Math.sin(a),.8];
  });
  for (let i=0;i<10;i++) m.triangle([x,y,.8],points[i],points[(i+1)%10],'#499ab9');
  tile(m,x-r*.6,y-.9,.95,r*.86,.85,'#a2e8ef');
}

function landscape(mesh, scene, blueprint) {
  const digging = scene.built < .1;
  const finished = scene.built >= .95;
  block(mesh,digging,finished);
  street(mesh);
  mesh.box(-135,-107,.5,230,18,1,'#79a35e');
  for (let i=0; i<8; i++) tree(mesh,-122+i*29,-98,10+(i*3)%5);
  if (finished) plaza(mesh);
  else works(mesh,digging,blueprint);
  if (scene.water || scene.rain) {
    for (const x of [-89,-39,8,66]) puddle(mesh,x,88,14);
    if (!finished) {
      puddle(mesh,-58,54,13);
      puddle(mesh,-13,51,16);
      puddle(mesh,-94,4,12);
    }
  }
  if (scene.delay || scene.hold) {
    barrier(mesh,-27,70,1.4);
    if (!scene.mobile) barrier(mesh,33,81,.5);
  }
}

module.exports = { landscape };
