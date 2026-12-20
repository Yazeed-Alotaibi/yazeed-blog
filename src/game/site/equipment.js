'use strict';

// Each moving part has a local origin at its hinge. Groups 1–7 belong to the
// tower, 8–11 to the vehicle, 12–13 to the lift and 14–23 to the two workers.
const yellow = '#ffb522', light = '#ffdc50', orange = '#dc6817';
const navy = '#193550', glass = '#236289', steel = '#8badc5';
const white = '#f6f7ec', red = '#f0482e', rubber = '#172535';
const origin = [0, 0, 0], hidden = [0, 0, 0], unit = [1, 1, 1];
const clamp = x => Math.max(0, Math.min(1, x));
const { PI, sin, cos } = Math;

function tower(m, scene) {
  // Fixed mast and slewing ring. Stagger the diagonals along each face.
  m.box(-12,-12,0,24,24,5,steel,1);
  m.box(-8,-8,5,16,16,3,orange,1);
  for (const x of [-5,5]) for (const y of [-5,5]) {
    m.box(x-1,y-1,8,2,2,121,yellow,1);
  }
  for (let i=0; i<10; i++) {
    const z = 8+i*12, s = i%2 ? 5 : -5;
    for (const edge of [-5,5]) {
      m.beam([s,edge,z],[-s,edge,z+12],1.3,light,1);
      m.beam([edge,-s,z],[edge,s,z+12],1.3,yellow,1);
    }
    m.box(-6,-6,z,12,12,1.3,orange,1);
  }
  m.cylinder([0,0,128],[0,0,133],9,navy,1,12);

  // The head, cabin, two trusses and counterweights slew as a single unit.
  m.box(-10,-8,-1,22,16,3,yellow,2);
  m.box(5,5,-12,11,9,13,orange,2);
  m.box(6,5,-9,11,10,9,glass,2);
  m.box(5,4,0,13,12,2,white,2);
  m.box(13,15,-9,1,1,9,light,2);
  m.box(-49,-6,-2,42,12,3,orange,2);
  for (let i=0; i<3; i++) m.box(-49+i*5,-7,-12,4.6,14,10,steel,2);
  for (const edge of [-4,4]) {
    m.box(-48,edge-1,0,198,2,2,yellow,2);
    for (let x=-48; x<150; x+=11) {
      const apex = [x+5.5,0,7];
      m.beam([x,edge,1],apex,1.25,light,2);
      m.beam(apex,[x+11,edge,1],1.25,yellow,2);
    }
    m.beam([-8,edge,1],[0,edge/2,27],2.2,orange,2);
    m.beam([8,edge,1],[0,edge/2,27],2.2,light,2);
    m.beam([0,edge/2,27],[-46,edge,3],1.15,white,2);
  }
  m.box(-48,-1,6,198,2,2,light,2);
  for (const r of [69,139]) m.beam([0,0,27],[r,0,7],1.15,white,2);
  m.box(-2,-3,26,4,6,2,navy,2);
  m.box(-1.5,-1.5,28,3,3,2,red,2);
  m.box(145,-4,-1,5,8,3,red,2);

  // Trolley, twin hoist lines and hook block. Local cable length is one.
  m.box(-5,-5,-2,10,10,3,orange,3);
  for (const x of [-2,2]) {
    m.cylinder([x,-5,1],[x,5,1],1.5,navy,3,6);
    m.box(x-.5,-.5,-1,1,1,1,white,4);
  }
  m.box(-3,-2,-3,6,4,5,yellow,5);
  m.cylinder([0,-2.5,0],[0,2.5,0],1.6,navy,5,8);
  m.beam([0,0,-3],[0,0,-6],1.8,navy,5);
  m.beam([0,0,-6],[2,0,-5],1.6,navy,5);

  const fault = scene.craneFault && !scene.reducedLoad;
  const parked = scene.hold || scene.stopped || fault;
  const loaded = !parked && !scene.preview;
  if (loaded) {
    const span = scene.reducedLoad ? 10 : 21;
    for (const side of [-1,1]) m.beam([0,0,-6],[side*span*.8,0,-15],1.1,white,6);
    for (const z of [-20,-15]) m.box(-span,-3,z,span*2,6,1.3,steel,6);
    m.box(-span,-.8,-19,span*2,1.6,5,navy,6);
  }
  if (fault) {
    // Red placard faces the street. The cross remains clear without colour.
    m.cylinder([0,-1.2,0],[0,1.2,0],11,white,7,12);
    m.cylinder([0,-2,0],[0,2,0],10,scene.breakdown ? '#be222b' : red,7,12);
    for (const y of [-2.5,2.5]) {
      for (const s of [-1,1]) m.beam([-5,y,s*5],[5,y,-s*5],2.6,white,7);
    }
  }

  const foot = [-106,31,.5], pivot = [-106,31,134], sign = [-97,40,94];
  const trolley = [0,0,134], cable = [0,0,132], hook = [0,0,0];
  const length = [1,1,1], pulse = [1,1,1];
  return (time, progress, pose) => {
    const done = progress >= 1 && !scene.preview;
    const visible = done ? hidden : unit;
    const t = parked ? 0 : time;
    const yaw = -.64 + .23*sin(t*.4);
    // Retract over the clear strip alongside the office as the roof rises.
    const reach = parked ? 26 : 27 + (65+29*sin(t*.64))*clamp((.77-progress)/.2);
    trolley[0] = cable[0] = hook[0] = pivot[0] + reach*cos(yaw);
    trolley[1] = cable[1] = hook[1] = pivot[1] + reach*sin(yaw);
    const carrying = loaded && progress < .62;
    const floor = 6 + 104*clamp((progress-.1)/.6);
    const low = Math.min(125, floor + (carrying ? 33 : 14));
    const height = low + (126-low)*(.55+.45*sin(t*1.1));
    hook[2] = parked ? 107 : height - clamp((progress-.76)/.08)*(height-101-6*sin(t*1.1));
    length[2] = cable[2] - hook[2];
    pose(1,origin,foot,0,visible);
    pose(2,origin,pivot,yaw,visible);
    pose(3,origin,trolley,yaw,visible);
    pose(4,origin,cable,yaw,done ? hidden : length);
    pose(5,origin,hook,yaw,visible);
    if (loaded) pose(6,origin,hook,yaw,carrying ? unit : hidden);
    if (fault) {
      pulse[0] = pulse[2] = 1+.08*sin(time*3);
      pose(7,origin,sign,-PI/4,done ? hidden : pulse);
    }
  };
}

function wheels(m, x, group) {
  for (const side of [-1,1]) {
    m.cylinder([x,side*5,4],[x,side*9,4],4,rubber,group,10);
    m.cylinder([x,side*9,4],[x,side*9.4,4],2.2,steel,group,8);
    m.box(x-.55,side*9.55-.2,2.4,1.1,.4,3.2,navy,group);
  }
}

// A telescopic hydraulic boom. Both the vertical fall and the hook use the
// moving sheave position, so luffing never tilts the free section of rope.
function mobileCrane(m) {
  for (const x of [-19,4]) {
    m.box(x-1.6,-16,4,3.2,32,3,steel,8);
    for (const y of [-15,15]) {
      m.box(x-2,y-2,0,4,4,1,navy,8);
      m.cylinder([x,y,.8],[x,y,8],1.2,yellow,8,6);
    }
  }
  m.cylinder([-9,0,8],[-9,0,11],8,navy,8);
  m.box(-23,-8,11,26,16,6,yellow,8);
  m.box(-22,0,17,9,9,8,glass,8);
  m.box(-23,-1,25,11,11,1.5,yellow,8);
  m.box(-4,-4,-1,8,8,44,orange,9);
  m.box(-3,-3,42,6,6,37,yellow,9);
  m.box(-2,-2,79,4,4,26,steel,9);
  m.box(-3,-3,103,6,6,4,red,9);
  m.box(-.55,-.55,-1,1.1,1.1,1,navy,10);
  m.box(-2.5,-2.5,-3,5,5,5,yellow,11);
  m.beam([0,0,-3],[0,0,-6],1.8,navy,11);
  m.beam([0,0,-6],[2,0,-5],1.7,navy,11);
  const pivot = [36,98,17], tip = [36,0,0], hook = [36,0,0], length = [1,1,1];
  return (time,pose) => {
    const tilt = .46 + .045*sin(time*.78);
    tip[1] = hook[1] = pivot[1] - 105*sin(tilt);
    tip[2] = pivot[2] + 105*cos(tilt);
    length[2] = 26 + 10*sin(time*1.35);
    hook[2] = tip[2] - length[2];
    pose(9,origin,pivot,-PI/2,unit,tilt);
    pose(10,origin,tip,0,length);
    pose(11,origin,hook);
  };
}

function vehicle(m, scene) {
  const mobile = scene.mobile;
  const parked = scene.hold || scene.delay || scene.stopped;
  const paint = mobile ? yellow : red;
  m.box(-24,-8,4,48,16,4,navy,8);
  m.box(9,-8,8,15,16,6,paint,8);
  m.box(9,-7.8,14,14,15.6,6,glass,8);
  m.box(8,-8,20,16,16,1.5,paint,8);
  m.box(8,-8,13,3,16,8,paint,8);
  m.box(24,-9,5,1.5,18,2,steel,8);
  m.box(24,-4,8,1,8,4,navy,8);
  for (const y of [-6,6]) m.box(24,y-1.5,9,1,3,2,white,8);
  if (mobile || parked) m.cylinder([15,0,21],[15,0,24],1.8,orange,8,8);
  const axles = [[-18,0,4],[-8,0,4],[17,0,4]];
  for (let i=0; i<3; i++) wheels(m,axles[i][0],mobile ? 8 : 9+i);
  if (!mobile) {
    // Corrugated freight box with contrasting doors and retaining bars.
    m.box(-24,-8,8,31,16,15,'#328ac1',8);
    m.box(-24,-8,23,31,16,1.3,white,8);
    for (let x=-23; x<=6; x+=4) m.box(x,-8.5,8,1.1,17,15,'#73bcdb',8);
    for (const y of [-5,5]) m.box(-24.6,y-.5,8,1,1,15,white,8);
  }
  const boom = mobile && mobileCrane(m);
  const center = [0,98,.5];
  return (time,pose) => {
    const x = mobile ? 45 : parked ? -85 : -35+85*cos(time*.33);
    center[0] = x;
    pose(8,origin,center);
    if (mobile) return boom(time,pose);
    for (let i=0; i<3; i++) pose(9+i,axles[i],center,0,unit,x/4);
  };
}

function stalledLift(m) {
  for (const y of [-27,-8]) {
    m.box(0,y,0,3,3,108,yellow,12);
    for (let h=9; h<107; h+=14) m.box(-2,y,h,8,3,1.8,orange,12);
  }
  m.box(3,-28,39,12,24,21,orange,12);
  m.box(4,-29,45,12,26,10,navy,12);
  for (let y=-28; y<=-4; y+=4) m.box(15.8,y,44,1,1.2,12,light,12);
  m.box(2,-30,60,15,28,2,light,12);
  // Warning diamond on the outside of the stalled cage.
  m.beam([0,-6,-6],[0,6,6],1.7,navy,13);
  m.beam([0,-6,6],[0,6,-6],1.7,navy,13);
  for (const x of [-1,1]) {
    m.triangle([x,-11,0],[x,0,11],[x,11,0],light,13);
    m.triangle([x,-11,0],[x,11,0],[x,0,-11],light,13);
  }
  m.box(-1.5,-1.5,-1,3,3,8,navy,13);
  m.box(-1.5,-1.5,-6,3,3,3,navy,13);
  const base = [86,0,.5], sign = [99,-16,0], height = [1,1,1], pulse = [1,1,1];
  return (time,progress,pose) => {
    height[2] = Math.min(1, (progress-.1)/.6);
    sign[2] = height[2]*73;
    pulse[1] = pulse[2] = 1+.08*sin(time*4);
    pose(12,origin,base,0,progress > .25 ? height : hidden);
    pose(13,origin,sign,PI/6,progress > .25 ? pulse : hidden);
  };
}

// Each worker has a separate hip and shoulder swing on both sides. Tie the
// stride to distance along the path so slowing to turn also slows the feet.
function worker(m, id, y, offset, vest) {
  const skin = id === 14 ? '#a95937' : '#f6bc83';
  m.box(-1.5,-2,0,3,4,5,vest,id);
  m.box(-1.6,-2.1,1,3.2,4.2,1,white,id);
  m.box(-1.3,-1.45,5,2.7,2.9,3,skin,id);
  m.box(.8,-1.6,6,1,3.2,1,navy,id);
  m.cylinder([.25,0,7.3],[.25,0,8.1],2.55,yellow,id,8);
  m.cylinder([0,0,8],[0,0,9.5],2,light,id,8);
  for (let i=0; i<2; i++) {
    const side = i ? 1 : -1;
    const leg = id+1+i, arm = id+3+i;
    m.box(-.85,side-.85,-4.7,1.7,1.7,5,navy,leg);
    m.box(-1,side-.9,-5.7,2.9,1.8,1.3,rubber,leg);
    m.box(-.7,side*2.6-.7,-2.5,1.4,1.4,3,vest,arm);
    m.beam([0,side*2.6,-2.2],[1,side*2.6,-4.5],1.3,skin,arm);
    m.box(.4,side*2.6-.7,-5,1.6,1.4,1.5,rubber,arm);
  }
  const hip = [0,y,0], shoulder = [0,y,0];
  return (time,progress,pose) => {
    const t = time*.42 + offset;
    const speed = cos(t);
    const yaw = PI/2*(1-clamp(Math.abs(speed)*5)*Math.sign(speed));
    const x = -49+22*sin(t);
    const swing = sin(x*.66)*.43*clamp(Math.abs(speed)*4);
    hip[0] = shoulder[0] = x;
    hip[2] = .5+5.7*cos(swing)+1.85*Math.abs(sin(swing));
    shoulder[2] = hip[2]+4.2;
    const size = progress >= .95 ? hidden : unit;
    pose(id,origin,hip,yaw,size);
    pose(id+1,origin,hip,yaw,size,swing);
    pose(id+2,origin,hip,yaw,size,-swing);
    pose(id+3,origin,shoulder,yaw,size,-swing);
    pose(id+4,origin,shoulder,yaw,size,swing);
  };
}

function equipment(mesh, scene) {
  const crane = tower(mesh,scene);
  const truck = vehicle(mesh,scene);
  const lift = scene.lift && stalledLift(mesh);
  const halt = scene.hold || scene.stopped;
  const crew = !halt && !scene.preview && scene.built < .95;
  const first = crew && worker(mesh,14,54,0,'#ff6327');
  const second = crew && worker(mesh,19,61,2.2,'#deff32');
  return (time,progress,pose) => {
    const t = halt ? 0 : time;
    crane(t,progress,pose);
    truck(t,pose);
    if (lift) lift(t,progress,pose);
    if (crew) {
      first(t,progress,pose);
      second(t,progress,pose);
    }
  };
}

module.exports = { equipment };
