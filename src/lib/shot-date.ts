// 读取照片的拍摄日期（YYYY-MM-DD）。
// 上传前照片会被重新编码成 webp，EXIF 随之丢失，所以要在压缩前从原始文件读取。
// EXIF 里的时间不带时区，直接取拍摄地的当地日期，不做换算；没有 EXIF 或读取失败时返回空串。
import exifr from 'exifr';

// 拍摄时间优先；没有时退到数字化时间（相机直出时两者相同）。
// 不读文件修改时间（DateTime）：图片经过编辑器另存后会被改写，不能代表拍摄时间。
const DATE_TAGS = ['DateTimeOriginal', 'CreateDate'] as const;

export async function readShotDate(file: Blob): Promise<string> {
  try {
    const tags = (await exifr.parse(file, {
      pick: [...DATE_TAGS],
      // 保持 "YYYY:MM:DD HH:mm:ss" 原始字符串，避免被转成带时区换算的 Date
      reviveValues: false,
    })) as Record<string, unknown> | undefined;
    for (const tag of DATE_TAGS) {
      const match = typeof tags?.[tag] === 'string' ? /^(\d{4}):(\d{2}):(\d{2})/.exec(tags[tag] as string) : null;
      if (!match) continue;
      const date = `${match[1]}-${match[2]}-${match[3]}`;
      if (!Number.isNaN(new Date(`${date}T00:00:00Z`).getTime())) return date;
    }
  } catch {
    // 没有 EXIF 或文件格式不支持
  }
  return '';
}
