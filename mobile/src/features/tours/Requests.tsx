import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, Truck } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { answerCounter, askAgain, replaceSupplier } from '@/api/work/operations';
import { askSupplier, chooseApplication, getOpenSlots, getSupplierRequests, type OpenSlot, type SupplierRequest } from '@/api/work/tours';
import { DateField } from '@/components/form';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Card, Empty, Notice, Pill, SectionTitle, styles } from '@/components/ui';
import { useAct } from '@/components/work';
import { askLabel, counterLabel, fullDay } from '@/features/operations/logic';
import { RequestPill, requestStatus, ROLE, roleOf } from '@/features/operations/parts';
import { ReplaceSheet } from '@/features/operations/ReplaceSheet';
import { moment, today, words } from '@/lib/format';
import { space } from '@/theme';
import { KEY } from './shared';

interface Props {
  tourId: string;
  destinationId: string;
  /** The itinerary has changes that aren't saved: requests are about the saved one. */
  unsaved: boolean;
  /** The saved itinerary names another supplier now. */
  onReplaced: () => Promise<void>;
}

const CHANGES = [KEY, ['me', 'work', 'operations'], ['me', 'work', 'summary']];

function Request({ row, tourId, destinationId, onReplaced }: { row: SupplierRequest } & Omit<Props, 'unsaved'>) {
  const act = useAct(...CHANGES);
  const [date, setDate] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const run = async (name: string, work: () => Promise<unknown>, ask?: Parameters<typeof act>[1]) => {
    setBusy(name);
    await act(work, ask);
    setBusy(null);
  };
  const closed = row.status === 'declined' || row.status === 'expired';
  return (
    <Card style={{ gap: space.s }}>
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        {row.status ? <RequestPill status={row.status} /> : <Pill tone="calm" label="Not asked yet" />}
        {!!row.withdrewAfterConfirm && <Pill tone="bad" label="Cancelled after confirming" />}
      </View>
      <Text kind="strong">{row.partnerName}</Text>
      <Text kind="small" color="muted">{[roleOf(row.role).label, askLabel(row)].filter(Boolean).join(' · ')}</Text>

      {!row.status && (
        <>
          <DateField label="Date to ask for" value={date} min={today()} onChange={setDate} />
          <Button title="Send request" disabled={!date} busy={busy === 'ask'} onPress={() => run('ask', () => askSupplier(tourId, row.tourItineraryPartnerId, date!))} />
        </>
      )}
      {row.status === 'countered' && (
        <>
          <Notice tone="warn">They suggest {counterLabel(row)}</Notice>
          <View style={styles.row}>
            <Button grow title="Accept" busy={busy === 'yes'} disabled={!!busy} onPress={() => run('yes', () => answerCounter(tourId, row.id!, true))} />
            <Button grow kind="soft" title="Decline" busy={busy === 'no'} disabled={!!busy} onPress={() => run('no', () => answerCounter(tourId, row.id!, false), { title: `Decline what ${row.partnerName} suggests?`, text: 'They are told, and this date has no supplier until you ask again or replace them.', action: 'Decline' })} />
          </View>
        </>
      )}
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        {closed && <Button kind="soft" title="Ask again" busy={busy === 'again'} onPress={() => run('again', () => askAgain(tourId, row.id!))} />}
        {row.status !== 'countered' && <Button kind="soft" title="Replace" busy={busy === 'replace'} onPress={() => setReplacing(true)} />}
        {!!row.events.length && <Button kind="plain" icon={history ? ChevronUp : ChevronDown} title="History" onPress={() => setHistory(!history)} />}
      </View>
      {history && row.events.map((e) => (
        <Text key={e.id} kind="small" color="muted">{moment(e.createdAt)}: {requestStatus(e.toStatus).asked.toLowerCase()}{e.notes ? ` (${e.notes})` : ''}</Text>
      ))}
      {replacing && (
        <ReplaceSheet
          role={row.role}
          current={row.businessPartnerId}
          destinationId={destinationId}
          onClose={() => setReplacing(false)}
          onPick={(partner) => {
            setReplacing(false);
            void run('replace', async () => {
              await replaceSupplier(tourId, row.tourItineraryPartnerId, partner);
              await onReplaced();
            }, { title: `Replace ${row.partnerName} with ${partner.name}?`, text: 'This is for every date of the tour. Open requests are declined and sent to the new supplier.', action: 'Replace' });
          }}
        />
      )}
    </Card>
  );
}

function Slot({ slot, tourId }: { slot: OpenSlot; tourId: string }) {
  const act = useAct(...CHANGES);
  const [busy, setBusy] = useState<string | null>(null);
  const waiting = slot.applications.filter((a) => a.status === 'applied');
  return (
    <Card style={{ gap: space.s }}>
      <Text kind="strong">{[ROLE[slot.role].label, slot.dayLabel].filter(Boolean).join(' · ')}</Text>
      <Text kind="small" color="muted">{[slot.serviceDate && fullDay(slot.serviceDate), slot.unitsRequested && `${slot.unitsRequested} ${slot.unitType || 'units'}`].filter(Boolean).join(' · ')}</Text>
      {slot.filled && <Pill tone="good" label={`${slot.selectedPartnerName} chosen`} />}
      {!slot.serviceDate && <Text kind="small" color="muted">Businesses can apply once the tour has fixed dates or departures.</Text>}
      {!!slot.serviceDate && !waiting.length && !slot.filled && <Text kind="small" color="muted">Nobody has applied yet. You can still name a business on the day itself.</Text>}
      {waiting.map((a) => (
        <View key={a.id} style={{ gap: space.xs, paddingTop: space.s }}>
          <Text kind="strong">{a.businessName}</Text>
          <Text kind="small" color="muted">{[words(a.businessType), a.unitsOffered != null && `offers ${a.unitsOffered}`, a.message].filter(Boolean).join(' · ')}</Text>
          {!slot.filled && (
            <Button
              title={`Choose ${a.businessName}`}
              busy={busy === a.id}
              disabled={!!busy}
              onPress={async () => {
                setBusy(a.id);
                await act(() => chooseApplication(tourId, a.id));
                setBusy(null);
              }}
            />
          )}
        </View>
      ))}
    </Card>
  );
}

export function Requests({ tourId, unsaved, ...rest }: Props) {
  const requests = useQuery({ queryKey: [...KEY, 'suppliers', tourId], queryFn: () => getSupplierRequests(tourId), staleTime: 0 });
  const slots = useQuery({ queryKey: [...KEY, 'slots', tourId], queryFn: () => getOpenSlots(tourId), staleTime: 0 });
  return (
    <>
      {unsaved && <Notice tone="warn">Save the tour first to see the suppliers you changed.</Notice>}
      <QueryView query={requests}>
        {(rows) => {
          const dates = [...new Set(rows.flatMap((r) => r.serviceDate ?? []))].sort();
          const undated = rows.filter((r) => !r.serviceDate);
          const card = (r: SupplierRequest) => <Request key={r.id ?? r.tourItineraryPartnerId} row={r} tourId={tourId} {...rest} />;
          if (!rows.length && !slots.data?.length) return <Empty icon={Truck} title="No suppliers to ask yet" text="Add a business from TourBNT to a day, or leave a day open, and save the tour." />;
          return (
            <>
              {!!rows.length && <Text color="muted">A departure can be booked once every supplier on its dates has confirmed.</Text>}
              {!!undated.length && <SectionTitle title="Not asked yet" />}
              {undated.map(card)}
              {dates.map((date) => {
                const mine = rows.filter((r) => r.serviceDate === date);
                const open = mine.filter((r) => r.status !== 'confirmed');
                return (
                  <View key={date} style={{ gap: space.m }}>
                    <SectionTitle title={fullDay(date)} />
                    <Notice tone={open.length ? 'warn' : 'good'}>
                      {open.length ? `Not ready: ${open.map((r) => `${r.partnerName} (${requestStatus(r.status!).asked.toLowerCase()})`).join(', ')}` : 'Everyone has confirmed.'}
                    </Notice>
                    {mine.map(card)}
                  </View>
                );
              })}
            </>
          );
        }}
      </QueryView>
      {!!slots.error && <Notice tone="bad">{slots.error.message}</Notice>}
      {!!slots.data?.length && (
        <>
          <SectionTitle title="Open for applications" />
          <Text color="muted">These days were left open. Businesses who are free apply, and you choose one for each date.</Text>
          {slots.data.map((s) => <Slot key={`${s.linkId}-${s.serviceDate}`} slot={s} tourId={tourId} />)}
        </>
      )}
    </>
  );
}
