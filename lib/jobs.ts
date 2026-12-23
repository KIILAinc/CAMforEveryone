import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { sample, validate, type Job } from "./cam";

let local: DatabaseSync | undefined;
function storage() {
  if (!local) {
    const testing = process.env.CAM_STORAGE === "memory";
    if (!testing) mkdirSync(".local", { recursive: true });
    local = new DatabaseSync(testing ? ":memory:" : ".local/cam.sqlite");
    local.exec(
      "CREATE TABLE IF NOT EXISTS projects (owner TEXT PRIMARY KEY, revision INTEGER NOT NULL, data TEXT NOT NULL)",
    );
  }
  return local;
}

export async function loadJob(_req: Request) {
  const owner = "local";
  const row = storage()
    .prepare("SELECT revision,data FROM projects WHERE owner=?")
    .get(owner);
  return {
    owner,
    revision: row ? Number(row.revision) : 0,
    job: row ? (JSON.parse(String(row.data)) as Job) : structuredClone(sample),
  };
}

export async function saveJob(owner: string, revision: number, job: Job) {
  validate(job);
  const updated = storage()
    .prepare(
      "INSERT INTO projects VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET revision=excluded.revision,data=excluded.data WHERE projects.revision=?",
    )
    .run(owner, revision + 1, JSON.stringify(job), revision);
  if (!updated.changes)
    throw Error("別の更新があります。再読み込みしてください。");
  return revision + 1;
}
