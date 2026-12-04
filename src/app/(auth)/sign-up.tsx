import { router } from 'expo-router';
import { ArrowRight, Lock, Mail, User } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { AuthShell } from '@/components/AuthShell';
import { Banner, Button, Field } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { signUp } from '@/lib/authFlow';
import { space } from '@/theme';

export default function SignUp() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const next = await signUp(name, email, password);
      if (next.step === 'confirm_email') setNotice('Check your inbox to confirm your email, then sign in.');
      else router.replace('/phone');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Create account" subtitle="Customer accounts only. Drivers are added by InstaSupply." step="Step 1 of 3">
      <View style={{ gap: space(4) }}>
        {error ? <Banner tone="danger" title="Could not create account" body={error} /> : null}
        {notice ? <Banner tone="info" title="Almost there" body={notice} /> : null}
        <Field label="Full name" icon={User} value={name} onChangeText={setName} autoComplete="name" placeholder="Alex Chen" />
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
          autoComplete="new-password"
          placeholder="At least 10 characters, letters and numbers"
        />
        <Button
          title="Continue"
          icon={ArrowRight}
          onPress={submit}
          loading={busy}
          disabled={name.trim().length < 2 || !email || password.length < 10}
        />
        <Button title="I already have an account" kind="ghost" onPress={() => router.back()} />
      </View>
    </AuthShell>
  );
}
