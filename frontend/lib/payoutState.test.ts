import { payoutState } from './payoutState';

const now = new Date('2026-12-30T12:00:00Z');
const booking = { status: 'confirmed', paymentStatus: 'paid', sellerEarning: 90, payoutDue: '2026-12-20T12:00:00Z', payoutStatus: null } as const;

it('says where the share of a seller stands', () => {
    const of = (change: object) => payoutState({ ...booking, ...change }, now);
    expect(of({})).toBe('Due now');
    expect(of({ payoutDue: '2027-01-12T12:00:00Z' })).toBe('Due 12 Jan 2027');
    expect(of({ paymentStatus: 'partial' })).toBe('After the traveller pays');
    expect(of({ status: 'pending' })).toBe('After it is confirmed');
    expect(of({ status: 'cancelled' })).toBe('Nothing to pay out');
    expect(of({ paymentStatus: 'refunded' })).toBe('Nothing to pay out');
    expect(of({ sellerEarning: 0 })).toBe('Nothing to pay out');
    expect(of({ payoutStatus: 'pending' })).toBe('Being paid');
    expect(of({ payoutStatus: 'paid' })).toBe('Paid out');
});
