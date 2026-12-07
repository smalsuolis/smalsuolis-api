// Felling permits (leidimai kirsti mišką) come from the LKMP open-data export.
// In late November 2026 the site was rebuilt and the old
// /static/lkmp-data.geojson.zip started answering with the HTML of the new
// app (HTTP 200), so every run failed on "invalid signature: 0x6f64213c" ("<!do").
// The same data now lives under the MVIS name.
export const LUMBERING_ZIP_URL = 'https://lkmp.alisas.lt/static/mvis-lk-data.geojson.zip';

// The archive holds a single file named after it: x.geojson.zip -> x.geojson.
// Derived from the URL so that the next rename is a one-line change instead
// of a second silent "zip did not contain ..." failure.
export function geojsonEntryName(zipUrl: string): string {
  const fileName = new URL(zipUrl).pathname.split('/').pop() || '';
  if (!fileName.endsWith('.geojson.zip')) {
    throw new Error(`lumbering source is not a .geojson.zip: ${zipUrl}`);
  }
  return fileName.slice(0, -'.zip'.length);
}

const OWNERSHIP_BY_ID_DIGIT: Record<string, string> = {
  '1': 'Privati',
  '2': 'Valstybinė',
  '3': 'Privati',
};

// The MVIS export states ownership outright (nuosavybes_forma); the old
// export did not, and it was guessed from the first digit of the permit id.
// The guess is kept only as a fallback — it disagrees with the stated value
// on a handful of permits.
export function ownershipLabel(props: { id: string | number; nuosavybes_forma?: string | null }) {
  const stated = props.nuosavybes_forma?.trim();
  if (stated) return stated.charAt(0).toUpperCase() + stated.slice(1);
  return OWNERSHIP_BY_ID_DIGIT[String(props.id).charAt(0)] || '-';
}
