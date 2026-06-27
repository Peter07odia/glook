# Weekly Planner Pill Confirmation Design

## Goal

Make weekly-planning choices and generation actions visually distinct. Users should never see topic choices mixed with `Plan now` and `Keep planning`.

## Interaction Flow

1. The initial state shows only weekly-context topics.
2. Selecting a topic shows only that topic's dependent choices.
3. Completing a valid context block moves the flow to a dedicated confirmation state.
4. The confirmation state hides all choice pills and shows:
   - A full-width primary `Plan now` action.
   - A separate secondary `Keep planning` action below it.
5. `Plan now` starts weekly generation with all selected context.
6. `Keep planning` returns to the initial topic choices while preserving selected context pills.
7. Completing another context block returns to the confirmation state.
8. Removing selected context updates validity but does not mix confirmation actions with topic choices.

## State Model

Add a `confirm` step to `WeeklyContextStep`.

- Choice steps expose `pills` only.
- The `confirm` step exposes `actions` only.
- `Plan now` is valid only in `confirm` with a complete context.
- `Keep planning` transitions from `confirm` to `topics`.

## Layout

- Selected context remains in the existing removable-pill area.
- Choice pills retain the existing wrapped layout.
- Confirmation actions use a separate container beneath selected context.
- `Plan now` spans the available width.
- `Keep planning` is visually secondary and does not share the choice-pill row.

## Testing

- Completing dress code, workday plus dress code, event, travel, special, or surprise-me context enters `confirm`.
- Confirmation exposes no choice pills.
- `Keep planning` restores topic pills and hides confirmation actions.
- `Plan now` remains unavailable before a context block is complete.
- Existing selected context survives `Keep planning`.
