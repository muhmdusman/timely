export const THEME_STORAGE_KEY = 'timely.theme'

/** Matches --canvas in globals.css so the browser chrome blends with the app. */
export const THEME_COLORS = {
  light: '#f4f4f4',
  dark: '#171717',
} as const

/**
 * Inline script for <head>. Applies the saved theme before first paint so
 * there is no flash of the wrong theme.
 */
export const themeInitScript = `(function(){try{var t=localStorage.getItem('${THEME_STORAGE_KEY}')||'system';var d=t==='dark'||(t!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;r.classList.toggle('dark',d);r.style.colorScheme=d?'dark':'light';}catch(e){}})();`
