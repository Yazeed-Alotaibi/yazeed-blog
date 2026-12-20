// Orthographic projection. X and Y run along the streets, Z is height.
export const WIDTH = 560;
export const HEIGHT = 326;
export const project = ([x, y, z = 0]) => [280 + .96 * (x - y), 201 + .39 * (x + y) - z];

export const steel = ['#e1f1f3', '#91b2c8', '#527593'];
export const concrete = ['#f4f1de', '#cccfc7', '#99adba'];
export const dark = ['#58758b', '#304c68', '#203953'];
export const gold = ['#ffe394', '#ffb22f', '#df731f'];
export const red = ['#ffb294', '#ed6146', '#ac3639'];

export function drawing(ctx) {
  function path(points, fill, stroke, weight = 1) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (let i = 1; i < points.length; ++i) ctx.lineTo(...points[i]);
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = weight;
      ctx.stroke();
    }
  }
  function oval([x, y], rx, ry, fill, stroke, weight = 1) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = weight;
      ctx.stroke();
    }
  }
  const face = (points, ...style) => path(points.map(project), ...style);
  const line = (a, b, color, width) => face([a, b], null, color, width);
  const deck = (x, y, z, w, d, ...style) =>
    face([[x,y,z], [x+w,y,z], [x+w,y+d,z], [x,y+d,z]], ...style);

  // The three visible faces share world coordinates, so a moving part
  // stays aligned to the same perspective as the building and street.
  function box(x, y, z, w, d, h, [top, left, right]) {
    const u = x + w, v = y + d, t = z + h;
    face([[x,v,z], [u,v,z], [u,v,t], [x,v,t]], left);
    face([[u,y,z], [u,v,z], [u,v,t], [u,y,t]], right);
    deck(x, y, t, w, d, top);
  }
  return { ctx, path, oval, face, line, deck, box };
}
