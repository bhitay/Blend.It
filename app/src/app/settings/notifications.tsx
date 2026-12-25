import { Redirect } from 'expo-router';

/** Moved into Settings → תזכורות (old links and emails still land there). */
export default function Moved() {
  return <Redirect href="/settings/reminders" />;
}
