// Readela core: portable reading rules with no DOM, browser-extension API or
// UI dependency.

export { measureScripts, isLeftToRightText } from "./script.js";
export {
  DIRECTION,
  RTL_SHARE_THRESHOLD,
  RTL_LEAD_SHARE,
  TERM_WORDS,
  decideDirection,
  resolveDirection,
  directionOfText,
  isAddressText,
} from "./direction.js";
export {
  PREFERENCES_VERSION,
  PREFERENCES_KEY,
  DIRECTION_MODES,
  THEME_CHOICES,
  FONT_CHOICES,
  SIZE_CHOICES,
  SPACING_CHOICES,
  WIDTH_CHOICES,
  DEFAULT_PREFERENCES,
  LOOKS,
  BUNDLED_FONTS,
  FONT_LICENCES,
  normalizePreferences,
  isOnFor,
  lookOf,
  changesPage,
  resolveTypography,
} from "./preferences.js";
export { THEMES, PAGE_MARK, relativeLuminance, contrastRatio, colourAlpha } from "./theme.js";
export {
  MARKS_KEY,
  MARKS_VERSION,
  MARK_LIMIT,
  BLOCK_KINDS,
  POSITION_STEPS,
  fingerprint,
  conversationId,
  conversationKey,
  messageKey,
  rowFingerprint,
  blockKind,
  createPlace,
  locatePlace,
  normalizeMarks,
  findMark,
  indexMarks,
  canSave,
  saveMark,
  removeMark,
  changeFor,
  samePlace,
} from "./marker.js";
