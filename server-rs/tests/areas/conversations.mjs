// Enquiries, announcements, direct and group messages.
export default () => {
  const [seller, other, admin, buyer] = ['cmp-user', 'cmp-other', 'cmp-admin', 'cmp-buyer'];
  const C = '/api/v1/conversations';
  const post = (as, path, ...bodies) => bodies.map((body) => ({ as, method: 'POST', path: `${C}${path}`, body }));
  const patch = (as, path, ...bodies) => bodies.map((body) => ({ as, method: 'PATCH', path: `${C}${path}`, body }));
  const get = (as, ...paths) => paths.map((path) => ({ as, path: `${C}${path}` }));
  const words = { subject: ' Hi ', message: ' Is it on? ' };
  const save = (steps, name) => [{ ...steps[0], save: { [name]: 'data.id' } }];
  const talks = ['cmp-talk', 'cmp-guest', 'cmp-direct', 'cmp-news', 'none'];
  const everyone = [undefined, buyer, seller, other, admin];
  const read = everyone.flatMap((as) => get(as, '', '?limit=2&page=2', '?status=open', '?status=x&limit=0', ...talks.flatMap((id) => [`/${id}`, `/${id}/people`, `/${id}/messages`])));
  return [
    ...read,
    ...post(undefined, '', {}, { type: 'direct', ...words }, { type: 'contact' }, { type: 'contact', ...words }, { type: 'enquiry', ...words }, { type: 'contact', ...words, guestName: 'Gus', guestEmail: 'gus@example.test' }),
    ...post(undefined, '', { type: 'enquiry', ...words, tourId: 'cmp-trip', guestName: 'Gus', guestEmail: 'gus@example.test' }),
    ...save(post(buyer, '', { type: 'enquiry', ...words, tourId: 'cmp-trip' }), 'ask'), ...post(buyer, '', { type: 'contact', ...words, guestName: 'Ignored' }),
    ...get(seller, '/{ask}', '/{ask}/people', ''), ...post(seller, '/{ask}/messages', {}, { content: '  ' }, { content: ' Yes ' }), ...post(buyer, '/{ask}/messages', { content: 'Thanks' }), ...post(other, '/{ask}/messages', { content: 'x' }),
    ...get(seller, ''), ...post(seller, '/{ask}/read', {}), ...get(seller, ''), ...patch(seller, '/{ask}/archive', {}), ...get(seller, ''), ...post(buyer, '/{ask}/messages', { content: 'One more' }), ...get(seller, ''),
    ...['/broadcast', '/direct', '/group'].flatMap((path) => [...post(seller, path, words), ...post(admin, path, {}, words)]),
    ...post(admin, '/direct', { ...words, targetUserId: 'none' }, { ...words, targetUserId: other }), ...save(post(admin, '/direct', { ...words, targetUserId: buyer }), 'direct'), ...get(buyer, '/{direct}', '/{direct}/people', ''),
    ...post(admin, '/group', { ...words, participantIds: [] }, { ...words, participantIds: [admin] }, { ...words, participantIds: ['none', buyer, 'nope'] }), ...save(post(admin, '/group', { ...words, participantIds: [buyer, buyer, admin, seller], groupName: 'Trek' }), 'group'), ...get(seller, '/{group}', '/{group}/people', ''),
    ...post(admin, '/broadcast', { ...words, broadcastAudience: 'x' }, { ...words, broadcastAudience: 'users', allowParticipantReplies: true, groupName: 'All' }), ...save(post(admin, '/broadcast', { ...words, broadcastAudience: 'sellers', allowParticipantReplies: false }), 'news'), ...post(seller, '/{news}/messages', { content: 'Hm' }), ...post(admin, '/{news}/messages', { content: 'More' }), ...get(admin, '/{news}/people', ''),
    ...patch(seller, '/cmp-guest/assign', { userId: seller }), ...patch(admin, '/cmp-guest/assign', {}, { userId: 'none' }, { userId: seller }), ...patch(admin, '/none/assign', { userId: seller }), ...get(seller, '/cmp-guest', '/cmp-guest/people'),
    ...post(seller, '/cmp-guest/participants', { userIds: [other] }), ...post(admin, '/cmp-guest/participants', {}, { userIds: ['none'] }, { userIds: [other, other] }), ...post(admin, '/none/participants', { userIds: [other] }), ...get(other, '/cmp-guest'),
    ...post(buyer, '/none/read', {}), ...post(other, '/cmp-talk/read', {}), ...patch(other, '/cmp-talk/archive', {}), ...post(admin, '/cmp-talk/read', {}),
    { as: seller, method: 'DELETE', path: `${C}/cmp-talk` }, { as: admin, method: 'DELETE', path: `${C}/cmp-talk` }, { as: admin, method: 'DELETE', path: `${C}/cmp-talk` }, ...read,
  ];
};
