import { localIsoDate, type Tour } from '@tourbnt/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { CalendarX, Minus, Plus } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Api from '@/api';
import type { BookingInput, PaymentType, Quote, QuoteInput } from '@/api/types';
import { Calendar } from '@/components/Calendar';
import { Facts } from '@/components/Facts';
import { PrayerFlags } from '@/components/PrayerFlags';
import { QueryView } from '@/components/QueryView';
import { Text } from '@/components/Text';
import { Button, Card, Empty, Field, Loading, Notice, Screen, styles } from '@/components/ui';
import { getSchedule, tripFrom } from '@/lib/departures';
import { dayRange, isEmail, money, people, plural } from '@/lib/format';
import { adultOptions, defaultOption, paymentChoices } from '@/lib/pricing';
import { rememberGuestTrip } from '@/store/guestTrips';
import { useSession } from '@/store/session';
import { radius, space, TOUCH, useTheme } from '@/theme';

const STEPS = ['When do you want to go?', 'Who is coming?', 'How can the operator reach you?', 'How would you like to pay?', 'Check and book'];

function Stepper({ label, hint, value, min, max, onChange }: { label: string; hint?: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const theme = useTheme();
  const button = (by: 1 | -1) => {
    const off = by < 0 ? value <= min : value >= max;
    const Icon = by < 0 ? Minus : Plus;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={by < 0 ? `One fewer: ${label}` : `One more: ${label}`}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => onChange(value + by)}
        style={{ width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.primarySoft, opacity: off ? 0.35 : 1 }}
      >
        <Icon size={20} color={theme.ink} />
      </Pressable>
    );
  };
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text kind="strong">{label}</Text>
        {hint && <Text kind="small" color="muted">{hint}</Text>}
      </View>
      {button(-1)}
      <Text kind="heading" center style={{ minWidth: 36 }} accessibilityLiveRegion="polite">{value}</Text>
      {button(1)}
    </View>
  );
}

function Option({ title, text, end, on, onPress }: { title: string; text?: string; end?: ReactNode; on: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.l, borderRadius: radius.m, borderWidth: 2, borderColor: on ? theme.primary : theme.line, backgroundColor: theme.surface }}
    >
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? theme.primary : theme.muted, alignItems: 'center', justifyContent: 'center' }}>
        {on && <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: theme.primary }} />}
      </View>
      <View style={{ flex: 1 }}>
        <Text kind="strong">{title}</Text>
        {!!text && <Text kind="small" color="muted">{text}</Text>}
      </View>
      {end}
    </Pressable>
  );
}

/** The quote's adult and child prices are for all of them together, or for the whole group. */
function quoteRows(quote: Quote, adults: number, children: number, perGroup: boolean): [string, string][] {
  if (perGroup) return [['Your group', money(quote.adultPrice + quote.childPrice, quote.currency)]];
  const rows: [string, string][] = [[plural(adults, 'adult'), money(quote.adultPrice, quote.currency)]];
  if (children) rows.push([plural(children, 'child', 'children'), money(quote.childPrice, quote.currency)]);
  return rows;
}

function BookingForm({ tour }: { tour: Tour }) {
  const client = useQueryClient();
  const { user } = useSession();
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const options = adultOptions(tour);
  const [optionId, setOptionId] = useState(defaultOption(options)?.id);
  const [adults, setAdults] = useState(Math.max(1, tour.minSize ?? 1));
  const [children, setChildren] = useState(0);
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [requests, setRequests] = useState('');
  const choices = paymentChoices(tour);
  const [payment, setPayment] = useState<PaymentType>(choices[0]?.value ?? 'full_payment');
  const [code, setCode] = useState('');
  const [promo, setPromo] = useState<string>();
  const [showErrors, setShowErrors] = useState(false);

  // The phone's back button, the header arrow and the back swipe all go one step back first.
  usePreventRemove(step > 0 && !done, () => setStep((s) => s - 1));

  const schedule = getSchedule(tour.tourDates, localIsoDate());
  const input: QuoteInput = { tourId: tour.id, participants: { adults, children }, paymentType: payment, pricingOptionId: optionId, promoCode: promo };
  const quote = useQuery({ queryKey: ['quote', input], queryFn: () => Api.quoteBooking(input), placeholderData: (before) => before, staleTime: 30_000, gcTime: 60_000 });
  const places = useQuery({ queryKey: ['availability', tour.id, date], queryFn: () => Api.getAvailability(tour.id, date!), enabled: !!date, staleTime: 15_000, gcTime: 60_000 });

  const tryCode = useMutation({
    mutationFn: async () => {
      const promoCode = code.trim().toUpperCase();
      await Api.quoteBooking({ ...input, promoCode });
      return promoCode;
    },
    onSuccess: (good) => {
      setPromo(good);
      setCode('');
    },
  });

  const book = useMutation({
    mutationFn: () => {
      const body: BookingInput = {
        ...input,
        departureDate: date!,
        contactInfo: { fullName: name.trim(), email: email.trim(), phone: phone.trim() },
        specialRequests: requests.trim() || undefined,
      };
      return Api.createBooking(body);
    },
    onSuccess: async (booking) => {
      if (user) void client.invalidateQueries({ queryKey: ['me', 'bookings'] });
      else {
        await rememberGuestTrip({ reference: booking.bookingReference, email: email.trim(), tourTitle: tour.title, departureDate: date! });
        void client.invalidateQueries({ queryKey: ['guestTrips'] });
      }
      setDone(true);
    },
  });

  if (schedule.kind === 'departures' && !schedule.trips.length) {
    return <Screen><Empty icon={CalendarX} title="No dates to book" text="Ask the operator when the next trip leaves." action="Ask the operator" onAction={() => router.replace({ pathname: '/contact', params: { tourId: tour.id, tourTitle: tour.title } })} /></Screen>;
  }

  const trip = date ? tripFrom(schedule, date) : null;

  if (done && book.data) {
    const booking = book.data;
    return (
      <Screen footer={
        <Button
          title={user ? 'See your trip' : 'See your booking'}
          onPress={() => {
            router.dismissTo('/trips');
            if (user) router.push(`/booking/${booking.id}`);
            else router.push({ pathname: '/guest-booking', params: { reference: booking.bookingReference, email: email.trim() } });
          }}
        />
      }>
        <PrayerFlags count={5} height={64} label="All five steps done" />
        <Text kind="title">Your places are requested</Text>
        <Text>{tour.title}, {trip && dayRange(trip.start, trip.end)}. The operator will contact you to confirm and arrange payment. Nothing has been charged.</Text>
        <Card>
          <Text kind="small" color="muted">Booking reference</Text>
          <Text kind="title" selectable>{booking.bookingReference}</Text>
          {!user && <Text kind="small" color="muted">Keep this. With it and {email.trim()} you can open the booking on any phone.</Text>}
        </Card>
      </Screen>
    );
  }

  const free = places.data?.available ? places.data.remainingCapacity : undefined;
  const max = Math.min(free ?? 99, tour.maxSize || 99, 99);
  const nameError = name.trim().length < 2 ? 'Enter your full name' : null;
  const emailError = isEmail(email) ? null : 'Enter an email like name@example.com';
  const phoneError = phone.replace(/\D/g, '').length < 7 ? 'Enter a phone number with the area or country code' : null;
  const tooMany = free !== undefined && adults + children > free;

  const blocked = [
    !date || !places.data?.available,
    quote.isError || !quote.data || quote.isPlaceholderData || tooMany,
    false,
    quote.isError || !quote.data || quote.isPlaceholderData,
    quote.isError || !quote.data || quote.isPlaceholderData || tooMany,
  ][step];

  const forward = () => {
    if (step === 2 && (nameError || emailError || phoneError)) return setShowErrors(true);
    if (step < 4) return setStep(step + 1);
    book.mutate();
  };

  return (
    <Screen
      key={step}
      footer={
        <>
          {step > 0 && quote.data && !quote.isError && (
            <View style={styles.row}>
              <Text style={{ flex: 1 }} color="muted">Total for {people({ adults, children })}</Text>
              <Text kind="heading" style={{ opacity: quote.isPlaceholderData ? 0.4 : 1 }}>{money(quote.data.totalPrice, quote.data.currency)}</Text>
            </View>
          )}
          <View style={styles.row}>
            {step > 0 && <Button kind="soft" title="Back" disabled={book.isPending} onPress={() => setStep(step - 1)} />}
            <Button grow title={step < 4 ? 'Continue' : 'Book now'} disabled={blocked} busy={book.isPending} onPress={forward} />
          </View>
        </>
      }
    >
      <View style={{ gap: space.s }}>
        <PrayerFlags count={5} raised={step} height={48} label={`Step ${step + 1} of 5`} />
        <Text kind="small" color="muted" numberOfLines={1}>{tour.title}</Text>
        <Text kind="title">{STEPS[step]}</Text>
      </View>

      {step === 0 && (
        <>
          <Card><Calendar schedule={schedule} value={date} onChange={setDate} /></Card>
          {trip && <Text kind="strong">{dayRange(trip.start, trip.end)}</Text>}
          {date && places.isPending && <Text color="muted">Checking free places…</Text>}
          {places.isError && <Notice tone="bad">{places.error.message}</Notice>}
          {places.data && (places.data.available
            ? <Notice tone="good">{places.data.remainingCapacity < 20 ? `${plural(places.data.remainingCapacity, 'place')} left on this date.` : 'There are free places on this date.'}</Notice>
            : <Notice tone="warn">{places.data.reason === 'logistics_pending' ? 'The operator is still arranging this date. Pick another day, or ask them about it.' : 'This date is full. Pick another day.'}</Notice>)}
          {places.data?.available === false && <Button kind="soft" title="Ask the operator" onPress={() => router.push({ pathname: '/contact', params: { tourId: tour.id, tourTitle: tour.title } })} />}
        </>
      )}

      {step === 1 && (
        <>
          <Card style={{ gap: space.l }}>
            <Stepper label="Adults" value={adults} min={1} max={Math.max(1, max - children)} onChange={setAdults} />
            <Stepper label="Children" value={children} min={0} max={Math.max(0, max - adults)} onChange={setChildren} />
          </Card>
          {free !== undefined && free < 20 && <Text kind="small" color="muted">{plural(free, 'place')} left on this date.</Text>}
          {tooMany && <Notice tone="bad">That is more than the {plural(free, 'place')} left on this date.</Notice>}
          {options.length > 1 && (
            <View style={{ gap: space.m }} accessibilityRole="radiogroup">
              <Text kind="heading">Which price?</Text>
              {options.map((o) => (
                <Option key={o.id ?? o.name} title={o.name} text={o.description} on={o.id === optionId} onPress={() => setOptionId(o.id)} end={<Text kind="strong">{money(o.price)}</Text>} />
              ))}
            </View>
          )}
        </>
      )}

      {step === 2 && (
        <>
          <Field label="Full name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" error={showErrors ? nameError : null} />
          <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" error={showErrors ? emailError : null} hint="Your booking reference goes here." />
          <Field label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" error={showErrors ? phoneError : null} />
          <Field label="Anything they should know? (optional)" value={requests} onChangeText={setRequests} multiline maxLength={1000} placeholder="Food, health, arrival time…" />
        </>
      )}

      {step === 3 && (
        <>
          <Notice>Nothing is charged in the app. The operator contacts you to arrange payment.</Notice>
          <View style={{ gap: space.m }} accessibilityRole="radiogroup">
            {choices.map((c) => <Option key={c.value} title={c.title} text={c.text} on={c.value === payment} onPress={() => setPayment(c.value)} />)}
          </View>
          {promo ? (
            <View style={styles.row}>
              <Text style={{ flex: 1 }}>Code {promo} is applied</Text>
              <Button kind="plain" title="Remove" onPress={() => setPromo(undefined)} />
            </View>
          ) : (
            <View style={{ gap: space.s }}>
              <Field label="Promo code (optional)" value={code} onChangeText={(t) => { setCode(t); tryCode.reset(); }} autoCapitalize="characters" autoCorrect={false} error={tryCode.error?.message} />
              {!!code.trim() && <Button kind="soft" title="Apply code" busy={tryCode.isPending} onPress={() => tryCode.mutate()} />}
            </View>
          )}
        </>
      )}

      {step === 4 && trip && quote.data && (
        <>
          <Card>
            <Text kind="heading">{tour.title}</Text>
            <Facts rows={[
              ['Dates', dayRange(trip.start, trip.end)],
              ['Travellers', people({ adults, children })],
              ['Price', options.length > 1 ? options.find((o) => o.id === optionId)?.name : null],
              ['Name', name.trim()],
              ['Email', email.trim()],
              ['Phone', phone.trim()],
              ['Your note', requests.trim()],
            ]} />
          </Card>
          <Card>
            <Facts rows={quoteRows(quote.data, adults, children, tour.pricePerPerson === false)} total={['Total', money(quote.data.totalPrice, quote.data.currency)]} />
            {quote.data.promo && <Text kind="small" color="good">Code {quote.data.promo.code} saves you {money(quote.data.promo.amount, quote.data.currency)}.</Text>}
            {payment !== 'full_payment' && (
              <Text kind="small" color="muted">{money(quote.data.amountDueNow, quote.data.currency)} before the trip, {money(quote.data.amountDueLater, quote.data.currency)} {payment === 'pay_on_arrival' ? 'on arrival' : 'later'}.</Text>
            )}
          </Card>
          <Text kind="small" color="muted">You can cancel up to 48 hours before departure.</Text>
          {book.isError && <Notice tone="bad">{book.error.message}</Notice>}
        </>
      )}

      {step > 0 && quote.isError && (
        <View style={{ gap: space.s }}>
          <Notice tone="bad">{quote.error.message}</Notice>
          {promo ? <Button kind="soft" title={`Remove code ${promo}`} onPress={() => setPromo(undefined)} /> : <Button kind="soft" title="Try again" onPress={() => quote.refetch()} />}
        </View>
      )}
    </Screen>
  );
}

export default function Book() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ready } = useSession();
  const tour = useQuery({ queryKey: ['tour', id], queryFn: () => Api.getTour(id) });
  // The form fills in the traveller's own details, so it waits until we know who that is.
  if (!ready) return <Loading />;
  return <QueryView query={tour}>{(data) => <BookingForm tour={data} />}</QueryView>;
}
