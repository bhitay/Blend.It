import { EmailReminders, ReportReminders } from '@/components/ReminderSettings';
import { Screen, SectionTitle } from '@/components/ui';

/** Settings → תזכורות: email on/off first, then every report with how often and how early. */
export default function ReminderSettings() {
  return (
    <Screen>
      <EmailReminders />
      <SectionTitle>הדוחות</SectionTitle>
      <ReportReminders />
    </Screen>
  );
}
