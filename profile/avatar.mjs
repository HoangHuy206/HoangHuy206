import path from "node:path";
import sharp from "sharp";

const GRID_SIZE = 40;

/**
 * Reads the full uncropped photo and converts it to a high-detail cols x rows
 * (e.g. 54x80) grid of crisp RGB squares so the full photo is clearly recognizable
 * while keeping the animated square-grid ripple effect.
 */
export async function buildFullAvatarGrid(rootDir, avatarConfig, rows = 80) {
  const imgPath = path.resolve(rootDir, avatarConfig.path || "profile/avatar.jpg");
  const meta = await sharp(imgPath).rotate().metadata();
  const w = meta.width || 1000;
  const h = meta.height || 1500;
  const cols = Math.max(36, Math.round((w / h) * rows));

  const { data } = await sharp(imgPath)
    .rotate()
    .resize(cols, rows, { fit: "fill" })
    .sharpen({ sigma: 1.1 })
    .modulate({ brightness: 1.05, saturation: 1.15 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const grid = [];
  for (let y = 0; y < rows; y++) {
    const row = [];
    for (let x = 0; x < cols; x++) {
      const idx = (y * cols + x) * 3;
      const hex = rgbToHex([data[idx], data[idx + 1], data[idx + 2]]);
      row.push(hex);
    }
    grid.push(row);
  }
  return { cols, rows, grid };
}

/**
 * Builds an embedded base64 JPEG of the full original photo (uncropped),
 * resized to fit inside maxW x maxH so the SVG stays lightweight.
 */
export async function buildFullAvatarDataUri(rootDir, avatarConfig, maxW = 260, maxH = 340) {
  const imgPath = path.resolve(rootDir, avatarConfig.path || "profile/avatar.jpg");
  const { data, info } = await sharp(imgPath)
    .rotate()
    .resize(maxW, maxH, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });

  return {
    dataUri: `data:image/jpeg;base64,${data.toString("base64")}`,
    width: info.width,
    height: info.height,
  };
}

/**
 * Reads the user's avatar, crops tightly to the face if crop is provided,
 * resizes to 40x40 grayscale, and maps each pixel to 0..6 (7 shades).
 * Plain background pixels (near the corner tone or low-contrast outer ring)
 * are mapped to 0 (empty square) so the portrait silhouette stands out.
 */
export async function buildAvatarGrid(rootDir, avatarConfig) {
  const imgPath = path.resolve(rootDir, avatarConfig.path || "profile/avatar.jpg");
  const meta = await sharp(imgPath).metadata();
  const width = meta.width || 1000;
  const height = meta.height || 1000;

  let pipeline = sharp(imgPath);

  if (avatarConfig.crop) {
    const size = Math.round(Math.min(width, height) * (avatarConfig.crop.size || 0.25));
    const left = Math.max(0, Math.min(width - size, Math.round(width * (avatarConfig.crop.x || 0.35))));
    const top = Math.max(0, Math.min(height - size, Math.round(height * (avatarConfig.crop.y || 0.2))));
    pipeline = pipeline.extract({ left, top, width: size, height: size });
  }

  const { data } = await pipeline
    .resize(GRID_SIZE, GRID_SIZE, { fit: "cover" })
    .grayscale()
    .normalise()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Sample border pixels to detect plain background brightness
  let borderSum = 0;
  let borderCount = 0;
  for (let x = 0; x < GRID_SIZE; x++) {
    borderSum += data[x] + data[(GRID_SIZE - 1) * GRID_SIZE + x];
    borderCount += 2;
  }
  const bgMean = borderSum / borderCount;

  // Compute min/max inside center to stretch facial contrast
  const grid = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    const row = [];
    for (let x = 0; x < GRID_SIZE; x++) {
      const val = data[y * GRID_SIZE + x];
      const dx = (x - GRID_SIZE / 2) / (GRID_SIZE / 2);
      const dy = (y - GRID_SIZE / 2) / (GRID_SIZE / 2);
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Treat outer corner plain background as empty (0)
      const isOuterBg = dist > 0.92 && Math.abs(val - bgMean) < 28;
      if (isOuterBg) {
        row.push(0);
        continue;
      }

      // Map 0..255 to shade 1..6 (0 reserved for empty background)
      const shade = Math.min(6, Math.max(1, Math.round((val / 255) * 5) + 1));
      row.push(shade);
    }
    grid.push(row);
  }

  return grid;
}

function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex([r, g, b]) {
  return (
    "#" +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
      .join("")
  );
}

function lerpColor(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex([
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ]);
}

/**
 * Generates 7 shades (index 0 = empty square, 1..6 = portrait shades).
 * In dark mode: 1 is darkest accent, 6 is brightest highlight (reads as lit face on dark).
 * In light mode: flipped! 1 is darkest hair/feature? No: bright skin (val=255 -> shade=6)
 * should be light cyan on light mode, and dark hair (val=0 -> shade=1) should be dark cyan on light mode!
 * So light mode reverses the 1..6 ramp relative to dark mode.
 */
export function getPortraitPalette(themeColors, mode) {
  const sq = themeColors.squares; // [empty, lvl1, lvl2, lvl3, lvl4]
  const empty = sq[0];
  const ramp = [];
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    // Interpolate across sq[1]..sq[4]
    const scaled = t * 3;
    const idx = Math.min(2, Math.floor(scaled));
    const localT = scaled - idx;
    ramp.push(lerpColor(sq[idx + 1], sq[idx + 2], localT));
  }
  // In dark mode: low pixel brightness -> low ramp (dark), high pixel brightness -> bright ramp (cyan glow)
  // In light mode: flip 1..6 so low pixel brightness (hair/eyes) -> darkest cyan (sq[4]), high brightness (skin) -> lightest cyan (sq[1])
  const ordered = mode === "light" ? [...ramp].reverse() : ramp;
  return [empty, ...ordered];
}
