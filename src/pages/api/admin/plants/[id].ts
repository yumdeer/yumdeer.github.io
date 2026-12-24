// /api/admin/plants/[id] — PUT 更新 | DELETE 删除（连带 R2 照片）。
import type { APIRoute } from 'astro';
import { getDB } from '../../../../lib/db';
import {
  deletePlant,
  deletePlantPhotos,
  getPlant,
  parsePlantInput,
  updatePlant,
} from '../../../../lib/plants';

export const PUT: APIRoute = async ({ request, params }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id)) return Response.json({ error: 'id 不正确' }, { status: 400 });

  const body = await request.json().catch(() => null);
  const { input, error } = parsePlantInput(body);
  if (!input) return Response.json({ error: error ?? '参数不正确' }, { status: 400 });

  const db = getDB();
  const previous = await getPlant(db, id);
  if (!previous) return Response.json({ error: '植物不存在' }, { status: 404 });

  await updatePlant(db, id, input);
  // 编辑时移除了的照片一并从 R2 清掉，避免长期堆积
  const kept = new Set(input.photos.map((photo) => photo.key));
  await deletePlantPhotos(previous.photos.filter((photo) => !kept.has(photo.key)).map((photo) => photo.key));
  return Response.json({ ok: true });
};

export const DELETE: APIRoute = async ({ params }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id)) return Response.json({ error: 'id 不正确' }, { status: 400 });

  const db = getDB();
  const removed = await deletePlant(db, id);
  if (!removed) return Response.json({ error: '植物不存在' }, { status: 404 });
  await deletePlantPhotos(removed.photos.map((photo) => photo.key));
  return Response.json({ ok: true });
};
