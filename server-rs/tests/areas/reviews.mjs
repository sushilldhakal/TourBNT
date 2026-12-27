const TOUR = '11111111-1111-4111-8111-111111111111';
export default () => {
  const [seller, other, admin, buyer] = ['cmp-user', 'cmp-other', 'cmp-admin', 'cmp-buyer'];
  const people = [undefined, buyer, seller, admin];
  const area = (at, subject, one, waiting) => [
    ...people.flatMap((as) => ['', '?status=all', '?status=pending&limit=1', '?page=2&limit=1'].map((q) => ({ as, path: `${subject}/reviews${q}` }))),
    { path: `${subject}x/reviews` },
    { method: 'POST', path: `${subject}/reviews`, body: { rating: 5 } },
    ...[{}, { rating: 'abc' }, { rating: 6 }, { rating: 0.2 }, { rating: 4, comment: 5 }].map((body) => ({ as: buyer, method: 'POST', path: `${subject}/reviews`, body })),
    ...[seller, other, buyer, buyer].map((as, i) => ({ as, method: 'POST', path: `${subject}/reviews`, body: { rating: '4.3', ...(i < 3 && { comment: 'Great "trip"' }) }, ...(i === 2 && { save: { review: 'data.review.id' } }) })),
    { as: buyer, method: 'POST', path: `${subject}x/reviews`, body: { rating: 4 } },
    ...people.flatMap((as) => [one, waiting, 'nope'].map((id) => ({ as, path: `${at}/${id}` }))),
    ...people.map((as) => ({ as, path: `${at}/pending` })),
    ...[{ status: 'x' }, { status: 'approved' }].flatMap((body) => [undefined, buyer, other, seller].map((as) => ({ as, method: 'PATCH', path: `${at}/{review}/status`, body }))),
    { as: admin, method: 'PATCH', path: `${at}/nope/status`, body: { status: 'approved' } }, { as: admin, method: 'PATCH', path: `${at}/${one}/status`, body: { status: 'rejected' } },
    { method: 'POST', path: `${at}/${one}/replies`, body: { comment: 'x' } }, { as: buyer, method: 'POST', path: `${at}/${one}/replies`, body: { comment: ' ' } },
    { as: buyer, method: 'POST', path: `${at}/nope/replies`, body: { comment: 'x' } }, { as: buyer, method: 'POST', path: `${at}/${one}/replies`, body: { comment: 'Same here' }, save: { reply: 'reply.id' } },
    ...['nope', one, one].map((id) => ({ as: buyer, method: 'POST', path: `${at}/${id}/likes` })), { path: `${subject}/reviews` },
  ];
  return [
    ...['', '?sort=rating', '?sort=rating&order=desc', '?sort=x', '?limit=1&page=2', '?status=pending'].map((q) => ({ path: `/api/v1/reviews${q}` })),
    ...[buyer, seller, admin].flatMap((as) => ['', '?status=pending', '?status=x', '?q=good', '?q=100%25&limit=1'].map((q) => ({ as, path: `/api/v1/reviews/manage${q}` }))),
    ...[undefined, buyer, seller, other, admin].map((as) => ({ as, path: `/api/v1/tours/${TOUR}/reviews/eligibility` })),
    { as: seller, path: '/api/v1/tours/none/reviews/eligibility' },
    ...area('/api/v1/reviews', `/api/v1/tours/${TOUR}`, 'cmp-review-1', 'cmp-review-2'),
    ...['likes', 'views'].flatMap((what) => ['nope', 'cmp-reply-1'].map((id) => ({ as: buyer, method: 'POST', path: `/api/v1/reviews/cmp-review-1/replies/${id}/${what}` }))),
    { path: `/api/v1/tours/${TOUR}/rating` }, { path: '/api/v1/tours/none/rating' }, { path: '/api/v1/reviews' },
    ...area('/api/v1/business-reviews', '/api/v1/business-partners/cmp-hotel', 'cmp-breview-1', 'cmp-breview-2'),
  ];
};
