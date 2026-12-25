import { expect, it, vi } from "vitest";
import { resolveContextWindowControl, type ContextWindowOptions } from "./context-window";

const sessionKey = "agent:main:synthetic";

it("selects context sizes in numeric order and follows the updated selection", () => {
  const onSelect = vi.fn(async (_next: string, _sessionKey: string) => {});
  const options: ContextWindowOptions = {
    options: [
      { id: "1m", label: "1M", contextWindow: 1_000_000 },
      { id: "272k", label: "272K", contextWindow: 272_000 },
    ],
    selected: "272k",
    disabled: false,
    onSelect,
  };
  const control = resolveContextWindowControl(options, sessionKey);
  expect(control?.text).toBe("272K");
  expect(control?.label).toMatch(/^Context window:/);
  expect(control?.options.map((option) => option.label)).toEqual(["272K", "1M"]);
  control?.select("272k");
  control?.select("unknown");
  expect(onSelect).not.toHaveBeenCalled();
  control?.select("1m");
  expect(onSelect).toHaveBeenCalledExactlyOnceWith("1m", sessionKey);

  const blocked = resolveContextWindowControl(
    { ...options, selected: "1m", disabled: true },
    sessionKey,
  );
  expect(blocked).toMatchObject({ text: "1M", disabled: true });
  expect(blocked?.options[1]).toMatchObject({ id: "1m", selected: true });
  blocked?.select("272k");
  expect(onSelect).toHaveBeenCalledTimes(1);
  expect(resolveContextWindowControl({ ...options, selected: "gone" }, sessionKey)).toBeNull();
});
