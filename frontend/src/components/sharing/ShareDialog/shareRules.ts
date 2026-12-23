import type {
  MemberDto,
  ShareScopeType,
  TripDetailDto,
  TripRole,
} from '@/lib/types';
import { SHARE_EXPIRY_END_OF_DAY } from '@/lib/shareLimits';

const ROLE_LABEL_KEYS: Record<TripRole, string> = {
  Owner: 'trips.roleOwner',
  Editor: 'trips.roleEditor',
  Viewer: 'trips.roleViewer',
};

const SCOPE_LABEL_KEYS: Record<ShareScopeType, string> = {
  FullTrip: 'sharing.scopeFullTrip',
  Days: 'sharing.scopeDays',
  Stops: 'sharing.scopeStops',
  Journal: 'sharing.scopeJournal',
};

export const SHARE_SCOPES: ShareScopeType[] = ['FullTrip', 'Days', 'Stops', 'Journal'];

export function roleLabelKey(role: TripRole): string {
  return ROLE_LABEL_KEYS[role] ?? ROLE_LABEL_KEYS.Viewer;
}

export function scopeLabelKey(scope: ShareScopeType): string {
  return SCOPE_LABEL_KEYS[scope] ?? SCOPE_LABEL_KEYS.FullTrip;
}

export function roleOptions<R extends TripRole>(roles: R[], t: (key: string) => string) {
  return roles.map((value) => ({ value, label: t(roleLabelKey(value)) }));
}

export function isSoleOwner(member: MemberDto, members: MemberDto[]): boolean {
  return member.role === 'Owner' && members.filter((m) => m.role === 'Owner').length <= 1;
}

export function toggleId(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

export interface ShareFormValues {
  label: string;
  scopeType: ShareScopeType;
  selectedDayIds: string[];
  selectedStopIds: string[];
  includePrivateNotes: boolean;
  includeTickets: boolean;
  includeJournal: boolean;
  expiresAt: string;
}

export function hasScopeSelection(form: ShareFormValues): boolean {
  if (form.scopeType === 'Days') return form.selectedDayIds.length > 0;
  if (form.scopeType === 'Stops') return form.selectedStopIds.length > 0;
  return true;
}

export function buildShareRequest(form: ShareFormValues, fallbackLabel: string) {
  const { scopeType } = form;
  return {
    label: form.label.trim() || fallbackLabel,
    scopeType,
    scopedDayIds: scopeType === 'Days' ? form.selectedDayIds : [],
    scopedStopIds: scopeType === 'Stops' ? form.selectedStopIds : [],
    includePrivateNotes: scopeType === 'Journal' ? false : form.includePrivateNotes,
    includeTickets: scopeType === 'Journal' ? false : form.includeTickets,
    includeJournal: scopeType === 'FullTrip' ? form.includeJournal : false,
    expiresAt: form.expiresAt
      ? new Date(`${form.expiresAt}${SHARE_EXPIRY_END_OF_DAY}`).toISOString()
      : null,
  };
}

export function resolveShareTarget(given: {
  title?: string;
  trip?: TripDetailDto;
  members?: MemberDto[];
  isOwner?: boolean;
}) {
  const { title, trip, members, isOwner } = given;
  return {
    title: title ?? trip?.title,
    members: members ?? trip?.members ?? [],
    isOwner: isOwner ?? (trip ? trip.role === 'Owner' : false),
  };
}
