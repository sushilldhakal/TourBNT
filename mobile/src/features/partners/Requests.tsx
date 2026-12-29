import { useQuery } from '@tanstack/react-query';
import { longDate } from '@tourbnt/shared';
import { Check, Clock, Inbox, PauseCircle, Repeat2, X } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import { type Answer, type AnswerDetails, answerRequest, getAvailable, getCapacity, getRequests, getUnits, type RequestStatus, type SupplierRequest, withdraw } from '@/api/work/partners';
import { DateField, Filters, NumberField, TimeField } from '@/components/form';
import { PagedList } from '@/components/PagedList';
import { Text } from '@/components/Text';
import { Button, Card, Empty, Field, Notice, styles } from '@/components/ui';
import { StatusPill } from '@/components/work';
import type { BusinessType } from '@/lib/access';
import { day, moment, plural, today } from '@/lib/format';
import { space, useTheme } from '@/theme';
import { FormSheet } from './FormSheet';
import { businessKey, MINE, SUMMARY } from './keys';
import { asked, askedUnits, byDeadline, dueAt, isFullExplanation, isSoon, timeRange, until } from './logic';
import { EXPLAIN_HINT } from './Withdrawal';
import type { TabProps } from './Workspace';

const STATUSES: { value: RequestStatus; label: string; pill: string; empty: string; text: string }[] = [
  { value: 'pending', label: 'To answer', pill: 'Needs an answer', empty: 'Nothing to answer', text: 'New requests from tour operators show up here.' },
  { value: 'held', label: 'On hold', pill: 'On hold', empty: 'Nothing on hold', text: 'A hold keeps the places free for 48 hours while you decide.' },
  { value: 'countered', label: 'Counter-offers', pill: 'With the operator', empty: 'No counter-offers open', text: 'Changes you suggested wait here for the operator.' },
  { value: 'confirmed', label: 'Confirmed', pill: 'Confirmed', empty: 'Nothing confirmed yet', text: 'The deals you accepted are listed here.' },
  { value: 'declined', label: 'Declined', pill: 'Declined', empty: 'Nothing declined', text: '' },
  { value: 'expired', label: 'Expired', pill: 'Expired', empty: 'Nothing expired', text: 'Requests nobody answered in time end up here.' },
];

type Task = { request: SupplierRequest; action: Answer | 'withdraw' };

export function RequestsTab({ business, head }: TabProps) {
  const [status, setStatus] = useState<RequestStatus>('pending');
  const [task, setTask] = useState<Task | null>(null);
  const units = useQuery({ queryKey: businessKey(business.id, 'units'), queryFn: () => getUnits(business.id), enabled: business.type !== 'guide' });
  const capacity = useQuery({ queryKey: businessKey(business.id, 'capacity'), queryFn: () => getCapacity(business.id) });
  const meta = STATUSES.find((s) => s.value === status)!;
  const unit = capacity.data?.unitLabel || 'place';
  // What runs out first must be on top, but the API sorts by date: read these short lists in big pages and sort here.
  const urgent = status === 'pending' || status === 'held';
  return (
    <>
      <PagedList
        queryKey={businessKey(business.id, 'requests', status)}
        load={async (page, signal) => {
          const found = await getRequests(business.id, status, page, urgent ? 100 : 20, signal);
          return urgent ? { ...found, items: byDeadline(found.items) } : found;
        }}
        header={() => (
          <View style={{ gap: space.l, paddingBottom: space.l }}>
            {head}
            <Filters options={STATUSES} value={status} onChange={setStatus} />
          </View>
        )}
        empty={<Empty icon={Inbox} title={meta.empty} text={meta.text} />}
        gap={space.m}
        render={(r) => (
          <RequestCard request={r} business={business.id} type={business.type} unit={unit} room={units.data?.find((u) => u.id === r.unitTypeId)?.name} onAct={(action) => setTask({ request: r, action })} />
        )}
      />
      {task && <AnswerSheet key={`${task.request.id}-${task.action}`} {...task} business={business.id} type={business.type} unit={unit} onClose={() => setTask(null)} />}
    </>
  );
}

const Grow = ({ children }: { children: ReactNode }) => <View style={{ flexGrow: 1, flexBasis: '40%' }}>{children}</View>;

function RequestCard({ request: r, business, type, unit, room, onAct }: {
  request: SupplierRequest; business: string; type: BusinessType; unit: string; room?: string; onAct: (action: Task['action']) => void;
}) {
  const theme = useTheme();
  const due = dueAt(r);
  const urgent = !!due && isSoon(due);
  const offer = [r.counterUnits != null && plural(r.counterUnits, unit), r.counterDate && day(r.counterDate), r.counterTime].filter(Boolean).join(', ');
  return (
    <Card>
      <View style={[styles.row, { alignItems: 'flex-start' }]}>
        <Text kind="strong" style={{ flex: 1 }}>{r.tour.title}</Text>
        {r.status !== 'pending' && <StatusPill status={r.status} label={STATUSES.find((s) => s.value === r.status)?.pill} />}
      </View>
      <View>
        <Text>{longDate(r.serviceDate.slice(0, 10))}{r.serviceTime ? `, ${timeRange(r.serviceTime, r.serviceEndTime)}` : ''}</Text>
        <Text>{[asked(type, unit, r), room].filter(Boolean).join(' · ')}</Text>
      </View>
      {due && (
        <View style={styles.row}>
          <Clock size={16} color={urgent ? theme.danger : theme.warn} />
          <Text kind="label" color={urgent ? 'danger' : 'warn'} style={{ flex: 1 }}>
            {r.status === 'pending' ? `Answer ${until(due)}, by ${moment(due)}` : `The hold ends ${until(due)}, ${moment(due)}`}
          </Text>
        </View>
      )}
      {r.status === 'pending' && <FreeOnDay business={business} request={r} unit={unit} guide={type === 'guide'} />}
      {r.status === 'held' && <Text kind="small" color="muted">You are holding {r.capacityConfirmed ?? 0} for this day.</Text>}
      {r.status === 'countered' && <Text kind="small" color="muted">{offer ? `You offered: ${offer}. ` : ''}The operator has to accept or decline it.</Text>}
      {!!r.counterNotes && r.status === 'countered' && <Text kind="small" color="muted">Your note: {r.counterNotes}</Text>}
      {r.status === 'confirmed' && <Text kind="small" color="muted">You committed {plural(r.capacityConfirmed ?? 0, type === 'guide' ? 'place' : unit)} for this day.</Text>}
      {r.status === 'expired' && <Text kind="small" color="muted">Nobody answered this in time.</Text>}
      {!!r.responseNotes && <Text kind="small" color="muted">Your note: {r.responseNotes}</Text>}

      {(r.status === 'pending' || r.status === 'held') && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s, marginTop: space.xs }}>
          <Grow><Button icon={Check} title="Confirm" onPress={() => onAct('confirm')} /></Grow>
          {r.status === 'pending' && <Grow><Button kind="soft" icon={PauseCircle} title="Hold" onPress={() => onAct('hold')} /></Grow>}
          {r.status === 'pending' && <Grow><Button kind="soft" icon={Repeat2} title="Change" onPress={() => onAct('counter')} /></Grow>}
          <Grow><Button kind="danger" icon={X} title="Decline" onPress={() => onAct('decline')} /></Grow>
        </View>
      )}
      {r.status === 'confirmed' && <Button kind="danger" title="Cancel this deal" onPress={() => onAct('withdraw')} />}
    </Card>
  );
}

function FreeOnDay({ business, request: r, unit, guide }: { business: string; request: SupplierRequest; unit: string; guide: boolean }) {
  const { data } = useQuery({
    queryKey: businessKey(business, 'free', r.serviceDate, r.unitTypeId),
    queryFn: () => getAvailable(business, r.serviceDate.slice(0, 10), r.unitTypeId),
    // A guide is free or not at a time of day; the count per day says nothing.
    enabled: !guide,
  });
  if (data === undefined) return null;
  const short = data < r.unitsRequested;
  return <Text kind="small" color={short ? 'danger' : 'muted'}>{data > 0 ? `You have ${plural(data, unit)} free that day${short ? ', less than asked' : ''}.` : 'You have nothing free that day.'}</Text>;
}

const TITLES: Record<Task['action'], string> = {
  confirm: 'Confirm this request', hold: 'Hold for 48 hours', counter: 'Suggest a change', decline: 'Decline this request', withdraw: 'Cancel an approved deal',
};
const SENT: Record<Answer, string> = { confirm: 'Confirm', hold: 'Hold', counter: 'Send to the operator', decline: 'Decline' };

function AnswerSheet({ request: r, action, business, type, unit, onClose }: Task & { business: string; type: BusinessType; unit: string; onClose: () => void }) {
  const [units, setUnits] = useState<number | null>(action === 'counter' ? null : r.status === 'held' ? r.capacityConfirmed ?? null : askedUnits(type, r));
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const label = type === 'guide' ? 'Places you commit' : `Number of ${unit}s`;
  const ready = action === 'decline' ? true
    : action === 'withdraw' ? notes.trim() !== ''
    : action === 'counter' ? units !== null || !!date || !!time
    : units !== null;

  const submit = async () => {
    if (action === 'withdraw') {
      const result = await withdraw(business, r.id, notes.trim());
      return [result.accountPending ? 'Your account needs approval again' : 'The deal is cancelled', result.warning] as const;
    }
    const details: AnswerDetails = action === 'counter'
      ? { counterUnits: units ?? undefined, counterDate: date ?? undefined, counterTime: time ?? undefined }
      : action === 'decline' ? {} : { units: units ?? 0 };
    await answerRequest(business, r.id, action, { ...details, notes: notes.trim() || undefined });
  };

  return (
    <FormSheet
      title={TITLES[action]}
      onClose={onClose}
      action={action === 'withdraw' ? 'Cancel the deal' : SENT[action]}
      danger={action === 'decline' || action === 'withdraw'}
      ready={ready}
      // Answering changes the day's free capacity, the counts on the first screen and maybe the approval.
      keys={[businessKey(business), SUMMARY, MINE]}
      onSubmit={submit}
    >
      <View>
        <Text kind="strong">{r.tour.title}</Text>
        <Text color="muted">{[day(r.serviceDate), timeRange(r.serviceTime, r.serviceEndTime), asked(type, unit, r)].filter(Boolean).join(' · ')}</Text>
      </View>
      {(action === 'confirm' || action === 'hold') && <NumberField whole label={label} value={units} onChange={setUnits} />}
      {action === 'counter' && (
        <>
          <Text>Fill in only what should be different.</Text>
          <NumberField whole label={label} value={units} onChange={setUnits} />
          <DateField clearable label="Another day" value={date} min={today()} onChange={setDate} />
          <TimeField clearable label="Another time" value={time} onChange={setTime} />
        </>
      )}
      {action === 'withdraw' ? (
        <>
          <Notice tone="warn">You already approved this. Without a full explanation your account goes back to waiting for approval.</Notice>
          <Field multiline label="Why are you cancelling?" value={notes} onChangeText={setNotes} hint={EXPLAIN_HINT} error={notes.trim() && !isFullExplanation(notes) ? 'This is too short to keep your account approved.' : null} />
        </>
      ) : action !== 'hold' && action !== 'confirm' ? (
        <Field multiline label={action === 'decline' ? 'Reason (optional)' : 'Note (optional)'} value={notes} onChangeText={setNotes} placeholder={action === 'counter' ? 'For example: 6 deluxe and 4 standard rooms' : undefined} />
      ) : null}
    </FormSheet>
  );
}
