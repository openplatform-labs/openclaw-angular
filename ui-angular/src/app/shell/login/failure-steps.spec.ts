import { splitStep, type StepPart } from "./failure-steps";

const text = (parts: StepPart[]) =>
  parts.map((part) => ("command" in part ? `[${part.command}]` : part.text)).join("");

describe("splitStep", () => {
  it("marks commands where the sentence has them, whatever their order in the list", () => {
    const step = {
      text: "Run openclaw status, then openclaw gateway run.",
      commands: ["openclaw gateway run", "openclaw status"],
    };
    expect(text(splitStep(step))).toBe("Run [openclaw status], then [openclaw gateway run].");
  });

  it("prefers the longer of two commands at one place and adds the other at the end", () => {
    const step = {
      text: "Run openclaw dashboard --no-open now.",
      commands: ["openclaw dashboard", "openclaw dashboard --no-open"],
    };
    expect(text(splitStep(step))).toBe(
      "Run [openclaw dashboard --no-open] now. [openclaw dashboard]",
    );
  });

  it("adds a command that the translation left out", () => {
    expect(text(splitStep({ text: "Start it.", commands: ["openclaw gateway run"] }))).toBe(
      "Start it. [openclaw gateway run]",
    );
  });
});
