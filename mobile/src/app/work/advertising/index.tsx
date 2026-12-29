import { workScreen } from '@/components/work';
import { Workspace } from '@/features/partners/Workspace';

export default workScreen('/work/advertising', 'Advertising', () => <Workspace types={['advertiser']} name="advertising business" />);
