// The admin screen: every user, when they signed up and last signed in, and how many accounts and
// files they have. Counts only. Reached from "ניהול" in the menu, which only the admin sees; the
// server (api/admin.ts) refuses anyone else, so opening this address directly shows "אין הרשאה".

import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Card, colors, ErrorText, Loading, Screen, Text, styles } from '@/components/ui';
import type { AdminUserRow } from '@/lib/admin';
import { fetchAdminUsers } from '@/lib/api';
import { formatDate } from '@/lib/format';

export default function AdminScreen() {
  const [users, setUsers] = useState<AdminUserRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Loaded once when the screen opens.
  useEffect(() => {
    let alive = true;
    fetchAdminUsers().then(
      (u) => alive && setUsers(u),
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
    };
  }, []);

  if (error) return <Screen><ErrorText>{error}</ErrorText></Screen>;
  if (!users) return <Loading />;

  const active = users.filter((u) => u.last_sign_in_at && Date.now() - Date.parse(u.last_sign_in_at) < 30 * 864e5).length;
  return (
    <Screen>
      <Text style={styles.muted}>{`${users.length} משתמשים, ${active} נכנסו ב-30 הימים האחרונים`}</Text>
      {users.map((u) => (
        <Card key={u.id} style={{ gap: 6 }}>
          <Text style={{ fontWeight: '700', fontSize: 16 }}>{u.email ?? 'בלי אימייל'}</Text>
          <View style={styles.row}>
            <Text style={styles.muted}>נרשם</Text>
            <Text>{formatDate(u.created_at)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.muted}>כניסה אחרונה</Text>
            <Text>{u.last_sign_in_at ? formatDate(u.last_sign_in_at) : 'עוד לא נכנס'}</Text>
          </View>
          <View style={[styles.row, { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8, marginTop: 2 }]}>
            <Text style={styles.muted}>{`${u.accounts} חשבונות`}</Text>
            <Text style={styles.muted}>{`${u.files} קבצים שהועלו`}</Text>
          </View>
        </Card>
      ))}
    </Screen>
  );
}
