import { LogOut, Mail, ShieldCheck, Smartphone, User } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Button, Card, Divider, IconBadge, Pill, Row, Screen, Txt } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { maskPhone } from '@/lib/authFlow';
import { colors, space } from '@/theme';

function Line({ icon, label, value }: { icon: typeof Mail; label: string; value: ReactNode }) {
  const Icon = icon;
  return (
    <Row style={{ gap: space(3), paddingVertical: space(3) }}>
      <Icon size={18} color={colors.muted} />
      <Txt color={colors.muted} style={{ width: 76 }}>
        {label}
      </Txt>
      <View style={{ flex: 1, alignItems: 'flex-end' }}>
        {typeof value === 'string' ? (
          <Txt numberOfLines={1} style={{ textAlign: 'right' }}>
            {value}
          </Txt>
        ) : (
          value
        )}
      </View>
    </Row>
  );
}

export function AccountScreen({ onSignOut }: { onSignOut?: () => Promise<void> }) {
  const { session, profile, signOut } = useAuth();
  const user = session?.user;
  return (
    <Screen scroll>
      <View style={{ gap: space(6), paddingTop: space(4) }}>
        <Txt variant="display">Account</Txt>
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space(4) }}>
          <IconBadge icon={User} size={56} />
          <View style={{ flex: 1, gap: 6 }}>
            <Txt variant="title">{profile?.full_name || 'No name'}</Txt>
            <Pill label={profile?.role === 'driver' ? 'Driver' : 'Customer'} color={colors.accent} />
          </View>
        </Card>
        <Card style={{ paddingVertical: space(1) }}>
          <Line icon={Mail} label="Email" value={user?.email ?? ''} />
          <Divider />
          <Line icon={Smartphone} label="Phone" value={user?.phone ? maskPhone(user.phone) : 'Not set'} />
          <Divider />
          <Line icon={ShieldCheck} label="Sign-in" value={<Pill label="Password + phone code" icon={ShieldCheck} color={colors.success} style={{ alignSelf: 'flex-end' }} />} />
        </Card>
        <Button
          title="Sign out"
          kind="danger"
          icon={LogOut}
          onPress={async () => {
            await onSignOut?.();
            await signOut();
          }}
        />
      </View>
    </Screen>
  );
}
