# BlendIt: notes for Claude

## Every new feature or screen
- **Keep the in-app assistant in sync.** Update its help text in `app/api/chat.ts` (the `How the app works` part of `SYSTEM`): where the feature is, and its steps.
- If it has a screen the assistant should be able to open, add the screen to `SCREENS` in `app/src/lib/chat.ts`.
- Do this in the same PR as the feature.
- Bump `APP_VERSION` in `app/src/lib/version.ts`.
- New migrations: add a line to `SETUP.md`. Security-relevant changes: add a section to `SECURITY.md` with how it was tested.

## Privacy rules (always)
- Never send account names or numbers to the AI.
- Never store or send ID or policy numbers.
- Emails contain no amounts.
- All amounts on screen go through `PrivateText`.
