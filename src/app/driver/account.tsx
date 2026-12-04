import { AccountScreen } from '@/components/AccountScreen';
import { useAuth } from '@/lib/auth';
import { clearPushToken } from '@/lib/push';
import { stopTracking } from '@/lib/tracking';

export default function DriverAccount() {
  const { profile } = useAuth();
  return (
    <AccountScreen
      onSignOut={async () => {
        await stopTracking().catch(() => {});
        if (profile) await clearPushToken(profile.id).catch(() => {});
      }}
    />
  );
}
