"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  REALTIME_TOPICS,
  type RealtimeEventPayload,
  type RealtimeTopicKey,
} from "@/lib/realtime-events";

type TopicListener = (
  topic: RealtimeTopicKey,
  event: string,
  payload: RealtimeEventPayload
) => void;

interface RealtimeContextValue {
  wsConnected: boolean;
  onlineUsersCount: number;
  lastEventAt: number | null;
  subscribe: (topics: readonly RealtimeTopicKey[], listener: TopicListener) => () => void;
}

const RealtimeContext = createContext<RealtimeContextValue>({
  wsConnected: false,
  onlineUsersCount: 0,
  lastEventAt: null,
  subscribe: () => () => {},
});

const BROADCAST_TOPICS: readonly RealtimeTopicKey[] = [
  "orders",
  "support",
  "catalog",
  "resellers",
];

function getTabPresenceKey() {
  const storageKey = "cartygo.ws.tabId";
  try {
    const existing = sessionStorage.getItem(storageKey);
    if (existing) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `tab-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    sessionStorage.setItem(storageKey, generated);
    return generated;
  } catch {
    return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }
}

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const [wsConnected, setWsConnected] = useState(false);
  const [onlineUsersCount, setOnlineUsersCount] = useState(0);
  const [lastEventAt, setLastEventAt] = useState<number | null>(null);

  const listenersRef = useRef<Map<RealtimeTopicKey, Set<TopicListener>>>(new Map());

  const subscribe = useCallback(
    (topics: readonly RealtimeTopicKey[], listener: TopicListener) => {
      for (const topic of topics) {
        let set = listenersRef.current.get(topic);
        if (!set) {
          set = new Set();
          listenersRef.current.set(topic, set);
        }
        set.add(listener);
      }

      return () => {
        for (const topic of topics) {
          listenersRef.current.get(topic)?.delete(listener);
        }
      };
    },
    []
  );

  useEffect(() => {
    const supabase = createClient();
    const presenceKey = getTabPresenceKey();
    const channels: ReturnType<typeof supabase.channel>[] = [];

    const presenceChannel = supabase.channel(REALTIME_TOPICS.presence, {
      config: { presence: { key: presenceKey } },
    });

    presenceChannel
      .on("presence", { event: "sync" }, () => {
        const state = presenceChannel.presenceState();
        setOnlineUsersCount(Math.max(1, Object.keys(state).length));
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          setWsConnected(true);
          try {
            await presenceChannel.track({ onlineAt: Date.now() });
          } catch {
            // Presence tracking is best-effort.
          }
        } else if (status === "CLOSED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setWsConnected(false);
        }
      });

    channels.push(presenceChannel);

    for (const topic of BROADCAST_TOPICS) {
      const channel = supabase
        .channel(REALTIME_TOPICS[topic])
        .on("broadcast", { event: "*" }, (message) => {
          const payload = (message.payload ?? { ts: Date.now() }) as RealtimeEventPayload;
          const eventName = message.event || `${topic}.updated`;
          setLastEventAt(Date.now());
          const topicListeners = listenersRef.current.get(topic);
          if (topicListeners) {
            for (const cb of topicListeners) {
              cb(topic, eventName, payload);
            }
          }
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            setWsConnected(true);
          }
        });
      channels.push(channel);
    }

    return () => {
      for (const ch of channels) {
        void supabase.removeChannel(ch);
      }
    };
  }, []);

  const value = useMemo(
    () => ({ wsConnected, onlineUsersCount, lastEventAt, subscribe }),
    [wsConnected, onlineUsersCount, lastEventAt, subscribe]
  );

  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime() {
  return useContext(RealtimeContext);
}

/**
 * Subscribe to live WebSocket topics and invoke `onRefresh` with debouncing.
 * Also syncs when the browser tab regains focus or network connectivity.
 */
export function useRealtimeRefresh(
  topics: readonly RealtimeTopicKey[],
  onRefresh: () => void,
  options?: {
    debounceMs?: number;
    enabled?: boolean;
    refreshOnFocus?: boolean;
    filter?: (payload: RealtimeEventPayload, event: string, topic: RealtimeTopicKey) => boolean;
  }
) {
  const { subscribe } = useRealtime();
  const refreshRef = useRef(onRefresh);
  const filterRef = useRef(options?.filter);
  refreshRef.current = onRefresh;
  filterRef.current = options?.filter;

  const debounceMs = options?.debounceMs ?? 250;
  const enabled = options?.enabled ?? true;
  const refreshOnFocus = options?.refreshOnFocus ?? true;
  const topicsKey = topics.join(",");

  useEffect(() => {
    if (!enabled || !topicsKey) return;
    const topicList = topicsKey.split(",") as RealtimeTopicKey[];
    let timer: ReturnType<typeof setTimeout> | null = null;

    const trigger = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        refreshRef.current();
      }, debounceMs);
    };

    const unsubscribe = subscribe(topicList, (topic, event, payload) => {
      if (filterRef.current && !filterRef.current(payload, event, topic)) return;
      trigger();
    });

    const handleVisibilityOrOnline = () => {
      if (document.visibilityState === "visible") trigger();
    };

    if (refreshOnFocus) {
      window.addEventListener("focus", handleVisibilityOrOnline);
      window.addEventListener("online", handleVisibilityOrOnline);
    }

    return () => {
      if (timer) clearTimeout(timer);
      unsubscribe();
      if (refreshOnFocus) {
        window.removeEventListener("focus", handleVisibilityOrOnline);
        window.removeEventListener("online", handleVisibilityOrOnline);
      }
    };
  }, [subscribe, topicsKey, debounceMs, enabled, refreshOnFocus]);
}

/** Drop-in WebSocket refresher for Next.js Server Components (`router.refresh()`). */
export function LiveRefresher({
  topics,
  productId,
  orderNumber,
  refreshOnFocus = false,
}: {
  topics: readonly RealtimeTopicKey[];
  productId?: string;
  orderNumber?: string;
  refreshOnFocus?: boolean;
}) {
  const router = useRouter();
  useRealtimeRefresh(topics, () => router.refresh(), {
    refreshOnFocus,
    filter: (payload) => {
      if (productId && payload.productId && payload.productId !== productId) return false;
      if (orderNumber && payload.orderNumber && payload.orderNumber !== orderNumber) return false;
      return true;
    },
  });
  return null;
}

/** Live WebSocket connection status badge for Admin, Seller, and Order pages. */
export function LiveStatusBadge({ label = "Live WS" }: { label?: string }) {
  const { wsConnected } = useRealtime();
  return (
    <span
      title={wsConnected ? "WebSocket connected — updates automatically" : "Connecting live WebSocket…"}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider ${
        wsConnected
          ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700"
          : "border-amber-500/35 bg-amber-500/10 text-amber-800"
      }`}
    >
      <span className="relative flex h-2 w-2">
        {wsConnected && (
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
        )}
        <span
          className={`relative inline-flex rounded-full h-2 w-2 ${
            wsConnected ? "bg-emerald-500" : "bg-amber-500"
          }`}
        />
      </span>
      <span>{wsConnected ? label : "Connecting…"}</span>
    </span>
  );
}
