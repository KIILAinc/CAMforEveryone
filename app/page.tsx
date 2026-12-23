"use client";
import { PathEditor, usePathMenu, type Command } from "./path-editor";
import { findChain, joinPaths } from "../lib/join";
import { Cube } from "./cube";
import { parts, transform, arrange, type Part } from "../lib/layout";
import { Handles } from "./handles";
import { modify, trace, closed } from "../lib/cad";
import { Scissors, LayoutGrid } from "lucide-react";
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
  type Op,
} from "../lib/cam";
import { Bits, Field, stock, Hint } from "./controls";
import { useSheetView } from "./zoom2d";
import { home, useCamera } from "./camera";
import { lines, defaultBit, grooveWidth } from "../lib/cam";
import { Board } from "./board";
import { useFiles, Rename } from "./files";
import { preview } from "../lib/keep";
type Kind = Op["type"];
const col = {
  trace: "#3575cf",
  pocket: "#099e93",
  laser: "#9863c3",
  keep: "#1375aa",
  cut: "#e56550",
};

function ToolIcon({ kind }: { kind: Kind }) {
  const c = col[kind];
  return (
    <svg
      aria-hidden="true"
      width="38"
      height="34"
      viewBox="0 0 42 36"
      fill="none"
      stroke={c}
      strokeLinejoin="round"
      strokeLinecap="round"
      strokeWidth="1.65"
    >
      <path d="M3 14 21 23 39 14V23L21 32 3 23Z" fill={c + "22"} />
      <path d="M21 23V32M21 23L39 14V23L21 32Z" fill={c + "22"} />
      <path
        d="M3 14 21 5 39 14 21 23Z"
        fill={kind === "cut" ? c + "63" : c + "10"}
      />
      {kind === "cut" ? (
        <>
          <path d="M10 14 21 8.6 32 14 21 19.4Z" fill="white" />
          <path
            d="M10 14 21 8.6 32 14 28 16 21 12.6 14 16Z"
            fill={c}
            strokeWidth=".9"
          />
        </>
      ) : kind === "keep" ? (
        <>
          <path
            d="M9 14 21 8 33 14 21 20Z"
            strokeDasharray="2 2"
            strokeWidth="1.35"
          />
          <path d="M13 11 21 15 29 11V15L21 19 13 15Z" fill={c} />
          <path d="M13 11 21 7 29 11 21 15Z" fill="white" />
          <path d="M13 11 21 7 29 11 21 15Z" fill={c + "55"} />
        </>
      ) : kind === "trace" ? (
        <path d="M9 14C17 2 21 26 33 13" strokeWidth="2.5" />
      ) : kind === "laser" ? (
        <>
          <path d="M16 1h10v6l-3 4h-4l-3-4Z" fill="#fff" />
          <path d="M21 11v5M16 14l-3-1m13 1 3-1m-12 4-2 1m10-1 2 1" />
        </>
      ) : (
        <>
          <path d="M11 14 21 9 31 14 21 19Z" fill={c + "77"} />
          <path d="M15 16 21 13 27 16M21 9V13" />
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
  const files = useFiles();
  const histories = useRef(
    new Map<string, { undo: Job[]; redo: Job[]; remote: number }>(),
  );
  return (
    <Editor key={files.current} files={files} histories={histories.current} />
  );
}
function Editor({
  files,
  histories,
}: {
  files: ReturnType<typeof useFiles>;
  histories: Map<string, { undo: Job[]; redo: Job[]; remote: number }>;
}) {
  const { job: j, edit, status, remote, bar, add, current } = files;
  const cached = histories.get(current);
  const [hold, setHold] = useState(false);
  const routes = useMemo(() => preview(j).routes, [j]);

  const [sel, select] = useState(""),
    [hover, setHover] = useState(""),
    [tool, toolSet] = useState<Kind | null>(null),
    [mode, setMode] = useState("select");
  const [modal, show] = useState(""),
    [msg, say] = useState(""),
    [outline, setOutline] = useState(false);
  const [undo, U] = useState<Job[]>(
      cached?.remote === remote ? cached.undo : [],
    ),
    [redo, R] = useState<Job[]>(cached?.remote === remote ? cached.redo : []);
  useEffect(() => {
    histories.set(current, { undo, redo, remote });
  }, [undo, redo, remote]);
  const file = useRef<HTMLInputElement>(null),
    left = useSize(),
    right = useSize();
  const {
    view: pan,
    cancelTouch,
    reset2,
    zoom2,
    pan2,
  } = useSheetView(left.ref);
  const z2 = pan.z;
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
      if (lines(a.shapes).some((l, i) => !trace(a, i, l.d)))
        throw Error(
          "刃の位置を計算できません。ビット径や形状を確認してください。",
        );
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
    pick(-1);
    select(a.ops[sel] ? sel : "");
  }
  useEffect(() => {
    if (!remote || cached?.remote === remote) return;
    U([]);
    R([]);
    finishEdit();
  }, [remote]);
  function finishEdit() {
    select("");
    setHover("");
    toolSet(null);
    setMode("select");
    setCad(false);
    setOutline(false);
    pick(-1);
    setHold(false);
  }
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
        if (!modal) finishEdit();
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
      commit({
        ...j,
        ops: {
          ...j.ops,
          [id]: {
            ...opFor(tool, j.t),
            ...(tool === "trace" ? { side: sideChoice } : {}),
            ...(tool === "keep" ? { tabs: hold } : {}),
            name: j.ops[id]?.name,
          },
        },
      });
  }
  function adjust(d: number) {
    const val = opFor(op?.type === "trace" ? "trace" : "pocket", j.t, d);
    if (val.depth !== depth)
      commit({ ...j, ops: { ...j.ops, [sel]: { ...op, ...val } } });
  }
  function begin(
    e: React.PointerEvent,
    fn: (x: number, y: number) => void,
    end: (cancelled: boolean) => void = () => {},
  ) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const track = (a: Event) => {
      const b = a as PointerEvent;
      if (b.pointerId !== e.pointerId) return;
      fn(b.clientX - e.clientX, b.clientY - e.clientY);
    };
    const cancel = () => finish(true);
    const done = (a: Event) => {
      if ((a as PointerEvent).pointerId === e.pointerId)
        finish(a.type === "pointercancel");
    };
    const finish = (cancelled: boolean) => {
      if (cancelTouch.current === cancel) cancelTouch.current = null;
      el.removeEventListener("pointercancel", done);
      el.removeEventListener("pointermove", track);
      el.removeEventListener("lostpointercapture", done);
      end(cancelled);
    };
    if (e.pointerType === "touch" && left.ref.current?.contains(el))
      cancelTouch.current = cancel;
    el.addEventListener("pointercancel", done);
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
      a = { ...j, ops: { ...j.ops, [sel]: { ...op, ...val } } };
      edit(a, true);
    }
    if (horizontal) update(0, 0);
    begin(e, update, () => {
      if (a !== j) commit(a, j);
    });
  }
  const [sideChoice, setSide] = useState<NonNullable<Op["side"]>>("center");
  const [index, pick] = useState(-1),
    [cad, pinMenu] = useState(false),
    [cmd, setCmd] = useState<Command>("結合"),
    [tolerance, setTolerance] = useState("0.1");
  const menu = usePathMenu();
  const menuOpen = cad || menu.peeking;
  function setCad(open: boolean) {
    menu.dismiss();
    pinMenu(open);
  }
  const trim = cad && cmd === "トリム";
  const chain = useMemo(
    () =>
      cad && cmd === "結合" && tolerance !== "" && +tolerance <= 5
        ? findChain(j.shapes, index, +tolerance)
        : null,
    [cad, cmd, tolerance, j.shapes, index],
  );
  function switchPanel(open: boolean, command: Command = "結合") {
    if (!open && !cad) {
      menu.dismiss();
      return;
    }
    setCad(open);
    setMode("select");
    toolSet(null);
    select("");
    setHover("");
    setCmd(command);
    if (open) setOutline(false);
  }
  function connect() {
    if (!chain) return;
    try {
      const result = joinPaths(j, chain);
      if (commit(result.job)) {
        pick(result.index);
        select("");
        notify(
          chain.loop
            ? "閉じた輪郭を作成しました"
            : chain.segments.length + " 本の線を結合しました",
        );
      }
    } catch (e) {
      notify((e as Error).message);
    }
  }
  const editing = mode === "select" && !tool;
  const items = useMemo(
    () => (editing ? parts(j) : []),
    [editing, j.shapes, j.ops],
  );
  const part = items.find((p) => p.ids.includes(index));
  function change(
    cmd: string,
    i = index,
    hit?: [number, number],
    distance = 0,
  ) {
    if (!j.shapes[i]) return notify("編集する線をクリックしてください");
    try {
      const next = modify(j, i, cmd, Number(distance), hit);
      if (next && commit(next)) {
        select("");
        pick(cmd === "オフセット" ? next.shapes.length - 1 : i);
      }
    } catch (e) {
      notify((e as Error).message);
    }
  }
  function direct(e: React.MouseEvent<SVGPathElement>, p: Part, i: number) {
    e.stopPropagation();
    if (e.button !== 0) return;
    select("");
    pick(i);
    if (trim) {
      const pos = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
      change("トリム", i, [
        (e.clientX - pos.left) / scale,
        (e.clientY - pos.top) / scale,
      ]);
      return;
    }
    if (!cad && "pointerId" in e)
      dragPart(e as React.PointerEvent<SVGPathElement>, p);
  }
  const [ghost, ghostSet] = useState<{ p: Part; x: number; y: number } | null>(
    null,
  );
  function dragPart(e: React.PointerEvent, p: Part) {
    let x = 0,
      y = 0;
    begin(
      e,
      (a, b) => {
        x = Math.max(-p.x, Math.min(j.w - p.x - p.w, round(a / scale)));
        y = Math.max(-p.y, Math.min(j.h - p.y - p.h, round(b / scale)));
        ghostSet({ p, x, y });
      },
      (cancelled) => {
        ghostSet(null);
        if (!cancelled && (x || y)) commit(transform(j, p, x, y));
      },
    );
  }
  function smart() {
    try {
      if (commit(arrange(j))) {
        reset2();
        setMode("select");
        pick(-1);

        setCad(false);
        select("");
        toolSet(null);
        notify("配置しました　間隔 " + round(bit.diameter * 2) + " mm");
      }
    } catch (e) {
      notify((e as Error).message);
    }
  }
  function canvasDown(e: React.PointerEvent) {
    menu.dismiss();
    if (editing) {
      pick(-1);
      select("");
      return;
    }
    if (mode === "hand") {
      begin(e, (x, y) => pan2(pan.x + x, pan.y + y));
      return;
    }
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
      select("");
      setMode("select");
      setCad(false);
      pick(-1);
      toolSet(null);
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
      setCad(false);

      pick(-1);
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
        setCad(false);

        pick(-1);
        toolSet(null);
      },
      mode === key && !cad && !tool,
    );
  const zoomer = (which: boolean, z: number, reset: () => void) => {
    const step = (n: number) => (which ? zoom2(n) : zoomAt(n));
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
    toolSet(k === tool ? null : k);
    pick(-1);

    setCad(false);
    setHold(false);
    select("");
  };
  const guidance = {
    keep: "残す領域をクリックします。外周を切り、固定用タブは選択後も変更できます。",
    cut: "切り抜く領域をクリックします。板厚と同じ深さまで切ります。",
    pocket: "削る領域をクリックし、深さを数値か3Dの矢印で調整します。",
    trace: "なぞる線をクリックし、刃の位置と深さを調整します。",
    laser: "彫刻する領域をクリックします。色で範囲を確認できます。",
  };
  const info = cad
    ? trim
      ? "切り取る区間をクリック"
      : "編集する線を選択"
    : editing
      ? "図形をドラッグして移動"
      : mode === "hand"
        ? "ドラッグして図面を移動"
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
      {bar}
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
        <Rename
          value={j.name}
          label="ファイル名を変更"
          save={(name) => commit({ ...j, name })}
        />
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
          <button
            className={"icon " + (menuOpen ? "on" : "")}
            type="button"
            aria-label="パス編集"
            title="パス編集"
            aria-expanded={menuOpen}
            aria-controls="path-menu"
            onPointerEnter={menu.enter}
            onPointerLeave={menu.leave}
            onClick={(e) => {
              switchPanel(!cad);
              if (!cad && e.detail === 0)
                requestAnimationFrame(() =>
                  document
                    .querySelector<HTMLButtonElement>("#path-menu button")
                    ?.focus(),
                );
            }}
          >
            <Scissors />
          </button>
          {rail("hand", "移動", <Hand />)}
          <hr />
          {ico("ファイルを開く", <FolderOpen />, () => show("file"))}
          {ico(
            "加工経路の概略",
            <Waypoints />,
            () => {
              if (cad) switchPanel(false);
              setOutline(!outline);
            },
            outline,
          )}
          <div className="space" />
          {ico("使い方", <CircleHelp />, () => show("help"))}
        </nav>
        <article>
          <section className="pane two">
            <div className="title">
              <strong title={info}>2D</strong>
              {cad
                ? "パス編集"
                : editing
                  ? "図形編集"
                  : tool === "trace"
                    ? "パス選択"
                    : "領域選択"}
              <Hint label="2D図面">{info}。ピンチで拡大縮小できます。</Hint>
              <div className="space" />
              <button
                className="smart"
                onClick={smart}
                title={"部材間隔 " + round(bit.diameter * 2) + " mm"}
              >
                <LayoutGrid size={13} />
                スマート配置
              </button>
              {ico("図面を中央に戻す", <Focus />, reset2)}
            </div>
            <div
              id="path-menu"
              className={"path-drawer" + (menuOpen ? " expanded" : "")}
              aria-hidden={!menuOpen}
              inert={!menuOpen}
              onPointerEnter={menu.enter}
              onPointerLeave={menu.leave}
            >
              <div className="path-clip">
                <PathEditor
                  cmd={cad ? cmd : null}
                  choose={(c) => switchPanel(true, c)}
                  close={() => switchPanel(false)}
                  selected={j.shapes[index]}
                  tolerance={tolerance}
                  setTolerance={setTolerance}
                  chain={chain}
                  join={connect}
                  apply={(command, d) => change(command, index, undefined, d)}
                />
              </div>
            </div>
            <div
              className={"stage " + mode}
              ref={left.ref}
              onPointerDown={canvasDown}
            >
              <div
                className="sheet"
                style={{
                  width: W,
                  height: H,
                  marginLeft: pan.x,
                  marginTop: pan.y,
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
                          pointerEvents={
                            tool === "trace" || cad ? "none" : "auto"
                          }
                          tabIndex={cad || tool === "trace" ? -1 : 0}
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
                  {paths.map((line, i) => {
                    const a = j.ops[line.id],
                      active = sel === line.id || hover === line.id,
                      enabled = tool === "trace" || (!cad && !tool && !!a);
                    return (
                      <g key={line.id}>
                        {(!line.closed || tool === "trace" || a) && (
                          <path
                            d={cad ? line.d : trace(j, i, line.d)}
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
                  {!cad &&
                    routes.map((r) => (
                      <g key={r.id} pointerEvents="none">
                        <path
                          d={r.band.map(path).join("")}
                          fill="#1679af"
                          fillOpacity=".52"
                          fillRule="evenodd"
                        />
                        <path
                          d={r.center.map(path).join("")}
                          fill="none"
                          stroke="#005989"
                          strokeDasharray="4 3"
                          vectorEffect="non-scaling-stroke"
                        />
                        <path
                          d={r.bridges.map(path).join("")}
                          fill="#ffb32c"
                          stroke="#ab5900"
                          strokeWidth="2"
                          vectorEffect="non-scaling-stroke"
                        />
                      </g>
                    ))}
                  {outline &&
                    !cad &&
                    faces
                      .filter((f) => j.ops[f.id] && j.ops[f.id].type !== "keep")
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
                  {editing &&
                    paths.map((line, i) => {
                      const p = items.find((q) => q.ids.includes(i))!;
                      return (
                        <path
                          key={line.id}
                          d={line.d}
                          fill={
                            line.closed && !cad
                              ? p === part
                                ? "#00aa9828"
                                : "transparent"
                              : "none"
                          }
                          stroke={
                            p === part && !cad ? "#e96929" : "transparent"
                          }
                          strokeWidth={
                            cad ? 14 : line.closed ? 2 : p === part ? 3 : 10
                          }
                          vectorEffect="non-scaling-stroke"
                          style={{
                            cursor: trim
                              ? "crosshair"
                              : cad
                                ? "pointer"
                                : "move",
                          }}
                          role={cad && !trim ? "button" : undefined}
                          aria-label={
                            cad && !trim ? "パス P" + (i + 1) : undefined
                          }
                          tabIndex={cad && !trim ? 0 : undefined}
                          onKeyDown={(e) => {
                            if (
                              cad &&
                              !trim &&
                              (e.key === "Enter" || e.key === " ")
                            ) {
                              e.preventDefault();
                              pick(i);
                            }
                          }}
                          onPointerDown={
                            trim ? undefined : (e) => direct(e, p, i)
                          }
                          onClick={trim ? (e) => direct(e, p, i) : undefined}
                        />
                      );
                    })}
                  {cad && !trim && (
                    <g
                      pointerEvents="none"
                      stroke="#03877d"
                      fill="none"
                      strokeLinecap="round"
                    >
                      {(
                        chain?.segments ?? (paths[index] ? [{ index }] : [])
                      ).map((seg) => (
                        <path
                          key={seg.index}
                          d={paths[seg.index].d}
                          strokeWidth={3 / scale}
                        />
                      ))}
                      {chain?.seams.map(([x, y], n) => (
                        <circle
                          key={n}
                          cx={x}
                          cy={y}
                          r={4.5 / scale}
                          fill="white"
                          strokeWidth={2 / scale}
                        />
                      ))}
                      {j.shapes[index]?.points &&
                        !closed(j.shapes[index]) &&
                        !chain?.loop &&
                        (!chain || chain.segments.length === 1) &&
                        [
                          j.shapes[index].points![0],
                          j.shapes[index].points!.at(-1)!,
                        ].map(([x, y], n) => (
                          <circle
                            key={"end" + n}
                            cx={x}
                            cy={y}
                            r={4 / scale}
                            fill={n ? "white" : "#03877d"}
                            strokeWidth={1.8 / scale}
                          />
                        ))}
                    </g>
                  )}
                  {part && !cad && (
                    <Handles
                      p={part}
                      j={j}
                      scale={scale}
                      begin={begin}
                      commit={commit}
                    />
                  )}
                  {ghost &&
                    ghost.p.ids.map((i) => (
                      <path
                        key={i}
                        pointerEvents="none"
                        d={paths[i].d}
                        transform={"translate(" + ghost.x + " " + ghost.y + ")"}
                        stroke="#007e72"
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                        fill="#00afa538"
                      />
                    ))}
                </svg>
                {faces
                  .filter(
                    (f) =>
                      !cad && j.ops[f.id] && scale * Math.sqrt(f.area) > 80,
                  )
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
                        : j.ops[f.id].type === "keep"
                          ? "残す"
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
                  : cad || tool === "trace"
                    ? paths.length + " パス"
                    : faces.length + " 領域"}
              </span>
              {zoomer(true, z2, reset2)}
            </div>
          </section>
          <section className="pane three">
            <div className="title">
              <strong>3D</strong>プレビュー
              <Hint label="3Dプレビュー">
                ドラッグで回転、ピンチで拡大縮小します。加工を確定すると深さの矢印が消えます。
              </Hint>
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
                  hover={tool ? hover : ""}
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
              <Cube cam={cam} orbit={orbit} reset={reset} />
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
          </footer>
        </article>
        <aside>
          <div className="asidehead">
            <SlidersHorizontal size={16} />
            加工ツール
            <Hint label="加工ツール">
              {tool
                ? guidance[tool]
                : "加工方法を選び、2D図面で加工する領域や線をクリックします。"}{" "}
              確定すると選択が解除され、加工一覧から再編集できます。
            </Hint>
            {op && (
              <button
                className="finish-edit"
                onClick={finishEdit}
                title="選択を解除して仕上がりを確認"
              >
                <Check size={15} />
                確定
              </button>
            )}
          </div>
          <div className="scroll">
            <div className="tools">
              <h3>ルーター</h3>
              {(["cut", "keep", "pocket", "trace", "laser"] as Kind[]).map(
                (k) => (
                  <React.Fragment key={k}>
                    {k === "laser" && <h3>レーザー</h3>}
                    <button
                      title={guidance[k]}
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
                ),
              )}
            </div>
            {!cad && (op || tool === "keep" || tool === "trace") && (
              <div className="details">
                <h2>
                  加工設定
                  <Hint label="加工設定">{guidance[op?.type || tool!]}</Hint>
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
                {tool === "trace" && !op && (
                  <div className="sides">
                    <b>刃の位置</b>
                    <div>
                      {(["inside", "center", "outside"] as const).map(
                        (side, k) => (
                          <button
                            key={side}
                            aria-pressed={sideChoice === side}
                            onClick={() => setSide(side)}
                          >
                            {["内側", "中心", "外側"][k]}
                          </button>
                        ),
                      )}
                    </div>
                  </div>
                )}
                {op?.type === "keep" ? (
                  <div className="hold">
                    <label>
                      <input
                        type="checkbox"
                        checked={!!op.tabs}
                        onChange={(e) =>
                          commit({
                            ...j,
                            ops: {
                              ...j.ops,
                              [sel]: { ...op, tabs: e.target.checked },
                            },
                          })
                        }
                      />{" "}
                      固定用タブを残す
                    </label>
                    <div className="rest">
                      外周幅<b>{bit.diameter} mm</b>
                    </div>
                    {op.tabs && (
                      <div className="rest">
                        タブ厚の目安<b>{round(Math.min(2, j.t / 3))} mm</b>
                      </div>
                    )}
                  </div>
                ) : tool === "keep" && !op ? (
                  <div className="hold">
                    <label>
                      <input
                        type="checkbox"
                        checked={hold}
                        onChange={(e) => setHold(e.target.checked)}
                      />{" "}
                      固定用タブを残す
                    </label>
                  </div>
                ) : adjustable ? (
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
                      <div className="sides">
                        <b>刃の位置</b>
                        <div>
                          {(["inside", "center", "outside"] as const).map(
                            (side, k) => (
                              <button
                                key={side}
                                aria-pressed={(op.side || "center") === side}
                                onClick={() => {
                                  if (
                                    commit({
                                      ...j,
                                      ops: { ...j.ops, [sel]: { ...op, side } },
                                    })
                                  )
                                    setSide(side);
                                }}
                              >
                                {["内側", "中心", "外側"][k]}
                              </button>
                            ),
                          )}
                        </div>
                        {!closed(j.shapes[Number(sel.slice(1)) - 1]) && (
                          <Hint label="開いた線の刃の位置">
                            開いた線では始点から終点に向かって内側が右、外側が左です。
                          </Hint>
                        )}
                      </div>
                    )}
                    {op?.type === "trace" && (
                      <div className="rest">
                        溝幅の目安<b>{grooveWidth(bit, depth).toFixed(2)} mm</b>
                      </div>
                    )}
                  </>
                ) : op?.type === "cut" ? (
                  <div className="rest">
                    貫通<b>{j.t} mm</b>
                  </div>
                ) : null}
              </div>
            )}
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

                      setCad(false);
                      pick(-1);
                      toolSet(o.type);
                      setMode("select");
                    }}
                  >
                    <span style={{ background: col[o.type] }} />
                    <strong title={o.name}>
                      {o.name || types[o.type] + " " + id}
                    </strong>
                    <div className="space" />
                    <small>
                      {o.type === "keep"
                        ? o.tabs
                          ? "タブ有"
                          : "外周"
                        : o.type === "cut"
                          ? "貫通"
                          : o.type === "laser"
                            ? "表面"
                            : o.depth.toFixed(1) + " mm"}
                    </small>
                  </button>
                  <Rename
                    label={"加工 " + id + " の名称変更"}
                    value={o.name || types[o.type] + " " + id}
                    save={(name) =>
                      commit({
                        ...j,
                        ops: { ...j.ops, [id]: { ...o, name } },
                      })
                    }
                  />
                  {ico("加工 " + id + " を削除", <Trash2 />, () => remove(id))}
                </div>
              ))}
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
                <button onClick={add}>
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
            {modal === "mcp" && current !== "main" && (
              <p>このファイルは{status}。MCP は先頭のファイルと連携します。</p>
            )}
            {modal === "mcp" && current === "main" && (
              <>
                <p>
                  プロジェクトの保存状態　<b>{status}</b>
                </p>
                <p>
                  ローカル版の MCP 接続先は http://127.0.0.1:5173/mcp
                  です。現在の図面を取得し、領域の加工方法や深さを指定できます。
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
                  右側からポケット、切り抜き、切り残し、なぞり彫り、レーザー彫刻を選びます。
                </p>
                <p>
                  <b>2　2Dで領域をクリック</b>
                  <br />
                  なぞり彫りは模様の線を直接選択します。ほかの加工は重なりも別の面です。複数の面に続けて設定できます。「確定」で矢印と選択表示を消し、加工一覧から再編集できます。2D図面上でピンチすると図面だけを拡大縮小できます。倍率を押すと全体表示に戻ります。図形を直接ドラッグして移動し、枠の四角で伸縮、丸で回転できます。ハサミにカーソルを合わせるかタップすると、2D上部に編集メニューが開きます。
                </p>
                <p>
                  <b>開いた線の結合</b>
                  <br />
                  「結合」で線を1本選ぶと、端点の近い線をたどり、つなぎ目に白い丸を表示します。結合すると、一周する線は閉じた輪郭になります。分岐点では止まります。
                </p>
                <p>
                  <b>3　3Dで深さを調整</b>
                  <br />
                  矢印を下にドラッグすると深くなります。ドラッグで回転、Shift＋ドラッグまたは右ドラッグで平行移動、2本指スクロールで回転、ピンチで拡大縮小できます。上面・斜視で視点を戻せます。
                </p>
                <p>
                  <b>図面の読み込み</b>
                  <br />
                  読み込みまたはドロップで図面を置き換えます。DXFは2D、AIはPDF互換の1枚目、CSVは
                  x,y または path_id,x,y,closed
                  形式です。実寸のまま材料中央に配置します。
                </p>
                <p>
                  経路表示は概略です。書き出しは設計用JSONで、実機用NCデータは含みません。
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
