import { structure } from '../construction';
import { concrete, dark, project, steel } from './drawing';

const X = -65, Y = -58, W = 150, D = 96;
const FLOOR = 26;
const frameHeight = frame => 22 * Math.min(1, frame / .76);
const slabDepth = frame => 4 * Math.max(0, (frame - .76) / .24);
const level = frame => frameHeight(frame) + slabDepth(frame);

// In site view only draw outstanding work. In blueprint view start from an
// empty footprint, so it remains possible to inspect the design at handover.
function outline(d, model, target, fullPlan) {
  const ink = fullPlan ? '#68e6ff' : '#8befff';
  const { ctx, deck, face, line } = d;
  ctx.save();
  ctx.setLineDash(fullPlan ? [5, 3] : [3, 2]);
  if (target.foundation > model.foundation) {
    deck(X+W*model.foundation, Y, 6, W*(target.foundation-model.foundation), D, '#42d4ff20', ink, 1.6);
  }
  target.floors.forEach(({ frame, glass }, i) => {
    const built = model.floors[i];
    const z = 6 + FLOOR * i;
    if (frame > built.frame) {
      const base = z + level(built.frame);
      const top = z + level(frame);
      for (const x of [X, X + W/2, X + W]) {
        for (const y of [Y, Y+D]) line([x,y,base], [x,y,top], ink, 1.3);
      }
      deck(X, Y, top, W, D, '#42d4ff1e', ink, 1.6);
    }
    if (glass > built.glass) {
      for (const side of [false, true]) {
        const p = (t,h) => side ? [X+W,Y+D*t,z+h] : [X+W*t,Y+D,z+h];
        face([p(built.glass,0),p(glass,0),p(glass,22),p(built.glass,22)], '#42d4ff28', ink, 1.4);
      }
    }
  });
  if (target.roof > model.roof) {
    const z = 6 + FLOOR * 4 + 2;
    deck(-36,-39,z+13,42,29,'#42d4ff22',ink,1.3);
    deck(-38,6,z+2,96,14,'#42d4ff22',ink,1.3);
  }
  ctx.restore();
}

function glazing(d, z, progress, side) {
  const count = side ? 8 : 12;
  const width = side ? D / count : W / count;
  const p = (u, h) => side ? [X+W-1, Y+u, z+h] : [X+u, Y+D-1, z+h];
  const mullion = side ? '#99bfcf' : '#f0f7ec';
  const glass = side ? ['#184761','#285c78','#397995'] : ['#297087','#4594a3','#63b9c3'];
  for (let i = 0; i < count; i++) {
    const a = i * width;
    const b = Math.min((i+1)*width, progress*count*width);
    if (b <= a) break;
    const panel = (lo, hi, color) => d.face([p(a,lo),p(b,lo),p(b,hi),p(a,hi)],color);
    panel(0, 22, glass[(i + Math.floor(z / FLOOR)) % 3]);
    panel(0, 3.2, side ? '#143952' : '#1f5369');
    panel(18.5, 22, '#17395880');
    if (i % 3 === 0) d.face([p(a,4),p(b,15),p(b,21),p(a,10)],'#ddffff38');
    d.line(p(a, 0), p(a, 22), mullion, i % 3 === 0 ? 2.2 : 1);
    d.line(p(a, 15), p(b, 15), '#c1e1e37a', .8);
  }
}

function rooftop(d, roof) {
  const z = 6 + 4 * FLOOR;
  // Raised parapet, mechanical plant, louvres and a roof access core.
  d.box(X+2, Y+2, z, W-4, D-4, roof*2, steel);
  const top = z + roof*2;
  d.deck(X+5, Y+5, top, W-10, D-10, '#b7cdd3');
  d.box(-34,-37,top,38,25,11*roof,concrete);
  d.box(-36,-39,top+11*roof,42,29,1.8*roof,steel);
  for (let i = 0; i < 3; i++) {
    const x = 20 + i * 18;
    d.box(x,-29,top,14,20,6*roof,dark);
    d.box(x,-29,top+6*roof,14,20,2*roof,steel);
    const center = project([x+7,-19,top+8*roof]);
    d.oval(center, 6, 2.8, '#24455d');
    d.oval(center, 2, 1, '#a3bccf');
  }
  for (let i = 0; i < 7; i++) {
    const installed = Math.max(0, Math.min(1, roof*7-i));
    if (!installed) break;
    d.box(-38+i*14, 6, top, 12*installed, 14, 1.5, ['#32638a','#234967','#1f364e']);
    if (installed > .5) d.line([-32+i*14,6,top+1.5],[-32+i*14,20,top+1.5],'#90d6f2',.7);
  }
}

export function office(d, progress, goal, fullPlan) {
  const model = structure(progress);
  const { deck, box, line } = d;
  if (fullPlan) {
    outline(d, structure(0), structure(1), true);
    return;
  }
  if (model.foundation > 0) {
    box(X-3,Y-3,0,W+6,D+6,model.foundation*6,concrete);
    deck(X,Y,6*model.foundation,W,D,'#bfc9c7');
    if (model.foundation < 1) {
      // Formwork and rebar go down as the raft is poured.
      for (let x = X; x <= X+W; x+=15) line([x,Y,6],[x,Y+D,6],'#81959f',1);
      for (let y = Y; y <= Y+D; y+=12) line([X,y,6],[X+W,y,6],'#81959f',1);
      deck(X,Y,6,W*model.foundation,D,'#dcded4');
    }
  }
  model.floors.forEach(({ frame, glass }, i) => {
    if (!frame) return;
    const z = 6 + i * FLOOR;
    const height = frameHeight(frame);
    const depth = slabDepth(frame);
    const top = z + height;
    // Columns rise before the next slab can bear weight.
    for (const y of [Y+2, Y+46, Y+D-6]) {
      for (let x = X+3; x <= X+W-6; x+=35) {
        box(x,y,z,4,4,height,steel);
        if (height === 22 && x < X+W-15) box(x,y,top-2,35,3,2,steel);
      }
    }
    box(-18,-31,z,30,27,height,concrete);
    if (glass > 0) {
      glazing(d, z, glass, false);
      glazing(d, z, glass, true);
    }
    if (depth > 0) {
      box(X-2,Y-2,top,W+4,D+4,depth,concrete);
      deck(X+1,Y+1,top+depth,W-2,D-2,'#cedad7');
      if (frame === 1 && !model.floors[i+1]?.frame && i < 3) {
        for (let k=0; k<4; k++) box(-30,-18+k*5,top+depth,55,3,3,dark);
        box(35,-32,top+depth,22,18,8,['#e7b77b','#cb874a','#955e3a']);
      }
    }
  });
  if (model.floors[0].glass === 1) {
    // Recessed entrance and a projecting canopy on the street frontage.
    box(-12,36,6,36,3,21,dark);
    for (const x of [-10,6]) box(x,39,6,14,1,18,['#cef6ee','#468d98','#347082']);
    box(-16,36,24,44,14,2,steel);
    for (const x of [-14,24]) box(x,46,6,2,2,18,concrete);
    for (let i=0;i<3;i++) box(-14,41+i*4,0,40,4,6-2*i,concrete);
  }
  if (model.roof) rooftop(d, model.roof);
  if (goal > progress) outline(d, model, structure(goal), false);
}
