import { Linking } from 'react-native';
import { tell } from '@/lib/dialog';

const open = (url: string, otherwise: string) => void Linking.openURL(url).catch(() => tell("That didn't open", otherwise));

export const call = (phone: string) => open(`tel:${phone.replace(/[^\d+]/g, '')}`, `Call ${phone} from your phone app.`);
export const email = (address: string, subject: string) => open(`mailto:${address}?subject=${encodeURIComponent(subject)}`, `Write to ${address} from your mail app.`);
