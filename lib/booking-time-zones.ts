import identifiers from './time-zone-identifiers.json';
import zoneRegions from './time-zone-regions.json';

type BookingZone = { id: string; city: string; country: string; region: string };
type IndexedZone = { zone: BookingZone; names: string[]; exactNames: string[] };

const countries: Record<string, string> = zoneRegions;
const links: Record<string, string> = identifiers.links;

// Choose representative locations for popular searches that share an IANA zone.
const representativeCities: Record<string, string> = { 'Asia/Kolkata': 'Mumbai' };
const countryOverrides: Record<string, string> = {
  'Africa/Timbuktu': 'ML',
  'America/Virgin': 'VI',
};
const alternateCountries: Record<string, string[]> = {
  AE: ['UAE', 'Emirates'],
  GB: ['UK', 'Britain', 'Great Britain', 'England', 'Scotland', 'Wales', 'Northern Ireland'],
  KR: ['South Korea', 'Korea'],
  TR: ['Turkey'],
  US: ['USA', 'US', 'United States of America'],
  VN: ['Viet Nam'],
};
const regionNames: Record<string, string> = {
  America: 'Americas',
  Arctic: 'Arctic Ocean',
  Atlantic: 'Atlantic Ocean',
  Etc: 'Worldwide',
  Indian: 'Indian Ocean',
  Pacific: 'Pacific Ocean',
};
const centralAmerica = new Set('BZ CR GT HN MX NI PA SV'.split(' '));
const southAmerica = new Set('AR BO BR CL CO EC FK GF GY PE PY SR UY VE'.split(' '));

export const popularBookingTimeZoneIds = [
  'Asia/Dhaka', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'America/Chicago',
  'America/Toronto', 'America/Vancouver', 'Australia/Sydney', 'Australia/Melbourne', 'Asia/Tokyo',
  'Asia/Singapore', 'Asia/Dubai', 'Asia/Riyadh', 'Europe/Berlin', 'Europe/Paris',
  'Europe/Amsterdam', 'Europe/Rome', 'Europe/Madrid', 'Asia/Kolkata', 'Asia/Karachi',
  'Asia/Kuala_Lumpur', 'Asia/Bangkok', 'Asia/Seoul', 'Pacific/Auckland', 'UTC',
];

const englishCountries = new Intl.DisplayNames('en', { type: 'region' });
const banglaCountries = new Intl.DisplayNames('bn', { type: 'region' });
const formatters = new Map<string, Intl.DateTimeFormat | null>();
const offsets = new Map<string, string>();
let offsetInstant = Number.NaN;
const metadata = new Map<string, { zone: BookingZone; countryCode: string; target: string }>();
let index: IndexedZone[] | undefined;

function normalized(value: string) {
  return value.normalize('NFKD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').toLowerCase()
    .replace(/[’']/g, '').replace(/[_/.,-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function zoneMetadata(id: string) {
  const cached = metadata.get(id);
  if (cached) return cached;
  let target = id;
  while (Object.hasOwn(links, target)) target = links[target];

  const countryCode = countryOverrides[id] ?? countries[id] ?? countries[target] ?? '';
  const country = countryCode ? englishCountries.of(countryCode) ?? countryCode : '';
  const area = (countries[id] ? id : target).split('/')[0];
  const region = regionNames[area] ?? (target.includes('/') ? area : 'Worldwide');
  const geographicName = countries[id] || (country && id.startsWith(area + '/')) ? id : target;
  const city = id === 'UTC' ? 'Coordinated Universal Time'
    : representativeCities[id] ?? (target.startsWith('Etc/') ? 'Fixed-offset time zone'
      : geographicName.split('/').at(-1)!.replaceAll('_', ' '));
  const entry = { zone: { id, city, country, region }, countryCode, target };
  metadata.set(id, entry);
  return entry;
}

export function bookingZone(id: string): BookingZone {
  return zoneMetadata(id).zone;
}

export function bookingZoneLabel(zone: BookingZone) {
  return zone.country && zone.country !== zone.city ? zone.city + ', ' + zone.country : zone.city;
}

function offsetFormatter(id: string) {
  if (!formatters.has(id)) {
    try {
      formatters.set(id, new Intl.DateTimeFormat('en', { timeZone: id, timeZoneName: 'longOffset' }));
    } catch {
      formatters.set(id, null);
    }
  }
  return formatters.get(id);
}

export function bookingZoneOffset(id: string, now: Date | number = Date.now()) {
  const instant = +now;
  if (offsetInstant !== instant) {
    offsetInstant = instant;
    offsets.clear();
  }
  const cached = offsets.get(id);
  if (cached !== undefined) return cached;
  const offset = offsetFormatter(id)?.formatToParts(instant).find(({ type }) => type === 'timeZoneName');
  const label = offset ? 'UTC' + (offset.value.slice(3) || '+00:00') : '';
  offsets.set(id, label);
  return label;
}

function searchIndex() {
  if (index) return index;
  // zone.tab supplies geography. The supplemental IANA list adds identifiers Intl's
  // enumeration omits, including fixed offsets and compatibility names.
  const runtimeIds = new Set(Intl.supportedValuesOf?.('timeZone') ?? []);
  const supportsZone = (id: string) => runtimeIds.has(id) || Boolean(offsetFormatter(id));
  const ids = new Set([
    ...Object.keys(countries), ...identifiers.zones, ...Object.keys(links),
    ...runtimeIds,
  ]);
  ids.delete('Factory'); // Placeholder for installations with no local time zone.
  const popular = new Set(popularBookingTimeZoneIds);
  const zones = [...ids].filter((id) => !popular.has(id) && supportsZone(id)).map(bookingZone);
  zones.sort((a, b) => (a.country || a.region).localeCompare(b.country || b.region, 'en')
    || a.city.localeCompare(b.city, 'en') || a.id.localeCompare(b.id, 'en'));

  index = [...popularBookingTimeZoneIds.filter(supportsZone).map(bookingZone), ...zones].map((zone) => {
    const { countryCode, target } = zoneMetadata(zone.id);
    const countryNames = countryCode ? [banglaCountries.of(countryCode) ?? '', ...(alternateCountries[countryCode] ?? [])] : [];
    const extraRegions = target.startsWith('America/')
      ? southAmerica.has(countryCode) ? ['South America', 'Latin America']
        : centralAmerica.has(countryCode) ? ['North America', 'Central America', 'Latin America']
          : ['North America', ...(['CA', 'US', 'GL', 'PM'].includes(countryCode) ? [] : ['Caribbean'])]
      : target.startsWith('Pacific/') || target.startsWith('Australia/') ? ['Oceania'] : [];
    const exactNames = [zone.city, zone.country, zone.id, countryCode, ...countryNames].map(normalized).filter(Boolean);
    const names = [...exactNames, ...[target, zone.region, ...extraRegions].map(normalized)];
    return { zone, names, exactNames };
  });
  return index;
}

export function searchBookingTimeZones(query: string, selected: string, now: Date | number = Date.now()) {
  const input = query.normalize('NFKC').replaceAll('−', '-').trim();
  const candidates = searchIndex();
  if (!input) {
    const zones = candidates.map(({ zone }) => zone);
    if (selected && selected.toLowerCase() !== 'factory' && !zones.some(({ id }) => id === selected) && offsetFormatter(selected)) zones.push(bookingZone(selected));
    return zones;
  }

  const exactId = candidates.find(({ zone }) => zone.id.toLowerCase() === input.toLowerCase());
  if (exactId && (input.includes('/') || exactId.zone.id === 'UTC')) return [exactId.zone];
  const offsetQuery = /(?:^|[\s(])(?:(?:UTC|GMT)\s*)?([+-])\s*(\d{1,2})(?::([0-5]\d)|([0-5]\d))?(?=$|[\s),])/i.exec(input);
  const hours = offsetQuery?.[2].padStart(2, '0');
  const minutes = offsetQuery?.[3] ?? offsetQuery?.[4] ?? '00';
  const sign = hours === '00' && minutes === '00' ? '+' : offsetQuery?.[1];
  const desiredOffset = offsetQuery && 'UTC' + sign + hours + ':' + minutes;
  const value = normalized(offsetQuery
    ? input.slice(0, offsetQuery.index) + ' ' + input.slice(offsetQuery.index + offsetQuery[0].length)
    : input);
  const words = value ? value.split(' ') : [];

  return candidates.flatMap(({ zone, names, exactNames }) => {
    if (!words.every((word) => names.some((name) => name.includes(word)))) return [];
    if (desiredOffset && bookingZoneOffset(zone.id, now) !== desiredOffset) return [];
    const rank = !value || exactNames.includes(value) ? 0
      : exactNames.some((name) => name.startsWith(value)) ? 1
        : names.some((name) => name.startsWith(value)) ? 2 : 3;
    return [{ zone, rank }];
  }).sort((a, b) => a.rank - b.rank).map(({ zone }) => zone);
}
