// MVIS export of felling permits. Replaced /static/lkmp-data.geojson.zip,
// which since the site rebuild in Nov 2026 answers with the app's HTML.
export const LUMBERING_ZIP_URL = 'https://lkmp.alisas.lt/static/mvis-lk-data.geojson.zip';

// The archive holds a single file named after it: x.geojson.zip -> x.geojson.
// Derived from the URL so the next rename is a one-line change.
export const geojsonEntryName = (zipUrl: string): string => {
  const fileName = new URL(zipUrl).pathname.split('/').pop() || '';
  if (!fileName.endsWith('.geojson.zip')) {
    throw new Error(`lumbering source is not a .geojson.zip: ${zipUrl}`);
  }
  return fileName.slice(0, -'.zip'.length);
};

const OWNERSHIP_BY_ID_DIGIT: Record<string, string> = {
  '1': 'Privati',
  '2': 'Valstybinė',
  '3': 'Privati',
};

// The MVIS export states ownership (nuosavybes_forma). The old export did not,
// so it was guessed from the first digit of the permit id; that guess is kept
// only as a fallback, since it is wrong for a few state-owned permits.
export const ownershipLabel = (props: {
  id: string | number;
  nuosavybes_forma?: unknown;
}): string => {
  const stated = typeof props.nuosavybes_forma === 'string' ? props.nuosavybes_forma.trim() : '';
  if (stated) return stated.charAt(0).toUpperCase() + stated.slice(1);
  return OWNERSHIP_BY_ID_DIGIT[String(props.id).charAt(0)] || '-';
};
