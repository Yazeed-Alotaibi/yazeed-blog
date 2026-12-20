'use strict';

const { structure } = require('../construction');

const ivory = '#fff6db', steel = '#9bafbf', slate = '#344b65', copper = '#e49443';
const x = -65, y = -58, w = 150, d = 96;
const clamp = t => Math.max(0, Math.min(1,t));

function frame(m,z,group) {
  for (const row of [-54,-11,32]) {
    for (let col=-62; col<=78; col+=35) {
      m.box(col,row,z,4,4,22,steel,group);
      if (row === -54) m.box(col,row,z+19,3,90,3,slate,group);
    }
    m.box(-62,row,z+19,144,4,3,ivory,group);
  }
  m.box(-18,-31,z,30,27,22,'#c8d3cd',group);
  m.box(12,-18,z,1,10,16,slate,group);
  m.box(x-2,y-2,z+22,w+4,d+4,3.8,ivory,group+1);
  m.box(x,y,z+25.8,w,d,.2,'#cedad7',group+1);
}

// Each facade is a continuous strip of bays. Reveal panels in place from
// one end as earned value catches up with the glazing contract.
function wall(m,z,side,back,group) {
  const count = side ? 8 : 12;
  const span = (side ? d : w)/count;
  const normal = back ? -1 : 1;
  const p = (u,h,depth=0) => side ?
    [x+(back ? 0 : w)+normal*depth,y+u,z+h] :
    [x+u,y+(back ? 0 : d)+normal*depth,z+h];
  const panel = (a,b,lo,hi,color,depth=0) => {
    m.quad(p(a,lo,depth),p(b,lo,depth),p(b,hi,depth),p(a,hi,depth),color,group);
  };
  for (let i=0; i<count; i++) {
    const a = i*span, b = a+span;
    m.material = 1;
    panel(a,b,0,22,['#3589a2','#287492','#48a2ae','#33809b'][(i*3+z/2)%4]);
    m.material = 0;
    panel(a,b,0,3.5,'#193d57',.2);
    panel(a,b,18.5,22,'#2c566e',.2);
    panel(a,b,14.4,15.2,steel,.26);
    const fin = i%3 === 0;
    m.beam(p(a,0,.4),p(a,22,.4),fin ? 1.9 : .85,fin ? ivory : steel,group);
  }
}

function entrance(m) {
  m.box(-10,38.5,6,40,4,21,slate,42);
  for (const u of [-8,11]) {
    m.box(u,42.5,6,17,.6,17,'#89dce0',42);
    m.box(u+8,43,6,1,1,17,slate,42);
    m.box(u+5,43,12,1,1,5,ivory,42);
  }
  for (const u of [-12,30]) m.box(u,45,6,2,2,18,copper,42);
  m.box(-15,37,24,50,15,2.4,copper,42);
  m.box(-15,37,26.4,50,15,.9,ivory,42);
  for (let i=0;i<3;i++) m.box(-13,41+i*4,.5,46,4,5.5-i*1.8,ivory,42);
}

function roof(m) {
  for (const v of [y,y+d-2]) m.box(x,v,110,w,2,3,steel,41);
  for (const u of [x,x+w-2]) m.box(u,y+2,110,2,d-4,3,steel,41);
  m.box(-34,-37,110,38,25,11,ivory,41);
  m.box(-36,-39,121,42,29,2,slate,41);
  m.box(-18,-12,110,9,1,9,steel,41);
  for (let i=0; i<3; i++) {
    const u = 18+i*19;
    m.box(u,-35,110,16,19,7,steel,41);
    m.box(u,-35,117,16,19,1,ivory,41);
    m.cylinder([u+8,-25,118],[u+8,-25,119],6,slate,41,12);
    m.cylinder([u+8,-25,119],[u+8,-25,120],2,steel,41);
    for (let j=0; j<3; j++) m.box(u+1,-16,111+j*1.8,14,.5,.75,slate,41);
  }
  for (let i=0;i<7;i++) {
    const u = -38+i*14;
    m.box(u,6,110,12,17,1.8,'#25567c',41);
    m.box(u+5.5,6,111.8,1,17,.2,steel,41);
    m.box(u,14,111.8,12,.8,.2,steel,41);
  }
}

// A dashed survey line uses the same world coordinates and depth test as
// the actual building. No overlays can reveal work hidden behind a floor.
function outlines(m,built,planned) {
  m.material = 2;
  const line = (a,b) => m.beam(a,b,1.5,'#6be8ff');
  function deck(u,v,z,width,depth) {
    for (const i of [u,u+width]) line([i,v,z],[i,v+depth,z]);
    for (const j of [v,v+depth]) line([u,j,z],[u+width,j,z]);
  }
  if (built.foundation < planned.foundation) deck(x,y,6,w,d);
  planned.floors.forEach(({frame,glass},i) => {
    const work = built.floors[i];
    const z = 6+i*26;
    if (frame > work.frame) {
      const top = z + 22*clamp(frame/.76) + 4*clamp((frame-.76)/.24);
      deck(x,y,top,w,d);
      for (const u of [x,x+w/2,x+w]) {
        for (const v of [y,y+d]) line([u,v,z],[u,v,top]);
      }
    }
    if (glass > work.glass) {
      for (const v of [y-1,y+d+1]) line([x+w*work.glass,v,z+14],[x+w*glass,v,z+14]);
      for (const u of [x-1,x+w+1]) line([u,y+d*work.glass,z+14],[u,y+d*glass,z+14]);
    }
  });
  if (built.roof < planned.roof) {
    deck(-36,-39,123,42,29);
    deck(-38,6,112,96,17);
  }
  m.material = 0;
}

function building(m,scene,blueprint) {
  const built = structure(blueprint ? 0 : scene.built);
  if (blueprint || scene.planned > scene.built) outlines(m,built,structure(blueprint ? 1 : scene.planned));
  if (blueprint) return;
  if (built.foundation) m.box(-68,-61,-5,156,102,11,'#e1dcd0',24);
  built.floors.forEach((floor,i) => {
    const z = 6+i*26, group = 25+i*4;
    if (floor.frame) frame(m,z,group);
    if (floor.glass) for (const back of [false,true]) {
      wall(m,z,false,back,group+2);
      wall(m,z,true,back,group+3);
    }
  });
  if (built.roof) roof(m);
  if (built.floors[0].glass === 1) entrance(m);
  return (progress,pose) => {
    const model = structure(progress);
    const grow = (group,z,h) => pose(group,[0,0,z],undefined,0,[1,1,h]);
    grow(24,-5,model.foundation);
    model.floors.forEach(({frame,glass},i) => {
      const z = 6+i*26, group = 25+i*4;
      grow(group,z,clamp(frame/.76));
      grow(group+1,z+22,clamp((frame-.76)/.24));
      // The facade shader clips each strip at the advancing edge.
      pose(group+2,[x,0,0],undefined,0,[glass,1,1]);
      pose(group+3,[0,y,0],undefined,0,[1,glass,1]);
    });
    grow(41,110,model.roof);
    grow(42,.5,model.floors[0].glass === 1 ? 1 : 0);
  };
}

module.exports = { building };
