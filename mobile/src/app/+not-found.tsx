import { router } from 'expo-router';
import { Compass } from 'lucide-react-native';
import { Empty, Screen } from '@/components/ui';

export default function NotFound() {
  return <Screen><Empty icon={Compass} title="This page isn't here" text="It may have moved." action="Go to the start" onAction={() => router.replace('/')} /></Screen>;
}
