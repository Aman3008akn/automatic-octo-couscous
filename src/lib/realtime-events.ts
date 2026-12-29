export const REALTIME_TOPICS = {
  orders: "cartygo:live-orders",
  support: "cartygo:live-support",
  catalog: "cartygo:live-catalog",
  resellers: "cartygo:live-resellers",
  presence: "cartygo:presence",
} as const;

export type RealtimeTopicKey = Exclude<keyof typeof REALTIME_TOPICS, "presence">;

export type RealtimeEventName =
  | "orders.updated"
  | "support.updated"
  | "catalog.updated"
  | "reviews.updated"
  | "banners.updated"
  | "resellers.updated"
  | "payouts.updated";

export interface RealtimeEventPayload {
  entityId?: string;
  orderNumber?: string;
  productId?: string;
  slug?: string;
  ts: number;
}
