import { createHmac, timingSafeEqual } from 'crypto';

const DEFAULT_QR_SECRET = 'dev-qr-hmac-secret-change-in-production';
const DEFAULT_WEBHOOK_SECRET = 'dev-webhook-hmac-secret-change-in-production';

export function getQrSecret(configured?: string): string {
  if (configured) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('QR_SECRET must be set in production');
  }
  return DEFAULT_QR_SECRET;
}

export function getWebhookSecret(configured?: string): string {
  if (configured) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('WEBHOOK_SECRET must be set in production');
  }
  return DEFAULT_WEBHOOK_SECRET;
}

export function signQrPayload(ticketCode: string, secret: string): string {
  const sig = createHmac('sha256', secret)
    .update(ticketCode)
    .digest('hex')
    .slice(0, 32);
  return `${ticketCode}.${sig}`;
}

export function verifyQrPayload(
  qrPayload: string,
  secret: string,
): { valid: boolean; ticketCode: string } {
  const lastDot = qrPayload.lastIndexOf('.');
  if (lastDot <= 0) {
    return { valid: false, ticketCode: qrPayload };
  }

  const ticketCode = qrPayload.slice(0, lastDot);
  const providedSig = qrPayload.slice(lastDot + 1);
  const expectedSig = createHmac('sha256', secret)
    .update(ticketCode)
    .digest('hex')
    .slice(0, 32);

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return { valid: false, ticketCode };
  }

  const valid = timingSafeEqual(providedBuf, expectedBuf);
  return { valid, ticketCode };
}

export const WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS = 300;

export function signWebhookBody(
  rawBody: string,
  timestamp: string,
  secret: string,
): string {
  return createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
}

export function verifyWebhookSignature(
  rawBody: string,
  timestamp: string | undefined,
  signature: string | undefined,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!signature || !timestamp) return false;

  const parsedTs = Number(timestamp);
  if (!Number.isInteger(parsedTs)) return false;
  if (Math.abs(nowSeconds - parsedTs) > WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS) {
    return false;
  }

  const expected = signWebhookBody(rawBody, timestamp, secret);
  const providedBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return false;

  return timingSafeEqual(providedBuf, expectedBuf);
}
