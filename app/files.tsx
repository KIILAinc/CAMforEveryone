import React, { useState, useEffect, useRef } from "react";
import { Plus, X, Pencil } from "lucide-react";
import { sample, validate, type Job } from "../lib/cam";
import { useProject } from "./sync";

type Doc = { id: string; job: Job };
type Session = { docs: Doc[]; current: string };
const key = "kiila-files-v1";
export function useFiles() {
  const main = useProject();
  const [state, set] = useState<Session>({ docs: [], current: "main" });
  const [ready, init] = useState(false),
    [error, warn] = useState(false);
  const { current, docs } = state;
  const active = useRef<HTMLDivElement>(null);
  useEffect(() => {
    try {
      const data = JSON.parse(localStorage.getItem(key) || "null");
      if (data) {
        for (const doc of data.docs) validate(doc.job);
        set(data);
      }
    } catch {
      warn(true);
    }
    init(true);
  }, []);
  useEffect(() => {
    if (!ready || error) return;
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      warn(true);
    }
  }, [ready, state, error]);
  useEffect(() => {
    active.current?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [current]);
  const all = [{ id: "main", job: main.job }, ...docs];
  const local = docs.find((d) => d.id === current);
  function add() {
    let n = 1;
    while (all.some((d) => d.job.name === "新規プレート " + n)) n++;
    const id = crypto.randomUUID();
    set((s) => ({
      current: id,
      docs: [
        ...s.docs,
        {
          id,
          job: { ...sample, name: "新規プレート " + n, shapes: [], ops: {} },
        },
      ],
    }));
  }
  function edit(job: Job, draft = false) {
    if (!local) return main.edit(job, draft);
    set((s) => ({
      ...s,
      docs: s.docs.map((d) => (d.id === current ? { ...d, job } : d)),
    }));
  }
  function close(id: string, i: number) {
    if (
      !confirm(
        "「" +
          all[i].job.name +
          "」を閉じて端末の下書きを削除しますか？ 必要な場合は先に書き出してください。",
      )
    )
      return;
    set((s) => ({
      docs: s.docs.filter((d) => d.id !== id),
      current: s.current === id ? all[i - 1].id : s.current,
    }));
  }
  const bar = (
    <div className="filebar">
      <div className="filetabs">
        {all.map(({ id, job }, i) => (
          <div
            key={id}
            ref={current === id ? active : null}
            className={current === id ? "selected" : ""}
          >
            <button
              aria-pressed={current === id}
              title={job.name}
              onClick={() => set((s) => ({ ...s, current: id }))}
            >
              <b>{i ? "CAM" : "MCP"}</b>
              <span>{job.name}</span>
            </button>
            {i > 0 && (
              <button
                aria-label={job.name + " を閉じる"}
                onClick={() => close(id, i)}
              >
                <X size={15} />
              </button>
            )}
          </div>
        ))}
      </div>
      <button
        title="加工ファイルを追加"
        aria-label="加工ファイルを追加"
        onClick={add}
      >
        <Plus size={19} />
      </button>
      {error && <small>端末に保存できません。JSONを書き出してください。</small>}
    </div>
  );
  return {
    bar,
    add,
    current,
    edit,
    job: local?.job ?? main.job,
    remote: local ? 0 : main.remote,
    status: local ? (error ? "未保存" : "端末に保存") : main.status,
  };
}

export function Rename({
  value,
  label,
  save,
}: {
  value: string;
  label: string;
  save: (name: string) => void;
}) {
  const [editing, start] = useState(false);
  const cancel = useRef(false);
  return editing ? (
    <input
      className="rename"
      autoFocus
      aria-label={label}
      defaultValue={value}
      maxLength={50}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => {
        if (e.key === "Escape" || e.key === "Enter") {
          cancel.current = e.key === "Escape";
          e.currentTarget.blur();
        }
      }}
      onBlur={(e) => {
        const name = e.target.value.trim();
        if (!cancel.current && name && name !== value) save(name);
        start(false);
      }}
    />
  ) : (
    <button
      className="icon"
      aria-label={label}
      title={label}
      onClick={() => {
        cancel.current = false;
        start(true);
      }}
    >
      <Pencil size={15} />
    </button>
  );
}
