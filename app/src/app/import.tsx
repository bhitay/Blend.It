// The old Import tab's address (links in reminder emails already sent): on to the upload screen.

import { Redirect, useLocalSearchParams } from 'expo-router';

export default function OldImport() {
  const { accountId, kind } = useLocalSearchParams<{ accountId?: string; kind?: string }>();
  return <Redirect href={{ pathname: '/upload', params: { ...(accountId ? { accountId } : {}), ...(kind ? { kind } : {}) } }} />;
}
