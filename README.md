# Disputes Desk

Card chargebacks for payment processors, run in Jira Service Management.

When a cardholder disputes a payment, the processor has a fixed number of days to answer the card scheme with evidence from the merchant. A missing document, a late answer or a response nobody checked loses the money. Disputes Desk turns each chargeback into a service request that:

- **opens itself** from the processor's feed, with the scheme deadline already running;
- **asks the merchant** for exactly the evidence the reason code needs, through the customer portal;
- **tracks the evidence** against the reason code's checklist in a panel on the work item;
- has **Dispute Evidence Assistant** (a Rovo agent) compare the evidence with the checklist and save a draft summary for review;
- **refuses to submit** through a workflow gate if evidence is missing, the deadline has passed, no response is ready, or the person submitting prepared it themselves;
- **closes itself** when the scheme's decision arrives, and counts it toward the win rate on the queue page.

People make every decision. The assistant drafts and the workflow checks, but a person marks the response ready and a different person submits it.

## Try it (about 10 minutes)

You need a Jira site with Jira Service Management and Rovo, and Jira admin rights.

1. **Install** the app from the install link on the Devpost page.
2. **Create a service space** if you don't have one: Spaces → Create space → Service management → General service management.
3. **Open the settings page:** Jira settings (gear) → **Marketplace apps** → **Disputes Desk** in the left sidebar.
   - Choose the service space.
   - Click **Send a sample chargeback** a few times. Each click opens a new case.
   - Click **Load 12 decided past cases**, so the queue page has a win rate.
4. **Add the gate to the workflow.** The settings page lists the same steps.
   - In the service space, go to Space settings → Workflows → edit the workflow used by "Submit a request or incident".
   - Add a status **Prepare response** that any status can move to.
   - Add a status **Submitted** and a transition **Submit to scheme** from Prepare response to Submitted.
   - On that transition: Rules → Validate details → **Chargeback submission gate**.
   - Let any status move to **Done**.
   - Update the workflow.
5. **Optional:** change the "All open" queue's JQL from `resolution = Unresolved` to `statusCategory != Done`, so decided cases leave the queue even if your Done transition doesn't set a resolution.

### The walkthrough

1. **Open a sample case.** The **Chargeback** panel shows:
   - the amount and reason code;
   - three deadlines: merchant evidence due, internal submit-by and the scheme deadline;
   - the evidence checklist for that reason code.

   Under Activity, the merchant has a public reply listing what to upload.
2. **Ask the assistant.** Choose **Agents → Dispute Evidence Assistant** and ask "What evidence is still missing?". Then ask it to "Draft a summary of this case for review and save it". The draft is saved as an internal note, and the panel's draft check passes.
3. **Mark the evidence** Received (or Waive it with a reason), then click **Mark response ready**.
4. **Move the case** to Prepare response, then try **Submit to scheme**. The gate blocks it: *"You prepared this response, so a second person must approve it."*
5. **Submit as someone else.** Ask a second team member (any other agent on the space) to submit it, and it goes through. With a single account you can see the block but not the pass.
6. **Open the queue page.** In the service space's sidebar, under the queues, open **Disputes desk**. It shows:
   - money at risk per currency;
   - cases with a scheme deadline this week, and overdue cases;
   - the win rate and the amount recovered;
   - open cases, most urgent first;
   - the win rate by reason code.

## Connecting a real processor

The settings page shows this site's intake URL and a secret unique to the site. The processor, or a small middleware, posts JSON to the URL with the header `x-disputes-desk-secret`.

**A new chargeback:**

```json
{
  "scheme": "visa",
  "reasonCode": "13.1",
  "stage": "chargeback",
  "amountMinor": 4500000,
  "currency": "NGN",
  "arn": "74987506123456789012345",
  "cardLast4": "4242",
  "merchantId": "M-1001",
  "merchantName": "Ikeja Gadgets",
  "merchantEmail": "disputes@ikeja-gadgets.example.com",
  "transactionDate": "2026-11-20",
  "receivedAt": "2026-12-10T09:00:00Z"
}
```

- `amountMinor` is in minor units (kobo, cents).
- `stage` (`chargeback`, `pre-arbitration` or `arbitration`), `receivedAt` and `merchantEmail` are optional.
- With `merchantEmail`, the request is raised on the merchant's behalf. The merchant sees the case and the evidence request in the customer portal, and uploads files there. JSM also emails them if the site's outgoing mail is on (new demo sites have it off). The analyst then links each file to the evidence it proves.
- Only the last four card digits are accepted. Never send the full card number.
- A bad message gets back every error at once, with status 422.

**A scheme decision:**

```json
{ "type": "decision", "arn": "74987506123456789012345", "outcome": "won" }
```

`outcome` is `won`, `lost` or `accepted`. The case is found by its ARN, closed, and counted in the win rate.

## Reason codes and deadlines

The first release covers the common cases:
- **Visa:** 10.4, 12.6.1, 13.1, 13.2, 13.3, 13.6.
- **Mastercard:** 4834, 4837, 4853.

Each code has its required and helpful evidence and a one-line argument. You can find them in `src/core/rules.ts`.

Deadlines are the scheme's response window for the stage. The submit-by date leaves a 2-day margin, and merchant evidence is due 10 days before the scheme deadline. These windows are simplified for the demo. A production deployment would load each processor's actual windows.

## How it's built

- **Forge, Node 24, UI Kit.** No external services and no data leaves Atlassian. The app keeps no copy of card data: it stores only the last four digits.
- **Storage.** Each dispute lives in a work item entity property (`disputes-desk`), so it moves with the work item and needs no custom fields. Site settings and the intake secret are kept in Forge storage, with the secret stored encrypted.
- **Modules.**
  - `webtrigger`: the processor feed.
  - `jira:workflowValidator`: the gate.
  - `jira:issuePanel`: the panel.
  - `jiraServiceManagement:queuePage`: the queue page.
  - `jira:adminPage`: the settings page.
  - `rovo:agent` with two actions: `get-dispute` returns the worked-out checklist and deadlines, and `save-draft` saves an internal note and records that a draft exists, but never who prepared the response.
- **Rules engine.** The rules live in `src/core` as pure functions: reason catalogue, deadlines, gate, intake parsing, queue summary and panel actions. They have 27 unit tests (`npm test`).

```bash
npm install
npm run check     # typecheck + tests
forge deploy -e development
forge install -p Jira -e development
```

## Limits

- The gate runs on the transition you attach it to. People with workflow admin rights can still change the workflow.
- If you uninstall and reinstall the app, Jira drops the gate from the workflow ("couldn't find validator submission-gate"). Remove the broken rule from Submit to scheme and add **Chargeback submission gate** again.
- Deadlines are simplified (see above).
- The queue page reads up to 1,000 cases from the chosen service space.
