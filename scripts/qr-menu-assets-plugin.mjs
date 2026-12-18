import fs from "node:fs";
import path from "node:path";

const VIRTUAL_MODULE_ID = "virtual:image-dimensions";
const RESOLVED_VIRTUAL_MODULE_ID = `\0${VIRTUAL_MODULE_ID}`;

/**
 * Reads intrinsic pixel dimensions directly from WebP, PNG, or JPEG headers.
 * Returns null if the format is unrecognized or truncated.
 */
export function readImageDimensions(buffer) {
  if (!buffer || buffer.length < 24) return null;

  // WebP: RIFF....WEBP
  if (
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    const chunk = buffer.toString("ascii", 12, 16);
    if (chunk === "VP8X" && buffer.length >= 30) {
      const width = 1 + (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16));
      const height = 1 + (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16));
      return width > 0 && height > 0 ? { width, height } : null;
    }
    if (chunk === "VP8L" && buffer.length >= 25 && buffer[20] === 0x2f) {
      const bits = buffer.readUInt32LE(21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      return width > 0 && height > 0 ? { width, height } : null;
    }
    if (
      chunk === "VP8 " &&
      buffer.length >= 30 &&
      buffer[23] === 0x9d &&
      buffer[24] === 0x01 &&
      buffer[25] === 0x2a
    ) {
      const width = buffer.readUInt16LE(26) & 0x3fff;
      const height = buffer.readUInt16LE(28) & 0x3fff;
      return width > 0 && height > 0 ? { width, height } : null;
    }
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A + IHDR
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer.toString("ascii", 12, 16) === "IHDR"
  ) {
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    return width > 0 && height > 0 ? { width, height } : null;
  }

  // JPEG: FF D8 ... SOF0/SOF1/SOF2
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset++;
        continue;
      }
      while (offset < buffer.length && buffer[offset] === 0xff) offset++;
      if (offset >= buffer.length) break;
      const marker = buffer[offset++];
      if (marker === 0xd9 || marker === 0xda) break;
      if (offset + 2 > buffer.length) break;
      const segmentLength = buffer.readUInt16BE(offset);
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc &&
        offset + 7 <= buffer.length
      ) {
        const height = buffer.readUInt16BE(offset + 3);
        const width = buffer.readUInt16BE(offset + 5);
        return width > 0 && height > 0 ? { width, height } : null;
      }
      if (segmentLength < 2) break;
      offset += segmentLength;
    }
  }

  return null;
}

export function scanPublicImages(imagesDir) {
  const result = {};
  if (!fs.existsSync(imagesDir)) return result;

  const files = fs.readdirSync(imagesDir).sort();
  for (const file of files) {
    if (!/\.(webp|png|jpe?g)$/i.test(file)) continue;
    const fullPath = path.join(imagesDir, file);
    try {
      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) continue;
      // Only read the first 64 KB (more than enough for WebP/PNG/JPEG headers).
      const fd = fs.openSync(fullPath, "r");
      try {
        const bytesToRead = Math.min(stat.size, 65536);
        const buf = Buffer.allocUnsafe(bytesToRead);
        fs.readSync(fd, buf, 0, bytesToRead, 0);
        const dims = readImageDimensions(buf);
        if (dims) {
          result[file] = dims;
        }
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      // Ignore unreadable files and let UI fall back to aspect-4/3.
    }
  }
  return result;
}

function readMenuMeta(menuJsonPath) {
  if (!fs.existsSync(menuJsonPath)) {
    return { restaurantName: null, categories: [] };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(menuJsonPath, "utf8"));
    return {
      restaurantName:
        typeof raw?.restaurantName === "string" && raw.restaurantName.trim()
          ? raw.restaurantName.trim()
          : null,
      categories: Array.isArray(raw?.categories) ? raw.categories : [],
    };
  } catch {
    return { restaurantName: null, categories: [] };
  }
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function findFirstMenuImage(categories, imagesDir) {
  for (const category of categories) {
    const items = Array.isArray(category?.items) ? category.items : [];
    for (const item of items) {
      if (typeof item?.image === "string" && item.image.trim().length > 0) {
        const filename = item.image.trim();
        if (fs.existsSync(path.join(imagesDir, filename))) {
          return filename;
        }
      }
    }
  }
  return null;
}

function imageMimeType(filename) {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".webp") return "image/webp";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".avif") return "image/avif";
  return undefined;
}

/**
 * Vite plugin that keeps the QR menu 100% compatible with automated RMS syncs:
 * 1) Exposes `virtual:image-dimensions` by reading exact pixel dimensions from
 *    `public/images/` at build time (handles content-hashed & newly uploaded images).
 * 2) Sets `<title>` from `src/menu.json`'s `restaurantName` at build time so
 *    `index.html` stays generic and safe to sync across all customer repos.
 * 3) Dynamically injects the LCP `<link rel="preload" as="image">` tag for the
 *    actual first item image in `src/menu.json` instead of a hardcoded filename.
 */
export default function qrMenuAssetsPlugin() {
  let rootDir = process.cwd();
  let baseUrl = "/";

  return {
    name: "qr-menu-assets",
    configResolved(config) {
      rootDir = config.root;
      baseUrl = config.base.endsWith("/") ? config.base : `${config.base}/`;
    },
    resolveId(id) {
      if (id === VIRTUAL_MODULE_ID) {
        return RESOLVED_VIRTUAL_MODULE_ID;
      }
      return null;
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_MODULE_ID) return null;
      const imagesDir = path.join(rootDir, "public", "images");
      const dimensions = scanPublicImages(imagesDir);
      return `export const IMAGE_DIMENSIONS = ${JSON.stringify(dimensions, null, 2)};\n`;
    },
    transformIndexHtml(html) {
      const menuJsonPath = path.join(rootDir, "src", "menu.json");
      const imagesDir = path.join(rootDir, "public", "images");
      const { restaurantName, categories } = readMenuMeta(menuJsonPath);

      const updatedHtml = restaurantName
        ? html.replace(
            /<title>[\s\S]*?<\/title>/i,
            `<title>${escapeHtml(restaurantName)} QR Menü</title>`,
          )
        : html;

      const firstImage = findFirstMenuImage(categories, imagesDir);
      if (!firstImage) {
        return updatedHtml;
      }

      const attrs = {
        rel: "preload",
        as: "image",
        href: `${baseUrl}images/${encodeURIComponent(firstImage)}`,
        fetchpriority: "high",
      };
      const mime = imageMimeType(firstImage);
      if (mime) {
        attrs.type = mime;
      }

      return {
        html: updatedHtml,
        tags: [
          {
            tag: "link",
            attrs,
            injectTo: "head",
          },
        ],
      };
    },
  };
}
