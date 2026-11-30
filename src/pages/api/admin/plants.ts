// /api/admin/plants — POST 新建植物（middleware 已校验登录）。
import type { APIRoute } from 'astro';
import { getDB } from '../../../lib/db';
import { createPlant, parsePlantInput } from '../../../lib/plants';

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const { input, error } = parsePlantInput(body);
  if (!input) return Response.json({ error: error ?? '参数不正确' }, { status: 400 });

  const db = getDB();
  const id = await createPlant(db, input);
  return Response.json({ ok: true, id }, { status: 201 });
};
