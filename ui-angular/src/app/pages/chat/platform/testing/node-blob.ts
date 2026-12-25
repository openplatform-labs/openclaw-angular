declare const process: { getBuiltinModule(id: "node:buffer"): { Blob: typeof Blob } };

/**
 * Test support only: Node's Blob. The one of jsdom cannot be stored in fake-indexeddb, and Vitest
 * cannot make an object URL for it.
 */
export const { Blob: NodeBlob } = process.getBuiltinModule("node:buffer");
