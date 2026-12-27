// Ad campaigns: buying, review, payment, where they show, and what is counted.
export default () => {
  const [seller, other, admin, buyer] = ['cmp-user', 'cmp-other', 'cmp-admin', 'cmp-buyer'];
  const A = '/api/v1/ads';
  const step = (method) => (as, path, ...bodies) => bodies.map((body) => ({ as, method, path: `${A}${path}`, body }));
  const [post, patch, put] = ['POST', 'PATCH', 'PUT'].map(step);
  const get = (as, ...paths) => paths.map((path) => ({ as, path: `${A}${path}` }));
  const shown = (query) => get(undefined, `/placements?placementSlot=${query}`)[0];
  const ad = { businessPartnerId: 'cmp-bus', title: 'Buses', ctaUrl: 'https://bus.test/' };
  const png = { name: 'ad.png', type: 'image/png' };
  return [
    shown('nowhere'), { path: `${A}/placements` }, ...['tour_sidebar', 'tour_detail&tourId=cmp-trip', 'tour_sidebar&tourId=none', 'search_results&categoryIds=cmp-cat', 'search_results&categoryIds=cmp-cat&destinationIds=cmp-dest,x', 'tour_detail&destinationId=cmp-dest&limit=1', 'tour_detail&destinationId=cmp-dest&limit=0', 'tour_detail&destinationId=cmp-dest&limit=-2', 'homepage&destinationId=cmp-dest', 'hotel_page&destinationId=cmp-dest', 'tour_sidebar&lat=28.2&lng=83.98', 'tour_sidebar&lat=0&lng=0', 'tour_sidebar&lat=x&lng=400', 'search_results&q=p', 'search_results&q=pok', 'search_results&q=100%25'].map(shown),
    ...[undefined, buyer, other, admin].flatMap((as) => get(as, '/pricing', '/me', '/pending', '/admin', '/admin?status=active&limit=1', '/admin?status=unpaid', '/admin?status=ended', '/admin?status=rejected&page=2', '/none', ...['cmp-ad', 'cmp-ad-views', 'cmp-ad-new', 'cmp-ad-old', 'cmp-ad-hotel'].flatMap((id) => [`/${id}`, `/${id}/stats`, `/${id}/where`]), '/cmp-ad/stats?days=400', '/cmp-ad/stats?days=x', '/cmp-ad/stats?days=-1')),
    ...put(buyer, '/pricing', { monthlyPrice: 1, pricePer100Views: 1 }), ...put(admin, '/pricing', {}, { monthlyPrice: -1, pricePer100Views: 1 }, { monthlyPrice: 1.5, pricePer100Views: 1 }, { monthlyPrice: '6000', pricePer100Views: 60 }), ...get(undefined, '/pricing'),
    ...post(undefined, '/', ad), ...post(seller, '/', ad),
    ...post(other, '/', {}, { ...ad, ctaUrl: 'javascript:alert(1)' }, { ...ad, placementSlot: 'roof' }, { ...ad, billingModel: 'weekly' }, { ...ad, durationMonths: 13 }, { ...ad, durationMonths: '' }, { ...ad, billingModel: 'per_view' }, { ...ad, billingModel: 'per_view', viewQuota: 99 }, { ...ad, startDate: 'soon' }, { ...ad, businessPartnerId: 'none' }),
    { ...post(other, '/', { ...ad, billingModel: 'per_view', viewQuota: '250', categoryIds: ['cmp-cat'], destinationIds: 'cmp-dest', startDate: '2027-03-01', description: 'Big', imageUrl: 'https://x.test/a.png' })[0], save: { ad: 'data.id' } },
    { as: other, method: 'POST', path: `${A}/`, form: [['businessPartnerId', 'cmp-bus'], ['title', 'Form'], ['ctaUrl', 'https://bus.test/'], ['durationMonths', '2'], ['categoryIds', '["cmp-cat"]'], ['image', 'png bytes', png]], save: { form: 'data.id' } },
    ...get(other, '/{ad}', '/{ad}/where', '/{form}/where', '/me'),
    ...patch(other, '/{ad}/targeting', {}, { categoryIds: 'cmp-cat', destinationIds: [] }, { destinationIds: 'cmp-dest,cmp-dest-2', categoryIds: null }), ...patch(seller, '/{ad}/targeting', {}), ...get(other, '/{ad}/where'),
    ...patch(other, '/{ad}', { campaignStatus: 'active' }, { campaignStatus: 'flying' }, { placementSlot: 'roof' }, { ctaUrl: 'ftp://x' }, { imageUrl: 'x' }, { durationMonths: 0 }, { viewQuota: 1001 }, { billingModel: 'monthly' }, { title: 'Better buses', placementSlot: 'tour_detail' }, {}), ...patch(buyer, '/{ad}', { title: 'x' }),
    ...patch(other, '/{ad}/approve', {}), ...patch(admin, '/{ad}/approve', {}), ...patch(admin, '/none/approve', {}), ...patch(admin, '/{ad}/mark-paid', {}, {}), ...patch(other, '/{ad}', { viewQuota: 500 }, { campaignStatus: 'paused' }, { campaignStatus: 'active' }, { title: 'New words' }),
    ...patch(admin, '/{form}/mark-paid', {}), ...patch(admin, '/{form}/approve', {}), ...patch(admin, '/{form}', { title: 'Admin words' }), shown('tour_sidebar&categoryIds=cmp-cat'),
    { as: other, method: 'PATCH', path: `${A}/{form}`, form: [['image', 'new bytes', png]] },
    ...patch(admin, '/cmp-ad-old/mark-paid', {}), ...patch(admin, '/cmp-ad-new/reject', {}, { reason: 'Too loud' }), ...patch(other, '/cmp-ad-new/reject', { reason: 'x' }), ...patch(admin, '/none/reject', { reason: 'x' }), ...get(admin, '/cmp-ad-new', '/admin'),
    ...post(undefined, '/impressions', {}, { adIds: 'cmp-ad' }, { adIds: ['cmp-ad', 'cmp-ad', 'none'] }, { adIds: ['cmp-ad-views', 'cmp-ad-new'] }), { method: 'POST', path: `${A}/impressions`, body: { adIds: ['cmp-ad-views'] }, headers: { 'user-agent': 'two' } }, { method: 'POST', path: `${A}/impressions`, body: { adIds: ['cmp-ad-views'] }, headers: { 'user-agent': 'three' } },
    ...post(undefined, '/cmp-ad/click', {}, {}), ...post(undefined, '/none/click', {}), ...get(admin, '/cmp-ad/stats', '/cmp-ad-views', '/cmp-ad-views/where'),
    shown('search_results&categoryIds=cmp-cat&destinationIds=cmp-dest'),
    { as: buyer, method: 'DELETE', path: `${A}/{ad}` }, { as: other, method: 'DELETE', path: `${A}/{ad}` }, { as: admin, method: 'DELETE', path: `${A}/{ad}` }, ...get(other, '/me'),
  ];
};
