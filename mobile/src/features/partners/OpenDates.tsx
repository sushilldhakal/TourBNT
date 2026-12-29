import { useQuery } from '@tanstack/react-query';
import { longDate } from '@tourbnt/shared';
import { CalendarSearch } from 'lucide-react-native';
import { useState } from 'react';
import { applyForDate, getOpenDates, type OpenDate } from '@/api/work/partners';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Card, Empty, Field, Screen } from '@/components/ui';
import { plural } from '@/lib/format';
import { FormSheet } from './FormSheet';
import { businessKey } from './keys';
import { timeRange } from './logic';
import type { TabProps } from './Workspace';

const about = (d: OpenDate) => [d.dayLabel, timeRange(d.serviceTime, d.serviceEndTime), d.unitsRequested && `${plural(d.unitsRequested, 'place')} asked${d.unitType ? `, ${d.unitType}` : ''}`].filter(Boolean).join(' · ');

/** Days on published tours that still need a business like this one, and on which it is free. */
export function OpenDatesTab({ business, head }: TabProps) {
  const query = useQuery({ queryKey: businessKey(business.id, 'open-dates'), queryFn: () => getOpenDates(business.id) });
  const [chosen, setChosen] = useState<OpenDate | null>(null);
  return (
    <Screen onRefresh={query.refetch}>
      {head}
      <QueryView query={query}>
        {(dates) => dates.length ? (
          <>
            <Text color="muted">Tour days that still need a business, on dates you are free.</Text>
            {dates.map((d) => (
              <Card key={`${d.linkId}|${d.serviceDate}`}>
                <Text kind="strong">{d.tourTitle}</Text>
                <Text>{longDate(d.serviceDate)}</Text>
                <Text kind="small" color="muted">{about(d)}</Text>
                <Button kind="soft" title="Apply for this date" onPress={() => setChosen(d)} />
              </Card>
            ))}
          </>
        ) : <Empty icon={CalendarSearch} title="No open dates now" text="When a tour still needs a business like yours on a day you are free, it shows up here." />}
      </QueryView>
      {chosen && <ApplySheet date={chosen} business={business.id} onClose={() => setChosen(null)} />}
    </Screen>
  );
}

function ApplySheet({ date, business, onClose }: { date: OpenDate; business: string; onClose: () => void }) {
  const [message, setMessage] = useState('');
  return (
    <FormSheet
      title="Apply for this date"
      onClose={onClose}
      action="Send application"
      keys={[businessKey(business, 'open-dates')]}
      onSubmit={async () => {
        await applyForDate(business, date, message);
        return ['Application sent', 'The operator chooses one business for that date.'];
      }}
    >
      <Text>{date.tourTitle}, {longDate(date.serviceDate)}</Text>
      <Field multiline label="Note for the operator (optional)" value={message} onChangeText={setMessage} />
    </FormSheet>
  );
}
