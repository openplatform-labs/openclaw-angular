import "fake-indexeddb/auto";
import { formatEd25519PublicKey } from "@openclaw/openclaw-id-protocol";
import { ensureOwnerDeviceSigner } from "@ui/lib/openclaw-id/device-key.ts";

/** Test support only: makes this browser an owner device of the claw, and gives its public key. */
export async function ownerDeviceKey(clawId: string): Promise<string> {
  return formatEd25519PublicKey((await ensureOwnerDeviceSigner(clawId)).publicKey);
}
