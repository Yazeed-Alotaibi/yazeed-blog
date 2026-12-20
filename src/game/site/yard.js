import { concrete, dark, gold, project, red, steel } from './drawing';
import { office } from './office';

function tree(d, x, y, size) {
  const [u,v] = project([x,y]);
  d.oval([u+4,v], size, size*.38, '#0f283f40');
  d.box(x-1,y-1,0,2,2,size,['#966344','#704c40','#5c463c']);
  const crown = v-size*1.35;
  const left = [u-size,crown], top = [u,crown-size*1.32], right = [u+size,crown];
  const low = [u,crown+size*.86], mid = [u+size*.3,crown-size*.35];
  d.path([top,right,low,left], '#2b896b');
  d.path([top,mid,left], '#a6d871');
  d.path([top,right,mid], '#61b87b');
  d.path([left,mid,low], '#5fbb74');
}

function hoarding(d, x, y, length) {
  d.box(x,y,0,length,1.5,10, dark);
  for (let i=0; i<length; i+=10) d.line([x+i,y+2,0],[x+i,y+2,10],'#83aec2',1);
  d.box(x,y,10,length,2,1.4,steel);
}

function barrier(d, x, y) {
  for (const i of [2,33]) d.box(x+i,y,0,2,3,11,dark);
  d.box(x,y,5,38,2,6,concrete);
  for (let i=1;i<34;i+=7) {
    d.face([[x+i,y+2,5],[x+i+4,y+2,5],[x+i+7,y+2,11],[x+i+3,y+2,11]],'#ee5b34');
  }
}

function street(d) {
  d.box(-147,-119,-12,294,238,12,['#94a9b5','#425e78','#293d58']);
  d.deck(-147,78,0,294,40,'#384e65');
  d.deck(107,-119,0,40,237,'#384e65');
  for (let i=-142;i<90;i+=20) d.line([i,98],[i+10,98],'#b3ced3',1.5);
  for (let i=-112;i<62;i+=20) d.line([127,i],[127,i+10],'#b3ced3',1.5);
  for (let i=0;i<6;i++) {
    d.deck(88+i*3,80,0,1.6,35,'#c6d9d9');
    d.deck(109,59+i*3,0,35,1.6,'#c6d9d9');
  }
  d.line([-147,117],[147,117],'#8ba4b5',1.4);
  d.line([146,-119],[146,117],'#8ba4b5',1.4);
  d.box(-147,-119,0,253,196,1.5,concrete);
}

function excavator(d) {
  const { box, line } = d;
  box(34,2,0,32,14,5,dark);
  box(39,1,5,25,15,7,gold);
  box(48,3,12,13,11,10,dark);
  box(47,2,22,15,13,2,gold);
  const boom = [[41,10,9],[24,10,31],[9,10,8]];
  line(boom[0],boom[1],'#fc9e22',5);
  line(boom[1],boom[2],'#ffd467',3.5);
  line([32,10,15],[24,10,29],'#6b503d',1.5);
  box(7,6,1,9,10,7,dark);
}

export function yard(d, scene, progress, blueprint) {
  const { box, line, deck } = d;
  const finished = progress >= .95;
  street(d);
  deck(-142,-114,2,241,185,finished ? '#9eb6af' : '#cbad81');
  deck(-141,-113,2,238,23,'#75a379');
  for (let x=-131; x<98; x+=26) tree(d,x,-102,11+(x%5));
  // The footprint, excavation, temporary stores and construction fence.
  deck(-73,-65,2,167,113,'#956f54');
  deck(-67,-59,2,155,101,'#b69067');
  if (progress < .1) {
    for (let x=-60; x<=75; x+=33) {
      for (let y=-52; y<=36; y+=26) box(x,y,0,8,8,4,steel);
    }
  }
  if (!finished) {
    for (const y of [-83,-60]) {
      box(-127,y,0,43,17,15,['#78bbce','#317791','#25516b']);
      for (let k=0;k<41;k+=4) line([-126+k,y+17,1],[-126+k,y+17,14],'#62a6b8',1);
    }
    for (let k=0;k<5;k++) box(-118,-29+k*5,1,36,3,5,steel);
    for (let i=0;i<3;i++) box(25+i*18,-84,1,15,15,13,gold);
  }
  // Shadow to the right of the frame.
  d.face([[55,-57],[86,-47],[106,-8],[106,64],[74,47]],'#162e4840');
  office(d, progress, scene.planned, blueprint);
  if (progress < .07 && !blueprint) excavator(d);
  if (finished) {
    deck(-130,43,2,116,24,'#78a96c');
    deck(30,43,2,66,24,'#78a96c');
    for (const x of [-119,-83,-49,48,80]) tree(d,x,55,12);
  } else {
    for (let k=0;k<4;k++) box(30,48+k*4,1,41,3,4,gold);
    hoarding(d,-135,68,95);
    hoarding(d,9,68,83);
    for (let x=-40;x<=8;x+=12) {
      box(x,67,0,4,4,2,red);
      box(x+1,68,2,2,2,5,gold);
    }
  }
  if (scene.water || scene.rain) {
    for (const base of [[-60,52],[85,50],[-94,-12],[-19,53]]) {
      const [x,y] = project(base);
      d.oval([x,y],16,4,'#67acbd');
      d.oval([x-3,y-1],8,.9,'#a8e7ed');
    }
  }
  if (scene.delay || scene.hold) {
    barrier(d,-37,74);
    barrier(d,28,86);
  }
}
