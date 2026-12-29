import { FileText, Globe, Mail, Phone } from 'lucide-react-native';
import { Linking } from 'react-native';
import { ListRow } from '@/components/ListRow';
import { tell } from '@/lib/dialog';
import { safeLink } from '@/lib/richText';
import type { FileLink } from './logic';

/** Opens a link in the app that handles it: mail, phone, a file viewer or the browser. */
export function openLink(url: string) {
  const safe = safeLink(url);
  if (!safe) return tell("This link can't be opened", url);
  Linking.openURL(safe).catch(() => tell("This link can't be opened", 'No app on this phone opens it.'));
}

export function ContactLinks({ email, phones = [], website }: { email?: string | null; phones?: string[]; website?: string | null }) {
  return (
    <>
      {!!email && <ListRow icon={Mail} title={email} onPress={() => openLink(`mailto:${email}`)} />}
      {phones.map((p) => <ListRow key={p} icon={Phone} title={p} onPress={() => openLink(`tel:${p.replace(/[^\d+]/g, '')}`)} />)}
      {!!website && <ListRow icon={Globe} title={website.replace(/^https?:\/\//, '')} onPress={() => openLink(/^https?:/i.test(website) ? website : `https://${website}`)} />}
    </>
  );
}

export const DocumentLinks = ({ files }: { files: FileLink[] }) => (
  <>{files.map((d, i) => <ListRow key={i} icon={FileText} title={d.label} text={d.name} onPress={() => openLink(d.url)} />)}</>
);
