// Validated character customization options (server enforces whitelist)

export const SKIN_TONES = [
  { id: 'porcelain', label: 'Fair', hex: '#f0cbb0' },
  { id: 'warm', label: 'Warm', hex: '#dfb08a' },
  { id: 'olive', label: 'Olive', hex: '#c68f63' },
  { id: 'tan', label: 'Coastal Tan', hex: '#a87049' },
  { id: 'bronze', label: 'Bronze', hex: '#865433' },
  { id: 'deep', label: 'Deep', hex: '#593722' }
];

export const HAIR_COLORS = [
  { id: 'black', label: 'Jet Black', hex: '#1e1d1c' },
  { id: 'espresso', label: 'Espresso', hex: '#3d281c' },
  { id: 'chestnut', label: 'Chestnut', hex: '#683f26' },
  { id: 'auburn', label: 'Auburn', hex: '#8d4324' },
  { id: 'sandy', label: 'Sandy Blonde', hex: '#bda06b' },
  { id: 'silver', label: 'Salt & Pepper', hex: '#9ca3a8' }
];

export const JACKET_COLORS = [
  { id: 'oilskin', label: 'Harbour Ochre', hex: '#c98a2e' },
  { id: 'navy', label: 'Deep Navy', hex: '#22384e' },
  { id: 'kelp', label: 'Pine Olive', hex: '#3d5642' },
  { id: 'rust', label: 'Buoy Rust', hex: '#9d4332' },
  { id: 'slate', label: 'Storm Slate', hex: '#485866' },
  { id: 'cream', label: 'Seafoam Canvas', hex: '#b8b29f' }
];

export const PANTS_COLORS = [
  { id: 'wader_khaki', label: 'Khaki Waders', hex: '#6e6552' },
  { id: 'denim', label: 'Dark Denim', hex: '#2f3d4c' },
  { id: 'charcoal', label: 'Charcoal', hex: '#2c3035' },
  { id: 'olive_pant', label: 'Field Olive', hex: '#4a523e' }
];

export const BOOT_COLORS = [
  { id: 'rubber_dark', label: 'Sea Rubber', hex: '#222628' },
  { id: 'leather', label: 'Deck Brown', hex: '#4d3221' },
  { id: 'olive_boot', label: 'Marsh Green', hex: '#2e3e34' }
];

export const HAT_STYLES = [
  { id: 'cap', label: 'Angler Cap' },
  { id: 'bucket', label: 'Sun Bucket' },
  { id: 'beanie', label: 'Wool Beanie' },
  { id: 'none', label: 'No Hat' }
];

export const HAIR_STYLES = [
  { id: 'short', label: 'Short Crop' },
  { id: 'swept', label: 'Swept Back' },
  { id: 'medium', label: 'Medium Wave' }
];

export const BODY_BUILDS = [
  { id: 'lean', label: 'Lean', shoulderScale: 0.93, torsoScale: 0.94 },
  { id: 'average', label: 'Balanced', shoulderScale: 1.0, torsoScale: 1.0 },
  { id: 'broad', label: 'Broad', shoulderScale: 1.09, torsoScale: 1.07 }
];

export const DEFAULT_APPEARANCE = {
  skinTone: 'warm',
  hairColor: 'espresso',
  hairStyle: 'short',
  jacketColor: 'navy',
  pantsColor: 'wader_khaki',
  bootColor: 'rubber_dark',
  hatStyle: 'cap',
  build: 'average'
};

function pickValid(list, id, fallbackId) {
  return list.some((item) => item.id === id) ? id : fallbackId;
}

export function sanitizeAppearance(input = {}) {
  return {
    skinTone: pickValid(SKIN_TONES, input.skinTone, DEFAULT_APPEARANCE.skinTone),
    hairColor: pickValid(HAIR_COLORS, input.hairColor, DEFAULT_APPEARANCE.hairColor),
    hairStyle: pickValid(HAIR_STYLES, input.hairStyle, DEFAULT_APPEARANCE.hairStyle),
    jacketColor: pickValid(JACKET_COLORS, input.jacketColor, DEFAULT_APPEARANCE.jacketColor),
    pantsColor: pickValid(PANTS_COLORS, input.pantsColor, DEFAULT_APPEARANCE.pantsColor),
    bootColor: pickValid(BOOT_COLORS, input.bootColor, DEFAULT_APPEARANCE.bootColor),
    hatStyle: pickValid(HAT_STYLES, input.hatStyle, DEFAULT_APPEARANCE.hatStyle),
    build: pickValid(BODY_BUILDS, input.build, DEFAULT_APPEARANCE.build)
  };
}

export function getColorHex(list, id) {
  const found = list.find((item) => item.id === id);
  return found ? found.hex : list[0].hex;
}

export function getBuildScales(id) {
  return BODY_BUILDS.find((item) => item.id === id) || BODY_BUILDS[1];
}

export function sanitizeDisplayName(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[^\w\s\-'.]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);
}
