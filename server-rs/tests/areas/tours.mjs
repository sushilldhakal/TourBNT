// A seller's own tours, and agencies.
export default () => {
  const [seller, other, admin, buyer] = ['cmp-user', 'cmp-other', 'cmp-admin', 'cmp-buyer'];
  const T = '/api/v1/tours';
  const get = (as, ...paths) => paths.map((path) => ({ as, path }));
  const edit = (as, path, ...bodies) => bodies.map((body) => ({ as, method: 'PATCH', path, body }));
  const post = (as, path, ...bodies) => bodies.map((body) => ({ as, method: 'POST', path, body }));
  const itinerary = [
    { id: 'x1', day: 1, title: 'Go', destination: 'Pokhara', date: '2027-01-01', partners: [{ role: 'accommodation', name: 'Lake Lodge', businessPartnerId: 'cmp-lodge', unitTypeId: 'cmp-unit', unitsRequested: '3', notes: 'n' }, { role: 'guide', openForAll: 'true' }, { role: 'pilot', name: 'No' }, { role: 'meals' }] },
    { id: 'x2', title: 'Old shape', accommodation: 'Tent', meals: 'Rice', activities: 'Swim' },
  ];
  const dates = { scheduleType: 'multiple', days: '3', nights: 2, departures: [{ id: 'q', label: '', dateRange: { from: '2027-08-01', to: '2027-08-03T10:00:00Z' }, capacity: '7', isRecurring: 'true', pricingCategory: ['a', 'b'] }, { id: 'r', dateRange: { from: 'junk' }, selectedPricingOptions: ['b', 'c'], recurrenceEndDate: '2027-09-01' }] };
  const whole = {
    title: 'New tour', description: 'A long enough text', code: 'CMPNEW', excerpt: 'x', tourStatus: 'Published', destination: 'cmp-dest', category: ['cmp-cat', { categoryId: 'cmp-cat-2' }], minSize: '1', maxSize: 8, enquiry: 'true',
    pricing: { pricePerPerson: false, discount: { discountEnabled: true, discountPrice: '5', dateRange: { from: '2027-01-01', to: '2027-02-01' } }, paymentOptions: { depositEnabled: 'true', depositPercentage: 250 }, pricingOptionsEnabled: true, priceLockDate: '2029-01-01',
      pricingOptions: [{ id: 'o1', optionName: 'Adult', optionPrice: '99.5', minPax: 2, discountEnabled: 1, discountDateRange: { startDate: '2027-01-01', endDate: '' } }, { id: 'o2', name: 'VIP', category: 'vip', price: 5, paxRange: { from: 1, to: 3 } }] },
    price: '120.5', groupSize: '4', itinerary, dates, include: '{"type":"doc"}', exclude: ['x'], outline: 'o', location: { street: 'S', lat: '1.5' }, gallery: [{ url: 'u', caption: 'c' }, 3], faqs: [{ _id: 'f', question: 'Q' }], unknownField: 1,
    facts: [{ factId: 'cmp-fact', title: 'T', field_type: 'Multi Select', value: 'one' }, { title: 'P', field_type: 'Plain Text', value: ['a', 'b'] }, { title: 'J', value: '[1,2]' }, { field_type: 'Plain Text' }], isSpecialOffer: '1',
  };
  const lodge = (more) => [{ id: 'x1', partners: [{ role: 'accommodation', name: 'Lake Lodge', businessPartnerId: 'cmp-lodge', ...more }] }];
  return [
    ...[undefined, buyer, seller, other, admin].flatMap((as) => get(as, `${T}/me`, `${T}/me?limit=1&page=2`, `${T}/me?limit=all&q=trip`, `${T}/me?page=0`, `${T}/me?limit=101`, `${T}/user/cmp-user/titles`, `${T}/cmp-draft`, `${T}/none`)),
    ...post(buyer, `${T}/titles`, {}, { ids: [1] }, { ids: [] }, { ids: ['cmp-draft', 'cmp-range'] }), ...post(undefined, `${T}/titles`, { ids: [] }), ...post(admin, `${T}/titles`, { ids: ['cmp-draft'] }),
    ...get(undefined, '/api/v1/agencies', '/api/v1/agencies?search=cm', '/api/v1/agencies?search=zz%25', '/api/v1/agencies?page=2&limit=1', '/api/v1/agencies/cmp-user', '/api/v1/agencies/cmp-other', '/api/v1/agencies/none', `${T}/cmp-range/business`, `${T}/none/business`),
    ...post(undefined, T, {}), ...post(buyer, T, whole), ...post(seller, T, {}, { title: 'ab', description: 'short' }, { title: 'abc' }),
    { as: seller, method: 'POST', path: T, body: whole, save: { tour: 'data.id' } }, { as: other, method: 'POST', path: T, body: { title: 'Bare', description: 'Nothing else at all', code: 'CMPBARE' } },
    { as: seller, method: 'POST', path: T, form: [['title', 'Form tour'], ['description', 'Sent as a form'], ['code', 'CMPFORM'], ['price', '10'], ['category', '["cmp-cat"]'], ['pricing', '{"pricePerPerson":true}'], ['itinerary', JSON.stringify(itinerary)], ['dates', JSON.stringify(dates)], ['enquiry', 'false'], ['location', '{}'], ['facts', '[]']] },
    ...get(undefined, `${T}/{tour}`), ...get(seller, `${T}/{tour}/logistics-status`, `${T}/{tour}/open-slots`, `${T}/me`), ...get(other, '/api/v1/business-partners/cmp-lodge/requests'),
    ...edit(undefined, `${T}/{tour}`, {}), ...edit(buyer, `${T}/{tour}`, {}), ...edit(other, `${T}/{tour}`, { title: 'Stolen' }), ...edit(seller, `${T}/none`, {}),
    ...edit(seller, `${T}/{tour}`, {}, { title: 'Renamed', price: 0 }, { category: [] }, { category: 'cmp-cat' }, { discountEnabled: true, discountPrice: 3 }, { pricing: { pricePerPerson: true } }, { paymentOptions: { payOnArrivalEnabled: true } }, { destination: '' }, { enquiry: false, maxSize: 3 },
      { itinerary: lodge({ unitsRequested: 4 }) }, { itinerary: lodge({ notes: 'late', unitTypeId: 'none' }) }, { itinerary: lodge({ businessPartnerId: 'cmp-guide' }) }, { itinerary: lodge({ businessPartnerId: 'cmp-apply' }) }, { itinerary: [] }, { itinerary }, { dates: { scheduleType: 'fixed', dateRange: { from: '2027-10-01', to: '2027-10-02' }, pricingCategory: 'a' } }, { dates: { scheduleType: 'flexible', days: 'x' } }),
    ...edit(admin, `${T}/cmp-trip`, { maxSize: 9 }, { dates: { scheduleType: 'multiple', departures: [{ id: 'b', dateRange: { from: '2027-07-01', to: '2027-07-03' }, capacity: 5 }] } }), ...get(admin, `${T}/cmp-trip/logistics-status`), ...edit(seller, '/api/v2/tours/{tour}', { title: 'Version 2' }), ...edit(undefined, '/api/v2/tours/{tour}', {}),
    { as: other, method: 'DELETE', path: `${T}/{tour}` }, { as: buyer, method: 'DELETE', path: `${T}/{tour}` }, { as: seller, method: 'DELETE', path: `${T}/{tour}` }, { as: seller, method: 'DELETE', path: `${T}/{tour}` }, ...get(undefined, `${T}/{tour}`),
  ];
};
