import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REALTIME_TOPICS } from "../src/lib/realtime-events";
import { broadcastRealtime, broadcastRealtimeBatch } from "../src/server/realtime";

describe("realtime broadcast helper", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.unstubAllEnvs();
  });

  it("posts non-PII invalidation messages to Supabase Realtime broadcast API", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    global.fetch = fetchMock;

    await broadcastRealtime("orders", "orders.updated", { orderNumber: "CTG-2026-10001" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://example.supabase.co/realtime/v1/api/broadcast");
    const parsedBody = JSON.parse(String(init?.body));
    expect(parsedBody.messages).toHaveLength(1);
    expect(parsedBody.messages[0]).toMatchObject({
      topic: REALTIME_TOPICS.orders,
      event: "orders.updated",
      payload: { orderNumber: "CTG-2026-10001" },
    });
    expect(typeof parsedBody.messages[0].payload.ts).toBe("number");
  });

  it("skips cleanly without throwing when env credentials are missing or fetch fails", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const fetchMock = vi.fn();
    global.fetch = fetchMock;

    await broadcastRealtimeBatch([{ topic: "catalog", event: "catalog.updated" }]);
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    global.fetch = vi.fn().mockRejectedValue(new Error("network down"));

    await expect(
      broadcastRealtime("support", "support.updated", { entityId: "abc" })
    ).resolves.toBeUndefined();
  });
});
