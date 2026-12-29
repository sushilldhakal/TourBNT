import { Check, EyeOff, Heart, Reply, Share2, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { deleteComments, likeComment, replyTo, showComment, type WorkComment } from '@/api/work/posts';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { Button, Field, Pill, styles } from '@/components/ui';
import { type Action, More, useAct } from '@/components/work';
import { Avatar } from '@/features/users/PersonRow';
import { SITE_URL } from '@/lib/config';
import { ago, count, plural } from '@/lib/format';
import { space, TOUCH, useTheme } from '@/theme';

/** One comment with what a moderator can do. `about` is the story it belongs to, `onChoose` ticks it instead. */
export function CommentItem({ comment: c, about, onAbout, reply, chosen, onChoose, nested }: {
  comment: WorkComment; about?: string; onAbout?: () => void; reply?: string; chosen?: boolean; onChoose?: () => void; nested?: boolean;
}) {
  const theme = useTheme();
  const act = useAct(['me', 'work', 'posts'], ['post']);
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const name = c.user?.name ?? 'Reader';
  const replies = c.replies ?? [];
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    const ok = await act(work);
    setBusy(false);
    return ok;
  };
  const link = c.post?.id ?? c.postId;
  const actions: Action[] = [
    ...(c.approve ? [{ title: 'Hide from readers', icon: EyeOff, onPress: () => void run(() => showComment(c.id, false)) }] : []),
    ...(link ? [{ title: 'Share', icon: Share2, onPress: () => void Share.share({ message: `${c.text}\n${SITE_URL}/blog/${link}` }).catch(() => {}) }] : []),
    {
      title: 'Delete',
      icon: Trash2,
      danger: true,
      onPress: () => void act(() => deleteComments([c.id]), { title: 'Delete this comment?', text: replies.length ? `Its ${plural(replies.length, 'reply', 'replies')} ${replies.length === 1 ? 'goes' : 'go'} too. This can't be undone.` : "This can't be undone.", action: 'Delete' }),
    },
  ];
  const small = (label: string, Icon: typeof Heart, onPress: () => void, shown = label) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy} onPress={onPress} style={[styles.row, { gap: space.xs, minHeight: TOUCH, paddingRight: space.m, opacity: busy ? 0.5 : 1 }]}>
      <Icon size={18} color={theme.primary} />
      <Text kind="label" color="primary">{shown}</Text>
    </Pressable>
  );
  const body = (
    <View
      style={[
        { paddingVertical: space.m, borderBottomWidth: nested ? 0 : 1, borderColor: theme.line },
        nested && { borderLeftWidth: 3, paddingLeft: space.m, marginLeft: space.s, paddingVertical: space.xs, marginTop: space.s },
        chosen && { backgroundColor: theme.primarySoft, marginHorizontal: -space.l, paddingHorizontal: space.l },
      ]}
    >
      <View style={[styles.row, { gap: space.m }]}>
        <Avatar size={nested ? 30 : 38} name={name} image={c.user?.avatar} />
        <View style={{ flex: 1 }}>
          <Text kind="strong" numberOfLines={1}>{name}</Text>
          <Text kind="small" color="muted">{ago(c.createdAt)}{c.views ? ` · ${plural(c.views, 'view')}` : ''}</Text>
        </View>
        {!c.approve && <Pill tone="warn" label="Waiting" />}
        {!onChoose && <More title={`Comment by ${name}`} actions={actions} />}
      </View>
      <Text style={{ marginTop: space.xs }}>{c.text}</Text>
      {!!about && (
        <Pressable accessibilityRole="link" disabled={!onAbout || !!onChoose} hitSlop={8} onPress={onAbout} style={{ minHeight: 32, justifyContent: 'center' }}>
          <Text kind="small" color="muted" numberOfLines={1}>{c.parentId ? 'Reply on ' : 'On '}<Text kind="small" color="primary">{about}</Text></Text>
        </Pressable>
      )}
      {!onChoose && (
        <View style={[styles.row, { flexWrap: 'wrap' }]}>
          {!c.approve && small('Approve', Check, () => void run(() => showComment(c.id, true)))}
          {small('Reply', Reply, () => setReplying(true))}
          {small(`Like, ${plural(c.likes, 'like')}`, Heart, () => void run(() => likeComment(c.id)), count(c.likes))}
        </View>
      )}
      {nested ? null : about ? null : replies.map((r) => <CommentItem key={r.id} nested comment={{ ...r, postId: r.postId ?? c.postId }} reply={reply} />)}
      <Sheet
        open={replying}
        onClose={() => setReplying(false)}
        title={`Reply to ${name}`}
        footer={
          <Button
            title="Send reply"
            busy={busy}
            disabled={!text.trim()}
            onPress={async () => {
              // Replies wait for approval like any comment. This person is the one who approves, so theirs shows at once.
              if (await run(async () => showComment((await replyTo(c.id, text.trim())).id, true))) {
                setReplying(false);
                setText('');
              }
            }}
          />
        }
      >
        <Text color="muted">{c.text}</Text>
        <Field label="Your reply" value={text} onChangeText={setText} multiline maxLength={2000} autoFocus hint={reply ?? 'Readers see it at once.'} />
      </Sheet>
    </View>
  );
  // A button around the buttons would hide them from screen readers, so only while choosing.
  return onChoose ? <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: !!chosen }} accessibilityLabel={`${name}: ${c.text}`} onPress={onChoose}>{body}</Pressable> : body;
}
