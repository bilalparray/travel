import type { CurrentAdmin } from '@tuktuk/shared';

export interface AdminLink {
  path: string;
  label: string;
  icon: string;
  roles?: readonly CurrentAdmin['role'][];
}

export const navigation: readonly { label: string; links: readonly AdminLink[] }[] = [
  { label: 'Overview', links: [{ path: 'dashboard', label: 'Dashboard', icon: 'pi-home' }] },
  {
    label: 'Catalogue',
    links: [
      { path: 'destinations', label: 'Destinations', icon: 'pi-map-marker' },
      { path: 'packages', label: 'Packages', icon: 'pi-briefcase' },
      { path: 'hotels', label: 'Hotels', icon: 'pi-building' },
      { path: 'cars', label: 'Cars', icon: 'pi-car' },
      { path: 'media', label: 'Media', icon: 'pi-images' },
    ],
  },
  {
    label: 'Operations',
    links: [
      { path: 'bookings', label: 'Bookings', icon: 'pi-calendar' },
      { path: 'inquiries', label: 'Inquiries', icon: 'pi-inbox' },
      { path: 'customers', label: 'Customers', icon: 'pi-users' },
    ],
  },
  { label: 'Administration', links: [{ path: 'settings', label: 'Settings', icon: 'pi-cog' }] },
];

export function visibleNavigation(role: CurrentAdmin['role'] | undefined) {
  return navigation
    .map(({ label, links }) => ({
      label,
      links: links.filter((link) => !link.roles || (role && link.roles.includes(role))),
    }))
    .filter(({ links }) => links.length > 0);
}
