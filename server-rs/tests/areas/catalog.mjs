export default () => {
  const [seller, other, admin, buyer] = ['cmp-user', 'cmp-other', 'cmp-admin', 'cmp-buyer'];
  const people = [undefined, buyer, seller, admin];
  const area = (many, one, ids) => {
    const at = `/api/v1/global/${many}`;
    const [used, free, waiting, second] = ids;
    const entry = { name: 'New "place" 1', description: 'd', country: 'Nepal' };
    const state = [undefined, seller].flatMap((as) => ['', `/public/${used}`, `/user-${many}`, '/seller/visible'].map((path) => ({ as: path.startsWith('/user') || path.startsWith('/seller') ? seller : as, path: at + path })));
    return [
      ...['', '?limit=1', '?limit=0', '?limit=1&page=2', '?search=tre', '?search=p', '?country=nep', '/approved', '/approved?limit=2', `/public/${used}`, `/public/${waiting}`, '/public/nope', '/type/any', '/type/any?search=raft', '/country/nepal', '/country/x']
        .filter((path) => !path.startsWith(one === 'category' ? '/country' : '/type')).map((path) => ({ path: at + path })),
      ...people.flatMap((as) => ['/available', '/available?search=a&limit=1', `/user-${many}`, '/seller/visible', '/seller/search', '/seller/search?query=a', `/seller/search?country=ind&parentCategory=cmp-cat`, '/seller/enabled', '/seller/favorites', '/admin/pending', '/admin/all', '/admin/all?approvalStatus=approved&limit=1', '/admin/change-requests', `/admin/${used}/usage`, ...(one === 'category' ? [`/${used}`, '/nope'] : [])].map((path) => ({ as, path: at + path }))),
      ...people.flatMap((as) => ['', '/submit'].map((path) => ({ as, method: 'POST', path: at + path, body: { name: 'x' } }))),
      { as: seller, method: 'POST', path: `${at}/submit`, body: entry, save: { mine: 'data.id' } }, { as: seller, method: 'POST', path: `${at}/submit`, body: { ...entry, name: 'NEW "PLACE" 1' } },
      { as: seller, method: 'POST', path: `${at}/submit`, form: [['name', 'By form'], ['description', 'd'], ['country', 'Nepal'], ['city', 'C'], ['coordinates', '{"latitude":27.7,"longitude":85.3}'], ['parentCategory', 'cmp-cat']], save: { byForm: 'data.id' } },
      { as: seller, method: 'POST', path: `${at}/submit`, body: { ...entry, name: 'Bad pin', latitude: 120, longitude: 1 } }, { as: seller, method: 'POST', path: `${at}/submit`, body: { ...entry, name: 'Half pin', latitude: 12 } },
      { as: admin, method: 'POST', path: at, body: { ...entry, name: 'By admin', city: 'Q', latitude: '1', longitude: '2', popularity: 4, reason: 'r', imageUrl: 'i', coverImage: 'c' }, save: { admins: 'data.id' } },
      ...['PATCH', 'PUT'].filter((method) => one === 'category' || method === 'PATCH').flatMap((method) => [undefined, buyer, seller, other, admin].map((as) => ({ as, method, path: `${at}/{mine}`, body: { ...entry, name: `${method} ${as}`, metadata: { a: 1 } } }))),
      { as: admin, method: 'PATCH', path: `${at}/{admins}`, body: { name: '', description: 'only' } }, { as: admin, method: 'PATCH', path: `${at}/{admins}`, body: { ...entry, name: 'By admin 2', region: 'R', isActive: true, popularity: 2 } }, { as: admin, method: 'PATCH', path: `${at}/nope`, body: entry },
      ...people.flatMap((as) => ['approve', 'reject'].map((what) => ({ as, method: 'PUT', path: `${at}/admin/{mine}/${what}`, body: {} }))), ...state,
      { as: admin, method: 'PUT', path: `${at}/admin/{mine}/reject`, body: { reason: 'Too vague' } }, ...state, { as: admin, method: 'PUT', path: `${at}/admin/nope/approve` },
      ...['approve', 'reject'].flatMap((what) => [seller, admin].map((as) => ({ as, method: 'PUT', path: `${at}/admin/change-requests/x/${what}` }))),
      ...[used, waiting, second, '{mine}', 'nope'].flatMap((id) => [seller, seller, other].map((as) => ({ as, method: 'PATCH', path: `${at}/${id}/toggle-active` }))), { as: buyer, method: 'PATCH', path: `${at}/${used}/toggle-active` }, ...state,
      ...[free, waiting, second, 'nope', free].map((id) => ({ as: seller, method: 'POST', path: `${at}/${id}/add-to-list` })), { as: other, method: 'POST', path: `${at}/${free}/add-to-list` }, ...state,
      ...[free, free].map((id) => ({ as: seller, method: 'PUT', path: `${at}/${id}/favorite` })), { as: seller, path: `${at}/seller/favorites` },
      ...[free, '{mine}', second, 'nope', free, waiting].map((id) => ({ as: seller, method: 'POST', path: `${at}/${id}/remove-from-list` })), { as: other, method: 'POST', path: `${at}/${second}/remove-from-list` }, ...state,
      ...[{}, { ids: [] }, { ids: ['nope', free, waiting, 5] }, { ids: [free] }, { all: true, search: 'raf' }, { all: true }].map((body) => ({ as: seller, method: 'POST', path: `${at}/bulk-add`, body })), { as: buyer, method: 'POST', path: `${at}/bulk-add`, body: { all: true } }, ...state, { as: seller, path: `${at}/available` },
      ...(one === 'destination' ? [{ as: seller, method: 'PUT', path: `${at}/preferences`, body: { preferences: [{ destinationId: free, customName: 'Mine', sortOrder: 9 }, { destinationId: free, isFavorite: true, isVisible: false }], globalSettings: { groupByCountry: true } } }, { as: seller, method: 'PUT', path: `${at}/preferences`, body: {} }, { as: seller, method: 'POST', path: `${at}/admin/fix-deleted-approved` }, { as: admin, method: 'POST', path: `${at}/admin/fix-deleted-approved` }] : []),
      ...[`/admin/${used}`, `/${used}`, '/admin/nope', '/admin/{admins}'].flatMap((path) => people.map((as) => ({ as, method: 'DELETE', path: at + path }))),
      ...state,
    ];
  };
  return [...area('categories', 'category', ['cmp-cat', 'cmp-cat-3', 'cmp-cat-hidden', 'cmp-cat-2']), ...area('destinations', 'destination', ['cmp-dest', 'cmp-dest-4', 'cmp-dest-3', 'cmp-dest-2'])];
};
