import { useSearchParams } from 'react-router-dom';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { useAppState } from '@/lib/androidApp';
import { AddressView } from './AddressView';
import { PlaceView } from './PlaceView';

export function ConnectPage() {
  const state = useAppState();
  const [params] = useSearchParams();
  const address = params.get('view') === 'address' || state?.mode === 'new';

  return (
    <AuthLayout>
      {state &&
        (address ? (
          <AddressView
            state={state}
            initialAddress={params.get('from') === 'unreachable' ? (state.serverOrigin ?? '') : ''}
          />
        ) : (
          <PlaceView state={state} />
        ))}
    </AuthLayout>
  );
}
