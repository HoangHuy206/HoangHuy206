import * as simpleIcons from "simple-icons";

const CUSTOM_ICONS = {
  linkedin: {
    title: "LinkedIn",
    path: null,
    customSvg: (color) =>
      `<g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">` +
      `<rect x="2.5" y="2.5" width="19" height="19" rx="3.5"/>` +
      `<line x1="7.5" y1="10.5" x2="7.5" y2="17"/>` +
      `<circle cx="7.5" cy="7.2" r="0.8" fill="${color}"/>` +
      `<path d="M11.5 17v-6.5m0 2.5a3 3 0 0 1 5.5 1.5V17"/>` +
      `</g>`,
  },
  default: {
    title: "Code",
    path: null,
    customSvg: (color) =>
      `<g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">` +
      `<polyline points="8 7 3 12 8 17"/>` +
      `<polyline points="16 7 21 12 16 17"/>` +
      `<line x1="14" y1="5" x2="10" y2="19"/>` +
      `</g>`,
  },
};

export function getIconSvg(slug, size = 24, color = "currentColor") {
  const key = "si" + slug.charAt(0).toUpperCase() + slug.slice(1);
  const icon = simpleIcons[key];
  if (icon && icon.path) {
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="${color}" aria-hidden="true"><path d="${icon.path}"/></svg>`;
  }
  const fallback = CUSTOM_ICONS[slug] || CUSTOM_ICONS.default;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${fallback.customSvg(color)}</svg>`;
}
