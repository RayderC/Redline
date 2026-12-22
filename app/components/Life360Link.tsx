"use client";

import { useEffect, useState } from "react";

const PLAY = "https://play.google.com/store/apps/details?id=com.life360.android.safetymapd";
// Android opens the app when it can, and Google Play when it can't. Life360 publishes no such link for iPhones, so
// those get its App Store page, which has an Open button.
const ANDROID = `intent://open#Intent;scheme=life360;package=com.life360.android.safetymapd;S.browser_fallback_url=${encodeURIComponent(PLAY)};end`;
const IPHONE = "https://apps.apple.com/app/id384830320";

/** A small way over to the group's Life360 circle. Only on phones: that's where the app is. Nothing is shared with it. */
export default function Life360Link() {
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => {
    const ua = navigator.userAgent;
    setHref(/Android/i.test(ua) ? ANDROID : /iPhone|iPad|iPod/i.test(ua) ? IPHONE : null);
  }, []);
  return href && <a className="text-link life360-link" href={href}>Open Life360</a>;
}
