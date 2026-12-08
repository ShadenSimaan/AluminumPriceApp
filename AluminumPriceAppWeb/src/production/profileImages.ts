// Drawings of every makat (profile cross-sections and Kalil accessories), exported from the Alumin-Packer
// database (Makat.Image / Extra.Image) by scripts/alumin-packer/export-images.ps1 into public/profiles.
// Photos the user uploads for a profile (הגדרות פרופילים) take precedence over the bundled drawing.
import index from "./data/profileImages.json";

const files = index as Record<string, string>;
let uploaded = new Map<string, string>();

/** Registers the photos uploaded in the profile settings (by makat); called whenever the catalog is rebuilt. */
export function setUploadedMakatImages(entries: [string, string][]) {
  uploaded = new Map(entries.map(([m, src]) => [m.trim(), src]));
}

/** The bundled drawing of the makat, ignoring uploaded photos. */
export function bundledMakatImageUrl(makat: string | undefined | null): string | undefined {
  const key = makat?.trim();
  if (!key) return undefined;
  const file = files[key];
  return file ? `/profiles/${file}` : undefined;
}

/** URL of the makat's photo or drawing, if there is one. */
export function makatImageUrl(makat: string | undefined | null): string | undefined {
  const key = makat?.trim();
  if (!key) return undefined;
  return uploaded.get(key) ?? bundledMakatImageUrl(key);
}
