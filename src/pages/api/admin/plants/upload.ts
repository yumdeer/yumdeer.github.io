// /api/admin/plants/upload — POST { image: "data:image/webp;base64,..." }
// 浏览器端已压成 webp，这里只做解码 + 落 R2。
import type { APIRoute } from 'astro';
import { b64ToBuf } from '../../../../lib/b64';
import { savePlantPhoto } from '../../../../lib/plants';

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const image = (body as { image?: unknown } | null)?.image;
  if (typeof image !== 'string' || image.length < 100) {
    return Response.json({ error: '图片数据不正确' }, { status: 400 });
  }

  const bytes = await b64ToBuf(image);
  if (bytes.byteLength > 6 * 1024 * 1024) {
    return Response.json({ error: '单张照片超过 6MB' }, { status: 400 });
  }

  const key = await savePlantPhoto(bytes);
  return Response.json({ ok: true, key });
};
