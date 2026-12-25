import { all, mountPart, text, texts } from "../testing/mount-part";
import { ProviderQuota } from "./provider-quota";

it("shows the plans of the providers, and why some are missing", async () => {
  const { root, set } = await mountPart(ProviderQuota, { providers: [] });
  expect(root.textContent.trim()).toBe("");
  await set({ unavailable: true });
  expect(all(root, "app-inline-alert")).toHaveLength(1);
  const unavailable = text(root, "app-inline-alert");

  await set({
    stalled: true,
    providers: [
      { provider: "openai", displayName: "OpenAI", plan: "Plus", windows: [] },
      { provider: "anthropic", displayName: "Anthropic", windows: [] },
    ],
  });
  expect(texts(root, ".provider-usage-card__name")).toEqual(["OpenAI", "Anthropic"]);
  expect(texts(root, ".provider-usage-plan")).toEqual(["Plus"]);
  expect(text(root, ".settings-count")).toBe("2");
  expect(all(root, "app-inline-alert")).toHaveLength(1);
  expect(text(root, "app-inline-alert")).not.toBe(unavailable);
});
