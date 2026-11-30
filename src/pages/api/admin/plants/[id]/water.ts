// /api/admin/plants/[id]/water — POST 记录今天已浇水。
import type { APIRoute } from 'astro';
import { getDB } from '../../../../../lib/db';
import { getPlant, waterPlant } from '../../../../../lib/plants';

export const POST: APIRoute = async ({ request, params }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id)) return Response.json({ error: 'id 不正确' }, { status: 400 });

  const body = await request.json().catch(() => null);
  const db = getDB();
  if (!(await getPlant(db, id))) return Response.json({ error: '植物不存在' }, { status: 404 });

  const date = await waterPlant(db, id, (body as { date?: unknown } | null)?.date);
  return Response.json({ ok: true, date });
};
