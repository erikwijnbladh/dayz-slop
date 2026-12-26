// The portable build embeds the same audio and materials as data URLs.
// When served normally they stay individually cacheable.
declare global {
  interface Window {
    greyhavenAssets?: Record<string, string>
  }
}
export const standalone = import.meta.env.MODE === 'standalone'
export function asset(path: string): string {
  return standalone ? window.greyhavenAssets![path] : path
}
