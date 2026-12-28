import { decode } from '@mapbox/polyline';

type Point = { x: number; y: number };
export type Mark = {
  origin: Point;
  angle: number;
  path?: string;
  start?: Point;
  entry: Point;
  exit: Point;
};
export type Spiral = { marks: Mark[]; radius: number; links: string };

// Original TrackWall spiral, centered at (0,0). Keep each activity at the
// same scale and align its principal direction with the spiral tangent.
const pitch = 10.5,
  gap = 4.5,
  cell = 11;
const point = (p: Point) => p.x.toFixed(1) + ',' + p.y.toFixed(1);
const radiusAt = (theta: number) => 35 + pitch * theta;
const tangentAt = (theta: number) => theta + Math.atan2(radiusAt(theta), pitch);

function project(encoded: string) {
  const geo = decode(encoded);
  if (geo.length < 2) return null;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity,
    far = 0,
    axis = 0;
  const [lat, lon] = geo[0];
  for (const [y, x] of geo) {
    if (!(Math.abs(y) <= 90 && Math.abs(x) <= 180)) return null;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    const dist = (x - lon) ** 2 + (y - lat) ** 2;
    if (dist > far) {
      far = dist;
      axis = Math.atan2(lat - y, x - lon);
    }
  }
  if (!far) return null;
  const scale = 88 / Math.max(maxX - minX, maxY - minY);
  const cos = Math.cos(axis) * scale,
    sin = Math.sin(axis) * scale;
  const midX = (minX + maxX) / 2,
    midY = (minY + maxY) / 2;
  let back = 0,
    front = 0;
  const points: Point[] = [];
  for (const [y, x] of geo) {
    const p = {
      x: (x - midX) * cos + (midY - y) * sin,
      y: (midY - y) * cos - (x - midX) * sin,
    };
    if (points.length && p.x < points[back].x) back = points.length;
    if (points.length && p.x > points[front].x) front = points.length;
    points.push(p);
  }
  return { points, back, front };
}

// Index the sampled points by neighborhood. Checking the nine nearest
// buckets preserves the original 11-unit clearance even for all years.
function layout(routes: string[]): Spiral {
  const grid = new Map<number, Point[]>();
  const key = (p: Point) =>
    Math.floor(p.x / cell) * 65536 + Math.floor(p.y / cell);
  function occupied(p: Point) {
    const bucket = key(p);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const list = grid.get(bucket + i * 65536 + j);
        if (list)
          for (const q of list)
            if ((q.x - p.x) ** 2 + (q.y - p.y) ** 2 < cell * cell) return true;
      }
    return false;
  }
  let theta = 0.2,
    prevFront = 0,
    radius = 60,
    links = '';
  const marks: Mark[] = [];
  const tolerance =
    routes.length > 1000 ? 0.55 : routes.length > 100 ? 0.22 : 0.025;
  for (const encoded of routes) {
    let line = null;
    if (encoded)
      try {
        line = project(encoded);
      } catch {
        /* Preserve the activity as a symbol. */
      }
    const back = line ? Math.max(0, -line.points[line.back].x) : 10;
    if (prevFront > 0) theta += (prevFront + gap + back) / radiusAt(theta);
    const points = line?.points || [{ x: 0, y: 0 }];
    const stride = Math.max(1, Math.floor(points.length / 15));
    const sample = points.filter((_, i) => i % stride === 0);
    for (let attempt = 0; ; attempt++) {
      const r = radiusAt(theta),
        tangent = tangentAt(theta);
      const origin = { x: r * Math.cos(theta), y: r * Math.sin(theta) };
      const c = Math.cos(tangent),
        s = Math.sin(tangent);
      const move = (p: Point) => ({
        x: origin.x + p.x * c - p.y * s,
        y: origin.y + p.x * s + p.y * c,
      });
      const placed = sample.map(move);
      if (attempt < 49 && placed.some(occupied)) {
        theta += 0.04;
        continue;
      }
      for (const p of placed) {
        const k = key(p);
        const list = grid.get(k);
        if (list) list.push(p);
        else grid.set(k, [p]);
      }
      const entry = line ? move(points[line.back]) : origin;
      const exit = line ? move(points[line.front]) : origin;
      const prev = marks[marks.length - 1];
      if (prev) links += 'M' + point(prev.exit) + 'L' + point(entry);
      const mark: Mark = {
        origin,
        angle: (tangent * 180) / Math.PI,
        entry,
        exit,
      };
      if (line) {
        const start = move(points[0]);
        mark.start = start;
        let last = start;
        const path = ['M' + point(start)];
        for (let i = 1; i < points.length; i++) {
          const p = move(points[i]);
          radius = Math.max(radius, Math.hypot(p.x, p.y) + 3);
          if (
            i !== points.length - 1 &&
            (p.x - last.x) ** 2 + (p.y - last.y) ** 2 < tolerance ** 2
          )
            continue;
          path.push(point(p));
          last = p;
        }
        mark.path = path.join(' ');
        radius = Math.max(radius, Math.hypot(start.x, start.y) + 12);
      } else radius = Math.max(radius, r + 15);
      marks.push(mark);
      prevFront = line ? points[line.front].x : 10;
      break;
    }
  }
  return { marks, radius: Math.ceil(radius * 1.055), links };
}
self.onmessage = (event: MessageEvent<string[]>) =>
  self.postMessage(layout(event.data));
