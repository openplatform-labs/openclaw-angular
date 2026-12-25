/**
 * ui/src/app/link-reader-catalog.test.ts, on a scripted connection: the original one replaces the
 * class of the client.
 */
import { availableLinkReaders } from "@ui/app/link-reader-routing.ts";
import { startApp } from "../../core/bootstrap/testing/startup-app";
import { ITEM_READER, readerCapabilities } from "./testing/reader-fixture";

it.each([
  ["sessionScoped", false, true],
  ["sessionScoped", true, false],
  ["progressive", false, true],
  ["progressive", true, false],
] as const)(
  "publishes %s changes from %s to %s on the existing connection",
  async (flag, before, after) => {
    let value: boolean = before;
    const { connect, context, socket } = startApp("/usage", {
      auth: { role: "operator", scopes: ["operator.read"] },
      handlers: {
        "plugins.uiDescriptors": () => ({
          ...readerCapabilities,
          controlUiLinkReaders: [
            { ...ITEM_READER, linkReader: { ...ITEM_READER.linkReader, [flag]: value } },
          ],
        }),
      },
    });
    const published = () => availableLinkReaders(context.gateway.snapshot)[0]?.linkReader[flag];
    const change = async (next: boolean) => {
      value = next;
      socket.current().emit("plugins.controlUi.changed", { revision: String(next) });
      await vi.waitFor(() => expect(published()).toBe(next));
    };
    await connect();
    await change(before);
    const { client, hello } = context.gateway.snapshot;
    await change(after);
    expect(context.gateway.snapshot.client).toBe(client);
    expect(context.gateway.snapshot.hello).toBe(hello);
  },
);
