export type UserRole = 'Admin' | 'User';
export type Locale = 'en' | 'de';
export type TripRole = 'Owner' | 'Editor' | 'Viewer';
export type DayKind = 'Outbound' | 'Day' | 'Transit' | 'Return';
export type TravelMode = 'Walk' | 'Bike' | 'Car' | 'Transit' | 'Train' | 'Flight' | 'Custom';
export type AttachmentOwnerType = 'Trip' | 'Day' | 'Stop' | 'Leg';
export type AttachmentKind = 'Image' | 'TicketPdf' | 'TicketImage' | 'Link';
export type ShareScopeType = 'FullTrip' | 'Days' | 'Stops' | 'Journal';
export type RoutingProvider = 'none' | 'osrm' | 'openrouteservice' | 'valhalla' | 'google';
export type TransitRoutingProvider = 'none' | 'motis';
export type GeocodingProvider = 'photon' | 'nominatim' | 'google';
export type MapProvider = 'osm' | 'google';
export type GoogleMapType = 'roadmap' | 'satellite' | 'hybrid' | 'terrain';
export type DistanceUnit = 'km' | 'mi';
export type WeatherProvider = 'open-meteo' | 'openweathermap' | 'weatherapi' | 'disabled';
export type TemperatureUnit = 'c' | 'f';
export type WeatherCondition =
  | 'Clear'
  | 'PartlyCloudy'
  | 'Cloudy'
  | 'Fog'
  | 'Drizzle'
  | 'Rain'
  | 'HeavyRain'
  | 'Snow'
  | 'Thunderstorm';

export interface AuthStatusDto {
  hasUsers: boolean;
  allowLocalRegistration: boolean;
  oidcEnabled: boolean;
  oidcDisplayName: string;
}

export interface AuthMeDto {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  locale: Locale;
  csrfToken: string;
  atlasWaiting: number;
}

export interface MaxZoomRect {
  maxZoom: number;
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface PublicConfigDto {
  osmTileUrl: string;
  osmTileAttribution: string;
  defaultUnits: DistanceUnit;
  maxUploadMb: number;
  weatherEnabled: boolean;
  defaultTemperatureUnit: TemperatureUnit;
  mapProvider: MapProvider;
  googleMapType: GoogleMapType;
  tileMaxZoom: number;
  geocodingProvider?: GeocodingProvider;
  routingProvider?: RoutingProvider;
  hasLocalTileFonts?: boolean;
  transitRoutingEnabled?: boolean;
}

export interface BulkRouteRecalculateResponse {
  queuedCount: number;
  skippedCount: number;
  truncated: boolean;
}

export interface AdminSettingsDto {
  allowLocalRegistration: boolean;
  allowOidcAutoProvision: boolean;
  oidcEnabled: boolean;
  oidcDisplayName: string;
  oidcIssuerUrl: string;
  oidcClientId: string;
  oidcClientSecretConfigured: boolean;
  oidcScopes: string;
  oidcAdminGroupClaim: string;
  oidcAdminGroupValue: string;
  oidcRequireVerifiedEmail: boolean;
  osmTileUrl: string;
  osmTileAttribution: string;
  routingProvider: RoutingProvider;
  routingBaseUrl: string;
  routingApiKeyConfigured: boolean;
  transitRoutingProvider?: TransitRoutingProvider;
  transitRoutingBaseUrl?: string;
  geocodingProvider: GeocodingProvider;
  geocodingBaseUrl: string;
  maxUploadMb: number;
  defaultUnits: DistanceUnit;
  weatherProvider: WeatherProvider;
  weatherBaseUrl: string;
  weatherApiKeyConfigured: boolean;
  defaultTemperatureUnit: TemperatureUnit;
  mapProvider: MapProvider;
  googleMapType: GoogleMapType;
  googleApiKeyConfigured: boolean;
  tileMaxZoom: number;
  googleKeyWarning?: string | null;
}

export interface UpdateAdminSettingsRequest extends Omit<
  AdminSettingsDto,
  | 'oidcClientSecretConfigured'
  | 'routingApiKeyConfigured'
  | 'weatherApiKeyConfigured'
  | 'googleApiKeyConfigured'
  | 'googleKeyWarning'
> {
  oidcClientSecret?: string;
  clearOidcClientSecret?: boolean;
  routingApiKey?: string;
  clearRoutingApiKey?: boolean;
  weatherApiKey?: string;
  clearWeatherApiKey?: boolean;
  googleApiKey?: string;
  clearGoogleApiKey?: boolean;
}

export interface WeatherSlotDto {
  hour: number;
  temperatureC: number;
  feelsLikeC: number | null;
  condition: WeatherCondition;
  precipitationProbability: number | null;
  windSpeedKmh: number | null;
}

export interface DayWeatherSummaryDto {
  condition: WeatherCondition;
  tempMinC: number;
  tempMaxC: number;
  precipitationProbability: number | null;
  windSpeedKmh: number | null;
  locationLabel: string | null;
  slots: WeatherSlotDto[];
}

export interface StopWeatherDto {
  isHourly: boolean;
  matchedHour: number | null;
  temperatureC: number;
  tempMinC: number;
  tempMaxC: number;
  feelsLikeC: number | null;
  condition: WeatherCondition;
  precipitationProbability: number | null;
  windSpeedKmh: number | null;
}

export interface DayWeatherDto {
  available: boolean;
  provider: string;
  date: string | null;
  fetchedAt: string | null;
  daySummary: DayWeatherSummaryDto | null;
  stops: Record<string, StopWeatherDto>;
}

export interface AdminUserDto {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
}

export interface ResetLinkDto {
  resetUrl: string;
  expiresAt: string;
}

export interface TripSummaryDto {
  id: string;
  title: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  coverAttachmentId: string | null;
  role: TripRole;
  dayCount: number;
  stopCount: number;
  updatedAt: string;
}

export interface CategoryDto {
  id: string;
  tripId: string | null;
  translationKey: string | null;
  name: string;
  icon: string;
  colorHex: string;
  sortOrder: number;
}

export interface AttachmentDto {
  id: string;
  ownerType: AttachmentOwnerType;
  ownerId: string;
  kind: AttachmentKind;
  label: string;
  fileName: string | null;
  contentType: string | null;
  sizeBytes: number | null;
  externalUrl: string | null;
  bookingCode: string | null;
  createdAt: string;
}

export interface TripStopDto {
  id: string;
  tripDayId: string;
  categoryId: string | null;
  sortOrder: number;
  title: string;
  startTime: string | null;
  endTime: string | null;
  isTimeFixed: boolean;
  latitude: number | null;
  longitude: number | null;
  address: string | null;
  websiteUrl: string | null;
  bookingRef: string | null;
  metadataJson: string | null;
  notes: string | null;
  isPrivateNotes: boolean;
  rowVersion: number;
  attachments: AttachmentDto[];
}

export type RouteCalculationStatus =
  | 'None'
  | 'Pending'
  | 'Calculated'
  | 'Fallback'
  | 'Manual';

export interface TravelLegDto {
  id: string;
  tripDayId: string;
  fromStopId: string;
  toStopId: string;
  mode: TravelMode;
  isManualOverride: boolean;
  durationMinutes: number | null;
  distanceMeters: number | null;
  routeGeoJson: string | null;
  carrier: string | null;
  lineOrFlightNumber: string | null;
  departureTime: string | null;
  arrivalTime: string | null;
  bookingRef: string | null;
  notes: string | null;
  routingStatus?: RouteCalculationStatus;
}

export interface TripDayDto {
  id: string;
  kind: DayKind;
  date: string | null;
  title: string;
  sortOrder: number;
  notes: string | null;
  stops: TripStopDto[];
  legs: TravelLegDto[];
}

export interface MemberDto {
  userId: string;
  email: string;
  displayName: string;
  role: TripRole;
}

export interface TripDetailDto {
  id: string;
  title: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  coverAttachmentId: string | null;
  generalNotes: string | null;
  role: TripRole;
  rowVersion: number;
  categories: CategoryDto[];
  days: TripDayDto[];
  attachments: AttachmentDto[];
  members: MemberDto[];
}

export interface SharedJournalDto {
  tripId: string;
  title: string;
  startDate: string | null;
  endDate: string | null;
  isActive: boolean;
  currentDayNumber: number | null;
  days: JournalDayDto[];
  countries: JournalCountryDto[];
  stops: JournalStopDto[];
  images: JournalImageDto[];
  schemaVersion: number;
  documentJson: string;
  cover: SharedJournalCoverDto | null;
  today: string;
  beginsOn: string | null;
  markers: SharedJournalMarkerDto[];
}

export interface SharedJournalMarkerDto {
  id: string;
  kind: 'ribbon' | 'tab' | 'sticky';
  pageId: string | null;
  edge: string | null;
  offset: number | null;
  colour: string | null;
  text: string | null;
  x: number | null;
  y: number | null;
  w: number | null;
  rotation: number | null;
  tint: string | null;
  design: string | null;
  header: boolean | null;
  title: string | null;
}

export interface SharedJournalCoverDto {
  title: string | null;
  nameLine: string | null;
  linen: string;
  foil: string;
  emblem: string;
  front: string;
  photoAttachmentId: string | null;
  photoFit?: { x: number; y: number; zoom: number } | null;
}

export interface SharedTripDto {
  tripId: string;
  title: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  coverAttachmentId: string | null;
  generalNotes: string | null;
  categories: CategoryDto[];
  days: TripDayDto[];
  attachments: AttachmentDto[];
  label?: string;
  scopeType: ShareScopeType;
  includePrivateNotes: boolean;
  includeTickets: boolean;
  journal?: SharedJournalDto | null;
}

export interface ShareLinkDto {
  id: string;
  tripId?: string;
  token: string;
  label: string;
  scopeType: ShareScopeType;
  scopedDayIds: string[];
  scopedStopIds: string[];
  includePrivateNotes: boolean;
  includeTickets: boolean;
  expiresAt: string | null;
  revokedAt?: string | null;
  createdAt: string;
  shareUrl?: string;
  includeJournal?: boolean;
  journalChapterId?: string | null;
  createdByUserId?: string | null;
  createdByDisplayName?: string | null;
}

export interface InviteDto {
  id?: string;
  token: string;
  inviteUrl: string;
  role: 'Editor' | 'Viewer';
  expiresAt: string | null;
  createdAt?: string | null;
}

export interface TripEmailInvitationDto {
  id: string;
  email: string;
  role: 'Editor' | 'Viewer';
  createdAt: string;
}

export interface MyTripInvitationDto {
  id: string;
  tripId: string;
  tripTitle: string;
  invitedByDisplayName: string;
  role: 'Editor' | 'Viewer';
  createdAt: string;
}

export interface InvitePreviewDto {
  tripId: string;
  tripTitle: string;
  role: 'Editor' | 'Viewer';
  expiresAt: string;
}

export interface GeocodingResultDto {
  displayName: string;
  name: string;
  latitude: number;
  longitude: number;
  address: string;
}

interface StopFields {
  categoryId?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  isTimeFixed?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  address?: string | null;
  websiteUrl?: string | null;
  bookingRef?: string | null;
  metadataJson?: string | null;
  notes?: string | null;
  isPrivateNotes?: boolean;
}

export interface CreateStopRequest extends StopFields {
  title: string;
  insertAtIndex?: number;
}

export interface UpdateStopRequest extends StopFields {
  title?: string;
  rippleDeltaMinutes?: number;
}

export interface AnchorStopTimeUpdate {
  stopId: string;
  expectedRowVersion: number;
  startTime: string | null;
  endTime: string | null;
  isTimeFixed: boolean;
}

export interface StopTimeUpdateItem {
  stopId: string;
  expectedRowVersion: number;
  startTime: string | null;
  endTime: string | null;
}

export interface BatchUpdateDayTimesRequest {
  expectedStopIds: string[];
  anchor?: AnchorStopTimeUpdate | null;
  updates: StopTimeUpdateItem[];
}

export interface UpdateLegRequest {
  mode: TravelMode;
  isManualOverride: boolean;
  durationMinutes?: number | null;
  distanceMeters?: number | null;
  carrier?: string | null;
  lineOrFlightNumber?: string | null;
  departureTime?: string | null;
  arrivalTime?: string | null;
  bookingRef?: string | null;
  notes?: string | null;
  forceRecalculate?: boolean;
}

export type PackingCandidateState = 'New' | 'OnList' | 'Dismissed';

export interface PackingBagDto {
  id: string;
  name: string;
  sortOrder: number;
}

export interface PackingItemDto {
  id: string;
  categoryId: string;
  name: string;
  bagId: string | null;
  sortOrder: number;
}

export interface PackingCategoryDto {
  id: string;
  name: string;
  sortOrder: number;
  items: PackingItemDto[];
}

export interface PackingListDto {
  id: string;
  bags: PackingBagDto[];
  categories: PackingCategoryDto[];
  packedCount: number;
  totalCount: number;
}

export interface PackingSourceDto {
  id: string;
  title: string;
  startDate: string | null;
  endDate: string | null;
  itemCount: number;
}

export interface PackingSourcesDto {
  savedLists: PackingSourceDto[];
  trips: PackingSourceDto[];
}

export interface FillCandidateDto {
  name: string;
  state: PackingCandidateState;
  sourceCount: number;
}

export interface FillCategoryDto {
  name: string;
  items: FillCandidateDto[];
}

export interface PutPackingItemRequest {
  categoryId: string;
  name: string;
  insertAtIndex?: number | null;
  bagId?: string | null;
}

export interface PatchPackingItemRequest {
  name?: string;
  bagId?: string | null;
}

export interface FillPreviewRequest {
  savedListIds: string[];
  sourceTripIds: string[];
}

export interface ImportPackingItemRequest {
  id: string;
  name: string;
  bagId?: string | null;
}

export interface ImportPackingCategoryRequest {
  id: string;
  name: string;
  items: ImportPackingItemRequest[];
  insertAtIndex?: number | null;
}

export interface ImportPackingRequest {
  categories: ImportPackingCategoryRequest[];
}

export interface ImportPackingResponse {
  list: PackingListDto;
  addedItemIds: string[];
  createdCategoryIds: string[];
}

export interface UndoImportPackingRequest {
  itemIds: string[];
  categoryIds: string[];
}

export interface SaveAsPackingListRequest {
  name: string;
  replaceSavedListId?: string | null;
}

export interface SavedListDto {
  id: string;
  name: string;
  categoryCount: number;
  itemCount: number;
}

export interface GroupPackingItemDto {
  id: string;
  categoryId: string;
  name: string;
  broughtByUserId: string | null;
  broughtByDisplayName: string | null;
  isBroughtByMe: boolean;
  isPacked: boolean;
  bagId: string | null;
  sortOrder: number;
  canDelete: boolean;
}

export interface GroupPackingCategoryDto {
  id: string;
  name: string;
  sortOrder: number;
  unclaimedCount: number;
  canDelete: boolean;
  items: GroupPackingItemDto[];
}

export interface GroupPackingCardDto {
  categories: GroupPackingCategoryDto[];
  unclaimedCount: number;
  memberCount: number;
}

export interface PutGroupPackingCategoryRequest {
  name: string;
}

export interface PutGroupPackingItemRequest {
  categoryId: string;
  name: string;
  insertAtIndex?: number;
}

export interface PatchGroupPackingItemRequest {
  name?: string;
  broughtByMe?: boolean;
  bagId?: string | null;
}

export interface PackingShareToggleResponse {
  list: PackingListDto;
  group: GroupPackingCardDto;
}

export type AtlasCountryState = 'Scratched' | 'UnderFoil' | 'Planned';

export interface AtlasFirstVisitDto {
  tripId: string;
  tripTitle: string;
  startDate: string | null;
  endDate: string | null;
}

export interface AtlasCountryDto {
  code: string;
  state: AtlasCountryState;
  firstVisit: AtlasFirstVisitDto | null;
  availableOn: string | null;
  strokes: string | null;
}

export interface AtlasRouteStopDto {
  latitude: number;
  longitude: number;
  countryCode: string;
}

export interface AtlasTripRouteDto {
  tripId: string;
  stops: AtlasRouteStopDto[];
}

export interface AtlasResponseDto {
  countries: AtlasCountryDto[];
  scratchedCount: number;
  underFoilCount: number;
  plannedCount: number;
  routes: AtlasTripRouteDto[];
}

export interface SaveScratchRequest {
  strokes: string;
}

export interface JournalCountryDto {
  code: string;
  state: AtlasCountryState;
  isFirstVisit: boolean;
}

export interface JournalDayWeatherDto {
  condition: string;
  tempMinC: number;
  tempMaxC: number;
  locationLabel: string | null;
  date: string;
}

export interface JournalDayDto {
  dayId: string;
  dayNumber: number | null;
  kind: DayKind;
  date: string | null;
  title: string;
  isUpcoming: boolean;
  /** Member path only: the stored snapshot of a past day; null for upcoming days, days without a snapshot and every share payload. */
  weather?: JournalDayWeatherDto | null;
  /** Member path only: the day holds a ticket attachment; always absent on share payloads. */
  hasTicket?: boolean;
}

export interface JournalStopDto {
  stopId?: string;
  dayId?: string;
  dayNumber?: number | null;
  title: string;
  categoryName?: string | null;
  countryCode: string | null;
  latitude: number | null;
  longitude: number | null;
  startTime?: string | null;
  endTime?: string | null;
}

export interface JournalImageDto {
  id: string;
  label: string;
  ownerType?: AttachmentOwnerType;
  ownerId?: string;
  dayId?: string | null;
  createdAt?: string;
}

export interface JournalChapterDto {
  id: string;
  tripId: string;
  isShared: boolean;
  ownerUserId: string | null;
  schemaVersion: number;
  documentJson: string;
  revision: number;
  canEdit: boolean;
  updatedByUserId: string | null;
  updatedByDisplayName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface JournalTripDto {
  tripId: string;
  title: string;
  startDate: string | null;
  endDate: string | null;
  countries: JournalCountryDto[];
  stops: JournalStopDto[];
  note: string;
  imageAttachmentIds: string[];
  images: JournalImageDto[];
  canUploadPhotos: boolean;
  isActive?: boolean;
  currentDayNumber?: number | null;
  days?: JournalDayDto[] | null;
  role?: TripRole;
  sharing?: JournalSharingDto | null;
  ownerDisplayName?: string | null;
  activeChapter?: JournalChapterDto | null;
  isUpcoming?: boolean;
}

export interface JournalBookDto {
  documentJson: string;
  revision: number;
  updatedAt: string | null;
}

export interface SaveJournalBookRequest {
  expectedRevision: number;
  documentJson: string;
}

export interface JournalResponseDto {
  trips: JournalTripDto[];
  scratchedCount: number;
  underFoilCount: number;
  /** Server-local date (yyyy-MM-dd); the only clock the book uses to decide what is upcoming. */
  today: string;
}

export interface SaveJournalNoteRequest {
  text: string;
}

export interface SaveJournalChapterRequest {
  chapterId: string;
  expectedRevision: number;
  documentJson: string;
}

export interface UpdateJournalSettingsRequest {
  sharedJournalEnabled: boolean;
  sharePrivateNote?: boolean;
}

export type JournalMemberState = 'None' | 'Invited' | 'Joined' | 'Declined' | 'Left' | 'Removed';
export type JournalCopyReason = 'Left' | 'Removed' | 'SharingOff';
export type JournalMembershipAnswer = 'Accept' | 'Decline' | 'LeaveWithCopy' | 'LeaveWithoutCopy' | 'Return';
export type JournalPersonAction = 'Invite' | 'Withdraw' | 'Remove';

export interface JournalWaitingCopyDto {
  chapterId: string;
  reason: JournalCopyReason;
  causedByDisplayName: string | null;
  createdAt: string;
}

export interface JournalSharingDto {
  enabled: boolean;
  state: JournalMemberState;
  /** Differs for every new invitation. */
  stateChangedAt: string | null;
  inSharedChapter: boolean;
  /** Names of the others in the shared chapter, owners first. */
  sharedWith: string[];
  waitingCopy: JournalWaitingCopyDto | null;
  archivedChapterCount: number;
  /** The caller's own old private trip note; only for Owners who have switched sharing. */
  oldPrivateNote: string | null;
}

export interface JournalChapterStateDto {
  tripId: string;
  sharing: JournalSharingDto;
  /** Null while a copy waits to be taken. */
  activeChapter: JournalChapterDto | null;
}

export interface JournalPersonDto {
  userId: string;
  displayName: string;
  role: TripRole;
  state: JournalMemberState;
  inSharedChapter: boolean;
}

export interface JournalPeopleDto {
  sharingEnabled: boolean;
  people: JournalPersonDto[];
}

export interface JournalArchivedChapterDto {
  chapterId: string;
  tripId: string;
  tripTitle: string;
  archivedAt: string;
  createdAt: string;
  /** A copy that was archived before it was ever taken. */
  isUntakenCopy: boolean;
  pageCount: number;
  shareLinkCount: number;
}
