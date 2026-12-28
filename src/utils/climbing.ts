export const CLIMBS = {
  outdoor_climbing: { label: '室外野攀', color: '#00e5ff' },
  indoor_climbing: { label: '室内攀岩', color: '#ff6a00' },
  indoor_bouldering: { label: '室内抱石', color: '#ffcc00' },
} as const;

export type ClimbKind = keyof typeof CLIMBS;
export type ClimbCategory = ClimbKind | null;
export const CLIMB_KINDS = Object.keys(CLIMBS) as ClimbKind[];

const normalize = (value?: string) =>
  (value || '')
    .normalize('NFKC')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/\b(indoor|outdoor)(?=rock|climb|boulder)/g, '$1 ')
    .replace(/[_\s‐‑–—-]+/g, ' ')
    .trim();

const indoor = /室[内內]|岩[馆館]|高壁|\b(?:in ?doors?|gym)\b/;
const outdoor = /野攀|室外|户外|戶外|野外|\bout ?doors?\b/;
const boulder = /抱石|\bboulder(?:ing)?\b/;
const climbing =
  /攀岩|攀巖|攀石|野攀|攀登|高壁|岩[馆館]|\b(?:rock ?)?climb(?:ing|s)?(?:outdoor)?\b|\bpitches\b/;
const otherClimb =
  /\b(?:stairs?|floors?|hill|ladder) climb(?:ing)?\b|\bclimb(?:ing)? (?:stairs|floors)\b/;

// Garmin defaults can appear in either type field. Manual entries may only have a title.
export function getClimbCategory(activity: {
  name?: string;
  type?: string;
  subtype?: string;
}): ClimbCategory {
  const name = normalize(activity.name);
  const types = [normalize(activity.type), normalize(activity.subtype)];
  const fields = [...types, name];
  const isIndoor = fields.some((field) => indoor.test(field));

  if (fields.some((field) => boulder.test(field))) {
    return !isIndoor && fields.some((field) => outdoor.test(field))
      ? 'outdoor_climbing'
      : 'indoor_bouldering';
  }

  // Older watch exports use mountaineering for Climb. Limit the "Climate"
  // alias to a mode label so ordinary text such as "climate change" is ignored.
  const isClimb =
    types.includes('mountaineering') ||
    fields.some(
      (field) =>
        (climbing.test(field) && !otherClimb.test(field)) ||
        /\bclimate(?: mode|模式)?$/.test(field)
    );
  if (!isClimb) return null;
  return isIndoor ? 'indoor_climbing' : 'outdoor_climbing';
}
