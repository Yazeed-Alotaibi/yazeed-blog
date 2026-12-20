'use strict';

// One indexed mesh per site. Vertices carry a rigid part number so the
// crane, vehicles and building can move without rebuilding their geometry.
const stride = 11;
const groups = 43;
const add = (a,b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
const minus = (a,b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const cross = (a,b) => [
  a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]
];
function unit([x,y,z]) {
  const d = Math.hypot(x,y,z);
  return [x/d,y/d,z/d];
}

function geometry() {
  let data = new Float32Array(stride * 32768);
  let elements = new Uint32Array(49152);
  let length = 0, count = 0;
  let material = 0;
  function vertex(p,n,c,id) {
    data[length++] = p[0];
    data[length++] = p[1];
    data[length++] = p[2];
    data[length++] = n[0];
    data[length++] = n[1];
    data[length++] = n[2];
    data[length++] = (c >> 16) / 255;
    data[length++] = ((c >> 8) & 255) / 255;
    data[length++] = (c & 255) / 255;
    data[length++] = id;
    data[length++] = material;
  }
  // Corners share a normal within one flat face. Across a sharp edge,
  // keep separate vertices so the sunlight breaks at the corner.
  function quad(a,b,c,d,color,id=0) {
    if (length + 4*stride > data.length) {
      const larger = new Float32Array(data.length*2);
      larger.set(data);
      data = larger;
    }
    if (count + 6 > elements.length) {
      const larger = new Uint32Array(elements.length*2);
      larger.set(elements);
      elements = larger;
    }
    const start = length/stride;
    const n = unit(cross(minus(b,a),minus(c,a)));
    const paint = parseInt(color.slice(1),16);
    vertex(a,n,paint,id);
    vertex(b,n,paint,id);
    vertex(c,n,paint,id);
    elements[count++] = start;
    elements[count++] = start+1;
    elements[count++] = start+2;
    if (d) {
      vertex(d,n,paint,id);
      elements[count++] = start;
      elements[count++] = start+2;
      elements[count++] = start+3;
    }
  }
  function triangle(a,b,c,color,id) {
    quad(a,b,c,null,color,id);
  }
  function box(x,y,z,w,d,h,color,id) {
    const a = [x,y,z], b = [x+w,y,z], c = [x+w,y+d,z], e = [x,y+d,z];
    const f = [x,y,z+h], g = [x+w,y,z+h], k = [x+w,y+d,z+h], l = [x,y+d,z+h];
    quad(a,e,c,b,color,id);
    quad(f,g,k,l,color,id);
    quad(a,b,g,f,color,id);
    quad(b,c,k,g,color,id);
    quad(c,e,l,k,color,id);
    quad(e,a,f,l,color,id);
  }
  function cylinder(a,b,r,color,id,sides=10) {
    const axis = unit(minus(b,a));
    const u = unit(cross(axis,Math.abs(axis[2]) < .99 ? [0,0,1] : [1,0,0]));
    const v = cross(axis,u);
    let p, q, first, last;
    for (let i=0; i<=sides; i++) {
      const t = Math.PI*(2*i + 1)/sides;
      const offset = u.map((value,j) => r*(Math.cos(t)*value+Math.sin(t)*v[j]));
      const f = add(a,offset), g = add(b,offset);
      if (!i) {
        first = f;
        last = g;
      } else {
        quad(p,q,g,f,color,id);
        if (i > 1 && i < sides) {
          triangle(first,p,f,color,id);
          triangle(last,g,q,color,id);
        }
      }
      p = f;
      q = g;
    }
  }
  const beam = (a,b,width,color,id) => cylinder(a,b,width/Math.SQRT2,color,id,4);
  return {
    triangle, quad, box, cylinder, beam,
    get vertices() { return data.subarray(0,length); },
    get indices() { return elements.subarray(0,count); },
    set material(value) { material = value; },
    reset() { length = count = material = 0; }
  };
}

const zero = [0,0,0], one = [1,1,1];
function rig() {
  const matrices = new Float32Array(groups*16);
  // Scale at the hinge, tilt about Y, rotate about Z, then translate.
  function pose(id, [x,y,z]=zero, shift=zero, yaw=0, [a,b,c]=one, tilt=0) {
    const i = id*16, m = matrices;
    const u = Math.cos(yaw), v = Math.sin(yaw), t = Math.cos(tilt), s = Math.sin(tilt);
    m[i] = u*t*a;    m[i+1] = v*t*a; m[i+2] = -s*a;
    m[i+4] = -v*b;   m[i+5] = u*b;
    m[i+8] = u*s*c;  m[i+9] = v*s*c; m[i+10] = t*c;
    m[i+12] = x + shift[0] - m[i]*x - m[i+4]*y - m[i+8]*z;
    m[i+13] = y + shift[1] - m[i+1]*x - m[i+5]*y - m[i+9]*z;
    m[i+14] = z + shift[2] - m[i+2]*x - m[i+10]*z;
    m[i+15] = a*b*c ? 1 : 0;
  }
  pose(0);
  return { matrices, pose };
}

module.exports = { geometry, rig, stride, groups };
