/** Fixtures of the ui/src tests. They have no generated declarations. */
declare module "@ui/pages/channels/pairing.test-support.ts" {
  import type { ChannelsPairingListResult } from "@ui/api/types.ts";
  export const pairingAccount: ChannelsPairingListResult["accounts"][number];
  export const pairingRequest: ChannelsPairingListResult["requests"][number];
  export function pairingSnapshot(
    overrides?: Partial<ChannelsPairingListResult>,
  ): ChannelsPairingListResult;
  export function emptyPairingSnapshot(): ChannelsPairingListResult;
}
