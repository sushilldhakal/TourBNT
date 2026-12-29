import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Api from '@/api';
import type { SavedTour } from '@/api/types';
import { useSession } from './session';

const KEY = ['me', 'saved'];

export function useSavedTours() {
  const { user } = useSession();
  return useQuery({ queryKey: KEY, queryFn: Api.getSavedTours, enabled: !!user });
}

/** Saves or removes a tour. The heart changes at once and goes back if the API refuses. */
export function useToggleSaved() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ tour, saved }: { tour: Pick<SavedTour, 'tourId' | 'title' | 'coverImage' | 'price'>; saved: boolean }) =>
      saved ? Api.unsaveTour(tour.tourId) : Api.saveTour(tour.tourId),
    onMutate: async ({ tour, saved }) => {
      await client.cancelQueries({ queryKey: KEY });
      const before = client.getQueryData<SavedTour[]>(KEY);
      client.setQueryData<SavedTour[]>(KEY, (list = []) =>
        saved ? list.filter((t) => t.tourId !== tour.tourId) : [{ ...tour, savedAt: new Date().toISOString() }, ...list],
      );
      return { before };
    },
    onError: (_error, _input, context) => client.setQueryData(KEY, context?.before),
    onSettled: () => client.invalidateQueries({ queryKey: KEY }),
  });
}
