import { activeHref, flattenNavigation, getNavigation } from './dashboardNavigation';

const hrefs = (role: string, businesses?: Parameters<typeof getNavigation>[1]) =>
    flattenNavigation(getNavigation(role, businesses)).map((i) => i.href);

describe('dashboard menu', () => {
    it('shows each role only its own pages', () => {
        expect(hrefs('admin')).toEqual(expect.arrayContaining(['/dashboard/users', '/dashboard/payouts', '/dashboard/tours']));
        expect(hrefs('seller')).toEqual(expect.arrayContaining(['/dashboard/tours/bookings', '/dashboard/earnings']));
        expect(hrefs('seller')).not.toContain('/dashboard/users');
        expect(hrefs('seller')).not.toContain('/dashboard/payouts');
        expect(hrefs('hotel', [{ type: 'hotel' }])).toEqual([
            '/dashboard', '/dashboard/message', '/dashboard/hotels', '/dashboard/operations/timeline', '/dashboard/profile',
        ]);
    });

    it('adds one workspace link per business type owned', () => {
        const own = hrefs('seller', [{ type: 'hotel' }, { type: 'guesthouse' }, { type: 'guide' }]);
        expect(own.filter((h) => h === '/dashboard/hotels')).toHaveLength(1);
        expect(own).toContain('/dashboard/guides');
    });

    it('lights only the closest menu link', () => {
        const nav = getNavigation('admin');
        expect(activeHref(nav, '/dashboard')).toBe('/dashboard');
        expect(activeHref(nav, '/dashboard/tours/bookings')).toBe('/dashboard/tours/bookings');
        expect(activeHref(nav, '/dashboard/tours/edit/1')).toBe('/dashboard/tours');
        expect(activeHref(nav, '/dashboard/users/seller-applications')).toBe('/dashboard/users/seller-applications');
    });
});
