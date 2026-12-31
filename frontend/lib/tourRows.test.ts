import type { HomeTour } from './api/home';
import { tourRows } from './tourRows';

const tour = (id: string, ...categoryIds: string[]) => ({ id, categoryIds }) as HomeTour;
const types = [{ id: 'trek', name: 'Treks' }, { id: 'walk', name: 'Walks' }, { id: 'raft', name: 'Rafting' }];

it('shows every tour, without a row that repeats another', () => {
    const rows = tourRows([tour('a', 'trek', 'walk'), tour('b', 'trek', 'walk'), tour('c', 'raft')], types);
    expect(rows.map((row) => [row.title, row.tours.map((t) => t.id)])).toEqual([['Treks', ['a', 'b']], ['More trips', ['c']]]);
});

it('still shows tours when their types are unknown', () => {
    expect(tourRows([{ id: 'a' } as HomeTour], types)).toEqual([{ title: 'Trips to book now', tours: [{ id: 'a' }] }]);
    expect(tourRows([], types)).toEqual([]);
});
