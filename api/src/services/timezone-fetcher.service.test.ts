import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.hoisted(() => vi.fn());
vi.mock("axios", async (importOriginal) => {
  const actual = await importOriginal<typeof import("axios")>();
  return { ...actual, default: { ...actual.default, get } };
});
vi.mock("../env.js", () => ({ env: {} }));

const { TimezoneFetcher } = await import("./timezone-fetcher.service.js");

const logger = { info() {}, warn() {} } as any;
const proxy = "http://user:pass@proxy.example:8000";

describe("TimezoneFetcher", () => {
  beforeEach(() => {
    get.mockReset();
  });

  it("retries a proxied lookup that timed out instead of falling back", async () => {
    let round = 0;
    get.mockImplementation(async (url: string) => {
      if (url.includes("ipinfo")) round++;
      if (round < 2) throw new Error("timeout of 5000ms exceeded");
      return { data: url.includes("ipinfo") ? { timezone: "America/Chicago" } : {} };
    });
    expect(await new TimezoneFetcher(logger).getTimezone(proxy, "UTC")).toBe("America/Chicago");
  });

  it("takes the zone from the second service when the first fails", async () => {
    get.mockImplementation(async (url: string) => {
      if (!url.includes("ipwho.is")) throw new Error("timeout of 5000ms exceeded");
      return { data: { success: true, timezone: { id: "America/Denver" } } };
    });
    expect(await new TimezoneFetcher(logger).getTimezone(proxy, "UTC")).toBe("America/Denver");
  });

  it("falls back after one round on a direct connection", async () => {
    get.mockImplementation(async () => {
      throw new Error("timeout of 2000ms exceeded");
    });
    expect(await new TimezoneFetcher(logger).getTimezone(undefined, "UTC")).toBe("UTC");
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("falls back after every proxied attempt failed", async () => {
    get.mockImplementation(async () => {
      throw new Error("timeout of 5000ms exceeded");
    });
    expect(await new TimezoneFetcher(logger).getTimezone(proxy, "UTC")).toBe("UTC");
    expect(get).toHaveBeenCalledTimes(4);
  });
});
