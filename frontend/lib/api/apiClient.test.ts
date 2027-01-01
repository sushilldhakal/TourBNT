import { api } from './apiClient';
import useUserStore from '@/lib/store/useUserStore';

const sent: string[] = [];
beforeEach(() => {
    sent.length = 0;
    api.defaults.adapter = async (config) => {
        sent.push(`${config.method} ${config.url}`);
        return { data: {}, status: 200, statusText: 'OK', headers: {}, config };
    };
});
const signIn = (viewed: boolean) => useUserStore.getState().setUser({ id: 's1', email: 's@example.test', roles: 'seller', viewed });

test('a page opened while viewing someone never sends a change', async () => {
    signIn(true);
    await expect(api.patch('/users/me', { name: 'x' })).rejects.toThrow('nothing can be changed');
    await expect(api.post('/conversations')).rejects.toThrow('nothing can be changed');
    await api.get('/users/me');
    await api.delete('/users/view-as');
    await api.post('/users/logout');
    expect(sent).toEqual(['get /users/me', 'delete /users/view-as', 'post /users/logout']);
});

test('anyone else can change things', async () => {
    signIn(false);
    await api.patch('/users/me', { name: 'x' });
    expect(sent).toEqual(['patch /users/me']);
});
