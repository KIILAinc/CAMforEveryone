import { useState, useRef, useEffect } from "react";
import { type Job, sample, validate } from "../lib/cam";
export function useProject() {
  const [job, set] = useState(sample),
    [status, statusSet] = useState("読込中"),
    [remote, setRemote] = useState(0);
  const ref = useRef({
    rev: -1,
    local: sample,
    pending: false,
    writing: false,
    reading: false,
    conflict: false,
    draft: false,
  });
  const active = ref.current;
  function edit(j: Job, draft = false) {
    active.local = j;
    active.draft = draft;
    set(j);
    if (!draft) {
      active.pending = true;
      if (!active.conflict) statusSet(active.rev < 0 ? "端末に保存" : "保存中");
      try {
        localStorage.setItem("kiila-draft", JSON.stringify(j));
      } catch {}
    }
  }
  useEffect(() => {
    let dead = false;
    async function read() {
      if (
        active.reading ||
        active.writing ||
        active.draft ||
        active.conflict ||
        document.hidden ||
        (active.pending && active.rev >= 0)
      )
        return;
      active.reading = true;
      try {
        const r = await fetch("/api/job", { cache: "no-store" });
        if (!r.ok) throw Error();
        const { revision, job } = (await r.json()) as {
          revision: number;
          job: Job;
        };
        if (dead || active.draft || active.writing) return;
        if (active.pending) {
          if (active.rev < 0 && revision > 0) {
            active.conflict = true;
            statusSet("更新の競合");
          } else if (active.rev < 0) active.rev = revision;
          return;
        }
        if (active.rev !== revision) {
          validate(job);
          active.rev = revision;
          active.local = job;
          set(job);
          setRemote((v) => v + 1);
        }
        statusSet("同期済み");
      } catch {
        if (dead) return;
        if (active.rev < 0 && !active.pending) {
          try {
            const j = JSON.parse(localStorage.getItem("kiila-draft") || "null");
            if (j) {
              validate(j);
              set(j);
              active.local = j;
            }
          } catch {}
          statusSet("端末に保存");
        } else statusSet("オフライン");
      } finally {
        active.reading = false;
      }
    }
    async function write() {
      if (
        active.rev < 0 ||
        active.writing ||
        active.conflict ||
        !active.pending ||
        active.draft
      )
        return;
      active.writing = true;
      const sent = active.local;
      try {
        const r = await fetch("/api/job", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ revision: active.rev, job: sent }),
        });
        if (r.status === 409) {
          active.conflict = true;
          statusSet("更新の競合");
          return;
        }
        if (!r.ok) throw Error();
        active.rev = ((await r.json()) as { revision: number }).revision;
        if (sent === active.local) {
          active.pending = false;
          statusSet("同期済み");
        }
      } catch {
        statusSet("未同期");
      } finally {
        active.writing = false;
      }
    }
    if (typeof location !== "undefined" && location.protocol === "file:") {
      try {
        const j = JSON.parse(localStorage.getItem("kiila-draft") || "null");
        if (j) {
          validate(j);
          set(j);
          active.local = j;
          setRemote((v) => v + 1);
        }
      } catch {}
      statusSet("端末に保存");
      return;
    }
    read();
    let a = setInterval(read, 3200),
      b = setInterval(write, 450);
    window.addEventListener("focus", read);
    return () => {
      dead = true;
      clearInterval(a);
      clearInterval(b);
      window.removeEventListener("focus", read);
    };
  }, [active]);
  return { job, edit, status, remote };
}
