import {
  BarChart3,
  CloudSun,
  Film,
  Image,
  Images,
  LayoutTemplate,
  ListChecks,
  ListOrdered,
  Map as MapIcon,
  MapPin,
  Minus,
  Quote,
  Route,
  Camera,
  Palette,
  Tag,
  Sparkles,
  Stamp,
  StickyNote,
  Ticket,
  type LucideIcon,
} from 'lucide-react';
import type { CoverTab } from '../config/frontMatter';
import type { TrayGroupId } from '../config/tray';
import type { JournalElementType } from '../domain/chapterTypes';

export const TRAY_TYPE_ICONS: Record<JournalElementType, LucideIcon> = {
  map: MapIcon,
  stamp: Stamp,
  stops: ListOrdered,
  gallery: Images,
  stats: BarChart3,
  weather: CloudSun,
  ticket: Ticket,
  'location-pin': MapPin,
  photo: Image,
  'photo-strip': Film,
  note: StickyNote,
  quote: Quote,
  checklist: ListChecks,
  divider: Minus,
  sticker: Sparkles,
};

export const TRAY_GROUP_ICONS: Record<TrayGroupId, LucideIcon> = {
  layouts: LayoutTemplate,
  trip: Route,
  memories: Camera,
  decor: Sparkles,
};

export const COVER_TAB_ICONS: Record<CoverTab, LucideIcon> = { material: Palette, label: Tag, photo: Camera };
