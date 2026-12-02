/**
 * Kill switches for the newest features, so that one that misbehaves can be turned off without a new version: add `?off=`
 * and the names (a comma between them) to the address, or `?safe` to turn every one of them off. A feature that is off leaves
 * the game as it was before the feature existed. The README tells how to take a feature out of the code as well.
 */
export type FeatureId = 'hardcore' | 'mystery' | 'hazards' | 'slots' | 'career' | 'night' | 'analytics' | 'touch' | 'width' | 'pwa';

/** Every switch, with what it controls (the README shows the same list). */
export const FEATURES: readonly { id: FeatureId; summary: string }[] = [
  { id: 'hardcore', summary: 'the DAMAGE option of a championship (armor that lasts, repairs that cost money)' },
  { id: 'mystery', summary: 'mystery crates on the road' },
  { id: 'hazards', summary: 'mud and ice patches on the road' },
  { id: 'slots', summary: 'three save slots (with it off the game keeps the one save it always had)' },
  { id: 'career', summary: 'career statistics and trophies' },
  { id: 'night', summary: 'night mode: racing in the dark by headlights and street lamps' },
  { id: 'analytics', summary: 'the anonymous counter of visits, races and championships (with it off, nothing of this visit is reported)' },
  { id: 'touch', summary: 'playing by touch: the on-screen controls, the phone layout of the HUD and the menus (with it off a phone gets the game as it was)' },
  { id: 'width', summary: 'the TRACK WIDTH option: wider roads (with it off every road is the usual width, and a track code made for a wider one gives the usual road)' },
  { id: 'pwa', summary: 'the installable app: the manifest, the INSTALL APP button and the service worker that lets the game start without a connection (with it off the page asks for none, and removes any worker and cache the game made before)' },
];

export const FEATURE_IDS: readonly FeatureId[] = FEATURES.map((f) => f.id);

export type Features = Readonly<Record<FeatureId, boolean>>;

function all(on: boolean): Features {
  return Object.fromEntries(FEATURE_IDS.map((id) => [id, on])) as Record<FeatureId, boolean>;
}

/** What the address (`window.location.search`) asks for. Names it does not know are ignored. */
export function resolveFeatures(search: string): Features {
  const params = new URLSearchParams(search);
  if (params.has('safe')) return all(false);
  const off = new Set((params.get('off') ?? '').split(',').map((name) => name.trim().toLowerCase()));
  const features = all(true) as Record<FeatureId, boolean>;
  for (const id of FEATURE_IDS) if (off.has(id)) features[id] = false;
  return features;
}

/** A few words for the title screen when something is switched off, and nothing when everything is on. */
export function describeOff(features: Features): string {
  const off = FEATURE_IDS.filter((id) => !features[id]);
  if (off.length === 0) return '';
  return off.length === FEATURE_IDS.length ? 'SAFE MODE' : `OFF: ${off.join(', ')}`;
}
