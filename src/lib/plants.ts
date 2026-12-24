// ────────────────────────────────────────────────────────────────────────────
//  草木档案 — 元数据存 D1，照片存 R2（img/plants/{uuid}.webp）。
//  公开页与提醒只读；后台 /admin/plants 维护。表在首次访问时幂等创建，
//  线上无需手动跑迁移（与 site_settings / handbooks 同策略）。
// ────────────────────────────────────────────────────────────────────────────
import { getDB, getR2 } from './db';

export interface PlantRow {
  id: number;
  name: string;
  kind: string;
  flowering: string;
  note: string;
  photos: string; // JSON 数组：[{ key, date, note }]；旧数据为 ["img/plants/xxx.webp"]
  cover: string; // 封面照片的 R2 key，为空表示未指定
  last_watered_at: string; // YYYY-MM-DD
  water_every_days: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Plant {
  id: number;
  name: string;
  kind: string;
  flowering: string;
  note: string;
  photos: PlantPhoto[];
  cover: string;
  lastWateredAt: string;
  waterEveryDays: number;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface PlantInput {
  name: string;
  kind: string;
  flowering: string;
  note: string;
  photos: PlantPhoto[];
  cover: string;
  lastWateredAt: string;
  waterEveryDays: number;
}

/** 一张植物照片：R2 key + 拍摄日期（未知时为空串）+ 一句话说明。 */
export interface PlantPhoto {
  key: string;
  date: string;
  note: string;
}

type DB = ReturnType<typeof getDB>;

const CREATE_SQL = `CREATE TABLE IF NOT EXISTS plants (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  name             TEXT NOT NULL,
  kind             TEXT NOT NULL DEFAULT '',
  flowering        TEXT NOT NULL DEFAULT '',
  note             TEXT NOT NULL DEFAULT '',
  photos           TEXT NOT NULL DEFAULT '[]',
  cover           TEXT NOT NULL DEFAULT '',
  last_watered_at  TEXT NOT NULL,
  water_every_days INTEGER NOT NULL DEFAULT 7,
  sort_order       INTEGER NOT NULL DEFAULT 0,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
)`;

let ready: Promise<unknown> | null = null;

/** 建表（幂等）。失败时清空缓存，下次请求重试。 */
export function ensurePlants(db: DB = getDB()): Promise<unknown> {
  if (!ready) {
    ready = (async () => {
      await db.prepare(CREATE_SQL).run();
      // 旧库补列（ALTER 重复执行会报 duplicate column，忽略即可）
      await db
        .prepare("ALTER TABLE plants ADD COLUMN note TEXT NOT NULL DEFAULT ''")
        .run()
        .catch(() => {});
      await db
        .prepare("ALTER TABLE plants ADD COLUMN cover TEXT NOT NULL DEFAULT ''")
        .run()
        .catch(() => {});
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

const MAX_PHOTOS = 20;
const MAX_PHOTO_NOTE = 60;

/** 单张照片的校验：接受 { key, date, note }；旧格式的纯 key 字符串按无日期处理。 */
function parsePhoto(item: unknown): PlantPhoto | null {
  if (typeof item === 'string') {
    return item.startsWith('img/plants/') ? { key: item, date: '', note: '' } : null;
  }
  if (!item || typeof item !== 'object') return null;
  const { key, date, note } = item as Record<string, unknown>;
  if (typeof key !== 'string' || !key.startsWith('img/plants/')) return null;
  return {
    key,
    date: isValidDate(date) ? date : '',
    note: typeof note === 'string' ? note.trim().slice(0, MAX_PHOTO_NOTE) : '',
  };
}

function parsePhotos(raw: unknown): PlantPhoto[] {
  let items: unknown = raw;
  if (typeof raw === 'string') {
    try {
      items = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  return Array.isArray(items)
    ? items
        .map(parsePhoto)
        .filter((photo): photo is PlantPhoto => photo !== null)
        .slice(0, MAX_PHOTOS)
    : [];
}

/** 按拍摄日期从早到晚排列；没有日期的照片排在最后，其余保持原有顺序。 */
export function sortPlantPhotos(photos: PlantPhoto[]): PlantPhoto[] {
  return [...photos].sort((a, b) => {
    if (a.date && b.date) return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
    if (a.date) return -1;
    if (b.date) return 1;
    return 0;
  });
}

/** 展示页主图：后台指定的封面 → 拍摄日期最晚的一张 → 第一张。 */
export function coverPhoto(plant: Pick<Plant, 'photos' | 'cover'>): PlantPhoto | undefined {
  let latest: PlantPhoto | undefined;
  for (const photo of plant.photos) {
    if (photo.date && (!latest || photo.date > latest.date)) latest = photo;
  }
  return plant.photos.find((photo) => photo.key === plant.cover) ?? latest ?? plant.photos[0];
}

function toPlant(row: PlantRow): Plant {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    flowering: row.flowering,
    note: row.note ?? '',
    photos: parsePhotos(row.photos),
    cover: row.cover ?? '',
    lastWateredAt: row.last_watered_at,
    waterEveryDays: row.water_every_days,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listPlants(db: DB = getDB()): Promise<Plant[]> {
  await ensurePlants(db);
  const { results } = await db
    .prepare('SELECT * FROM plants ORDER BY sort_order ASC, id ASC')
    .all<PlantRow>();
  return (results ?? []).map(toPlant);
}

export async function getPlant(db: DB, id: number): Promise<Plant | null> {
  await ensurePlants(db);
  const row = await db.prepare('SELECT * FROM plants WHERE id = ?').bind(id).first<PlantRow>();
  return row ? toPlant(row) : null;
}

/** 校验后台提交的数据；返回错误文案而不是抛异常。 */
export function parsePlantInput(body: unknown): { input?: PlantInput; error?: string } {
  const data = (body ?? {}) as Record<string, unknown>;
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (!name) return { error: '植物名称必填' };
  if (name.length > 60) return { error: '植物名称过长' };

  const kind = typeof data.kind === 'string' ? data.kind.trim().slice(0, 30) : '';
  const flowering = typeof data.flowering === 'string' ? data.flowering.trim().slice(0, 40) : '';
  const note = typeof data.note === 'string' ? data.note.trim().slice(0, 200) : '';

  const photos = parsePhotos(data.photos);
  // 封面必须是现有照片之一，否则视为未指定
  const cover =
    typeof data.cover === 'string' && photos.some((photo) => photo.key === data.cover) ? data.cover : '';

  const lastWateredAt = isValidDate(data.lastWateredAt) ? data.lastWateredAt : todayISO();

  const days = Number(data.waterEveryDays);
  if (!Number.isFinite(days)) return { error: '浇水周期需为数字' };
  const waterEveryDays = Math.min(365, Math.max(1, Math.round(days)));

  return { input: { name, kind, flowering, note, photos, cover, lastWateredAt, waterEveryDays } };
}

export async function createPlant(db: DB, input: PlantInput): Promise<number> {
  await ensurePlants(db);
  const maxSort =
    (await db.prepare('SELECT MAX(sort_order) AS m FROM plants').first<{ m: number | null }>())?.m ?? -1;
  const row = await db
    .prepare(
      `INSERT INTO plants (name, kind, flowering, note, photos, cover, last_watered_at, water_every_days, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING id`,
    )
    .bind(
      input.name,
      input.kind,
      input.flowering,
      input.note,
      JSON.stringify(input.photos),
      input.cover,
      input.lastWateredAt,
      input.waterEveryDays,
      maxSort + 1,
    )
    .first<{ id: number }>();
  return row?.id ?? 0;
}

export async function updatePlant(db: DB, id: number, input: PlantInput): Promise<void> {
  await ensurePlants(db);
  await db
    .prepare(
      `UPDATE plants SET name = ?, kind = ?, flowering = ?, note = ?, photos = ?, cover = ?, last_watered_at = ?,
         water_every_days = ?, updated_at = datetime('now') WHERE id = ?`,
    )
    .bind(
      input.name,
      input.kind,
      input.flowering,
      input.note,
      JSON.stringify(input.photos),
      input.cover,
      input.lastWateredAt,
      input.waterEveryDays,
      id,
    )
    .run();
}

export async function deletePlant(db: DB, id: number): Promise<Plant | null> {
  const plant = await getPlant(db, id);
  await db.prepare('DELETE FROM plants WHERE id = ?').bind(id).run();
  return plant;
}

/** 记录一次浇水（默认今天）。 */
export async function waterPlant(db: DB, id: number, date?: unknown): Promise<string> {
  await ensurePlants(db);
  const wateredAt = isValidDate(date) ? date : todayISO();
  await db
    .prepare(`UPDATE plants SET last_watered_at = ?, updated_at = datetime('now') WHERE id = ?`)
    .bind(wateredAt, id)
    .run();
  return wateredAt;
}

/** 保存上传照片到 R2，返回 R2 key。 */
export async function savePlantPhoto(bytes: ArrayBuffer): Promise<string> {
  const key = `img/plants/${crypto.randomUUID()}.webp`;
  await getR2().put(key, bytes, { httpMetadata: { 'content-type': 'image/webp' } });
  return key;
}

/** 删除不再引用的照片（失败忽略）。 */
export async function deletePlantPhotos(keys: string[]): Promise<void> {
  const r2 = getR2();
  await Promise.all(
    keys
      .filter((key) => key.startsWith('img/plants/'))
      .map((key) => r2.delete(key).catch(() => undefined)),
  );
}

// ── 日期 ────────────────────────────────────────────────────────────────────
// 站点面向国内用户，统一按 UTC+8 判定「今天」，避免 Workers 的 UTC 误差。

export function todayISO(): string {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

export function isValidDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function nextWaterDate(plant: Pick<Plant, 'lastWateredAt' | 'waterEveryDays'>): string {
  if (!isValidDate(plant.lastWateredAt)) return '';
  const date = new Date(`${plant.lastWateredAt}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + Math.max(1, plant.waterEveryDays));
  return date.toISOString().slice(0, 10);
}

/** 距下次浇水还有几天；≤ 0 表示已到期。 */
export function daysUntilWater(plant: Pick<Plant, 'lastWateredAt' | 'waterEveryDays'>): number {
  const next = nextWaterDate(plant);
  if (!next) return Number.POSITIVE_INFINITY;
  const today = new Date(`${todayISO()}T00:00:00Z`);
  return Math.round((new Date(`${next}T00:00:00Z`).getTime() - today.getTime()) / 86400000);
}
