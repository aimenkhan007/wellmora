import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BRAND, PRIVACY_LINE } from '@wellmora/shared';
import { useAuth } from '../src/lib/auth';
import { Button, Card, DemoBanner, Text } from '../src/components/ui';
import { colors, font, radius } from '../src/theme';

function Field(props: { label: string; value: string; onChangeText: (v: string) => void; secure?: boolean; placeholder?: string; keyboard?: 'email-address' | 'default'; testID?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text weight="semibold" style={{ fontSize: 14, color: '#2F4A46' }}>
        {props.label}
      </Text>
      <TextInput
        testID={props.testID}
        accessibilityLabel={props.label}
        value={props.value}
        onChangeText={props.onChangeText}
        secureTextEntry={props.secure}
        placeholder={props.placeholder}
        placeholderTextColor={colors.faint}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType={props.keyboard ?? 'default'}
        style={{
          borderWidth: 1.5,
          borderColor: colors.border,
          borderRadius: radius.md,
          paddingHorizontal: 14,
          minHeight: 48,
          fontFamily: font.regular,
          fontSize: 16,
          color: colors.ink,
          backgroundColor: '#fff',
        }}
      />
    </View>
  );
}

export default function Login() {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('maya@wellmora.demo');
  const [password, setPassword] = useState('wellmora-demo');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dob, setDob] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      if (mode === 'in') await signIn(email.trim(), password);
      else {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) throw new Error('Date of birth must look like 1990-04-21');
        await signUp({ email: email.trim(), password, firstName: firstName.trim(), lastName: lastName.trim(), dob });
      }
    } catch (e: any) {
      setError(e?.message ?? 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 18, maxWidth: 480, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: 'center', gap: 8, marginTop: 24 }}>
            <View style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center' }}>
              <Text weight="bold" style={{ color: '#fff', fontSize: 26 }}>
                W
              </Text>
            </View>
            <Text weight="bold" accessibilityRole="header" style={{ fontSize: 28 }}>
              {BRAND}
            </Text>
            <Text style={{ color: colors.muted, textAlign: 'center' }}>Video visits, refills and results from your care team.</Text>
          </View>

          <View style={{ flexDirection: 'row', backgroundColor: colors.segment, borderRadius: radius.md, padding: 4 }} accessibilityRole="tablist">
            {(['in', 'up'] as const).map((m) => (
              <Pressable
                key={m}
                accessibilityRole="tab"
                aria-selected={mode === m}
                onPress={() => setMode(m)}
                style={{ flex: 1, minHeight: 44, justifyContent: 'center', paddingVertical: 10, borderRadius: radius.sm, backgroundColor: mode === m ? '#fff' : 'transparent', alignItems: 'center' }}
              >
                <Text weight="semibold" style={{ color: mode === m ? colors.deepTeal : colors.muted }}>
                  {m === 'in' ? 'Sign in' : 'Create account'}
                </Text>
              </Pressable>
            ))}
          </View>

          <Card style={{ gap: 14 }}>
            {mode === 'up' ? (
              <>
                <Field label="First name" value={firstName} onChangeText={setFirstName} />
                <Field label="Last name" value={lastName} onChangeText={setLastName} />
                <Field label="Date of birth" value={dob} onChangeText={setDob} placeholder="1990-04-21" />
              </>
            ) : null}
            <Field label="Email" value={email} onChangeText={setEmail} keyboard="email-address" testID="email" />
            <Field label="Password" value={password} onChangeText={setPassword} secure testID="password" />
            {error ? (
              <Text accessibilityRole="alert" style={{ color: colors.red }}>
                {error}
              </Text>
            ) : null}
            <Button title={mode === 'in' ? 'Sign in' : 'Create account'} onPress={submit} loading={busy} testID="submit" />
          </Card>

          <Card style={{ backgroundColor: '#EEF7F5', gap: 4 }}>
            <Text weight="semibold">Demo account</Text>
            <Text style={{ color: colors.muted }}>maya@wellmora.demo / wellmora-demo (filled in for you). All data in this app is invented.</Text>
          </Card>
          <Text style={{ color: colors.faint, fontSize: 12, textAlign: 'center' }}>{PRIVACY_LINE}</Text>
          <DemoBanner />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
