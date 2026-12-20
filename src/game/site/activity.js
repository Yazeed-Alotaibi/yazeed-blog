import { dark, gold, red, steel, project, WIDTH, HEIGHT } from './drawing';

// Hoist, trolley and counterweight share a rigid jib rotating in plan.
export function crane(d, scene, time, progress) {
  if (progress === 1 && !scene.preview) return;
  const { box, line, path, oval } = d;
  const parked = (scene.craneFault && !scene.reducedLoad) || scene.hold;
  const t = parked ? 0 : time;
  const x = -106, y = 31, height = 134;
  const angle = -.69 + .13 * Math.sin(t * .49);
  const arm = (r, h=0) => [x + r*Math.cos(angle), y + r*Math.sin(angle), height+h];
  const shade = '#c47621', yellow = '#ffc347', light = '#ffde7a';
  box(x-11,y-11,0,22,22,6,steel);
  for (let z=6;z<height;z+=12) {
    line([x-6,y,z], [x+6,y,z+12],yellow,2);
    line([x+6,y,z], [x-6,y,z+12],shade,1.4);
    line([x-6,y,z], [x+6,y,z],light,1.2);
  }
  for (const dx of [-6,6]) line([x+dx,y,6], [x+dx,y,height],yellow,2.7);
  box(x-8,y-7,height-15,17,14,8,gold);
  box(x+3,y-7,height-11,12,10,12,dark);
  box(x+2,y-8,height,13,12,2,gold);
  const spire = arm(0,29);
  for (const offset of [-47,72,148]) line(spire,arm(offset,7),'#ffedb9',1.25);
  for (const offset of [-9,9]) line(spire,arm(offset,7),yellow,2);
  for (let i=-50; i<150;i+=10) {
    line(arm(i), arm(i+5,7),yellow,1.4);
    line(arm(i+5,7),arm(i+10),shade,1.4);
  }
  line(arm(-50,7),arm(150,7),light,2.4);
  line(arm(-50),arm(150),yellow,2.6);
  const [cx,cy] = project(arm(-45));
  d.ctx.fillStyle = '#afbdc0';
  d.ctx.fillRect(cx-8,cy,19,12);
  d.ctx.fillStyle = '#687f92';
  d.ctx.fillRect(cx+5,cy,6,12);
  const r = parked ? 64 : 84 + 44*Math.sin(t*.72);
  const [u,v] = project(arm(r));
  const cable = parked ? 34 : (scene.preview ? 18 : 20+52*(1-progress))*(.78+.22*Math.sin(t*1.62));
  const hookX = u + (parked ? 0 : 1.8*Math.sin(t*1.9));
  const hookY = v+cable;
  for (const offset of [-2,2]) path([[u+offset,v],[hookX+offset,hookY]],null,'#d7e5df',1.15);
  d.ctx.fillStyle = '#f69927';
  d.ctx.fillRect(u-5,v-2,10,5);
  d.ctx.fillRect(hookX-3,hookY,6,6);
  if (!parked && !scene.preview && progress < .8) {
    const half = scene.reducedLoad ? 10 : 21;
    path([[hookX-half+4,hookY+15],[hookX,hookY+5],[hookX+half-4,hookY+15]],null,'#ffd888',1.1);
    path([[hookX-half,hookY+15],[hookX+half,hookY+15]],null,'#415970',6);
    path([[hookX-half,hookY+13],[hookX+half,hookY+13]],null,'#d7e7e5',2);
  }
  if (scene.craneFault && parked) {
    const [a,b] = project([x,y,90]);
    oval([a,b], 18 + 2*Math.sin(time*3),18 + 2*Math.sin(time*3),'#ff583833');
    oval([a,b], 12,12, '#a82926','#ffe6c3',2);
    path([[a-5,b-5],[a+5,b+5]],null,'#fff',3);
    path([[a+5,b-5],[a-5,b+5]],null,'#fff',3);
    if (scene.breakdown) {
      const [cx,cy] = project(arm(5));
      for (let i=0;i<5;i++) {
        const f = (i/5+time*.42)%1;
        oval([cx+5+f*16,cy+3-f*30],4+f*9,4+f*9,`rgba(187,203,211,${.8*(1-f)})`);
      }
    }
  }
}

function truck(d, x, y, mobile, stopped, time) {
  const { box, oval, line } = d;
  d.deck(x-3,y-2,0,51,19,'#11273e70');
  box(x,y,3,44,14,5,dark);
  box(x+30,y,6,14,14,11,mobile ? gold : red);
  box(x+31,y,12,13,14,6,dark);
  box(x+30,y,18,14,14,1.5,mobile ? gold : red);
  for (const i of [6,15,37]) {
    const center = project([x+i,y+14,4]);
    oval(center, 4.1,4.7,'#10283e');
    oval(center, 1.85,2.2,'#90aaba');
  }
  if (mobile) {
    box(x+3,y,7,23,14,9,gold);
    const top = [x+7,y-42,86];
    line([x+9,y+8,15], top,'#263d55',9);
    line([x+9,y+8,15],top,'#ffb328',6);
    const hook = [x+7,y-42,56+6*Math.cos(time)];
    line(top,hook,'#ffdf83',1.6);
    oval(project(hook),2.5,3,'#fdb731');
  } else {
    box(x,y,8,29,14,12,steel);
    for (let k=2;k<29;k+=4) line([x+k,y+14,9],[x+k,y+14,19],'#7593a7',1);
  }
  if (stopped) {
    const light = project([x+39,y+6,21]);
    oval(light, 5+Math.cos(time*4),5+Math.cos(time*4),'#ff911c77');
    oval(light,2,2,'#ffdd66');
  }
}

// A stationary lift cage and a pulsing amber warning on the street elevation.
function stalledLift(d, time, progress) {
  const top = 6 + 104 * Math.min(1, (progress - .1) / .6);
  const z = top * .38;
  for (const y of [-27,-8]) {
    d.box(86,y,1,3,3,top,gold);
    for (let h=6; h<top; h+=13) d.line([84,y,h],[90,y,h], '#815123', 2);
  }
  d.box(89,-28,z,11,25,20,gold);
  d.box(90,-27,z+6,11,23,9,dark);
  for (let y=-24;y<-5;y+=5) d.line([101,y,z+6],[101,y,z+15],'#ffd35b',1.5);
  const beacon = project([96,-16,z+24]);
  d.oval(beacon,9+Math.sin(time*4),9+Math.sin(time*4),'#f6601577');
  d.oval(beacon,4,4,'#ffe062','#74301c',1.5);
}

export function activity(d, scene, time, progress) {
  if (scene.lift && progress > .25) stalledLift(d, time, progress);
  const stopped = scene.hold || scene.delay || scene.mobile;
  const cycle = (time*20 + 30)%215;
  const x = scene.mobile ? 30 : stopped ? -82 : -124 + cycle;
  d.ctx.save();
  if (!stopped) d.ctx.globalAlpha = Math.min(1,cycle/15,(215-cycle)/15);
  truck(d,x,81,scene.mobile,stopped,time);
  d.ctx.restore();
  crane(d,scene,time,progress);
  if (scene.hold || progress >= .95) return;
  // Hard hats and high visibility vests at the access gate.
  for (const i of [0,1,2]) {
    const [a,b] = project([-76+i*24+5*Math.sin(time*.95+i*2),52+i%2*6,2]);
    d.oval([a+2,b],4,1.5,'#182b4b55');
    d.path([[a,b],[a,b-9]],null,'#234156',3);
    d.path([[a,b-4],[a,b-9]],null,i === 1 ? '#ff6622' : '#eff738',4);
    d.oval([a,b-11],2.65,2.2,'#ffcb36');
  }
}

export function weather(d, time) {
  d.ctx.save();
  d.ctx.globalCompositeOperation = 'source-atop';
  d.ctx.fillStyle = '#16447840';
  d.ctx.fillRect(0,0,WIDTH,HEIGHT);
  d.ctx.restore();
  for (let i=0; i<110; i++) {
    const speed = 140 + (i*37)%120;
    const y = ((time*speed+i*97)%(HEIGHT+20))-10;
    const x = ((i*139+WIDTH-y*.36)%WIDTH);
    d.path([[x,y],[x-3.6,y+10]],null,i%2 ? '#c1f3ffb3' : '#8acfff8a',1.3);
  }
  for (let i=0;i<12;i++) {
    const f = (time*1.4+i*.31)%1;
    const pos = project([i*21-126,90+i%3*9]);
    d.oval(pos,9*f,3*f,null,`rgba(192,244,255,${1-f})`,1.3);
  }
}
