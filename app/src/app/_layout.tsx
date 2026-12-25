import { DarkTheme, DefaultTheme, LocaleProvider, Stack, ThemeProvider as NavigationTheme } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { I18nManager, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Button, Card, colors, fonts, Loading, Screen, Text, styles } from '@/components/ui';
import { PrivacyToggle } from '@/components/PrivateText';
import LockScreen from '@/components/LockScreen';
import { DueReportsProvider } from '@/lib/dueReports';
import { PrivacyProvider, usePrivacy } from '@/lib/privacy';
import { SessionProvider, useSession } from '@/lib/session';
import { ThemeProvider } from '@/lib/theme';
import { isConfigured } from '@/lib/supabase';
import NotConfigured from '@/components/NotConfigured';

// Hebrew UI: lay everything out right-to-left. Native builds also force this via the
// expo-localization plugin (app.json); in Expo Go it applies from the second launch.
if (Platform.OS === 'web') {
  document.documentElement.dir = 'rtl';
  document.documentElement.lang = 'he';
  // RN-web's I18nManager always says LTR, so the navigation headers drew the back arrow
  // pointing left. Navigation reads its direction from here: report RTL so it points right.
  I18nManager.getConstants = () => ({ isRTL: true, doLeftAndRightSwapInRTL: true });
} else if (!I18nManager.isRTL) {
  I18nManager.allowRTL(true);
  I18nManager.forceRTL(true);
}

// A page opened directly (a link, or after the app redraws in the other theme) has the tabs behind it.
export const unstable_settings = { initialRouteName: '(tabs)' };

function RootNavigator() {
  const { loading, session, household, mfaRequired, loadError, refreshHousehold } = useSession();
  const { locked } = usePrivacy();
  if (!isConfigured) return <NotConfigured />;
  if (loading) return <Loading />;
  if (session && !mfaRequired && !household && loadError) {
    return <LoadFailed message={loadError} onRetry={refreshHousehold} />;
  }

  const signedIn = Boolean(session);
  const verified = signedIn && !mfaRequired;
  const ready = verified && Boolean(household);
  // The lock covers the app instead of replacing it, so unlocking returns to the same page,
  // scroll position and back stack (only a full close of the app starts over).
  const covered = locked && !mfaRequired;

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }} aria-hidden={covered} pointerEvents={covered ? 'none' : 'auto'}>
        {/* Navigation's own text direction (back arrow, slide direction): right to left. The
            container above reads it from I18nManager before the web patch here takes effect. */}
        <LocaleProvider direction="rtl">
          <Stack
            screenOptions={{
              headerTitleAlign: 'center',
              headerStyle: { backgroundColor: colors.bg },
              headerTitleStyle: { fontFamily: fonts.display, fontWeight: '600', fontSize: 18, color: colors.text },
              headerShadowVisible: false,
              headerBackButtonDisplayMode: 'minimal',
              contentStyle: { backgroundColor: colors.bg },
              headerRight: () => <PrivacyToggle />,
            }}
          >
            <Stack.Protected guard={!signedIn}>
              <Stack.Screen name="sign-in" options={{ headerShown: false }} />
            </Stack.Protected>
            <Stack.Protected guard={signedIn && mfaRequired}>
              <Stack.Screen name="mfa-verify" options={{ headerShown: false }} />
            </Stack.Protected>
            <Stack.Protected guard={verified && !household}>
              <Stack.Screen name="onboarding" options={{ title: 'משק הבית שלכם', headerRight: () => null }} />
            </Stack.Protected>
            <Stack.Protected guard={ready}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="account/new" options={{ title: 'חשבון חדש', presentation: 'modal' }} />
              <Stack.Screen name="account/[id]" options={{ title: '' }} />
              <Stack.Screen name="account/edit" options={{ title: 'עריכת חשבון', presentation: 'modal' }} />
              <Stack.Screen name="group/[id]" options={{ title: '' }} />
              <Stack.Screen name="mfa-setup" options={{ title: 'אימות דו-שלבי', presentation: 'modal' }} />
              <Stack.Screen name="face-id" options={{ title: 'Face ID', presentation: 'modal' }} />
              <Stack.Screen name="property" options={{ title: 'הוספת דירה', presentation: 'modal' }} />
              <Stack.Screen name="category" options={{ title: 'סיווג', presentation: 'modal' }} />
              <Stack.Screen name="settings" options={{ headerShown: false }} />
              <Stack.Screen name="upload" options={{ title: 'העלאת קובץ' }} />
              <Stack.Screen name="import" options={{ title: '' }} />
              <Stack.Screen name="income" options={{ title: 'הכנסה קבועה', presentation: 'modal' }} />
              <Stack.Screen name="plans/index" options={{ title: 'תכניות לעתיד' }} />
              <Stack.Screen name="plans/edit" options={{ title: 'תכנית', presentation: 'modal' }} />
              <Stack.Screen name="insurance/policy" options={{ title: 'ביטוח', presentation: 'modal' }} />
              <Stack.Screen name="insurance/import" options={{ title: 'ייבוא מהר הביטוח', presentation: 'modal' }} />
              <Stack.Screen name="chat" options={{ title: 'עוזר', presentation: 'modal' }} />
            </Stack.Protected>
          </Stack>
        </LocaleProvider>
      </View>
      {covered ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg }}>
          <LockScreen />
        </View>
      ) : null}
    </View>
  );
}

function LoadFailed({ message, onRetry }: { message: string; onRetry: () => Promise<void> }) {
  return (
    <Screen edges={['top', 'bottom']}>
      <Card style={{ marginTop: 48 }}>
        <Text style={{ fontWeight: '700', fontSize: 18 }}>לא הצלחנו לטעון את הנתונים</Text>
        <Text style={styles.muted}>בדקו את החיבור לאינטרנט ונסו שוב. ({message})</Text>
        <Button title="לנסות שוב" onPress={() => onRetry()} />
      </Card>
    </Screen>
  );
}

/** Tab bar, headers and screen backgrounds drawn by the navigator, in the app's palette. */
function navigationTheme(dark: boolean) {
  const base = dark ? DarkTheme : DefaultTheme;
  return {
    ...base,
    dark,
    colors: { ...base.colors, primary: colors.primary, background: colors.bg, card: colors.card, text: colors.text, border: colors.border, notification: colors.negative },
  };
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <PrivacyProvider>
          <DueReportsProvider>
            <ThemeProvider>
              {(dark) => (
                // Remounting on a theme change redraws every screen in the new colors.
                <View key={dark ? 'dark' : 'light'} style={{ flex: 1, backgroundColor: colors.bg }}>
                  <StatusBar style={dark ? 'light' : 'dark'} />
                  <NavigationTheme value={navigationTheme(dark)}>
                    <RootNavigator />
                  </NavigationTheme>
                </View>
              )}
            </ThemeProvider>
          </DueReportsProvider>
        </PrivacyProvider>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
