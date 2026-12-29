import { router } from 'expo-router';
import type { LucideIcon } from 'lucide-react-native';
import { Empty } from './ui';

export const SignInFirst = ({ icon, title, text }: { icon: LucideIcon; title: string; text: string }) => (
  <Empty icon={icon} title={title} text={text} action="Sign in" onAction={() => router.push('/login')} />
);
