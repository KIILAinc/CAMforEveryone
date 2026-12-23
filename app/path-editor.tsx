import { Hint } from "./controls";
import React, { useEffect, useRef, useState } from "react";
import { Scissors, Combine, Copy, X } from "lucide-react";
import type { Chain } from "../lib/join";
import { closed } from "../lib/cad";
import type { Shape } from "../lib/cam";

function ExtendIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      stroke="currentColor"
      strokeWidth="2"
      fill="none"
      aria-hidden="true"
    >
      <path d="M2 18L11 12" />
      <path d="M11 12L22 5" strokeDasharray="3 2" />
      <circle cx="11" cy="12" r="2" fill="white" />
    </svg>
  );
}
const commands = [
  ["結合", Combine],
  ["トリム", Scissors],
  ["延長", ExtendIcon],
  ["オフセット", Copy],
] as const;
export type Command = (typeof commands)[number][0];

// Cross the space between the scissors and the 2D pane without losing the menu.
export function usePathMenu() {
  const [peeking, setPeeking] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancel = () => clearTimeout(timer.current);
  useEffect(() => () => clearTimeout(timer.current), []);
  function enter(e: React.PointerEvent) {
    if (e.pointerType === "touch" || e.buttons) return;
    cancel();
    setPeeking(true);
  }
  function leave() {
    cancel();
    timer.current = setTimeout(() => setPeeking(false), 450);
  }
  function dismiss() {
    cancel();
    setPeeking(false);
  }
  return { peeking, enter, leave, dismiss };
}
type Props = {
  cmd: Command | null;
  choose: (cmd: Command) => void;
  close: () => void;
  selected?: Shape;
  chain: Chain | null;
  tolerance: string;
  setTolerance: (s: string) => void;
  apply: (cmd: string, d?: number) => void;
  join: () => void;
};
export function PathEditor({
  cmd,
  choose,
  close,
  selected,
  chain,
  tolerance,
  setTolerance,
  apply,
  join,
}: Props) {
  const [distance, dist] = useState("5"),
    [start, setStart] = useState(false),
    [inner, setInner] = useState(false);
  const open = selected && !closed(selected);
  const count = chain?.segments.length || 0;
  const canJoin = count > 1 || chain?.loop;
  const extend = cmd === "延長";
  const help = !cmd
    ? ""
    : cmd === "トリム"
      ? "交点まで切り取る区間をクリック"
      : !selected
        ? cmd === "オフセット"
          ? "基準になる線をクリック"
          : "開いた線を1本クリック"
        : !open && cmd !== "オフセット"
          ? "閉じた輪郭です。開いた線を選択してください。"
          : cmd === "結合"
            ? !chain
              ? "許容差は0〜5 mmです。"
              : chain.branch
                ? "分岐点では結合を止めます。"
                : canJoin
                  ? chain.loop
                    ? "白い丸でつなぎ、閉じた輪郭にします。"
                    : "白い丸でつなぎ、1本のパスにします。"
                  : "許容差内に他の端点がありません。"
            : extend
              ? "塗りつぶした丸が始点、白い丸が終点です。"
              : "元の線を残して平行な線を作ります。";
  const showControls =
    selected && (cmd === "オフセット" || ((extend || cmd === "結合") && open));
  return (
    <div className="path-strip">
      <div className="path-commands" role="group" aria-label="編集方法">
        {commands.map(([label, Icon]) => (
          <button
            type="button"
            key={label}
            title={cmd === label ? help : label}
            aria-label={label}
            aria-pressed={cmd === label}
            onClick={() => choose(label)}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
        {cmd && <Hint label={cmd}>{help}</Hint>}
        <button
          className="dismiss-path"
          type="button"
          onClick={close}
          title="パス編集を閉じる"
          aria-label="パス編集を閉じる"
        >
          <X size={15} />
        </button>
      </div>
      {cmd && (showControls || (selected && cmd !== "トリム")) && (
        <div
          className="path-options"
          key={cmd}
          role="group"
          aria-label={cmd + "の設定"}
        >
          {!showControls ? (
            <span role="status">{help}</span>
          ) : cmd === "結合" ? (
            <>
              <label title="結合する端点どうしの最大距離">
                許容差{" "}
                <span className="path-value">
                  <input
                    type="number"
                    min="0"
                    max="5"
                    step=".01"
                    value={tolerance}
                    onChange={(e) => setTolerance(e.target.value)}
                    aria-label="端点の許容差"
                  />
                  mm
                </span>
              </label>
              {open &&
              !canJoin &&
              chain &&
              !chain.branch &&
              selected.points!.length > 2 ? (
                <button className="apply-path" onClick={() => apply("閉じる")}>
                  直線で閉じる
                </button>
              ) : (
                <button
                  className="apply-path"
                  title={help}
                  disabled={!canJoin}
                  onClick={join}
                >
                  {count > 1 ? count + " 本を結合" : "パスを結合"}
                </button>
              )}
              {(!canJoin || chain?.branch) && (
                <span className="path-note" role="status">
                  {help}
                </span>
              )}
            </>
          ) : (
            <>
              <div className="path-sides">
                {(extend
                  ? ["始点", "終点"]
                  : open
                    ? ["右側", "左側"]
                    : ["内側", "外側"]
                ).map((label, i) => (
                  <button
                    key={label}
                    title={help}
                    aria-pressed={(extend ? start : inner) === (i === 0)}
                    onClick={() =>
                      extend ? setStart(i === 0) : setInner(i === 0)
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label title="距離">
                <span className="path-value">
                  <input
                    type="number"
                    min=".01"
                    max="5000"
                    step=".01"
                    value={distance}
                    onChange={(e) => dist(e.target.value)}
                    aria-label="編集距離"
                  />
                  mm
                </span>
              </label>
              <button
                className="apply-path"
                disabled={!(+distance >= 0.01 && +distance <= 5000)}
                onClick={() =>
                  apply(
                    extend ? (start ? "始点" : "終点") : "オフセット",
                    Number(distance) * (!extend && inner ? -1 : 1),
                  )
                }
              >
                適用
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
