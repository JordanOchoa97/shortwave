import { createRequire } from "node:module";
import { expect, it } from "vitest";

it("resolves react-is to the same React version from Recharts", () => {
  const fromFrontend = createRequire(import.meta.url);
  const fromRecharts = createRequire(fromFrontend.resolve("recharts"));
  expect(fromRecharts("react-is/package.json").version).toBe(fromRecharts("react/package.json").version);
});
