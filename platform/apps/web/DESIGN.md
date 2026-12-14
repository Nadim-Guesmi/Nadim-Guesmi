# E-Doctour web: design plan

The product is a key. A patient holds their medical record and opens parts of it to a doctor for a while.
The interface should feel like that: calm, sure of itself, few moving parts. The only loud moments are
the ones where something opens.

## Tokens

| Name | Hex | Role |
|---|---|---|
| Night | `#072C2B` | Deepest chrome: room, footer, brand panel shadow |
| Teal | `#0B3B3A` | Chrome ground: top bar, hero, auth brand panel |
| Paper | `#FBF7F2` | Where work happens |
| Mist | `#ECF6F4` | Quiet fills: chips, filters, empty states, disabled buttons |
| Line | `#DCE6E4` | The only border colour |
| Coral | `#D9442F` | The patient's yes, and the logo dot. Nothing else. |

Type: IBM Plex Sans Arabic (Arabic, default) and IBM Plex Sans (French). One family pair, no display face.
Fluid scale: body 1rem/1.0625rem (ar), h1 clamp(1.9rem → 2.6rem), hero clamp(2.6rem → 4.25rem), weight 700 for the
hero only, 600 for every other heading. Numbers are tabular everywhere money or time appears.

Radius has a hierarchy, not one value: pill for actions and chips, 12px for inputs, 18px for cards, 28px for sheets
and the hero card.

## Layout concept: "the keyhole"

The logo's keyhole is the one graphic device. It appears large and cropped in the hero ground and in the auth brand
panel, teal on teal, so it is felt more than seen. Nothing else is decorated.

```
Landing                         Auth (desktop)                  Directory
┌──────────────────────────┐    ┌───────────┬──────────────┐    ┌───────────────────────────┐
│ ▓▓ hero (teal)  ◖keyhole │    │ teal      │  form        │    │ Find a doctor             │
│ Headline         ┌─────┐ │    │ ◖keyhole  │  role tabs   │    │ [search | spec | gov]     │
│ lede             │card │ │    │ promise   │  fields      │    │ (all · public · private)  │
│ [yes] [find]     └─────┘ │    │ 3 facts   │  [send code] │    │ ┌─────────┐ ┌─────────┐   │
├──────────────────────────┤    └───────────┴──────────────┘    │ │ doctor  │ │ doctor  │   │
│ 1 → 2 → 3 → 4 journey    │    Mobile: teal band on top,       │ │ [14:00] │ │ [09:30] │   │
│ audiences · facts        │    form below.                     │ └─────────┘ └─────────┘   │
└──────────────────────────┘                                    └───────────────────────────┘
```

Text aligns to the start edge (right in Arabic, left in French). Nothing is centred except the checkout and empty states.

## What changes

1. **Chrome:** the demo notice becomes a slim line inside the top bar on desktop and a short strip on mobile,
   saving about 30px. The mobile tab bar floats as a rounded dock with a clear active state.
2. **Page heads:** larger titles, no divider rule; the lede carries the purpose.
3. **Auth:** a split screen with a brand panel (keyhole, one promise, three facts) beside the form.
4. **Directory:** one search capsule for the three filters, sector as a segmented control. Each doctor is a card whose
   main action is the next free time ("Today 14:00"), which opens the profile with that time already chosen.
5. **Doctor profile:** on phones the booking action sticks to the bottom of the screen with the chosen time.
6. **Record:** category filters scroll sideways on one line; the welcome notice becomes a short first-steps card.
7. **Loading:** skeleton rows in place of a spinner and a line of text.
8. **Motion:** one orchestrated moment. On first view of the hero, the consent card's chips unlock one after another
   and the vault cells turn coral in step. Everything else only answers the user's actions. Reduced motion is respected.
9. **Controls:** disabled buttons use mist and muted ink rather than a faded teal; focus is a coral ring.

## Review against the generic default

The first draft added a gradient wash behind the hero and a stats strip ("10,000 patients"). Both are the default
treatment for any health start-up and say nothing true about this one. I removed them and kept the keyhole as the single
device. The second draft put every section in identical rounded cards. Only the directory and the hero card are cards now;
lists stay as quiet rows.
