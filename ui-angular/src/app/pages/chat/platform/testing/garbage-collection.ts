/**
 * Test support only: substitute for ui/src/test-helpers/garbage-collection.ts. Test bundles
 * replace imports of Node built-ins with empty modules, so the inspector is loaded at run time.
 */
interface InspectorSession {
  connect(): void;
  disconnect(): void;
  post(method: "HeapProfiler.collectGarbage"): Promise<unknown>;
}

declare const process: {
  getBuiltinModule(id: "node:inspector/promises"): { Session: new () => InspectorSession };
  getBuiltinModule(id: "node:timers/promises"): { setImmediate(): Promise<void> };
};

export async function collectGarbageForTest(): Promise<void> {
  const { setImmediate } = process.getBuiltinModule("node:timers/promises");
  const { Session } = process.getBuiltinModule("node:inspector/promises");
  await setImmediate();
  const session = new Session();
  session.connect();
  try {
    await session.post("HeapProfiler.collectGarbage");
  } finally {
    await setImmediate();
    session.disconnect();
  }
}
