import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link2, Users } from 'lucide-react';
import type { MemberDto, TripDetailDto } from '@/lib/types';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/formatters';
import {
  Alert,
  Button,
  Dialog,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui';
import { PeopleSharePanel } from './PeopleSharePanel';
import { PublicSharePanel } from './PublicSharePanel';
import { resolveShareTarget } from './shareRules';

export interface ShareDialogProps {
  tripId: string;
  tripTitle?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultTab?: 'people' | 'public';
  trip?: TripDetailDto;
  members?: MemberDto[];
  isOwner?: boolean;
  onChanged?: () => void;
  onLeftTrip?: () => void;
}

export function ShareDialog({
  tripId,
  tripTitle,
  open,
  onOpenChange,
  defaultTab = 'people',
  trip: providedTrip,
  members: providedMembers,
  isOwner: providedIsOwner,
  onChanged,
  onLeftTrip,
}: ShareDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const needsTripQuery =
    open &&
    !providedTrip &&
    (providedMembers === undefined || providedIsOwner === undefined);

  const tripQuery = useQuery({
    queryKey: ['trip', tripId],
    queryFn: () => api.trips.get(tripId),
    enabled: needsTripQuery,
  });


  const resolvedTrip = providedTrip ?? tripQuery.data;
  const {
    title: resolvedTitle,
    members: resolvedMembers,
    isOwner: resolvedIsOwner,
  } = resolveShareTarget({
    title: tripTitle,
    trip: resolvedTrip,
    members: providedMembers,
    isOwner: providedIsOwner,
  });

  const [activeTab, setActiveTab] = useState<'people' | 'public'>(
    resolvedIsOwner ? defaultTab : 'people',
  );

  useEffect(() => {
    if (open) {
      setActiveTab(resolvedIsOwner ? defaultTab : 'people');
    }
  }, [open, defaultTab, resolvedIsOwner]);

  const effectiveTab: 'people' | 'public' = resolvedIsOwner ? activeTab : 'people';

  const handleChanged = () => {
    if (onChanged) {
      onChanged();
    } else {
      queryClient.invalidateQueries({ queryKey: ['trip', tripId] });
    }
  };

  const handleLeftTrip = () => {
    onOpenChange(false);
    onLeftTrip?.();
  };


  const waitsForTrip = !providedMembers && !providedTrip;
  const peopleContent =
    waitsForTrip && tripQuery.isLoading ? (
      <div className="space-y-2.5">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
    ) : waitsForTrip && tripQuery.isError ? (
      <Alert
        tone="danger"
        title={t('app.loadFailed')}
        description={errorMessage(tripQuery.error)}
        action={
          <Button size="sm" variant="secondary" onClick={() => tripQuery.refetch()}>
            {t('app.retry')}
          </Button>
        }
      />
    ) : (
      <PeopleSharePanel
        tripId={tripId}
        members={resolvedMembers}
        isOwner={resolvedIsOwner}
        enabled={open && effectiveTab === 'people'}
        onChanged={handleChanged}
        onLeftTrip={handleLeftTrip}
      />
    );

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('sharing.title')}
      description={resolvedTitle}
      size="xl"
      sheetOnMobile
    >
      {resolvedIsOwner ? (
        <Tabs
          value={effectiveTab}
          onValueChange={(v) => setActiveTab(v as 'people' | 'public')}
          className="space-y-4"
        >
          <TabsList>
            <TabsTrigger value="people">
              <Users className="h-3.5 w-3.5" />
              {t('sharing.tabPeople')}
            </TabsTrigger>
            <TabsTrigger value="public">
              <Link2 className="h-3.5 w-3.5" />
              {t('sharing.tabPublicLink')}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="people" className="focus-visible:outline-none">
            {peopleContent}
          </TabsContent>

          <TabsContent value="public" className="focus-visible:outline-none">
            <PublicSharePanel
              tripId={tripId}
              tripTitle={resolvedTitle}
              trip={resolvedTrip}
              enabled={open && effectiveTab === 'public'}
            />
          </TabsContent>
        </Tabs>
      ) : (
        peopleContent
      )}
    </Dialog>
  );
}
