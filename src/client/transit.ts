let worker: Worker | undefined,
  seq = 0;
const pending = new Map<
  number,
  { resolve: (v: any) => void; reject: (e: Error) => void }
>();
export function transit(k: string, b: unknown): Promise<any> {
  if (!worker) {
    worker = new Worker(new URL("./transit.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = ({ data: { id, value, error } }) => {
      const task = pending.get(id);
      pending.delete(id);
      if (error) task?.reject(Error(error));
      else task?.resolve(value);
    };
    worker.onerror = () => {
      for (const task of pending.values())
        task.reject(Error("Could not load planner. Refresh and retry."));
      pending.clear();
      worker?.terminate();
      worker = undefined;
    };
  }
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    worker!.postMessage({ id, k, b });
  });
}
