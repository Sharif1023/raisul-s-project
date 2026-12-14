// These generated values belong to retired UI or are supplied by the live interface.
const inactiveFields=new Set([
  'n2.0.1.1.href', 'n2.1.1.href', // The Services menus use the configured service pages.
  'n2.0.2.1.title', 'n2.0.2.1.1.t0', // The theme switcher supplies its current labels.
  'n3.7.1.1.4.0.1.0.t0', 'n3.7.1.3.4.0.1.0.t0', 'n3.7.1.5.4.0.1.0.t0', // More/Less toggles.
  'n3.11.0.5.1.t0', // The carousel displays timing based on motion preferences.
  'n3.14.3.1.0.0.0.3.0.t0', 'n3.14.3.3.0.0.0.3.0.t0', 'n3.14.3.5.0.0.0.3.0.t0', // Read More/Show Less toggles.
  'n3.19.0.0.1.7.2.1.t0', 'n3.19.0.0.1.9.1.0.href', // The enquiry script sets the count and email draft URL.
]);
const retiredPrefixes=['n3.1.3.1.3.','n3.1.3.1.4.','n3.1.3.1.5.','n4.0.1.1.'];

export function visibleContentField(id:string) {
  return !inactiveFields.has(id)&&!retiredPrefixes.some((prefix)=>id.startsWith(prefix))&&
    !/^n3\.17\.0\.1\.\d+\.(?:0|3)\.t0$/.test(id); // Hidden Why Work With Me icons and numbers.
}
