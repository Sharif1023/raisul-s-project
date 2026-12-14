import type { Role } from './site';

export const permissionLabels = {
  content: 'Edit website and service content',
  appearance: 'Edit themes, colours and fonts',
  seo: 'Edit SEO and form settings',
  media: 'Upload and manage media',
  tracking: 'Edit tracking integrations',
  publish: 'Publish drafts to the live website',
  revisions: 'View and restore revisions',
  enquiries: 'View enquiries',
  enquiryStatus: 'Update enquiry status',
  enquiryExport: 'Export enquiries',
  enquiryDelete: 'Delete enquiries',
  analytics: 'View analytics',
  audit: 'View the audit log',
} as const;

export type Permission = keyof typeof permissionLabels;
export const permissions = Object.keys(permissionLabels) as Permission[];
export const editPermissions = ['content', 'appearance', 'seo', 'tracking'] as const satisfies readonly Permission[];
export const draftPermissions = [...editPermissions, 'publish', 'revisions'] as const;

const defaults: Record<Role, readonly Permission[]> = {
  admin: permissions,
  editor: ['content', 'appearance', 'seo', 'media'],
  analyst: ['enquiries', 'enquiryStatus', 'enquiryExport', 'analytics'],
};

export function effectivePermissions(role: Role, custom?: readonly Permission[] | null): Permission[] {
  const access = new Set(role === 'admin' ? defaults.admin : custom ?? defaults[role]);
  if (access.has('enquiryStatus') || access.has('enquiryExport') || access.has('enquiryDelete')) access.add('enquiries');
  return permissions.filter((permission) => access.has(permission));
}

export function can(user: {role: Role; permissions?: readonly Permission[]}, ...requested: Permission[]) {
  const access = user.permissions ?? effectivePermissions(user.role);
  return requested.some((permission) => access.includes(permission));
}
