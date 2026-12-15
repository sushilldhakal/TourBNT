export { ITINERARY_ROLES, isItineraryRole, type ItineraryRole } from '@tourbnt/shared';

/** A partner on an itinerary day, as stored in tours.itinerary (see processItineraryData). */
export interface StoredItineraryPartner {
  role: string;
  name: string;
  businessPartnerId?: string;
  notes?: string;
  time?: string;
  endTime?: string;
  unitsRequested?: number;
  unitType?: string;
  unitTypeId?: string;
  openForAll?: boolean;
  [extra: string]: unknown;
}

/** An itinerary day as stored in tours.itinerary. */
export interface StoredItineraryDay {
  id?: string;
  partners?: StoredItineraryPartner[];
  [extra: string]: unknown;
}

/** A fact as copied onto a tour (tours.facts). */
export interface StoredTourFact {
  factId?: string;
  title?: string;
  field_type?: string;
  value?: unknown;
  icon?: string;
  [extra: string]: unknown;
}
