const doc = { type: 'doc', content: [{ type: 'text', text: 'Hi "there" é😀' }] };
export default ({ token, now }) => {
  const [seller, other, admin, buyer] = ['cmp-user', 'cmp-other', 'cmp-admin', 'cmp-buyer'];
  const posts = '/api/v1/posts';
  const comments = '/api/v1/comments';
  return [
    // Logins
    ...[undefined, 'cmp-nobody', 'bad.token.here', token(seller, { exp: now - 60 }), token(seller, { exp: now - 6000 }), token(seller, { purpose: 'password_reset' }), token(seller, { exp: now + 1800 }), token(seller, { keepMeSignedIn: true, exp: now + 86400 })]
      .map((as) => ({ as, path: '/api/v1/notifications' })),
    // Posts
    { method: 'POST', path: posts, body: { title: 'x', content: 'y' } },
    { as: buyer, method: 'POST', path: posts, body: { title: 'x', content: 'y' } },
    { as: seller, method: 'POST', path: posts, body: { title: ' ' } },
    { as: seller, method: 'POST', path: posts, body: { title: 'T', content: 'c', status: 'Nope' } },
    { as: seller, method: 'POST', path: posts, body: { title: 'First', content: doc, tags: ['Food', '', 3], status: 'Published' }, save: { post: 'data.id' } },
    { as: seller, method: 'POST', path: posts, form: [['title', 'Draft one'], ['content', 'plain'], ['tags', '["food","Trek"]'], ['enableComments', 'false']], save: { draft: 'data.id' } },
    { as: other, method: 'POST', path: posts, body: { title: 'Second', content: 'c', tags: 'food', status: 'Published', enableComments: false, image: 'https://x.test/a.png' }, save: { closed: 'data.id' } },
    ...['', '?limit=1', '?sort=title', '?sort=title&order=desc', '?sort=evil', '?tag=FOOD', '?author=cmp-user', '?sortBy=views&sortOrder=asc', '?status=Draft'].map((q) => ({ path: posts + q })),
    ...[undefined, seller, other, admin].flatMap((as) => ['{post}', '{draft}', 'nope'].map((id) => ({ as, path: `${posts}/${id}` }))),
    ...[seller, other].map((as) => ({ as, path: `${posts}/user` })),
    { path: `${posts}/{post}/related` }, { path: `${posts}/{closed}/related?limit=1` }, { path: `${posts}/nope/related` },
    { as: other, method: 'PATCH', path: `${posts}/{post}`, body: { title: 'stolen' } },
    { as: seller, method: 'PATCH', path: `${posts}/{post}`, body: { status: 'bad' } },
    { as: seller, method: 'PATCH', path: `${posts}/{post}`, body: { title: 'First, edited', tags: 'one', content: doc, enableComments: 'true' } },
    { as: seller, method: 'PATCH', path: `${posts}/{post}`, body: {} },
    { path: posts }, // must show the edit, not a cached list
    // Comments
    { method: 'POST', path: `${posts}/{post}/comments`, body: { text: 'hi' } },
    { as: buyer, method: 'POST', path: `${posts}/{post}/comments`, body: { text: '  ' } },
    { as: buyer, method: 'POST', path: `${posts}/{post}/comments`, body: { text: 'x'.repeat(2001) } },
    { as: buyer, method: 'POST', path: `${posts}/{closed}/comments`, body: { text: 'hi' } },
    { as: buyer, method: 'POST', path: `${posts}/{draft}/comments`, body: { text: 'hi' } },
    { as: buyer, method: 'POST', path: `${posts}/{post}/comments`, body: { text: ' Lovely 100% ' }, save: { comment: 'data.id' } },
    { as: buyer, method: 'POST', path: `${posts}/comment/{post}`, body: { text: 'Old route' }, save: { second: 'data.id' } },
    { as: other, method: 'POST', path: `${comments}/{comment}/replies`, body: { text: 'Agreed' }, save: { reply: 'data.id' } },
    { as: other, method: 'POST', path: `${posts}/comment/reply/nope`, body: { text: 'Agreed' } },
    ...[undefined, buyer, seller, admin].flatMap((as) => [`${posts}/{post}/comments`, `${posts}/comment/post/{post}`, `${comments}/{comment}/replies`, `${posts}/comment/{comment}/replies`].map((path) => ({ as, path }))),
    { as: buyer, method: 'PATCH', path: `${posts}/comment/{comment}`, body: { approve: true } },
    { as: seller, method: 'PATCH', path: `${posts}/comment/{comment}`, body: { approve: 'true' } },
    { as: seller, method: 'PATCH', path: `${posts}/comment/nope`, body: { approve: 1 } },
    { path: `${posts}/{post}/comments?limit=1` }, { path: `${comments}/{comment}/replies`, as: buyer },
    { as: buyer, method: 'POST', path: `${comments}/{comment}/likes` },
    { as: buyer, method: 'POST', path: `${comments}/{comment}/likes` },
    { as: other, method: 'PATCH', path: `${posts}/comment/like/{comment}` },
    { method: 'PATCH', path: `${posts}/comment/view/{comment}` }, { method: 'PATCH', path: `${posts}/comment/view/nope` },
    ...[buyer, seller, other, admin].flatMap((as) => ['', '?q=100%25', '?q=_', '/unapproved/count'].map((q) => ({ as, path: comments + q }))),
    ...[buyer, seller].map((as) => ({ as, path: `${posts}/comment/unapproved/count` })),
    { as: other, method: 'DELETE', path: `${posts}/comment/{comment},{second}` },
    { as: buyer, method: 'DELETE', path: `${posts}/comment/{second}` },
    { as: seller, method: 'DELETE', path: `${posts}/comment/nope` },
    { as: other, method: 'DELETE', path: `${posts}/{post}` }, { as: seller, method: 'DELETE', path: `${posts}/{draft}` }, { as: seller, method: 'DELETE', path: `${posts}/{draft}` },
    // FAQs and facts
    ...['faqs', 'facts'].flatMap((area) => {
      const at = `/api/v1/${area}`;
      const body = area === 'faqs' ? { question: 'Q?', answer: 'A' } : { name: 'Season', field_type: 'Multi Select', value: ['a', 'b'], icon: 'sun' };
      const seeded = area === 'faqs' ? 'cmp-faq' : 'cmp-fact';
      return [
        ...[undefined, buyer, seller].flatMap((as) => ['', '?limit=1&page=2', '/user/cmp-user', '/user/cmp-user?limit=0', `/${seeded}`, '/nope'].map((q) => ({ as, path: at + q }))),
        { as: buyer, method: 'POST', path: at, body }, { as: seller, method: 'POST', path: at, body: {} },
        { as: seller, method: 'POST', path: at, body, save: { mine: 'data.id' } }, { as: other, method: 'POST', path: at, body, save: { theirs: 'data.id' } },
        { as: other, method: 'PATCH', path: `${at}/${seeded}`, body },
        { as: seller, method: 'PATCH', path: `${at}/${seeded}`, body: { question: 'New?', name: 'New name', icon: null } },
        { as: admin, method: 'PATCH', path: `${at}/nope`, body },
        { path: '/api/v1/tours/11111111-1111-4111-8111-111111111111' },
        { as: seller, method: 'DELETE', path: at, body: { ids: [] } }, { as: seller, method: 'DELETE', path: at, body: { ids: ['nope'] } },
        { as: seller, method: 'DELETE', path: at, body: { ids: ['{mine}', '{theirs}', 'nope'] } },
        { as: other, method: 'DELETE', path: `${at}/${seeded}` }, { as: seller, method: 'DELETE', path: `${at}/${seeded}` }, { as: seller, method: 'DELETE', path: `${at}/nope` },
      ];
    }),
  ];
};
