// Uploaded pictures, videos and PDFs.
export default () => {
  const [seller, other, admin, buyer] = ['cmp-user', 'cmp-other', 'cmp-admin', 'cmp-buyer'];
  const G = '/api/v1/gallery';
  const file = (field, name, type) => [field, `${name} bytes`, { name, type }];
  const add = (as, ...form) => ({ as, method: 'POST', path: G, form });
  const edit = (as, id, body) => ({ as, method: 'PATCH', path: `${G}/${id}`, body });
  const drop = (as, ...bodies) => bodies.map((body) => ({ as, method: 'DELETE', path: G, body }));
  const read = [undefined, buyer, seller, other, admin].flatMap((as) => ['', '?mediaType=images', '?mediaType=images&limit=1&page=2', '?mediaType=pdfs&limit=0', '?mediaType=videos', '?mediaType=x', '/cmp-pic', '/cmp-pic?mediaType=image', '/cmp-paper?mediaType=raw', '/none'].map((path) => ({ as, path: `${G}${path}` })));
  return [
    ...read, add(undefined, file('pdf', 'a.pdf', 'application/pdf')), add(buyer, file('pdf', 'a.pdf', 'application/pdf')), add(seller, ['title', 'Nothing']),
    { ...add(seller, ['title', 'Peak'], ['description', 'High'], file('imageList', 'My Peak.png', 'image/png'), file('imageList', 'b.jpg', 'image/jpeg'), file('pdf', 'a.pdf', 'application/pdf'), file('video', 'v.mp4', 'video/mp4')), save: { pic: 'data.items.0.id', key: 'data.items.0.publicId', pdf: 'data.items.2.publicId' } },
    { as: seller, path: `${G}/{pic}?mediaType=image` }, edit(seller, '{pic}', { title: 'x' }), edit(seller, '{pic}?mediaType=image', { title: 'Summit', tags: ['a', 'b'] }), edit(seller, '{pic}?mediaType=image', {}), edit(other, '{pic}?mediaType=image', { title: 'x' }), edit(admin, '{pic}?mediaType=raw', { description: 'By admin' }), edit(seller, 'none?mediaType=image', {}), edit(buyer, '{pic}?mediaType=image', {}),
    ...drop(buyer, {}), ...drop(seller, {}, { imageIds: [] , mediaType: 'images' }, { imageIds: ['x'], mediaType: 'pdfs' }, { imageIds: ['x'], mediaType: 'images' }, { imageIds: ['{key}', 'tour-media/cmp/q.png'], mediaType: 'images' }, { imageIds: ['{pdf}'], mediaType: 'PDF' }), ...drop(admin, { imageIds: ['tour-media/cmp/q.png'], mediaType: 'images' }), ...read,
  ];
};
