import type { SellerApplication, SellerInfo, UserRow } from '@/api/work/users';
import type { ApplicationStatus, BusinessPartner } from '@/api/work/common';
import { day } from '@/lib/format';

/** Roles in the order of the list's tabs. `one` is a single account, `many` the tab. */
export const ROLES: { value: string; one: string; many: string }[] = [
  { value: 'user', one: 'Customer', many: 'Customers' },
  { value: 'seller', one: 'Seller', many: 'Sellers' },
  { value: 'hotel', one: 'Hotel', many: 'Hotels' },
  { value: 'guesthouse', one: 'Guesthouse', many: 'Guesthouses' },
  { value: 'restaurant', one: 'Restaurant', many: 'Restaurants' },
  { value: 'guide', one: 'Guide', many: 'Guides' },
  { value: 'transport', one: 'Transport', many: 'Transport' },
  { value: 'advertiser', one: 'Advertiser', many: 'Advertisers' },
  { value: 'admin', one: 'Admin', many: 'Admins' },
  { value: 'subscriber', one: 'Subscriber', many: 'Subscribers' },
];
export const roleName = (role: string) => ROLES.find((r) => r.value === role)?.one ?? role;

/** A business account is known by its business, a person by their own name. */
export function userTitle(u: Pick<UserRow, 'role' | 'name' | 'businessName'>): string {
  return ['user', 'guide', 'admin', 'subscriber'].includes(u.role) ? u.name : u.businessName || u.name;
}

/** "priceFromUSD" as "Price from USD". */
export function fieldName(key: string): string {
  const spaced = key.replace(/_/g, ' ').replace(/([a-z\d])([A-Z])/g, '$1 $2');
  const text = spaced.split(' ').map((w) => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase())).join(' ').replace(/^id\b/, 'ID');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function factText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.map(factText).filter(Boolean).join(', ');
  if (typeof value === 'object') return Object.entries(value).map(([k, v]) => [fieldName(k), factText(v)]).filter(([, v]) => v).map((pair) => pair.join(' ')).join(', ');
  return String(value);
}

export interface FileLink {
  label: string;
  name?: string;
  url: string;
}

/** Seller documents are stored in two shapes: a list of { type, url }, or files grouped by what they prove. */
export function readDocuments(raw: unknown): FileLink[] {
  const one = (d: Record<string, unknown>, label: string): FileLink => ({
    label,
    name: (d.original_filename ?? d.originalFilename) as string | undefined,
    url: String(d.url ?? d.secure_url ?? ''),
  });
  const list = Array.isArray(raw)
    ? raw.map((d) => one(d ?? {}, fieldName(String(d?.type ?? d?.docType ?? 'document'))))
    : Object.entries((raw ?? {}) as Record<string, unknown>).flatMap(([key, files]) => (Array.isArray(files) ? files : []).map((d) => one(d ?? {}, fieldName(key))));
  return list.filter((d) => d.url);
}

export interface Application {
  id: string;
  kind: string;
  /** The account behind it. */
  userId: string;
  title: string;
  subtitle: string;
  status: ApplicationStatus;
  description?: string | null;
  submittedAt?: string | null;
  approvedAt?: string | null;
  rejectionReason?: string | null;
  holdReason?: string | null;
  picture?: string | null;
  email?: string | null;
  phones: string[];
  website?: string | null;
  address: string;
  facts: [string, string][];
  bank: [string, string][];
  documents: FileLink[];
}

const joinAddress = (a: SellerInfo['businessAddress'] | null) => (a ? [a.address, a.city, a.state, a.postalCode, a.country].filter(Boolean).join(', ') : '');
const phoneList = (...phones: (string | null | undefined)[]) => [...new Set(phones.filter((p): p is string => !!p))];
const filled = (rows: [string, unknown][]) => rows.map(([k, v]): [string, string] => [k, factText(v)]).filter(([, v]) => v);

/** The same rules as the API's computeSellerStatus. */
export const sellerStatus = (s: SellerInfo): ApplicationStatus => (s.isApproved ? 'approved' : s.rejectionReason || s.rejectedAt ? 'rejected' : 'pending');

export function fromSeller(a: Pick<SellerApplication, 'id' | 'name' | 'email' | 'phone' | 'createdAt'> & { sellerInfo?: SellerInfo | null; sellerApplicationStatus?: ApplicationStatus }): Application {
  const s = a.sellerInfo ?? {};
  return {
    id: a.id,
    kind: 'seller',
    userId: a.id,
    title: s.companyName || a.name,
    subtitle: [a.name, s.sellerType && fieldName(s.sellerType)].filter(Boolean).join(' · '),
    status: a.sellerApplicationStatus ?? sellerStatus(s),
    description: s.businessDescription,
    submittedAt: s.appliedAt ?? a.createdAt,
    approvedAt: s.approvedAt,
    rejectionReason: s.rejectionReason,
    email: a.email,
    phones: phoneList(s.phone, s.alternatePhone, a.phone),
    website: s.website,
    address: joinAddress(s.businessAddress ?? null),
    facts: filled([
      ['Contact person', s.contactPerson],
      ['Registration no.', s.companyRegistrationNumber],
      ['Company type', s.companyType],
      ['Registered', day(s.registrationDate)],
      ['Tax ID', s.taxId],
      ['Applied before', s.reapplicationCount ? `${s.reapplicationCount} times` : null],
    ]),
    bank: filled([
      ['Bank', s.bankDetails?.bankName],
      ['Account holder', s.bankDetails?.accountHolderName],
      ['Account number', s.bankDetails?.accountNumber],
      ['Branch code', s.bankDetails?.branchCode],
    ]),
    documents: readDocuments(s.documents),
  };
}

export function fromBusiness(b: BusinessPartner): Application {
  return {
    id: b.id,
    kind: b.type,
    userId: b.ownerId,
    title: b.name,
    subtitle: [roleName(b.type), b.address?.city].filter(Boolean).join(' · '),
    status: b.approvalStatus,
    description: b.description,
    submittedAt: b.createdAt,
    approvedAt: (b as { approvedAt?: string | null }).approvedAt,
    rejectionReason: b.rejectionReason,
    holdReason: b.approvalHoldReason,
    picture: b.logo ?? b.coverImage,
    email: b.email,
    phones: phoneList(b.phone),
    website: b.website,
    address: joinAddress(b.address ?? null),
    facts: filled(Object.entries(b.details ?? {}).map(([k, v]) => [fieldName(k), v])),
    bank: [],
    documents: (b.documents ?? []).map((d) => ({ label: fieldName(d.docType), name: d.originalFilename, url: d.url })),
  };
}

export const APPLICATION_KINDS: { value: string; label: string }[] = [
  { value: 'seller', label: 'Tour sellers' },
  ...ROLES.filter((r) => ['hotel', 'guesthouse', 'restaurant', 'guide', 'transport', 'advertiser'].includes(r.value)).map((r) => ({ value: r.value, label: r.many })),
];

/** Addresses from a pasted list: separated by commas, semicolons, spaces or new lines, each once. */
export function splitEmails(text: string, valid: (email: string) => boolean): { good: string[]; bad: string[] } {
  const all = [...new Set(text.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
  return { good: all.filter(valid), bad: all.filter((e) => !valid(e)) };
}
