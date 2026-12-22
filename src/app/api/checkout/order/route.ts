import { z } from 'zod';
import { requireVerifiedEmailForPurchase } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk, parseJsonBody, requireIdempotencyKey } from '@/lib/api';
import { getPlanByCode } from '@/lib/settings';
import { createOrderForUser } from '@/lib/billing/create-order';

export const dynamic = 'force-dynamic';

const schema = z.object({
  productCode: z.string().trim().min(2).max(60).optional(),
  planCode: z.string().trim().min(2).max(60).optional(),
  coupon: z.string().trim().max(50).optional().nullable(),
  resumeId: z.string().uuid().optional().nullable(),
}).refine((v) => Boolean(v.productCode || v.planCode), { message: 'Provide productCode.' });

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireVerifiedEmailForPurchase();
    const key = requireIdempotencyKey(request);
    const body = await parseJsonBody(request, schema);
    const code = (body.productCode || body.planCode)!;
    const plan = await getPlanByCode(code);
    if (!plan || !plan.active) {
      throw new ApiError('PLAN_UNAVAILABLE', 'That plan is not currently on offer. Active plans are shown on our Pricing page.', 422);
    }
    const result = await createOrderForUser({
      user,
      plan,
      couponCode: body.coupon ?? null,
      resumeId: body.resumeId ?? null,
      idempotencyKey: key,
    });
    return jsonOk(result, { status: 201 });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
