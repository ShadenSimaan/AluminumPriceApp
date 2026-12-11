// Pictures of every makat. In order: a photo the user uploaded for the profile (הגדרות פרופילים), the official Klil
// picture (system.klil.co.il, bundled in public/klil by scripts/klil-system), then the Alumin-Packer drawing
// (Makat.Image / Extra.Image, exported by scripts/alumin-packer/export-images.ps1 into public/profiles).
import index from "./data/profileImages.json";
import { klilProfileImageUrl } from "./klilSystem";

const files = index as Record<string, string>;
let uploaded = new Map<string, string>();

/** Registers the photos uploaded in the profile settings (by makat); called whenever the catalog is rebuilt. */
export function setUploadedMakatImages(entries: [string, string][]) {
  uploaded = new Map(entries.map(([m, src]) => [m.trim(), src]));
}

/** The Alumin-Packer drawing of the makat. */
export function alumiPackerImageUrl(makat: string | undefined | null): string | undefined {
  const key = makat?.trim();
  if (!key) return undefined;
  const file = files[key];
  return file ? `/profiles/${file}` : undefined;
}

/** The bundled picture of the makat (Klil's, else Alumin-Packer's), ignoring uploaded photos. */
export function bundledMakatImageUrl(makat: string | undefined | null): string | undefined {
  return klilProfileImageUrl(makat) ?? alumiPackerImageUrl(makat);
}

/** URL of the makat's photo or drawing, if there is one. */
export function makatImageUrl(makat: string | undefined | null): string | undefined {
  const key = makat?.trim();
  if (!key) return undefined;
  return uploaded.get(key) ?? bundledMakatImageUrl(key);
}
