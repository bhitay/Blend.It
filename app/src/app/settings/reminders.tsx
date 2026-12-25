import { EmailReminders, ReportReminders } from '@/components/ReminderSettings';
import { Screen } from '@/components/ui';

/** Settings → תזכורות: email on/off first, then every report with how often and how early. */
export default function ReminderSettings() {
  return (
    <Screen>
      <EmailReminders />
      <ReportReminders />
    </Screen>
  );
}
