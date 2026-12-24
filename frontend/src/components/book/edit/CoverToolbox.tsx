import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { COVER_TABS, type CoverTab } from '../config/frontMatter';
import type { JournalBookCover } from '../domain/bookDocument';
import { CoverLabelPanel, CoverMaterialPanel, CoverPhotoPanel } from './coverPanels';
import { OptionPanel } from './TrayControls';
import { COVER_TAB_ICONS } from './trayIcons';
import { TrayFrame, type TrayTab, type TrayVariant } from './TrayFrame';
import type { BookEdits } from '../state/editingApi';

export interface CoverTabRequest {
  tab: CoverTab;
  seq: number;
}

interface Props {
  cover: JournalBookCover;
  displayName: string;
  photoUrl?: string;
  edits: BookEdits;
  variant: TrayVariant;
  request: CoverTabRequest;
}

const TABS: readonly TrayTab[] = COVER_TABS.map((id) => {
  const Icon = COVER_TAB_ICONS[id];
  return { id, label: id, icon: <Icon aria-hidden="true" width={15} height={15} /> };
});

export function CoverToolbox({ cover, displayName, photoUrl, edits, variant, request }: Props) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<CoverTab>(COVER_TABS[0]);
  const [seenRequest, setSeenRequest] = useState(request.seq);
  if (seenRequest !== request.seq) {
    setSeenRequest(request.seq);
    setTab(request.tab);
  }

  const tabs = TABS.map((entry) => ({ ...entry, label: t(`book.cover.toolbox.tab.${entry.id}`) }));
  const choose = (patch: Partial<JournalBookCover>) => {
    if ((Object.keys(patch) as (keyof JournalBookCover)[]).every((key) => cover[key] === patch[key])) return;
    edits.cover.set(patch);
  };

  return (
    <TrayFrame variant={variant} tabs={tabs} active={tab} onSelect={(id) => setTab(id as CoverTab)} label={t('book.tray.label')}>
      {({ touch, wrap }) => {
        const panel = { cover, choose, touch, wrap };
        return (
          <OptionPanel touch={touch} wrap={wrap}>
            {tab === 'material' ? (
              <CoverMaterialPanel {...panel} />
            ) : tab === 'label' ? (
              <CoverLabelPanel {...panel} displayName={displayName} edits={edits} />
            ) : (
              <CoverPhotoPanel {...panel} photoUrl={photoUrl} edits={edits} />
            )}
          </OptionPanel>
        );
      }}
    </TrayFrame>
  );
}
