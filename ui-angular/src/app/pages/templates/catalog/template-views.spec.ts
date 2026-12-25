import { signal } from "@angular/core";
import { createDeferredCore } from "@openclaw-src/shared/deferred.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { createRoot, flush, waitForSettled } from "../../agents/state/testing/page-root";
import {
  createTemplateArtwork,
  templateArtworkAvatar,
  templateArtworkInk,
} from "./template-artwork";
import { createTemplateDetail, templateIntegrationRow } from "./template-detail";
import { templateDocumentLink } from "./template-document";
import { createTemplatePluginIcon, createTemplatePluginView } from "./template-plugin";
import type {
  TemplatePluginPresentation,
  TemplatePluginRelease,
} from "./template-plugin-presentation";
import { createTemplatePreview } from "./template-preview";
import { parseClawHubAudit, templateTrustWarning } from "./template-trust-warning";
import { templateWorkspaceFiles } from "./template-workspace-files";
import {
  createTemplatesFixture,
  nextTurn,
  openTemplates,
  workflowOperator,
  type TemplatesFixtureOptions,
} from "./testing/templates-fixture";

const audit = [
  "╭─ ClawHub Security Audit ────────────────────╮",
  "│ @openclaw/workflow-operator@1.2.0           │",
  "│ Outcome: Review                             │",
  "│ Overview:                                   │",
  "│ Reads files outside                         │",
  "│ its workspace.                              │",
  "│                                             │",
  "│ Details: https://clawhub.ai/audit/1         │",
  "╰─────────────────────────────────────────────╯",
].join("\n");

describe("Trust warning", () => {
  it("reads an audit box", () => {
    expect(templateTrustWarning(audit)).toEqual({
      kind: "audit",
      title: "Security review needed",
      overview: "Reads files outside its workspace.",
      detailsUrl: "https://clawhub.ai/audit/1",
    });
    expect(parseClawHubAudit(audit)?.release).toBe("@openclaw/workflow-operator@1.2.0");
  });

  it("names another outcome and reads a wrapped address", () => {
    const wrapped = audit
      .replace("Outcome: Review ", "Outcome: Blocked")
      .replace(
        "│ Details: https://clawhub.ai/audit/1         │",
        "│ Details:                                    │\n│ https://clawhub.ai/audit/2                  │",
      );
    expect(templateTrustWarning(wrapped)).toMatchObject({
      title: expect.stringMatching(/: Blocked$/u),
      detailsUrl: "https://clawhub.ai/audit/2",
    });
  });

  it.each(["javascript:alert(1)", "data:text/html,x", "not an address"])(
    "does not link to %s",
    (address) => {
      expect(
        templateTrustWarning(audit.replace("https://clawhub.ai/audit/1", address)),
      ).toMatchObject({ kind: "audit", detailsUrl: null });
    },
  );

  it.each([
    "Review this release before adding it.",
    audit.replace("Overview:", "Summary: "),
    audit.split("\n").slice(0, -1).join("\n"),
    audit.replace("│ Outcome: Review                             │", "Outcome: Clean"),
  ])("shows any other text in full", (text) => {
    expect(templateTrustWarning(text)).toEqual({ kind: "text", text });
  });
});

describe("Links of a template document", () => {
  it.each([
    ["AGENTS.md", "SOUL.md", "AGENTS.md"],
    ["../USER.md", "docs/guide.md", "USER.md"],
    ["notes%20one.md", "SOUL.md", "notes one.md"],
    ["https://example.com/x.md", "SOUL.md", null],
    ["//example.com/x.md", "SOUL.md", null],
    ["javascript:alert(1)", "SOUL.md", null],
  ])("resolves the link %s seen from %s", (href, path, expected) => {
    const anchor = document.createElement("a");
    anchor.setAttribute("href", href);
    const event = new MouseEvent("click", { cancelable: true, bubbles: true });
    let target: string | null = "unset";
    anchor.addEventListener("click", (click) => {
      target = templateDocumentLink(click, path);
      click.preventDefault();
    });
    anchor.dispatchEvent(event);
    expect(target).toBe(expected);
  });
});

describe("Template artwork", () => {
  it("falls back after a failed image and tries the next address", () => {
    const src = signal<string | undefined>("https://clawhub.ai/a.png");
    const artwork = createRoot(() => createTemplateArtwork({ src, image: () => undefined }));
    expect(artwork.url()).toBe("https://clawhub.ai/a.png");
    artwork.fail("https://clawhub.ai/older.png");
    expect(artwork.url()).toBe("https://clawhub.ai/a.png");
    artwork.fail("https://clawhub.ai/a.png");
    expect(artwork.url()).toBeUndefined();
    src.set("https://clawhub.ai/b.png");
    expect(artwork.url()).toBe("https://clawhub.ai/b.png");
    expect(templateArtworkInk(workflowOperator.packageName)).toBe("#9c6f3e");
    expect(templateArtworkInk(undefined)).toBeUndefined();
  });

  it("offers a mounted, loaded image as an avatar until it leaves", () => {
    const image = document.createElement("img");
    Object.defineProperties(image, {
      complete: { value: true },
      naturalWidth: { value: 300 },
      naturalHeight: { value: 200 },
    });
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      // SAFETY: the avatar only draws the image.
      { drawImage } as unknown as RenderingContext,
    );
    const toDataURL = vi
      .spyOn(HTMLCanvasElement.prototype, "toDataURL")
      .mockReturnValue("data:image/png;base64,AA==");
    onTestFinished(() => {
      vi.restoreAllMocks();
    });
    const src = "https://clawhub.ai/avatar.png";
    expect(templateArtworkAvatar(src)).toBeUndefined();
    let dispose = () => {};
    createRoot((end) => {
      dispose = end;
      return createTemplateArtwork({ src: () => src, image: () => image });
    });
    flush();
    expect(templateArtworkAvatar(src)).toBe("data:image/png;base64,AA==");
    expect(drawImage).toHaveBeenCalledExactlyOnceWith(image, 50, 0, 200, 200, 0, 0, 128, 128);
    toDataURL.mockImplementation(() => {
      throw new DOMException("Tainted", "SecurityError");
    });
    expect(templateArtworkAvatar(src)).toBeUndefined();
    dispose();
    expect(templateArtworkAvatar(src)).toBeUndefined();
    expect(templateArtworkAvatar(undefined)).toBeUndefined();
  });
});

describe("Workspace files", () => {
  it("gives every document with a role its own icon and purpose", () => {
    const roles = [
      ["SOUL.md", /persona, tone/i],
      ["AGENTS.md", /operating instructions/i],
      ["USER.md", /preferences/i],
      ["IDENTITY.md", /name, style/i],
      ["BOOTSTRAP.md", /first-run/i],
      ["MEMORY.md", /long-term/i],
      ["TOOLS.md", /retired.*AGENTS.md/i],
      ["HEARTBEAT.md", /retired.*heartbeat monitors/i],
    ] as const;
    const { documents, viewAll } = templateWorkspaceFiles(
      roles.map(([name]) => ({ name })).toReversed(),
    );
    expect(viewAll).toBe(false);
    expect(documents.map((file) => file.name).slice(0, 2)).toEqual(["SOUL.md", "AGENTS.md"]);
    expect(new Set(documents.map((file) => file.icon)).size).toBe(roles.length);
    for (const [name, purpose] of roles) {
      const file = documents.find((candidate) => candidate.name === name);
      expect(file?.purpose).toMatch(purpose);
      expect(file?.aboutLabel).toBe(`About ${name}`);
    }
  });

  it("groups supporting files and nested lookalikes behind View all", () => {
    const names = [
      "templates/AGENTS.md",
      "user.md",
      "memory/2026-10-16.md",
      "fixtures/request.json",
    ];
    expect(templateWorkspaceFiles(names.map((name) => ({ name })))).toEqual({
      documents: [],
      viewAll: true,
    });
    expect(templateWorkspaceFiles([])).toEqual({ documents: [], viewAll: false });
  });
});

async function openDetail(options: TemplatesFixtureOptions = {}, patchContents?: object) {
  const page = openTemplates({ ...options, templatesEnabled: false }, workflowOperator.packageName);
  if (patchContents) {
    const original = page.request.getMockImplementation()!;
    page.request.mockImplementation(async (method, params, requestOptions) => {
      const result = await original(method, params, requestOptions);
      if (method !== "templates.catalog.detail") {
        return result;
      }
      const { detail } = result as { detail: { contents: object } };
      return { detail: { ...detail, contents: { ...detail.contents, ...patchContents } } };
    });
  }
  page.setTemplatesEnabled(true);
  await waitForSettled(() => expect(page.catalog()?.detail()).toBeTruthy());
  return { ...page, model: page.catalog()! };
}

describe("Template detail", () => {
  it("shows the publisher, the release and the contents", async () => {
    const { model } = await openDetail(
      {},
      {
        automations: [
          {
            name: "Weekly brief",
            schedule: "0 9 * * 1",
            timezone: "UTC",
            enabled: false,
            message: "Summarize last week.",
          },
        ],
        scripts: ["template-scripts/setup.sh"],
      },
    );
    const view = createRoot(() => createTemplateDetail(model));
    flush();
    expect(view.header()).toMatchObject({
      name: "Workflow Operator",
      backHref: "/templates",
      publisher: { name: "OpenClaw", handle: "@openclaw", official: true },
    });
    expect(view.metadata()).toMatchObject({ loading: false, version: "1.2.0", downloads: 12 });
    expect(view.skills().map((skill) => skill.name)).toEqual(["@openclaw/research"]);
    expect(view.scripts()).toEqual(["template-scripts/setup.sh"]);
    const [automation] = view.automations();
    expect(automation?.description).toMatch(/Monday.* · .* · /u);
    view.automation.open(automation!.item);
    expect(view.automation.selected()?.message).toBe("Summarize last week.");
    view.automation.close();
    expect(view.automation.selected()).toBeNull();
  });

  it("reads the whole personality once it is opened, and again after a failure", async () => {
    const { model, request } = await openDetail();
    const view = createRoot(() => createTemplateDetail(model));
    const personality = view.personality()!;
    expect(personality.excerpt).toBe("Keep the owner informed.");
    const calls = () =>
      request.mock.calls.filter(([method]) => method === "templates.catalog.preview");
    expect(calls()).toHaveLength(0);
    request.mockRejectedValueOnce(new Error("Archive unavailable"));
    personality.toggle(true);
    expect(personality.loading()).toBe(true);
    await waitForSettled(() => expect(personality.error()).toBe("Archive unavailable"));
    expect(personality.markdown()).toBeNull();
    personality.toggle(false);
    expect(personality.error()).toBeNull();
    personality.toggle(true);
    await waitForSettled(() => expect(personality.markdown()).toBe("# SOUL.md"));
    personality.toggle(false);
    personality.toggle(true);
    expect(personality.markdown()).toBe("# SOUL.md");
    expect(calls()).toHaveLength(2);
  });

  it("uses the personality text that came with the contents", async () => {
    const { model, request } = await openDetail({}, { personalityMarkdown: "**Calm**" });
    const personality = createRoot(() => createTemplateDetail(model)).personality()!;
    personality.toggle(true);
    expect(personality.markdown()).toBe("**Calm**");
    expect(request.mock.calls.some(([method]) => method === "templates.catalog.preview")).toBe(
      false,
    );
  });

  it("describes integrations with and without a listing", () => {
    expect(
      templateIntegrationRow({ kind: "mcpServer", name: "reports" } as never, undefined),
    ).toMatchObject({ kind: "mcpServer", name: "reports" });
  });
});

describe("Template preview", () => {
  it("walks from the contents to a file and back", async () => {
    const { model, request } = await openDetail({
      workspaceFileNames: ["AGENTS.md", "SOUL.md", "fixtures/request.json"],
    });
    const view = createRoot(() => createTemplatePreview(model));
    flush();
    expect(view.title()).toBe("Workflow Operator");
    expect(view.backLabel()).toBeNull();
    expect(view.creator()).toContain("@openclaw");
    expect(view.categories().map(({ key, count }) => [key, count])).toEqual([
      ["instructions", 3],
      ["skills", 1],
      ["integrations", 1],
    ]);
    const steps = view.navigation();
    view.categories()[0]!.open();
    expect(view.navigation()).toBe(steps + 1);
    expect(view.workspaceFiles()).toMatchObject({
      documents: [{ name: "SOUL.md" }, { name: "AGENTS.md" }],
      viewAll: true,
    });
    view.openWorkspaceFile();
    expect(view.workspaceFiles()).toBeNull();
    expect(view.rows()?.map((row) => row.name)).toEqual([
      "AGENTS.md",
      "SOUL.md",
      "fixtures/request.json",
    ]);
    view.rows()![0]!.open();
    expect(view.title()).toBe("AGENTS.md");
    expect(view.item()?.document).toEqual({ status: "loading" });
    await waitForSettled(() =>
      expect(view.item()).toMatchObject({
        path: "AGENTS.md",
        linksFiles: true,
        document: { status: "ready", content: "# AGENTS.md" },
      }),
    );

    const previews = () =>
      request.mock.calls.filter(([method]) => method === "templates.catalog.preview").length;
    view.followLink("etc/passwd");
    expect(view.title()).toBe("AGENTS.md");
    expect(previews()).toBe(1);
    view.followLink("SOUL.md");
    expect(view.title()).toBe("SOUL.md");
    expect(previews()).toBe(2);

    view.back();
    expect(model.preview()).toBeNull();
    expect(view.rows()).toHaveLength(3);
    view.back();
    expect(view.workspaceFiles()).not.toBeNull();
    view.back();
    expect(view.category()).toBeNull();
    expect(view.title()).toBe("Workflow Operator");
  });

  it("opens the listing of a plugin instead of a file", async () => {
    const { model } = await openDetail();
    const view = createRoot(() => createTemplatePreview(model));
    flush();
    view.categories()[2]!.open();
    view.rows()![0]!.open();
    expect(view.plugin.listing()).toMatchObject({
      handle: "openclaw",
      href: "https://clawhub.ai/openclaw/plugins/workflow-tools",
    });
    expect(view.item()).toBeNull();
  });
});

describe("Plugin listing", () => {
  const release: TemplatePluginRelease = {
    name: "tools",
    kind: "plugin",
    source: "clawhub",
    ref: "@acme/tools",
    version: "2.0.0",
  };
  function setup(row: TemplatePluginPresentation | null | undefined) {
    const presentation = signal(row);
    const remote = createDeferredCore<TemplatePluginPresentation | undefined>();
    const readInstalledPluginPreview = vi.fn(() => remote.promise);
    const view = createRoot(() =>
      createTemplatePluginView({
        detail: signal(null),
        pluginPresentation: () => presentation(),
        readInstalledPluginPreview,
      }),
    );
    flush();
    view.open(release);
    flush();
    return { view, presentation, remote, readInstalledPluginPreview };
  }

  it("waits for a row that loads, then falls back to the package name", () => {
    const { view, presentation, readInstalledPluginPreview } = setup(null);
    expect(view.listing()).toMatchObject({ name: "tools", summary: null, official: false });
    presentation.set(undefined);
    expect(view.listing()?.summary).toBe("No description available for this plugin.");
    expect(readInstalledPluginPreview).not.toHaveBeenCalled();
    view.close();
    expect(view.listing()).toBeNull();
  });

  it("reads the listing of an installed plugin only when it opens", async () => {
    const { view, remote, readInstalledPluginPreview } = setup({
      name: "Local tools",
      summary: "Installed",
      installed: true,
    });
    expect(readInstalledPluginPreview).toHaveBeenCalledExactlyOnceWith("@acme/tools", "2.0.0");
    expect(view.listing()?.summary).toBeNull();
    remote.resolve({ name: "Tools", summary: " ", publisher: "@acme", publisherOfficial: true });
    await waitForSettled(() =>
      expect(view.listing()).toMatchObject({
        name: "Local tools",
        summary: "Installed",
        handle: "acme",
        official: true,
      }),
    );
  });

  it("does not call a publisher official for the scope of somebody else", () => {
    const { view } = setup({ name: "Tools", publisher: "other", publisherOfficial: true });
    expect(view.listing()).toMatchObject({ handle: "acme", official: false });
  });
});

it("fetches a plugin icon again with a new connection and drops a broken one", async () => {
  const fixture = createTemplatesFixture();
  // Icons come only from the gateway that serves the page.
  const { gateway } = fixture.context;
  Object.assign(gateway, {
    connection: { ...gateway.connection, gatewayUrl: `ws://${location.host}` },
  });
  const fetchIcon = vi.fn(
    async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(new Blob(["icon"], { type: "image/png" }), {
        headers: { "content-type": "image/png" },
      }),
  );
  vi.stubGlobal("fetch", fetchIcon);
  let created = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:icon-${++created}`);
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  onTestFinished(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const plugin = signal<TemplatePluginPresentation | undefined>({
    name: "Tools",
    pluginId: "tools",
  });
  let dispose = () => {};
  const icon = createRoot((end) => {
    dispose = end;
    return createTemplatePluginIcon({ context: fixture.context, plugin });
  });
  await waitForSettled(() => expect(icon.url()).toBe("blob:icon-1"));
  icon.fail();
  expect(icon.url()).toBeUndefined();
  expect(revoke).toHaveBeenCalledWith("blob:icon-1");
  plugin.set(undefined);
  flush();
  await nextTurn();
  expect(icon.url()).toBeUndefined();
  expect(fetchIcon).toHaveBeenCalledOnce();
  dispose();
});
