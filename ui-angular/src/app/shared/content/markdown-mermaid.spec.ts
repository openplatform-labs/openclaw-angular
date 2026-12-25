// Port of ui/src/components/markdown-mermaid.test.ts. A plain view and a fake renderer take the
// place of the Solid component and @openclaw/mermaid-renderer.
import { computed, createEnvironmentInjector, effect, EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { toStreamingMarkdownDomParts } from "@ui/components/markdown-live.ts";
import { toSanitizedMarkdownHtml } from "@ui/components/markdown.ts";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { markdownBlocksRef } from "./markdown-blocks-ref";
import { createMarkdownRef } from "./markdown-dom-ref";
import { mountMermaidBlocks, type MermaidElement } from "./markdown-mermaid";
import type { MarkdownViews } from "./markdown-views";
import type { MermaidDiagram, MermaidTheme } from "./mermaid-diagram";
import { mountRef, registerViews, state } from "./testing/markdown-fixture";
import { waitForSolid as waitFor } from "./testing/solid-settle";

class MermaidTransientError extends Error {}

const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>Rendered diagram</text></svg>';
const renderSvg = vi.fn<(source: string, theme: MermaidTheme) => Promise<string>>();
const writeText = vi.fn<(text: string) => Promise<void>>();
const diagrams = new Map<HTMLElement, MermaidDiagram>();
const containers = new Set<HTMLElement>();
let sourceSequence = 0;
let rootAttributes: [string, string | null][];
let createObjectURL: ReturnType<typeof vi.fn<(blob: Blob | MediaSource) => string>>;
let revokeObjectURL: ReturnType<typeof vi.fn<(url: string) => void>>;
let removeViews: () => void;

const view: MarkdownViews["mermaid"] = {
  renderer: { renderMermaidSvg: renderSvg, MermaidTransientError },
  mount: (host, diagram) => {
    const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const shown = computed(() => ({
      image: diagram.image(),
      title: diagram.title(),
      message: diagram.message(),
      source: diagram.sourceVisible() ? diagram.source() : undefined,
    }));
    effect(
      () => {
        const { image, title, message, source } = shown();
        host.replaceChildren();
        if (source !== undefined) {
          host.appendChild(document.createElement("code")).textContent = source;
        } else if (image) {
          const element = host.appendChild(document.createElement("img"));
          element.src = image.url;
          element.alt = title;
          element.addEventListener("error", () => diagram.imageFailed(image.url));
          host.appendChild(document.createElement("p")).textContent = image.description;
        }
        if (message) {
          const status = host.appendChild(document.createElement("p"));
          status.setAttribute("role", "status");
          status.textContent = message;
        }
      },
      { injector },
    );
    diagrams.set(host, diagram);
    return () => {
      diagrams.delete(host);
      injector.destroy();
    };
  },
};

function source(label: string): string {
  return `flowchart LR\n  A["${label} ${++sourceSequence}"] --> B\n`;
}

function insert(markdown: string) {
  const container = document.body.appendChild(document.createElement("div"));
  containers.add(container);
  container.innerHTML = toSanitizedMarkdownHtml(markdown);
  mountMermaidBlocks(container);
  return { container, elements: [...container.querySelectorAll("openclaw-mermaid")] };
}

async function mount(label: string, copies = 1) {
  const original = source(label);
  const { container, elements } = insert(
    Array<string>(copies).fill(`\`\`\`mermaid\n${original}\`\`\``).join("\n\n"),
  );
  await waitFor(() => expect(elements.every((element) => diagrams.has(element))).toBe(true));
  return {
    original,
    container,
    elements,
    element: elements[0]!,
    diagram: diagrams.get(elements[0]!)!,
  };
}

const imageSource = (element: MermaidElement) => element.querySelector("img")?.getAttribute("src");

async function waitForImage(element: MermaidElement): Promise<string> {
  await waitFor(() => expect(imageSource(element)).toMatch(/^blob:mermaid-/u));
  return imageSource(element)!;
}

function changeDiagram(element: MermaidElement, change: string, label: string) {
  if (change === "source") {
    element.source = source(label);
  } else {
    const { dataset } = document.documentElement;
    dataset["themeMode"] = dataset["themeMode"] === "dark" ? "light" : "dark";
  }
}

async function pendingDiagram(label: string, copies = 1) {
  const pending = Promise.withResolvers<string>();
  renderSvg.mockReturnValueOnce(pending.promise);
  return { pending, ...(await mount(label, copies)) };
}

async function disconnect(element: MermaidElement) {
  element.remove();
  await Promise.resolve();
}

beforeEach(() => {
  renderSvg.mockReset().mockResolvedValue(svg);
  writeText.mockReset().mockResolvedValue();
  const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  onTestFinished(() => {
    if (clipboard) {
      Object.defineProperty(navigator, "clipboard", clipboard);
    } else {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });
  let urlSequence = 0;
  createObjectURL = vi.fn(() => `blob:mermaid-${++urlSequence}`);
  revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL }));
  const root = document.documentElement;
  rootAttributes = ["data-theme-mode", "style"].map((name) => [name, root.getAttribute(name)]);
  root.dataset["themeMode"] = "light";
  for (const property of ["--card", "--text", "--muted", "--border", "--accent"]) {
    root.style.setProperty(property, "#123456");
  }
  removeViews = registerViews({ mermaid: async () => view });
});

afterEach(async () => {
  for (const container of containers) {
    container.remove();
  }
  containers.clear();
  await Promise.resolve();
  removeViews();
  for (const [attribute, value] of rootAttributes) {
    if (value === null) {
      document.documentElement.removeAttribute(attribute);
    } else {
      document.documentElement.setAttribute(attribute, value);
    }
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("mounts a newly inserted diagram without replacing an existing sibling", async () => {
  const { container, elements } = await mount("Existing diagram");
  const nextSource = source("Inserted diagram");
  container.insertAdjacentHTML(
    "beforeend",
    toSanitizedMarkdownHtml(`\`\`\`mermaid\n${nextSource}\`\`\``),
  );
  const block = container.lastElementChild!;

  expect(mountMermaidBlocks(block)).toBe(true);
  expect(container.querySelectorAll("openclaw-mermaid")[0]).toBe(elements[0]);
  expect(block.querySelector("openclaw-mermaid")!.source).toBe(nextSource);
});

it.each(["missing", "unloadable", "throwing"])(
  "keeps the escaped source with an error when the view is %s",
  async (problem) => {
    const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
    removeViews();
    const broken = {
      missing: {},
      unloadable: { mermaid: () => Promise.reject(new Error("offline")) },
      throwing: {
        mermaid: async () => ({
          ...view,
          mount: () => {
            throw new Error("broken view");
          },
        }),
      },
    }[problem]!;
    removeViews = registerViews(broken);
    const original = source("x < y & z <script>alert(1)</script>");
    const { container, elements } = insert(`\`\`\`mermaid\n${original}\`\`\``);
    const element = elements[0]!;
    expect(element.querySelector("code")?.textContent).toBe(original);
    await waitFor(() =>
      expect(element.querySelector('[role="status"]')?.textContent).toContain(
        "check proxy or authentication rules",
      ),
    );
    expect(report).toHaveBeenCalledOnce();
    expect(element.querySelector("code")?.textContent).toBe(original);
    expect(element.querySelector("script")).toBeNull();
    element.source = "flowchart TD\n";
    expect(element.querySelector("code")?.textContent).toBe("flowchart TD\n");

    removeViews();
    removeViews = registerViews({ mermaid: async () => view });
    await disconnect(element);
    container.append(element);
    await waitForImage(element);
    expect(element.querySelector('[role="status"]')).toBeNull();
  },
);

it("preserves source and reports copy failure", async () => {
  writeText.mockRejectedValueOnce(new DOMException("Denied", "NotAllowedError"));
  const { original, container, element, diagram } = await mount(
    "x < y & z <script>alert(1)</script>",
  );
  const imageUrl = await waitForImage(element);
  expect(renderSvg).toHaveBeenCalledWith(original, expect.objectContaining({ darkMode: false }));

  diagram.showSource(true);
  await waitFor(() => expect(element.querySelector("code")?.textContent).toBe(original));
  expect(element.querySelector("img, script")).toBeNull();
  expect(mountMermaidBlocks(container)).toBe(false);
  expect(container.querySelector("openclaw-mermaid")).toBe(element);
  await diagram.copySource();
  expect(writeText.mock.calls).toEqual([[original]]);
  expect(diagram.copied()).toBe(false);
  await diagram.copySource();
  expect(diagram.copied()).toBe(true);

  diagram.showSource(false);
  await waitFor(() => expect(imageSource(element)).toBe(imageUrl));
});

it("ignores a copy that finishes after a newer copy, a new source or removal", async () => {
  const { element, diagram } = await mount("Copied diagram");
  const first = Promise.withResolvers<void>();
  writeText.mockReturnValueOnce(first.promise);
  const stale = diagram.copySource();
  await diagram.copySource();
  first.reject(new Error("late"));
  await stale;
  expect(diagram.copied()).toBe(true);

  for (const retire of [
    () => (element.source = source("Next source")),
    () => disconnect(element),
  ]) {
    const pending = Promise.withResolvers<void>();
    writeText.mockReturnValueOnce(pending.promise);
    const copy = diagram.copySource();
    await retire();
    const before = diagram.copied();
    pending.resolve();
    await copy;
    expect(diagram.copied()).toBe(before);
  }
});

it.each([
  { failure: "layout", message: "Check the source or simplify it." },
  { failure: "renderer", message: "check proxy or authentication rules" },
  { failure: "image", message: "Couldn’t display the diagram image" },
])("keeps $failure failures actionable and recovers", async ({ failure, message }) => {
  if (failure === "layout") {
    renderSvg.mockRejectedValueOnce(new Error("<script>internal parser detail</script>"));
  } else if (failure === "renderer") {
    renderSvg.mockRejectedValueOnce(new MermaidTransientError("Renderer could not load"));
  }
  const { original, element, diagram } = await mount("Invalid diagram");
  if (failure === "image") {
    await waitForImage(element);
    element.querySelector("img")?.dispatchEvent(new Event("error"));
  }

  await waitFor(() =>
    expect(element.querySelector('[role="status"]')?.textContent).toContain(message),
  );
  expect(element.querySelector("code")?.textContent).toBe(original);
  expect(element.querySelector("img, script")).toBeNull();
  expect(element.textContent).not.toContain("internal parser detail");
  diagram.expand();
  expect(diagram.expanded()).toBe(false);
  if (failure === "image") {
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:mermaid-1");
  } else {
    expect(createObjectURL).not.toHaveBeenCalled();
  }
  changeDiagram(element, failure === "layout" ? "theme" : "source", "Corrected diagram");
  await waitForImage(element);
  if (failure === "image") {
    element.source = original;
    await waitForImage(element);
    expect(renderSvg).toHaveBeenCalledTimes(2);
  }
  expect(element.querySelector('[role="status"]')).toBeNull();
});

it.each(["source", "theme"])(
  "retires stale and resolved layouts across %s changes",
  async (change) => {
    const old = Promise.withResolvers<string>();
    const current = Promise.withResolvers<string>();
    renderSvg.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
    const { element, diagram } = await mount("Old diagram");
    changeDiagram(element, change, "Current diagram");
    await waitFor(() => expect(renderSvg).toHaveBeenCalledTimes(2));
    if (change === "theme") {
      expect(renderSvg.mock.calls[1]?.[1].darkMode).toBe(true);
    }
    current.resolve(
      svg.replace("<text>", "<title>Current diagram</title><desc>Current meaning</desc><text>"),
    );
    const imageUrl = await waitForImage(element);
    if (change === "source") {
      old.resolve(
        svg.replace("<text>", "<title>Old diagram</title><desc>Old meaning</desc><text>"),
      );
    } else {
      old.reject(new Error("Stale failure"));
    }
    await old.promise.catch(() => {});
    await Promise.resolve();
    TestBed.tick();

    expect(imageSource(element)).toBe(imageUrl);
    expect(diagram.image()).toMatchObject({
      title: "Current diagram",
      description: "Current meaning",
    });
    expect(diagram.message()).toBeUndefined();
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    const pending = Promise.withResolvers<string>();
    renderSvg.mockReturnValueOnce(pending.promise);
    changeDiagram(element, change, "Replacement diagram");
    await waitFor(() => expect(renderSvg).toHaveBeenCalledTimes(3));
    TestBed.tick();
    expect(imageSource(element)).toBe(change === "source" ? undefined : imageUrl);
    if (change === "source") {
      expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith(imageUrl);
      expect(diagram.message()).toBeDefined();
    } else {
      expect(revokeObjectURL).not.toHaveBeenCalled();
      expect(diagram.message()).toBeUndefined();
    }
    pending.resolve(svg);
    await waitFor(() => expect(imageSource(element)).toBe("blob:mermaid-2"));
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith(imageUrl);
  },
);

it.each([true, false])(
  "releases URLs across reconnect with disconnect before render=%s",
  async (disconnectBeforeRender) => {
    const { pending, container, element } = await pendingDiagram("Reconnected diagram");
    if (!disconnectBeforeRender) {
      pending.resolve(svg);
      await waitForImage(element);
    }
    await disconnect(element);
    if (disconnectBeforeRender) {
      pending.resolve(svg);
      await pending.promise;
      expect(createObjectURL).not.toHaveBeenCalled();
    } else {
      expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:mermaid-1");
    }

    container.append(element);
    const reconnectedUrl = disconnectBeforeRender ? "blob:mermaid-1" : "blob:mermaid-2";
    await waitFor(() => expect(imageSource(element)).toBe(reconnectedUrl));
    expect(renderSvg).toHaveBeenCalledTimes(1);
    expect(createObjectURL).toHaveBeenCalledTimes(disconnectBeforeRender ? 1 : 2);
    await disconnect(element);
    expect(revokeObjectURL).toHaveBeenCalledWith(reconnectedUrl);
    expect(revokeObjectURL).toHaveBeenCalledTimes(createObjectURL.mock.calls.length);
  },
);

it("keeps the mounted view when the element moves within a task", async () => {
  const { container, element, diagram } = await mount("Moved diagram");
  const imageUrl = await waitForImage(element);
  container.append(element);
  element.remove();
  container.prepend(element);
  await Promise.resolve();
  expect(diagrams.get(element)).toBe(diagram);
  expect(imageSource(element)).toBe(imageUrl);
  expect(revokeObjectURL).not.toHaveBeenCalled();
});

it("does not mount a view that loads after the element left", async () => {
  const loaded = Promise.withResolvers<MarkdownViews["mermaid"]>();
  removeViews();
  removeViews = registerViews({ mermaid: () => loaded.promise });
  const { elements } = insert(`\`\`\`mermaid\n${source("Late view")}\`\`\``);
  await disconnect(elements[0]!);
  loaded.resolve(view);
  await loaded.promise;
  await Promise.resolve();
  expect(diagrams.size).toBe(0);
  expect(renderSvg).not.toHaveBeenCalled();
});

it("draws a diagram of a message that arrives once its fence is closed, and keeps it", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const [text, setText] = state("");
  const messageKey = "streamed-diagram";
  const target = document.createElement("div");
  const { container, unmount } = mountRef<HTMLElement>(() => {
    const show = createMarkdownRef(() => ({
      content: {
        messageKey,
        source: text(),
        parts: toStreamingMarkdownDomParts(text(), {}, messageKey),
      },
    }));
    const enhance = markdownBlocksRef(() => true);
    return (element) => {
      show(element);
      enhance(element);
    };
  }, target);
  containers.add(container);
  onTestFinished(unmount);
  const stream = async (next: string) => {
    setText(next);
    TestBed.tick();
    await vi.dynamicImportSettled();
  };
  const original = source("Arriving");
  const opening = "Before\n\n```mermaid\n";
  const fence = opening + original;

  for (const end of [fence.length - 12, fence.length]) {
    await stream(fence.slice(0, end));
    expect(target.querySelector("pre code")?.textContent).toBe(fence.slice(opening.length, end));
    expect(target.querySelector("openclaw-mermaid")).toBeNull();
  }
  await stream(`${fence}\`\`\`\n\nGrow`);
  await waitFor(() => expect(target.querySelector("openclaw-mermaid")).not.toBeNull());
  const element = target.querySelector("openclaw-mermaid")!;
  const imageUrl = await waitForImage(element);
  expect(element.source).toBe(original);

  await stream(`${fence}\`\`\`\n\nGrowing text`);
  expect(target.textContent).toContain("Growing text");
  expect(target.querySelector("openclaw-mermaid")).toBe(element);
  expect(imageSource(element)).toBe(imageUrl);
  expect(renderSvg).toHaveBeenCalledTimes(1);

  await stream(`Before\n\n\`\`\`mermaid\n${source("Edited")}\`\`\`\n\nGrowing text`);
  await waitFor(() => expect(renderSvg).toHaveBeenCalledTimes(2));
  expect(element.isConnected).toBe(false);
  expect(revokeObjectURL).toHaveBeenCalledWith(imageUrl);
  await waitForImage(target.querySelector("openclaw-mermaid")!);
});

it("ignores a picture that fails after it was replaced", async () => {
  const { element, diagram } = await mount("Replaced picture");
  const replaced = await waitForImage(element);
  changeDiagram(element, "theme", "");
  await waitFor(() => expect(imageSource(element)).toBe("blob:mermaid-2"));
  diagram.imageFailed(replaced);
  expect(diagram.status()).toBe("ready");
  diagram.imageFailed("blob:mermaid-2");
  expect(diagram.status()).toBe("imageError");
});

it("shares concurrent layout work while each displayed diagram owns its URL", async () => {
  const { pending, elements } = await pendingDiagram("Shared layout", 2);
  expect(renderSvg).toHaveBeenCalledTimes(1);
  pending.resolve(svg.replace("<text>", "<desc>Shared meaning</desc><text>"));
  const [firstUrl, secondUrl] = await Promise.all(elements.map(waitForImage));
  expect(firstUrl).not.toBe(secondUrl);

  await disconnect(elements[0]!);
  expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith(firstUrl);
  expect(imageSource(elements[1]!)).toBe(secondUrl);
  expect(revokeObjectURL).not.toHaveBeenCalledWith(secondUrl);
});

it("keeps escaped metadata as text and restores the expanded view with the next image", async () => {
  const title = '<img src=x onerror="alert(1)"> 🦞';
  const description = "<script>alert(1)</script> describes the diagram, not executable markup.";
  const escape = (text: string) =>
    text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  renderSvg.mockResolvedValueOnce(
    svg.replace(
      "<text>",
      `<title>${escape(title)}</title><desc>${escape(description)}</desc><text>`,
    ),
  );
  const { element, diagram } = await mount("Escaped metadata");
  await waitForImage(element);
  expect(diagram.title()).toBe(title);
  expect(diagram.image()?.description).toBe(description);
  expect(element.querySelector("script")).toBeNull();
  diagram.expand();
  expect(diagram.expanded()).toBe(true);
  diagram.closeExpanded();
  expect(diagram.expanded()).toBe(false);
  diagram.expand();

  const replacement = Promise.withResolvers<string>();
  renderSvg.mockReturnValueOnce(replacement.promise);
  element.source = source("No metadata replacement");
  expect(diagram.expanded()).toBe(false);
  expect(diagram.title()).toBe("Mermaid diagram");
  replacement.resolve(svg);
  await waitForImage(element);
  expect(diagram.expanded()).toBe(true);
  expect(diagram.image()?.description).toBe("");
});
