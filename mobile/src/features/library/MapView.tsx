import { Image } from 'expo-image';
import { MapPin, Minus, Plus } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Platform, Pressable, View, type ViewProps } from 'react-native';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { Button, styles } from '@/components/ui';
import { radius, space, TOUCH, useTheme } from '@/theme';
import { tilesFor, toPlace, toWorld } from './logic';

interface Spot {
  latitude: number;
  longitude: number;
}
const NEPAL: Spot = { latitude: 28.2, longitude: 84.1 };
// OpenStreetMap asks apps to say who they are; a browser does that by itself.
const HEADERS = Platform.OS === 'web' ? undefined : { 'User-Agent': 'TourBNT-app/1.0 (+https://tourbnt.com)' };

/** A small OpenStreetMap with one pin. With `onPick` a tap moves the pin and a finger moves the map. */
export function MapView({ latitude, longitude, onPick, height = 200 }: { latitude?: number | null; longitude?: number | null; onPick?: (spot: Spot) => void; height?: number }) {
  const theme = useTheme();
  const pin = latitude != null && longitude != null ? { latitude, longitude } : null;
  const [view, setView] = useState({ ...(pin ?? NEPAL), zoom: pin ? 11 : 6 });
  const [width, setWidth] = useState(0);
  const middle = toWorld(view.latitude, view.longitude, view.zoom);
  const start = useRef({ x: 0, y: 0, middle });
  const responder: ViewProps = {
    onStartShouldSetResponder: () => !!onPick,
    onResponderTerminationRequest: () => false,
    onResponderGrant: ({ nativeEvent: e }) => { start.current = { x: e.pageX, y: e.pageY, middle }; },
    onResponderMove: ({ nativeEvent: e }) => {
      const from = start.current;
      setView((v) => ({ ...toPlace(from.middle.x - e.pageX + from.x, from.middle.y - e.pageY + from.y, v.zoom), zoom: v.zoom }));
    },
    onResponderRelease: ({ nativeEvent: e }) => {
      if (Math.hypot(e.pageX - start.current.x, e.pageY - start.current.y) < 6) onPick?.(toPlace(middle.x - width / 2 + e.locationX, middle.y - height / 2 + e.locationY, view.zoom));
    },
  };
  const zoom = (by: number) => setView((v) => ({ ...v, zoom: Math.max(2, Math.min(18, v.zoom + by)) }));
  const at = pin && toWorld(pin.latitude, pin.longitude, view.zoom);
  return (
    <View>
      <View
        accessibilityRole="image"
        accessibilityLabel={pin ? `Map with a pin at ${pin.latitude}, ${pin.longitude}` : 'Map without a pin'}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{ height, borderRadius: radius.m, overflow: 'hidden', backgroundColor: theme.sunken }}
      >
        {width > 0 && tilesFor(middle, view.zoom, width, height).map((t) => (
          <Image key={t.key} source={{ uri: t.url, headers: HEADERS }} style={{ position: 'absolute', left: t.left, top: t.top, width: 256, height: 256 }} />
        ))}
        {at && <View pointerEvents="none" style={{ position: 'absolute', left: width / 2 + at.x - middle.x - 18, top: height / 2 + at.y - middle.y - 34 }}><MapPin size={36} color="#ffffff" fill={theme.primary} /></View>}
        <View {...responder} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, ...({ touchAction: onPick ? 'none' : 'auto' } as object) }} />
        <View style={{ position: 'absolute', right: space.s, top: space.s, gap: space.xs }}>
          {([[1, Plus, 'Zoom in'], [-1, Minus, 'Zoom out']] as const).map(([by, Icon, label]) => (
            <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} onPress={() => zoom(by)} style={{ width: TOUCH, height: TOUCH, borderRadius: radius.s, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface, alignItems: 'center', justifyContent: 'center' }}>
              <Icon size={20} color={theme.ink} />
            </Pressable>
          ))}
        </View>
      </View>
      <Text kind="small" color="muted">© OpenStreetMap contributors</Text>
    </View>
  );
}

export function MapField({ latitude, longitude, onChange }: { latitude: number | null; longitude: number | null; onChange: (spot: Spot) => void }) {
  const [open, setOpen] = useState(false);
  const pinned = latitude != null && longitude != null;
  return (
    <View style={{ gap: space.s }}>
      <Text kind="label">Place on the map</Text>
      {pinned && <MapView key={`${latitude},${longitude}`} latitude={latitude} longitude={longitude} height={150} />}
      <View style={styles.row}><Button kind="soft" icon={MapPin} title={pinned ? 'Move the pin' : 'Put a pin on the map'} onPress={() => setOpen(true)} /></View>
      <Sheet still open={open} onClose={() => setOpen(false)} title="Tap where it is" footer={<Button title="Done" onPress={() => setOpen(false)} />}>
        <MapView latitude={latitude} longitude={longitude} onPick={onChange} height={380} />
      </Sheet>
    </View>
  );
}
