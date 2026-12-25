import { TestBed } from "@angular/core/testing";
import type { McpServerSummary } from "@ui/lib/config/mcp-servers.ts";
import { createConfigViewState } from "@ui/pages/config/view-state.ts";
import { onTestFinished } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { flush } from "../../agents/state/testing/page-root";
import {
  buttonNamed,
  change,
  errorOf,
  flip,
  found,
  press,
} from "../security/testing/settings-rows";
import { type McpEditorConfig, McpServerEditor } from "./mcp-server-editor";
import { editArgs } from "./server-args";

const schema = {
  type: "object",
  properties: {
    mcp: {
      type: "object",
      properties: {
        servers: {
          type: "object",
          additionalProperties: {
            type: "object",
            properties: {
              command: { type: "string" },
              args: { type: "array", items: { type: "string" } },
              url: { type: "string" },
              auth: { type: "string", const: "oauth" },
              transport: { type: "string" },
            },
            additionalProperties: { type: "string" },
          },
        },
      },
    },
  },
};

function render(
  servers: Record<string, unknown>,
  name: string,
  transport: McpServerSummary["transport"],
  showAdvancedSettings = false,
) {
  prepareJsdomForCarbon();
  const onFormPatch = vi.fn((_path: Array<string | number>, _value: unknown) => true);
  const onFormRemove = vi.fn((_path: Array<string | number>) => true);
  const onAppearanceChange = vi.fn();
  const renamed = vi.fn();
  const config = {
    schema,
    uiHints: {},
    formValue: { mcp: { servers } },
    onFormPatch,
    onFormRemove,
    viewState: createConfigViewState(),
    onViewStateChange: () => undefined,
    onAppearanceChange,
    showAdvancedSettings,
  } as unknown as McpEditorConfig;
  const fixture = TestBed.createComponent(McpServerEditor);
  fixture.componentRef.setInput("config", config);
  fixture.componentRef.setInput("server", {
    name,
    enabled: true,
    transport,
    target: "",
    auth: null,
    signIn: null,
    toolFilter: false,
    parallel: false,
    tls: null,
  } satisfies McpServerSummary);
  fixture.componentInstance.renamed.subscribe(renamed);
  const element: HTMLElement = fixture.nativeElement;
  document.body.append(element);
  onTestFinished(() => {
    fixture.destroy();
    element.remove();
  });
  flush();
  const field = <T extends HTMLInputElement | HTMLTextAreaElement = HTMLInputElement>(
    label: string,
  ) => found(element.querySelector<T>(`[aria-label="${label}"]`), label);
  return {
    element,
    fixture,
    config,
    field,
    error: (label: string) => errorOf(found(field(label).closest(".settings-row"), "row")),
    onFormPatch,
    onFormRemove,
    onAppearanceChange,
    renamed,
  };
}

describe("editArgs", () => {
  const saved = ["--stdio", "  --padded  ", "", "multi\nline", "--last "];

  it.each([
    [
      "changes only the edited line",
      "--stdio\n  --padded  \n\nmulti\nline\n --changed ",
      ["--stdio", "  --padded  ", "", "multi\nline", "--changed"],
    ],
    [
      "adds a line in front",
      "--first\n--stdio\n  --padded  \n\nmulti\nline\n--last ",
      ["--first", "--stdio", "  --padded  ", "", "multi\nline", "--last "],
    ],
    [
      "splits a touched argument into its lines",
      "--stdio\n  --padded  \n\nmulti\nline2\n--last ",
      ["--stdio", "  --padded  ", "", "multi", "line2", "--last "],
    ],
  ])("%s and keeps the others as saved", (_name, text, expected) => {
    expect(editArgs(saved, text)).toEqual(expected);
  });
});

describe("McpServerEditor", () => {
  it("edits arguments as lines and keeps spaces inside one argument", () => {
    const { field, onFormPatch, onFormRemove } = render(
      { local: { command: "npx", args: ["--stdio", "/My Files/a b.json"] } },
      "local",
      "stdio",
    );
    const args = field<HTMLTextAreaElement>("Arguments");
    expect(args.value).toBe("--stdio\n/My Files/a b.json");
    change(args, " --stdio \n\n/My Files/c d.json\n");
    expect(onFormPatch).toHaveBeenCalledWith(
      ["mcp", "servers", "local", "args"],
      ["--stdio", "/My Files/c d.json"],
    );
    change(args, "  ");
    expect(onFormRemove).toHaveBeenCalledWith(["mcp", "servers", "local", "args"]);
  });

  it("explains why a blank command was restored and accepts a replacement", () => {
    const { field, error, onFormPatch } = render({ local: { command: "npx" } }, "local", "stdio");
    const command = field("Command");
    change(command, "   ");
    expect(onFormPatch).not.toHaveBeenCalled();
    expect(command.value).toBe("npx");
    const reason =
      "OpenClaw kept the previous command because this MCP server needs one to start. Enter a replacement command.";
    expect(error("Command")).toBe(reason);
    expect(command.getAttribute("aria-description")).toBe(reason);
    change(command, "uvx");
    expect(onFormPatch).toHaveBeenCalledWith(["mcp", "servers", "local", "command"], "uvx");
    expect(error("Command")).toBe("");
  });

  it("renames by moving the entry and reports the new name", () => {
    const { field, onFormPatch, renamed } = render(
      { docs: { url: "https://mcp.test" }, other: { url: "https://other.test" } },
      "docs",
      "streamable-http",
    );
    change(field("Name"), "renamed");
    expect(onFormPatch).toHaveBeenCalledWith(["mcp", "servers"], {
      other: { url: "https://other.test" },
      renamed: { url: "https://mcp.test" },
    });
    expect(renamed).toHaveBeenCalledWith("renamed");
  });

  it.each([
    ["other", "An MCP server named “other” already exists. Choose an unused name."],
    [
      ".notes",
      "Start the name with A–Z, a–z, or 0–9. After that, you can also use dots, dashes, and underscores.",
    ],
  ])("refuses the name %s and restores the field", (next, reason) => {
    const { field, error, onFormPatch } = render(
      { docs: { url: "https://mcp.test" }, other: { url: "https://other.test" } },
      "docs",
      "streamable-http",
    );
    change(field("Name"), next);
    expect(onFormPatch).not.toHaveBeenCalled();
    expect(field("Name").value).toBe("docs");
    expect(error("Name")).toBe(reason);
  });

  it("does not carry a redacted credential to a new name", () => {
    const { field, error, onFormPatch } = render(
      { docs: { url: "https://mcp.test", headers: { Authorization: "__OPENCLAW_REDACTED__" } } },
      "docs",
      "streamable-http",
    );
    change(field("Name"), "renamed");
    expect(onFormPatch).not.toHaveBeenCalled();
    expect(error("Name")).toBeTruthy();
  });

  it("lists only unnamed keys as custom entries and keeps the rest when adding one", () => {
    const docs = { url: "https://mcp.test", transport: "sse", vendor: "kept" };
    const { element, onFormPatch } = render({ docs }, "docs", "sse", true);
    const map = found(element.querySelector(".cfg-map"), "custom entries");
    const keys = [...map.querySelectorAll("input")].map((input) => input.value);
    expect(keys).toContain("vendor");
    expect(keys).not.toContain("url");
    expect(keys).not.toContain("transport");
    press(buttonNamed(map, "Add"));
    expect(onFormPatch).toHaveBeenCalledWith(["mcp", "servers", "docs"], {
      ...docs,
      "custom-1": "",
    });
  });

  it("writes OAuth as the literal the config expects, and removes it", () => {
    const off = render({ docs: { url: "https://mcp.test" } }, "docs", "streamable-http");
    const toggle = found(off.element.querySelector("cds-toggle"), "OAuth");
    expect(toggle.toggled).toBe(false);
    flip(toggle);
    const path = ["mcp", "servers", "docs", "auth"];
    expect(off.onFormPatch).toHaveBeenCalledWith(path, "oauth");
    const on = render({ docs: { url: "https://mcp.test", auth: "oauth" } }, "docs", "sse");
    const saved = found(on.element.querySelector("cds-toggle"), "OAuth");
    expect(saved.toggled).toBe(true);
    flip(saved);
    expect(on.onFormRemove).toHaveBeenCalledWith(path);
  });

  it("locks its fields while the configuration cannot be changed", () => {
    const { field, fixture, config } = render({ local: { command: "npx" } }, "local", "stdio");
    expect(field("Command").disabled).toBe(false);
    fixture.componentRef.setInput("config", { ...config, mutationAllowed: false });
    flush();
    for (const label of ["Name", "Command", "Arguments"]) {
      expect(field(label).disabled).toBe(true);
    }
  });
});
