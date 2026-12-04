import { router, useLocalSearchParams } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AuthShell } from '@/components/AuthShell';
import { Banner, Button, Txt } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { confirmLinkedPhone, maskPhone, resendLoginCode, verifyLoginCode } from '@/lib/authFlow';
import { supabase } from '@/lib/supabase';
import { colors, radius, space, type } from '@/theme';

const LENGTH = 6;

export default function Code() {
  const { phone, mode } = useLocalSearchParams<{ phone: string; mode: 'link' | 'login' }>();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(30);
  const input = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    const t = setInterval(() => setCooldown((c) => (c > 0 ? c - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, []);

  async function submit(value: string) {
    if (value.length !== LENGTH || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'link') {
        const next = await confirmLinkedPhone(phone, value);
        if (next.step === 'login_code') {
          setCode('');
          router.replace({ pathname: '/code', params: { phone: next.phone, mode: 'login' } });
        }
      } else {
        await verifyLoginCode(phone, value);
        router.replace('/');
      }
    } catch (e) {
      setError(errorMessage(e));
      setCode('');
      input.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setError(null);
    try {
      if (mode === 'login') await resendLoginCode(phone);
      else await supabase.auth.updateUser({ phone });
      setCooldown(30);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function startOver() {
    await supabase.auth.signOut({ scope: 'local' });
    router.replace('/sign-in');
  }

  return (
    <AuthShell
      title={mode === 'link' ? 'Confirm your phone' : 'Enter your code'}
      subtitle={`We sent a 6-digit code to ${phone ? maskPhone(phone) : 'your phone'}.`}
      step={mode === 'link' ? 'Step 3 of 3' : 'Step 2 of 2'}>
      <View style={{ gap: space(5) }}>
        {error ? <Banner tone="danger" title="Code not accepted" body={error} /> : null}
        <Pressable onPress={() => input.current?.focus()} style={styles.boxes} accessibilityLabel="Verification code">
          {Array.from({ length: LENGTH }).map((_, i) => {
            const active = i === code.length;
            return (
              <View key={i} style={[styles.box, active && styles.boxActive, code[i] ? styles.boxFilled : null]}>
                <Text style={[type.title, { color: colors.text }]}>{code[i] ?? ''}</Text>
              </View>
            );
          })}
        </Pressable>
        <TextInput
          ref={input}
          value={code}
          onChangeText={(t) => {
            const digits = t.replace(/\D/g, '').slice(0, LENGTH);
            setCode(digits);
            if (digits.length === LENGTH) submit(digits);
          }}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          autoFocus
          maxLength={LENGTH}
          style={styles.hidden}
        />
        <Button title="Verify" icon={ShieldCheck} onPress={() => submit(code)} loading={busy} disabled={code.length !== LENGTH} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Pressable onPress={resend} disabled={cooldown > 0} hitSlop={8}>
            <Txt color={cooldown > 0 ? colors.faint : colors.accent} style={{ fontWeight: '600' }}>
              {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
            </Txt>
          </Pressable>
          <Pressable onPress={startOver} hitSlop={8}>
            <Txt color={colors.muted}>Start over</Txt>
          </Pressable>
        </View>
      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  boxes: { flexDirection: 'row', justifyContent: 'space-between' },
  box: {
    width: 48,
    height: 58,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxActive: { borderColor: colors.accent },
  boxFilled: { backgroundColor: colors.raised },
  hidden: { position: 'absolute', opacity: 0, height: 1, width: 1 },
});
