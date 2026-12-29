/** Everything of the business workspaces is under these keys. */
export const PARTNERS = ['me', 'work', 'partners'];
export const businessKey = (id: string, ...rest: (string | null | undefined)[]) => [...PARTNERS, id, ...rest.map((r) => r ?? '')];
export const ADS = ['me', 'work', 'ads'];
export const SUMMARY = ['me', 'work', 'summary'];
export const MINE = ['me', 'businesses'];
