/**
 * Rewrites ui/src/components/config-form.browser.test.ts for the controls of the settings kit. The
 * original looks for native lists and toggles, and for the help before anyone opens it. What needs
 * a layout is checked in a real browser.
 */
import { i18n } from "@ui/i18n/index.ts";
import { configHintTranslationKey } from "@ui/i18n/lib/config-hint-translation.ts";
import { analyzeConfigSchema } from "@ui/components/config-form.analyze.ts";
import type { ConfigFormProps, JsonSchema } from "@ui/components/config-form.shared.ts";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { waitForSolid as waitForRender } from "../content/testing/solid-settle";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { userEvent } from "./testing/browser-input";
import {
  expectElement,
  renderAnalyzedFormFixture,
  renderConfigFormFixture,
} from "./testing/config-form-fixtures";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

function object(
  properties: Record<string, JsonSchema>,
  metadata: Partial<JsonSchema> = {},
): JsonSchema {
  return { type: "object", properties, ...metadata };
}
function analyze(properties: Record<string, JsonSchema>) {
  return analyzeConfigSchema(object(properties));
}

/** The kit keeps the heading and the description of a section empty when there is none. */
const HEADING = "h2.settings-section__heading";

const rootAnalysis = analyze({
  gateway: object({ auth: object({ token: { type: "string" } }) }),
  allowFrom: { type: "array", items: { type: "string" } },
});
let container: HTMLDivElement;
let onPatch: ReturnType<typeof vi.fn<ConfigFormProps["onPatch"]>>;
beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  onTestFinished(() => container.remove());
  onPatch = vi.fn();
});

function query<T extends Element>(
  selector: string,
  elementType: new () => T,
  root: Element = container,
): T {
  const element = expectElement(root.querySelector(selector), selector);
  if (!(element instanceof elementType)) {
    throw new Error(`unexpected element type for ${selector}`);
  }
  return element;
}
function all<T extends Element = HTMLElement>(selector: string): T[] {
  return Array.from(container.querySelectorAll<T>(selector));
}
function texts(selector: string) {
  return all(selector).map((node) => node.textContent?.trim());
}
function inputWithValue(value: string, selector = "input.settings-input") {
  return expectElement(
    all<HTMLInputElement>(selector).find((input) => input.value === value),
    value,
  );
}
function renderForm(
  analysis: ReturnType<typeof analyzeConfigSchema>,
  props: Partial<Parameters<typeof renderAnalyzedFormFixture>[2]> = {},
) {
  renderAnalyzedFormFixture(container, analysis, { value: {}, onPatch, ...props });
}
function renderRaw(props: Partial<ConfigFormProps> & Pick<ConfigFormProps, "schema">) {
  renderConfigFormFixture(container, {
    uiHints: {},
    value: {},
    onPatch,
    showAdvanced: true,
    onShowAdvanced: () => {},
    ...props,
  });
}
function edit(input: HTMLInputElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}
function choose(select: HTMLElementTagNameMap["cds-select"], choice: string) {
  const entries = [...select.querySelectorAll("cds-select-item")];
  const { value } = entries.find((entry) => entry.dataset["value"] === choice)!;
  select.value = value;
  select.dispatchEvent(new CustomEvent("cds-select-selected", { detail: { value } }));
}
async function openSectionHelp() {
  query(".settings-section__help-button", HTMLButtonElement).click();
  return await waitForRender(() => query(".settings-section__help-popover", HTMLElement));
}

afterEach(() => i18n.setLocale("en"));

describe("config form renderer", () => {
  it("drops a heading that repeats a name already on screen and keeps its description and help", async () => {
    const analysis = analyze({
      gateway: object({ enabled: { type: "boolean" } }, { description: "Gateway help" }),
    });
    renderForm(analysis, {
      activeSection: "gateway",
      repeatedHeadings: ["gateway"],
      uiHints: { gateway: { docsUrl: "https://docs.openclaw.ai/gateway" } },
    });
    await waitForRender(() => expect(texts(".settings-section__desc")).toHaveLength(1));
    expect(container.querySelector(`${HEADING}:not(:empty)`)).toBeNull();
    expect(container.querySelector("section.settings-section")?.getAttribute("aria-label")).toBe(
      "Gateway",
    );
    const header = query(".settings-section__header", HTMLElement);
    expect(header.querySelector(".settings-section__desc")).not.toBeNull();
    expect(header.querySelector(".settings-section__help-button")).not.toBeNull();
  });

  it("shows only the help when the heading is on screen already", async () => {
    renderForm(analyze({ example: object({ enabled: { type: "boolean" } }) }), {
      activeSection: "example",
      repeatedHeadings: ["Example"],
      uiHints: { example: { docsUrl: "https://docs.openclaw.ai/gateway" } },
    });
    await waitForRender(() =>
      expect(container.querySelector(".settings-section__help-button")).not.toBeNull(),
    );
    const header = query(".settings-section__header", HTMLElement);
    expect(header.querySelector("h2:not(:empty), p:not(:empty)")).toBeNull();
  });

  it("drops a heading that opens the name on screen", async () => {
    const analysis = analyze({ gateway: object({ enabled: { type: "boolean" } }) });
    renderForm(analysis, { activeSection: "gateway", repeatedHeadings: ["Gateway Policy"] });
    await waitForRender(() =>
      expect(container.querySelector("section.settings-section[aria-label]")).not.toBeNull(),
    );
    expect(container.querySelector(`${HEADING}:not(:empty)`)).toBeNull();
  });

  it("keeps a heading that names something else", async () => {
    const analysis = analyze({ gateway: object({ enabled: { type: "boolean" } }) });
    renderForm(analysis, { activeSection: "gateway", repeatedHeadings: ["Network"] });
    await waitForRender(() => expect(texts("h2.settings-section__heading")).toHaveLength(1));
  });

  it("notes an unsupported setting quietly and links Raw only where the page has it", async () => {
    const schema = object({ lab: object({ mode: { type: "string" }, name: { type: "string" } }) });
    const onOpenRaw = vi.fn();
    renderRaw({ schema, activeSection: "lab", unsupportedPaths: ["lab.mode"], onOpenRaw });
    await waitForRender(() =>
      expect(container.textContent).toContain("Unsupported schema node. Use Raw mode."),
    );
    expect(container.querySelector(".cfg-field__error:not([hidden])")).toBeNull();
    query("button.config-field__raw-link", HTMLButtonElement).click();
    expect(onOpenRaw).toHaveBeenCalledTimes(1);

    renderRaw({ schema, activeSection: "lab", unsupportedPaths: ["lab.mode"] });
    await waitForRender(() =>
      expect(container.querySelector(".config-field__raw-link")).toBeNull(),
    );
    expect(container.textContent).toContain(
      "Edit this setting in the Raw tab of Advanced settings.",
    );
    expect(onPatch).not.toHaveBeenCalled();
  });

  it("localizes the security heading while preserving Gateway and schema descriptions", async () => {
    const analysis = analyze({
      security: object({ enabled: { type: "boolean" } }, { description: "Schema security help" }),
    });
    renderForm(analysis, { activeSection: "security" });
    for (const [locale, label] of [
      ["zh-CN", "安全"],
      ["en", "Security"],
    ] as const) {
      await i18n.setLocale(locale);
      await waitForRender(() => expect(texts("h2.settings-section__heading")).toEqual([label]));
      expect(texts(".settings-section__desc")).toEqual(["Schema security help"]);
      renderForm(analysis, {
        activeSection: "security",
        uiHints: { security: { label: "Runtime security label", help: "Gateway security help" } },
      });
      expect(texts("h2.settings-section__heading")).toEqual([label]);
      expect(texts(".settings-section__desc")).toEqual(["Gateway security help"]);
      renderForm(analysis, { activeSection: "security" });
    }
  });

  it("defers first sections and appends without replacing focused edits or hiding later fields", async () => {
    const yields: Array<() => void> = [];
    vi.stubGlobal("scheduler", {
      yield: () =>
        new Promise<void>((resolve) => {
          yields.push(resolve);
        }),
    });
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const properties = Object.fromEntries(
      Array.from({ length: 16 }, (_, index) => [
        `part${index}`,
        object({ field: { type: "string", title: `Field ${index}` } }),
      ]),
    );
    const value = Object.fromEntries(
      Array.from({ length: 16 }, (_, index) => [`part${index}`, { field: `Value ${index}` }]),
    );
    const props = { schema: object(properties), value, progressive: true };
    renderRaw(props);
    expect(all("input.settings-input")).toHaveLength(0);
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    yields.shift()!();
    await waitForRender(() => expect(all("input.settings-input")).toHaveLength(7));
    const first = query("input.settings-input", HTMLInputElement);
    first.focus();
    edit(first, "Editing the first field");
    first.setSelectionRange(2, 8);

    yields.shift()!();
    await waitForRender(() => expect(all("input.settings-input")).toHaveLength(16));
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
    expect(query("input.settings-input", HTMLInputElement)).toBe(first);
    expect(document.activeElement).toBe(first);
    expect(first.value).toBe("Editing the first field");
    expect([first.selectionStart, first.selectionEnd]).toEqual([2, 8]);
    expect(container.textContent).toContain("Field 15");

    renderRaw({
      ...props,
      schema: object({ ...properties, part16: object({ field: { type: "string" } }) }),
      value: { ...value, part16: { field: "Added after completion" } },
    });
    expect(all("input.settings-input")).toHaveLength(17);
    expect(query("input.settings-input", HTMLInputElement)).toBe(first);
    expect(first.value).toBe("Editing the first field");
    expect([first.selectionStart, first.selectionEnd]).toEqual([2, 8]);
  });

  it("yields a large map while retaining its edited first entry", async () => {
    const yields: Array<() => void> = [];
    vi.stubGlobal("scheduler", {
      yield: () =>
        new Promise<void>((resolve) => {
          yields.push(resolve);
        }),
    });
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const entries = Object.fromEntries(
      Array.from({ length: 12 }, (_, index) => [`entry${index}`, `Value ${index}`]),
    );
    renderRaw({
      schema: object({ entries: { type: "object", additionalProperties: { type: "string" } } }),
      value: { entries },
      progressive: true,
    });
    yields.shift()!();
    const values = () => all<HTMLInputElement>('.cfg-map input:not([aria-label^="Key:"])');
    await waitForRender(() => expect(values()).toHaveLength(2));
    const first = values()[0]!;
    first.focus();
    edit(first, "Edited first entry");
    first.setSelectionRange(1, 5);
    for (const count of [7, 12]) {
      yields.shift()!();
      await waitForRender(() => expect(values()).toHaveLength(count));
    }
    expect(values()[0]).toBe(first);
    expect(first.value).toBe("Edited first entry");
    expect(document.activeElement).toBe(first);
    expect([first.selectionStart, first.selectionEnd]).toEqual([1, 5]);
    expect(container.querySelector('.cfg-map[aria-busy="true"]')).toBeNull();
  });

  it.each(["Ingress", "Portals"])(
    "retains the manually toggled %s disclosure across a form update",
    async (label) => {
      const props = {
        schema: object({
          gateway: object({
            portals: object(
              {
                ingress: object({ port: { type: "integer" } }, { title: "Ingress" }),
                name: { type: "string" },
              },
              { title: "Portals" },
            ),
            mode: { type: "string" },
          }),
        }),
        value: { gateway: { portals: { ingress: { port: 443 } } } },
      };
      const findDisclosure = (name = label) =>
        all<HTMLDetailsElement>("details.cfg-object").find(
          (node) =>
            node.querySelector(":scope > summary .settings-row__title")?.textContent?.trim() ===
            name,
        );
      renderRaw(props);
      expect(container.querySelector('input[type="number"]')).toBeNull();

      const portals = expectElement(findDisclosure("Portals"), "Portals");
      expect(portals.open).toBe(false);
      query("summary", HTMLElement, portals).click();
      await waitForRender(() => expect(findDisclosure("Ingress")).toBeDefined());
      const ingress = expectElement(findDisclosure("Ingress"), "Ingress");
      expect(ingress.open).toBe(false);
      query("summary", HTMLElement, ingress).click();
      await waitForRender(() =>
        expect(container.querySelector('input[type="number"]')).not.toBeNull(),
      );
      const input = query('input[type="number"]', HTMLInputElement);
      expect(input.value).toBe("443");

      const disclosure = expectElement(findDisclosure(), label);
      input.value = "9443";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      query("summary", HTMLElement, disclosure).click();
      await waitForRender(() => expect(disclosure.open).toBe(false));
      expect(container.querySelector('input[type="number"]')).toBe(input);
      expect(input.value).toBe("9443");

      renderRaw({
        ...props,
        value: { gateway: { portals: { ingress: { port: 8443 } } } },
      });

      expect(findDisclosure()).toBe(disclosure);
      expect(container.querySelector('input[type="number"]')).toBe(input);
      expect(input.value).toBe("8443");
      expect(disclosure.open).toBe(false);
    },
  );

  it.each([
    [
      "gateway.auth.token",
      "Gateway Token",
      "Ağ geçidi belirteci",
      "Token used to authenticate with the Gateway.",
      "Ağ geçidi kimlik doğrulamasında kullanılan belirteç.",
    ],
    [
      "cloudWorkers",
      "Cloud Workers",
      "Bulut çalışanları",
      "Section help from the Gateway.",
      "Bölüm açıklaması.",
    ],
  ])(
    "localizes %s hints and preserves missing-copy fallbacks",
    async (key, label, translated, help, translatedHelp) => {
      const field = key === "gateway.auth.token";
      const hash = (kind: "label" | "help", text: string) =>
        configHintTranslationKey(key, kind, text).split(".").at(-1)!;
      i18n.registerTranslation("tr", {
        configHints: {
          [field ? "gateway%2Eauth%2Etoken" : key]: {
            label: { [hash("label", label)]: translated },
            help: { [hash("help", help)]: translatedHelp },
          },
        },
      });
      const analysis = field
        ? rootAnalysis
        : analyze({
            [key]: object({ enabled: { type: "boolean" } }, { description: "Schema description." }),
          });
      const props = { uiHints: { [key]: { label, help } } };
      const heading = () =>
        field
          ? container.querySelector("input.settings-input")?.getAttribute("aria-label")
          : container.querySelector("h2.settings-section__heading")?.textContent?.trim();
      const expectHelp = (text: string) => {
        if (field) {
          expect(container.textContent).toContain(text);
        } else {
          expect(texts(".settings-section__desc")[0]).toBe(text);
        }
      };
      for (const [locale, expectedLabel, expectedHelp] of [
        ["tr", translated, translatedHelp],
        ["en", field ? "Gateway token" : label, help],
      ] as const) {
        await i18n.setLocale(locale);
        renderForm(analysis, props);
        expect(heading()).toBe(expectedLabel);
        expectHelp(expectedHelp);
      }
      if (!field) {
        await i18n.setLocale("tr");
        renderForm(analysis, {
          ...props,
          uiHints: { [key]: { label, help: "Updated Gateway help without a translation." } },
        });
        expect(heading()).toBe(translated);
        expectHelp("Updated Gateway help without a translation.");
        renderForm(analysis, { ...props, uiHints: {} });
        expect(heading()).toBe("CloudWorkers");
        expectHelp("Schema description.");
      }
    },
  );

  it.each([false, true])(
    "renders section copy once, scoped to the subsection: %s",
    (subsection) => {
      renderForm(rootAnalysis, {
        activeSection: "gateway",
        activeSubsection: subsection ? "auth" : undefined,
        uiHints: { gateway: { label: "Runtime gateway label", help: "Runtime gateway help" } },
      });
      expect(
        texts(".settings-section > .settings-section__header .settings-section__heading"),
      ).toEqual([subsection ? "Auth" : "Gateway"]);
      if (subsection) {
        expect(container.querySelector(".cfg-object")).toBeNull();
        expect(
          texts(".settings-row:not(.settings-disclosure__summary) .settings-row__title"),
        ).toEqual(["Token"]);
      } else {
        expect(container.querySelector(".settings-section__desc")?.textContent?.trim()).toBe(
          "Gateway server settings (port, auth, binding)",
        );
      }
    },
  );

  it("conceals core-classified encryption, private-key, and local service env values", () => {
    const analysis = analyze({
      encryptKey: { type: "string" },
      privateKey: { type: "string" },
      localService: object({ env: object({ FOO: { type: "string" } }) }),
    });

    renderForm(analysis, {
      value: {
        encryptKey: "encrypt-value",
        privateKey: "private-value",
        localService: { env: { FOO: "env-value" } },
      },
      revealSensitive: false,
    });

    for (const label of ["Encrypt key", "Private key", "FOO"]) {
      const input = query(`input[aria-label='${label}']`, HTMLInputElement);
      expect(input).toMatchObject({ readOnly: true, value: "" });
      expect(input.classList.contains("cfg-redacted")).toBe(true);
    }
    expect(container.innerHTML).not.toContain("encrypt-value");
    expect(container.innerHTML).not.toContain("private-value");
    expect(container.innerHTML).not.toContain("env-value");
  });

  it.each([
    ["string", { type: "string" }],
    ["string or SecretRef", { type: ["string", "object"] }],
  ])("keeps a masked sensitive %s field editable across keystrokes", async (_name, tokenSchema) => {
    const analysis = analyze({ token: tokenSchema });
    const revealed = new Set<string>();
    let value: Record<string, unknown> = {};
    const draw = () =>
      renderRaw({
        schema: analysis.schema,
        unsupportedPaths: analysis.unsupportedPaths,
        uiHints: { token: { sensitive: true } },
        value,
        maskSensitive: true,
        isSensitivePathRevealed: (path) => revealed.has(path.join(".")),
        onToggleSensitivePath: (path) => {
          revealed.add(path.join("."));
          draw();
        },
        onPatch: (_path, next) => {
          value = { token: next };
          draw();
        },
      });
    const token = () => query("input[aria-label='Token']", HTMLInputElement);

    draw();
    await userEvent.click(token());
    await userEvent.keyboard("xy");
    await userEvent.click(token());

    expect(value).toEqual({ token: "xy" });
    expect(document.activeElement).toBe(token());
    expect(token()).toMatchObject({ readOnly: false, type: "password" });
    expect(revealed.size).toBe(0);
  });

  it("preserves raw phone values and focus as presentations change", () => {
    const analysis = analyze({
      fromNumber: { type: "string" },
      target: { type: "string" },
      accounts: {
        type: "object",
        additionalProperties: object({ allowFrom: { type: "array", items: { type: "string" } } }),
      },
    });
    const draw = (fromNumber: string) =>
      renderForm(analysis, {
        uiHints: {
          fromNumber: { presentation: "phone-number" },
          target: { presentation: "phone-number" },
          "accounts.*.allowFrom.*": { presentation: "phone-number" },
        },
        value: {
          fromNumber,
          target: "token-value",
          accounts: { work: { allowFrom: ["+81312345678"] } },
        },
      });

    draw("+4930123456");
    const phoneInputs = all<HTMLInputElement>(".settings-phone-presentation input");
    expect(phoneInputs.map((input) => input.value)).toEqual(
      expect.arrayContaining(["+4930123456", "+81312345678", "token-value"]),
    );
    expect(phoneInputs).toHaveLength(3);
    expect(texts(".settings-phone-presentation__value")).toEqual(
      expect.arrayContaining(["Germany · +49 30 123456", "Japan · +81 3 1234 5678"]),
    );
    const tokenInput = inputWithValue("token-value");
    const tokenPresentation = expectElement(
      tokenInput.closest(".settings-phone-presentation"),
      "token phone presentation wrapper",
    );
    expect(tokenPresentation.querySelector(".settings-phone-presentation__value")).toBeNull();

    const fromNumberInput = inputWithValue("+4930123456", ".settings-phone-presentation input");
    edit(fromNumberInput, " +4930123456 ");
    expect(onPatch).toHaveBeenLastCalledWith(["fromNumber"], " +4930123456 ");
    fromNumberInput.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onPatch).toHaveBeenLastCalledWith(["fromNumber"], "+4930123456");
    draw("+123");
    fromNumberInput.focus();
    for (const phone of ["+4930123456", "+123"]) {
      draw(phone);
      const presentation = fromNumberInput.closest(".settings-phone-presentation")!;
      if (phone === "+123") {
        expect(presentation.querySelector(".settings-phone-presentation__value")).toBeNull();
      } else {
        expect(
          presentation.querySelector(".settings-phone-presentation__value")?.textContent,
        ).toContain("+49 30 123456");
      }
      expect(presentation.querySelector("input.settings-input")).toBe(fromNumberInput);
      expect(document.activeElement).toBe(fromNumberInput);
    }
  });

  it.each([false, true])("renders named toggle rows with wildcard hints: %s", async (wildcard) => {
    const analysis = analyzeConfigSchema(
      wildcard
        ? object({
            plugins: object({
              entries: {
                type: "object",
                additionalProperties: object({ enabled: { type: "boolean" } }),
              },
            }),
          })
        : object({
            features: object({ beta: { type: "boolean", description: "Enable beta features" } }),
          }),
    );
    renderForm(analysis, {
      uiHints: wildcard ? { "plugins.entries.*.enabled": { label: "Plugin Enabled" } } : {},
      value: wildcard
        ? { plugins: { entries: { "voice-call": { enabled: true } } } }
        : { features: { beta: false } },
    });
    const toggle = query("cds-toggle", HTMLElement) as HTMLElementTagNameMap["cds-toggle"];
    const row = expectElement(toggle.closest(".settings-row"), "toggle row");
    const label = wildcard ? "Plugin enabled" : "Beta";
    expect(row.querySelector(".settings-row__title")?.textContent?.trim()).toBe(label);
    expect(toggle.labelText).toBe(label);
    if (!wildcard) {
      expect(row.querySelector(".settings-row__desc")?.textContent?.trim()).toBe(
        "Enable beta features",
      );
    }
    await toggle.updateComplete;
    toggle.shadowRoot?.querySelector("button")?.click();
    expect(onPatch).toHaveBeenCalledWith(
      wildcard ? ["plugins", "entries", "voice-call", "enabled"] : ["features", "beta"],
      !wildcard,
    );
  });

  it("shows an unset default-on boolean as its placeholder instead of an off toggle", () => {
    renderForm(analyze({ cron: object({ enabled: { type: "boolean" } }) }), {
      uiHints: { "cron.enabled": { label: "Automations Enabled", placeholder: "Default: On" } },
    });

    expect(container.querySelector("cds-toggle")).toBeNull();
    const select = query("cds-select", HTMLElement) as HTMLElementTagNameMap["cds-select"];
    const texts = () =>
      Array.from(select.querySelectorAll("cds-select-item"), (item) => item.textContent?.trim());
    expect(select.labelText).toBe("Automations enabled");
    expect(select.value).toBe("Default: On");
    expect(texts()).toEqual(["Default: On", "On", "Off"]);
    expect(onPatch).not.toHaveBeenCalled();
    for (const [value, sent] of [
      ["1", false],
      ["0", true],
      ["__unset__", undefined],
    ] as const) {
      choose(select, value);
      expect(onPatch).toHaveBeenLastCalledWith(["cron", "enabled"], sent);
    }
  });

  it.each(
    [
      { key: "slack", additionalProperties: { type: "string" }, value: { channelA: "ok" } },
      { key: "accounts", additionalProperties: true, value: { default: { enabled: true } } },
    ].flatMap((entry) => [false, true].map((disabled) => ({ entry, disabled }))),
  )(
    "removes entries from the $entry.key map only when enabled (disabled=$disabled)",
    ({ entry: { key, additionalProperties, value }, disabled }) => {
      const analysis = analyze({ [key]: { type: "object", additionalProperties } });
      expect(analysis.unsupportedPaths).toEqual([]);
      renderForm(analysis, {
        value: { [key]: value },
        disabled,
      });
      const remove = query(".cfg-map button[aria-label^='Remove entry: ']", HTMLButtonElement);
      expect(remove.disabled).toBe(disabled);
      remove.click();
      if (disabled) {
        expect(onPatch).not.toHaveBeenCalled();
      } else {
        expect(onPatch).toHaveBeenCalledWith([key], {});
      }
    },
  );

  it("filters by authored metadata tags without rendering field chips", () => {
    renderForm(rootAnalysis, {
      uiHints: {
        "gateway.auth.token": { tags: ["security", "advanced", "secret"] },
      },
    });

    renderForm(rootAnalysis, {
      uiHints: {
        "gateway.auth.token": { tags: ["security", "advanced"] },
      },
      searchQuery: "tag:advanced",
    });
    expect(texts(".settings-section__heading")[0]).toBe("Gateway");
    expect(texts(".settings-row:not(.settings-disclosure__summary) .settings-row__title")).toEqual([
      "Token",
    ]);
  });

  it("supports SecretInput unions in additionalProperties maps", () => {
    const refs = ["env", "file"].map((source) =>
      object(
        {
          source: { type: "string", const: source },
          provider: { type: "string" },
          id: { type: "string" },
        },
        { required: ["source", "provider", "id"], additionalProperties: false },
      ),
    );
    const analysis = analyze({
      models: object({
        providers: {
          type: "object",
          additionalProperties: object({
            apiKey: { anyOf: [{ type: "string" }, { oneOf: refs }] },
          }),
        },
      }),
    });
    expect(analysis.unsupportedPaths).toEqual([]);

    renderForm(analysis, {
      uiHints: {
        "models.providers.*.apiKey": { sensitive: true },
      },
      value: { models: { providers: { openai: { apiKey: "old" } } } }, // pragma: allowlist secret
      revealSensitive: true,
    });

    const apiKeyInput = inputWithValue(
      "old",
      "#config-section-models .cfg-map input.settings-input[type='text']",
    );
    edit(apiKeyInput, "new-key");
    expect(onPatch).toHaveBeenCalledWith(["models", "providers", "openai", "apiKey"], "new-key");
  });

  it.each([
    [{ lastTouchedAt: { anyOf: [{ type: "string" }, {}] } }, ["lastTouchedAt"], false],
    [{ note: { anyOf: [{ type: "string", nullable: true }] } }, [], true],
  ] satisfies Array<[Record<string, JsonSchema>, string[], boolean]>)(
    "analyzes unconstrained and nullable union shapes: %j",
    (properties, unsupported, nullable) => {
      const analysis = analyze(properties);
      expect(analysis.unsupportedPaths).toEqual(unsupported);
      if (nullable) {
        expect(analysis.schema?.properties?.note?.nullable).toBe(true);
      }
    },
  );

  it("renders metadata only on the outer array header", () => {
    const help = "Group sender ids.";
    const defaults = [["root-default"]];
    const analysis = analyze({
      groups: {
        type: "array",
        default: defaults,
        items: { type: "array", default: ["nested-default"], items: { type: "string" } },
      },
    });
    renderForm(analysis, {
      uiHints: { groups: { help } },
      value: { groups: [["first"], ["second"]] },
    });
    const descriptions = texts(".settings-row__desc");
    expect(descriptions.filter((text) => text === help)).toHaveLength(1);
    expect(container.querySelectorAll('button[aria-label^="Help for"]')).toHaveLength(1);
    expect(descriptions.some((text) => text?.includes("nested-default"))).toBe(false);
  });

  it("drops the heading from a row's visible label and keeps it for assistive tech", () => {
    renderForm(
      analyze({
        gateway: object({
          port: { type: "integer", title: "Gateway port" },
          mode: { type: "string", title: "Bind mode" },
        }),
      }),
      { activeSection: "gateway", showAdvanced: true },
    );
    expect(texts(".settings-row__title")).toContain("Port");
    expect(texts(".settings-row__title")).toContain("Bind mode");
    expect(container.querySelector('input[aria-label="Gateway port"]')).not.toBeNull();
  });

  it("moves the help of a level's only group behind the section's help", async () => {
    const help = "Reload strategy for this gateway.";
    renderForm(
      analyze({
        gateway: object({
          reload: object(
            { mode: { type: "string" }, debounce: { type: "string" } },
            { title: "Reload" },
          ),
        }),
      }),
      { uiHints: { "gateway.reload": { help } }, activeSection: "gateway" },
    );
    expect((await openSectionHelp()).textContent).toContain(help);
    expect(texts(".settings-section__desc")).not.toContain(help);
  });

  it.each([true, false])("renders section help only with a docs URL: %s", async (hasDocs) => {
    renderForm(rootAnalysis, {
      uiHints: hasDocs
        ? { gateway: { docsUrl: "https://docs.openclaw.ai/gateway/configuration" } }
        : {},
      activeSection: "gateway",
    });

    if (!hasDocs) {
      expect(container.querySelector(".settings-section__help-button")).toBeNull();
      expect(texts(".settings-section__desc")).toEqual([
        "Gateway server settings (port, auth, binding)",
      ]);
      return;
    }
    expect(texts(".settings-section__desc")).toEqual([""]);
    await openSectionHelp();
    expect(query(".settings-section__help-panel p", HTMLElement).textContent?.trim()).toBe(
      "Gateway server settings (port, auth, binding)",
    );
    const button = query(".settings-section__help-button", HTMLButtonElement);
    expect(button.getAttribute("aria-label")).toBe("Help for Gateway");
    const link = expectElement(
      container.querySelector<HTMLElementTagNameMap["cds-link"]>(
        ".settings-section__help-popover cds-link",
      ),
      "documentation link",
    );
    expect(link.textContent?.trim()).toBe("Learn more");
    const popover = expectElement(link.closest('[role="dialog"]'), "section help popover");
    expect(button.getAttribute("aria-controls")).toBe(popover.id);
    expect(popover.getAttribute("aria-label")).toBe("Help for Gateway");
    expect(link.href).toBe("https://docs.openclaw.ai/gateway/configuration");
    expect(link.target).toBe("_blank");
    expect(link.rel).toBe("noopener noreferrer");

    expect(popover.matches(":popover-open")).toBe(true);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    await userEvent.keyboard("{Escape}");
    await waitForRender(() => expect(button.getAttribute("aria-expanded")).toBe("false"));
    expect(popover.matches(":popover-open")).toBe(false);
    expect(document.activeElement).toBe(button);
  });
});
