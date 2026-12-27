export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "kifu-hozon:theme";

export const themeInitScript = `try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark";
}

export function currentTheme(): Theme {
  const value = document.documentElement.dataset.theme;
  if (isTheme(value)) return value;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {}
}
