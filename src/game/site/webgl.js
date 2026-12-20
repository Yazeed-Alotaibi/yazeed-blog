import { geometry, rig, stride } from './mesh';
import { vertex, depth, fragment } from './shaders';
import { landscape } from './landscape';
import { equipment } from './equipment';
import { building } from './building';

const shadowSize = 1024;

function program(gl, vs, fs) {
  const result = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(result,shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER,vs);
  attach(gl.FRAGMENT_SHADER,fs);
  gl.linkProgram(result);
  return result;
}

// Orthographic projection with the vertical axis through the street block.
// Fit the near corner, roof and crane head even when looking from behind.
function projection(matrix, eye, yaw, pitch, aspect, zoom, tower, sun=false) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const a = Math.sin(pitch), b = Math.cos(pitch);
  const extent = Math.abs(s)*147+Math.abs(c)*119;
  const bottom = -extent*a-13*b;
  const roof = 124*b + a*(Math.abs(s)*80+Math.abs(c)*55);
  // The counterweight sweeps a 50-unit radius behind the mast. Bound
  // both ends of the moving jib so framing stays fixed as it slews.
  const mast = 106*s-31*c;
  const tip = Math.max(12*s,-35*s) + Math.max(88*c,24*c);
  const crane = Math.max(164*b+mast*a,142*b+(mast+50)*a,145*b+tip*a);
  const top = Math.max(extent*a+14*b, roof, tower ? crane : 0);
  const framing = Math.max((top-bottom)/2, (Math.abs(c)*147+Math.abs(s)*119)/aspect);
  const h = sun ? 242 : (framing+6)/zoom;
  const w = h*aspect;
  const center = sun ? 40 : (top+bottom)/2 + Math.min(1,zoom-1)*(55*b-(top+bottom)/2);
  eye[0] = s*b;
  eye[1] = c*b;
  eye[2] = a;
  matrix.set([
    c/w, -s*a/h, -eye[0]/300, 0,
    -s/w, -c*a/h, -eye[1]/300, 0,
    0, b/h, -eye[2]/300, 0,
    0, -center/h, 0, 1
  ]);
}

function rain(m) {
  m.material = 3;
  for (let i=0;i<136;i++) {
    const x = (i*149%280)-140, y = (i*79%218)-109;
    m.quad([x,y,0],[x+1,y,0],[x+2.6,y,-10],[x+1.6,y,-10],'#b0deff');
  }
  m.material = 0;
}

export function webgl(canvas) {
  const gl = canvas.getContext('webgl2',{alpha:true,antialias:true});
  if (!gl) return null;
  const mesh = geometry();
  const { matrices, pose } = rig();
  const eye = new Float32Array(3);
  const view = new Float32Array(16), light = new Float32Array(16);
  projection(light,eye,-Math.atan2(4,3),Math.asin(.8),1,1,false,true);
  const main = program(gl,vertex,fragment);
  const shadow = program(gl,vertex.replace('#version 300 es','#version 300 es\n#define SHADOW'),depth);
  const buffer = gl.createBuffer(), indices = gl.createBuffer();
  const map = gl.createTexture();
  const target = gl.createFramebuffer();
  function dispose() {
    gl.deleteBuffer(buffer);
    gl.deleteBuffer(indices);
    gl.deleteTexture(map);
    gl.deleteFramebuffer(target);
    gl.deleteProgram(main);
    gl.deleteProgram(shadow);
  }

  gl.bindTexture(gl.TEXTURE_2D,map);
  gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,shadowSize,shadowSize);
  for (const prop of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,prop,gl.LINEAR);
  for (const prop of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,prop,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
  gl.bindFramebuffer(gl.FRAMEBUFFER,target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,map,0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  if (!gl.getProgramParameter(main,gl.LINK_STATUS) || !gl.getProgramParameter(shadow,gl.LINK_STATUS) ||
      gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    dispose();
    return null;
  }
  const uniform = (name,pass=main) => gl.getUniformLocation(pass,name);
  const parts = uniform('parts[0]'), shadowParts = uniform('parts[0]',shadow);
  const camera = uniform('projection'), direction = uniform('eye');
  const weather = uniform('storm'), time = uniform('time');
  gl.useProgram(shadow);
  gl.uniformMatrix4fv(uniform('projection',shadow),false,light);
  gl.useProgram(main);
  gl.uniformMatrix4fv(uniform('light'),false,light);
  gl.uniform1i(uniform('shadows'),0);
  gl.enable(gl.DEPTH_TEST);
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);
  gl.polygonOffset(1.5,2);
  let offset = 0;
  [3,3,3,1,1].forEach((size,i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,size,gl.FLOAT,false,stride*4,offset);
    offset += size*4;
  });

  let count, animate, grow, tower, lastProgress, shadowTime;
  function prepare(scene,blueprint) {
    mesh.reset();
    // Put the street and plinth behind the building in the draw order,
    // allowing early depth tests to reject their hidden fragments.
    animate = !blueprint && equipment(mesh,scene);
    grow = building(mesh,scene,blueprint);
    landscape(mesh,scene,blueprint);
    tower = !blueprint && (scene.preview || scene.from < 1);
    if (scene.rain && !blueprint) rain(mesh);
    count = mesh.indices.length;
    gl.bufferData(gl.ARRAY_BUFFER,mesh.vertices,gl.STATIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
    gl.useProgram(main);
    gl.uniform1f(weather,scene.rain && !blueprint ? 1 : 0);
    lastProgress = undefined;
    shadowTime = -1;
  }

  function draw(progress,seconds,{yaw,pitch,zoom}) {
    if (grow && progress !== lastProgress) grow(progress,pose);
    if (animate) animate(seconds,progress,pose);
    // Amortise the depth pass for slow-moving machinery. Turning the camera
    // alone does not affect shadows. Growing floors always cast a fresh one.
    if (lastProgress !== progress || (animate && seconds-shadowTime >= 1/15)) {
      gl.useProgram(shadow);
      gl.uniformMatrix4fv(shadowParts,false,matrices);
      gl.bindFramebuffer(gl.FRAMEBUFFER,target);
      gl.viewport(0,0,shadowSize,shadowSize);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,0);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      lastProgress = progress;
      shadowTime = seconds;
    }
    projection(view,eye,yaw,pitch,canvas.width/canvas.height,zoom,tower);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.useProgram(main);
    gl.uniformMatrix4fv(parts,false,matrices);
    gl.uniformMatrix4fv(camera,false,view);
    gl.uniform3fv(direction,eye);
    gl.uniform1f(time,seconds);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,0);
  }
  return { prepare, draw, dispose };
}
