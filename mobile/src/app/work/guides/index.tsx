import { workScreen } from '@/components/work';
import { Workspace } from '@/features/partners/Workspace';

export default workScreen('/work/guides', 'Guide', () => <Workspace types={['guide']} name="guide listing" />);
