import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import type { Role, User as SharedUser } from '@tourbnt/shared';

/** The signed-in user, or empty fields when nobody is signed in. */
export type User = Partial<Omit<SharedUser, 'id' | 'email' | 'roles'>> & {
    id: string | null;
    email: string | null;
    roles: Role | '';
    /** The main admin is looking at this person's account. */
    viewed?: boolean;
    /** Only the main admin: may look at someone else's account. */
    canViewAs?: boolean;
};

interface UserStore {
    user: User;
    isHydrated: boolean;
    setUser: (user: User) => void;
    clearUser: () => void;
    setHydrated: () => void;
}

const defaultUser: User = {
    id: null,
    roles: '',
    email: null,
    name: undefined,
    avatar: undefined,
    phone: undefined,
    verified: undefined,
    sellerStatus: undefined,
};

const defaultState = {
    user: defaultUser,
    isHydrated: false,
};

const useUserStore = create<UserStore>()(
    subscribeWithSelector((set) => ({
        ...defaultState,
        setUser: (user) => set({ user, isHydrated: true }),
        clearUser: () =>
            set({
                user: defaultUser,
                isHydrated: true,
            }),
        setHydrated: () => set({ isHydrated: true }),
    }))
);

export default useUserStore;
