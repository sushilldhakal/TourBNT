// The operations desk, one day's suppliers, the timeline and the dashboard numbers.
export default () => {
  const [seller, other, admin, buyer] = ['cmp-user', 'cmp-other', 'cmp-admin', 'cmp-buyer'];
  const O = '/api/v1/operations';
  const D = `${O}/tours/cmp-trip/days`;
  const get = (as, ...paths) => paths.map((path) => ({ as, path }));
  const edit = (as, path, ...bodies) => bodies.map((body) => ({ as, method: 'PATCH', path, body }));
  const post = (as, path, ...bodies) => bodies.map((body) => ({ as, method: 'POST', path, body }));
  const june = `${O}/epg?from=2027-05-30&to=2027-06-10&today=2027-06-02`;
  const guide = (id) => ({ role: 'guide', businessPartnerId: id });
  const lodge = { role: 'accommodation', businessPartnerId: 'cmp-lodge' };
  const cafe = { role: 'meals', name: 'Any cafe' };
  return [
    ...[undefined, buyer, seller, other, admin].flatMap((as) => get(as, '/api/v1/dashboard/summary', `${O}/attention`, `${O}/attention?status=pending&role=guide&q=lake`, `${O}/attention?status=confirmed&limit=2&page=2`, `${O}/attention?tourId=cmp-trip&role=x`,
      `${O}/summary`, `${O}/requests`, `${O}/requests?status=expired`, `${O}/requests?role=guide&q=pema&limit=1`, `${O}/requests?page=abc&limit=0`, `${O}/trips`, `${O}/trips?q=CMP&limit=1`, `${O}/suppliers`, `${O}/suppliers?type=hotel&q=lake`, `${O}/suppliers?limit=2&page=2`,
      `${O}/supplier-options`, `${O}/supplier-options?destinationId=cmp-dest`, june, `${june}&scope=partner`, `${june}&status=attention`, `${june}&q=pokhara`, `${june}&guide=Pema%20Guide`, `${june}&destination=Lukla&transport=Bus%20Co`, `${june}&status=nope&q=zzz`,
      `${O}/epg?from=2027-06-25&to=2027-07-10&today=2027-07-20`, `${O}/epg?from=2027-07-01&to=2027-07-01&today=2027-06-20`, `${O}/epg?from=x`, `${O}/epg?from=2027-02-30`, `${O}/epg?from=2027-06-02&to=2027-06-01`, `${O}/epg?from=2027-01-01&to=2027-12-01`,
      `${D}/d1`, `${D}/d2?date=2027-07-02T00:00`, `${D}/idx:2`, `${D}/idx:9`, `${D}/none`, `${O}/tours/none/days/d1`)),
    ...edit(buyer, `${D}/d1`, { partners: [] }), ...edit(other, `${D}/d1`, { partners: [] }),
    ...edit(seller, `${D}/d3`, {}, { partners: [{ role: 'other' }] }, { partners: [{}] }, { partners: [guide('')] }, { partners: [guide('none')] }, { partners: [guide('cmp-bus')] }, { destinationId: 'none', partners: [] }, { destinationId: 'cmp-dest', partners: [guide('cmp-guide')] }, { destinationId: '', partners: [guide('cmp-guide'), guide('cmp-guide')], place: '  Lukla airport ' }, { partners: [] }),
    ...edit(seller, `${D}/d1`, { partners: [cafe, guide('cmp-guide')] }, { destinationId: null, partners: [cafe, guide('cmp-guide-2'), lodge] }, { destinationId: null, partners: [lodge] }),
    ...edit(admin, `${D}/idx:1?date=2027-07-02`, { destinationId: null, partners: [{ role: 'guide', openForAll: true }] }), ...get(seller, `${O}/attention`),
    ...post(seller, `${O}/requests/cmp-req-4/reassign`, {}, { businessPartnerId: 'cmp-guide' }, { businessPartnerId: 'cmp-guide-2' }), ...post(seller, `${O}/requests/none/reassign`, { businessPartnerId: 'cmp-guide' }), ...post(buyer, `${O}/requests/cmp-req-4/reassign`, { businessPartnerId: 'cmp-guide' }),
    ...get(seller, june, '/api/v1/tours/cmp-trip/logistics-status'),
  ];
};
