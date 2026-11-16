# Keep keyboard camera changes instant

- Status: DONE
- Commit at audit: 2f0dc3b
- Severity: HIGH
- Category: Accessibility / Purpose & frequency
- Scope: Home/Discover and required shared theme/shell only

## Problem

The previous shared Leaflet map flies to an active location without knowing whether the action came from keyboard.

## Target and implementation

frontend/src/features/home/components/discover/DiscoverMap.tsx uses jumpTo for selectionMode=keyboard and prefers-reduced-motion; pointer selection uses interruptible flyTo. Header input/filter actions mark selection as keyboard; details jump behind the modal. Existing Explore is outside this change.

## Conventions and boundaries

CSS tokens live in frontend/src/shared/styles/tokens.css. New composition is scoped by .map-first-shell and .map-first-home; engine code remains in Home components/discover. Do not edit Python, Supabase, other feature pages, or add an animation library. Geographic flyTo is a purposeful camera transition, not a recurring decorative UI entrance.

## Verification

Run npm.cmd --prefix frontend run build and npm.cmd --prefix frontend test. Browser QA: select cards/markers by mouse and Enter; rapidly retarget the map; expand/collapse AI with text retained; navigate tabs by arrows; resize 1440/1280/1024/390. With reduced-motion, camera jumps and image movement is absent. Slow-motion inspection should show no popover growth from scale(0) and no map-width tween.

Code and headless Edge verified. Native WebView2 and real mid-range GPU/frame-time profiling remain unverified; do not infer universal 60fps from this result.
