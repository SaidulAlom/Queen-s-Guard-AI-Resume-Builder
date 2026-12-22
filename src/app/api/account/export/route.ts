import { z } from 'zod';
import { requireUser, writeAuditLog } from '@/lib/auth';
import { getRequestId, jsonError, parseJsonBody } from '@/lib/api';
import { requireRecentReauth } from '@/lib/reauth';
import { buildAccountArchive } from '@/lib/account-archive';

export const dynamic = 'force-dynamic';

const postSchema = z.object({ password: z.string().max(200).optional().nullable() });

function archiveResponse(data: Record<string, unknown>) {
  const filename = `queensguard-my-data-${new Date().toISOString().slice(0, 10)}.json`;
  return new Response(JSON.stringify(data, null, 2), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="${filename}"`,
      'cache-control': 'private, no-store',
    },
  });
}

export async function GET(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: true });
    await requireRecentReauth(user, {});
    const archive = await buildAccountArchive(user.id, user.email);
    await writeAuditLog({ actorId: user.id, actorType: 'user', action: 'data_export_downloaded', requestId });
    return archiveResponse(archive as unknown as Record<string, unknown>);
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: true });
    const body = await parseJsonBody(request, postSchema);
    await requireRecentReauth(user, { password: body.password ?? null });
    const archive = await buildAccountArchive(user.id, user.email);
    await writeAuditLog({ actorId: user.id, actorType: 'user', action: 'data_export_downloaded', requestId });
    return archiveResponse(archive as unknown as Record<string, unknown>);
  } catch (err) {
    return jsonError(err, requestId);
  }
}
