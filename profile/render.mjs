import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildAvatarGrid, buildFullAvatarDataUri, buildFullAvatarGrid, getPortraitPalette } from "./avatar.mjs";
import { embedFontCss, PIXEL_FONT_5X7 } from "./font.mjs";
import { getIconSvg } from "./icons.mjs";
import { getSampleGitHubData } from "./sample.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const cardsDir = path.join(__dirname, "cards");

function esc(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function shortHash(text) {
  let h1 = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h1 ^= text.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(7, "0").slice(0, 7);
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function wrapSvg({ width, height, title, colors, fontCss, extraCss = "", body }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(title)}">
  <title>${esc(title)}</title>
  <style>
    ${fontCss}
    svg { font-family: 'JetBrains Mono', monospace; }
    .card-bg { fill: ${colors.card}; stroke: ${colors.border}; stroke-width: 1.5; }
    .txt-main { fill: ${colors.text}; }
    .txt-sec { fill: ${colors.secondary}; }
    .txt-accent { fill: ${colors.squares[3]}; }
    .badge-sample { fill: ${colors.secondary}; font-size: 11px; opacity: 0.75; }

    @keyframes sqPop {
      0%, 66% { opacity: 1; transform: scale(1); }
      74%, 78% { opacity: 0; transform: scale(0.35); }
      88%, 100% { opacity: 1; transform: scale(1); }
    }
    @keyframes fadeCycle {
      0%, 66% { opacity: 1; transform: translateY(0); }
      74%, 78% { opacity: 0; transform: translateY(4px); }
      88%, 100% { opacity: 1; transform: translateY(0); }
    }
    @keyframes tileFlip {
      0%, 66% { opacity: 1; transform: scaleY(1); }
      74%, 78% { opacity: 0; transform: scaleY(0.1); }
      88%, 100% { opacity: 1; transform: scaleY(1); }
    }
    @keyframes towerDrop {
      0%, 66% { opacity: 1; transform: translateY(0) scale(1); }
      74%, 78% { opacity: 0; transform: translateY(-16px) scale(0.8); }
      88%, 100% { opacity: 1; transform: translateY(0) scale(1); }
    }
    @keyframes lineGrow {
      0%, 66% { stroke-dashoffset: 0; }
      74%, 78% { stroke-dashoffset: 300; }
      90%, 100% { stroke-dashoffset: 0; }
    }

    .sq-pop {
      transform-box: fill-box;
      transform-origin: center;
      animation: sqPop 12s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
    }
    .fade-cycle {
      animation: fadeCycle 12s ease-out infinite both;
    }
    .tile-flip {
      transform-box: fill-box;
      transform-origin: center;
      animation: tileFlip 12s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
    }
    .tower-drop {
      transform-box: fill-box;
      transform-origin: center;
      animation: towerDrop 12s cubic-bezier(0.22, 1, 0.36, 1) infinite both;
    }
    ${extraCss}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        opacity: 1 !important;
        transform: none !important;
        stroke-dashoffset: 0 !important;
      }
    }
  </style>
  <rect class="card-bg" x="1" y="1" width="${width - 2}" height="${height - 2}" rx="16"/>
  ${body}
</svg>`;
}

function sampleBadge(width, isSample) {
  if (!isSample) return "";
  return `<text x="${width - 24}" y="28" text-anchor="end" class="badge-sample">Sample data</text>`;
}

function wrapText(text, maxChars) {
  const words = text.split(/\s+/);
  const lines = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length <= maxChars) {
      cur = (cur + " " + w).trim();
    } else {
      if (cur) lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// 1. HEADER (1280 x 420)
async function renderHeader(config, avatarData, colors, mode) {
  const width = 1280;
  const height = 420;
  let portraitSvg = "";
  let gridX = 432;

  if (avatarData.mode === "full-grid") {
    const { cols, rows, grid } = avatarData;
    const pX = 48;
    const pY = 38;
    const pSize = 3.6;
    const pPitch = 4.3;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const fill = grid[y][x];
        const delay = (((x + y) / 2) * 0.014).toFixed(2);
        portraitSvg += `<rect x="${(pX + x * pPitch).toFixed(1)}" y="${(pY + y * pPitch).toFixed(1)}" width="${pSize}" height="${pSize}" rx="0.9" fill="${fill}" class="sq-pop" style="animation-delay:${delay}s"/>`;
      }
    }
    gridX = Math.round(pX + cols * pPitch + 44);
  } else if (avatarData.mode === "full") {
    const imgW = avatarData.width;
    const imgH = avatarData.height;
    const pX = 52;
    const pY = Math.round((height - imgH) / 2);
    portraitSvg = `
      <defs>
        <clipPath id="avatar-clip-${mode}">
          <rect x="${pX}" y="${pY}" width="${imgW}" height="${imgH}" rx="12"/>
        </clipPath>
      </defs>
      <g class="fade-cycle" style="animation-delay:0.08s">
        <rect x="${pX - 3}" y="${pY - 3}" width="${imgW + 6}" height="${imgH + 6}" rx="14" fill="${colors.squares[0]}" stroke="${colors.squares[2]}" stroke-width="1.5"/>
        <image href="${avatarData.dataUri}" x="${pX}" y="${pY}" width="${imgW}" height="${imgH}" clip-path="url(#avatar-clip-${mode})" preserveAspectRatio="xMidYMid meet"/>
      </g>
    `;
    gridX = pX + imgW + 44;
  } else {
    const palette = getPortraitPalette(colors, mode);
    const pX = 44;
    const pY = 40;
    const pSize = 7;
    const pPitch = 8.5;
    for (let y = 0; y < 40; y++) {
      for (let x = 0; x < 40; x++) {
        const shade = avatarData.grid[y][x];
        const fill = palette[shade];
        const delay = ((x + y) * 0.014).toFixed(2);
        const cls = shade === 0 ? "" : `class="sq-pop" style="animation-delay:${delay}s"`;
        portraitSvg += `<rect x="${(pX + x * pPitch).toFixed(1)}" y="${(pY + y * pPitch).toFixed(1)}" width="${pSize}" height="${pSize}" rx="1.8" fill="${fill}" ${cls}/>`;
      }
    }
  }

  // Right: 5x7 pixel name on contribution grid
  const name = (config.shortName || config.username).toUpperCase().slice(0, 8);
  const letters = name.split("").map((ch) => PIXEL_FONT_5X7[ch] || PIXEL_FONT_5X7[" "]);
  const textCols = letters.reduce((acc, g, idx) => acc + g[0].length + (idx > 0 ? 1 : 0), 0);
  const padCols = 2;
  const totalCols = Math.max(48, textCols + padCols * 2);
  const totalRows = 11;
  const startCol = Math.floor((totalCols - textCols) / 2);
  const startRow = 2;

  const nameMask = Array.from({ length: totalRows }, () => Array(totalCols).fill(false));
  let curCol = startCol;
  for (const glyph of letters) {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < glyph[r].length; c++) {
        if (glyph[r][c] === "1") {
          nameMask[startRow + r][curCol + c] = true;
        }
      }
    }
    curCol += glyph[0].length + 1;
  }

  const gridY = 48;
  const availW = width - gridX - 44;
  const cellPitch = Math.min(15.5, availW / totalCols);
  const cellSize = +(cellPitch - 2.4).toFixed(1);
  const rand = seededRand(20261221);

  let nameGridSvg = "";
  for (let r = 0; r < totalRows; r++) {
    for (let c = 0; c < totalCols; c++) {
      const cx = (gridX + c * cellPitch).toFixed(1);
      const cy = (gridY + r * cellPitch).toFixed(1);
      const isName = nameMask[r][c];
      const bgLevel = rand() < 0.55 ? 0 : rand() < 0.85 ? 1 : 2;
      const bgFill = colors.squares[bgLevel];
      // Base random graph cell
      nameGridSvg += `<rect x="${cx}" y="${cy}" width="${cellSize}" height="${cellSize}" rx="2.5" fill="${bgFill}"/>`;
      if (isName) {
        const delay = (0.35 + c * 0.028).toFixed(2);
        const sweepDelay = (0.85 + c * 0.025).toFixed(2);
        const fill = mode === "dark" ? colors.squares[4] : colors.squares[4];
        const glowFill = mode === "dark" ? "#FFFFFF" : colors.squares[2];
        nameGridSvg += `<rect x="${cx}" y="${cy}" width="${cellSize}" height="${cellSize}" rx="2.5" fill="${fill}" class="sq-pop" style="animation-delay:${delay}s"/>`;
        nameGridSvg += `<rect x="${cx}" y="${cy}" width="${cellSize}" height="${cellSize}" rx="2.5" fill="${glowFill}" class="sweep-cell" style="animation-delay:${sweepDelay}s"/>`;
      }
    }
  }

  const infoY = gridY + totalRows * cellPitch + 44;
  const roleLines = wrapText(config.role, 54).slice(0, 2);
  let roleSvg = roleLines
    .map(
      (line, i) =>
        `<text x="${gridX}" y="${infoY + i * 28}" font-size="18" font-weight="400" class="txt-main fade-cycle" style="animation-delay:${(0.8 + i * 0.12).toFixed(2)}s">${esc(line)}</text>`
    )
    .join("");

  const metaY = infoY + roleLines.length * 28 + 22;
  const metaText = config.location ? `@${config.username}  •  ${config.location}` : `@${config.username}`;
  const metaSvg = `<text x="${gridX}" y="${metaY}" font-size="15" font-weight="400" class="txt-sec fade-cycle" style="animation-delay:1.1s">${esc(metaText)}</text>`;

  const extraCss = `
    @keyframes sweepGlow {
      0%, 16% { opacity: 0; }
      22% { opacity: 0.65; }
      30%, 100% { opacity: 0; }
    }
    .sweep-cell {
      animation: sweepGlow 12s ease-in-out infinite both;
    }
  `;

  const allText = `${config.username} ${config.role} ${config.location} @ •`;
  const fontCss = await embedFontCss(allText);

  return wrapSvg({
    width,
    height,
    title: `${config.username} — GitHub Profile Header`,
    colors,
    fontCss,
    extraCss,
    body: `${portraitSvg}${nameGridSvg}${roleSvg}${metaSvg}`,
  });
}

// 2. ABOUT (1280 x 260) — git log --graph
async function renderAbout(config, colors) {
  const width = 1280;
  const entries = config.about.slice(0, 4);
  const rowH = 44;
  const height = 86 + entries.length * rowH + 24;

  const headerText = "$ git log --graph --oneline -n 4";
  let rowsSvg = "";
  const lineX = 56;
  const startY = 88;
  const endY = startY + (entries.length - 1) * rowH;

  rowsSvg += `<line x1="${lineX}" y1="${startY}" x2="${lineX}" y2="${endY}" stroke="${colors.squares[3]}" stroke-width="2.5" stroke-dasharray="300" style="animation: lineGrow 12s ease-out infinite both;"/>`;

  let textCollect = headerText;
  entries.forEach((item, i) => {
    const y = startY + i * rowH;
    const hash = shortHash(item.message + item.date);
    const delay = (0.15 + i * 0.18).toFixed(2);
    const isHead = i === 0;
    const nodeFill = isHead ? colors.squares[4] : colors.squares[2];
    const headTag = isHead ? " (HEAD -> main)" : "";
    textCollect += ` ${hash}${headTag} ${item.message} ${item.date}`;

    rowsSvg += `
      <g class="fade-cycle" style="animation-delay:${delay}s">
        <rect x="${lineX - 6}" y="${y - 6}" width="12" height="12" rx="3" fill="${nodeFill}" stroke="${colors.card}" stroke-width="2"/>
        <text x="82" y="${y + 5}" font-size="14" font-weight="700" class="txt-accent">${hash}</text>
        ${isHead ? `<text x="152" y="${y + 5}" font-size="14" font-weight="700" fill="${colors.squares[4]}">(HEAD -&gt; main)</text>` : ""}
        <text x="${isHead ? 286 : 158}" y="${y + 5}" font-size="14.5" class="txt-main">${esc(item.message)}</text>
        <text x="${width - 40}" y="${y + 5}" text-anchor="end" font-size="13" class="txt-sec">${esc(item.date)}</text>
      </g>
    `;
  });

  const fontCss = await embedFontCss(textCollect);
  const body = `
    <text x="40" y="42" font-size="14" font-weight="700" class="txt-sec">${esc(headerText)}</text>
    ${rowsSvg}
  `;
  return wrapSvg({ width, height, title: "About — git log", colors, fontCss, body });
}

// 3. STACK (1280 x 290) — 5 or 8 tiles per row
async function renderStack(config, colors) {
  const width = 1280;
  const tools = config.stack.slice(0, 16);
  const cols = tools.length <= 10 ? 5 : 8;
  const rows = Math.ceil(tools.length / cols);
  const tileW = cols === 5 ? 224 : 136;
  const tileH = 92;
  const gapX = 18;
  const gapY = 16;
  const startX = (width - (cols * tileW + (cols - 1) * gapX)) / 2;
  const startY = 64;
  const height = startY + rows * tileH + (rows - 1) * gapY + 30;

  let textCollect = "TECH STACK";
  let tilesSvg = "";

  tools.forEach((tool, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = startX + c * (tileW + gapX);
    const y = startY + r * (tileH + gapY);
    const delay = (idx * 0.06).toFixed(2);
    textCollect += " " + tool.name;

    const iconRaw = getIconSvg(tool.slug, 28, colors.squares[4]);
    // Position icon inside nested svg
    const iconPositioned = iconRaw.replace(
      "<svg ",
      `<svg x="${x + (tileW - 28) / 2}" y="${y + 18}" `
    );

    tilesSvg += `
      <g class="tile-flip" style="animation-delay:${delay}s">
        <rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="10" fill="${colors.squares[0]}" stroke="${colors.border}" stroke-width="1.2"/>
        ${iconPositioned}
        <text x="${x + tileW / 2}" y="${y + 72}" text-anchor="middle" font-size="12.5" font-weight="700" class="txt-main">${esc(tool.name)}</text>
      </g>
    `;
  });

  const fontCss = await embedFontCss(textCollect);
  const body = `
    <text x="40" y="38" font-size="13" font-weight="700" letter-spacing="1.5" class="txt-sec">TECH STACK</text>
    ${tilesSvg}
  `;
  return wrapSvg({ width, height, title: "Tech Stack", colors, fontCss, body });
}

// 4. STATS (630 x 310) — half width, stacked block towers on log scale
async function renderStats(data, colors) {
  const width = 630;
  const height = 310;
  const s = data.stats;
  const items = [
    { label: "Commits", value: s.commits },
    { label: "PRs", value: s.prs },
    { label: "Issues", value: s.issues },
    { label: "Stars", value: s.stars },
    { label: "Repos", value: s.repos },
  ];

  const maxBlocks = 10;
  const maxLog = Math.max(1, ...items.map((it) => Math.log10(it.value + 1)));
  const colW = 104;
  const startX = (width - items.length * colW) / 2;
  const baseY = 252;
  const blockW = 48;
  const blockH = 12;
  const blockGap = 4;

  let textCollect = "GITHUB STATS Sample data";
  let towersSvg = "";

  items.forEach((it, idx) => {
    const cx = startX + idx * colW + colW / 2;
    const bx = cx - blockW / 2;
    const count = it.value <= 0 ? 1 : Math.max(1, Math.min(maxBlocks, Math.round((Math.log10(it.value + 1) / maxLog) * maxBlocks)));
    textCollect += ` ${it.label} ${it.value}`;

    for (let b = 0; b < count; b++) {
      const by = baseY - (b + 1) * (blockH + blockGap);
      const shadeIdx = Math.min(4, 1 + Math.floor((b / maxBlocks) * 4));
      const delay = (idx * 0.12 + b * 0.05).toFixed(2);
      towersSvg += `<rect x="${bx}" y="${by}" width="${blockW}" height="${blockH}" rx="3" fill="${colors.squares[shadeIdx]}" class="tower-drop" style="animation-delay:${delay}s"/>`;
    }

    const topY = baseY - count * (blockH + blockGap) - 10;
    const numDelay = (idx * 0.12 + count * 0.05 + 0.08).toFixed(2);
    towersSvg += `<text x="${cx}" y="${topY}" text-anchor="middle" font-size="16" font-weight="700" class="txt-main fade-cycle" style="animation-delay:${numDelay}s">${it.value}</text>`;
    towersSvg += `<text x="${cx}" y="${baseY + 24}" text-anchor="middle" font-size="12.5" class="txt-sec">${esc(it.label)}</text>`;
  });

  const fontCss = await embedFontCss(textCollect);
  const body = `
    <text x="28" y="34" font-size="13" font-weight="700" letter-spacing="1.5" class="txt-sec">GITHUB STATS</text>
    ${sampleBadge(width, data.isSample)}
    ${towersSvg}
  `;
  return wrapSvg({ width, height, title: "GitHub Stats", colors, fontCss, body });
}

// 5. LANGUAGES (630 x 310) — half width, 10x10 square grid (1% each)
async function renderLanguages(data, colors) {
  const width = 630;
  const height = 310;
  const langs = data.languages.slice(0, 5);
  const totalSize = langs.reduce((sum, l) => sum + l.size, 0) || 1;

  // Allocate exactly 100 squares
  const entries = langs.map((l, idx) => ({
    name: l.name,
    pct: Math.round((l.size / totalSize) * 100),
    color: colors.squares[4 - Math.min(3, idx)],
  }));
  let sumPct = entries.reduce((s, e) => s + e.pct, 0);
  if (entries.length > 0 && sumPct !== 100) {
    entries[0].pct += 100 - sumPct;
  }

  const cells = [];
  for (const e of entries) {
    for (let i = 0; i < e.pct; i++) cells.push(e.color);
  }
  while (cells.length < 100) cells.push(colors.squares[0]);

  const gridX = 34;
  const gridY = 64;
  const cellS = 18;
  const pitch = 21;
  let gridSvg = "";
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const delay = (i * 0.015).toFixed(2);
    gridSvg += `<rect x="${gridX + c * pitch}" y="${gridY + r * pitch}" width="${cellS}" height="${cellS}" rx="3.5" fill="${cells[i]}" class="sq-pop" style="animation-delay:${delay}s"/>`;
  }

  let textCollect = "LANGUAGES Sample data %";
  let legendSvg = "";
  entries.forEach((e, idx) => {
    const ly = 86 + idx * 38;
    const delay = (0.3 + idx * 0.1).toFixed(2);
    textCollect += ` ${e.name} ${e.pct}`;
    legendSvg += `
      <g class="fade-cycle" style="animation-delay:${delay}s">
        <rect x="280" y="${ly - 12}" width="14" height="14" rx="3" fill="${e.color}"/>
        <text x="304" y="${ly}" font-size="14" font-weight="700" class="txt-main">${esc(e.name)}</text>
        <text x="${width - 34}" y="${ly}" text-anchor="end" font-size="14" class="txt-sec">${e.pct}%</text>
      </g>
    `;
  });

  const fontCss = await embedFontCss(textCollect);
  const body = `
    <text x="28" y="34" font-size="13" font-weight="700" letter-spacing="1.5" class="txt-sec">LANGUAGES</text>
    ${sampleBadge(width, data.isSample)}
    ${gridSvg}
    ${legendSvg}
  `;
  return wrapSvg({ width, height, title: "Languages", colors, fontCss, body });
}

// 6. STREAK (1280 x 280) — Full year graph + longest streak highlight + metrics
async function renderStreak(data, colors) {
  const width = 1280;
  const height = 280;
  const cal = data.calendar;
  const weeks = cal.weeks.slice(-52);

  const lStart = cal.longestStreak.start;
  const lEnd = cal.longestStreak.end;

  const gx = 40;
  const gy = 68;
  const pitch = 16;
  const sq = 13;

  let gridSvg = "";
  let streakIdx = 0;
  weeks.forEach((week, w) => {
    week.forEach((day, d) => {
      const x = gx + w * pitch;
      const y = gy + d * pitch;
      const fill = colors.squares[day.level] || colors.squares[0];
      gridSvg += `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${fill}"/>`;

      const inLongest = lStart && lEnd && day.date >= lStart && day.date <= lEnd && day.count > 0;
      if (inLongest) {
        const delay = (0.3 + streakIdx * 0.045).toFixed(2);
        streakIdx++;
        gridSvg += `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${colors.squares[4]}" stroke="${colors.text}" stroke-width="1" class="sq-pop" style="animation-delay:${delay}s"/>`;
      }
    });
  });

  // Right panel: metrics
  const mx = 910;
  const metrics = [
    { label: "Total Contributions", value: `${cal.totalContributions}`, sub: "Past 12 months" },
    {
      label: "Current Streak",
      value: `${cal.currentStreak.length} days`,
      sub: cal.currentStreak.start ? `${cal.currentStreak.start} → ${cal.currentStreak.end}` : "No active streak",
    },
    {
      label: "Longest Streak",
      value: `${cal.longestStreak.length} days`,
      sub: cal.longestStreak.start ? `${cal.longestStreak.start} → ${cal.longestStreak.end}` : "—",
    },
  ];

  let textCollect = "CONTRIBUTION STREAK Sample data →";
  let metricsSvg = "";
  metrics.forEach((m, i) => {
    const my = 76 + i * 64;
    const delay = (0.25 + i * 0.14).toFixed(2);
    textCollect += ` ${m.label} ${m.value} ${m.sub}`;
    metricsSvg += `
      <g class="fade-cycle" style="animation-delay:${delay}s">
        <text x="${mx}" y="${my}" font-size="12" class="txt-sec">${esc(m.label)}</text>
        <text x="${mx}" y="${my + 22}" font-size="20" font-weight="700" class="txt-main">${esc(m.value)}</text>
        <text x="${mx}" y="${my + 39}" font-size="11.5" class="txt-sec">${esc(m.sub)}</text>
      </g>
    `;
  });

  const fontCss = await embedFontCss(textCollect);
  const body = `
    <text x="40" y="36" font-size="13" font-weight="700" letter-spacing="1.5" class="txt-sec">CONTRIBUTION STREAK</text>
    ${sampleBadge(width, data.isSample)}
    ${gridSvg}
    <line x1="884" y1="54" x2="884" y2="${height - 32}" stroke="${colors.border}" stroke-width="1.5"/>
    ${metricsSvg}
  `;
  return wrapSvg({ width, height, title: "Contribution Streak", colors, fontCss, body });
}

// 7a. PROJECTS HEADING (1280 x 64)
async function renderProjectsHeading(colors) {
  const width = 1280;
  const height = 64;
  const text = "FEATURED PROJECTS";
  const fontCss = await embedFontCss(text);
  let squares = "";
  for (let i = 0; i < 4; i++) {
    squares += `<rect x="${40 + i * 16}" y="25" width="12" height="12" rx="2.5" fill="${colors.squares[i + 1]}" class="sq-pop" style="animation-delay:${(i * 0.08).toFixed(2)}s"/>`;
  }
  const body = `
    ${squares}
    <text x="116" y="37" font-size="14" font-weight="700" letter-spacing="1.8" class="txt-sec">${text}</text>
  `;
  return wrapSvg({ width, height, title: "Featured Projects", colors, fontCss, body });
}

// 7b. PROJECT CARD (630 x 190)
async function renderProjectCard(project, idx, colors) {
  const width = 630;
  const height = 190;
  const descLines = wrapText(project.description, 52).slice(0, 2);
  const tags = (project.tags || []).slice(0, 3);

  let textCollect = `${project.name} ${project.description} ${project.language} ${tags.join(" ")} ↗`;
  const fontCss = await embedFontCss(textCollect);

  let descSvg = descLines
    .map(
      (line, i) =>
        `<text x="30" y="${80 + i * 24}" font-size="14" class="txt-sec fade-cycle" style="animation-delay:${(0.15 + i * 0.08).toFixed(2)}s">${esc(line)}</text>`
    )
    .join("");

  let tagX = 180;
  let tagsSvg = tags
    .map((tag, i) => {
      const tw = tag.length * 8 + 20;
      const el = `
        <g class="sq-pop" style="animation-delay:${(0.25 + i * 0.08).toFixed(2)}s">
          <rect x="${tagX}" y="138" width="${tw}" height="26" rx="6" fill="${colors.squares[0]}" stroke="${colors.border}" stroke-width="1"/>
          <text x="${tagX + tw / 2}" y="155" text-anchor="middle" font-size="11.5" class="txt-main">${esc(tag)}</text>
        </g>
      `;
      tagX += tw + 8;
      return el;
    })
    .join("");

  const body = `
    <rect x="30" y="28" width="14" height="14" rx="3" fill="${colors.squares[4]}" class="sq-pop" style="animation-delay:${(idx * 0.08).toFixed(2)}s"/>
    <text x="54" y="41" font-size="19" font-weight="700" class="txt-main">${esc(project.name)}</text>
    <text x="${width - 30}" y="41" text-anchor="end" font-size="16" class="txt-accent">↗</text>
    ${descSvg}
    <rect x="30" y="145" width="10" height="10" rx="2" fill="${colors.squares[3]}"/>
    <text x="48" y="155" font-size="12.5" font-weight="700" class="txt-main">${esc(project.language)}</text>
    ${tagsSvg}
  `;
  return wrapSvg({ width, height, title: project.name, colors, fontCss, body });
}

// 8. LINK BUTTON CARD (300 x 92)
async function renderLinkCard(link, idx, colors) {
  const width = 300;
  const height = 92;
  const textCollect = `${link.label} ${link.handle}`;
  const fontCss = await embedFontCss(textCollect);

  const iconRaw = getIconSvg(link.slug, 26, colors.squares[4]).replace(
    "<svg ",
    `<svg x="22" y="33" `
  );

  const body = `
    <g class="tile-flip" style="animation-delay:${(idx * 0.1).toFixed(2)}s">
      <rect x="14" y="16" width="42" height="60" rx="10" fill="${colors.squares[0]}"/>
      ${iconRaw}
      <text x="72" y="40" font-size="15" font-weight="700" class="txt-main">${esc(link.label)}</text>
      <text x="72" y="61" font-size="12" class="txt-sec">${esc(link.handle)}</text>
    </g>
  `;
  return wrapSvg({ width, height, title: link.label, colors, fontCss, body });
}

// 9. FOOTER (1280 x 110) — git push origin main -> progress squares -> Everything up-to-date
async function renderFooter(colors) {
  const width = 1280;
  const height = 110;
  const cmdText = "$ git push origin main";
  const doneText = "Everything up-to-date";
  const fontCss = await embedFontCss(`${cmdText} ${doneText}`);

  const totalSquares = 36;
  const startX = 40;
  const sqY = 58;
  const sqSize = 14;
  const pitch = 18;
  let barSvg = "";
  for (let i = 0; i < totalSquares; i++) {
    const shade = colors.squares[Math.min(4, 1 + Math.floor((i / totalSquares) * 4))];
    const delay = (0.15 + i * 0.035).toFixed(2);
    barSvg += `<rect x="${startX + i * pitch}" y="${sqY}" width="${sqSize}" height="${sqSize}" rx="3" fill="${colors.squares[0]}"/>`;
    barSvg += `<rect x="${startX + i * pitch}" y="${sqY}" width="${sqSize}" height="${sqSize}" rx="3" fill="${shade}" class="sq-pop" style="animation-delay:${delay}s"/>`;
  }

  const body = `
    <text x="40" y="38" font-size="14" font-weight="700" class="txt-main">${cmdText}</text>
    ${barSvg}
    <text x="${width - 40}" y="70" text-anchor="end" font-size="14" font-weight="700" class="txt-accent fade-cycle" style="animation-delay:1.45s">${doneText}</text>
  `;
  return wrapSvg({ width, height, title: "Footer — git push origin main", colors, fontCss, body });
}

function buildReadme(config) {
  const pic = (name, alt, width) =>
    `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg" /><img src="profile/cards/${name}-light.svg" alt="${esc(alt)}" width="${width}" /></picture>`;

  const linkPic = (name, alt) =>
    `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg" /><img src="profile/cards/${name}-light.svg" alt="${esc(alt)}" width="23%" /></picture>`;

  const projectsRow1 = config.projects
    .slice(0, 2)
    .map((p, i) => `<a href="${esc(p.url)}">${pic(`project-${i + 1}`, `${p.name} — ${p.description}`, "49%")}</a>`)
    .join(" ");
  const projectsRow2 = config.projects
    .slice(2, 4)
    .map((p, i) => `<a href="${esc(p.url)}">${pic(`project-${i + 3}`, `${p.name} — ${p.description}`, "49%")}</a>`)
    .join(" ");

  const linksRow = config.links
    .slice(0, 4)
    .map((l, i) => `<a href="${esc(l.url)}">${linkPic(`link-${i + 1}`, `${l.label}: ${l.handle}`)}</a>`)
    .join(" ");

  return `<p align="center">
  ${pic("header", `${config.username} — ${config.role}`, "100%")}
</p>

<p align="center">
  ${pic("stack", `${config.username} tech stack`, "100%")}
</p>

<p align="center">
  ${pic("stats", `${config.username} GitHub statistics`, "49%")}
  ${pic("languages", `${config.username} top languages`, "49%")}
</p>

<p align="center">
  ${pic("streak", `${config.username} contribution streak`, "100%")}
</p>

<p align="center">
  ${pic("projects-heading", "Featured projects", "100%")}
</p>

<p align="center">
  ${projectsRow1}
</p>

<p align="center">
  ${projectsRow2}
</p>

<p align="center">
  ${linksRow}
</p>

<p align="center">
  ${pic("footer", "git push origin main — Everything up-to-date", "100%")}
</p>
`;
}

function buildPreviewHtml(config) {
  const renderMode = (mode) => `
    <section class="panel ${mode}">
      <div class="mode-label">${mode.toUpperCase()} MODE</div>
      <div class="readme-wrap">
        <img src="cards/header-${mode}.svg" class="full" alt="Header" />
        <img src="cards/stack-${mode}.svg" class="full" alt="Stack" />
        <div class="pair">
          <img src="cards/stats-${mode}.svg" alt="Stats" />
          <img src="cards/languages-${mode}.svg" alt="Languages" />
        </div>
        <img src="cards/streak-${mode}.svg" class="full" alt="Streak" />
        <img src="cards/projects-heading-${mode}.svg" class="full" alt="Projects heading" />
        <div class="pair">
          <a href="${esc(config.projects[0].url)}" target="_blank"><img src="cards/project-1-${mode}.svg" alt="Project 1" /></a>
          <a href="${esc(config.projects[1].url)}" target="_blank"><img src="cards/project-2-${mode}.svg" alt="Project 2" /></a>
        </div>
        <div class="pair">
          <a href="${esc(config.projects[2].url)}" target="_blank"><img src="cards/project-3-${mode}.svg" alt="Project 3" /></a>
          <a href="${esc(config.projects[3].url)}" target="_blank"><img src="cards/project-4-${mode}.svg" alt="Project 4" /></a>
        </div>
        <div class="links">
          ${config.links.slice(0, 4).map((l, i) => `<a href="${esc(l.url)}" target="_blank"><img src="cards/link-${i + 1}-${mode}.svg" alt="${esc(l.label)}" /></a>`).join("")}
        </div>
        <img src="cards/footer-${mode}.svg" class="full" alt="Footer" />
      </div>
    </section>
  `;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${esc(config.username)} — Profile Cards Preview</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, sans-serif; background: #111827; color: #f3f4f6; }
    .container { display: grid; grid-template-columns: 1fr; gap: 32px; padding: 28px; max-width: 960px; margin: 0 auto; }
    .panel { border-radius: 16px; padding: 24px; border: 1px solid #374151; }
    .panel.dark { background: #0d1117; color: #e6edf3; }
    .panel.light { background: #ffffff; color: #1f2328; }
    .mode-label { font-size: 12px; font-weight: 700; letter-spacing: 0.1em; opacity: 0.7; margin-bottom: 16px; }
    .readme-wrap { width: 100%; max-width: 896px; margin: 0 auto; display: flex; flex-direction: column; gap: 12px; }
    .full { width: 100%; display: block; }
    .pair { display: flex; gap: 2%; }
    .pair > img, .pair > a { width: 49%; display: block; }
    .pair > a > img { width: 100%; display: block; }
    .links { display: flex; justify-content: space-between; gap: 2%; }
    .links > a { width: 23.5%; display: block; }
    .links > a > img { width: 100%; display: block; }
  </style>
</head>
<body>
  <div class="container">
    ${renderMode("dark")}
    ${renderMode("light")}
  </div>
</body>
</html>`;
}

async function main() {
  const config = JSON.parse(await fs.readFile(path.join(__dirname, "config.json"), "utf8"));

  let ghData;
  const dataPath = path.join(__dirname, "data", "github.json");
  try {
    ghData = JSON.parse(await fs.readFile(dataPath, "utf8"));
    ghData.isSample = false;
  } catch {
    ghData = getSampleGitHubData(config.username);
  }

  let avatarData;
  if (config.avatar?.mode === "full-grid") {
    avatarData = { mode: "full-grid", ...(await buildFullAvatarGrid(rootDir, config.avatar)) };
  } else if (config.avatar?.mode === "full") {
    avatarData = { mode: "full", ...(await buildFullAvatarDataUri(rootDir, config.avatar)) };
  } else {
    avatarData = { mode: "grid", grid: await buildAvatarGrid(rootDir, config.avatar) };
  }
  await fs.mkdir(cardsDir, { recursive: true });

  for (const mode of ["light", "dark"]) {
    const colors = config.theme[mode];
    const outputs = [
      ["header", await renderHeader(config, avatarData, colors, mode)],
      ["stack", await renderStack(config, colors)],
      ["stats", await renderStats(ghData, colors)],
      ["languages", await renderLanguages(ghData, colors)],
      ["streak", await renderStreak(ghData, colors)],
      ["projects-heading", await renderProjectsHeading(colors)],
      ["footer", await renderFooter(colors)],
    ];

    for (let i = 0; i < 4; i++) {
      const proj = config.projects[i];
      if (proj) outputs.push([`project-${i + 1}`, await renderProjectCard(proj, i, colors)]);
      const lnk = config.links[i];
      if (lnk) outputs.push([`link-${i + 1}`, await renderLinkCard(lnk, i, colors)]);
    }

    await Promise.all(
      outputs.map(([name, svg]) =>
        fs.writeFile(path.join(cardsDir, `${name}-${mode}.svg`), svg, "utf8")
      )
    );
  }

  await fs.writeFile(path.join(rootDir, "README.md"), buildReadme(config), "utf8");
  await fs.writeFile(path.join(__dirname, "preview.html"), buildPreviewHtml(config), "utf8");
  console.log(`Rendered all SVG cards (${ghData.isSample ? "sample data" : "live GitHub data"}), README.md, and preview.html.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
