import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import { bitNames, type Bit, type Job, defaultBit, round } from "../lib/cam";
export function Field({
  value,
  label,
  change,
  unit = "mm",
  min = 0.1,
  max = 5000,
  step = 0.1,
}: {
  value: number;
  label: string;
  change: (n: number) => void;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
}) {
  const [draft, set] = useState<string | null>(null);
  const invalid =
    draft !== null &&
    (draft === "" ||
      +draft < min ||
      +draft > max ||
      (step === 1 && !Number.isInteger(+draft)));
  return (
    <label className="field">
      <span>{label}</span>
      <span className="fieldbox">
        <input
          type="number"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          aria-invalid={invalid}
          value={draft ?? value}
          onFocus={(e) => e.target.select()}
          onChange={(e) => set(e.target.value)}
          onBlur={() => {
            if (draft !== null && !invalid && round(+draft) !== value)
              change(round(+draft));
            set(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              set(null);
              e.currentTarget.value = String(value);
            }
          }}
        />
        <small>{unit}</small>
      </span>
    </label>
  );
}
export function stock(job: Job, key: "w" | "h" | "t", value: number): Job {
  const ops = { ...job.ops };
  if (key === "t")
    for (const [id, op] of Object.entries(ops))
      if (op.type === "cut" || op.type === "keep")
        ops[id] = { ...op, depth: value };
  return { ...job, [key]: value, ops };
}
export function Bits({
  job,
  commit,
}: {
  job: Job;
  commit: (a: Job) => boolean;
}) {
  const bit = job.bit || defaultBit;
  const set = (a: Partial<Bit>) => commit({ ...job, bit: { ...bit, ...a } });
  const field = (
    key: Exclude<keyof Bit, "kind">,
    label: string,
    unit: string,
    min: number,
    max: number,
    step = 0.1,
  ) => (
    <Field
      label={label}
      unit={unit}
      value={bit[key]}
      min={min}
      max={max}
      step={step}
      change={(v) => set({ [key]: v })}
    />
  );
  return (
    <details className="bits">
      <summary>
        <svg
          width="22"
          height="33"
          viewBox="0 0 22 33"
          fill="none"
          stroke="#425863"
          strokeWidth="1.4"
          strokeLinejoin="round"
        >
          <path fill="#d5dfe3" d="M6 2H16V16H6Z" />
          <path
            fill="#e0f3ef"
            d={
              bit.kind === "flat"
                ? "M5 16H17V30H5Z"
                : bit.kind === "v"
                  ? "M4 16H18L11 31Z"
                  : "M5 16H17V25A6 6 0 0 1 5 25Z"
            }
          />
          <path
            d={
              bit.kind === "v"
                ? "M14 16L8 24"
                : "M11 16L5 23M17 17L6 29M17 24L12 30"
            }
          />
        </svg>
        <span>
          ビット設定
          <small>
            {bitNames[bit.kind]}　⌀{bit.diameter} mm
          </small>
        </span>
        <ChevronDown size={17} />
      </summary>
      <div className="bitbody">
        <div className="kinds">
          {(Object.keys(bitNames) as Bit["kind"][]).map((k) => (
            <button
              key={k}
              aria-pressed={k === bit.kind}
              onClick={() => set({ kind: k })}
            >
              {bitNames[k]}
            </button>
          ))}
        </div>
        {field("diameter", "刃径", "mm", 0.1, 100)}
        {bit.kind === "v" && field("angle", "先端角", "°", 1, 179)}
        {field("flutes", "刃数", "枚", 1, 12, 1)}
        {field("step", "1回の切込み", "mm", 0.1, 100)}
        {field("feed", "送り速度", "mm/min", 1, 100000, 1)}
        {field("rpm", "回転数", "rpm", 1, 100000, 1)}
        <small>ルーター共通の設定です。初期値はプレビュー用の例です。</small>
      </div>
    </details>
  );
}
