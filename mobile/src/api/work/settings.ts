import type { Data } from '..';
import { api } from '../client';

/** The API never sends the key with the settings, only dots when there is one. */
export const hasOpenAiKey = async () => !!(await api.get<Data<{ openaiApiKey?: string | null }>>('/users/me/settings')).data.openaiApiKey;
export const saveOpenAiKey = (key: string) => api.patch('/users/me/settings', { OPENAI_API_KEY: key });
export const showOpenAiKey = async () => (await api.get<Data<{ key?: string }>>('/users/me/settings/key', { keyType: 'openai_api_key' })).data.key ?? '';
