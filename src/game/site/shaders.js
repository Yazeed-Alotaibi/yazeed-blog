import { groups } from './mesh';

// The depth pass and colour pass share exactly the same part transforms.
// An invisible part has a zero in the homogeneous component of its matrix.
export const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 paint;
layout(location=3) in float part;
layout(location=4) in float material;
uniform mat4 parts[${groups}];
uniform mat4 projection;
uniform mat4 light;
uniform vec3 eye;
uniform float time;
out vec3 world;
out vec3 color;
out vec3 shadowCoord;
flat out float surface;

void main() {
  int id = int(part);
  mat4 model = parts[id];
  if (model[3].w == 0.0) {
    gl_Position = vec4(2.,2.,2.,1.);
    return;
  }
  world = (model * vec4(position,1.)).xyz;
  // Install glass one bay at a time, keeping each mullion in place.
  if (id >= 25 && id < 41) {
    if ((id-25)%4 == 2) world.x = min(position.x, -65. + 152.*model[0].x);
    if ((id-25)%4 == 3) world.y = min(position.y, -58. + 98.*model[1].y);
  }
  if (material == 3.) {
    float fall = mod(time*118. + floor(position.y)*3., 172.);
    world.z += 168. - fall;
    world.x += (fall - 84.) * .16;
  }
  gl_Position = projection * vec4(world,1.);
  #ifdef SHADOW
    if (material > 1.) gl_Position = vec4(2.,2.,2.,1.);
  #else
    vec3 n = normalize(mat3(model) * normal);
    if (dot(n,eye) < 0.) n = -n;
    float diffuse = max(dot(n,vec3(-.48,.36,.8)),0.);
    color = paint * (vec3(.67,.73,.81) + .13*n.z + vec3(.38,.34,.25)*diffuse);
    if (material == 1.) {
      vec3 reflected = reflect(-eye,n);
      float sky = .5 + .5*sin(7.*reflected.x + 3.*reflected.y);
      color = mix(color, vec3(.68,.95,1.), .14*sky + .22*(1.-abs(dot(n,eye))));
    }
    if (material > 1.) color = paint;
    shadowCoord = (light * vec4(world,1.)).xyz * .5 + .5;
    surface = material;
  #endif
}`;

export const depth = `#version 300 es
void main() {}`;

export const fragment = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 world;
in vec3 color;
in vec3 shadowCoord;
flat in float surface;
uniform sampler2DShadow shadows;
uniform float storm;
out vec4 outColor;
void main() {
  if (surface >= 2.) {
    if (surface == 2. && fract((world.x+world.y+world.z)/10.) > .68) discard;
    outColor = vec4(color,1.);
    return;
  }
  vec3 albedo = color;
  if (surface == 1.) {
    float reflection = smoothstep(.72,.79,fract((world.x+world.y-world.z*.67)/63.));
    albedo *= .78 + .3*fract((world.z-6.)/26.) + .16*reflection;
  }
  float lit = texture(shadows,shadowCoord-vec3(0.,0.,.001));
  vec3 shade = mix(vec3(.64,.73,.83),vec3(1.),lit);
  outColor = vec4(albedo * shade * mix(vec3(1.),vec3(.72,.84,.96),storm),1.);
}`;
