import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Images } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { type PostInput, type PostStatus, savePost, type WorkPost } from '@/api/work/posts';
import { DocEditor } from '@/components/DocEditor';
import { PhotoField, Select, Toggle } from '@/components/form';
import { Button, Field, Notice, Screen } from '@/components/ui';
import { GalleryPicker } from '@/features/gallery';
import { TagsField } from '@/features/gallery/TagsField';
import { isBlank, openDoc } from '@/lib/docEdit';

const STATUSES: { value: PostStatus; label: string; text: string }[] = [
  { value: 'Draft', label: 'Draft', text: 'Only you and admins see it.' },
  { value: 'Published', label: 'Published', text: 'Everyone can read it.' },
  { value: 'Archived', label: 'Archived', text: 'Taken off the site but kept here.' },
];

/** One form for a new story and an existing one. `children` come under it. */
export function PostForm({ post, onSaved, top, children }: { post?: WorkPost; onSaved?: (id: string) => void; top?: ReactNode; children?: ReactNode }) {
  const client = useQueryClient();
  const [form, setForm] = useState<PostInput>({
    title: post?.title ?? '',
    content: post?.content ?? '',
    status: post?.status ?? 'Draft',
    image: post?.image ?? '',
    tags: post?.tags ?? [],
    enableComments: post?.enableComments ?? true,
  });
  const [saved, setSaved] = useState(form);
  const [picking, setPicking] = useState(false);
  const [checked, setChecked] = useState(false);
  const change = (part: Partial<PostInput>) => setForm((f) => ({ ...f, ...part }));
  const changed = JSON.stringify(form) !== JSON.stringify(saved);

  const length = form.title.trim().length;
  const errors = {
    title: length < 2 ? 'Give your story a title.' : length > 200 ? 'Keep the title under 200 characters.' : null,
    content: isBlank(openDoc(form.content)) ? 'Write something first.' : null,
  };
  const save = useMutation({
    mutationFn: () => savePost(post?.id ?? null, { ...form, title: form.title.trim() }),
    onSuccess: async (id) => {
      setSaved(form);
      setChecked(false);
      await Promise.all([['me', 'work', 'posts'], ['posts'], ['post', id], ['home']].map((queryKey) => client.invalidateQueries({ queryKey })));
      onSaved?.(id);
    },
  });
  return (
    <Screen
      footer={
        <>
          {checked && (errors.title || errors.content) && <Notice tone="bad">{errors.title ?? errors.content}</Notice>}
          {save.isError && <Notice tone="bad">{save.error.message}</Notice>}
          {save.isSuccess && !changed && <Notice tone="good">{form.status === 'Published' ? 'Saved. Readers see this version.' : 'Saved.'}</Notice>}
          <Button
            title={post ? 'Save changes' : form.status === 'Published' ? 'Publish story' : 'Save story'}
            disabled={!!post && !changed}
            busy={save.isPending}
            onPress={() => {
              setChecked(true);
              if (!errors.title && !errors.content) save.mutate();
            }}
          />
        </>
      }
    >
      {top}
      <Field label="Title" value={form.title} onChangeText={(title) => change({ title })} error={checked ? errors.title : null} />
      <DocEditor label="Story" value={form.content} onChange={(content) => change({ content })} placeholder="Tell your story" />
      <PhotoField label="Cover picture" value={form.image} onChange={(image) => change({ image: image ?? '' })}>
        <Button kind="plain" icon={Images} title="From gallery" onPress={() => setPicking(true)} />
      </PhotoField>
      <TagsField value={form.tags} onChange={(tags) => change({ tags })} />
      <Select label="Status" options={STATUSES} value={form.status} onChange={(status) => change({ status })} hint={STATUSES.find((s) => s.value === form.status)?.text} />
      <Toggle label="Comments" text="Readers can write under this story. You approve each comment first." value={form.enableComments} onChange={(enableComments) => change({ enableComments })} />
      {children}
      <GalleryPicker open={picking} onClose={() => setPicking(false)} onPick={([image]) => change({ image })} />
    </Screen>
  );
}
