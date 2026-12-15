/** Response shapes of GET /operations/epg: a read-only departure x calendar-date timeline. */

export const EPG_STATUSES = [
  'all',
  'running',
  'upcoming',
  'starting-today',
  'ending-today',
  'completed',
  'cancelled',
  'delayed',
  'attention',
] as const;

export type EpgStatusFilter = (typeof EPG_STATUSES)[number];
export type EpgOperationalStatus = Exclude<EpgStatusFilter, 'all' | 'starting-today' | 'ending-today'>;

export type EpgScope = 'all' | 'partner';

export type TransportKind = 'flight' | 'road' | 'trek' | 'boat' | 'safari';

/** What one business has been asked to provide on one calendar day (partner scope only). */
export interface EpgPartnerService {
  requestId: string;
  partnerId: string;
  partnerName: string;
  role: string;
  status: string;
  serviceTime: string | null;
  serviceEndTime: string | null;
  headcount: number;
  unitsRequested: number;
  capacityConfirmed: number | null;
  unitType: string | null;
  counterDate: string | null;
}

export interface EpgDay {
  index: number;
  dayNumber: number;
  date: string;
  dayId?: string;
  title: string;
  destination: string;
  accommodation: string | null;
  guide: string | null;
  transport: string | null;
  vehicle: string | null;
  activity: string | null;
  transportKind: TransportKind | null;
  /** Present only in partner scope: this business's own services on this day. */
  services?: EpgPartnerService[];
  /** Supplier requests for this exact day that are not in good standing. Absent when the day is fine. */
  issues?: EpgDayIssue[];
}

/** One supplier on one day that has not said yes: declined/expired (problem), countered or still unanswered (waiting). */
export interface EpgDayIssue {
  role: string;
  status: 'declined' | 'expired' | 'countered' | 'pending';
  partnerName: string;
}

export interface EpgDeparture {
  id: string;
  tourId: string;
  title: string;
  code: string;
  departureLabel: string;
  /** Tour-package destination (global destination), when the tour has one. */
  destination: string | null;
  startDate: string;
  endDate: string;
  totalDays: number;
  guestCount: number;
  bookingCount: number;
  capacity: number | null;
  status: EpgOperationalStatus;
  /** True when a linked supplier request on this departure is declined or expired. */
  needsAttention: boolean;
  /** True when a linked supplier request on this departure is countered. */
  delayed: boolean;
  cancelled: boolean;
  currentDay: number | null;
  guideName: string | null;
  todayStop: EpgDay | null;
  nextStop: EpgDay | null;
  issues: string[];
  /** Itinerary days whose calendar date falls inside the requested window. */
  days: EpgDay[];
}

export interface EpgProjection {
  /** `all` = tour operator view; `partner` = only what the caller's own businesses were asked to provide. */
  scope?: EpgScope;
  /** Partner scope: the caller's own businesses this view covers. */
  partners?: { id: string; name: string; type: string }[];
  from: string;
  to: string;
  today: string;
  dates: string[];
  truncated: boolean;
  totalMatched: number;
  counts: Record<EpgStatusFilter, number>;
  facets: {
    destinations: string[];
    guides: string[];
    transports: string[];
  };
  departures: EpgDeparture[];
}
