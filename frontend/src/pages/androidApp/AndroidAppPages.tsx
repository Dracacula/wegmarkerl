import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { keepsTripsOnPhone, refreshAppState } from '@/lib/androidApp';
import { BackupPage } from './BackupPage';
import { ConnectPage } from './ConnectPage';
import { CopyPage } from './CopyPage';
import { StartPage } from './StartPage';
import { UnreachablePage } from './UnreachablePage';

/** The app's own screens. Only the pages the app brings may touch the trips on the device, so a server never shows them. */
export default function AndroidAppPages() {
  useEffect(() => {
    if (keepsTripsOnPhone()) refreshAppState().catch(console.error);
  }, []);

  if (!keepsTripsOnPhone()) return <Navigate to="/" replace />;
  return (
    <Routes>
      <Route path="start" element={<StartPage />} />
      <Route path="connect" element={<ConnectPage />} />
      <Route path="unreachable" element={<UnreachablePage />} />
      <Route path="backup" element={<BackupPage />} />
      <Route path="copy" element={<CopyPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
