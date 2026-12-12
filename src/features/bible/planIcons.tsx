import React from 'react';

// Reading plan illustrations (Marius, Dec 12): a small line drawing of the story or subject of each plan, not just an
// icon. All drawn for this app on a 64x64 grid in one stroke style; colour comes from currentColor.
const art: Record<string, React.ReactNode> = {
  // The Life of Jesus
  john: <><path d="M8 46c8-4 16-4 24 0c8-4 16-4 24 0v10c-8-4-16-4-24 0c-8-4-16-4-24 0z" /><path d="M32 46v10" /><path d="M32 36V20M24 38l-5-8M40 38l5-8M17 42l-8-4M47 42l8-4" /></>,
  parables: <><path d="M4 50c18-6 38-6 56 0M4 58c18-6 38-6 56 0" /><path d="M16 47v-6m0 3c-2-2-4-2-5-1m5 1c2-2 4-2 5-1M32 45v-7m0 3c-2-2-4-2-5-1m5 1c2-2 4-2 5-1M48 47v-6m0 3c-2-2-4-2-5-1m5 1c2-2 4-2 5-1" /><path d="M42 8c-4 0-7 5-7 10s3 7 8 7 8-2 8-7-4-10-7-10zM40 8l2-3 2 3" /><path d="M33 28v.01M29 32v.01M26 36v.01M32 34v.01" /></>,
  'seven-words': <><path d="M4 56c8-8 18-11 28-11s20 3 28 11" /><path d="M32 46V8M23 18h18M14 51V30M9 35h10M50 51V30M45 35h10" /></>,
  'miracles-of-jesus': <><path d="M10 34h44l-5 20H15z" /><path d="M14 42h36M16 48h32" /><path d="M16 34c0-6 8-6 8 0M26 34c0-7 10-7 10 0M38 34c0-6 8-6 8 0" /><path d="M20 20c6-6 14-6 20 0c-6 6-14 6-20 0zM40 20l6-4v8z" /><circle cx="25" cy="19" r=".6" /></>,
  gospels: <><path d="M6 54h52" /><path d="M10 20h10v34H10zM22 20h10v34H22zM34 20h10v34H34zM46 20h10v34H46z" /><path d="M15 27v8M12.5 30h5M27 27v8M24.5 30h5M39 27v8M36.5 30h5M51 27v8M48.5 30h5" /></>,
  'sermon-on-the-mount': <><path d="M4 50L24 22l8 10 6-6 22 24" /><circle cx="24" cy="12" r="3" /><path d="M24 15v7M24 18l-5-4M24 18l5-4" /><circle cx="10" cy="54" r="2" /><circle cx="20" cy="55" r="2" /><circle cx="30" cy="54" r="2" /><circle cx="40" cy="55" r="2" /><circle cx="50" cy="54" r="2" /><path d="M6 61a4 4 0 0 1 8 0M16 62a4 4 0 0 1 8 0M26 61a4 4 0 0 1 8 0M36 62a4 4 0 0 1 8 0M46 61a4 4 0 0 1 8 0" /></>,
  'resurrection-great-commission': <><path d="M4 56c4-18 14-28 28-28s24 10 28 28" /><path d="M22 56V46a8 8 0 0 1 16 0v10" /><circle cx="48" cy="50" r="6" /><circle cx="14" cy="14" r="5" /><path d="M14 4v2M14 22v2M4 14h2M22 14h2M7 7l1.5 1.5M19.5 19.5 21 21M21 7l-1.5 1.5M8.5 19.5 7 21" /></>,
  // Bible People
  'characters-major': <><circle cx="16" cy="28" r="5" /><circle cx="32" cy="22" r="6" /><circle cx="48" cy="28" r="5" /><path d="M6 52c0-8 4-14 10-14s10 6 10 14M20 52c0-10 5-18 12-18s12 8 12 18M38 52c0-8 4-14 10-14s10 6 10 14M4 52h56" /></>,
  'characters-minor': <><circle cx="14" cy="16" r="3" /><circle cx="32" cy="16" r="3" /><circle cx="50" cy="16" r="3" /><circle cx="14" cy="38" r="3" /><circle cx="32" cy="38" r="3" /><circle cx="50" cy="38" r="3" /><path d="M8 28a6 6 0 0 1 12 0M26 28a6 6 0 0 1 12 0M44 28a6 6 0 0 1 12 0M8 50a6 6 0 0 1 12 0M26 50a6 6 0 0 1 12 0M44 50a6 6 0 0 1 12 0" /></>,
  'women-of-the-bible': <><circle cx="28" cy="16" r="4" /><path d="M22 22c0-9 12-11 14-2" /><path d="M24 22l-6 34h22l-6-34" /><path d="M41 14c-2 0-3 2-2 4l-1 8c0 3 3 5 6 5s6-2 6-5l-1-8c1-2 0-4-2-4z" /><path d="M33 28l6-3" /></>,
  joseph: <><path d="M22 10h20l12 12-6 6-4-4v32H20V24l-4 4-6-6z" /><path d="M28 10l4 6 4-6" /><path d="M20 32h24M20 40h24M20 48h24" /></>,
  moses: <><path d="M4 56V18c4-3 8 3 12 0s6-2 8 0v38M60 56V18c-4-3-8 3-12 0s-6-2-8 0v38" /><path d="M7 28c3-2 6 2 9 0s4-1 6 0M7 38c3-2 6 2 9 0s4-1 6 0M7 48c3-2 6 2 9 0s4-1 6 0M57 28c-3-2-6 2-9 0s-4-1-6 0M57 38c-3-2-6 2-9 0s-4-1-6 0M57 48c-3-2-6 2-9 0s-4-1-6 0" /><circle cx="31" cy="40" r="2.5" /><path d="M31 43v8M31 51l-3 5M31 51l3 5M31 45l4-3M35 34v22" /></>,
  ruth: <><path d="M32 56V26M28 56l3-28M36 56l-3-28M24 56l7-28M40 56l-7-28M25 42h14" /><ellipse cx="32" cy="20" rx="2.5" ry="6" /><ellipse cx="25" cy="23" rx="2.5" ry="6" transform="rotate(-20 25 23)" /><ellipse cx="39" cy="23" rx="2.5" ry="6" transform="rotate(20 39 23)" /><path d="M46 10a12 12 0 0 1 12 14M58 24l2 8" /></>,
  daniel: <><circle cx="32" cy="34" r="12" /><circle cx="32" cy="34" r="20" strokeDasharray="4 3" /><circle cx="27" cy="31" r=".8" /><circle cx="37" cy="31" r=".8" /><path d="M30 37h4l-2 3zM32 40v2M28 43c2 1 6 1 8 0" /></>,
  jonah: <><path d="M6 36c0-10 10-16 24-16s22 8 22 16-8 12-22 12H14c-4 0-8-4-8-12z" /><path d="M51 36c4 0 6-4 9-8 0 6-2 12-9 12" /><circle cx="16" cy="30" r="1" /><path d="M6 38h12M26 20v-8M26 14c-1-3-4-4-6-4M26 14c1-3 4-4 6-4" /><path d="M4 54c4-3 8 3 12 0s8 3 12 0 8 3 12 0 8 3 12 0M8 60c4-3 8 3 12 0s8 3 12 0 8 3 12 0" /></>,
  david: <><path d="M18 56V10M18 10c8-2 16 4 22 12 4 6 10 8 14 6M18 56l36-28" /><path d="M24 12v38M30 14v31M36 18v23M42 24v13M48 28v5" /></>,
  // The Prophets
  prophets: <><path d="M12 10h40a3 3 0 0 1 0 6H12a3 3 0 0 1 0-6zM12 48h40a3 3 0 0 1 0 6H12a3 3 0 0 1 0-6z" /><path d="M16 16v32M48 16v32M22 24h20M22 30h16M22 36h20M22 42h12" /></>,
  'prophets-historical': <><path d="M24 6h16M24 38h16M26 6c0 10 12 12 12 16s-12 6-12 16M38 6c0 10-12 12-12 16s12 6 12 16" /><path d="M6 50h52" /><circle cx="12" cy="50" r="2" /><circle cx="24" cy="50" r="2" /><circle cx="36" cy="50" r="2" /><circle cx="48" cy="50" r="2" /><path d="M12 54v4M24 54v4M36 54v4M48 54v4" /></>,
  'messianic-prophecies': <><path d="M32 6l3 9h9l-7 6 3 9-8-5-8 5 3-9-7-6h9z" /><path d="M32 34v6M27 32l-4 8M37 32l4 8" /><path d="M4 56c8-6 16-6 24 0M36 56c8-6 16-6 24 0" /><path d="M24 56V48l8-6 8 6v8M30 56v-5h4v5" /></>,
  // Prayer
  psalms: <><path d="M8 46c8-4 16-4 24 0c8-4 16-4 24 0v10c-8-4-16-4-24 0c-8-4-16-4-24 0z" /><path d="M32 46v10" /><path d="M26 32V14l14-4v18" /><circle cx="23" cy="32" r="3" /><circle cx="37" cy="28" r="3" /></>,
  prayer: <><path d="M32 54V18c0-4-4-4-4 0l-2 14-6 10v12M32 54V18c0-4 4-4 4 0l2 14 6 10v12M16 56h32" /><path d="M32 10V4M22 13l-3-4M42 13l3-4" /></>,
  // The Church
  acts: <><path d="M8 40h48l-6 10H14z" /><path d="M32 40V8M32 10c10 4 12 18 0 26M32 8l6 2-6 2" /><path d="M4 56c4-3 8 3 12 0s8 3 12 0 8 3 12 0 8 3 12 0" /></>,
  'pauls-letters': <><path d="M16 8h26v40c0 4-4 8-8 8H10c4 0 6-4 6-8z" /><path d="M21 16h15M21 22h15M21 28h11" /><circle cx="26" cy="42" r="4" /><path d="M56 6c-8 6-14 16-16 28 6-6 14-12 16-28zM40 34l-3 5" /></>,
  'spiritual-gifts': <><path d="M12 28h40v8H12zM16 36h32v20H16zM32 28v28" /><path d="M32 28c-4-8-14-8-12-2 2 4 12 2 12 2zM32 28c4-8 14-8 12-2-2 4-12 2-12 2z" /><path d="M10 10l1.5 3 3 1.5-3 1.5L10 19l-1.5-3-3-1.5 3-1.5zM54 8l1 2 2 1-2 1-1 2-1-2-2-1 2-1z" /></>,
  'the-church': <><path d="M6 56h52M14 56V30l18-14 18 14v26" /><path d="M28 56V46a4 4 0 0 1 8 0v10M32 16V5M28 9h8" /><circle cx="32" cy="32" r="3" /></>,
  // Seasons
  'holy-week': <><path d="M32 4v14M26 9h12" /><ellipse cx="32" cy="42" rx="24" ry="10" /><ellipse cx="32" cy="42" rx="20" ry="7" transform="rotate(-8 32 42)" /><path d="M12 36l-4-5M20 33l-1-6M30 32l1-6M40 32l2-6M50 35l4-5M14 49l-4 4M24 52l-1 6M36 52l1 6M48 50l4 4" /></>,
  advent: <><path d="M4 54c10 6 46 6 56 0" /><path d="M10 52V32h8v20M22 52V28h8v24M34 52V28h8v24M46 52V32h8v20" /><path d="M14 27c2-2 2-4 0-6-2 2-2 4 0 6zM26 23c2-2 2-4 0-6-2 2-2 4 0 6zM38 23c2-2 2-4 0-6-2 2-2 4 0 6zM50 27c2-2 2-4 0-6-2 2-2 4 0 6z" /></>,
  // Worship
  'worship-spirit-truth': <><circle cx="32" cy="26" r="5" /><path d="M32 31v16M32 35l-10-14M32 35l10-14M32 47l-5 9M32 47l5 9" /><path d="M20 10l-3-4M32 9V3M44 10l3-4M11 19l-5-2M53 19l5-2" /></>,
  'psalms-worship-leaders': <><circle cx="24" cy="44" r="10" /><circle cx="33" cy="36" r="7" /><circle cx="26" cy="42" r="3" /><path d="M36 32l16-16M50 12l4 4 3-3-4-4z" /><path d="M10 10v10M10 10l6-2v10" /><circle cx="8" cy="20" r="2" /><circle cx="14" cy="18" r="2" /></>,
  'levites-temple-musicians': <><path d="M10 50L42 18M54 50L22 18" /><path d="M42 18l1-10 9 9zM22 18l-1-10-9 9z" /><ellipse cx="32" cy="56" rx="10" ry="3" /><path d="M32 53v-3" /></>,
  'names-of-god': <><path d="M8 56h48" /><path d="M16 56c-6 0-8-8-2-10-4-6 4-12 10-8 2-6 12-6 14 0 6-4 14 2 10 8 6 2 4 10-2 10" /><path d="M24 36c-4-6 0-10 2-16 2 6 6 8 4 16M33 34c-2-8 2-12 4-20 2 6 4 12 0 20M42 38c0-6 4-8 4-12 2 4 2 8-2 12" /></>,
  // Christian Living
  'servant-leadership': <><path d="M10 40h40c0 10-8 16-20 16S10 50 10 40z" /><path d="M16 45c4-2 8 2 12 0s8 2 12 0" /><path d="M8 10h20M10 10v18l4-2 4 2 4-2 4 2V10" /><path d="M42 10h10v12a5 5 0 0 1-10 0zM52 13c4 0 4 6 0 6M42 12l-4-2M38 12q-3 10-4 22" /></>,
  'fruit-of-the-spirit': <><circle cx="24" cy="28" r="4" /><circle cx="32" cy="28" r="4" /><circle cx="40" cy="28" r="4" /><circle cx="28" cy="35" r="4" /><circle cx="36" cy="35" r="4" /><circle cx="32" cy="42" r="4" /><circle cx="24" cy="42" r="4" /><circle cx="40" cy="42" r="4" /><circle cx="28" cy="49" r="4" /><circle cx="36" cy="49" r="4" /><circle cx="32" cy="56" r="4" /><path d="M32 24V12c4-4 10-4 14 0M38 10c6-6 16-4 16 2-6 4-12 4-16-2zM26 14c-4-2-6 2-4 4" /></>,
  'proverbs-in-a-month': <><path d="M10 44c0-6 10-10 24-10h12l8-4-2 8c-4 6-14 10-28 10-8 0-14-1-14-4z" /><path d="M10 42c-6-2-6-10 0-10M24 54h16M32 48v6" /><path d="M54 24c-3-4-2-8 0-12 2 4 4 8 0 12z" /><path d="M54 6V3M46 12l-3-2M62 12l-2 1" /></>,
  'spiritual-habits': <><path d="M6 48c5-3 10-3 15 0c5-3 10-3 15 0v8c-5-3-10-3-15 0c-5-3-10-3-15 0zM21 48v8" /><path d="M40 30h16v12a8 8 0 0 1-16 0zM56 33c4 0 4 6 0 6" /><path d="M44 24c-2-3 2-5 0-8M50 24c-2-3 2-5 0-8" /><circle cx="16" cy="18" r="5" /><path d="M16 8v2M16 26v2M6 18h2M24 18h2" /></>,
  'family-relationships': <><path d="M8 30L32 10l24 20M14 26v30h36V26M44 20v-8h5v12" /><path d="M32 47c-6-4-8-8-6-11 2-2 5-1 6 1 1-2 4-3 6-1 2 3 0 7-6 11z" /></>,
  'money-work-generosity': <><path d="M8 34h28v22H8zM16 34h12" /><circle cx="22" cy="20" r="5" /><path d="M22 18v4" /><ellipse cx="48" cy="52" rx="8" ry="3" /><ellipse cx="48" cy="46" rx="8" ry="3" /><ellipse cx="48" cy="40" rx="8" ry="3" /><path d="M40 40v12M56 40v12" /></>,
  'sharing-your-faith': <><path d="M4 34h36l-6 10H10z" /><path d="M22 34V12M22 14l10 16H22" /><path d="M38 36l18 8-6 14-14-4zM44 39l-5 16M50 42l-6 14M38 46l16 3" /><path d="M4 56c4-3 8 3 12 0s8 3 12 0" /></>,
  'identity-in-christ': <><path d="M32 58c-14-9-20-18-16-25 4-6 12-6 16 0 4-6 12-6 16 0 4 7-2 16-16 25z" /><path d="M20 24l4-12 8 8 8-8 4 12zM32 37v12M27 42h10" /></>,
  'standing-firm': <><path d="M32 6l18 6v14c0 14-8 22-18 28-10-6-18-14-18-28V12z" /><path d="M32 16v24M24 25h16" /></>,
  // Foundations of the Faith
  'new-believer-basics': <><path d="M8 52c8-4 40-4 48 0M32 50V30" /><path d="M32 38c-10 0-14-6-14-12 8 0 14 4 14 12zM32 32c8 0 12-6 12-12-8 0-12 4-12 12z" /><circle cx="50" cy="12" r="4" /><path d="M50 4v2M50 18v2M42 12h2M56 12h2" /></>,
  'what-we-believe': <><path d="M8 20L32 8l24 12zM10 22h44M16 24v26M26 24v26M38 24v26M48 24v26M8 52h48M6 56h52" /></>,
  'holy-spirit': <><path d="M8 38c6 0 10-2 14-6 4-4 8-6 12-6 3 0 5 2 6 4l6 1-5 3c0 8-6 14-16 14-6 0-12-2-17-6l-6 1z" /><path d="M24 30c-2-8 2-16 12-20-2 8 0 14 4 18" /><circle cx="38" cy="29" r=".8" /><path d="M46 31l8 3M50 32c1-3 4-4 6-3-1 3-4 4-6 3z" /><path d="M20 54v6M32 52v8M44 54v6" /></>,
  'baptism-communion': <><path d="M18 8h20c0 12-4 18-10 18S18 20 18 8zM28 26v14M20 44h16M22 40h12" /><path d="M38 58c0-6 6-10 12-10s12 4 12 10zM45 52l2-2M51 51l2-2" /><path d="M8 40c-4 6-4 10 0 12 4-2 4-6 0-12z" /></>,
  'big-story-of-the-bible': <><path d="M4 56h56M12 56V42" /><circle cx="12" cy="34" r="8" /><path d="M42 56V36h6v-6h6v26M48 30v-4M58 56V40" /><path d="M20 52c8-6 14 2 20-4" strokeDasharray="2 4" /></>,
};
const fallback = <><path d="M8 46c8-4 16-4 24 0c8-4 16-4 24 0v10c-8-4-16-4-24 0c-8-4-16-4-24 0z" /><path d="M32 46v10" /></>;

export function PlanIcon({ planId, className, strokeWidth = 2 }: { planId: string; className?: string; strokeWidth?: number }) {
  return <svg aria-hidden="true" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className}>
    {art[planId] ?? fallback}
  </svg>;
}

export const plansWithArt = Object.keys(art);
