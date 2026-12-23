import {
  letter,
  regions,
  type Job,
  type Shape,
  type Point,
  type Op,
} from "./cam";
import { closed, shape } from "./cad";

type Tip = { index: number; end: 0 | 1; point: Point };
type Segment = { index: number; reverse: boolean };
export type Chain = {
  segments: Segment[];
  loop: boolean;
  seams: Point[];
  branch: boolean;
};
const near = (a: Point, b: Point, tol: number) =>
  Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol + 1e-8;

// Endpoints are paired only when both agree. A crossing is not a connection.
export function findChain(
  shapes: Shape[],
  index: number,
  tol: number,
): Chain | null {
  if (
    !shapes[index] ||
    closed(shapes[index]) ||
    !Number.isFinite(tol) ||
    tol < 0
  )
    return null;
  const tips: Tip[] = [];
  shapes.forEach((s, i) => {
    if (closed(s)) return;
    tips.push(
      { index: i, end: 0, point: s.points![0] },
      { index: i, end: 1, point: s.points!.at(-1)! },
    );
  });
  const segments: Segment[] = [{ index, reverse: false }],
    seen = new Set([index]);
  const seams: Point[] = [];
  let loop = false,
    branch = false;
  const neighbors = (tip: Tip) =>
    tips.filter((t) => t !== tip && near(tip.point, t.point, tol));
  for (const front of [false, true]) {
    while (!loop) {
      const last = front ? segments[0] : segments.at(-1)!;
      const end = front === last.reverse ? 1 : 0;
      const tip = tips.find((t) => t.index === last.index && t.end === end)!;
      const choices = neighbors(tip);
      if (!choices.length) break;
      if (choices.length !== 1 || neighbors(choices[0]).length !== 1) {
        branch = true;
        break;
      }
      const next = choices[0];
      if (next.index === last.index && shapes[last.index].points!.length < 3)
        break;
      seams.push(tip.point);
      if (seen.has(next.index)) {
        loop = true;
        break;
      }
      seen.add(next.index);
      const member = {
        index: next.index,
        reverse: next.end === (front ? 0 : 1),
      };
      if (front) segments.unshift(member);
      else segments.push(member);
    }
  }
  return { segments, loop, seams, branch };
}

export function joinPaths(j: Job, chain: Chain) {
  const { segments, loop } = chain;
  if (segments.length < 2 && !loop) throw Error("結合できる端点がありません。");
  const points: Point[] = [];
  for (const seg of segments) {
    const pts = [...j.shapes[seg.index].points!];
    if (seg.reverse) pts.reverse();
    points.push(...(points.length ? pts.slice(1) : pts));
  }
  if (loop) points.pop();
  const merged = shape(points, loop);
  const members = new Set(segments.map((s) => s.index));
  const first = Math.min(...members);
  const shapes: Shape[] = [],
    letters = new Map<string, string>(),
    ops: Job["ops"] = {};
  let index = -1;
  j.shapes.forEach((s, i) => {
    if (members.has(i)) {
      if (i === first) {
        index = shapes.length;
        shapes.push(merged);
      }
      return;
    }
    letters.set(letter(i), letter(shapes.length));
    const trace = j.ops["P" + (i + 1)];
    if (trace) ops["P" + (shapes.length + 1)] = trace;
    shapes.push(s);
  });
  // Preserve unrelated region IDs even when deleting segments shifts the alphabet.
  const before = regions(j.shapes),
    after = regions(shapes);
  for (const [id, op] of Object.entries(j.ops)) {
    if (op.type === "trace") continue;
    const mapped = id.replace(/[A-Z]+/g, (l) => letters.get(l) ?? l);
    const old = before.find((f) => f.id === id),
      now = after.find((f) => f.id === mapped);
    if (
      !old ||
      !now ||
      old.area !== now.area ||
      Math.hypot(old.center[0] - now.center[0], old.center[1] - now.center[1]) >
        0.001
    )
      throw Error(
        "結合で加工領域 " +
          id +
          " が変わります。先にその加工を解除してください。",
      );
    ops[mapped] = op;
  }
  const traces = segments.map((s) => j.ops["P" + (s.index + 1)]);
  const ref = traces.find(Boolean);
  if (ref) {
    const aligned = segments.map(({ index: i, reverse }): Op | undefined => {
      const o = j.ops["P" + (i + 1)];
      if (!o || !o.side || o.side === "center") return o;
      if (loop)
        throw Error("閉じる前に、なぞり彫りの刃の位置を中心にしてください。");
      return reverse
        ? { ...o, side: o.side === "inside" ? "outside" : "inside" }
        : o;
    });
    const base = aligned[0];
    if (
      !base ||
      aligned.some(
        (o) =>
          !o ||
          o.depth !== base.depth ||
          o.name !== base.name ||
          (o.side ?? "center") !== (base.side ?? "center"),
      )
    )
      throw Error(
        "結合する線の加工設定が異なります。設定をそろえるか、解除してください。",
      );
    ops["P" + (index + 1)] = base;
  }
  return { job: { ...j, shapes, ops }, index };
}
