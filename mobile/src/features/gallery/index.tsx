import { Images } from 'lucide-react-native';
import { useState } from 'react';
import type { Media } from '@/api/work/gallery';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { Button, Empty } from '@/components/ui';
import { mediaUrl } from './logic';
import { MediaList } from './MediaList';

/** Choose pictures that are already in the gallery. With `many`, several at once; otherwise a tap chooses. */
export function GalleryPicker({ open, onClose, onPick, many }: { open: boolean; onClose: () => void; onPick: (urls: string[]) => void; many?: boolean }) {
  const [chosen, setChosen] = useState<Media[]>([]);
  const close = () => {
    setChosen([]);
    onClose();
  };
  const pick = (items: Media[]) => {
    close();
    onPick(items.map(mediaUrl));
  };
  return (
    <Sheet
      still
      open={open}
      onClose={close}
      title={many ? 'Choose pictures' : 'Choose a picture'}
      footer={many ? <Button title={chosen.length ? `Use ${chosen.length}` : 'Tap the pictures you want'} disabled={!chosen.length} onPress={() => pick(chosen)} /> : undefined}
    >
      <MediaList
        inset
        kind="image"
        chosen={many ? chosen.map((m) => m.id) : undefined}
        onPress={(item) => (many ? setChosen((now) => (now.some((m) => m.id === item.id) ? now.filter((m) => m.id !== item.id) : [...now, item])) : pick([item]))}
        header={() => <Text kind="small" color="muted">Newest first. Add new ones on the Gallery page or with a photo button.</Text>}
        empty={<Empty icon={Images} title="No pictures yet" text="Pictures you upload anywhere on TourBnT are kept here." />}
      />
    </Sheet>
  );
}
