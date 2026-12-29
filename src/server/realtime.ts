import {
  REALTIME_TOPICS,
  type RealtimeEventName,
  type RealtimeEventPayload,
  type RealtimeTopicKey,
} from "../lib/realtime-events";

type BroadcastItem = {
  topic: RealtimeTopicKey;
  event: RealtimeEventName;
  payload?: Omit<RealtimeEventPayload, "ts">;
};

/**
 * Push lightweight invalidation events over Supabase Realtime HTTP Broadcast.
 * Never embeds PII; authenticated clients react by fetching fresh MongoDB state.
 */
export async function broadcastRealtimeBatch(items: BroadcastItem[]) {
  if (!items.length) return;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return;

  const ts = Date.now();
  try {
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        messages: items.map((item) => ({
          topic: REALTIME_TOPICS[item.topic],
          event: item.event,
          payload: { ...(item.payload ?? {}), ts },
        })),
      }),
      signal: AbortSignal.timeout(2500),
    });
  } catch (error) {
    console.warn(
      "Realtime broadcast skipped:",
      error instanceof Error ? error.message : "Unknown error"
    );
  }
}

export function broadcastRealtime(
  topic: RealtimeTopicKey,
  event: RealtimeEventName,
  payload?: Omit<RealtimeEventPayload, "ts">
) {
  return broadcastRealtimeBatch([{ topic, event, payload }]);
}
