// The settings views of memory-core, nostr and whatsapp, which the build takes from a folder. From
// ui-angular:
//   OPENCLAW_UI_PLUGIN_SETTINGS_DIR=<folder> node mock/screens.mjs all <output> \
//     --path /usage --script src/app/shared/plugin-host/testing/browser/settings.mjs
import assert from "node:assert/strict";
import { answerFixture, fixtures, tabTo, until } from "./support.mjs";

const now = Date.now();
const memoryRow = (path, snippet, score) => ({
  path,
  startLine: 2,
  endLine: 2,
  score,
  source: "memory",
  snippet,
});

async function openChannel(page, name) {
  await page
    .locator("button.channels-item, button.channels-item__detail", { hasText: name })
    .first()
    .click();
  const detail = page.locator(".channels-detail");
  await detail.waitFor();
  return detail;
}

const checks = {
  async memory({ page, gateway, open, shot }) {
    gateway.answer("doctor.memory.status", ({ probe }) => ({
      result: {
        agentId: "main",
        provider: "local",
        embedding: probe
          ? { ok: false, checked: true, error: "embedding probe failed" }
          : { ok: false, checked: false },
      },
    }));
    gateway.answer("memory.search", {
      result: {
        searchMode: "hybrid",
        results: [
          memoryRow("MEMORY.md", "The field guide has a new owner.", 0.96),
          memoryRow("memory/release/handoff.md", "The release notes are ready.", 0.88),
        ],
      },
    });
    gateway.answer("agents.workspace.get", {
      result: { file: { encoding: "utf8", content: "Introduction\nVerified record\nEnd" } },
    });
    await open("/settings/memory");
    const overview = page.locator(".memory-overview");
    await overview
      .getByRole("heading", { name: /Memory/u })
      .first()
      .waitFor();
    await shot("memory-overview");
    const probe = overview.getByRole("button", { name: "Test", exact: true });
    await tabTo(page, probe, 120);
    await page.keyboard.press("Enter");
    await overview.getByText("embedding probe failed").first().waitFor();
    await shot("memory-tested");
    const styles = () => page.locator('link[href*="/assets/plugins/memory-core/"]').count();
    assert.ok((await styles()) > 0);

    await page.locator("#memory-tab-memories").click();
    const memories = page.locator(".memory-memories");
    await memories.getByRole("searchbox").fill("handoff");
    await page.keyboard.press("Enter");
    const result = memories.locator(".memory-memories__result").nth(1).getByRole("button");
    await result.click();
    await memories.getByText("Verified record").waitFor();
    await shot("memory-search");
    await page.locator("#memory-tab-settings").click();
    await until("no style sheet", styles, (count) => count === 0);
  },

  async whatsapp({ page, gateway, open, shot }) {
    const fixture = fixtures.createWhatsAppFixture(now);
    answerFixture(gateway, fixture);
    await open("/settings/channels");
    const detail = await openChannel(page, "WhatsApp");
    const show = detail.getByRole("button", { name: "Show QR", exact: true });
    await show.waitFor();
    await shot("whatsapp");
    await show.click();
    await detail.locator('img[src^="data:image/png"]').waitFor();
    await shot("whatsapp-code");
    globalThis.__openclawBenchWhatsAppScan();
    await detail.getByText("Linked.").first().waitFor();
    await shot("whatsapp-linked");
  },

  async nostr({ page, gateway, open, shot }) {
    const writes = [];
    await page.route("**/api/channels/nostr/**", (route) => {
      const request = route.request();
      writes.push([request.method(), new URL(request.url()).pathname, request.postDataJSON().name]);
      return route.fulfill({ json: { ok: true, persisted: true } });
    });
    gateway.answer("channels.status", {
      result: {
        ts: now,
        channelOrder: ["nostr"],
        channelLabels: { nostr: "Nostr" },
        channels: {
          nostr: {
            configured: true,
            running: true,
            publicKey: "npub1examplepublickey",
            profile: { name: "Alice" },
          },
        },
        channelAccounts: {
          nostr: [{ accountId: "main/account", configured: true, running: true }],
        },
        channelDefaultAccountId: { nostr: "main/account" },
      },
    });
    await open("/settings/channels");
    const detail = await openChannel(page, "Nostr");
    await detail.getByRole("button", { name: "Edit profile", exact: true }).click();
    const name = detail.locator("#nostr-profile-name");
    await until(
      "the name",
      () => name.inputValue(),
      (value) => value === "Alice",
    );
    await name.fill("Alice Updated");
    await shot("nostr-edited");
    await detail.getByRole("button", { name: "Save and publish", exact: true }).click();
    await detail.getByText("Profile published to relays.").waitFor();
    assert.deepEqual(writes, [
      ["PUT", "/api/channels/nostr/main%2Faccount/profile", "Alice Updated"],
    ]);
  },
};

export default async function run(tools) {
  const wanted = process.env.PLUGIN_CHECK ?? "";
  const failures = [];
  for (const [name, check] of Object.entries(checks)) {
    if (!name.includes(wanted)) continue;
    tools.gateway.reset();
    try {
      await check(tools);
      console.log(`ok   ${tools.width} ${tools.mode}: ${name}`);
    } catch (error) {
      console.log(`FAIL ${tools.width} ${tools.mode}: ${name}\n     ${error.message}`);
      await tools.shot(`failed-${name}`);
      failures.push(name);
    }
  }
  assert.deepEqual(failures, []);
}
