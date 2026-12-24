import { createHmac, timingSafeEqual } from 'crypto';

const DEFAULT_QR_SECRET = 'dev-qr-hmac-secret-change-in-production';
const DEFAULT_WEBHOOK_SECRET = 'dev-webhook-hmac-secret-change-in-production';

export function getQrSecret(configured?: string): string {
  return configured || DEFAULT_QR_SECRET;
}

export function getWebhookSecret(configured?: string): string {
  return configured || DEFAULT_WEBHOOK_SECRET;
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

  if (providedSig.length !== expectedSig.length) {
    return { valid: false, ticketCode };
  }

  const valid = timingSafeEqual(
    Buffer.from(providedSig, 'utf8'),
    Buffer.from(expectedSig, 'utf8'),
  );
  return { valid, ticketCode };
}

export function signWebhookBody(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

export function verifyWebhookSignature(
  payload: string,
  signature: string | undefined,
  secret: string,
): boolean {
  if (!signature) return false;
  const expected = signWebhookBody(payload, secret);
  if (signature.length !== expected.length) return false;

  return timingSafeEqual(
    Buffer.from(signature, 'utf8'),
    Buffer.from(expected, 'utf8'),
  );
}
