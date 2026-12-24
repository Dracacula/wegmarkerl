import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { copyToClipboard } from '@/lib/clipboard';
import type { ShareLinkDto } from '@/lib/types';
import { SHARE_LINKS, shareLinksKey } from '../config/sharing';

interface Options {
  tripId: string;
  enabled: boolean;
  untitled: string;
}

const EMPTY: readonly ShareLinkDto[] = [];

export type ChapterLinks = ReturnType<typeof useChapterLinks>;

export const shareUrlOf = (link: ShareLinkDto): string => link.shareUrl ?? `${window.location.origin}/s/${link.token}`;

export function useChapterLinks({ tripId, enabled, untitled }: Options) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: shareLinksKey(tripId), queryFn: () => api.shares.listJournal(tripId), enabled });

  const [creating, setCreating] = useState(false);
  const busy = useRef(false);
  const [createFailed, setCreateFailed] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [revokeFailedId, setRevokeFailedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const create = useCallback(
    async (label: string, expiresOn: string | null): Promise<boolean> => {
      if (busy.current) return false;
      busy.current = true;
      setCreating(true);
      setCreateFailed(false);
      try {
        const created = await api.shares.createJournal(tripId, {
          label: label.trim() || untitled,
          expiresAt: expiresOn ? `${expiresOn}${SHARE_LINKS.expiryEndOfDay}` : null,
        });
        queryClient.setQueryData<ShareLinkDto[]>(shareLinksKey(tripId), (current) => [created, ...(current ?? []).filter((item) => item.id !== created.id)]);
        setCreatedId(created.id);
        return true;
      } catch {
        setCreateFailed(true);
        return false;
      } finally {
        busy.current = false;
        setCreating(false);
      }
    },
    [tripId, untitled, queryClient]
  );

  const revoke = useCallback(
    async (shareId: string): Promise<boolean> => {
      setRevokeFailedId(null);
      try {
        await api.shares.revokeJournal(tripId, shareId);
        queryClient.setQueryData<ShareLinkDto[]>(shareLinksKey(tripId), (current) => (current ?? []).filter((item) => item.id !== shareId));
        setConfirmingId(null);
        return true;
      } catch {
        setRevokeFailedId(shareId);
        return false;
      }
    },
    [tripId, queryClient]
  );

  const copy = useCallback(async (link: ShareLinkDto) => {
    if (timer.current) clearTimeout(timer.current);
    if (!(await copyToClipboard(shareUrlOf(link)))) {
      setCopiedId(null);
      setCopyFailed(true);
      return;
    }
    setCopyFailed(false);
    setCopiedId(link.id);
    timer.current = setTimeout(() => setCopiedId(null), SHARE_LINKS.copiedMs);
  }, []);

  return {
    links: query.data ?? EMPTY,
    loading: enabled && query.isLoading,
    listFailed: query.isError,
    reloading: query.isLoading && query.errorUpdateCount > 0,
    reload: () => void query.refetch(),
    create,
    creating,
    createFailed,
    createdId,
    confirmingId,
    askRevoke: (shareId: string) => {
      setRevokeFailedId(null);
      setConfirmingId(shareId);
    },
    keep: () => {
      setConfirmingId(null);
      setRevokeFailedId(null);
    },
    revoke,
    revokeFailedId,
    copy,
    copiedId,
    copyFailed,
  };
}
