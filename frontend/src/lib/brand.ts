/**
 * Names that are never translated (C-22): the product name, and each language shown
 * in its own language so a user can always find theirs.
 */
export const APP_NAME = 'SmartMaintenance';
export const APP_NAME_FULL = 'SmartMaintenance Lite';

export const LANGUAGE_NAMES: Record<'es' | 'en', string> = {
  es: 'Español',
  en: 'English (United States)',
};

/** Date format tokens offered in the regional settings: technical, not translated. */
export const ISO_DATE_FORMAT = 'YYYY-MM-DD';

/** Logo initials and edition tag next to the product name. */
export const APP_INITIALS = 'SM';
export const APP_EDITION = 'Lite SaaS';

/** Short language names for compact toggles. */
export const LANGUAGE_SHORT_NAMES: Record<'es' | 'en', string> = {
  es: 'Español',
  en: 'English',
};

/** Edition label under the product name in the sidebar. */
export const APP_EDITION_SIDEBAR = 'Lite Edition';

/** Keyboard key names shown as hints: the same on every keyboard layout. */
export const KEY_ESCAPE = 'Esc';
