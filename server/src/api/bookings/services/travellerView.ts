/** A booking as its traveller may see it: without the platform's commission and the seller's own notes. */
export function forTraveller<T extends object>(booking: T) {
    const { commissionRate: _rate, commissionAmount: _amount, sellerEarning: _earning, notes: _notes, ...rest } = booking as T & Record<string, unknown>;
    return rest;
}
