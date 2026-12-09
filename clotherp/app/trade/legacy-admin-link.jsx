'use client';

import { useEffect } from 'react';

export default function LegacyAdminLink({ view, section }) {
  const target = '/trade?' + new URLSearchParams({ view, section });
  useEffect(() => { window.location.replace(target + window.location.hash); }, [target]);
  return <main><a href={target}>Open Hoor Fashion admin</a></main>;
}
