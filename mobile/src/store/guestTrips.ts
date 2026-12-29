import AsyncStorage from '@react-native-async-storage/async-storage';
import { queryOptions } from '@tanstack/react-query';

/** Bookings made or looked up without an account. The API shows one only with both the reference and the email. */
export interface GuestTrip {
  reference: string;
  email: string;
  tourTitle: string;
  departureDate: string;
}

const KEY = 'guest.trips';

async function read(): Promise<GuestTrip[]> {
  try {
    const list: unknown = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export const guestTripsQuery = queryOptions({ queryKey: ['guestTrips'], queryFn: read, networkMode: 'always', staleTime: 0 });

export async function rememberGuestTrip(trip: GuestTrip): Promise<void> {
  const others = (await read()).filter((t) => t.reference !== trip.reference);
  await AsyncStorage.setItem(KEY, JSON.stringify([trip, ...others].slice(0, 30)));
}

export async function forgetGuestTrip(reference: string): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify((await read()).filter((t) => t.reference !== reference)));
}
