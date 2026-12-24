// /api/plants — 公开只读：展示页与右下角浇水提醒使用。
// 返回 computed 字段 nextWater / daysLeft，客户端不再重复日期逻辑。
import type { APIRoute } from 'astro';
import { getDB } from '../../lib/db';
import { coverPhoto, daysUntilWater, ensurePlants, listPlants, nextWaterDate } from '../../lib/plants';

export const GET: APIRoute = async () => {
  try {
    const db = getDB();
    await ensurePlants(db);
    const plants = await listPlants(db);
    return Response.json(
      {
        plants: plants.map((plant) => ({
          ...plant,
          nextWater: nextWaterDate(plant),
          daysLeft: daysUntilWater(plant),
          thumb: coverPhoto(plant)?.key ?? '',
        })),
      },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch {
    return Response.json({ plants: [] }, { headers: { 'cache-control': 'no-store' } });
  }
};
