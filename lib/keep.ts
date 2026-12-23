import pc from "polygon-clipping";
import { defaultBit, regions, type Job, type Point, type Poly } from "./cam";

// Outward parallel contour. Round convex joins and trim concave intersections.
function offset(r: Point[], radius: number): Poly {
  const pts: Point[] = [];
  const normals = r.slice(1).map(([x, y], i): Point => {
    const dx = x - r[i][0],
      dy = y - r[i][1],
      len = Math.hypot(dx, dy);
    return [dy / len, -dx / len];
  });
  normals.forEach(([u, v], i) => {
    const [x, y] = r[i],
      [a, b] = normals[(i + normals.length - 1) % normals.length];
    const cross = a * v - b * u,
      dot = a * u + b * v;
    if (cross < 0 && dot > -0.99) {
      pts.push([
        x + (radius * (a + u)) / (1 + dot),
        y + (radius * (b + v)) / (1 + dot),
      ]);
    } else {
      const angle = Math.atan2(b, a),
        sweep = Math.atan2(cross, dot),
        n = Math.max(1, Math.ceil((Math.abs(sweep) * 12) / Math.PI));
      for (let k = 0; k <= n; k++)
        pts.push([
          x + radius * Math.cos(angle + (sweep * k) / n),
          y + radius * Math.sin(angle + (sweep * k) / n),
        ]);
    }
  });
  return [[...pts, pts[0]]];
}
function build(job: Job) {
  const { w, h, t, ops } = job,
    d = (job.bit || defaultBit).diameter;
  const stock: Poly = [
    [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
      [0, 0],
    ],
  ];
  const faces = regions(job.shapes);
  const kept = faces.filter((f) => ops[f.id]?.type === "keep");
  const protectedAreas = kept.map((f) => [f.poly[0]]);
  const cuts = faces.flatMap((f) =>
    ops[f.id]?.depth > 0 && ops[f.id].type !== "keep"
      ? [{ poly: f.poly, depth: ops[f.id].depth }]
      : [],
  );
  const routes: {
    id: string;
    band: Poly[];
    bridges: Poly[];
    center: Poly[];
  }[] = [];
  for (const f of kept) {
    const r = pc.union([f.poly[0]])[0][0],
      o = ops[f.id];
    const band = pc.difference(
      pc.intersection(stock, offset(r, d)),
      ...protectedAreas,
    );
    const center = pc.union(offset(r, d / 2));
    const masks: Poly[] = [];
    if (o.tabs) {
      const lengths = r
        .slice(1)
        .map(([x, y], i) => Math.hypot(x - r[i][0], y - r[i][1]));
      const total = lengths.reduce((a, b) => a + b, 0);
      for (let k = 0; k < 4; k++) {
        let s = (total * (k + 0.5)) / 4,
          i = 0;
        while (i < lengths.length - 1 && s > lengths[i]) s -= lengths[i++];
        const u = (r[i + 1][0] - r[i][0]) / lengths[i],
          v = (r[i + 1][1] - r[i][1]) / lengths[i];
        const p = (a: number, b: number): Point => [
          r[i][0] + (s + a) * u + b * v,
          r[i][1] + (s + a) * v - b * u,
        ];
        const a = Math.min(3, total / 24);
        masks.push([
          [
            p(-a, -0.001),
            p(a, -0.001),
            p(a, d + 0.01),
            p(-a, d + 0.01),
            p(-a, -0.001),
          ],
        ]);
      }
    }
    const bridges = masks.length
      ? pc.intersection(band, pc.union(masks[0], ...masks.slice(1)))
      : [];
    const through = bridges.length ? pc.difference(band, bridges) : band;
    cuts.push(
      ...through.map((poly) => ({ poly, depth: t })),
      ...bridges.map((poly) => ({ poly, depth: t - Math.min(2, t / 3) })),
    );
    routes.push({ id: f.id, band, bridges, center });
  }
  const layers = new Map<number, Poly[]>();
  return {
    routes,
    cuts,
    plate: (depth: number) => {
      const cached = layers.get(depth);
      if (cached) return cached;
      const holes = cuts.filter((c) => c.depth >= depth).map((c) => c.poly);
      const result = holes.length ? pc.difference(stock, ...holes) : [stock];
      layers.set(depth, result);
      return result;
    },
  };
}

const memo = new WeakMap<Job, ReturnType<typeof build>>();
export function preview(job: Job) {
  const cached = memo.get(job);
  if (cached) return cached;
  const result = build(job);
  memo.set(job, result);
  return result;
}
