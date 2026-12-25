import { usageTotals } from "../state/testing/usage-fixture";
import { all, mountPart, text, texts } from "../testing/mount-part";
import { CostBreakdown } from "./cost-breakdown";

it("shows what tokens and costs consist of", async () => {
  const totals = usageTotals(100, 3, {
    input: 10,
    output: 10,
    cacheRead: 80,
    inputCost: 1,
    outputCost: 2,
  });
  const { root, set } = await mountPart(CostBreakdown, { totals, metric: "tokens" });
  const widths = () => all(root, ".cost-segment").map((part) => part.style.width);
  expect(texts(root, ".legend-item")).toEqual([
    "Output 10",
    "Input 10",
    "Cache write 0",
    "Cache read 80",
  ]);
  expect(widths()).toEqual(["10%", "10%", "0%", "80%"]);
  expect(text(root, ".cost-breakdown-total")).toBe("Total: 100");

  await set({ metric: "cost" });
  expect(widths()).toEqual(["66.7%", "33.3%", "0%", "0%"]);
  expect(text(root, ".cost-breakdown-header")).toBe("Cost by type");
  expect(text(root, ".cost-breakdown-total")).toBe("Total: $3.00");

  await set({ totals: usageTotals(100, 0, { missingCostEntries: 2 }) });
  expect(text(root, ".cost-breakdown-header")).toBe("Known cost by type");
  expect(widths()).toEqual(["0%", "0%", "0%", "0%"]);
  expect(text(root, ".cost-breakdown-total")).toBe("Total: Unpriced");
});
