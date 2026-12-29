import { workScreen } from '@/components/work';
import { Workspace } from '@/features/partners/Workspace';

export default workScreen('/work/logistics', 'Transport', () => <Workspace types={['transport']} name="transport business" />);
