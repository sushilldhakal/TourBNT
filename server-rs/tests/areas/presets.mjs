const KINDS = {
  pax: [{ minSize: 2, tags: ['a'] }, { groupSize: 4, maxSize: 9 }],
  discount: [{ type: 'price', value: 12.5, dateRange: { from: 'a', to: 'b' } }, { type: 'odd', timezone: 'UTC' }],
  pricing: [{ options: [{ name: 'Adult', basePrice: 10 }] }, { tags: null }],
  date: [{ type: 'fixed', config: { defaultDays: 3, departures: [] }, recurrence: { enabled: true } }, { type: 1 }],
  content: [{ contentType: 'include', content: { type: 'doc' } }, { contentType: 'odd', content: 'plain', description: 'd' }],
  itinerary: [{ days: 5, itinerary: [{ day: '1', title: 'x' }] }, { outline: { a: 1 } }],
  'tour-template': [{ paxPresetId: 'p', tourDefaults: { a: 1 }, defaultFaqIds: ['f'] }, { defaultCategoryId: 'c', description: null }],
};
export default () => Object.entries(KINDS).flatMap(([kind, [first, change]]) => {
  const at = `/api/v1/users/cmp-user/tour-settings/${kind}-presets`;
  const one = `${at}/{id}`;
  const [seller, other, admin] = ['cmp-user', 'cmp-other', 'cmp-admin'];
  return [
    { path: at }, { as: other, path: at }, { as: seller, method: 'POST', path: at, body: first },
    { as: seller, method: 'POST', path: at, body: { name: 'Plain' } }, { as: seller, method: 'POST', path: at, body: { name: 'Mine', ...first }, save: { id: 'data.id' } },
    ...[other, seller, admin].flatMap((as) => [
      { as, path: one }, { as, path: `${at}/nope` }, { as, method: 'PUT', path: one, body: change }, { as, method: 'PUT', path: `${at}/nope`, body: change }, { as, method: 'PUT', path: one, body: {} },
      { as, method: 'POST', path: `${one}/duplicate` }, { as, method: 'POST', path: `${at}/nope/duplicate` }, { as, method: 'POST', path: `${one}/apply`, body: { dateRange: { from: 'c' } } }, { as, method: 'POST', path: `${one}/apply` }, { as, method: 'POST', path: `${at}/nope/apply` },
    ]),
    { as: seller, path: at }, { as: other, method: 'DELETE', path: one }, { as: seller, method: 'DELETE', path: one }, { as: seller, method: 'DELETE', path: one },
  ];
});
