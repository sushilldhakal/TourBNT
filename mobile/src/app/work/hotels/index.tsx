import { workScreen } from '@/components/work';
import { Workspace } from '@/features/partners/Workspace';

export default workScreen('/work/hotels', 'Hotel', () => <Workspace types={['hotel', 'guesthouse']} name="hotel or guesthouse" />);
