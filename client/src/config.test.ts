import { describe, expect, it } from "vitest";
import { config } from "../vite.config.js";

describe("Vite config", () => {
  it("proxies /api to the local server", () => {
    const proxy = config.server?.proxy;
    expect(proxy).toBeDefined();
    expect(proxy && typeof proxy !== "function" ? proxy["/api"] : undefined).toMatchObject({
      target: "http://localhost:4000",
    });
  });
});
