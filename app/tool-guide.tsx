import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, MousePointer2 } from "lucide-react";
import { types, type Op } from "../lib/cam";

type Kind = Op["type"];
const steps: Record<Kind, [string, string, string]> = {
  cut: ["面を選択", "貫通穴", "深さは板厚に合わせて自動設定されます。"],
  keep: [
    "残す面を選択",
    "部材を切り出す",
    "固定用タブで部材を板につなげます。",
  ],
  pocket: ["面を選択", "底のあるくぼみ", "深さを数値か3Dの矢印で調整します。"],
  trace: ["線を選択", "線に沿った溝", "刃の位置と溝の深さを設定します。"],
  laser: ["面を選択", "表面に彫刻", "紫色の範囲が彫刻されます。"],
};

// Project a square stock and its machined faces into one isometric view.
function Result({ kind, color: c }: { kind: Kind; color: string }) {
  const clip = useId(),
    grain = useId();
  const keep = kind === "keep",
    laser = kind === "laser",
    trace = kind === "trace";
  const height = 12,
    depth = kind === "pocket" ? 7 : trace ? 3 : height;
  const opening = keep ? 0.69 : 0.56;
  const project = (x: number, y: number, z = 0) => [
    56 + (x - y) * 25.5,
    33 + (x + y) * 13.5 + z,
  ];
  function face(w: number, h = w, z = 0) {
    return [
      project(-w, -h, z),
      project(w, -h, z),
      project(w, h, z),
      project(-w, h, z),
    ];
  }
  const ring = (v: number[][]) => "M" + v.join("L") + "Z";
  function walls(f: number[][], start: number, d: number, colors: string[]) {
    return colors.map((color, i) => {
      const a = f[(start + i) % 4],
        b = f[(start + i + 1) % 4];
      return (
        <path
          key={i}
          d={ring([a, b, [b[0], b[1] + d], [a[0], a[1] + d]])}
          fill={color}
        />
      );
    });
  }
  const stock = face(1),
    hole = trace ? face(0.095, 0.72) : face(opening);
  const part = face(0.55, 0.55, -34);
  return (
    <svg
      viewBox={keep ? "-10 -20 132 100" : "0 0 112 80"}
      strokeLinejoin="round"
      strokeWidth=".85"
      stroke="#9e744a"
    >
      <defs>
        <clipPath id={clip}>
          <path d={ring(hole)} />
        </clipPath>
        <linearGradient id={grain} x2="0.3" y2="1">
          <stop stopColor="#fff0d9" />
          <stop offset="1" stopColor="#edc893" />
        </linearGradient>
      </defs>
      <path d={ring(face(1, 1, 16))} fill="#20384114" stroke="none" />
      {walls(stock, 1, height, ["#c3935f", "#dab17c"])}
      <path d={ring(stock)} fill={"url(#" + grain + ")"} />
      {laser ? (
        <g stroke={c}>
          <path d={ring(hole)} fill="#bc94cf" />
          {Array.from({ length: 10 }, (_, i) => {
            const y = (i - 4.5) * 0.11;
            return (
              <path
                key={i}
                d={"M" + project(-opening, y) + "L" + project(opening, y)}
              />
            );
          })}
        </g>
      ) : (
        <>
          <g clipPath={"url(#" + clip + ")"}>
            <path
              d={ring(hole)}
              fill={
                kind === "pocket" ? "#83d6c9" : trace ? "#78adf2" : "#f4f8f9"
              }
              stroke="none"
            />
            {walls(
              hole,
              3,
              depth,
              trace ? ["#245288", "#376fa5"] : ["#9e7249", "#ba8c5e"],
            )}
          </g>
          <path d={ring(hole)} fill="none" stroke={c} strokeWidth="1.4" />
          {keep && (
            <g stroke={c}>
              {[1, 3].map((i) => (
                <path
                  key={i}
                  d={"M" + part[i][0] + "," + (part[i][1] + height) + "V33"}
                  strokeDasharray="2 2"
                  fill="none"
                />
              ))}
              {walls(part, 1, height, ["#4387aa", "#79b9d8"])}
              <path d={ring(part)} fill="#bce4f3" strokeWidth="1.4" />
            </g>
          )}
        </>
      )}
    </svg>
  );
}
function Diagram({ kind, color: c }: { kind: Kind; color: string }) {
  const trace = kind === "trace";
  return (
    <div className="guide-figures" aria-hidden="true">
      <svg viewBox="0 0 112 80" fill="none" strokeLinejoin="round">
        <rect
          x="21"
          y="5"
          width="70"
          height="70"
          rx="4"
          stroke="#bdcdd1"
          fill="#fff"
        />
        {trace ? (
          <path
            d="M56 15V65"
            stroke={c}
            strokeWidth="3"
            strokeLinecap="round"
          />
        ) : (
          <rect
            x="36"
            y="20"
            width="40"
            height="40"
            stroke={c}
            strokeWidth="2"
            fill={c}
            fillOpacity=".18"
          />
        )}

        <MousePointer2
          x="53"
          y="37"
          width="24"
          height="24"
          fill="#213c46"
          stroke="white"
          strokeWidth={1.5}
        />
      </svg>
      <ArrowRight size={18} color="#84979f" />
      <Result kind={kind} color={c} />
    </div>
  );
}

export function MachiningTool({
  kind,
  color,
  active,
  choose,
  children,
}: {
  kind: Kind;
  color: string;
  active: boolean;
  choose: () => void;
  children: React.ReactNode;
}) {
  const id = useId(),
    timer = useRef<number | undefined>(undefined);
  const [pos, set] = useState<React.CSSProperties | null>(null);
  function hide() {
    window.clearTimeout(timer.current);
    set(null);
  }
  function show(el: HTMLButtonElement, delay = 240) {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const r = el.getBoundingClientRect(),
        w = Math.min(292, innerWidth - 20);
      const beside = r.left > w + 18 || innerWidth - r.right > w + 18;
      const left = beside
        ? r.left > w + 18
          ? r.left - w - 10
          : r.right + 10
        : Math.max(
            10,
            Math.min(innerWidth - w - 10, r.left + r.width / 2 - w / 2),
          );
      const y = beside
        ? Math.max(10, Math.min(innerHeight - 225, r.top - 75))
        : r.top > innerHeight / 2
          ? null
          : r.bottom + 8;
      set({
        width: w,
        left,
        ...(y === null ? { bottom: innerHeight - r.top + 8 } : { top: y }),
      });
    }, delay);
  }
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && pos) {
        e.stopPropagation();
        hide();
      }
    };
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    window.addEventListener("keydown", escape, true);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
      window.removeEventListener("keydown", escape, true);
    };
  }, [pos]);
  const [target, result, hint] = steps[kind];
  return (
    <>
      <button
        aria-pressed={active}
        aria-describedby={pos ? id : undefined}
        className={"tool " + (active ? "chosen" : "")}
        onPointerEnter={(e) => {
          if (e.pointerType !== "touch") show(e.currentTarget);
        }}
        onPointerLeave={hide}
        onPointerDown={hide}
        onBlur={hide}
        onFocus={(e) => {
          if (e.currentTarget.matches(":focus-visible"))
            show(e.currentTarget, 0);
        }}
        onClick={() => {
          hide();
          choose();
        }}
      >
        {children}
      </button>
      {pos &&
        createPortal(
          <div className="tool-guide" role="tooltip" id={id} style={pos}>
            <strong>
              <i style={{ background: color }} />
              {types[kind]}
            </strong>
            <Diagram kind={kind} color={color} />
            <div className="guide-labels">
              <span>{target}</span>
              <span>{result}</span>
            </div>
            <p>{hint}</p>
          </div>,
          document.body,
        )}
    </>
  );
}
