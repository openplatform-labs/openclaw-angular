import { setAvatarGatewayOrigin } from "@ui/lib/identity-avatar-context.ts";
import { onTestFinished, vi } from "vitest";

/** Test support only: a gateway that answers every request for a picture as the test says. */
export function serveAvatarPictures(
  answer: (url: string) => Promise<Response> = async () => png(),
) {
  let count = 0;
  const fetchPicture = vi.fn(async (url: string) => answer(url));
  vi.stubGlobal("fetch", fetchPicture);
  const revoke = vi.fn<(url: string) => void>();
  Object.assign(URL, {
    createObjectURL: () => `blob:picture-${(count += 1)}`,
    revokeObjectURL: revoke,
  });
  setAvatarGatewayOrigin("https://gateway.example.test", ["avatar-token"]);
  onTestFinished(() => {
    setAvatarGatewayOrigin(null);
    vi.unstubAllGlobals();
    Reflect.deleteProperty(URL, "createObjectURL");
    Reflect.deleteProperty(URL, "revokeObjectURL");
  });
  return {
    fetchPicture,
    revoke,
    changeToken: (token: string) => setAvatarGatewayOrigin("https://gateway.example.test", [token]),
  };
}

export const png = () =>
  new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } });
