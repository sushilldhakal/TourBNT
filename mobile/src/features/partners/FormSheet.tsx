import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Sheet } from '@/components/Sheet';
import { Button, Notice } from '@/components/ui';
import { tell } from '@/lib/dialog';

/** Runs a change, remembers whether it is busy and what went wrong, and reloads the queries that start with these keys. */
export function useSubmit(...keys: string[][]) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (work: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await work();
      await Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey })));
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, submit };
}

interface Props {
  title: string;
  onClose: () => void;
  /** What the button says. */
  action: string;
  danger?: boolean;
  ready?: boolean;
  /** Queries to reload afterwards. */
  keys: string[][];
  /** Return a title and text to show once the sheet is gone. */
  onSubmit: () => Promise<readonly [string, string?] | void>;
  children: ReactNode;
}

/** A short form in a sheet. Render it only while it is needed, so it always starts empty. It closes when the change is saved. */
export function FormSheet({ title, onClose, action, danger, ready = true, keys, onSubmit, children }: Props) {
  const { busy, error, submit } = useSubmit(...keys);
  const send = async () => {
    let message: readonly [string, string?] | void;
    const done = await submit(async () => { message = await onSubmit(); });
    if (!done) return;
    onClose();
    // iOS drops a message that comes while the sheet is still closing.
    setTimeout(() => { if (message) tell(...message); }, 400);
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      footer={(
        <>
          {error && <Notice tone="bad">{error}</Notice>}
          <Button kind={danger ? 'danger' : 'primary'} title={action} busy={busy} disabled={!ready} onPress={() => void send()} />
        </>
      )}
    >
      {children}
    </Sheet>
  );
}
