export interface MenuPreferences {
  reduceMotion: boolean;
  showRelief: boolean;
  skipTitle: boolean;
  highContrast: boolean;
}

const key = 'worldweave:preferences:1';
const defaults: MenuPreferences = {reduceMotion:false, showRelief:true, skipTitle:false, highContrast:false};

export function readPreferences(): MenuPreferences {
  try {
    const stored = JSON.parse(localStorage.getItem(key) || 'null');
    if (stored && typeof stored === 'object') return {
      reduceMotion: typeof stored.reduceMotion === 'boolean' ? stored.reduceMotion : defaults.reduceMotion,
      showRelief: typeof stored.showRelief === 'boolean' ? stored.showRelief : defaults.showRelief,
      skipTitle: typeof stored.skipTitle === 'boolean' ? stored.skipTitle : defaults.skipTitle,
      highContrast: typeof stored.highContrast === 'boolean' ? stored.highContrast : defaults.highContrast,
    };
  } catch { /* Storage may be unavailable in browser private contexts. */ }
  return {...defaults};
}

export function writePreferences(preferences: MenuPreferences) {
  localStorage.setItem(key, JSON.stringify(preferences));
}
