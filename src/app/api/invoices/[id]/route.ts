import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk } from '@/lib/api';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { getStorageAdapter } from '@/lib/storage/adapter';
import { buildInvoicePdf, type InvoicePdfInput } from '@/lib/export/invoice-pdf';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(request);
  try {
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) throw new ApiError('INVOICE_NOT_FOUND', 'Invoice not found.', 404);
    const user = await requireUser({ allowAnonymous: true });
    const admin = createAdminSupabaseClient();
    const { data: inv, error } = await admin
      .from('invoices')
      .select('id, user_id, number, financial_year, issued_at, currency, is_test, subtotal_paise, discount_paise, gst_paise, total_paise, seller_details, buyer_snapshot, line_items, pdf_path')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    if (!inv) throw new ApiError('INVOICE_NOT_FOUND', 'We could not find that invoice in your account.', 404);
    const isOwner = inv.user_id === user.id;
    let isAdminViewer = false;
    if (!isOwner) {
      const { data: adminRoles } = await admin.from('user_roles').select('role').eq('user_id', user.id).eq('role', 'admin').limit(1);
      isAdminViewer = Boolean(adminRoles && adminRoles.length > 0);
      if (!isAdminViewer) throw new ApiError('INVOICE_NOT_FOUND', 'We could not find that invoice in your account.', 404);
    }

    const buyer = (inv.buyer_snapshot ?? {}) as { name?: string; email?: string };
    const seller = (inv.seller_details ?? {}) as InvoicePdfInput['sellerDetails'];
    const pdfInput: InvoicePdfInput = {
      number: inv.number,
      financialYear: inv.financial_year,
      issuedAt: inv.issued_at,
      currency: inv.currency || 'INR',
      isTest: Boolean(inv.is_test),
      subtotalPaise: inv.subtotal_paise,
      discountPaise: inv.discount_paise ?? 0,
      gstPaise: inv.gst_paise ?? 0,
      totalPaise: inv.total_paise,
      sellerDetails: seller,
      buyerSnapshot: { name: buyer.name || (isOwner ? (user.name || 'Customer') : 'Customer'), email: buyer.email || (isOwner ? (user.email || undefined) : undefined) },
      lineItems: Array.isArray(inv.line_items) ? (inv.line_items as InvoicePdfInput['lineItems']) : [{ description: 'Purchase', amountPaise: inv.total_paise }],
    };

    const buffer = await buildInvoicePdf(pdfInput);
    const urlObj = new URL(request.url);

    // Stream directly when ?download=1 so PDF downloads always work immediately.
    if (urlObj.searchParams.get('download') === '1') {
      const safeNum = inv.number.replace(/[^A-Za-z0-9]/g, '-');
      const arr = new Uint8Array(buffer.byteLength);
      arr.set(buffer);
      return new Response(arr, {
        status: 200,
        headers: {
          'content-type': 'application/pdf',
          'content-disposition': `attachment; filename="Invoice-${safeNum}.pdf"`,
          'cache-control': 'private, no-store',
          'x-request-id': requestId,
        },
      });
    }

    // Otherwise store in private `invoices` bucket and return a 10-minute signed download link.
    const storage = getStorageAdapter();
    const objectPath = `${inv.user_id ?? 'detached'}/${inv.id}.pdf`;
    try {
      const existing = await storage.get('invoices', objectPath);
      if (!existing) {
        await storage.put({ bucket: 'invoices', path: objectPath, data: buffer, contentType: 'application/pdf' });
        await admin.from('invoices').update({ pdf_path: objectPath, updated_at: new Date().toISOString() }).eq('id', inv.id);
      }
      const signedUrl = await storage.signedUrl('invoices', objectPath, 600, `${inv.number.replace(/\//g, '-')}.pdf`);
      return jsonOk({ url: signedUrl, invoice: { id: inv.id, number: inv.number, totalPaise: inv.total_paise, isTest: Boolean(inv.is_test) } });
    } catch {
      return jsonOk({ url: `/api/invoices/${inv.id}?download=1`, invoice: { id: inv.id, number: inv.number, totalPaise: inv.total_paise, isTest: Boolean(inv.is_test) } });
    }
  } catch (err) {
    return jsonError(err, requestId);
  }
}
