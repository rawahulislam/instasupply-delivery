import { Link, router } from 'expo-router';
import { ArrowRight, Lock, Mail } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { AuthShell } from '@/components/AuthShell';
import { Banner, Button, Field, Txt } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { signInWithPassword } from '@/lib/authFlow';
import { colors, space } from '@/theme';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const next = await signInWithPassword(email, password);
      if (next.step === 'login_code') router.push({ pathname: '/code', params: { phone: next.phone, mode: 'login' } });
      else if (next.step === 'link_phone') router.push('/phone');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Welcome back" subtitle="Sign in with your email and password. We will then text you a code." step="Step 1 of 2">
      <View style={{ gap: space(4) }}>
        {error ? <Banner tone="danger" title="Could not sign in" body={error} /> : null}
        <Field
          label="Email"
          icon={Mail}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          placeholder="you@company.com"
        />
        <Field
          label="Password"
          icon={Lock}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="password"
          placeholder="Your password"
          onSubmitEditing={submit}
        />
        <Button title="Continue" icon={ArrowRight} onPress={submit} loading={busy} disabled={!email || !password} />
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
          <Txt color={colors.muted}>New customer?</Txt>
          <Link href="/sign-up">
            <Txt color={colors.accent} style={{ fontWeight: '600' }}>
              Create an account
            </Txt>
          </Link>
        </View>
      </View>
    </AuthShell>
  );
}
