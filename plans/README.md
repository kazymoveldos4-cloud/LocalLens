# Home motion audit — quick scope

Skills: emil-design-eng, improve-animations, animation-performance. User requested implementation as part of redesign.

| Plan | Priority | Status |
| --- | --- | --- |
| [Sidebar](001-map-first-sidebar.md) | 1 | DONE |
| [Camera](002-map-first-camera.md) | 2 | DONE |
| [Feedback](003-map-first-feedback.md) | 3 | DONE |

| Before | After | Why |
| --- | --- | --- |
| Home sidebar width/margin tween | Fixed rail, overlay expansion | Avoid repeated layout of map viewport |
| Camera flyTo regardless of input modality | Keyboard/reduced-motion jumpTo | Frequent keyboard actions remain immediate |
| Ungated legacy photo hover | Fine-pointer-only 200ms transform | Avoid touch false hover and layout animation |

Frequency map: search/tabs/keyboard high; card hover/selection medium; modal and sidebar opening occasional. Interruptibility: camera stop+flyTo, CSS transitions; no React state per map frame. Origin: header popovers top-right, centered modal unchanged. No scale(0), transition:all, or will-change blanket was introduced. Performance of real hardware requires a device recording.
