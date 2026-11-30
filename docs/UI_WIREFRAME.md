# Guardian AI — Wireframe Specification

## 1. Existing project constraints

- Next.js `14.2.15`
- App Router under `C:\Users\05092025\Desktop\X4_GuardianAI\app`
- React `18.3.1`
- Existing UI: minimal inline styles only
- Existing backend routes:
  - `POST /api/screen`
  - `POST /api/analyze`
  - `POST /api/verify`
  - `POST /api/dossier`
  - `POST /api/reset-demo`
- Existing data concepts:
  - Wallet balance
  - Transactions
  - Guardian links
  - Risk verdicts: `allow`, `review`, `block`
  - AI risk analysis
  - Verification questions
  - Crime dossiers
  - Blacklisted accounts and phone numbers
- Do not modify:
  - `C:\Users\05092025\Desktop\X4_GuardianAI\lib\types.ts`
  - `C:\Users\05092025\Desktop\X4_GuardianAI\lib\rules.ts`
  - `C:\Users\05092025\Desktop\X4_GuardianAI\lib\store.ts`
- No new dependencies.

---

# Global UI foundation

## Visual direction

| Token | Usage |
|---|---|
| Navy | Main text, navigation, primary buttons |
| White | Cards, page background surfaces |
| Light gray | Page background, borders, inactive states |
| Teal | Safe state, active navigation, positive actions |
| Amber | Review state, caution |
| Red | Blocked or dangerous state only |

Suggested visual values:

```text
Navy:       #102A43
Navy dark:  #071B2C
Teal:       #0F9D8A
Teal light: #E7F7F4
Gray 50:    #F7F9FB
Gray 100:   #EEF2F5
Gray 300:   #CBD5DE
Gray 600:   #52606D
White:      #FFFFFF
Amber:      #D97706
Amber light:#FFF7E6
Red:        #C2413B
Red light:  #FDECEC
```

## Global shell

### Desktop

```text
┌──────────────────────────────────────────────────────────────┐
│ Guardian AI logo          Search/help       Bell   Profile   │
├───────────────┬──────────────────────────────────────────────┤
│               │                                              │
│ Main nav      │ Page content                                 │
│               │                                              │
│ Dashboard     │                                              │
│ Transfer      │                                              │
│ AI Protection │                                              │
│ Guardian      │                                              │
│ Crime Dossier │                                              │
│               │                                              │
│ Settings      │                                              │
└───────────────┴──────────────────────────────────────────────┘
```

- Sidebar width: approximately `240px`
- Main content max width: approximately `1280px`
- Header height: approximately `72px`
- Content padding: `24–32px`

### Mobile

```text
┌──────────────────────────────┐
│ Menu   Guardian AI     Bell  │
├──────────────────────────────┤
│                              │
│ Page content                 │
│                              │
├──────────────────────────────┤
│ Home Transfer AI Guard More  │
└──────────────────────────────┘
```

- Sidebar becomes drawer.
- Bottom navigation contains five primary destinations:
  - Home
  - Transfer
  - AI Protection
  - Guardian
  - More
- Cards stack vertically.
- Tables become cards or horizontally scrollable lists.
- Primary actions remain visible without excessive scrolling.

## Reusable components

### `AppShell`

Responsibilities:

- Desktop sidebar
- Mobile header
- Mobile bottom navigation
- Active route state
- Global page background

### `TopBar`

Contains:

- Page title or breadcrumb
- Help button
- Notification button
- User profile menu

### `PageHeader`

Contains:

- Eyebrow or breadcrumb
- Page title
- Supporting description
- Optional primary action
- Optional secondary action

### `Card`

Variants:

- Default
- Highlighted
- Warning
- Danger
- Success

### `StatusBadge`

Statuses:

- `Safe`
- `Review`
- `Blocked`
- `Pending`
- `Completed`
- `Failed`

Color rule:

- Teal for safe and completed
- Amber for review and pending
- Red for blocked
- Gray for neutral

### `MetricCard`

Contains:

- Label
- Main value
- Supporting text
- Optional trend or status icon

### `TransactionRow`

Contains:

- Recipient identity
- Account or phone
- Date/time
- Amount
- Status badge
- Action button

### `RiskBanner`

Contains:

- Severity icon
- Short title
- Explanation
- Primary action
- Optional dismiss action

### `LoadingSkeleton`

Use instead of blank content:

- Header skeleton
- Metric skeleton
- Card/list skeleton

### `EmptyState`

Contains:

- Neutral illustration or icon
- Clear message
- Explanation
- Optional action

### `ErrorState`

Contains:

- Error title
- Short explanation
- Retry button
- Support or fallback action

### `Toast`

Use for:

- Successful transfer
- Saved guardian decision
- Dossier creation
- Failed request
- Retry result

---

# 1. Wallet Dashboard

## Purpose

Give the protected user a clear overview of:

- Current balance
- Recent transactions
- Protection status
- Suspicious activity
- Quick access to transfers and AI protection

## Desktop layout

```text
┌──────────────────────────────────────────────────────────────┐
│ PageHeader: Good morning, Bác Lan                           │
│ Your money is protected by Guardian AI                       │
├──────────────────────────────────────────────────────────────┤
│ Balance card              │ Protection status                │
│ Available balance         │ Guardian AI is active            │
│ 20,000,000 ₫              │ No urgent action needed          │
│ [Transfer money]          │ [View protection]                │
├───────────────────────────┴──────────────────────────────────┤
│ Recent transactions                         [View all]        │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ Recipient     Date             Amount           Status    │ │
│ │ Nguyen...     Today            -500,000 ₫      Safe      │ │
│ │ ...                                                   │ │
│ └──────────────────────────────────────────────────────────┘ │
├───────────────────────────────┬──────────────────────────────┤
│ Spending overview             │ Guardian connection            │
│ Simple period summary         │ Connected to Chị Hoa          │
│                               │ Last active: Today             │
└───────────────────────────────┴──────────────────────────────┘
```

## Mobile layout

Order:

1. Page header
2. Balance card
3. Protection status
4. Transfer button
5. Recent transactions
6. Guardian connection
7. Spending overview

## Header and navigation

- Active navigation: `Wallet Dashboard`
- Page title: `Wallet`
- Header action:
  - Notification button
  - Profile menu
- Primary action:
  - `Transfer money`

## Main sections

### Balance card

Content:

- Available balance
- Currency: VND
- Optional balance visibility toggle
- Last updated timestamp
- `Transfer money` CTA

Interaction:

- Toggle balance visibility
- Open transfer page
- Refresh balance

### Protection status card

Safe state:

```text
Guardian AI is active
Your recent activity looks normal.
```

Review state:

```text
One transaction needs your attention
Review suggested action.
```

Blocked state:

```text
Transfer blocked for your protection
View intervention details.
```

Actions:

- `View AI protection`
- `Review now`
- `View blocked transfer`

### Recent transactions

Each row contains:

- Recipient name
- Masked account number
- Date/time
- Amount
- Risk status
- Optional transaction detail button

Filters:

- All
- Safe
- Review
- Blocked

### Guardian connection

Shows:

- Guardian name
- Connection state
- Last activity
- `Contact guardian`
- `Manage connection`

### Spending overview

Wireframe can remain simple for first version:

- Incoming total
- Outgoing total
- Number of protected transactions
- No chart library required

Use CSS bars or compact summary rows instead of adding a chart dependency.

## User interactions

- Open transfer flow.
- Filter transactions.
- Open transaction details.
- Open intervention for a flagged transaction.
- Toggle balance visibility.
- Refresh dashboard data.
- Open guardian contact action.
- Navigate to crime dossier from blocked transaction detail.

## States

### Loading

- Skeleton balance card.
- Skeleton protection status.
- Three transaction row skeletons.
- Disable transfer action until balance loads.

### Empty

```text
No transactions yet
Your protected transactions will appear here.
[Make your first transfer]
```

### Error

```text
Wallet data could not load
Your balance may be temporarily unavailable.
[Try again]
```

Keep existing cached or mock data visible if available.

### Success

- Balance loaded: no blocking toast required.
- Transfer completed: success toast and new transaction row.
- Protection refresh completed: status card updates.

---

# 2. Money Transfer

## Purpose

Allow users to create a transfer while screening recipient, amount, timing, and risk before submission.

## Desktop layout

```text
┌──────────────────────────────────────────────────────────────┐
│ PageHeader: Transfer money                                   │
│ Guardian AI checks transfer before it leaves your wallet     │
├───────────────────────────────┬──────────────────────────────┤
│ Transfer form                 │ Transfer safety panel         │
│                               │                              │
│ Recipient account             │ Protection check              │
│ Recipient name                │ Not started                   │
│ Recipient phone               │                              │
│ Amount                        │ Balance                       │
│ Note                          │ Available: 20,000,000 ₫       │
│                               │                              │
│ [Continue]                    │                              │
└───────────────────────────────┴──────────────────────────────┘
```

## Transfer flow

Use staged form:

### Step 1 — Recipient

Fields:

- Recipient account
- Recipient name
- Recipient phone, optional

Actions:

- Continue
- Cancel

### Step 2 — Amount

Fields:

- Amount
- Note, optional

Supporting information:

- Current balance
- Remaining balance after transfer
- Amount formatting in VND

Actions:

- Back
- Check transfer

### Step 3 — AI screening

Call:

```text
POST /api/screen
```

Send existing `ScreenRequest` shape:

- `user_id`
- `recipient_account`
- `recipient_phone`
- `recipient_name`
- `amount`
- `note`

Display returned:

- Verdict
- Reasons
- Rule hits
- Balance
- Ratio
- Blacklist source, if present

### Step 4 — Confirmation

Safe result:

```text
This transfer looks safe
Recipient is not currently flagged.
```

Actions:

- `Confirm transfer`
- `Edit details`

Review result:

```text
Please review this transfer
Guardian AI found activity that needs another look.
```

Actions:

- `Verify with AI`
- `Cancel transfer`
- `Edit details`

Blocked result:

```text
Transfer blocked for your protection
This recipient or transfer pattern matches a known risk.
```

Actions:

- `View details`
- `Return to wallet`

## Mobile layout

- Single-column form.
- Step indicator at top:

```text
1 Recipient  →  2 Amount  →  3 Check  →  4 Confirm
```

- Bottom-fixed primary action when keyboard is not open.
- Safety panel becomes an expandable card below the form.

## Header and navigation

- Active navigation: `Money Transfer`
- Back link: `Back to wallet`
- No unrelated destructive actions in header.

## Reusable components

- `TransferStepper`
- `RecipientForm`
- `AmountInput`
- `SafetyCheckCard`
- `VerdictBanner`
- `TransferSummary`
- `ConfirmationPanel`

## User interactions

- Enter and edit recipient data.
- Format amount as VND.
- Prevent submission for missing required fields.
- Run screening.
- Review reasons behind verdict.
- Start AI verification for `review`.
- Confirm safe transfer.
- Cancel or restart transfer.
- Return to previous step without losing data.

## States

### Loading

During screening:

```text
Checking this transfer
Guardian AI is checking recipient and transaction details.
```

- Disable form submission.
- Show progress indicator.
- Keep entered values visible.

### Empty

Initial state is the empty form:

```text
Enter recipient details to begin.
```

### Error

Validation:

```text
Enter a recipient account.
Enter an amount greater than 0.
Amount exceeds available balance.
```

API failure:

```text
Safety check unavailable
Do not send transfer until the check completes.
[Try again]
```

### Success

For approved transfer:

```text
Transfer submitted
Your transfer to [recipient] is complete.
```

Actions:

- `View wallet`
- `Make another transfer`

Important wireframe limitation: existing API contracts expose screening but not a dedicated transfer submission route. The UI should separate `Check transfer` from `Confirm transfer`; actual money movement must remain unimplemented until backend support exists.

---

# 3. AI Intervention

## Purpose

Explain why Guardian AI interrupted or reviewed a transaction and guide the user through a safe decision.

## Desktop layout

```text
┌──────────────────────────────────────────────────────────────┐
│ PageHeader: AI protection                                    │
│ Guardian AI paused this activity for review                  │
├──────────────────────────────────────────────────────────────┤
│ Risk banner: Review needed / Blocked                         │
│ Short explanation and next action                            │
├───────────────────────────────┬──────────────────────────────┤
│ Transaction summary           │ Risk signals                  │
│ Recipient                     │ Recipient risk                │
│ Amount                        │ Amount ratio                  │
│ Time                          │ Unusual hour                  │
│ Status                       │ Known blacklist match          │
├───────────────────────────────┴──────────────────────────────┤
│ Recommended next step                                        │
│ AI verification conversation                                  │
│ Question from Guardian AI                                    │
│ [Answer field]                         [Submit answer]       │
├───────────────────────────────┬──────────────────────────────┤
│ [Allow transfer]              │ [Keep blocked]                │
└───────────────────────────────┴──────────────────────────────┘
```

## Mobile layout

Order:

1. Risk banner
2. Transaction summary
3. Risk reasons
4. Verification question
5. Decision buttons
6. Supporting explanation

Decision buttons should stack vertically:

- Primary safe action
- Secondary protective action

Avoid making dangerous actions visually dominant.

## Header and navigation

- Active navigation: `AI Protection`
- Back link to transfer or wallet
- Header status badge:
  - `Review`
  - `Blocked`
  - `Resolved`

## Main sections

### Intervention banner

Review:

```text
This transfer needs your attention
Answer a few questions before deciding.
```

Blocked:

```text
Transfer blocked
Guardian AI found a strong match with known scam patterns.
```

Include plain-language explanation without exposing internal rule codes as the main message.

### Transaction summary

Show:

- Recipient
- Account, masked
- Phone, if available
- Amount
- Timestamp
- Source page
- Current verdict

### Risk signals

Map existing `rule_hits` to understandable labels:

| Rule hit | UI label |
|---|---|
| `BLACKLIST_ACCOUNT` | Recipient account has been reported |
| `BLACKLIST_PHONE` | Recipient phone has been reported |
| `HIGH_RATIO` | Transfer is large compared with balance |
| `NEW_RECIPIENT` | Recipient is new |
| `ODD_HOUR` | Transfer is happening at an unusual hour |

Show:

- Reason text from `reasons`
- Severity
- Short explanation
- Optional “Why this matters” expansion

### AI verification

Call:

```text
POST /api/verify
```

Use:

- `transaction_id`
- `answer`
- `history`

Conversation layout:

```text
Guardian AI:
Who asked you to make this transfer?

You:
[Answer]

[Submit answer]
```

Continue until `done: true`.

### Decision panel

Actions:

- `Keep transfer blocked`
- `Allow transfer`
- `Return to wallet`

For high-risk states, `Keep transfer blocked` should be primary.

## User interactions

- Expand risk explanations.
- Answer verification questions.
- Continue verification.
- Cancel intervention.
- Keep transaction blocked.
- Allow transaction after review.
- Open crime dossier.
- Contact guardian.

## States

### Loading

- Risk summary skeleton.
- Verification question spinner.
- Disable decision buttons while verification is submitting.

### Empty

```text
No active intervention
You have no transaction requiring review.
[Return to wallet]
```

### Error

```text
Intervention details unavailable
The transfer status could not be loaded.
[Try again]
```

Verification error:

```text
Answer could not be submitted
Your transfer remains protected.
[Try again]
```

### Success

Allow decision:

```text
Transfer review completed
Your decision was recorded.
```

Block decision:

```text
Transfer remains blocked
No money was sent.
```

---

# 4. Guardian Dashboard

## Purpose

Give a guardian a calm overview of protected people, risk alerts, pending decisions, and recent activity.

## Desktop layout

```text
┌──────────────────────────────────────────────────────────────┐
│ PageHeader: Guardian dashboard                               │
│ Monitor protected accounts and respond when needed           │
├──────────────────────────────────────────────────────────────┤
│ Protected people │ Needs attention │ Safe today │ Blocked    │
├──────────────────────────────────────────────────────────────┤
│ Attention required                                           │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ Bác Lan · Transfer review · 15,000,000 ₫ · [Review]       │ │
│ │ Bác Lan · Blocked recipient · Today       · [View]        │ │
│ └──────────────────────────────────────────────────────────┘ │
├───────────────────────────────┬──────────────────────────────┤
│ Protected people              │ Recent activity               │
│ Bác Lan                       │ Transfer reviewed             │
│ Status: Protected             │ Dossier created               │
│ [Open profile]                │ Guardian decision saved        │
├───────────────────────────────┴──────────────────────────────┤
│ Guardian settings                                             │
│ Notification preferences · Connected accounts · [Manage]     │
└──────────────────────────────────────────────────────────────┘
```

## Mobile layout

Order:

1. Page header
2. Needs attention metric
3. Attention list
4. Protected people
5. Recent activity
6. Settings

Use a prominent “Needs attention” card near top.

## Header and navigation

- Active navigation: `Guardian Dashboard`
- Header action:
  - Notification settings
  - Guardian profile
- Primary action:
  - `Review alerts`

## Main sections

### Overview metrics

Metrics:

- Protected people
- Open alerts
- Safe transactions today
- Blocked transactions

Do not use red for ordinary metrics. Use red only if active danger requires attention.

### Attention required

Each alert:

- Protected person
- Alert type
- Amount, if relevant
- Time
- Risk status
- `Review` action

Priority order:

1. Blocked
2. Review required
3. Informational

### Protected people

Each person card:

- Name
- Connection status
- Protection status
- Last activity
- Open profile action

### Recent activity

Examples:

- Transfer checked
- Transfer blocked
- Verification completed
- Dossier created
- Guardian decision recorded

### Settings

Links:

- Notification preferences
- Guardian link management
- Protected account preferences
- Help and safety information

## User interactions

- Open alert.
- Review intervention.
- View protected person.
- Filter alerts.
- Mark informational alert as read.
- Manage guardian connection.
- Open transaction detail.
- Open dossier from a blocked alert.

## States

### Loading

- Four metric skeletons.
- Two alert skeletons.
- Protected people skeleton.

### Empty

No alerts:

```text
No alerts right now
Protected accounts have no pending actions.
```

No linked users:

```text
No protected accounts connected
Connect a wallet to start monitoring.
[Connect account]
```

### Error

```text
Guardian data could not load
Your existing protection settings remain unchanged.
[Try again]
```

### Success

- Decision recorded.
- Alert removed from attention list.
- Metric count updates.
- Toast confirms action.

---

# 5. Crime Dossier

## Purpose

Present structured evidence about a suspicious recipient or scam pattern and allow guardian action.

## Desktop layout

```text
┌──────────────────────────────────────────────────────────────┐
│ PageHeader: Crime dossier                                    │
│ Evidence collected for suspicious activity                   │
├──────────────────────────────────────────────────────────────┤
│ Case status: Reported / Under review / Blacklisted           │
│ Scam type: Giả danh công an                                  │
├───────────────────────────────┬──────────────────────────────┤
│ Entity details                │ Risk summary                  │
│ Recipient name               │ High risk                      │
│ Account number               │ Reported account                │
│ Phone number                │ Scam category                  │
│ Amount                      │ First seen                      │
├───────────────────────────────┴──────────────────────────────┤
│ Evidence                                                     │
│ • Transcript quote                                           │
│ • AI signal                                                  │
│ • Transaction pattern                                         │
│ • Report source                                               │
├──────────────────────────────────────────────────────────────┤
│ Recommended action                                            │
│ Add recipient to community blacklist                          │
│ [Keep blocked] [Mark as safe] [Back to intervention]         │
└──────────────────────────────────────────────────────────────┘
```

## Mobile layout

Order:

1. Case status
2. Scam type
3. Entity details
4. Risk summary
5. Evidence list
6. Action panel

Use collapsible evidence groups for long transcripts.

## Header and navigation

- Active navigation: `Crime Dossier`
- Breadcrumb:
  - `Guardian`
  - `Intervention`
  - `Crime Dossier`
- Header actions:
  - Print or share later, if needed
  - Back to intervention

Avoid adding export functionality in first wireframe unless backend support exists.

## Main sections

### Case header

Show:

- Case title
- Case status
- Created date
- Transaction reference
- Mock-data label if response indicates `mock`

Statuses:

- `Under review`
- `Blocked`
- `Added to blacklist`
- `Resolved`

### Entity details

From existing `DossierResponse.entities`:

- Account
- Name
- Phone
- Amount

Mask sensitive data by default.

Interaction:

- Reveal full account after explicit user action.
- Copy masked or full value.
- Avoid exposing unnecessary sensitive information in list views.

### Risk summary

Show:

- Scam type
- Risk level
- Blacklist state
- Report source
- Related transaction amount

### Evidence

From existing `evidence`:

- Evidence statement
- Source label
- Timestamp, if available
- Expand/collapse behavior

Evidence hierarchy:

1. Direct transcript quote
2. Recipient/account match
3. Transaction behavior
4. AI classification

### Recommended action

Actions:

- `Keep blocked`
- `Add to blacklist`
- `Mark as safe`
- `Return to intervention`

Current backend supports dossier creation through:

```text
POST /api/dossier
```

Expected request fields:

- `transaction_id`
- Optional `guardian_decision`
- Existing route also accepts `account` and `amount` for current mock behavior

Do not invent additional backend fields during UI implementation.

## User interactions

- Expand evidence.
- Reveal or copy account details.
- Return to intervention.
- Confirm guardian decision.
- Create dossier.
- View blacklist confirmation.
- Navigate to related transaction.

## States

### Loading

- Case header skeleton.
- Entity detail skeleton.
- Evidence list skeleton.
- Disable decisions until dossier data loads.

### Empty

```text
No dossier available
This transaction does not have an evidence file yet.
[Return to intervention]
```

### Error

```text
Dossier could not be loaded
The suspicious activity remains protected.
[Try again]
```

Creation error:

```text
Dossier could not be saved
Your block decision remains active.
[Try again]
```

### Success

```text
Crime dossier created
Recipient details were added to Guardian AI protection records.
```

If blacklist creation succeeds:

```text
Recipient added to community protection list
Future transfers to this account can be flagged earlier.
```

---

# Responsive rules

## Desktop breakpoint

At approximately `1024px` and above:

- Sidebar visible.
- Two-column card layouts allowed.
- Tables visible.
- Page content uses max-width container.

## Tablet breakpoint

Between approximately `768px` and `1023px`:

- Collapsible sidebar.
- Two-column layouts only for compact cards.
- Transaction tables may become horizontal scroll containers.

## Mobile breakpoint

Below approximately `768px`:

- Sidebar hidden behind menu.
- Bottom navigation visible.
- Single-column layouts.
- Cards use full width.
- Buttons use full width when action is important.
- Risk messages appear before supporting details.
- Avoid horizontal overflow.
- Maintain minimum touch target around `44px`.

---

# Navigation map

```text
/                    Wallet Dashboard
/transfer            Money Transfer
/intervention        AI Intervention
/guardian            Guardian Dashboard
/dossier             Crime Dossier
```

Suggested route behavior:

| Route | Entry points |
|---|---|
| `/` | Login, app launch, wallet navigation |
| `/transfer` | Wallet CTA, mobile navigation |
| `/intervention` | Flagged transaction, guardian alert |
| `/guardian` | Sidebar, mobile navigation |
| `/dossier` | Intervention, guardian alert |

Actual route names can change during implementation, but page ownership should remain separate.

---

# Implementation boundary

This specification intentionally does not implement pages.

Implementation should:

- Use current Next.js App Router.
- Use existing React and CSS/inline styling.
- Avoid new dependencies.
- Preserve existing backend routes.
- Preserve `lib/types.ts`, `lib/rules.ts`, and `lib/store.ts`.
- Add reusable UI only where multiple pages need it.
- Keep transfer submission separate from screening until backend provides a transfer endpoint.
- Use existing API response fields rather than inventing new API contracts.
