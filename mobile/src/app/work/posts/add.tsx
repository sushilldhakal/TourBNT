import { type Href, router } from 'expo-router';
import { workScreen } from '@/components/work';
import { PostForm } from '@/features/posts/PostForm';

const AddPost = () => <PostForm onSaved={(id) => router.replace(`/work/posts/edit/${id}` as Href)} />;

export default workScreen('/work/posts', 'New story', AddPost);
