import type {
  MaxZoomRect,
  AdminSettingsDto,
  AdminUserDto,
  BulkRouteRecalculateResponse,
  AtlasResponseDto,
  AttachmentDto,
  AttachmentKind,
  AttachmentOwnerType,
  AuthMeDto,
  AuthStatusDto,
  BatchUpdateDayTimesRequest,
  CategoryDto,
  CreateStopRequest,
  DayKind,
  DayWeatherDto,
  FillCategoryDto,
  FillPreviewRequest,
  GeocodingResultDto,
  GroupPackingCardDto,
  GroupPackingCategoryDto,
  GroupPackingItemDto,
  ImportPackingRequest,
  ImportPackingResponse,
  InviteDto,
  InvitePreviewDto,
  JournalBookDto,
  JournalChapterDto,
  JournalChapterStateDto,
  JournalResponseDto,
  Locale,
  MemberDto,
  MyTripInvitationDto,
  TripEmailInvitationDto,
  PackingBagDto,
  PackingCategoryDto,
  PackingItemDto,
  PackingListDto,
  PackingShareToggleResponse,
  PackingSourcesDto,
  PatchGroupPackingItemRequest,
  PatchPackingItemRequest,
  PublicConfigDto,
  PutGroupPackingCategoryRequest,
  PutGroupPackingItemRequest,
  PutPackingItemRequest,
  ResetLinkDto,
  SaveAsPackingListRequest,
  SavedListDto,
  SaveJournalChapterRequest,
  SaveJournalBookRequest,
  SaveJournalNoteRequest,
  SaveScratchRequest,
  SharedTripDto,
  ShareLinkDto,
  ShareScopeType,
  TravelLegDto,
  TripDayDto,
  TripDetailDto,
  TripRole,
  TripStopDto,
  TripSummaryDto,
  UndoImportPackingRequest,
  UpdateAdminSettingsRequest,
  JournalArchivedChapterDto,
  JournalMembershipAnswer,
  JournalPeopleDto,
  JournalPersonAction,
  UpdateJournalSettingsRequest,
  UpdateLegRequest,
  UpdateStopRequest,
  UserRole,
} from './types';

let csrfToken: string | null = null;

export function setCsrfToken(token: string | null) {
  csrfToken = token;
}

export function getCsrfToken(): string | null {
  return csrfToken;
}

const unauthorizedListeners = new Set<() => void>();

const UNAUTHORIZED_EXCLUDED_PATHS = new Set([
  '/api/auth/me',
  '/api/auth/login',
  '/api/auth/register',
]);

export function onUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

export interface ApiErrorExtras {
  code?: string;
  field?: string;
  api?: string | null;
  latestChapter?: JournalChapterDto;
  latestBook?: JournalBookDto;
  latestMembership?: JournalChapterStateDto;
  latestPeople?: JournalPeopleDto;
}

export class ApiError extends Error {
  status: number;
  detail?: string;
  code?: string;
  field?: string;
  api?: string | null;
  latestChapter?: JournalChapterDto;
  latestBook?: JournalBookDto;
  latestMembership?: JournalChapterStateDto;
  latestPeople?: JournalPeopleDto;

  constructor(status: number, message: string, detail?: string, extras: ApiErrorExtras = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
    this.code = extras.code;
    this.field = extras.field;
    this.api = extras.api;
    this.latestChapter = extras.latestChapter;
    this.latestBook = extras.latestBook;
    this.latestMembership = extras.latestMembership;
    this.latestPeople = extras.latestPeople;
  }
}

function buildHeaders(method: string, options: RequestInit): Headers {
  const headers = new Headers(options.headers);

  if (method !== 'GET' && method !== 'HEAD' && csrfToken) {
    headers.set('X-CSRF-Token', csrfToken);
  }

  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  return headers;
}

async function readApiError(res: Response): Promise<ApiError> {
  let message = `Request failed (${res.status})`;
  let detail: string | undefined;
  let extras: ApiErrorExtras = {};
  try {
    const data = await res.json();
    detail = data.detail;
    message = data.detail || data.title || data.error || data.message || message;
    extras = {
      code: data.code,
      field: data.field,
      api: data.api,
      latestChapter: data.latestChapter,
      latestBook: data.latest,
      latestMembership: data.state,
      latestPeople: data.people,
    };
  } catch {
    // ignore non-JSON errors
  }
  return new ApiError(res.status, message, detail, extras);
}

function notifyUnauthorized(path: string) {
  if (UNAUTHORIZED_EXCLUDED_PATHS.has(path.split('?')[0])) return;
  for (const listener of unauthorizedListeners) {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { skipJson?: boolean } = {}
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();

  const res = await fetch(path, {
    ...options,
    method,
    headers: buildHeaders(method, options),
    credentials: 'include',
  });

  if (!res.ok) {
    const error = await readApiError(res);
    if (res.status === 401) notifyUnauthorized(path);
    throw error;
  }

  if (res.status === 204 || options.skipJson) {
    return undefined as T;
  }

  return res.json() as Promise<T>;
}

export type PhotoSize = 'thumb' | 'page';

/** Longest edge the server makes for each size (`PhotoRenditions.LongEdges`). */
export const PHOTO_EDGE: Record<PhotoSize, number> = { thumb: 640, page: 1280 };

export const api = {
  auth: {
    status: () => request<AuthStatusDto>('/api/auth/status'),
    me: async () => {
      const me = await request<AuthMeDto>('/api/auth/me');
      if (me?.csrfToken) setCsrfToken(me.csrfToken);
      return me;
    },
    register: async (body: {
      email: string;
      displayName: string;
      password: string;
      inviteToken?: string;
      setupToken?: string;
    }) => {
      const me = await request<AuthMeDto>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (me?.csrfToken) setCsrfToken(me.csrfToken);
      return me;
    },
    login: async (body: { email: string; password: string }) => {
      const me = await request<AuthMeDto>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (me?.csrfToken) setCsrfToken(me.csrfToken);
      return me;
    },
    logout: () =>
      request<void>('/api/auth/logout', { method: 'POST', skipJson: true }),
    updateMe: (body: { displayName?: string; locale?: Locale }) =>
      request<AuthMeDto>('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    resetPassword: (body: { token: string; newPassword: string }) =>
      request<void>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify(body),
        skipJson: true,
      }),
    changePassword: (body: { currentPassword: string; newPassword: string }) =>
      request<void>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(body),
        skipJson: true,
      }),
  },

  config: {
    get: () => request<PublicConfigDto>('/api/config'),
  },

  admin: {
    getSettings: () => request<AdminSettingsDto>('/api/admin/settings'),
    updateSettings: (body: UpdateAdminSettingsRequest) =>
      request<AdminSettingsDto>('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    recalculateAllRoutes: (onlyFallback = true) =>
      request<BulkRouteRecalculateResponse>(
        `/api/admin/routing/recalculate?onlyFallback=${onlyFallback ? 'true' : 'false'}`,
        { method: 'POST' }
      ),
    listUsers: () => request<AdminUserDto[]>('/api/admin/users'),
    createUser: (body: {
      email: string;
      displayName: string;
      password: string;
      role: UserRole;
    }) =>
      request<AdminUserDto>('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    updateUser: (
      userId: string,
      body: {
        role?: UserRole;
        isActive?: boolean;
        displayName?: string;
        email?: string;
        newPassword?: string;
      }
    ) =>
      request<AdminUserDto>(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    deleteUser: (userId: string) =>
      request<void>(`/api/admin/users/${userId}`, {
        method: 'DELETE',
        skipJson: true,
      }),
    createResetLink: (userId: string) =>
      request<ResetLinkDto>(`/api/admin/users/${userId}/reset-link`, {
        method: 'POST',
      }),
    backupUrl: () => '/api/admin/backup',
  },

  trips: {
    list: () => request<TripSummaryDto[]>('/api/trips'),
    get: (tripId: string) => request<TripDetailDto>(`/api/trips/${tripId}`),
    create: (body: {
      title: string;
      description?: string;
      startDate?: string | null;
      endDate?: string | null;
      createDefaultJourneys?: boolean;
    }) =>
      request<TripDetailDto>('/api/trips', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    update: (
      tripId: string,
      body: {
        title?: string;
        description?: string | null;
        startDate?: string | null;
        endDate?: string | null;
        generalNotes?: string | null;
        shiftDays?: boolean;
        coverAttachmentId?: string | null;
        clearCoverAttachment?: boolean;
      }
    ) =>
      request<TripDetailDto>(`/api/trips/${tripId}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    delete: (tripId: string) =>
      request<void>(`/api/trips/${tripId}`, { method: 'DELETE', skipJson: true }),
    leave: (tripId: string) =>
      request<void>(`/api/trips/${tripId}/leave`, { method: 'POST', skipJson: true }),
    exportUrl: (tripId: string) => `/api/trips/${tripId}/export`,
    importZip: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return request<TripDetailDto>('/api/trips/import', {
        method: 'POST',
        body: form,
      });
    },
  },

  days: {
    create: (
      tripId: string,
      body: { kind: DayKind; date?: string | null; title: string; insertAtIndex?: number }
    ) =>
      request<TripDayDto>(`/api/trips/${tripId}/days`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    update: (
      tripId: string,
      dayId: string,
      body: {
        kind?: DayKind;
        date?: string | null;
        title?: string;
        notes?: string | null;
        sortOrder?: number;
      }
    ) =>
      request<TripDayDto>(`/api/trips/${tripId}/days/${dayId}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    delete: (tripId: string, dayId: string) =>
      request<void>(`/api/trips/${tripId}/days/${dayId}`, {
        method: 'DELETE',
        skipJson: true,
      }),
    batchUpdateTimes: (
      tripId: string,
      dayId: string,
      body: BatchUpdateDayTimesRequest
    ) =>
      request<TripDayDto>(`/api/trips/${tripId}/days/${dayId}/times`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
  },

  categories: {
    create: (
      tripId: string,
      body: { name: string; icon: string; colorHex: string }
    ) =>
      request<CategoryDto>(`/api/trips/${tripId}/categories`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    delete: (tripId: string, categoryId: string) =>
      request<void>(`/api/trips/${tripId}/categories/${categoryId}`, {
        method: 'DELETE',
        skipJson: true,
      }),
  },

  stops: {
    create: (tripId: string, dayId: string, body: CreateStopRequest) =>
      request<{ stop: TripStopDto; recalculatedLegs: TravelLegDto[] }>(
        `/api/trips/${tripId}/days/${dayId}/stops`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        }
      ),
    update: (tripId: string, stopId: string, body: UpdateStopRequest) =>
      request<{
        stop: TripStopDto;
        updatedStops?: TripStopDto[];
        recalculatedLegs: TravelLegDto[];
      }>(`/api/trips/${tripId}/stops/${stopId}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    reorder: (
      tripId: string,
      body: { stopId: string; targetDayId: string; targetIndex: number }
    ) =>
      request<{ affectedDays: TripDayDto[] }>(
        `/api/trips/${tripId}/stops/reorder`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        }
      ),
    delete: (tripId: string, stopId: string) =>
      request<{ affectedDay: TripDayDto }>(
        `/api/trips/${tripId}/stops/${stopId}`,
        { method: 'DELETE' }
      ),
  },

  legs: {
    update: (tripId: string, legId: string, body: UpdateLegRequest) =>
      request<TravelLegDto>(`/api/trips/${tripId}/legs/${legId}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    recalculateDay: (tripId: string, dayId: string, onlyProvider?: 'google') =>
      request<TravelLegDto[]>(
        `/api/trips/${tripId}/days/${dayId}/recalculate-legs${onlyProvider ? `?onlyProvider=${onlyProvider}` : ''}`,
        { method: 'POST' }
      ),
  },

  map: {
    viewport: (url: string) =>
      request<{ copyright: string; maxZoom: number; maxZoomRects?: MaxZoomRect[] }>(url),
  },

  geocoding: {
    search: (q: string, lang: Locale = 'en', signal?: AbortSignal) =>
      request<GeocodingResultDto[]>(
        `/api/geocoding/search?q=${encodeURIComponent(q)}&lang=${lang}`,
        signal ? { signal } : undefined
      ),
  },

  weather: {
    forTripDay: (tripId: string, dayId: string, signal?: AbortSignal) =>
      request<DayWeatherDto>(
        `/api/trips/${tripId}/days/${dayId}/weather`,
        signal ? { signal } : undefined
      ),
    forSharedDay: (token: string, dayId: string, signal?: AbortSignal) =>
      request<DayWeatherDto>(
        `/api/shares/${encodeURIComponent(token)}/days/${dayId}/weather`,
        signal ? { signal } : undefined
      ),
  },

  attachments: {
    upload: (
      tripId: string,
      params: {
        ownerType: AttachmentOwnerType;
        ownerId: string;
        kind: AttachmentKind;
        label: string;
        bookingCode?: string;
        file?: Blob | File;
        fileName?: string;
        externalUrl?: string;
      }
    ) => {
      const form = new FormData();
      form.append('ownerType', params.ownerType);
      form.append('ownerId', params.ownerId);
      form.append('kind', params.kind);
      form.append('label', params.label);
      if (params.bookingCode) form.append('bookingCode', params.bookingCode);
      if (params.externalUrl) form.append('externalUrl', params.externalUrl);
      if (params.file) {
        form.append(
          'file',
          params.file,
          params.fileName || (params.file instanceof File ? params.file.name : 'upload.png')
        );
      }
      return request<AttachmentDto>(`/api/trips/${tripId}/attachments`, {
        method: 'POST',
        body: form,
      });
    },
    url: (attachmentId: string, shareToken?: string, size?: PhotoSize) => {
      const path = shareToken
        ? `/api/shares/${encodeURIComponent(shareToken)}/attachments/${attachmentId}`
        : `/api/attachments/${attachmentId}`;
      return size ? `${path}?size=${size}` : path;
    },
    delete: (tripId: string, attachmentId: string) =>
      request<void>(`/api/trips/${tripId}/attachments/${attachmentId}`, {
        method: 'DELETE',
        skipJson: true,
      }),
  },

  members: {
    add: (tripId: string, body: { email: string; role: 'Editor' | 'Viewer' }) =>
      request<TripEmailInvitationDto>(`/api/trips/${tripId}/members`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    listEmailInvitations: (tripId: string) =>
      request<TripEmailInvitationDto[]>(`/api/trips/${tripId}/members/invitations`),
    revokeEmailInvitation: (tripId: string, invitationId: string) =>
      request<void>(`/api/trips/${tripId}/members/invitations/${invitationId}`, {
        method: 'DELETE',
        skipJson: true,
      }),
    updateRole: (tripId: string, userId: string, role: TripRole) =>
      request<MemberDto>(`/api/trips/${tripId}/members/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }),
    remove: (tripId: string, userId: string) =>
      request<void>(`/api/trips/${tripId}/members/${userId}`, {
        method: 'DELETE',
        skipJson: true,
      }),
    listInvites: (tripId: string) =>
      request<InviteDto[]>(`/api/trips/${tripId}/invites`),
    createInvite: (
      tripId: string,
      body: { role: 'Editor' | 'Viewer'; expiresInHours?: number }
    ) =>
      request<InviteDto>(`/api/trips/${tripId}/invites`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    revokeInvite: (tripId: string, inviteId: string) =>
      request<void>(`/api/trips/${tripId}/invites/${inviteId}`, {
        method: 'DELETE',
        skipJson: true,
      }),
    getInvite: (token: string) =>
      request<InvitePreviewDto>(`/api/invites/${encodeURIComponent(token)}`),
    acceptInvite: (token: string) =>
      request<{ tripId: string }>(`/api/invites/${encodeURIComponent(token)}/accept`, {
        method: 'POST',
      }),
  },

  invitations: {
    listMine: () => request<MyTripInvitationDto[]>('/api/invitations'),
    accept: (invitationId: string) =>
      request<{ tripId: string }>(`/api/invitations/${invitationId}/accept`, {
        method: 'POST',
      }),
    decline: (invitationId: string) =>
      request<void>(`/api/invitations/${invitationId}/decline`, {
        method: 'POST',
        skipJson: true,
      }),
  },

  shares: {
    list: (tripId: string) =>
      request<ShareLinkDto[]>(`/api/trips/${tripId}/shares`),
    create: (
      tripId: string,
      body: {
        label: string;
        scopeType: ShareScopeType;
        scopedDayIds: string[];
        scopedStopIds: string[];
        includePrivateNotes: boolean;
        includeTickets: boolean;
        expiresAt?: string | null;
        includeJournal?: boolean;
      }
    ) =>
      request<ShareLinkDto>(`/api/trips/${tripId}/shares`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    revoke: (tripId: string, shareId: string) =>
      request<void>(`/api/trips/${tripId}/shares/${shareId}`, {
        method: 'DELETE',
        skipJson: true,
      }),
    listJournal: (tripId: string) =>
      request<ShareLinkDto[]>(`/api/trips/${encodeURIComponent(tripId)}/journal/shares`),
    createJournal: (
      tripId: string,
      body: {
        label: string;
        expiresAt?: string | null;
      }
    ) =>
      request<ShareLinkDto>(`/api/trips/${encodeURIComponent(tripId)}/journal/shares`, {
        method: 'POST',
        body: JSON.stringify({ label: body.label, expiresAt: body.expiresAt ?? null }),
      }),
    revokeJournal: (tripId: string, shareId: string) =>
      request<void>(
        `/api/trips/${encodeURIComponent(tripId)}/journal/shares/${encodeURIComponent(shareId)}`,
        {
          method: 'DELETE',
          skipJson: true,
        }
      ),
    getPublic: (token: string) =>
      request<SharedTripDto>(`/api/shares/${encodeURIComponent(token)}`),
  },

  packing: {
    get: (tripId: string) =>
      request<PackingListDto>(`/api/trips/${tripId}/packing`),
    putCategory: (tripId: string, id: string, name: string) =>
      request<PackingCategoryDto>(`/api/trips/${tripId}/packing/categories/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ name }),
      }),
    packCategory: (tripId: string, id: string, bagId: string | null) =>
      request<PackingCategoryDto>(`/api/trips/${tripId}/packing/categories/${id}/pack`, {
        method: 'POST',
        body: JSON.stringify({ bagId }),
      }),
    deleteCategory: (tripId: string, id: string) =>
      request<void>(`/api/trips/${tripId}/packing/categories/${id}`, {
        method: 'DELETE',
        skipJson: true,
      }),
    shareCategory: (tripId: string, categoryId: string) =>
      request<PackingShareToggleResponse>(
        `/api/trips/${tripId}/packing/categories/${categoryId}/share`,
        {
          method: 'POST',
        }
      ),
    putItem: (tripId: string, id: string, body: PutPackingItemRequest) =>
      request<PackingItemDto>(`/api/trips/${tripId}/packing/items/${id}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    patchItem: (tripId: string, id: string, body: PatchPackingItemRequest) =>
      request<PackingItemDto>(`/api/trips/${tripId}/packing/items/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    deleteItem: (tripId: string, id: string) =>
      request<void>(`/api/trips/${tripId}/packing/items/${id}`, {
        method: 'DELETE',
        skipJson: true,
      }),
    putBag: (tripId: string, id: string, name: string) =>
      request<PackingBagDto>(`/api/trips/${tripId}/packing/bags/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ name }),
      }),
    deleteBag: (tripId: string, id: string) =>
      request<void>(`/api/trips/${tripId}/packing/bags/${id}`, {
        method: 'DELETE',
        skipJson: true,
      }),
    sources: (tripId: string) =>
      request<PackingSourcesDto>(`/api/trips/${tripId}/packing/sources`),
    preview: (tripId: string, body: FillPreviewRequest) =>
      request<FillCategoryDto[]>(`/api/trips/${tripId}/packing/fill/preview`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    importList: (tripId: string, body: ImportPackingRequest) =>
      request<ImportPackingResponse>(`/api/trips/${tripId}/packing/import`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    undoImport: (tripId: string, body: UndoImportPackingRequest) =>
      request<PackingListDto>(`/api/trips/${tripId}/packing/import/undo`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    saveAs: (tripId: string, body: SaveAsPackingListRequest) =>
      request<SavedListDto>(`/api/trips/${tripId}/packing/save-as`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    savedLists: () => request<SavedListDto[]>('/api/packing/lists'),
    renameSavedList: (id: string, name: string) =>
      request<SavedListDto>(`/api/packing/lists/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name }),
      }),
    deleteSavedList: (id: string) =>
      request<void>(`/api/packing/lists/${id}`, {
        method: 'DELETE',
        skipJson: true,
      }),
    group: {
      get: (tripId: string) =>
        request<GroupPackingCardDto>(`/api/trips/${tripId}/packing/group`),
      putCategory: (tripId: string, categoryId: string, name: string) => {
        const body: PutGroupPackingCategoryRequest = { name };
        return request<GroupPackingCategoryDto>(
          `/api/trips/${tripId}/packing/group/categories/${categoryId}`,
          {
            method: 'PUT',
            body: JSON.stringify(body),
          }
        );
      },
      deleteCategory: (tripId: string, categoryId: string) =>
        request<void>(
          `/api/trips/${tripId}/packing/group/categories/${categoryId}`,
          {
            method: 'DELETE',
            skipJson: true,
          }
        ),
      unshareCategory: (tripId: string, categoryId: string) =>
        request<PackingShareToggleResponse>(
          `/api/trips/${tripId}/packing/group/categories/${categoryId}/unshare`,
          {
            method: 'POST',
          }
        ),
      putItem: (tripId: string, itemId: string, body: PutGroupPackingItemRequest) =>
        request<GroupPackingItemDto>(`/api/trips/${tripId}/packing/group/items/${itemId}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        }),
      patchItem: (tripId: string, itemId: string, body: PatchGroupPackingItemRequest) =>
        request<GroupPackingItemDto>(`/api/trips/${tripId}/packing/group/items/${itemId}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        }),
      deleteItem: (tripId: string, itemId: string) =>
        request<void>(`/api/trips/${tripId}/packing/group/items/${itemId}`, {
          method: 'DELETE',
          skipJson: true,
        }),
    },
  },

  atlas: {
    get: (): Promise<AtlasResponseDto> => request<AtlasResponseDto>('/api/atlas'),
    saveScratch: (code: string, strokes: string): Promise<void> => {
      const body: SaveScratchRequest = { strokes };
      return request<void>(`/api/atlas/countries/${encodeURIComponent(code)}/scratch`, {
        method: 'PUT',
        body: JSON.stringify(body),
        skipJson: true,
      });
    },
    reveal: (code: string): Promise<void> =>
      request<void>(`/api/atlas/countries/${encodeURIComponent(code)}/reveal`, {
        method: 'POST',
        skipJson: true,
      }),
    journal: (): Promise<JournalResponseDto> =>
      request<JournalResponseDto>('/api/atlas/journal'),
    book: (): Promise<JournalBookDto> =>
      request<JournalBookDto>('/api/atlas/journal/book'),
    saveBook: (body: SaveJournalBookRequest): Promise<JournalBookDto> =>
      request<JournalBookDto>('/api/atlas/journal/book', {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    saveJournalNote: (tripId: string, text: string): Promise<void> => {
      const body: SaveJournalNoteRequest = { text };
      return request<void>(`/api/trips/${encodeURIComponent(tripId)}/journal-note`, {
        method: 'PUT',
        body: JSON.stringify(body),
        skipJson: true,
      });
    },
    /** Null when the chapter is still at `revision`. */
    journalChapterNews: async (tripId: string, chapterId: string, revision: number): Promise<JournalChapterDto | null> =>
      (await request<JournalChapterDto | undefined>(
        `/api/trips/${encodeURIComponent(tripId)}/journal/chapter?chapterId=${encodeURIComponent(chapterId)}&revision=${revision}`
      )) ?? null,
    saveJournalChapter: (
      tripId: string,
      body: SaveJournalChapterRequest
    ): Promise<JournalChapterDto> =>
      request<JournalChapterDto>(`/api/trips/${encodeURIComponent(tripId)}/journal/chapter`, {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    updateJournalSettings: (
      tripId: string,
      body: UpdateJournalSettingsRequest
    ): Promise<JournalChapterStateDto> =>
      request<JournalChapterStateDto>(`/api/trips/${encodeURIComponent(tripId)}/journal/settings`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    answerJournalMembership: (tripId: string, answer: JournalMembershipAnswer): Promise<JournalChapterStateDto> =>
      request<JournalChapterStateDto>(`/api/trips/${encodeURIComponent(tripId)}/journal/membership`, {
        method: 'PUT',
        body: JSON.stringify({ answer }),
      }),
    journalPeople: (tripId: string): Promise<JournalPeopleDto> =>
      request<JournalPeopleDto>(`/api/trips/${encodeURIComponent(tripId)}/journal/people`),
    updateJournalPerson: (tripId: string, userId: string, action: JournalPersonAction): Promise<JournalPeopleDto> =>
      request<JournalPeopleDto>(`/api/trips/${encodeURIComponent(tripId)}/journal/people/${encodeURIComponent(userId)}`, {
        method: 'PUT',
        body: JSON.stringify({ action }),
      }),
    waitingJournalCopy: (tripId: string): Promise<JournalChapterDto> =>
      request<JournalChapterDto>(`/api/trips/${encodeURIComponent(tripId)}/journal/copy`),
    takeJournalCopy: (tripId: string): Promise<JournalChapterStateDto> =>
      request<JournalChapterStateDto>(`/api/trips/${encodeURIComponent(tripId)}/journal/copy`, { method: 'POST' }),
    /** The archived chapters of all trips. */
    journalArchive: (): Promise<JournalArchivedChapterDto[]> => request<JournalArchivedChapterDto[]>('/api/atlas/journal/archive'),
    archivedJournalChapter: (tripId: string, chapterId: string): Promise<JournalChapterDto> =>
      request<JournalChapterDto>(`/api/trips/${encodeURIComponent(tripId)}/journal/archive/${encodeURIComponent(chapterId)}`),
    deleteArchivedJournalChapter: (tripId: string, chapterId: string): Promise<void> =>
      request<void>(`/api/trips/${encodeURIComponent(tripId)}/journal/archive/${encodeURIComponent(chapterId)}`, {
        method: 'DELETE',
        skipJson: true,
      }),
  },
};
