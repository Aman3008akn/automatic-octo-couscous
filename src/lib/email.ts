import nodemailer from "nodemailer";
import { getPublicAppUrl } from "./app-url";

interface OrderItemEmailData {
  title: string;
  quantity: number;
  unitPriceCents: number;
  sku?: string | null;
}

interface OrderEmailAddress {
  line1: string;
  line2?: string | null;
  city: string;
  state?: string | null;
  postalCode: string;
  country: string;
  phone?: string | null;
}

interface SendOrderConfirmationParams {
  toEmail: string;
  customerName: string;
  orderNumber: string;
  items: OrderItemEmailData[];
  totalCents: number;
  paymentMethod: string;
  shippingAddress: OrderEmailAddress;
  expectedDeliveryAt?: Date | string;
}

interface SendAfterSalesEmailParams {
  toEmail: string;
  customerName: string;
  orderNumber: string;
  type: "RETURN" | "REPLACEMENT";
  status: "REQUESTED" | "APPROVED" | "REJECTED" | "COMPLETED";
  reason: string;
  adminNote?: string | null;
}

interface SendDeliveryDelayEmailParams {
  customerEmail?: string | null;
  customerName: string;
  customerPhone?: string | null;
  orderNumber: string;
  ticketNumber: string;
  expectedDeliveryAt: Date | string;
  note?: string | null;
}

interface SendSupportTicketEmailParams {
  toEmail: string;
  recipientName: string;
  ticketNumber: string;
  category: string;
  subjectLine: string;
  message: string;
  orderNumber?: string | null;
  adminReply?: string | null;
  status?: string;
}

interface SendOrderCancellationParams {
  toEmail: string;
  customerName: string;
  orderNumber: string;
  reason?: string;
  paymentMethod?: string | null;
  totalCents: number;
}

interface SendOrderStatusUpdateParams {
  toEmail: string;
  customerName: string;
  orderNumber: string;
  status: string;
  trackingNumber?: string;
  carrier?: string;
}

interface SendResellerDecisionEmailParams {
  toEmail: string;
  recipientName: string;
  businessName: string;
  reason?: string;
}

export type EmailDeliveryResult =
  | { ok: true; messageId?: string }
  | { ok: false; error: string };

const NON_DELIVERABLE_DOMAIN_RE = /\.(admin|local|test|invalid|localhost)$/i;

export function isDeliverableEmail(email?: string | null): boolean {
  if (!email) return false;
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf("@");
  if (atIndex <= 0 || atIndex === trimmed.length - 1) return false;
  const domain = trimmed.slice(atIndex + 1);
  return !NON_DELIVERABLE_DOMAIN_RE.test(domain);
}

/** Resolve recipient email and display name from an order's shipping snapshot or account user. */
export function resolveOrderNotificationRecipient(order: {
  shippingAddress: unknown;
  user?: { name?: string | null; email?: string | null } | null;
}) {
  const addressSnapshot = order.shippingAddress as { email?: string; customerName?: string } | null;
  const recipientEmail =
    (addressSnapshot?.email && isDeliverableEmail(addressSnapshot.email) ? addressSnapshot.email : null) ||
    order.user?.email ||
    undefined;
  const customerName =
    addressSnapshot?.customerName ||
    order.user?.name ||
    recipientEmail?.split("@")[0] ||
    "Customer";

  return { recipientEmail, customerName };
}

// Helper to get or create nodemailer transporter
function getTransporter() {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER?.trim();
  const rawPass = process.env.SMTP_PASS?.trim();
  const pass = host?.toLowerCase().includes("gmail")
    ? rawPass?.replace(/\s+/g, "")
    : rawPass;

  if (host && user && pass) {
    return nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
    });
  }

  // Development fallback: transport that logs to console
  return null;
}

function getFromEmail() {
  const user = process.env.SMTP_USER?.trim();
  return process.env.SMTP_FROM?.trim() || (user ? `"Cartygo Marketplace" <${user}>` : `"Cartygo Marketplace" <orders@cartygo.com>`);
}

function getAppUrl() {
  return getPublicAppUrl();
}

function formatINR(cents: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

export function resolveSupportDeskEmail() {
  return (
    process.env.SUPPORT_EMAIL?.trim() ||
    process.env.SMTP_USER?.trim() ||
    "admindesk@cartygo.com"
  );
}

function renderCartygoEmailShell({
  title,
  bannerLabel,
  accentColor,
  bodyHtml,
  footerNote,
}: {
  title: string;
  bannerLabel: string;
  accentColor: string;
  bodyHtml: string;
  footerNote?: string;
}) {
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>${title}</title>
      </head>
      <body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
        <div style="max-width: 600px; margin: 24px auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #E2E8F0; box-shadow: 0 4px 20px rgba(0,0,0,0.05);">
          <div style="background: #0B101D; padding: 26px 32px; text-align: center; border-bottom: 3px solid ${accentColor};">
            <div style="font-size: 26px; font-weight: 900; letter-spacing: 1px; color: #ffffff;">CARTYGO</div>
            <div style="color: ${accentColor}; font-size: 11px; text-transform: uppercase; letter-spacing: 2px; margin-top: 4px; font-weight: 700;">${bannerLabel}</div>
          </div>
          <div style="padding: 32px;">
            ${bodyHtml}
          </div>
          <div style="background: #F1F5F9; padding: 18px 32px; border-top: 1px solid #E2E8F0; text-align: center; font-size: 11px; color: #64748B; line-height: 1.5;">
            ${footerNote || "Customer Care: admindesk@cartygo.com • +91 8826817677 / +91 8840108332"}<br />
            © ${new Date().getFullYear()} Cartygo Marketplace Inc. All rights reserved.
          </div>
        </div>
      </body>
    </html>
  `;
}

/**
 * 1. Send Order Confirmation Email
 */
export async function sendOrderConfirmationEmail(params: SendOrderConfirmationParams) {
  const {
    toEmail,
    customerName,
    orderNumber,
    items,
    totalCents,
    paymentMethod,
    shippingAddress,
    expectedDeliveryAt,
  } = params;

  const expectedDateText = expectedDeliveryAt
    ? new Date(expectedDeliveryAt).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "within 7 days";

  const subject = `Order Confirmed: #${orderNumber} — Cartygo`;

  const itemsHtml = items
    .map(
      (item) => `
      <tr>
        <td style="padding: 12px 0; border-bottom: 1px solid #E2E8F0;">
          <strong style="color: #0F172A; font-size: 14px;">${item.title}</strong>
          ${item.sku ? `<div style="color: #64748B; font-size: 11px;">SKU: ${item.sku}</div>` : ""}
        </td>
        <td style="padding: 12px 0; text-align: center; border-bottom: 1px solid #E2E8F0; color: #334155; font-size: 13px;">
          x${item.quantity}
        </td>
        <td style="padding: 12px 0; text-align: right; border-bottom: 1px solid #E2E8F0; color: #0F172A; font-weight: bold; font-size: 14px;">
          ${formatINR(item.unitPriceCents * item.quantity)}
        </td>
      </tr>
    `
    )
    .join("");

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>${subject}</title>
      </head>
      <body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
        <div style="max-width: 600px; margin: 24px auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #E2E8F0; box-shadow: 0 4px 20px rgba(0,0,0,0.05);">
          
          <!-- Header Bar -->
          <div style="background: #0B101D; padding: 28px 32px; text-align: center; border-bottom: 3px solid #E8A33D;">
            <div style="font-size: 26px; font-weight: 900; letter-spacing: 1px; color: #ffffff;">CARTYGO</div>
            <div style="color: #E8A33D; font-size: 11px; text-transform: uppercase; letter-spacing: 2px; margin-top: 4px; font-weight: 700;">Verified Reseller Marketplace</div>
          </div>

          <!-- Hero Success -->
          <div style="padding: 32px 32px 20px 32px; text-align: center;">
            <div style="display: inline-block; background: #ECFDF5; border: 1px solid #A7F3D0; border-radius: 50%; width: 56px; height: 56px; line-height: 56px; font-size: 26px; margin-bottom: 16px;">
              ✓
            </div>
            <h1 style="margin: 0; font-size: 22px; font-weight: 800; color: #0F172A;">Thank You for Your Order!</h1>
            <p style="margin: 8px 0 0 0; color: #475569; font-size: 14px;">
              Hi ${customerName}, your order has been successfully placed and verified.
            </p>
          </div>

          <!-- Order Summary Badge -->
          <div style="margin: 0 32px; background: #F1F5F9; border-radius: 12px; padding: 16px 20px; display: flex; justify-content: space-between; align-items: center;">
            <div>
              <div style="font-size: 11px; color: #64748B; text-transform: uppercase; font-weight: 700;">Order Reference</div>
              <div style="font-size: 16px; font-weight: 800; color: #0F172A; font-family: monospace; margin-top: 2px;">#${orderNumber}</div>
            </div>
            <div style="text-align: right;">
              <div style="font-size: 11px; color: #64748B; text-transform: uppercase; font-weight: 700;">Payment Mode</div>
              <div style="font-size: 13px; font-weight: 700; color: #0066FF; margin-top: 2px;">${paymentMethod === "COD" ? "Cash on Delivery" : "Online Payment (Card)"}</div>
            </div>
          </div>

          <!-- Items Table -->
          <div style="padding: 24px 32px;">
            <h3 style="margin: 0 0 12px 0; font-size: 14px; font-weight: 700; color: #0F172A; text-transform: uppercase; letter-spacing: 0.5px;">Ordered Items</h3>
            <table style="width: 100%; border-collapse: collapse;">
              <thead>
                <tr style="border-bottom: 2px solid #CBD5E1;">
                  <th style="text-align: left; padding-bottom: 8px; color: #64748B; font-size: 11px; text-transform: uppercase;">Product</th>
                  <th style="text-align: center; padding-bottom: 8px; color: #64748B; font-size: 11px; text-transform: uppercase;">Qty</th>
                  <th style="text-align: right; padding-bottom: 8px; color: #64748B; font-size: 11px; text-transform: uppercase;">Total</th>
                </tr>
              </thead>
              <tbody>
                ${itemsHtml}
              </tbody>
              <tfoot>
                <tr>
                  <td colspan="2" style="padding-top: 16px; font-size: 15px; font-weight: 800; color: #0F172A;">Total Paid:</td>
                  <td style="padding-top: 16px; text-align: right; font-size: 18px; font-weight: 900; color: #D97706;">
                    ${formatINR(totalCents)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <!-- Shipping Address -->
          <div style="margin: 0 32px 24px 32px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 12px; padding: 16px;">
            <div style="font-size: 12px; font-weight: 800; color: #0F172A; margin-bottom: 6px; text-transform: uppercase;">Delivery Address:</div>
            <div style="font-size: 13px; color: #334155; line-height: 1.5;">
              <strong>${customerName}</strong><br />
              ${shippingAddress.line1}${shippingAddress.line2 ? `, ${shippingAddress.line2}` : ""}<br />
              ${shippingAddress.city}, ${shippingAddress.state || ""} - ${shippingAddress.postalCode}<br />
              Phone: ${shippingAddress.phone || "N/A"}
            </div>
          </div>

          <!-- Cartygo Service Promises -->
          <div style="margin: 0 32px 24px 32px; background: #FFFBEB; border: 1px solid #FDE68A; border-radius: 12px; padding: 16px;">
            <div style="font-size: 12px; font-weight: 800; color: #92400E; margin-bottom: 8px; text-transform: uppercase;">Cartygo Delivery &amp; Buyer Guarantees</div>
            <ul style="margin: 0; padding-left: 18px; font-size: 12px; color: #78350F; line-height: 1.7;">
              <li><strong>Delivery within 7 Days:</strong> Expected delivery by <strong>${expectedDateText}</strong>.</li>
              <li><strong>Mandatory Quality Check:</strong> Every product undergoes quality inspection before dispatch &amp; delivery.</li>
              <li><strong>1-Hour Cancellation Window:</strong> Cancel within 1 hour of ordering from My Orders (disabled after 1 hour).</li>
              <li><strong>72-Hour Return &amp; Replacement:</strong> Request replacement or return within 72 hours of delivery.</li>
              <li><strong>Delay &amp; Customer Care:</strong> If delivery is delayed, notify us anytime via <a href="${getAppUrl()}/orders/${orderNumber}" style="color: #92400E; font-weight: 700;">Track Order</a> or <a href="${getAppUrl()}/support" style="color: #92400E; font-weight: 700;">Customer Care</a>.</li>
            </ul>
          </div>

          <!-- CTA Button -->
          <div style="text-align: center; padding: 0 32px 32px 32px;">
            <a href="${getAppUrl()}/orders?placed=${orderNumber}" style="display: inline-block; background: #0B101D; color: #E8A33D; text-decoration: none; padding: 14px 28px; border-radius: 10px; font-weight: 800; font-size: 14px; letter-spacing: 0.5px;">
              TRACK YOUR ORDER →
            </a>
          </div>

          <!-- Footer Trust Guarantee -->
          <div style="background: #F1F5F9; padding: 20px 32px; border-top: 1px solid #E2E8F0; text-align: center; font-size: 12px; color: #64748B;">
            <div style="font-weight: 700; color: #0F172A; margin-bottom: 4px;">🛡️ Cartygo Quality Check &amp; Buyer Protection</div>
            Need help or delivery delayed? Contact Customer Care at admindesk@cartygo.com or +91 8826817677 / +91 8840108332.
            <div style="margin-top: 12px; font-size: 11px; color: #94A3B8;">
              © ${new Date().getFullYear()} Cartygo Marketplace Inc. All rights reserved.
            </div>
          </div>

        </div>
      </body>
    </html>
  `;

  return deliverEmail({
    to: toEmail,
    subject,
    html,
  });
}

/**
 * 2. Send Order Cancellation Email
 */
export async function sendOrderCancellationEmail(params: SendOrderCancellationParams) {
  const { toEmail, customerName, orderNumber, reason, paymentMethod, totalCents } = params;

  const subject = `Order Cancelled: #${orderNumber} — Cartygo`;

  const refundMessage =
    paymentMethod === "COD"
      ? "As this was a Cash on Delivery (COD) order, no money was charged."
      : `Your online payment of ${formatINR(totalCents)} will be automatically refunded to your original payment method within 3–5 business days.`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${subject}</title>
      </head>
      <body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
        <div style="max-width: 600px; margin: 24px auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #E2E8F0; box-shadow: 0 4px 20px rgba(0,0,0,0.05);">
          
          <!-- Header Bar -->
          <div style="background: #0B101D; padding: 28px 32px; text-align: center; border-bottom: 3px solid #EF4444;">
            <div style="font-size: 26px; font-weight: 900; letter-spacing: 1px; color: #ffffff;">CARTYGO</div>
            <div style="color: #F87171; font-size: 11px; text-transform: uppercase; letter-spacing: 2px; margin-top: 4px; font-weight: 700;">Order Cancellation Notice</div>
          </div>

          <!-- Content -->
          <div style="padding: 32px;">
            <div style="background: #FEF2F2; border: 1px solid #FECACA; border-radius: 12px; padding: 16px; margin-bottom: 24px;">
              <h2 style="margin: 0 0 6px 0; font-size: 16px; font-weight: 800; color: #991B1B;">Order #${orderNumber} Has Been Cancelled</h2>
              <p style="margin: 0; font-size: 13px; color: #7F1D1D;">
                Hi ${customerName}, your cancellation request for order <strong>#${orderNumber}</strong> has been processed successfully.
              </p>
            </div>

            <div style="font-size: 13px; color: #334155; line-height: 1.6; margin-bottom: 20px;">
              <strong>Refund Information:</strong><br />
              ${refundMessage}
            </div>

            ${
              reason
                ? `<div style="font-size: 13px; color: #64748B; margin-bottom: 24px;">
                    <strong>Reason for Cancellation:</strong> ${reason}
                   </div>`
                : ""
            }

            <div style="text-align: center; margin-top: 24px;">
              <a href="${getAppUrl()}" style="display: inline-block; background: #0B101D; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 700; font-size: 13px;">
                RETURN TO MARKETPLACE
              </a>
            </div>
          </div>

          <!-- Footer -->
          <div style="background: #F1F5F9; padding: 20px 32px; border-top: 1px solid #E2E8F0; text-align: center; font-size: 11px; color: #94A3B8;">
            Need help with your cancellation? Contact Cartygo Customer Care at admindesk@cartygo.com or +91 8826817677 / +91 8840108332.<br />
            © ${new Date().getFullYear()} Cartygo Marketplace Inc.
          </div>

        </div>
      </body>
    </html>
  `;

  return deliverEmail({
    to: toEmail,
    subject,
    html,
  });
}

/**
 * 3. Send Order Status Update Email (Paid, Fulfilling, Shipped, Delivered, Refunded)
 */
const ORDER_STATUS_EMAIL_CONFIG: Record<
  string,
  {
    subjectPrefix: string;
    banner: string;
    accentColor: string;
    heading: string;
    description: string;
    badgeBg: string;
    badgeBorder: string;
    badgeColor: string;
  }
> = {
  DELIVERED: {
    subjectPrefix: "Order Delivered",
    banner: "Order Delivered",
    accentColor: "#10B981",
    heading: "Your order has been delivered!",
    description: "has been delivered. We hope you love your purchase from Cartygo!",
    badgeBg: "#ECFDF5",
    badgeBorder: "#A7F3D0",
    badgeColor: "#065F46",
  },
  SHIPPED: {
    subjectPrefix: "Order Shipped",
    banner: "Order Shipped",
    accentColor: "#E8A33D",
    heading: "Your order is on the way!",
    description: "has been shipped and is on its way to your delivery address.",
    badgeBg: "#EFF6FF",
    badgeBorder: "#BFDBFE",
    badgeColor: "#1D4ED8",
  },
  FULFILLING: {
    subjectPrefix: "Order Being Prepared",
    banner: "Preparing Your Order",
    accentColor: "#E8A33D",
    heading: "Your order is being packed!",
    description: "is currently being prepared by the verified seller for dispatch.",
    badgeBg: "#EEF2FF",
    badgeBorder: "#C7D2FE",
    badgeColor: "#3730A3",
  },
  PAID: {
    subjectPrefix: "Payment Confirmed",
    banner: "Payment Verified",
    accentColor: "#10B981",
    heading: "Payment received for your order!",
    description: "payment has been confirmed and your order is queued for packing.",
    badgeBg: "#ECFDF5",
    badgeBorder: "#A7F3D0",
    badgeColor: "#065F46",
  },
  REFUNDED: {
    subjectPrefix: "Order Refunded",
    banner: "Refund Processed",
    accentColor: "#64748B",
    heading: "Your refund has been processed",
    description: "has been refunded back to your original payment method.",
    badgeBg: "#F1F5F9",
    badgeBorder: "#CBD5E1",
    badgeColor: "#334155",
  },
};

export async function sendOrderStatusUpdateEmail(params: SendOrderStatusUpdateParams) {
  const { toEmail, customerName, orderNumber, status, trackingNumber, carrier } = params;

  const cfg = ORDER_STATUS_EMAIL_CONFIG[status] ?? {
    subjectPrefix: `Order Update (${status})`,
    banner: "Order Status Update",
    accentColor: "#E8A33D",
    heading: "Your order status has been updated",
    description: `has been updated to ${status}.`,
    badgeBg: "#EEF2FF",
    badgeBorder: "#C7D2FE",
    badgeColor: "#3730A3",
  };

  const subject = `${cfg.subjectPrefix}: #${orderNumber} — Cartygo`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${subject}</title>
      </head>
      <body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
        <div style="max-width: 600px; margin: 24px auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #E2E8F0; box-shadow: 0 4px 20px rgba(0,0,0,0.05);">
          
          <div style="background: #0B101D; padding: 28px 32px; text-align: center; border-bottom: 3px solid ${cfg.accentColor};">
            <div style="font-size: 26px; font-weight: 900; letter-spacing: 1px; color: #ffffff;">CARTYGO</div>
            <div style="color: ${cfg.accentColor}; font-size: 11px; text-transform: uppercase; letter-spacing: 2px; margin-top: 4px; font-weight: 700;">${cfg.banner}</div>
          </div>

          <div style="padding: 32px;">
            <h2 style="margin: 0 0 10px 0; font-size: 20px; font-weight: 800; color: #0F172A;">
              ${cfg.heading}
            </h2>
            <p style="margin: 0 0 20px 0; font-size: 14px; color: #475569; line-height: 1.6;">
              Hi ${customerName}, your order <strong>#${orderNumber}</strong> ${cfg.description}
            </p>

            <div style="display: inline-block; padding: 8px 16px; border-radius: 20px; background: ${cfg.badgeBg}; border: 1px solid ${cfg.badgeBorder}; color: ${cfg.badgeColor}; font-weight: 800; font-size: 13px; margin-bottom: 24px;">
              ${status}
            </div>

            ${
              trackingNumber
                ? `<div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 14px; margin-bottom: 20px; font-size: 13px;">
                     <strong>Carrier:</strong> ${carrier || "Express Delivery"}<br />
                     <strong>Tracking ID:</strong> <span style="font-family: monospace; font-weight: bold;">${trackingNumber}</span>
                   </div>`
                : ""
            }

            <div style="text-align: center; margin-top: 24px;">
              <a href="${getAppUrl()}/orders/${orderNumber}" style="display: inline-block; background: #0B101D; color: #E8A33D; text-decoration: none; padding: 12px 26px; border-radius: 8px; font-weight: 800; font-size: 13px;">
                VIEW ORDER DETAILS
              </a>
            </div>
          </div>

          <div style="background: #F1F5F9; padding: 16px 32px; border-top: 1px solid #E2E8F0; text-align: center; font-size: 11px; color: #94A3B8;">
            © ${new Date().getFullYear()} Cartygo Marketplace Inc.
          </div>
        </div>
      </body>
    </html>
  `;

  return deliverEmail({
    to: toEmail,
    subject,
    html,
  });
}

/**
 * 4. Send Retailer Application Approved Email
 */
export async function sendResellerApprovalEmail(params: SendResellerDecisionEmailParams) {
  const { toEmail, recipientName, businessName } = params;

  const subject = `🎉 Congratulations! Your Cartygo Retailer Account is Approved — ${businessName}`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${subject}</title>
      </head>
      <body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
        <div style="max-width: 600px; margin: 24px auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #E2E8F0; box-shadow: 0 4px 20px rgba(0,0,0,0.05);">
          
          <!-- Header Bar -->
          <div style="background: #0B101D; padding: 28px 32px; text-align: center; border-bottom: 3px solid #10B981;">
            <div style="font-size: 26px; font-weight: 900; letter-spacing: 1px; color: #ffffff;">CARTYGO</div>
            <div style="color: #34D399; font-size: 11px; text-transform: uppercase; letter-spacing: 2px; margin-top: 4px; font-weight: 700;">Verified Retailer Partnership</div>
          </div>

          <!-- Hero Section -->
          <div style="padding: 36px 32px 20px 32px; text-align: center;">
            <div style="display: inline-block; background: #ECFDF5; border: 2px solid #10B981; border-radius: 50%; width: 64px; height: 64px; line-height: 64px; font-size: 30px; margin-bottom: 16px;">
              🎉
            </div>
            <h1 style="margin: 0; font-size: 24px; font-weight: 800; color: #0F172A;">
              You're Approved as a Cartygo Retailer!
            </h1>
            <p style="margin: 10px 0 0 0; color: #475569; font-size: 15px; line-height: 1.5;">
              Hi <strong>${recipientName}</strong>, we are thrilled to welcome <strong>${businessName}</strong> to the Cartygo Merchant Network! Your seller profile has been verified and activated.
            </p>
          </div>

          <!-- Status Highlight Card -->
          <div style="margin: 0 32px 24px 32px; background: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 12px; padding: 18px 20px;">
            <div style="display: flex; align-items: center; justify-content: space-between;">
              <div>
                <div style="font-size: 11px; color: #166534; text-transform: uppercase; font-weight: 800; letter-spacing: 0.5px;">Account Status</div>
                <div style="font-size: 16px; font-weight: 800; color: #15803D; margin-top: 2px;">ACTIVE & VERIFIED VENDOR</div>
              </div>
              <div style="background: #15803D; color: #ffffff; padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: 800;">
                0% COMMISSION
              </div>
            </div>
          </div>

          <!-- Key Retailer Benefits -->
          <div style="padding: 0 32px 24px 32px;">
            <h3 style="margin: 0 0 14px 0; font-size: 13px; font-weight: 800; color: #0F172A; text-transform: uppercase; letter-spacing: 0.5px;">
              Your Retailer Privileges are Ready:
            </h3>

            <div style="margin-bottom: 12px; padding: 12px 14px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px;">
              <strong style="color: #0F172A; font-size: 14px;">⚡ Instant Product Listings & Zero Fee</strong>
              <p style="margin: 4px 0 0 0; color: #64748B; font-size: 13px;">Publish your entire catalog, set custom pricing, and enjoy 0% marketplace commission.</p>
            </div>

            <div style="margin-bottom: 12px; padding: 12px 14px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px;">
              <strong style="color: #0F172A; font-size: 14px;">🛡️ Cartygo Escrow & Buyer Trust</strong>
              <p style="margin: 4px 0 0 0; color: #64748B; font-size: 13px;">Your products receive the verified badge, boosting shopper conversions with automated escrow payouts.</p>
            </div>

            <div style="padding: 12px 14px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px;">
              <strong style="color: #0F172A; font-size: 14px;">📊 Reseller Dashboard & Real-Time Orders</strong>
              <p style="margin: 4px 0 0 0; color: #64748B; font-size: 13px;">Manage inventory, fulfill new orders, view logistics tracking, and withdraw sales revenue.</p>
            </div>
          </div>

          <!-- Primary CTA -->
          <div style="text-align: center; padding: 0 32px 32px 32px;">
            <a href="${getAppUrl()}/reseller/dashboard" style="display: inline-block; background: #0B101D; color: #F59E0B; text-decoration: none; padding: 15px 32px; border-radius: 10px; font-weight: 800; font-size: 14px; letter-spacing: 0.5px; border: 1px solid #F59E0B;">
              OPEN RETAILER DASHBOARD →
            </a>
            <div style="margin-top: 10px; font-size: 12px; color: #64748B;">
              Direct access: <a href="${getAppUrl()}/reseller/dashboard" style="color: #2563EB;">${getAppUrl()}/reseller/dashboard</a>
            </div>
          </div>

          <!-- Footer -->
          <div style="background: #F1F5F9; padding: 20px 32px; border-top: 1px solid #E2E8F0; text-align: center; font-size: 12px; color: #64748B;">
            <div style="font-weight: 700; color: #0F172A; margin-bottom: 4px;">Cartygo Merchant Success Team</div>
            Have questions about catalog uploads or payouts? Contact us at merchant@cartygo.com.<br />
            © ${new Date().getFullYear()} Cartygo Marketplace Inc. All rights reserved.
          </div>

        </div>
      </body>
    </html>
  `;

  return deliverEmail({
    to: toEmail,
    subject,
    html,
  });
}

/**
 * 5. Send Retailer Application Rejected / Cancelled Email
 */
export async function sendResellerRejectionEmail(params: SendResellerDecisionEmailParams) {
  const { toEmail, recipientName, businessName, reason } = params;

  const subject = `Update regarding your Cartygo Retailer Application — ${businessName}`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${subject}</title>
      </head>
      <body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
        <div style="max-width: 600px; margin: 24px auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #E2E8F0; box-shadow: 0 4px 20px rgba(0,0,0,0.05);">
          
          <!-- Header Bar -->
          <div style="background: #0B101D; padding: 28px 32px; text-align: center; border-bottom: 3px solid #EF4444;">
            <div style="font-size: 26px; font-weight: 900; letter-spacing: 1px; color: #ffffff;">CARTYGO</div>
            <div style="color: #F87171; font-size: 11px; text-transform: uppercase; letter-spacing: 2px; margin-top: 4px; font-weight: 700;">Retailer Verification Notice</div>
          </div>

          <!-- Content -->
          <div style="padding: 32px;">
            <div style="background: #FEF2F2; border: 1px solid #FECACA; border-radius: 12px; padding: 18px 20px; margin-bottom: 24px;">
              <h2 style="margin: 0 0 8px 0; font-size: 16px; font-weight: 800; color: #991B1B;">
                Retailer Application Status: Cancelled / Not Approved
              </h2>
              <p style="margin: 0; font-size: 14px; color: #7F1D1D; line-height: 1.5;">
                Dear <strong>${recipientName}</strong>, thank you for your interest in selling on Cartygo for <strong>${businessName}</strong>. Following a review by our onboarding team, we are unable to approve your application at this time.
              </p>
            </div>

            ${
              reason
                ? `<div style="background: #F8FAFC; border: 1px solid #CBD5E1; border-radius: 10px; padding: 16px; margin-bottom: 24px;">
                    <div style="font-size: 12px; font-weight: 800; color: #475569; text-transform: uppercase; margin-bottom: 6px;">
                      Reason / Review Notes:
                    </div>
                    <div style="font-size: 14px; color: #0F172A; line-height: 1.5;">
                      ${reason}
                    </div>
                   </div>`
                : ""
            }

            <div style="font-size: 14px; color: #475569; line-height: 1.6; margin-bottom: 24px;">
              If you have any questions or feel that this decision was reached in error, or if you would like to provide updated documentation (GSTIN, legal license, or warehouse credentials), our merchant support team will be glad to assist you.
            </div>

            <div style="text-align: center; margin-top: 24px;">
              <a href="mailto:admindesk@cartygo.com?subject=Appeal%20Reseller%20Application%20-%20${encodeURIComponent(businessName)}" style="display: inline-block; background: #0B101D; color: #ffffff; text-decoration: none; padding: 13px 26px; border-radius: 8px; font-weight: 700; font-size: 13px;">
                CONTACT MERCHANT SUPPORT
              </a>
            </div>
          </div>

          <!-- Footer -->
          <div style="background: #F1F5F9; padding: 20px 32px; border-top: 1px solid #E2E8F0; text-align: center; font-size: 11px; color: #94A3B8;">
            Cartygo Merchant Compliance & Operations<br />
            © ${new Date().getFullYear()} Cartygo Marketplace Inc. All rights reserved.
          </div>

        </div>
      </body>
    </html>
  `;

  return deliverEmail({
    to: toEmail,
    subject,
    html,
  });
}

/**
 * 6. Send Retailer Information Requested Email
 */
export async function sendResellerInfoRequestedEmail(params: SendResellerDecisionEmailParams) {
  const { toEmail, recipientName, businessName, reason } = params;

  const subject = `Action Required: Additional Information Needed for Cartygo Retailer Account — ${businessName}`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${subject}</title>
      </head>
      <body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
        <div style="max-width: 600px; margin: 24px auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #E2E8F0; box-shadow: 0 4px 20px rgba(0,0,0,0.05);">
          
          <!-- Header Bar -->
          <div style="background: #0B101D; padding: 28px 32px; text-align: center; border-bottom: 3px solid #F59E0B;">
            <div style="font-size: 26px; font-weight: 900; letter-spacing: 1px; color: #ffffff;">CARTYGO</div>
            <div style="color: #FBBF24; font-size: 11px; text-transform: uppercase; letter-spacing: 2px; margin-top: 4px; font-weight: 700;">Action Required</div>
          </div>

          <div style="padding: 32px;">
            <h2 style="margin: 0 0 10px 0; font-size: 18px; font-weight: 800; color: #0F172A;">
              Additional Verification Required
            </h2>
            <p style="margin: 0 0 20px 0; font-size: 14px; color: #475569; line-height: 1.5;">
              Hi <strong>${recipientName}</strong>, our merchant review team has reviewed your application for <strong>${businessName}</strong> and requires additional information before we can approve your retailer account.
            </p>

            ${
              reason
                ? `<div style="background: #FFFBEB; border: 1px solid #FDE68A; border-radius: 10px; padding: 16px; margin-bottom: 24px;">
                    <div style="font-size: 12px; font-weight: 800; color: #92400E; text-transform: uppercase; margin-bottom: 4px;">
                      Requested Details:
                    </div>
                    <div style="font-size: 14px; color: #78350F; line-height: 1.5;">
                      ${reason}
                    </div>
                   </div>`
                : ""
            }

            <div style="text-align: center; margin-top: 24px;">
              <a href="${getAppUrl()}/reseller/apply" style="display: inline-block; background: #0B101D; color: #F59E0B; text-decoration: none; padding: 13px 26px; border-radius: 8px; font-weight: 800; font-size: 13px; border: 1px solid #F59E0B;">
                UPDATE RETAILER APPLICATION →
              </a>
            </div>
          </div>

          <div style="background: #F1F5F9; padding: 16px 32px; border-top: 1px solid #E2E8F0; text-align: center; font-size: 11px; color: #94A3B8;">
            © ${new Date().getFullYear()} Cartygo Marketplace Inc.
          </div>
        </div>
      </body>
    </html>
  `;

  return deliverEmail({
    to: toEmail,
    subject,
    html,
  });
}

/**
 * Underlying email delivery handler with automatic fallback
 */
async function deliverEmail({ to, subject, html }: { to: string; subject: string; html: string }): Promise<EmailDeliveryResult> {
  const recipient = to.trim();
  const domain = recipient.split("@")[1] || "";

  if (!recipient || !domain) {
    const msg = `Invalid recipient email address: "${to}"`;
    console.warn(`[Email Skipped] ${msg}`);
    return { ok: false, error: msg };
  }

  if (NON_DELIVERABLE_DOMAIN_RE.test(domain)) {
    const msg = `Recipient "${recipient}" uses a non-deliverable demo/local domain (.${domain.split(".").pop()}).`;
    console.warn(`[Email Skipped] ${msg}`);
    return { ok: false, error: msg };
  }

  const transporter = getTransporter();

  if (transporter) {
    try {
      const info = await transporter.sendMail({
        from: getFromEmail(),
        to: recipient,
        subject,
        html,
      });

      if (Array.isArray(info.rejected) && info.rejected.length > 0 && (!info.accepted || info.accepted.length === 0)) {
        const msg = `SMTP server rejected recipient: ${recipient}`;
        console.error(`[Email Error] ${msg}`);
        return { ok: false, error: msg };
      }

      console.log(`[Email Sent] Delivered to ${recipient} (messageId: ${info.messageId}): "${subject}"`);
      return { ok: true, messageId: info.messageId };
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      console.error(`[Email Error] Failed to send email via SMTP to ${recipient}:`, err);
      return { ok: false, error: errorMsg };
    }
  }

  // Fallback if no SMTP configured in dev:
  console.log(`\n======================================================`);
  console.log(`📧 [Cartygo Email Dispatch Fallback]`);
  console.log(`To: ${recipient}`);
  console.log(`Subject: ${subject}`);
  console.log(`Time: ${new Date().toISOString()}`);
  console.log(`Notice: To send live emails over internet, configure SMTP_HOST, SMTP_USER, SMTP_PASS in .env`);
  console.log(`======================================================\n`);
  return { ok: false, error: "SMTP is not configured (missing SMTP_HOST, SMTP_USER, or SMTP_PASS)." };
}

/**
 * Send a 6-digit login verification code for passwordless Email OTP sign-in.
 */
export async function sendLoginOtpEmail({
  toEmail,
  otp,
}: {
  toEmail: string;
  otp: string;
}): Promise<EmailDeliveryResult> {
  const subject = `${otp} is your Cartygo sign-in code`;
  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>${subject}</title>
      </head>
      <body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
        <div style="max-width: 520px; margin: 28px auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #E2E8F0; box-shadow: 0 4px 20px rgba(0,0,0,0.05);">
          <div style="background: #0B101D; padding: 24px 32px; text-align: center; border-bottom: 3px solid #E8A33D;">
            <div style="font-size: 24px; font-weight: 900; letter-spacing: 1px; color: #ffffff;">CARTYGO</div>
            <div style="color: #E8A33D; font-size: 11px; text-transform: uppercase; letter-spacing: 2px; margin-top: 4px; font-weight: 700;">Account Sign-In Verification</div>
          </div>
          <div style="padding: 32px; text-align: center;">
            <h1 style="margin: 0; font-size: 20px; font-weight: 800; color: #0F172A;">Your Sign-In Code</h1>
            <p style="margin: 10px 0 22px 0; color: #475569; font-size: 14px; line-height: 1.5;">
              Enter the 6-digit verification code below on Cartygo to sign in to your account.
            </p>
            <div style="display: inline-block; background: #F8FAFC; border: 2px solid #0F172A; border-radius: 12px; padding: 14px 28px; font-family: monospace; font-size: 32px; font-weight: 900; letter-spacing: 8px; color: #0F172A;">
              ${otp}
            </div>
            <p style="margin: 20px 0 0 0; color: #64748B; font-size: 12px;">
              This code expires in <strong>10 minutes</strong>. If you didn&apos;t request this code, you can safely ignore this email.
            </p>
          </div>
        </div>
      </body>
    </html>
  `;

  return deliverEmail({ to: toEmail, subject, html });
}

/**
 * 7. Send 72-Hour Return or Replacement Request Confirmation / Decision Email
 */
export async function sendAfterSalesNotificationEmail(
  params: SendAfterSalesEmailParams
): Promise<EmailDeliveryResult> {
  const { toEmail, customerName, orderNumber, type, status, reason, adminNote } =
    params;
  const label = type === "REPLACEMENT" ? "Replacement" : "Return";
  const statusLabel = status.replace(/_/g, " ");
  const subject = `${label} Request ${statusLabel}: #${orderNumber} — Cartygo`;
  const accentColor =
    status === "APPROVED" || status === "COMPLETED"
      ? "#10B981"
      : status === "REJECTED"
      ? "#EF4444"
      : "#E8A33D";

  const bodyHtml = `
    <h2 style="margin: 0 0 10px 0; font-size: 20px; font-weight: 800; color: #0F172A;">
      ${label} Request ${statusLabel}
    </h2>
    <p style="margin: 0 0 18px 0; font-size: 14px; color: #475569; line-height: 1.6;">
      Hi ${customerName}, your <strong>${label.toLowerCase()}</strong> request for order <strong>#${orderNumber}</strong> (submitted under our 72-hour post-delivery policy) is currently marked <strong>${statusLabel}</strong>.
    </p>
    <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 14px; margin-bottom: 16px; font-size: 13px; color: #334155;">
      <strong>Reason:</strong> ${reason}
      ${adminNote ? `<br /><br /><strong>Customer Care Update:</strong> ${adminNote}` : ""}
    </div>
    <div style="text-align: center; margin-top: 22px;">
      <a href="${getAppUrl()}/orders/${orderNumber}" style="display: inline-block; background: #0B101D; color: #E8A33D; text-decoration: none; padding: 12px 26px; border-radius: 8px; font-weight: 800; font-size: 13px;">
        VIEW ORDER &amp; REQUEST STATUS
      </a>
    </div>
  `;

  return deliverEmail({
    to: toEmail,
    subject,
    html: renderCartygoEmailShell({
      title: subject,
      bannerLabel: `72-Hour ${label} Support`,
      accentColor,
      bodyHtml,
    }),
  });
}

/**
 * 8. Notify Cartygo Customer Care & Acknowledge Customer on Delivery Delay Report
 */
export async function sendDeliveryDelayAlertEmail(
  params: SendDeliveryDelayEmailParams
): Promise<EmailDeliveryResult> {
  const {
    customerEmail,
    customerName,
    customerPhone,
    orderNumber,
    ticketNumber,
    expectedDeliveryAt,
    note,
  } = params;

  const expectedDateText = new Date(expectedDeliveryAt).toLocaleDateString(
    "en-IN",
    { day: "numeric", month: "short", year: "numeric" }
  );
  const supportEmail = resolveSupportDeskEmail();

  const deskSubject = `URGENT Delivery Delay Reported: #${orderNumber} (${ticketNumber})`;
  const deskHtml = renderCartygoEmailShell({
    title: deskSubject,
    bannerLabel: "Delivery Delay Alert",
    accentColor: "#EF4444",
    bodyHtml: `
      <h2 style="margin: 0 0 10px 0; font-size: 18px; font-weight: 800; color: #991B1B;">
        Customer Reported Delivery Delay for #${orderNumber}
      </h2>
      <div style="background: #FEF2F2; border: 1px solid #FECACA; border-radius: 10px; padding: 14px; font-size: 13px; color: #7F1D1D; line-height: 1.6; margin-bottom: 18px;">
        <strong>Ticket ID:</strong> ${ticketNumber}<br />
        <strong>Customer:</strong> ${customerName} (${customerEmail || "No email"} / ${customerPhone || "No phone"})<br />
        <strong>7-Day Promised Date:</strong> ${expectedDateText}<br />
        <strong>Customer Note:</strong> ${note || "Delivery taking longer than 7 days — please prioritize."}
      </div>
      <div style="text-align: center;">
        <a href="${getAppUrl()}/admin/support" style="display: inline-block; background: #0B101D; color: #E8A33D; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 800; font-size: 13px;">
          OPEN ADMIN SUPPORT DESK →
        </a>
      </div>
    `,
  });

  const deskRes = await deliverEmail({
    to: supportEmail,
    subject: deskSubject,
    html: deskHtml,
  });

  if (customerEmail && isDeliverableEmail(customerEmail)) {
    const custSubject = `Delivery Delay Escalated (#${orderNumber}) — Ticket ${ticketNumber}`;
    await deliverEmail({
      to: customerEmail,
      subject: custSubject,
      html: renderCartygoEmailShell({
        title: custSubject,
        bannerLabel: "Customer Care Escalation",
        accentColor: "#F59E0B",
        bodyHtml: `
          <h2 style="margin: 0 0 10px 0; font-size: 18px; font-weight: 800; color: #0F172A;">
            We Received Your Delivery Delay Report
          </h2>
          <p style="margin: 0 0 16px 0; font-size: 14px; color: #475569; line-height: 1.6;">
            Hi ${customerName}, thank you for notifying us about order <strong>#${orderNumber}</strong>. Our logistics &amp; customer care desk (Ticket <strong>${ticketNumber}</strong>) has escalated your shipment on priority.
          </p>
          <div style="text-align: center;">
            <a href="${getAppUrl()}/support" style="display: inline-block; background: #0B101D; color: #E8A33D; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 800; font-size: 13px;">
              TRACK SUPPORT TICKET →
            </a>
          </div>
        `,
      }),
    });
  }

  return deskRes;
}

/**
 * 9. Customer Care Ticket Confirmation / Admin Reply Email
 */
export async function sendSupportTicketEmail(
  params: SendSupportTicketEmailParams
): Promise<EmailDeliveryResult> {
  const {
    toEmail,
    recipientName,
    ticketNumber,
    category,
    subjectLine,
    message,
    orderNumber,
    adminReply,
    status,
  } = params;

  const isReply = Boolean(adminReply);
  const subject = isReply
    ? `Customer Care Update (${ticketNumber}): ${subjectLine} — Cartygo`
    : `Customer Care Ticket Received (${ticketNumber}) — Cartygo`;

  const bodyHtml = `
    <h2 style="margin: 0 0 10px 0; font-size: 18px; font-weight: 800; color: #0F172A;">
      ${isReply ? "Customer Care Update" : "We're Here to Help"}
    </h2>
    <p style="margin: 0 0 16px 0; font-size: 14px; color: #475569; line-height: 1.6;">
      Hi ${recipientName}, ${
        isReply
          ? `our support team has updated ticket <strong>${ticketNumber}</strong>${status ? ` (Status: <strong>${status.replace(/_/g, " ")}</strong>)` : ""}.`
          : `your Customer Care ticket <strong>${ticketNumber}</strong> has been logged for category <strong>${category.replace(/_/g, " ")}</strong>.`
      }
    </p>
    <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 14px; font-size: 13px; color: #334155; line-height: 1.6; margin-bottom: 18px;">
      ${orderNumber ? `<strong>Order:</strong> #${orderNumber}<br />` : ""}
      <strong>Subject:</strong> ${subjectLine}<br />
      <strong>Message:</strong> ${message}
      ${adminReply ? `<br /><br /><strong>Support Team Reply:</strong> ${adminReply}` : ""}
    </div>
    <div style="text-align: center;">
      <a href="${getAppUrl()}/support" style="display: inline-block; background: #0B101D; color: #E8A33D; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 800; font-size: 13px;">
        OPEN CUSTOMER CARE CENTER
      </a>
    </div>
  `;

  return deliverEmail({
    to: toEmail,
    subject,
    html: renderCartygoEmailShell({
      title: subject,
      bannerLabel: "Cartygo Customer Care",
      accentColor: "#E8A33D",
      bodyHtml,
    }),
  });
}
