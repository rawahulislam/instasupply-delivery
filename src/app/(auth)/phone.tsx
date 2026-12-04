import { router } from 'expo-router';
import { ArrowRight, Smartphone } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { AuthShell } from '@/components/AuthShell';
import { Banner, Button, Field } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { linkPhone, normalizePhone } from '@/lib/authFlow';
import { space } from '@/theme';

export default function Phone() {
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const e164 = normalizePhone(phone);
    if (!e164) {
      setError('Enter a full phone number, for example 416 555 0101.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await linkPhone(e164);
      router.push({ pathname: '/code', params: { phone: e164, mode: 'link' } });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Add your phone" subtitle="Every sign-in needs a code sent to this number." step="Step 2 of 3">
      <View style={{ gap: space(4) }}>
        {error ? <Banner tone="danger" title="Phone not added" body={error} /> : null}
        <Field
          label="Mobile number"
          icon={Smartphone}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          autoComplete="tel"
          placeholder="+1 416 555 0101"
          hint="Canada and US numbers can skip the +1."
        />
        <Button title="Send code" icon={ArrowRight} onPress={submit} loading={busy} disabled={phone.length < 7} />
      </View>
    </AuthShell>
  );
}
