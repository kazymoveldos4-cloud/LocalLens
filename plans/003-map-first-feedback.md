# Bound card and panel motion

- Status: DONE
- Commit at audit: 2f0dc3b
- Severity: MEDIUM
- Category: Easing / Performance / Cohesion
- Scope: Home/Discover and required shared theme/shell only

## Problem

Legacy card hover motion is not pointer-gated; shared UI motion lacks a single curve token.

## Target and implementation

Use --ease-out:cubic-bezier(0.23,1,0.32,1), --motion-fast:160ms. Card image transitions transform 200ms; press feedback scale(.97) only on fine-pointer hover media; keyboard and reduced-motion drop movement. Popovers use transform-origin:top right and opacity/transform 180ms. Never animate marker outer transforms owned by MapLibre; only the inner dot changes.

## Conventions and boundaries

CSS tokens live in frontend/src/shared/styles/tokens.css. New composition is scoped by .map-first-shell and .map-first-home; engine code remains in Home components/discover. Do not edit Python, Supabase, other feature pages, or add an animation library. Geographic flyTo is a purposeful camera transition, not a recurring decorative UI entrance.

## Verification

Run npm.cmd --prefix frontend run build and npm.cmd --prefix frontend test. Browser QA: select cards/markers by mouse and Enter; rapidly retarget the map; expand/collapse AI with text retained; navigate tabs by arrows; resize 1440/1280/1024/390. With reduced-motion, camera jumps and image movement is absent. Slow-motion inspection should show no popover growth from scale(0) and no map-width tween.

Code and headless Edge verified. Native WebView2 and real mid-range GPU/frame-time profiling remain unverified; do not infer universal 60fps from this result.
