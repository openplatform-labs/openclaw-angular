/**
 * Substitute for packages/gateway-protocol/src/schema/sessions-patch.ts. At run time ui/src reads
 * only this number from it. The schemas beside it would bring typebox into the first load, 225 kB.
 * sessions-patch.test.mjs compares the number with the original.
 */
export const SESSIONS_PATCH_MANY_MAX_TARGETS = 100;
