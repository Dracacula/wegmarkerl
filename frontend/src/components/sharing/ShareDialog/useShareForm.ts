import { useState } from 'react';
import type { ShareScopeType } from '@/lib/types';
import { toggleId, type ShareFormValues } from './shareRules';

export function useShareForm() {
  const [label, setLabel] = useState('');
  const [scopeType, setScopeType] = useState<ShareScopeType>('FullTrip');
  const [selectedDayIds, setSelectedDayIds] = useState<string[]>([]);
  const [selectedStopIds, setSelectedStopIds] = useState<string[]>([]);
  const [includePrivateNotes, setIncludePrivateNotes] = useState(false);
  const [includeTickets, setIncludeTickets] = useState(false);
  const [includeJournal, setIncludeJournal] = useState(false);
  const [expiresAt, setExpiresAt] = useState('');

  const values: ShareFormValues = {
    label,
    scopeType,
    selectedDayIds,
    selectedStopIds,
    includePrivateNotes,
    includeTickets,
    includeJournal,
    expiresAt,
  };

  const reset = () => {
  setLabel('');
  setSelectedDayIds([]);
  setSelectedStopIds([]);
  setIncludePrivateNotes(false);
  setIncludeTickets(false);
  setIncludeJournal(false);
  setExpiresAt('');
  };

  return {
    values,
    setLabel,
    setScopeType,
    toggleDay: (id: string) => setSelectedDayIds((prev) => toggleId(prev, id)),
    toggleStop: (id: string) => setSelectedStopIds((prev) => toggleId(prev, id)),
    setIncludePrivateNotes,
    setIncludeTickets,
    setIncludeJournal,
    setExpiresAt,
    reset,
  };
}
