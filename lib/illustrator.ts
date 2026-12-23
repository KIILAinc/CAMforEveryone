import type { Point } from "./cam";
import type { Curve } from "./importer";
const unit = 25.4 / 72;
function cubic(pts: Point[], b: Point, c: Point, d: Point) {
  const a = pts.at(-1);
  if (!a) return;
  for (let i = 1; i <= 24; i++) {
    const t = i / 24,
      s = 1 - t;
    pts.push(
      [0, 1].map(
        (j) =>
          s * s * s * a[j] +
          3 * s * s * t * b[j] +
          3 * s * t * t * c[j] +
          t * t * t * d[j],
      ) as Point,
    );
  }
}
export function legacy(text: string) {
  const out: Curve[] = [];
  let p: Point[] = [];
  const add = (closed = false) => {
    if (p.length > 1) out.push({ points: p, closed });
    p = [];
  };
  for (const line of text.split(/\r\n?|\n/)) {
    const a = line.trim().split(/\s+/),
      cmd = a.pop() || "";
    if (
      !/^[mMlLcCvVyYbBfFsShHnN]$/.test(cmd) ||
      !a.every((v) => Number.isFinite(+v))
    )
      continue;
    const v = a.map(Number),
      pt = (i: number): Point => [unit * v[i], -unit * v[i + 1]];
    if (/^[mM]$/.test(cmd) && v.length === 2) {
      add();
      p = [pt(0)];
    } else if (/^[lL]$/.test(cmd) && v.length === 2) p.push(pt(0));
    else if (/^[cC]$/.test(cmd) && v.length === 6)
      cubic(p, pt(0), pt(2), pt(4));
    else if (/^[vV]$/.test(cmd) && v.length === 4 && p.length)
      cubic(p, p.at(-1)!, pt(0), pt(2));
    else if (/^[yY]$/.test(cmd) && v.length === 4)
      cubic(p, pt(0), pt(2), pt(2));
    else if (!v.length) add(/[hbfsn]/.test(cmd));
  }
  add();
  return out;
}
export async function illustrator(data: Uint8Array, warnings: string[]) {
  if (!new TextDecoder().decode(data.slice(0, 1024)).includes("%PDF-")) {
    const result = legacy(new TextDecoder("latin1").decode(data));
    if (!result.length)
      throw Error(
        "Illustratorの保存時に「PDF互換ファイルを作成」を有効にしてください。",
      );
    warnings.push(
      "旧形式のAIから基本パスを抽出しました。寸法をご確認ください。",
    );
    return result;
  }
  const pdf = await import("pdfjs-dist");
  if (typeof window !== "undefined") {
    const { default: worker } =
      await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
    pdf.GlobalWorkerOptions.workerSrc = worker;
  }
  const task = pdf.getDocument({
    data,
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
  });
  task.onPassword = () => {
    void task.destroy();
  };
  try {
    const doc = await task.promise;
    if (doc.numPages > 1)
      warnings.push("1枚目のアートボードのみを読み込みました。");
    const page = await doc.getPage(1),
      list = await page.getOperatorList(),
      O = pdf.OPS;
    let m = page.getViewport({ scale: unit }).transform;
    const stack: number[][] = [],
      out: Curve[] = [],
      pending: Curve[] = [];
    let p: Point[] = [],
      ignored = false;
    function finish(closed = false) {
      if (p.length >= 2) pending.push({ points: p, closed });
      p = [];
    }
    function paint(close = false) {
      finish(close);
      out.push(...pending);
      pending.length = 0;
    }
    const transform = (a: number[]) => {
      if (a) m = pdf.Util.transform(m, a);
    };
    for (let i = 0; i < list.fnArray.length; i++) {
      const op = list.fnArray[i],
        a = list.argsArray[i];
      switch (op) {
        case O.save:
          stack.push(m);
          break;
        case O.transform:
          transform(a);
          break;
        case O.paintFormXObjectBegin:
          stack.push(m);
          transform(a[0]);
          break;
        case O.paintFormXObjectEnd:
        case O.restore:
          m = stack.pop() || m;
          break;
        case O.constructPath: {
          let k = 0;
          const v = a[1],
            xy = (x: number, y: number): Point => [
              m[0] * x + m[2] * y + m[4],
              m[1] * x + m[3] * y + m[5],
            ];
          const next = () => xy(v[k++], v[k++]);
          for (const code of a[0]) {
            if (code === O.moveTo) {
              finish();
              p.push(next());
            }
            if (code === O.lineTo) p.push(next());
            if (code === O.curveTo) cubic(p, next(), next(), next());
            if (code === O.curveTo2) cubic(p, p.at(-1)!, next(), next());
            if (code === O.curveTo3) {
              const b = next(),
                c = next();
              cubic(p, b, c, c);
            }
            if (code === O.closePath) finish(true);
            if (code === O.rectangle) {
              finish();
              const x = v[k++],
                y = v[k++],
                w = v[k++],
                h = v[k++];
              p = [xy(x, y), xy(x + w, y), xy(x + w, y + h), xy(x, y + h)];
              finish(true);
            }
          }
          break;
        }
        case O.endPath:
          p = [];
          pending.length = 0;
          break;
        case O.closePath:
          finish(true);
          break;
        case O.closeStroke:
        case O.closeFillStroke:
        case O.closeEOFillStroke:
          paint(true);
          break;
        case O.fill:
        case O.eoFill:
          finish();
          for (const q of pending) q.closed = true;
          paint();
          break;
        case O.stroke:
        case O.fillStroke:
        case O.eoFillStroke:
          paint();
          break;
        case O.showText:
        case O.paintImageXObject:
        case O.paintInlineImageXObject:
          ignored = true;
          break;
      }
    }
    if (ignored) warnings.push("画像と未アウトラインの文字を除きました。");
    return out;
  } finally {
    await task.destroy();
  }
}
