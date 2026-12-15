import { api, handleApiError, extractResponseData } from './apiClient';

import type { EpgProjection, EpgScope, EpgStatusFilter } from '@tourbnt/shared';

export type {
    EpgDay,
    EpgDayIssue,
    EpgDeparture,
    EpgOperationalStatus,
    EpgPartnerService,
    EpgScope,
    EpgStatusFilter,
    TransportKind,
} from '@tourbnt/shared';

export interface EpgParams {
    from: string;
    to: string;
    today: string;
    status?: EpgStatusFilter;
    q?: string;
    destination?: string;
    guide?: string;
    transport?: string;
    /** `partner` = only this user's own businesses' services. Hotel/restaurant/guide/transport users always get it. */
    scope?: EpgScope;
}

export const getOperationsEpg = async (params: EpgParams) => {
    try {
        const response = await api.get('/operations/epg', {
            params: Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== '' && value !== 'all')),
        });
        return extractResponseData<EpgProjection>(response);
    } catch (error) {
        throw handleApiError(error, 'fetching the tour timeline');
    }
};
