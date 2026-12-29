import { workScreen } from '@/components/work';
import { Workspace } from '@/features/partners/Workspace';

export default workScreen('/work/restaurants', 'Restaurant', () => <Workspace types={['restaurant']} name="restaurant" />);
