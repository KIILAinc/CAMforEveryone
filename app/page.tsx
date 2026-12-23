"use client";
import React, { useState, useMemo, useEffect, useRef } from "react";
import {
  Undo2,
  Redo2,
  Download,
  ChevronDown,
  Minus,
  Plus,
  Maximize,
  Hand,
  MousePointer2,
  Box,
  Circle,
  Square,
  CircleHelp,
  FolderOpen,
  Trash2,
  RotateCcw,
  Check,
  X,
  Plug,
  Focus,
  FilePlus2,
  Upload,
  Waypoints,
  SlidersHorizontal,
} from "lucide-react";
import {
  regions,
  validate,
  path,
  types,
  round,
  sample,
  opFor,
  type Job,
  type Shape,
  type Op,
} from "../lib/cam";
import { Bits, Field, stock } from "./controls";
import { home, useCamera, fit } from "./camera";
import { lines, defaultBit, grooveWidth } from "../lib/cam";
import { Board } from "./board";
import { useProject } from "./sync";
type Kind = Op["type"];
const col = {
  trace: "#3575cf",
  pocket: "#099e93",
  laser: "#9863c3",
  cut: "#e56550",
};

function ToolIcon({ kind }: { kind: Kind }) {
  const c = col[kind];
  return (
    <svg
      width="38"
      height="34"
      viewBox="0 0 42 36"
      fill="none"
      strokeLinejoin="round"
      strokeLinecap="round"
      strokeWidth="1.5"
      stroke={c}
    >
      <path d="M3 14 21 5 39 14V23L21 32 3 23Z" fill={c + "21"} />
      <path d="M3 14 21 23 39 14M21 23V32" />
      {kind === "trace" ? (
        <path d="M9 14C20 2 18 26 33 13" strokeWidth="2.5" />
      ) : kind === "laser" ? (
        <>
          <path d="M16 1h10v6l-3 4h-4l-3-4Z" fill="#fff" />
          <path d="M21 11v5M16 14l-3-1m13 1 3-1m-12 4-2 1m10-1 2 1" />
        </>
      ) : (
        <>
          <path
            d="M11 14 21 9 31 14 21 19Z"
            fill={kind === "cut" ? "white" : c + "77"}
          />
          <path d="M15 16 21 13 27 16M21 9V13" />
          {kind === "cut" && (
            <path d="M11 14v9l10 5 10-5v-9M21 19v9" strokeDasharray="2 3" />
          )}
        </>
      )}
    </svg>
  );
}
function Num({
  value,
  change,
  min = 0.1,
  max = 5000,
  title,
}: {
  value: number;
  change: (v: number) => void;
  min?: number;
  max?: number;
  title: string;
}) {
  const [draft, set] = useState<string | null>(null);
  return (
    <input
      aria-label={title}
      type="number"
      min={min}
      max={max}
      step={0.1}
      value={draft ?? value.toFixed(1)}
      onFocus={(e) => e.target.select()}
      onChange={(e) => set(e.target.value)}
      onBlur={() => {
        if (draft !== null && draft !== "")
          change(round(Math.min(max, Math.max(min, +draft))));
        set(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") set(null);
      }}
    />
  );
}
function useSize() {
  const ref = useRef<HTMLDivElement>(null),
    [v, set] = useState({ w: 460, h: 680 });
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => {
      if (e.contentRect.width)
        set({ w: e.contentRect.width, h: e.contentRect.height });
    });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return { ref, ...v };
}
export default function Page() {
  const { job: j, edit, status, remote } = useProject();
  const [sel, select] = useState("A"),
    [hover, setHover] = useState(""),
    [tool, toolSet] = useState<Kind | null>("pocket"),
    [mode, setMode] = useState("select");
  const [modal, show] = useState(""),
    [msg, say] = useState(""),
    [outline, setOutline] = useState(false);
  const [undo, U] = useState<Job[]>([]),
    [redo, R] = useState<Job[]>([]);
  const [z2, zoom] = useState(1),
    [pan, move] = useState([0, 0]),
    [draft, D] = useState<Shape | null>(null);
  const file = useRef<HTMLInputElement>(null),
    left = useSize(),
    right = useSize();
  const faces = useMemo(() => regions(j.shapes), [j.shapes]);
  const paths = useMemo(() => lines(j.shapes), [j.shapes]);
  const op = j.ops[sel],
    face = faces.find((f) => f.id === sel) || paths.find((f) => f.id === sel);
  const adjustable = op?.type === "pocket" || op?.type === "trace";
  const bit = j.bit || defaultBit;
  const [loading, busy] = useState(false);
  const [drag, setDrag] = useState(false);
  const { cam, sc, v, orbit, reset, zoomAt, C } = useCamera(j, right);
  const entries = Object.entries(j.ops),
    max = round(j.t - 0.1),
    depth = op?.depth || 0;
  const scale =
    Math.max(
      0.005,
      Math.min(
        (left.w - (left.w < 280 ? 54 : 96)) / j.w,
        (left.h - (left.w < 280 ? 56 : 124)) / j.h,
      ),
    ) * z2;
  const W = j.w * scale,
    H = j.h * scale;
  const [cx, cy] = face ? v.project(...face.center, depth) : [0, 0];
  const reset2 = () => {
    zoom(1);
    move([0, 0]);
  };
  const notify = (s: string) => {
    say(s);
    setTimeout(() => say((old) => (old === s ? "" : old)), 3100);
  };
  function remember(a: Job) {
    U((q) => [...q.slice(-49), a]);
    R([]);
  }
  function commit(a: Job, old = j) {
    try {
      validate(a);
      remember(old);
      edit(a);
      return true;
    } catch (e) {
      notify((e as Error).message);
      return false;
    }
  }
  function restore(back: boolean) {
    const history = back ? undo : redo,
      a = history.at(-1);
    if (!a) return;
    (back ? U : R)(history.slice(0, -1));
    (back ? R : U)((h) => [...h, j]);
    edit(a);
    select(a.ops[sel] ? sel : Object.keys(a.ops)[0] || "");
  }
  useEffect(() => {
    if (!remote) return;
    U([]);
    R([]);
    select(Object.keys(j.ops)[0] || "");
  }, [remote]);
  function remove(id: string) {
    const ops = { ...j.ops };
    delete ops[id];
    commit({ ...j, ops });
    if (id === sel) select("");
  }
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "Escape") {
        show("");
        setMode("select");
        toolSet(null);
        setHover("");
        return;
      }
      if (modal) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        if (op) remove(sel);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        restore(!e.shiftKey);
      }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  });
  function choose(id: string) {
    if (mode !== "select") return;
    select(id);
    if (tool && j.ops[id]?.type !== tool)
      commit({ ...j, ops: { ...j.ops, [id]: opFor(tool, j.t) } });
  }
  function adjust(d: number) {
    const val = opFor(op?.type === "trace" ? "trace" : "pocket", j.t, d);
    if (val.depth !== depth) commit({ ...j, ops: { ...j.ops, [sel]: val } });
  }
  function begin(
    e: React.PointerEvent,
    fn: (x: number, y: number) => void,
    end = () => {},
  ) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const track = (a: Event) => {
      const b = a as PointerEvent;
      fn(b.clientX - e.clientX, b.clientY - e.clientY);
    };
    const done = () => {
      el.removeEventListener("pointermove", track);
      el.removeEventListener("lostpointercapture", done);
      end();
    };
    el.addEventListener("pointermove", track);
    el.addEventListener("lostpointercapture", done);
  }
  function dragDepth(e: React.PointerEvent, horizontal = false) {
    let a = j;
    const box = e.currentTarget.getBoundingClientRect();
    function update(x: number, y: number) {
      const val = opFor(
        op?.type === "trace" ? "trace" : "pocket",
        j.t,
        horizontal
          ? ((e.clientX + x - box.left) / box.width) * max
          : depth + y / 5,
      );
      a = { ...j, ops: { ...j.ops, [sel]: val } };
      edit(a, true);
    }
    if (horizontal) update(0, 0);
    begin(e, update, () => {
      if (a !== j) commit(a, j);
    });
  }
  function canvasDown(e: React.PointerEvent) {
    if (mode === "hand") {
      begin(e, (x, y) => move([pan[0] + x, pan[1] + y]));
      return;
    }
    if (mode !== "ellipse" && mode !== "rect") return;
    const box = e.currentTarget
      .querySelector(".sheet")!
      .getBoundingClientRect();
    const point = (x: number, y: number) => [
      round(Math.min(j.w, Math.max(0, (e.clientX + x - box.left) / scale))),
      round(Math.min(j.h, Math.max(0, (e.clientY + y - box.top) / scale))),
    ];
    const [x, y] = point(0, 0);
    let shape: Shape | undefined;
    begin(
      e,
      (dx, dy) => {
        const [a, b] = point(dx, dy);
        shape = {
          kind: mode,
          x: Math.min(a, x),
          y: Math.min(b, y),
          w: round(Math.abs(x - a)),
          h: round(Math.abs(y - b)),
        };
        D(shape);
      },
      () => {
        D(null);
        if (!shape || shape.w < 1 || shape.h < 1) {
          notify("板の上でドラッグして図形を描きます");
          return;
        }
        if (commit({ ...j, shapes: [...j.shapes, shape] })) {
          setMode("select");
          select("");
          toolSet(null);
        }
      },
    );
  }
  function save() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(j, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = j.name + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function open(a: Job) {
    if (commit(a)) {
      reset2();
      C(home);
      select(Object.keys(a.ops)[0] || "");
      setMode("select");
      toolSet("pocket");
      show("");
    }
  }
  async function loadFile(f: File) {
    if (loading) return;
    show("");
    busy(true);
    try {
      const { readFile } = await import("../lib/importer");
      const { job, warnings } = await readFile(f, j);
      open(job);
      const paths = lines(job.shapes);
      if (!paths.some((p) => p.closed)) toolSet("trace");
      notify(paths.length + " パスを読み込みました。" + warnings.join(" "));
    } catch (e) {
      notify(e instanceof Error ? e.message : "読み込めないファイルです。");
    } finally {
      busy(false);
    }
  }
  const ico = (
    title: string,
    icon: React.ReactNode,
    fn: () => void,
    on = false,
    disabled = false,
  ) => (
    <button
      title={title}
      aria-label={title}
      className={"icon " + (on ? "on" : "")}
      disabled={disabled}
      onClick={fn}
    >
      {icon}
    </button>
  );
  const rail = (key: string, label: string, icon: React.ReactNode) =>
    ico(
      label,
      icon,
      () => {
        setMode(key);
        toolSet(null);
      },
      mode === key,
    );
  const zoomer = (which: boolean, z: number, reset: () => void) => {
    const step = (n: number) => (which ? zoom(fit(z * n)) : zoomAt(n));
    return (
      <div className="zoomer">
        {ico("縮小", <Minus />, () => step(0.8))}
        <button className="percent" onClick={reset}>
          {Math.round(z * 100)}%
        </button>
        {ico("拡大", <Plus />, () => step(1.25))}
        <i />
        {ico("全体表示", <Maximize />, reset)}
      </div>
    );
  };
  const selectTool = (k: Kind) => {
    setMode("select");
    toolSet(k);
    select("");
  };
  const info =
    mode === "hand"
      ? "ドラッグして図面を移動"
      : mode !== "select"
        ? "板の上でドラッグして作図"
        : tool === "trace"
          ? "なぞりたい線をクリック"
          : tool
            ? types[tool] + "にする領域をクリック"
            : "領域をクリックして選択";
  return (
    <main
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        const f = e.dataTransfer.files[0];
        if (f) loadFile(f);
      }}
    >
      {(drag || loading) && (
        <div className="dropmask">
          {loading ? "図面を読み込んでいます…" : "ここに図面をドロップ"}
        </div>
      )}
      <header>
        <div className="logo">
          <img src="/favicon.svg" alt="" />
          KIILA <b>CAM</b>
        </div>
        <i />
        <button className="filename" onClick={() => show("file")}>
          {j.name}
          <ChevronDown size={15} />
        </button>
        <div className="history">
          {ico("元に戻す", <Undo2 />, () => restore(true), false, !undo.length)}
          {ico(
            "やり直す",
            <Redo2 />,
            () => restore(false),
            false,
            !redo.length,
          )}
        </div>
        <div className="space" />
        <button className="mcp" onClick={() => show("mcp")}>
          <Plug size={17} />
          MCP{status === "同期済み" && <span className="light" />}
        </button>
        <i />
        <button
          className="upload"
          onClick={() => file.current?.click()}
          title="DXF・AI・CSV・JSONを開く"
        >
          <Upload size={17} />
          読み込み
        </button>
        <button className="primary" onClick={save} title="加工設定をJSONで保存">
          <Download size={17} />
          書き出し
        </button>
      </header>
      <div className="workspace">
        <nav>
          {rail("select", "選択", <MousePointer2 fill="currentColor" />)}
          {rail("hand", "移動", <Hand />)}
          <hr />
          {rail("rect", "長方形", <Square />)}
          {rail("ellipse", "楕円", <Circle />)}
          <hr />
          {ico("ファイルを開く", <FolderOpen />, () => show("file"))}
          {ico(
            "加工経路の概略",
            <Waypoints />,
            () => setOutline(!outline),
            outline,
          )}
          <div className="space" />
          {ico("使い方", <CircleHelp />, () => show("help"))}
        </nav>
        <article>
          <section className="pane two">
            <div className="title">
              <strong>2D</strong>
              {tool === "trace" ? "パス選択" : "領域選択"}
              <div className="space" />
              {ico("図面を中央に戻す", <Focus />, reset2)}
            </div>
            <div
              className={"stage " + mode}
              ref={left.ref}
              onPointerDown={canvasDown}
              onWheel={(e) => zoom(fit(z2 * Math.exp(-e.deltaY * 0.0015)))}
            >
              <div
                className="sheet"
                style={{
                  width: W,
                  height: H,
                  marginLeft: pan[0],
                  marginTop: pan[1],
                }}
              >
                <div className="measure mw">
                  <span>{j.w} mm</span>
                </div>
                <div className="measure mh">
                  <span>{j.h} mm</span>
                </div>
                <svg
                  viewBox={"0 0 " + j.w + " " + j.h}
                  width="100%"
                  height="100%"
                  aria-label="2D加工領域"
                >
                  <defs>
                    <pattern
                      id="grid"
                      width="50"
                      height="50"
                      patternUnits="userSpaceOnUse"
                    >
                      <path
                        d="M50 0H0V50"
                        fill="none"
                        stroke="#dfe7eb"
                        strokeWidth="1"
                        vectorEffect="non-scaling-stroke"
                      />
                    </pattern>
                  </defs>
                  <rect
                    width={j.w}
                    height={j.h}
                    fill="url(#grid)"
                    onClick={() => select("")}
                  />
                  {[...faces]
                    .sort((a, b) => Number(a.id === sel) - Number(b.id === sel))
                    .map((f) => {
                      const o = j.ops[f.id],
                        active = sel === f.id,
                        over = hover === f.id && mode === "select",
                        color =
                          over && tool
                            ? col[tool]
                            : o
                              ? col[o.type]
                              : "#099e93";
                      return (
                        <path
                          key={f.id}
                          role="button"
                          pointerEvents={tool === "trace" ? "none" : "auto"}
                          tabIndex={tool === "trace" ? -1 : 0}
                          aria-label={f.label + " " + f.id}
                          d={path(f.poly)}
                          stroke={active || over || o ? color : "#293843"}
                          strokeWidth={active || over ? 2.4 : 1.8}
                          fill={color}
                          fillOpacity={
                            over ? 0.39 : o ? (active ? 0.3 : 0.19) : 0
                          }
                          fillRule="evenodd"
                          vectorEffect="non-scaling-stroke"
                          onPointerEnter={() => setHover(f.id)}
                          onPointerLeave={() => setHover("")}
                          onClick={() => choose(f.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") choose(f.id);
                          }}
                        />
                      );
                    })}
                  {paths.map((line) => {
                    const a = j.ops[line.id],
                      active = sel === line.id || hover === line.id,
                      enabled = tool === "trace" || (!tool && !!a);
                    return (
                      <g key={line.id}>
                        {(!line.closed || tool === "trace" || a) && (
                          <path
                            d={line.d}
                            pointerEvents="none"
                            stroke={
                              active || a
                                ? col.trace
                                : line.closed
                                  ? "#586b7c"
                                  : "#233848"
                            }
                            fill="none"
                            strokeWidth={active ? 3 : a ? 2.5 : 1.8}
                            vectorEffect="non-scaling-stroke"
                            strokeLinecap="round"
                          />
                        )}
                        {enabled && (
                          <path
                            d={line.d}
                            stroke="transparent"
                            fill="none"
                            pointerEvents="stroke"
                            role="button"
                            tabIndex={0}
                            aria-label={"パス " + line.id}
                            strokeWidth={14}
                            vectorEffect="non-scaling-stroke"
                            onPointerEnter={() => setHover(line.id)}
                            onPointerLeave={() => setHover("")}
                            onClick={() => choose(line.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") choose(line.id);
                            }}
                          />
                        )}
                      </g>
                    );
                  })}
                  {draft &&
                    (draft.kind === "rect" ? (
                      <rect
                        className="draft"
                        x={draft.x}
                        y={draft.y}
                        width={draft.w}
                        height={draft.h}
                      />
                    ) : (
                      <ellipse
                        className="draft"
                        cx={draft.x + draft.w / 2}
                        cy={draft.y + draft.h / 2}
                        rx={draft.w / 2}
                        ry={draft.h / 2}
                      />
                    ))}
                  {outline &&
                    faces
                      .filter((f) => j.ops[f.id])
                      .map((f) => (
                        <g key={f.id} pointerEvents="none">
                          <clipPath id={"hatch" + f.id}>
                            <path d={path(f.poly)} clipRule="evenodd" />
                          </clipPath>
                          <path
                            clipPath={"url(#hatch" + f.id + ")"}
                            d={
                              j.ops[f.id].type === "cut"
                                ? path(f.poly)
                                : Array.from(
                                    { length: 70 },
                                    (_, i) =>
                                      "M0 " + (j.h * i) / 70 + "h" + j.w,
                                  ).join("")
                            }
                            fill="none"
                            stroke="#09655e"
                            strokeWidth="1.6"
                            strokeDasharray="5 3"
                            vectorEffect="non-scaling-stroke"
                          />
                        </g>
                      ))}
                </svg>
                {faces
                  .filter((f) => j.ops[f.id] && scale * Math.sqrt(f.area) > 80)
                  .map((f) => (
                    <span
                      className="faceLabel"
                      key={f.id}
                      style={{
                        left: f.center[0] * scale,
                        top: f.center[1] * scale,
                        background: col[j.ops[f.id].type],
                      }}
                    >
                      {j.ops[f.id].type === "pocket"
                        ? j.ops[f.id].depth.toFixed(1) + " mm"
                        : j.ops[f.id].type === "cut"
                          ? "貫通"
                          : "彫刻"}
                    </span>
                  ))}
              </div>
            </div>
            <div className="panefoot">
              <span>
                {outline
                  ? "経路の概略表示"
                  : tool === "trace"
                    ? paths.length + " パス"
                    : faces.length + " 領域"}
              </span>
              {zoomer(true, z2, reset2)}
            </div>
          </section>
          <section className="pane three">
            <div className="title">
              <strong>3D</strong>プレビュー
              <div className="space" />
              <button
                className="view-btn"
                title="真上から見る"
                onClick={() => reset(0, Math.PI / 2)}
              >
                上面
              </button>
              <button
                className="view-btn"
                title="斜めから見る"
                onClick={() => reset()}
              >
                斜視
              </button>
              {ico("視点をリセット", <RotateCcw />, () => C(home))}
            </div>
            <div
              className="stage orbit"
              ref={right.ref}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={orbit}
            >
              <div
                className="model"
                style={{
                  width: v.W * sc,
                  height: v.H * sc,
                  marginLeft: cam.x,
                  marginTop: cam.y,
                }}
              >
                <Board
                  job={j}
                  faces={faces}
                  v={v}
                  selected={sel}
                  hover={hover}
                />
                {adjustable && face && (
                  <button
                    role="slider"
                    aria-label="加工深さをドラッグ"
                    aria-valuenow={depth}
                    aria-valuemin={0.1}
                    aria-valuemax={max}
                    title="下へドラッグすると深くなります"
                    onPointerDown={(e) => dragDepth(e)}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown") adjust(depth + 0.1);
                      if (e.key === "ArrowUp") adjust(depth - 0.1);
                    }}
                    className="grip"
                    style={{ left: cx * sc, top: cy * sc }}
                  >
                    <svg width="36" height="103" viewBox="0 0 36 103">
                      <circle
                        cx="18"
                        cy="94"
                        r="6"
                        fill="#087e75"
                        stroke="white"
                        strokeWidth="2"
                      />
                      <path
                        d="M18 91V12M8 22 18 10 28 22"
                        fill="none"
                        stroke="white"
                        strokeWidth="8"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                      <path
                        d="M18 91V12M8 22 18 10 28 22"
                        fill="none"
                        stroke="#088b81"
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span>{depth.toFixed(1)} mm</span>
                  </button>
                )}
              </div>
            </div>
            <div className="panefoot">
              <svg width="62" height="58" viewBox="0 0 62 58">
                {[
                  [
                    Math.cos(cam.angle) * 23,
                    Math.sin(cam.angle) * Math.sin(cam.tilt) * 23,
                    "X",
                    "#d86255",
                  ],
                  [
                    -Math.sin(cam.angle) * 23,
                    Math.cos(cam.angle) * Math.sin(cam.tilt) * 23,
                    "Y",
                    "#13a578",
                  ],
                  [0, -21 * v.z, "Z", "#4783d8"],
                ].map(([x, y, n, c]) => (
                  <g key={n}>
                    <line
                      x1="28"
                      y1="31"
                      x2={28 + Number(x)}
                      y2={31 + Number(y)}
                      stroke={String(c)}
                      strokeWidth="1.8"
                    />
                    <text
                      x={28 + Number(x) * 1.34}
                      y={35 + Number(y) * 1.34}
                      fontSize="11"
                      fill={String(c)}
                      textAnchor="middle"
                    >
                      {n}
                    </text>
                  </g>
                ))}
                <circle cx="28" cy="31" r="3" fill="#5c6872" />
              </svg>
              {zoomer(false, cam.zoom, () => reset(cam.angle, cam.tilt))}
            </div>
          </section>
          <footer>
            <span className="mat">
              <Box size={18} />
              材料
            </span>
            {(["w", "h", "t"] as const).map((k, i) => (
              <Field
                key={k}
                label={["幅", "高さ", "厚さ"][i]}
                min={i === 2 ? 1 : 10}
                max={i === 2 ? 200 : 5000}
                value={j[k]}
                change={(value) => {
                  if (commit(stock(j, k, value))) {
                    reset2();
                    C(home);
                  }
                }}
              />
            ))}
            <div className="space" />
            <span className="hint">{info}</span>
          </footer>
        </article>
        <aside>
          <div className="asidehead">
            <SlidersHorizontal size={18} />
            加工ツール
          </div>
          <div className="scroll">
            <div className="tools">
              <h3>ルーター</h3>
              {(["cut", "pocket", "trace", "laser"] as Kind[]).map((k) => (
                <React.Fragment key={k}>
                  {k === "laser" && <h3>レーザー</h3>}
                  <button
                    aria-pressed={tool === k}
                    className={"tool " + (tool === k ? "chosen" : "")}
                    onClick={() => selectTool(k)}
                  >
                    <ToolIcon kind={k} />
                    {types[k]}
                    <div className="space" />
                    {tool === k && <Check size={18} strokeWidth={2.5} />}
                  </button>
                </React.Fragment>
              ))}
            </div>
            <div className="details">
              <h2>
                加工設定
                {op && (
                  <span
                    className="tag"
                    style={{
                      background: col[op.type] + "18",
                      color: op.type === "pocket" ? "#08766c" : col[op.type],
                    }}
                  >
                    {types[op.type]}
                  </span>
                )}
              </h2>
              {adjustable ? (
                <>
                  <label className="depthlabel">深さ</label>
                  <div className="stepper">
                    {ico(
                      "深さを1 mm減らす",
                      <Minus />,
                      () => adjust(depth - 1),
                      false,
                      depth <= 0.1,
                    )}
                    <Num
                      key={sel}
                      title="加工深さ"
                      max={max}
                      value={depth}
                      change={adjust}
                    />
                    <span>mm</span>
                    {ico(
                      "深さを1 mm増やす",
                      <Plus />,
                      () => adjust(depth + 1),
                      false,
                      depth >= max,
                    )}
                  </div>
                  <div
                    className="slider"
                    role="slider"
                    tabIndex={0}
                    aria-label="深さ"
                    aria-valuenow={depth}
                    aria-valuemin={0.1}
                    aria-valuemax={max}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowRight") adjust(depth + 0.1);
                      if (e.key === "ArrowLeft") adjust(depth - 0.1);
                    }}
                    onPointerDown={(e) => dragDepth(e, true)}
                  >
                    <div style={{ width: (100 * depth) / max + "%" }} />
                  </div>
                  <div className="range">
                    <span>0</span>
                    <span>{j.t} mm</span>
                  </div>
                  <div className="rest">
                    残りの板厚<b>{(j.t - depth).toFixed(1)} mm</b>
                  </div>
                  {op?.type === "trace" && (
                    <div className="rest">
                      溝幅の目安<b>{grooveWidth(bit, depth).toFixed(2)} mm</b>
                    </div>
                  )}
                </>
              ) : (
                <p>
                  {op?.type === "cut"
                    ? "材料を貫通します。深さは板厚と同じ " + j.t + " mm です。"
                    : op?.type === "laser"
                      ? "表面の彫刻範囲を色で表示します。"
                      : info}
                </p>
              )}
            </div>
            <Bits job={j} commit={commit} />
            <div className="list">
              <h2>
                加工一覧<span className="count">{entries.length}</span>
              </h2>
              {entries.map(([id, o]) => (
                <div
                  key={id}
                  className={"item " + (id === sel ? "current" : "")}
                >
                  <button
                    onClick={() => {
                      select(id);
                      toolSet(o.type);
                      setMode("select");
                    }}
                  >
                    <span style={{ background: col[o.type] }} />
                    {types[o.type]} {id}
                    <div className="space" />
                    <small>
                      {o.type === "cut"
                        ? "貫通"
                        : o.type === "laser"
                          ? "表面"
                          : o.depth.toFixed(1) + " mm"}
                    </small>
                  </button>
                  {ico("加工 " + id + " を削除", <Trash2 />, () => remove(id))}
                </div>
              ))}
              {!entries.length && <p>加工は未設定です。</p>}
            </div>
          </div>
          <button className="helpbar" onClick={() => show("help")}>
            <CircleHelp size={17} />
            操作ガイド
          </button>
        </aside>
      </div>
      {modal && (
        <div
          className="veil"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) show("");
          }}
        >
          <div role="dialog" aria-modal="true" className="dialog">
            <h2>
              {
                { file: "プロジェクト", mcp: "MCP 連携", help: "操作ガイド" }[
                  modal
                ]
              }
              <div className="space" />
              {ico("閉じる", <X />, () => show(""))}
            </h2>
            {modal === "file" && (
              <div className="menu">
                <button onClick={() => file.current?.click()}>
                  <Upload />
                  図面を開く（DXF・AI・CSV・JSON）
                </button>
                <button
                  onClick={() =>
                    open({
                      ...sample,
                      name: "新規プレート",
                      shapes: [],
                      ops: {},
                    })
                  }
                >
                  <FilePlus2 />
                  新規プレート
                </button>
                <button onClick={() => open(sample)}>
                  <RotateCcw />
                  サンプルに戻す
                </button>
                <button onClick={() => open({ ...j, ops: {} })}>
                  <Trash2 />
                  加工設定をすべて解除
                </button>
              </div>
            )}
            {modal === "mcp" && (
              <>
                <p>
                  プロジェクトの保存状態　<b>{status}</b>
                </p>
                <p>
                  ローカル版の MCP 接続先は http://127.0.0.1:5173/mcp です。現在の図面を取得し、領域の加工方法や深さを指定できます。
                </p>
                <blockquote>
                  「楕円と長方形が重なった部分だけ、深さ8
                  mmのポケットにしてください」
                </blockquote>
                <p>
                  このPCのローカル版に保存されます。公開版と図面を受け渡す場合はJSONをご利用ください。
                </p>
                {status === "更新の競合" && (
                  <button
                    className="primary"
                    onClick={() => {
                      save();
                      location.reload();
                    }}
                  >
                    手元の設定を保存して再読込
                  </button>
                )}
              </>
            )}
            {modal === "help" && (
              <>
                <p>
                  <b>1　加工ツールを選ぶ</b>
                  <br />
                  右側からポケット、切り抜き、なぞり彫り、レーザー彫刻を選びます。
                </p>
                <p>
                  <b>2　2Dで領域をクリック</b>
                  <br />
                  なぞり彫りは模様の線を直接選択します。ほかの加工は重なりも別の面です。複数の面に続けて設定できます。左の矢印に戻すと選択だけができます。
                </p>
                <p>
                  <b>3　3Dで深さを調整</b>
                  <br />
                  矢印を下にドラッグすると深くなります。ドラッグで回転、Shift＋ドラッグまたは右ドラッグで平行移動、ホイールで拡大縮小できます。上面・斜視で視点を戻せます。
                </p>
                <p>
                  <b>図面の読み込み</b>
                  <br />
                  読み込みまたはドロップで図面を置き換えます。DXFは2D、AIはPDF互換の1枚目、CSVは
                  x,y または path_id,x,y,closed
                  形式です。実寸のまま材料中央に配置します。
                </p>
                <p>
                  左の長方形・楕円はドラッグで作図します。新たに分割した部分は未加工になります。経路表示は概略です。書き出しは設計用JSONで、実機用NCデータは含みません。
                </p>
                <a href="/previous.html" target="_blank" rel="noreferrer">
                  前回のアシスタント画面を開く
                </a>
              </>
            )}
          </div>
        </div>
      )}
      <input
        hidden
        ref={file}
        type="file"
        accept=".json,.ai,.dxf,.csv"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) loadFile(f);
        }}
      />
      {msg && (
        <div role="status" className="toast">
          {msg}
        </div>
      )}
    </main>
  );
}
